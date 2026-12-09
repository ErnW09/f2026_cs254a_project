#!/usr/bin/env python3
"""Reconstruct every run of the regenerated sets from its preserved file.

Usage: scripts/rerun/gen_runlist.py [--runs DIR] [--out FILE] [--vortex-build-root /work/...]
  --runs DIR   the preserved runs (default: results/runs of this project)
  --out FILE   the run list (default: scripts/rerun/runlist.tsv)
  --project-work PATH  the project as a /work path inside the container, for
               dispatch tables and debug logs (default: /work)

For each <set>/<label>.txt of the sets in SETS it reads, with
scripts/tabulate_runs.py's own parser: the program and its arguments (the
'Running:' lines), the final 'CONFIGS=' line, the --perf class (the '###'
line, else inferred from the PERF lines printed), the --debug level, and the
host environment (the '###' line's ENV='...' or the set's run_env.tsv, and any
VORTEX_* variable on the '###' line). It then writes one tab-separated line
per run:

  set label status app args configs perf debug env table link_map reason

- configs is the final CONFIGS line, passed whole as CONFIGS: blackbox.sh only
  appends flags for options it is given (--clusters, --cores, --l2cache, ...),
  and the rerun gives none of those. For a --perf run, -DPERF_ENABLE is taken
  out of CONFIGS and --perf=<class> passed instead (blackbox sets the
  profiling class from --perf and appends -DPERF_ENABLE itself).
- table is VORTEX_DISPATCH_TABLE mapped to the project copy of the table,
  results/runs/<set>/tools/tables/<path below tables/> (another map_* set's
  copy if this set has none; the same path, still missing, for a table that
  never existed).
- link_map: a run of a set without LINK_MEANING 'new' used the old data-link
  meaning; when it builds a link it is mapped to the same hardware in the new
  meaning: latency L -> L + 1 (an absent latency, with a bandwidth set, -> 1),
  bandwidth B -> 2B (B = 0 or absent stays). Every such run had 2 L2 memory
  ports per chiplet; a run that sets the port count stops the script.
- status is 'run' or 'kept'; a kept run is not rerun and keeps its file
  (KEPT below, with the reason).
"""
import argparse
import importlib.util
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(HERE))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("tabulate_runs", os.path.join(PROJ, "scripts", "tabulate_runs.py"))
tab = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tab)

SETS = """central_sensitivity chiplet_memory chiplet_memory_code_remote chiplet_memory_large
chiplet_memory_seeds cold_start_cold cold_start_warm ctrl_link_sweep default_topology
stock_topology sgemm_chain d1_study d1_arith d1_pcft d1_regress d1_apps d2_first_touch d2_hub
d2_sensitivity d2_static_vs_mode3 d2_slow d2_split9 d2_invariant d2_regress link_repro link_slow
link_misc map_study map_accept map_equiv map_errors map_pins layers_char layers_noise
layers_slow_noise layers_verify integration_accept integration_apps integration_combos
integration_fixes integration_refs""".split()

# Runs that recorded behaviour the simulator has since changed on purpose; a
# rerun would differ by design and the docs cite the old value.
KEPT = {
    ("sgemm_chain", "c4_mode1_n12"): "contiguous split of 9 groups on 4 chiplets under the old "
        "ceil(G/C) rule (3,3,3,0); the split is balanced since Vortex 320faa2",
    ("d2_split9", "n12_mode1_before"): "the same old ceil split (3,3,3,0), kept as the 'before' "
        "of the balanced split (320faa2)",
    ("integration_fixes", "p2abort_dbg_4x2_m1"): "debug-build abort on the KMU constructor "
        "assert before its fix (175c888)",
}

LAT, BW = "VX_CFG_DATA_LINK_LATENCY", "VX_CFG_DATA_LINK_BW"
PORT_FLAGS = ("VX_CFG_L2_MEM_PORTS", "VX_CFG_L2_NUM_BANKS", "VX_CFG_PLATFORM_MEMORY_NUM_BANKS")
ENV_RX = re.compile(r"\b(VORTEX_(?!DRIVER)[A-Z_]+)=(\S+)")


def map_link(configs, where):
    """Old-meaning CONFIGS -> new-meaning CONFIGS, and a note of the change."""
    toks = configs.split()
    flags = {}
    for t in toks:
        m = re.match(r"-D(\w+)(?:=(\S*))?$", t)
        if m:
            flags[m.group(1)] = m.group(2)
    for p in PORT_FLAGS:
        if p in flags:
            sys.exit(f"{where}: sets {p}; the bandwidth mapping assumes 2 L2 memory ports")
    lat, bw = int(flags.get(LAT) or 0), int(flags.get(BW) or 0)
    if not lat and not bw:
        return configs, "no link"
    out = []
    for t in toks:
        if t.startswith(f"-D{LAT}="):
            t = f"-D{LAT}={lat + 1}"
        elif t.startswith(f"-D{BW}="):
            if LAT not in flags:
                out.append(f"-D{LAT}=1")
            if bw:
                t = f"-D{BW}={bw * 2}"
        out.append(t)
    note = f"latency {lat}->{lat + 1}" + (f", bw {bw}->{bw * 2}" if bw else ", bw unlimited")
    return " ".join(out), note


