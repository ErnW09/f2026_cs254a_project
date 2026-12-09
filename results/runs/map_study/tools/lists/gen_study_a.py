#!/usr/bin/env python3
"""Write lists/study_a.txt: the baselines at every study point (modes 0, 1, 2
and mode 3 contiguous / interleaved at pool 25). Mode 3's per-launch counts
from these runs feed the 'observed' tables of study_b."""
import os
from study_points import POINTS

lines = ["# label app clusters cores args table flags"]
for name, cl, co, flags, _, _ in POINTS:
    for suffix, d in (("d0", ""), ("d1", "-DVX_CFG_CHIPLET_DISPATCH=1"), ("d2", "-DVX_CFG_CHIPLET_DISPATCH=2"),
                      ("d3_b0_p25", "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=0 -DVX_CFG_REBALANCE_POOL=25"),
                      ("d3_b1_p25", "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25")):
        lines.append(f"{name}_{suffix} sgemm_chain {cl} {co} -n64 - {d} {flags}".replace("  ", " "))
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "study_a.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(len(lines) - 1, "cases")
