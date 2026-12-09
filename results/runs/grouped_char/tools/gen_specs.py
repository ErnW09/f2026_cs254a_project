#!/usr/bin/env python3
"""Write the grouped_gemm specs and run queues.

Writes, relative to the project folder:
  scripts/specs/grouped_char_spec.txt    characterization, 4x4 and 4x8
  scripts/specs/grouped_noise_spec.txt   the 4x4 lines at data-link latency 20 and 22
  scripts/specs/grouped_verify_spec.txt  correctness: 1x1, 2x1, 2x4, refused inputs
and a copy of each in its run set's tools/ folder, plus one queue file per set
(tools/queue_<name>.tsv) for tools/run_queues.sh: one line per scripts/run_spec.sh
call, <build> <spec> <log dir> <--only regex> <--env>, so that a table run gets
its VORTEX_DISPATCH_TABLE and the lines of one configuration run back to back
in one build directory (blackbox.sh rebuilds the driver when CONFIGS change).

Every run sets VORTEX_CTA_TRACE=1, so each core's CTAs can be matched with the
test's GGEMM_WORK line. Tables (tools/tables/, from tools/make_tables.sh):
oracle_s<k> is built from seed k's work and stale_s<k> from the next seed's
(1 <- 2, 2 <- 3, 3 <- 1); the verification tables are per workload.

Usage: python3 -I results/runs/grouped_char/tools/gen_specs.py PROJECT_DIR CONTAINER_PROJECT_DIR NBUILDS
"""
import os
import sys

PROJ, CPROJ, NB = sys.argv[1], sys.argv[2], int(sys.argv[3])
BUILD = ".claude/worktrees/agent-a6484fac37ff57584/vortex-gg/build-gg-{}"
SEEDS = [1, 2, 3]
STALE_FROM = {1: 2, 2: 3, 3: 1}
TRACE = "VORTEX_CTA_TRACE=1"


def link(lat):
    return f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64"


L2 = {1: "-DVX_CFG_L2_SIZE=1048576", 2: "-DVX_CFG_L2_SIZE=524288", 4: "-DVX_CFG_L2_SIZE=262144"}
D3 = "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE={} -DVX_CFG_REBALANCE_POOL={}"
MODES = {
    "d0": "-DVX_CFG_CHIPLET_DISPATCH=0",
    "d1": "-DVX_CFG_CHIPLET_DISPATCH=1",
    "d2": "-DVX_CFG_CHIPLET_DISPATCH=2",
    "d3b1": D3.format(1, 25),
    "d3b0": D3.format(0, 25),
    "d3b1p100": D3.format(1, 100),
    "d4o": "-DVX_CFG_CHIPLET_DISPATCH=4",
    "d4s": "-DVX_CFG_CHIPLET_DISPATCH=4",
    "d3b2s": D3.format(2, 25),
    "d4t": "-DVX_CFG_CHIPLET_DISPATCH=4",
    # verification only
    "d4": "-DVX_CFG_CHIPLET_DISPATCH=4",
    "d3b2": D3.format(2, 25),
}


class Set:
    def __init__(self, name, spec_name):
        self.name, self.spec_name = name, spec_name
        self.lines = []      # (label, family, table, line)
        self.forced = {}     # family -> build dir number

    def add(self, label, app_args, clusters, cores, flags, table=None, family=None, build=None):
        line = f"{label} - grouped_gemm {clusters} {cores} {app_args} {flags}"
        fam = (family or flags + f" {clusters}x{cores}") + (f" @{build}" if build else "")
        if build:
            self.forced[fam] = build
        self.lines.append((label, fam, table, line))


def table_path(set_name, table):
    return f"{CPROJ}/results/runs/{set_name}/tools/tables/{table}"


def write(s, header, log_dir):
    spec_rel = f"scripts/specs/{s.spec_name}"
    body = "".join(l[3] + "\n" for l in s.lines)
    for path in (os.path.join(PROJ, spec_rel), os.path.join(PROJ, "results/runs", s.name, "tools", s.spec_name)):
        with open(path, "w") as f:
            f.write(header + body)
    # Queue entries: one run_spec call per (family, table); families assigned to
    # build dirs by run count, largest first.
    calls = {}
    order = []
    for label, fam, table, _ in s.lines:
        key = (fam, table)
        if key not in calls:
            calls[key] = []
            order.append(key)
        calls[key].append(label)
    fams = {}
    for key in order:
        fams.setdefault(key[0], []).append(key)
    load = [0] * NB
    assign = dict(s.forced)
    for fam in sorted((f for f in fams if f not in s.forced), key=lambda f: -sum(len(calls[k]) for k in fams[f])):
        b = min(range(NB), key=lambda i: (load[i], i))
        assign[fam] = b + 1
        load[b] += sum(len(calls[k]) for k in fams[fam])
    qpath = os.path.join(PROJ, "results/runs", s.name, "tools", f"queue_{s.spec_name.replace('_spec.txt', '')}.tsv")
    with open(qpath, "w") as f:
        for key in order:
            fam, table = key
            only = "^(" + "|".join(calls[key]) + ")$"
            env = TRACE + (f" VORTEX_DISPATCH_TABLE={table_path(s.name, table)}" if table else "")
            f.write(f"{BUILD.format(assign[fam])}\t{spec_rel}\t{log_dir}\t{only}\t{env}\n")
    print(f"{spec_rel}: {len(s.lines)} lines; {qpath}: build loads {load}")


