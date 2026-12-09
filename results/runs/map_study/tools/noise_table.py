#!/usr/bin/env python3
"""Timing check table: chain cycles at global link latency 20 / 21 / 22 for
every run in lists/noise.txt, the best static mode at each latency, and each
run's change against mode 3 (interleaved, pool 25) and against the best static
mode at each latency.

Usage: noise_table.py STUDY_LOGDIR [NOISE_LIST]
"""
import os
import re
import sys
from collections import OrderedDict

here = os.path.dirname(os.path.abspath(__file__))
logdir = sys.argv[1]
lst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "lists", "noise.txt")


def cycles(label):
    p = os.path.join(logdir, label + ".log")
    if not os.path.exists(p):
        return None
    total, ok = 0, False
    for l in open(p, errors="replace"):
        m = re.match(r"LAUNCH: wall_cycles=(\d+)", l)
        if m:
            total += int(m.group(1))
        ok = ok or l.startswith("PASSED")
    return total if ok else None


points = OrderedDict()
for l in open(lst):
    if not l.strip() or l.startswith("#"):
        continue
    base = re.sub(r"_g2[02]$", "", l.split()[0])
    p = re.match(r"(.*?)_d\d", base).group(1)
    points.setdefault(p, [])
    if base not in points[p]:
        points[p].append(base)
for p, bases in points.items():
    val = {b: [cycles(f"{b}_g20"), cycles(b), cycles(f"{b}_g22")] for b in bases}
    best = [min(val[f"{p}_d{i}"][j] for i in range(3)) for j in range(3)]
    m3 = val[f"{p}_d3_b1_p25"]
    print(f"## {p}")
    print(f"  {'run':24} {'latency 20 / 21 / 22':>30}   vs mode 3 b1 p25        vs best static")
    for b in bases:
        v = val[b]
        cells = " / ".join(f"{x:,}" if x else "-" for x in v)
        vm3 = " / ".join(f"{100 * (v[j] / m3[j] - 1):+.1f}%" for j in range(3))
        vbs = " / ".join(f"{100 * (v[j] / best[j] - 1):+.1f}%" for j in range(3))
        print(f"  {b[len(p) + 1:]:24} {cells:>30}   {vm3:22}  {vbs}")
    print(f"  {'best static':24} {' / '.join(f'{x:,}' for x in best):>30}")
    print()
