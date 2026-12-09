#!/usr/bin/env python3
"""Run lists for the proposal's remaining experiments (A1-A3), in the format
of scripts/rerun/runlist.tsv, so scripts/rerun/run.py can run them.

Usage: scripts/experiments/gen_lists.py [--out DIR]   (default: scripts/experiments)
Writes equal_cores.tsv, launch_depth.tsv, chain_length.tsv.

Common to every run: sgemm_chain, L2 and L3 on (CONFIGS carries the flags
blackbox would add), hub memory, total L2 held at 1 MB (VX_CFG_L2_SIZE = 1 MB /
chiplets), "link on" = -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64
(new data-link meaning: 21 cycles per crossing, 64 B/cycle per chiplet per
direction; the old 20 / 32). Mode 3 is the interleaved base with a 25% pool.

A1 equal_cores: -n64 (chain of 3). 8 cores: 1x8, 2x4, 4x2; 16 cores: 1x16,
   2x8, 4x4. Monolithic 1xN: link off, dispatch 0. Chiplet builds: link off
   and on, dispatch 0, 1, 2, 3; link on with dispatch 0 and 3 also at data-link
   latency 20 and 22 (central-dispatch timing noise).
A2 launch_depth: -n64 at 4x4 and 4x8, link on: VX_CFG_KMU_LAUNCH_CREDITS 1, 2,
   4, 8 x VX_CFG_KMU_LINK_LATENCY 1, 16 x dispatch 0, 3; dispatch 1 and 2 at
   depth 1 and 8, latency 1; and 4x4 dispatch 3 with chiplet 3 slow (link
   latency 42, BW 64) at depths 1, 2, 4, 8 (latency 1).
A3 chain_length: -n64 -c 1, 3, 6, 12 at 4x4, link on, dispatch 0, 2, 3, each
   with VX_CFG_KERNEL_BOUNDARY 0 (control latency 1), 1 at control latency 16
   with the hub barrier (VX_CFG_LOCAL_BARRIER 0), and 1 at latency 16 with the
   host round trip (VX_CFG_LOCAL_BARRIER 2; local view only, so for dispatch 0
   and 3 it repeats the hub point).
"""
import argparse
import os

HERE = os.path.dirname(os.path.abspath(__file__))
COLS = "set label status app args configs perf debug env table link_map reason".split()


def link(lat=21):
    return f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64"


def cfg(c, k, *flags):
    l2 = 1048576 // c
    parts = [f for f in flags if f] + [f"-DVX_CFG_L2_SIZE={l2}", f"-DVX_CFG_NUM_CLUSTERS={c}",
                                       f"-DVX_CFG_NUM_CORES={k}", "-DVX_CFG_L2_ENABLE", "-DVX_CFG_L3_ENABLE"]
    return " ".join(parts)


def disp(d):
    if d == 0:
        return ""
    if d == 3:
        return "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25"
    return f"-DVX_CFG_CHIPLET_DISPATCH={d}"


def row(set_name, label, args, configs, note=""):
    return [set_name, label, "run", "sgemm_chain", args, configs, "", "", "", "", "new meaning", note]


def equal_cores():
    s, out = "equal_cores", []
    for total, shapes in ((8, ((1, 8), (2, 4), (4, 2))), (16, ((1, 16), (2, 8), (4, 4)))):
        for c, k in shapes:
            if c == 1:
                out.append(row(s, f"c1x{k}_mono", "-n64", cfg(c, k), "monolithic reference"))
                continue
            for d in (0, 1, 2, 3):
                out.append(row(s, f"c{c}x{k}_nolink_d{d}", "-n64", cfg(c, k, disp(d))))
            for d in (0, 1, 2, 3):
                out.append(row(s, f"c{c}x{k}_link_d{d}", "-n64", cfg(c, k, disp(d), link())))
            for d in (0, 3):
                for lat in (20, 22):
                    out.append(row(s, f"c{c}x{k}_link_d{d}_lat{lat}", "-n64",
                                   cfg(c, k, disp(d), link(lat)), "timing-noise point"))
    return out


def launch_depth():
    s, out = "launch_depth", []
    for c, k in ((4, 4), (4, 8)):
        for d in (0, 3):
            for L in (1, 16):
                for D in (1, 2, 4, 8):
                    out.append(row(s, f"c{c}x{k}_d{d}_L{L}_D{D}", "-n64",
                                   cfg(c, k, disp(d), link(), f"-DVX_CFG_KMU_LINK_LATENCY={L}",
                                       f"-DVX_CFG_KMU_LAUNCH_CREDITS={D}")))
        for d in (1, 2):
            for D in (1, 8):
                out.append(row(s, f"c{c}x{k}_d{d}_L1_D{D}", "-n64",
                               cfg(c, k, disp(d), link(), f"-DVX_CFG_KMU_LAUNCH_CREDITS={D}")))
    for D in (1, 2, 4, 8):
        out.append(row(s, f"c4x4_d3_L1_D{D}_slow3_42", "-n64",
                       cfg(4, 4, disp(3), link(), f"-DVX_CFG_KMU_LAUNCH_CREDITS={D}",
                           "-DVX_CFG_SLOW_CHIPLET=3 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY=42 "
                           "-DVX_CFG_SLOW_CHIPLET_LINK_BW=64"), "slow chiplet"))
    return out


def chain_length():
    s, out = "chain_length", []
    for ch in (1, 3, 6, 12):
        for d in (0, 2, 3):
            out.append(row(s, f"c4x4_ch{ch}_d{d}_kb0", f"-n64 -c{ch}", cfg(4, 4, disp(d), link())))
            out.append(row(s, f"c4x4_ch{ch}_d{d}_kb1_L16hub", f"-n64 -c{ch}",
                           cfg(4, 4, disp(d), link(), "-DVX_CFG_KERNEL_BOUNDARY=1",
                               "-DVX_CFG_KMU_LINK_LATENCY=16", "-DVX_CFG_LOCAL_BARRIER=0")))
            out.append(row(s, f"c4x4_ch{ch}_d{d}_kb1_L16host", f"-n64 -c{ch}",
                           cfg(4, 4, disp(d), link(), "-DVX_CFG_KERNEL_BOUNDARY=1",
                               "-DVX_CFG_KMU_LINK_LATENCY=16", "-DVX_CFG_LOCAL_BARRIER=2")))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", default=HERE)
    a = ap.parse_args()
    for name, rows in (("equal_cores", equal_cores()), ("launch_depth", launch_depth()),
                       ("chain_length", chain_length())):
        p = os.path.join(a.out, name + ".tsv")
        with open(p, "w") as f:
            f.write("# generated by scripts/experiments/gen_lists.py; run with scripts/rerun/run.py --list\n")
            f.write("\t".join(COLS) + "\n")
            for r in rows:
                f.write("\t".join(r) + "\n")
        print(p, len(rows), "runs")


if __name__ == "__main__":
    main()