HDR = ("# Made by results/runs/{set}/tools/gen_specs.py. Run with tools/run_queues.sh (one scripts/run_spec.sh per build dir;\n"
       "# table runs need VORTEX_DISPATCH_TABLE, given per call in tools/queue_*.tsv). New data-link meaning: 21 / 64 = old 20 / 32.\n"
       "# Line: <label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>, <args> with '~' for a space.\n")

# --- characterization: 4x4 and 4x8, seeds 1-3, default size
char = Set("grouped_char", "grouped_char_spec.txt")
for cores in (4, 8):
    for cfg in ("d0", "d1", "d2", "d3b1", "d3b0", "d3b1p100", "d4o", "d4s", "d3b2s"):
        for s in SEEDS:
            table = {"d4o": f"oracle_s{s}.txt", "d4s": f"stale_s{s}.txt", "d3b2s": f"stale_s{s}.txt"}.get(cfg)
            char.add(f"g_4x{cores}_s{s}_{cfg}", f"-r~{s}", 4, cores, f"{link(21)} {L2[4]} {MODES[cfg]}", table)
# Added after the first pass: mode 4 with the load-oblivious N-tile table, in build dir 8.
for cores in (4, 8):
    for s in SEEDS:
        char.add(f"g_4x{cores}_s{s}_d4t", f"-r~{s}", 4, cores, f"{link(21)} {L2[4]} {MODES['d4t']}", "ntile.txt", build=8)
write(char, HDR.format(set="grouped_char") +
      "# Labels g_<point>_s<seed>_<cfg>: d0-d2 modes 0-2; d3b1 / d3b0 mode 3 interleaved / contiguous base, pool 25;\n"
      "# d3b1p100 interleaved base, pool 100; d4o / d4s mode 4 with the oracle / stale table; d3b2s mode 3 on the stale table, pool 25;\n"
      "# d4t mode 4 with the N-tile table (chiplet = N-tile % 4, no loads).\n",
      "logs/gg/char")

noise = Set("grouped_char", "grouped_noise_spec.txt")
for lat in (20, 22):
    for cfg in ("d0", "d1", "d2", "d3b1", "d3b0", "d3b1p100", "d4o", "d4s", "d3b2s"):
        for s in SEEDS:
            table = {"d4o": f"oracle_s{s}.txt", "d4s": f"stale_s{s}.txt", "d3b2s": f"stale_s{s}.txt"}.get(cfg)
            noise.add(f"g_4x4_s{s}_{cfg}_lat{lat}", f"-r~{s}", 4, 4, f"{link(lat)} {L2[4]} {MODES[cfg]}", table)
for lat in (20, 22):
    for s in SEEDS:
        noise.add(f"g_4x4_s{s}_d4t_lat{lat}", f"-r~{s}", 4, 4, f"{link(lat)} {L2[4]} {MODES['d4t']}", "ntile.txt", build=8)
write(noise, HDR.format(set="grouped_char") +
      "# The 4x4 lines of grouped_char_spec.txt at data-link latency 20 and 22 (labels _lat20, _lat22).\n",
      "logs/gg/noise")

# --- verification
ver = Set("grouped_verify", "grouped_verify_spec.txt")
SMALL = "-e~8~-g~4~-t~4~-n~16~-d~16~-s~16"
WL = {
    "w8s1": SMALL + "~-r~1",
    "w8s2": SMALL + "~-r~2",
    "w8s3": SMALL + "~-r~3",
    "w8g1": "-e~8~-g~1~-t~4~-n~16~-d~16~-s~16~-r~4",
    "w8g8a4": "-e~8~-g~8~-t~2~-n~16~-d~16~-s~16~-a~4~-r~5",
    "defs1": "-r~1",
    "defs2": "-r~2",
}
plan = {
    (1, 1): (["w8s1", "w8s2"], ["d0", "d1", "d2", "d3b1", "d4", "d3b2"]),
    (2, 1): (["w8s1", "w8s2", "w8s3", "w8g1", "w8g8a4"], ["d0", "d1", "d2", "d3b1", "d3b0", "d4", "d3b2"]),
    (2, 4): (["defs1", "defs2", "w8s3", "w8g8a4"], ["d0", "d1", "d2", "d3b1", "d3b0", "d4", "d3b2"]),
}
for (cl, co), (wls, cfgs) in plan.items():
    for cfg in cfgs:
        for wl in wls:
            table = f"{wl}_c{cl}.txt" if cfg in ("d4", "d3b2") else None
            ver.add(f"v_{cl}x{co}_{wl}_{cfg}", WL[wl], cl, co, f"{link(21)} {L2[cl]} {MODES[cfg]}", table)
BAD = {
    "neg": "-e~-3", "junk": "-s~1x", "empty": "-s~", "group": "-e~16~-g~3", "tiles": "-t~5",
    "topk": "-a~20", "width": "-n~64~-t~32", "big": "-d~4096~-n~4096", "seed": "-r~-1", "zipf": "-z~0",
    "extra": "-r~1~extra",
}
for name, args in BAD.items():
    ver.add(f"x_bad_{name}", args, 2, 1, f"{link(21)} {L2[2]}", family="refused")
write(ver, HDR.format(set="grouped_verify") +
      "# Labels v_<point>_<workload>_<cfg> (cfg as in grouped_char; d4 / d3b2 use the workload's own table),\n"
      "# x_bad_<case>: inputs the test must refuse.\n",
      "logs/gg/verify")
