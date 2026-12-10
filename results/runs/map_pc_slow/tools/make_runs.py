#!/usr/bin/env python3
"""Run lists for the map_pc_slow set: figure 3's policies with per-chiplet
memory and one slow chiplet link, so that every memory model in figure 3 has
the same three link cases as hub memory (map_study's c4x4_hub_s42, _s84 and
_sbw4).

Five points, each map_study's 4 x 4 point (sgemm_chain -n64, a chain of 3,
total L2 1 MB, data link 21 cycles and 64 B/cycle, per-chiplet memory with
2 hops and code local) with chiplet 3's own link slowed:

  c4x4_pcil_s42    pages interleaved (page p on chiplet p % 4), 42 cycles
  c4x4_pcil_s84    pages interleaved, 84 cycles
  c4x4_pcil_sbw4   pages interleaved, 4 B/cycle
  c4x4_pcft_s84    pages by first touch, 84 cycles
  c4x4_pcft_sbw4   pages by first touch, 4 B/cycle

(c4x4_pcft_s42 is in map_study, c4x4_pcil with no slow link in map_pcil.)

  make_runs.py check            the CONFIGS this script builds against the
                                recorded map_study and map_pcil runs, and the
                                busy-cycle extraction against map_study's
                                recorded c4x4_pcft_s42 profile
  make_runs.py phase1           lists/phase1.tsv: per point, modes 0, 1, 2,
                                mode 3 (interleaved base, pool 0 and 25), mode
                                1 with --perf=1 for the profile, and modes 0-2
                                and mode 3 pool 25 at global latency 20 and 22
  make_runs.py phase2 RUNDIR    from each point's --perf=1 run in RUNDIR
                                (perf1_<point>_d1.txt): the profile
                                (notes/profile.txt), the weighted-interleaved
                                table (tables/<point>_prof_wi.txt) and
                                lists/phase2.tsv: mode 4 with it, and mode 3
                                with it as base at pool 25, at 20, 21 and 22

The lists are in scripts/rerun/run.py's format; run them with
  scripts/rerun/run.py --list <list> --logs logs/map_pc_slow \\
      --project-work /work/<project path> --build-dirs <dirs>
then strip each log with scripts/strip_log.py into results/runs/map_pc_slow/.
The profile follows map_study (lists/gen_study_b.py) and map_pcil: a
chiplet's time per CTA is the mean over its cores of the PERF 'cycles='
(busy cycles over the chain) under contiguous dispatch, over its 48 CTAs per
core.
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
SET = "map_pc_slow"
C, K, PER_CORE = 4, 4, 48          # 256 groups per launch, 16 cores, 3 launches

COLS = "set label status app args configs perf debug env table link_map reason".split()


def slow(lat, bw):
    return (f"-DVX_CFG_SLOW_CHIPLET=3 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY={lat} "
            f"-DVX_CFG_SLOW_CHIPLET_LINK_BW={bw}")


# name, page placement (0 interleaved, 1 first touch), slow-link flags
POINTS = [
    ("c4x4_pcil_s42", 0, slow(42, 64)),
    ("c4x4_pcil_s84", 0, slow(84, 64)),
    ("c4x4_pcil_sbw4", 0, slow(21, 4)),
    ("c4x4_pcft_s84", 1, slow(84, 64)),
    ("c4x4_pcft_sbw4", 1, slow(21, 4)),
]


def configs(dispatch, placement, slow_flags, lat):
    parts = [dispatch, f"-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT={placement}", slow_flags,
             f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64 "
             f"-DVX_CFG_L2_SIZE=262144 -DVX_CFG_NUM_CLUSTERS={C} -DVX_CFG_NUM_CORES={K} "
             f"-DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE"]
    return " ".join(p for p in parts if p)


D = {
    "d0": "",
    "d1": "-DVX_CFG_CHIPLET_DISPATCH=1",
    "d2": "-DVX_CFG_CHIPLET_DISPATCH=2",
    "d3_b1_p0": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=0",
    "d3_b1_p25": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25",
    "d4_prof_wi": "-DVX_CFG_CHIPLET_DISPATCH=4",
    "d3t_prof_wi_p25": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_REBALANCE_POOL=25",
}


def table_path(point):
    return f"results/runs/{SET}/tools/tables/{point}_prof_wi.txt"


def row(point, placement, slow_flags, label, kind, lat, perf="", table=""):
    r = dict.fromkeys(COLS, "")
    r.update(set=SET, label=label, status="run", app="sgemm_chain", args="-n64",
             configs=configs(D[kind], placement, slow_flags, lat), perf=perf, table=table)
    return r


def write(name, rows):
    os.makedirs(os.path.join(HERE, "lists"), exist_ok=True)
    path = os.path.join(HERE, "lists", name)
    with open(path, "w") as f:
        f.write("# written by tools/make_runs.py; scripts/rerun/run.py format\n")
        f.write("\t".join(COLS) + "\n")
        for r in rows:
            f.write("\t".join(r[c] for c in COLS) + "\n")
    print(f"{path}: {len(rows)} runs")


def busy(path):
    """Mean PERF busy cycles per core, per chiplet (cores numbered chiplet-major)."""
    per_core = {}
    for l in open(path, errors="replace"):
        m = re.match(r"PERF: core(\d+): instrs=\d+, cycles=(\d+)", l)
        if m:
            per_core[int(m.group(1))] = int(m.group(2))
    if sorted(per_core) != list(range(C * K)):
        raise SystemExit(f"{path}: PERF cycles for cores {sorted(per_core)}, expected 0..{C * K - 1}")
    return [sum(per_core[k * K + j] for j in range(K)) // K for k in range(C)]  # truncated, as recorded


def recorded_configs(path):
    for l in open(path, errors="replace"):
        if l.startswith("CONFIGS="):
            return l[len("CONFIGS="):].strip()
    raise SystemExit(f"{path}: no CONFIGS line")


def check():
    ok = True
    runs = os.path.join(PROJ, "results", "runs")
    # The same builder reproduces the CONFIGS of map_study's first-touch slow
    # point, its hub slow points' slow flags, and map_pcil's base point.
    cases = [
        ("map_study/c4x4_pcft_s42_d1.txt", configs(D["d1"], 1, slow(42, 64), 21)),
        ("map_study/c4x4_pcft_s42_d3t_prof_wi_p25.txt", configs(D["d3t_prof_wi_p25"], 1, slow(42, 64), 21)),
        ("map_study/c4x4_pcft_s42_d0_g20.txt", configs(D["d0"], 1, slow(42, 64), 20)),
        ("map_pcil/c4x4_pcil_d2.txt", configs(D["d2"], 0, "", 21)),
        ("map_pcil/c4x4_pcil_d4_prof_wi_g22.txt", configs(D["d4_prof_wi"], 0, "", 22)),
    ]
    for rel, want in cases:
        got = recorded_configs(os.path.join(runs, rel))
        same = got == want
        ok &= same
        print(f"{rel}: CONFIGS {'match' if same else 'MISMATCH'}")
        if not same:
            print(f"  recorded {got}\n  built    {want}")
    for rel, sfx in (("map_study/c4x4_hub_s84_d1.txt", slow(84, 64)),
                     ("map_study/c4x4_hub_sbw4_d1.txt", slow(21, 4))):
        same = sfx in recorded_configs(os.path.join(runs, rel))
        ok &= same
        print(f"{rel}: slow-link flags {'match' if same else 'MISMATCH'}")
    ref = os.path.join(runs, "d2_slow", "perf1_c4x4_n64_pcft_s42_d1.txt")
    if os.path.isfile(ref):
        got, want = busy(ref), [156638, 181777, 181738, 214115]  # map_study study_points.py
        ok &= got == want
        print(f"c4x4_pcft_s42 busy {got}, recorded {want}: {'match' if got == want else 'MISMATCH'}")
    else:
        print(f"({os.path.relpath(ref, PROJ)} not found; busy extraction checked by map_pcil's check)")
    if not ok:
        sys.exit(1)


def phase1():
    rows = []
    for point, pl, sl in POINTS:
        rows += [row(point, pl, sl, f"{point}_{k}", k, 21)
                 for k in ("d0", "d1", "d2", "d3_b1_p0", "d3_b1_p25")]
        rows.append(row(point, pl, sl, f"perf1_{point}_d1", "d1", 21, perf="1"))
        for lat in (20, 22):
            rows += [row(point, pl, sl, f"{point}_{k}_g{lat}", k, lat)
                     for k in ("d0", "d1", "d2", "d3_b1_p25")]
    write("phase1.tsv", rows)


def phase2(rundir):
    notes = [f"# Mean busy cycles per core over the chain, per chiplet (--perf=1, mode 1), "
             f"from {os.path.relpath(rundir, PROJ)}/perf1_<point>_d1.txt\n"]
    rows = []
    for point, pl, sl in POINTS:
        b = busy(os.path.join(rundir, f"perf1_{point}_d1.txt"))
        times = ",".join(f"{x / PER_CORE:.1f}" for x in b)
        print(f"{point}: busy per chiplet {b}; time per CTA {times}")
        os.makedirs(os.path.join(PROJ, os.path.dirname(table_path(point))), exist_ok=True)
        # From the project root with a relative -o, so the table's header line
        # (the mapper's own command) records no host path.
        subprocess.run([sys.executable, "scripts/map/mapper.py",
                        "--grid", "16", "16", "1", "-C", str(C), "-K", str(K),
                        "--layout", "interleaved", "profile", times, "-o", table_path(point)],
                       check=True, cwd=PROJ)
        notes.append(f"{point}: mean_busy={','.join(map(str, b))}  time per CTA (/{PER_CORE}): {times}\n")
        for lat, sfx in ((21, ""), (20, "_g20"), (22, "_g22")):
            rows += [row(point, pl, sl, f"{point}_{k}{sfx}", k, lat, table=table_path(point))
                     for k in ("d4_prof_wi", "d3t_prof_wi_p25")]
    with open(os.path.join(HERE, "..", "notes", "profile.txt"), "w") as f:
        f.writelines(notes)
    write("phase2.tsv", rows)


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "..", "notes"), exist_ok=True)
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "check":
        check()
    elif cmd == "phase1":
        phase1()
    elif cmd == "phase2" and len(sys.argv) == 3:
        phase2(os.path.abspath(sys.argv[2]))
    else:
        raise SystemExit(__doc__)
