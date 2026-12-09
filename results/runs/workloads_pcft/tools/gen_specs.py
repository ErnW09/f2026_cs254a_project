#!/usr/bin/env python3
"""Write the specs of the workloads_* run sets (docs/workloads_char_discussion.md).

Usage: gen_specs.py [OUTDIR]   (default: scripts/specs of the project)

Writes, in the scripts/run_spec.sh format
(<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>, '~' for a space):
  workloads_char_spec.txt   phase 2: the characterization (set workloads_char)
  workloads_trace_spec.txt  phase 3a: CTA placement, run with
                            --env='VORTEX_CTA_TRACE=1' (set workloads_trace)
  workloads_pcft_spec.txt   phase 3b/3c: per-chiplet memory, first touch
                            (set workloads_pcft)
  workloads_noise_spec.txt  phase 3d: data-link latency 20 and 22
                            (set workloads_noise)
Flag sets are those of scripts/specs/layers_char_spec.txt: "link on" is
-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 (new link meaning), total
L2 1 MB (-DVX_CFG_L2_SIZE=262144 at 4 clusters), mode 3 with the interleaved base
and a 25% pool. Lines are ordered so that runs with the same CONFIGS are
adjacent (one SimX rebuild per group).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(PROJECT, "scripts", "specs")

L2 = "-DVX_CFG_L2_SIZE=262144"


def link(lat=21):
    return f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64"


def mode(m):
    if m == 3:
        return "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25"
    return f"-DVX_CFG_CHIPLET_DISPATCH={m}"


CTRL = {
    "L1": "",
    "L16": "-DVX_CFG_KMU_LINK_LATENCY=16",
    "L16hub": "-DVX_CFG_KMU_LINK_LATENCY=16 -DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_LOCAL_BARRIER=0",
}
PCFT = "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"

# label name, app, args
WL = {
    "pathfinder": ("pathfinder", "-n64"),
    "nw": ("nw", "-n~256~-p~10"),
    "lud": ("lud", "-s~64"),
    "gauss": ("guassian", "-q~-s~32"),
    "sgemm2": ("sgemm2", "-n~64~-t~4"),
    "tcu": ("sgemm_tcu", "-"),
}
MAIN = ["pathfinder", "nw", "lud", "gauss"]
TOPO = {"4x4": (4, 4), "4x8": (4, 8)}

HDR = """# Made by results/runs/workloads_char/tools/gen_specs.py. Run with scripts/run_spec.sh [--build-dir=DIR] [--log-dir=DIR] scripts/specs/{name}.
# New data-link meaning: VX_CFG_DATA_LINK_LATENCY is the cycles a crossing adds, VX_CFG_DATA_LINK_BW is B/cycle
# per chiplet per direction (21 / 64 = the old 20 / 32). Line: <label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>,
# <args> with '~' for a space and '-' for none. Flag sets as in scripts/specs/layers_char_spec.txt.
"""


def line(label, w, topo, *flags):
    app, args = WL[w]
    c, k = TOPO[topo]
    return " ".join([label, "-", app, str(c), str(k), args] + [f for f in flags if f])


def char():
    out = ["# {pathfinder -n64, nw -n 256 -p 10, lud -s 64, guassian -q -s 32} x {4x4, 4x8} x modes {0,1,2,3}",
           "# x {L1: control latency 1, boundary off; L16: latency 16, boundary off; L16hub: latency 16, kernel",
           "# boundary on (D1) with the hub barrier}; sgemm2 -n 64 -t 4 x {4x4, 4x8} x modes {0,1,2,3} x L1;",
           "# sgemm_tcu (default 64x64x64) x 4x4 x modes {0,1,2} x L1 (its Makefile adds -DVX_CFG_EXT_TCU_ENABLE:",
           "# give it a build dir of its own). Labels: c_<point>_<workload>_d<mode>_<L1|L16|L16hub>.",
           "# layers_char ran L16 for modes 0 and 3 only (the local views do not use the control latency",
           "# with the boundary off); here modes 1 and 2 have it too, as a check."]
    for topo in TOPO:
        for m in range(4):
            for v in CTRL:
                ws = MAIN + (["sgemm2"] if v == "L1" else [])
                for w in ws:
                    out.append(line(f"c_{topo}_{w}_d{m}_{v}", w, topo, link(), L2, mode(m), CTRL[v]))
    out.append("# sgemm_tcu: own build dir")
    for m in range(3):
        out.append(line(f"c_4x4_tcu_d{m}_L1", "tcu", "4x4", link(), L2, mode(m)))
    return out


def trace():
    out = ["# Phase 3a: where each CTA lands. pathfinder and nw at 4x4, modes 0, 1, 2, L1. Run with",
           "# --env='VORTEX_CTA_TRACE=1'; each admitted CTA prints 'CTATRACE: core=<id> ctx=<launch> block=x,y,z'.",
           "# Same flags as the c_4x4_*_L1 runs of workloads_char (the trace does not change timing)."]
    for m in range(3):
        for w in ["pathfinder", "nw"]:
            out.append(line(f"t_4x4_{w}_d{m}_L1", w, "4x4", link(), L2, mode(m)))
    return out


def pcft():
    out = ["# Phase 3b/3c: per-chiplet memory with first-touch pages (flags of scripts/specs/chiplet_memory_newlink.txt",
           "# and layers_verify's f_pcft_* runs), 4x4, L1. nw and lud under modes 0-3; sgemm2 under modes 1 and 2.",
           "# Labels: f_pcft_<workload>_d<mode>."]
    for m in range(4):
        for w in ["nw", "lud"] + (["sgemm2"] if m in (1, 2) else []):
            out.append(line(f"f_pcft_{w}_d{m}", w, "4x4", link(), L2, mode(m), PCFT))
    return out


def noise():
    out = ["# Phase 3d: the L1 points of the four main workloads (and sgemm_tcu) at 4x4 with data-link latency 20 and 22",
           "# (in place of 21), as layers_noise did. Labels: n_4x4_<workload>_d<mode>_lat<L>."]
    for lat in (20, 22):
        for m in range(4):
            for w in MAIN:
                out.append(line(f"n_4x4_{w}_d{m}_lat{lat}", w, "4x4", link(lat), L2, mode(m)))
    out.append("# sgemm_tcu's three L1 points too (added after its 28% central-to-contiguous gap); own build dir")
    for lat in (20, 22):
        for m in range(3):
            out.append(line(f"n_4x4_tcu_d{m}_lat{lat}", "tcu", "4x4", link(lat), L2, mode(m)))
    return out


for name, fn in [("workloads_char_spec.txt", char), ("workloads_trace_spec.txt", trace),
                 ("workloads_pcft_spec.txt", pcft), ("workloads_noise_spec.txt", noise)]:
    lines = fn()
    path = os.path.join(OUT, name)
    with open(path, "w") as f:
        f.write(HDR.format(name=name))
        f.write("\n".join(lines) + "\n")
    print(f"{path}: {sum(1 for l in lines if not l.startswith('#'))} runs")
