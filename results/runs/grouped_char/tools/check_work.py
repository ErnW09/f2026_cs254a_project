#!/usr/bin/env python3
"""Check that every grouped_gemm run printed the work the host replay predicts,
and that table runs ran where their table said.

1. For each run log with a GGEMM_WORK line, read the test's own header
   ("experts=E (groups of G), tokens=S, top-A, zipf shift z, seed r; ... in NT
   tiles") and compare its GGEMM_TOKENS and GGEMM_WORK lines with
   scripts/grouped_gemm_gate.py --emit-work for the same parameters.
2. For each run whose '###' line names a VORTEX_DISPATCH_TABLE, run
   scripts/map/check_pins.py on it. In mode 4 every CTA must run on its
   table's chiplet. In mode 3 with a table base a stolen CTA runs elsewhere, so
   the mismatches must equal the steals on the LAUNCH line.

Usage: check_work.py PROJECT_DIR CONTAINER_PROJECT_DIR DIR [DIR ...]
Exit status 1 on any difference.
"""
import glob
import os
import re
import subprocess
import sys

PROJ, CPROJ = sys.argv[1], sys.argv[2]
HDR = re.compile(r"grouped_gemm vortex2: experts=(\d+) \(groups of (\d+)\), tokens=(\d+), top-(\d+), "
                 r"zipf shift (\d+), seed (\d+); K=\d+, N=\d+ in (\d+) tiles")
bad = 0
nwork = npins = 0
for d in sys.argv[3:]:
    for path in sorted(glob.glob(os.path.join(d, "*.txt")) + glob.glob(os.path.join(d, "*.log"))):
        txt = open(path, errors="replace").read()
        label = os.path.splitext(os.path.basename(path))[0]
        m = HDR.search(txt)
        if not m or "GGEMM_WORK:" not in txt:
            continue
        E, G, S, A, z, seed, NT = m.groups()
        out = subprocess.run(["python3", "-I", os.path.join(PROJ, "scripts/grouped_gemm_gate.py"),
                              "-e", E, "-g", G, "-t", NT, "-s", S, "-a", A, "-z", z, "--emit-work", seed],
                             capture_output=True, text=True, check=True).stdout.split("\n")
        mine = [l for l in txt.split("\n") if l.startswith(("GGEMM_TOKENS:", "GGEMM_WORK:"))]
        if mine != [l for l in out if l]:
            bad += 1
            print(f"WORK MISMATCH {label}")
        nwork += 1
        t = re.search(r"VORTEX_DISPATCH_TABLE=(\S+)", txt.split("\n", 1)[0])
        if not t:
            continue
        table = t.group(1).replace(CPROJ, PROJ)
        cores = int(re.search(r"^LAUNCH: wall_cycles=\d+, core_idle_cycles=\d+, cores=(\d+)", txt, re.M).group(1))
        clusters = int(re.search(r"-DVX_CFG_NUM_CLUSTERS=(\d+)", txt).group(1))
        res = subprocess.run(["python3", "-I", os.path.join(PROJ, "scripts/map/check_pins.py"), path, table,
                              "-K", str(cores // clusters)], capture_output=True, text=True)
        summary = res.stdout.strip().split("\n")[-1]
        mism = int(re.search(r"(\d+) mismatches", summary).group(1))
        st = re.search(r"stolen_per_chiplet=(\d+(?:,\d+)*)", txt)
        stolen = sum(int(x) for x in st.group(1).split(",")) if st else 0
        ok = (mism == stolen) and ("CTAs traced" in summary)
        if not ok:
            bad += 1
        npins += 1
        print(f"{'ok  ' if ok else 'BAD '} {label}: {summary}; stolen {stolen}")
print(f"{nwork} runs: GGEMM lines {'all equal to the host replay' if not bad else 'see above'}; "
      f"{npins} table runs checked with check_pins.py; {bad} problems")
sys.exit(1 if bad else 0)
