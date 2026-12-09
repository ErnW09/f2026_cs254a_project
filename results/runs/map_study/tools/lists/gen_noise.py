#!/usr/bin/env python3
"""Write lists/noise.txt: the study's comparisons again at global link
latency 20 and 22 (chiplet 3's own link held), labels suffixed _g20 / _g22.

Per point: modes 0, 1, 2, mode 3 interleaved pool 25, and the fastest run of
each table kind at latency 21: mode 4 with a weighted-interleaved table, mode
4 with a weighted-contiguous table, and mode 3 with base 2 (any table, any
pool). Every point qualifies: in each, some table run is within 3% of mode 3.

Usage: gen_noise.py STUDY_LOGDIR
"""
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
logdir = sys.argv[1]
spec = {}
for lst in ("study_a.txt", "study_b.txt"):
    for l in open(os.path.join(here, lst)):
        if l.strip() and not l.startswith("#"):
            spec[l.split()[0]] = l.split()


def cycles(label):
    total, ok = 0, False
    for l in open(os.path.join(logdir, label + ".log"), errors="replace"):
        m = re.match(r"LAUNCH: wall_cycles=(\d+)", l)
        if m:
            total += int(m.group(1))
        ok = ok or l.startswith("PASSED")
    return total if ok else None


points = []
for label in spec:
    p = re.match(r"(.*?)_d\d", label).group(1)
    if p not in points:
        points.append(p)
lines = ["# label app clusters cores args table flags"]
for p in points:
    runs = {l: cycles(l) for l in spec if l.startswith(p + "_")}
    pick = [f"{p}_d0", f"{p}_d1", f"{p}_d2", f"{p}_d3_b1_p25"]
    for pat in (r"_d4_\w+_wi$", r"_d4_\w+_wc$", r"_d3t_"):
        cands = [(c, l) for l, c in runs.items() if c and re.search(pat, l)]
        if cands:
            pick.append(min(cands)[1])
    m3 = runs[f"{p}_d3_b1_p25"]
    lines.append(f"# {p}: mode 3 interleaved pool 25 {m3}; picked " +
                 ", ".join(f"{l[len(p) + 1:]}={runs[l]}" for l in pick[4:]))
    for l in pick:
        f = spec[l]
        assert "-DVX_CFG_DATA_LINK_LATENCY=21" in f, l
        for lat in (20, 22):
            new = [x if x != "-DVX_CFG_DATA_LINK_LATENCY=21" else f"-DVX_CFG_DATA_LINK_LATENCY={lat}" for x in f]
            new[0] = f"{l}_g{lat}"
            lines.append(" ".join(new))
with open(os.path.join(here, "noise.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
print(sum(1 for l in lines if not l.startswith("#")), "cases")
