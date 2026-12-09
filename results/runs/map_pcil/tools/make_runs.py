#!/usr/bin/env python3
"""Run lists for the map_pcil set: figure 3's policies with per-chiplet memory
and interleaved page placement, chiplets all alike (no slow link).

The point is map_study's c4x4_pcft (4 x 4, sgemm_chain -n64, a chain of 3,
total L2 1 MB, data link 21 cycles and 64 B/cycle, 2 hops, code local) with
VX_CFG_MEM_PLACEMENT=0 instead of 1: page p is homed at chiplet p % 4.

  make_runs.py check            the busy-cycle extraction against map_study's
                                recorded c4x4_pcft profile
  make_runs.py phase1           lists/phase1.tsv: modes 0, 1, 2, mode 3
                                (interleaved base, pool 0 and 25), mode 1
                                with --perf=1 for the profile, and modes 0-2
                                and mode 3 pool 25 at global latency 20 and 22
  make_runs.py phase2 PERF1     from the --perf=1 run's file: the profile, the
                                weighted-interleaved table
                                (tables/c4x4_pcil_prof_wi.txt) and
                                lists/phase2.tsv: mode 4 with it, and mode 3
                                with it as base at pool 25, at 20, 21 and 22

The lists are in scripts/rerun/run.py's format; run them with
  scripts/rerun/run.py --list <list> --logs logs/map_pcil \\
      --project-work /work/<project path> --build-dirs <dirs>
then strip each log with scripts/strip_log.py into results/runs/map_pcil/.
The profile follows map_study (lists/gen_study_b.py): a chiplet's time per CTA
is the mean over its cores of the PERF 'cycles=' (busy cycles over the chain)
under contiguous dispatch, over its 48 CTAs per core.
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
SET = "map_pcil"
POINT = "c4x4_pcil"
C, K, PER_CORE = 4, 4, 48          # 256 groups per launch, 16 cores, 3 launches
TABLE = f"results/runs/{SET}/tools/tables/{POINT}_prof_wi.txt"

COLS = "set label status app args configs perf debug env table link_map reason".split()


def configs(dispatch, lat):
    tail = (f"-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0 "
            f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64 "
            f"-DVX_CFG_L2_SIZE=262144 -DVX_CFG_NUM_CLUSTERS={C} -DVX_CFG_NUM_CORES={K} "
            f"-DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE")
    return f"{dispatch} {tail}".strip()


D = {
    "d0": "",
    "d1": "-DVX_CFG_CHIPLET_DISPATCH=1",
    "d2": "-DVX_CFG_CHIPLET_DISPATCH=2",
    "d3_b1_p0": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=0",
    "d3_b1_p25": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25",
    "d4_prof_wi": "-DVX_CFG_CHIPLET_DISPATCH=4",
    "d3t_prof_wi_p25": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_REBALANCE_POOL=25",
}


def row(label, kind, lat, perf="", table=""):
    r = dict.fromkeys(COLS, "")
    r.update(set=SET, label=label, status="run", app="sgemm_chain", args="-n64",
             configs=configs(D[kind], lat), perf=perf, table=table)
    return r


def write(name, rows):
    os.makedirs(os.path.join(HERE, "lists"), exist_ok=True)
    path = os.path.join(HERE, "lists", name)
    with open(path, "w") as f:
        f.write(f"# written by tools/make_runs.py; scripts/rerun/run.py format\n")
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


def check():
    ref = os.path.join(PROJ, "results", "runs", "d2_first_touch", "perf1_c4x4_ft_d1.txt")
    got = busy(ref)
    want = [156636, 181774, 181751, 181814]   # map_study tools/lists/study_points.py, c4x4_pcft
    print(f"c4x4_pcft busy {got}, recorded {want}: {'match' if got == want else 'MISMATCH'}")
    if got != want:
        sys.exit(1)


def phase1():
    rows = [row(f"{POINT}_{k}", k, 21) for k in ("d0", "d1", "d2", "d3_b1_p0", "d3_b1_p25")]
    rows.append(row(f"perf1_{POINT}_d1", "d1", 21, perf="1"))
    for lat in (20, 22):
        rows += [row(f"{POINT}_{k}_g{lat}", k, lat) for k in ("d0", "d1", "d2", "d3_b1_p25")]
    write("phase1.tsv", rows)


def phase2(perf1):
    b = busy(perf1)
    times = ",".join(f"{x / PER_CORE:.1f}" for x in b)
    print(f"busy per chiplet {b}; time per CTA {times}")
    out = os.path.join(PROJ, TABLE)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run([sys.executable, os.path.join(PROJ, "scripts", "map", "mapper.py"),
                    "--grid", "16", "16", "1", "-C", str(C), "-K", str(K),
                    "--layout", "interleaved", "profile", times, "-o", out], check=True)
    with open(os.path.join(HERE, "..", "notes", "profile.txt"), "w") as f:
        f.write(f"# Mean busy cycles per core over the chain, per chiplet (--perf=1, mode 1), "
                f"from {os.path.relpath(perf1, PROJ)}\n")
        for k, x in enumerate(b):
            f.write(f"chiplet {k} mean_busy={x}\n")
        f.write(f"time per CTA (/{PER_CORE}): {times}\n")
    rows = []
    for lat, sfx in ((21, ""), (20, "_g20"), (22, "_g22")):
        rows += [row(f"{POINT}_{k}{sfx}", k, lat, table=TABLE) for k in ("d4_prof_wi", "d3t_prof_wi_p25")]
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
