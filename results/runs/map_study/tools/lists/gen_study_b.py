#!/usr/bin/env python3
"""Write the step-1 study's tables (tables/study/) and lists/study_b.txt.

For every study point, four tables made by mapper.py:
  prof_wc, prof_wi   counts from the profile-guided mapper (time per CTA per
                     chiplet = mode-1 busy cycles per core / CTAs per core),
                     weighted-contiguous and weighted-interleaved layout
  obs_wc, obs_wi     mode 3's own per-launch counts at pool 25 (from study_a's
                     logs): contiguous base -> weighted contiguous, interleaved
                     base -> weighted interleaved; one `launch` section each
and for each table three runs: mode 4, and mode 3 base 2 at pool 0 and 25.

Usage: gen_study_b.py STUDY_A_LOGDIR
"""
import os
import re
import subprocess
import sys
from study_points import POINTS

here = os.path.dirname(os.path.abspath(__file__))
mapper = os.path.join(here, "..", "mapper.py")
tdir = os.path.join(here, "..", "tables", "study")
os.makedirs(tdir, exist_ok=True)
logdir = sys.argv[1]


def observed(label):
    counts = []
    for l in open(os.path.join(logdir, f"{label}.log"), errors="replace"):
        m = re.match(r"LAUNCH: dispatch=rebalance.*ctas_per_chiplet=([0-9]+(?:,[0-9]+)*)", l)
        if m:
            counts.append(m.group(1))
    if len(counts) != 3:
        raise SystemExit(f"{label}: expected 3 launches, found {len(counts)}")
    return ";".join(counts)


def mapper_run(args, out):
    subprocess.run([sys.executable, mapper, "--grid", "16", "16", "1", "-C", "4"] + args + ["-o", out], check=True)


lines = ["# label app clusters cores args table flags"]
for name, cl, co, flags, busy, per_core in POINTS:
    times = ",".join(f"{b / per_core:.1f}" for b in busy)
    tables = {
        "prof_wc": ["-K", str(co), "--layout", "contiguous", "profile", times],
        "prof_wi": ["-K", str(co), "--layout", "interleaved", "profile", times],
        "obs_wc": ["-K", str(co), "--layout", "contiguous", "counts", observed(f"{name}_d3_b0_p25")],
        "obs_wi": ["-K", str(co), "--layout", "interleaved", "counts", observed(f"{name}_d3_b1_p25")],
    }
    for tname, args in tables.items():
        tfile = f"study/{name}_{tname}.txt"
        mapper_run(args, os.path.join(tdir, f"{name}_{tname}.txt"))
        lines.append(f"{name}_d4_{tname} sgemm_chain {cl} {co} -n64 {tfile} -DVX_CFG_CHIPLET_DISPATCH=4 {flags}")
        for p in (0, 25):
            lines.append(f"{name}_d3t_{tname}_p{p} sgemm_chain {cl} {co} -n64 {tfile} "
                         f"-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_REBALANCE_POOL={p} {flags}")
with open(os.path.join(here, "study_b.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(len(lines) - 1, "cases")
