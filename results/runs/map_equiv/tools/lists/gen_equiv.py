#!/usr/bin/env python3
"""Write lists/equiv.txt: table modes against the modes they must reproduce."""
import os

LINK = "-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"
FT = "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
points = [
    ("c2x4_n32_hub", 2, 4, "-n32", "g8x8_c2", LINK),
    ("c4x4_n64_hub", 4, 4, "-n64", "g16x16_c4", LINK),
    ("c4x8_n64_hub", 4, 8, "-n64", "g16x16_c4", LINK),
    ("c4x4_n64_pcft", 4, 4, "-n64", "g16x16_c4", f"{FT} {LINK}"),
    ("c4x1_n12_nolink", 4, 1, "-n12", "g3x3_c4", "-DVX_CFG_L2_SIZE=1048576"),
]
lines = ["# label app clusters cores args table flags"]
for name, cl, co, args, tab, extra in points:
    def add(suffix, table, flags):
        lines.append(f"{name}_{suffix} sgemm_chain {cl} {co} {args} {table} {flags} {extra}")
    add("d1", "-", "-DVX_CFG_CHIPLET_DISPATCH=1")
    add("d2", "-", "-DVX_CFG_CHIPLET_DISPATCH=2")
    add("d4_contig", f"{tab}_contig.txt", "-DVX_CFG_CHIPLET_DISPATCH=4")
    add("d4_inter", f"{tab}_inter.txt", "-DVX_CFG_CHIPLET_DISPATCH=4")
    for p in (0, 25):
        m3 = f"-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_POOL={p}"
        add(f"d3_b0_p{p}", "-", f"{m3} -DVX_CFG_REBALANCE_BASE=0")
        add(f"d3_b1_p{p}", "-", f"{m3} -DVX_CFG_REBALANCE_BASE=1")
        add(f"d3_tc_p{p}", f"{tab}_contig.txt", f"{m3} -DVX_CFG_REBALANCE_BASE=2")
        add(f"d3_ti_p{p}", f"{tab}_inter.txt", f"{m3} -DVX_CFG_REBALANCE_BASE=2")
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "equiv.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(len(lines) - 1, "cases")
