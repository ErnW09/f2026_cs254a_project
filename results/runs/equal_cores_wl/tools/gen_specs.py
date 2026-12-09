#!/usr/bin/env python3
"""Write the specs for the equal_cores_wl and equal_cores_wl_pc sets: the
equal-cores comparison of headline figure 1 (set equal_cores, A1) for the
uniform workloads beyond sgemm_chain, so figure 1 can show their geometric
mean.

Per workload: the monolithic 1x8 and 1x16 references (hub memory; with one
chiplet per-chiplet memory takes exactly the same cycles, equal_cores_pc
README), and at 2x4, 4x2, 2x8 and 4x4 the data link on (21 cycles, 64 B/cycle
per chiplet) under dispatch 0-3, plus mode 3 at data-link latency 20 and 22
for figure 1's whiskers. Total L2 1 MB (L2 size 1 MB / clusters), as in
equal_cores. The per-chiplet set adds VX_CFG_CHIPLET_MEMORY=1
VX_CFG_MEM_PLACEMENT=0 (pages interleaved) to every chiplet build.

One sgemm_chain point per set (label chk_*) repeats an equal_cores /
equal_cores_pc run through scripts/run_spec.sh, to check that this harness
gives the same cycles as scripts/rerun/run.py did.

The link-off specs (equal_cores_wl{,_pc}_nolink_spec.txt, labels
<key>_<build>_nolink_d2) run the interleaved split at every build with the
data link off, under each memory model. With no link, per-chiplet memory
differs from hub memory only in its memory hardware (a DRAM model and a
fully banked L3 per partition), so the two together bound how much of
per-chiplet memory's lead that hardware explains. Their logs go into the
same two sets.

Usage: gen_specs.py <out dir>   (writes equal_cores_wl_spec.txt,
                                 equal_cores_wl_pc_spec.txt and the two
                                 *_nolink_spec.txt)
"""
import os
import sys

WORKLOADS = [  # (label key, app, args with '~' for a space)
    ("mlp", "sgemm_layers", "-p~mlp"),
    ("dec8", "sgemm_layers", "-p~decode"),
    ("dec4", "sgemm_layers", "-p~decode~-m~4"),
    ("mixed", "sgemm_layers", "-p~mixed"),
    ("pathfinder", "pathfinder", "-n64"),
    ("nw", "nw", "-n~256~-p~10"),
    ("lud", "lud", "-s~64"),
    ("gauss", "guassian", "-q~-s~32"),
    ("sgemm2", "sgemm2", "-n~64~-t~4"),
]
MONO = [("c1x8", 1, 8), ("c1x16", 1, 16)]
BUILDS = [("c2x4", 2, 4), ("c4x2", 4, 2), ("c2x8", 2, 8), ("c4x4", 4, 4)]
DISPATCH = {
    "d0": [],
    "d1": ["-DVX_CFG_CHIPLET_DISPATCH=1"],
    "d2": ["-DVX_CFG_CHIPLET_DISPATCH=2"],
    "d3": ["-DVX_CFG_CHIPLET_DISPATCH=3", "-DVX_CFG_REBALANCE_BASE=1",
           "-DVX_CFG_REBALANCE_POOL=25"],
}
VARIANTS = [("d0", 21, ""), ("d1", 21, ""), ("d2", 21, ""), ("d3", 21, ""),
            ("d3", 20, "_lat20"), ("d3", 22, "_lat22")]
PC = ["-DVX_CFG_CHIPLET_MEMORY=1", "-DVX_CFG_MEM_PLACEMENT=0"]
TOTAL_L2 = 1048576


def l2(clusters):
    return f"-DVX_CFG_L2_SIZE={TOTAL_L2 // clusters}"


def chiplet_line(label, app, args, b, c, k, d, lat, pc):
    flags = DISPATCH[d] + (PC if pc else []) + [
        f"-DVX_CFG_DATA_LINK_LATENCY={lat}", "-DVX_CFG_DATA_LINK_BW=64", l2(c)]
    return f"{label} - {app} {c} {k} {args} {' '.join(flags)}"


def spec(pc):
    lines = []
    if not pc:
        for key, app, args in WORKLOADS:
            for m, c, k in MONO:
                lines.append(f"{key}_{m}_mono - {app} {c} {k} {args} {l2(c)}")
    for key, app, args in WORKLOADS:
        for b, c, k in BUILDS:
            for d, lat, suffix in VARIANTS:
                lines.append(chiplet_line(f"{key}_{b}_link_{d}{suffix}", app, args,
                                          b, c, k, d, lat, pc))
    # the harness check against equal_cores / equal_cores_pc
    chk = ("c2x4", 2, 4, "d2") if not pc else ("c4x4", 4, 4, "d1")
    lines.append(chiplet_line(f"chk_chain_{chk[0]}_link_{chk[3]}", "sgemm_chain", "-n64",
                              chk[0], chk[1], chk[2], chk[3], 21, pc))
    return lines


def nolink_spec(pc):
    lines = []
    for key, app, args in WORKLOADS:
        for b, c, k in BUILDS:
            flags = DISPATCH["d2"] + (PC if pc else []) + [l2(c)]
            lines.append(f"{key}_{b}_nolink_d2 - {app} {c} {k} {args} {' '.join(flags)}")
    return lines


def main():
    out = sys.argv[1]
    for pc, name in ((False, "equal_cores_wl"), (True, "equal_cores_wl_pc")):
        mem = "per-chiplet memory, pages interleaved" if pc else "hub memory"
        for kind, body, what in (
                ("", spec(pc), "Figure 1's equal-cores grid for the uniform workloads."),
                ("_nolink", nolink_spec(pc),
                 "Figure 1's workloads with the data link off, interleaved split.")):
            head = [
                f"# Made by results/runs/equal_cores_wl/tools/gen_specs.py: set {name}, {mem}.",
                f"# {what} Run with scripts/run_spec.sh.",
                "# New data-link meaning: VX_CFG_DATA_LINK_LATENCY is the cycles a crossing adds, "
                "VX_CFG_DATA_LINK_BW is B/cycle",
                "# Line: <label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>, '~' for a space.",
            ]
            with open(os.path.join(out, f"{name}{kind}_spec.txt"), "w") as f:
                f.write("\n".join(head + body) + "\n")
            print(f"{name}{kind}: {len(body)} runs")


if __name__ == "__main__":
    main()