def find_table(runs, set_name, rel):
    for s in [set_name] + sorted(d for d in os.listdir(runs) if d.startswith("map_")):
        p = os.path.join(runs, s, "tools", "tables", rel)
        if os.path.isfile(p):
            return os.path.relpath(p, PROJ)
    return os.path.relpath(os.path.join(runs, set_name, "tools", "tables", rel), PROJ)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--runs", default=os.path.join(PROJ, "results", "runs"))
    ap.add_argument("--out", default=os.path.join(HERE, "runlist.tsv"))
    a = ap.parse_args()
    rows = []
    for set_name in SETS:
        sdir = os.path.join(a.runs, set_name)
        meaning = ""
        if os.path.isfile(os.path.join(sdir, "LINK_MEANING")):
            meaning = open(os.path.join(sdir, "LINK_MEANING")).read().strip()
        env_over = tab.load_env(os.path.join(sdir, "run_env.tsv"))
        for fn in sorted(os.listdir(sdir)):
            if not fn.endswith(".txt"):
                continue
            label = fn[:-4]
            lines = open(os.path.join(sdir, fn), encoding="utf-8", errors="surrogateescape").read().splitlines()
            segs = tab.split_runs(lines)
            if len(segs) != 1:
                sys.exit(f"{set_name}/{fn}: {len(segs)} runs in one file")
            ident, _ = tab.parse_identity(lines, label, env_over)
            hdr = next((l for l in lines if l.startswith("### ") and not l.startswith("### run output")), "")
            app, args = ident["app"], ident["args"]
            if not args:
                m = re.search(r"--args=(?:'([^']*)'|(\S+))", hdr)
                if m:
                    args = m.group(1) or m.group(2)
            if not app:
                sys.exit(f"{set_name}/{fn}: no program found")
            # no CONFIGS line: blackbox was run with no CONFIGS and no option
            # that adds one (the default build)
            configs = ident["configs"]
            if not configs and any("CONFIGS=" in l for l in lines if l.startswith("Running: ")):
                sys.exit(f"{set_name}/{fn}: CONFIGS on the Running lines but no CONFIGS= line")
            perf = ident["perf"]
            if perf:
                if "-DPERF_ENABLE" not in configs.split():
                    sys.exit(f"{set_name}/{fn}: --perf={perf} but no -DPERF_ENABLE in CONFIGS")
                configs = " ".join(t for t in configs.split() if t != "-DPERF_ENABLE")
            env = {}
            for tok in (ident["env"] or "").split():
                k, _, v = tok.partition("=")
                env[k] = v
            table = ""
            for k, v in ENV_RX.findall(hdr):
                if k == "VORTEX_DISPATCH_TABLE":
                    rel = v.split("/tables/", 1)[1] if "/tables/" in v else os.path.basename(v)
                    table = find_table(a.runs, set_name, rel)
                elif k != "VORTEX_CP_POLL_TIMEOUT_S":
                    env[k] = v
            link_map = "new meaning"
            if meaning != "new":
                configs, link_map = map_link(configs, f"{set_name}/{fn}")
            key = (set_name, label)
            status, reason = ("kept", KEPT[key]) if key in KEPT else ("run", "")
            envs = " ".join(f"{k}={v}" for k, v in env.items())
            rows.append([set_name, label, status, app, args, configs, perf, ident["debug"] or "",
                         envs, table, link_map, reason])
    for k in KEPT:
        if not any((r[0], r[1]) == k for r in rows):
            sys.exit(f"kept run {k} not found")
    with open(a.out, "w") as f:
        f.write("# generated by scripts/rerun/gen_runlist.py; one run per line, tab-separated\n")
        f.write("\t".join("set label status app args configs perf debug env table link_map reason".split()) + "\n")
        for r in rows:
            for x in r:
                assert "\t" not in x and "\n" not in x, r
            f.write("\t".join(r) + "\n")
    n_run = sum(r[2] == "run" for r in rows)
    print(f"{a.out}: {len(rows)} runs, {n_run} to rerun, {len(rows) - n_run} kept, "
          f"{sum(r[10] not in ('new meaning', 'no link') for r in rows)} mapped to the new link meaning")


if __name__ == "__main__":
    main()
