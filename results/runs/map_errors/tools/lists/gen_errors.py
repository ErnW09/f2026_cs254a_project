#!/usr/bin/env python3
"""Write tables/errors/*.txt and lists/errors.txt: one broken table per
validation rule, each run in mode 4 on sgemm_chain -n12 (a 3x3 grid, 9
groups) at 4 clusters x 1 core. Every case must fail with an 'Error: dispatch
table <file>:<line>: ...' message (or the missing-table message)."""
import os

here = os.path.dirname(os.path.abspath(__file__))
tdir = os.path.join(here, "..", "tables", "errors")
os.makedirs(tdir, exist_ok=True)
good = [f"{g} {[0, 0, 1, 1, 2, 2, 3, 3, 3][g]} -" for g in range(9)]
cases = {
    "missing_group": good[:-1],
    "duplicate_group": good[:-1] + ["3 3 -"],
    "group_out_of_range": good[:-1] + ["9 3 -"],
    "chiplet_out_of_range": good[:-1] + ["8 4 -"],
    "core_out_of_range": good[:-1] + ["8 3 1"],
    "grid_mismatch": ["grid 4 4 1"] + good,
    "bad_entry": good[:-1] + ["8 3"],
    "bad_core": good[:-1] + ["8 3 x"],
    "no_section_for_launch0": ["launch 1"] + good,
    "sections_out_of_order": ["launch 1"] + good + ["launch 0"] + good,
    "entries_before_launch": good + ["launch 1"] + good,
    "grid_after_entries": good + ["grid 3 3 1"],
    "empty": ["# nothing"],
}
lines = ["# label app clusters cores args table flags"]
for name, body in cases.items():
    with open(os.path.join(tdir, f"{name}.txt"), "w") as f:
        f.write(f"# broken on purpose: {name}\n" + "\n".join(body) + "\n")
    lines.append(f"err_{name} sgemm_chain 4 1 -n12 errors/{name}.txt -DVX_CFG_CHIPLET_DISPATCH=4 -DVX_CFG_L2_SIZE=1048576")
lines.append("err_unreadable sgemm_chain 4 1 -n12 errors/does_not_exist.txt -DVX_CFG_CHIPLET_DISPATCH=4 -DVX_CFG_L2_SIZE=1048576")
lines.append("err_no_table_mode4 sgemm_chain 4 1 -n12 - -DVX_CFG_CHIPLET_DISPATCH=4 -DVX_CFG_L2_SIZE=1048576")
lines.append("err_no_table_mode3 sgemm_chain 4 1 -n12 - -DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_L2_SIZE=1048576")
lines.append("err_mode3_core_out_of_range sgemm_chain 4 1 -n12 errors/core_out_of_range.txt -DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_L2_SIZE=1048576")
with open(os.path.join(here, "errors.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(len(lines) - 1, "cases")
