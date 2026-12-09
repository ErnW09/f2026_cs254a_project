#!/usr/bin/env python3
"""Write tables/pins/*.txt and lists/pins.txt: pinned and mixed tables for
the correctness tests. Grids come from the probe runs (lists/probe.txt):
vecadd 4x1x1, sgemm -n32 8x8x1, multikernel 16x1x1 (each of its 3 launches),
cta_cluster -g9 36x1x1 in clusters of 4, sgemm_chain -n64 16x16x1.
Run with EXTRA_ENV=VORTEX_CTA_TRACE=1 and check each log with check_pins.py."""
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
mapper = os.path.join(here, "..", "mapper.py")
tdir = os.path.join(here, "..", "tables", "pins")
os.makedirs(tdir, exist_ok=True)

APPS = {  # app: (args, grid, cluster, extra flags)
    "vecadd": ("-", (4, 1, 1), (1, 1, 1), ""),
    "sgemm": ("-n32", (8, 8, 1), (1, 1, 1), ""),
    "multikernel": ("-", (16, 1, 1), (1, 1, 1), ""),
    "cta_cluster": ("-g9", (36, 1, 1), (4, 1, 1), "-DVX_CFG_EXT_DXA_ENABLE"),
    "sgemm_chain": ("-n64", (16, 16, 1), (1, 1, 1), "-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"),
}
CASES = [  # app, clusters, cores, layout, pin_every, mode
    ("vecadd", 4, 2, "contiguous", 1, "d4"),
    ("vecadd", 2, 2, "interleaved", 1, "d4"),
    ("sgemm", 4, 2, "contiguous", 1, "d4"),
    ("sgemm", 4, 2, "interleaved", 2, "d4"),
    ("sgemm", 2, 2, "interleaved", 1, "d4"),
    ("multikernel", 4, 2, "contiguous", 1, "d4"),
    ("multikernel", 2, 2, "interleaved", 3, "d4"),
    ("cta_cluster", 4, 2, "contiguous", 1, "d4"),
    ("cta_cluster", 4, 2, "interleaved", 2, "d4"),
    ("cta_cluster", 2, 2, "contiguous", 1, "d4"),
    ("cta_cluster", 4, 2, "contiguous", 1, "d3p0"),
    ("sgemm", 4, 2, "interleaved", 2, "d3p0"),
    ("sgemm_chain", 4, 4, "contiguous", 1, "d4"),
    ("sgemm_chain", 4, 4, "interleaved", 2, "d3p0"),
]
lines = ["# label app clusters cores args table flags"]
for app, cl, co, layout, every, mode in CASES:
    args, grid, cluster, extra = APPS[app]
    lay = "c" if layout == "contiguous" else "i"
    tname = f"{app}_c{cl}x{co}_{lay}_e{every}.txt"
    subprocess.run([sys.executable, mapper, "--grid", *map(str, grid), "--cluster", *map(str, cluster),
                    "-C", str(cl), "-K", str(co), "--layout", layout, "--pin-every", str(every),
                    "pinned", "-o", os.path.join(tdir, tname)], check=True)
    flags = "-DVX_CFG_CHIPLET_DISPATCH=4" if mode == "d4" else \
        "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2 -DVX_CFG_REBALANCE_POOL=0"
    label = f"pin_{app}_c{cl}x{co}_{lay}_e{every}_{mode}"
    lines.append(f"{label} {app} {cl} {co} {args} pins/{tname} {flags} {extra}".rstrip())
with open(os.path.join(here, "pins.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(len(lines) - 1, "cases")
