#!/usr/bin/env python3
"""Split a run_spec.sh spec into N pieces, one per build dir.

Usage: split_spec.py SPEC N OUTPREFIX [--only REGEX] [--cost app=seconds,...]
Writes OUTPREFIX.<k>.txt for k = 1..N. Lines with the same clusters, cores and
CONFIGS form a group (blackbox.sh rebuilds the SimX driver whenever CONFIGS
change, so a group shares one build). Groups go to the piece with the least
estimated time so far, largest group first. --cost gives seconds per run by
app (default 60 for an app not named). Prints each piece's estimate.
"""
import argparse
import re
from collections import OrderedDict

ap = argparse.ArgumentParser()
ap.add_argument("spec")
ap.add_argument("n", type=int)
ap.add_argument("outprefix")
ap.add_argument("--only", default="")
ap.add_argument("--cost", default="")
a = ap.parse_args()
cost = {}
for kv in filter(None, a.cost.split(",")):
    k, v = kv.split("=")
    cost[k] = float(v)

groups = OrderedDict()
for l in open(a.spec):
    s = l.strip()
    if not s or s.startswith("#"):
        continue
    f = s.split()
    if a.only and not re.search(a.only, f[0]):
        continue
    key = (f[3], f[4], " ".join(f[6:]))
    groups.setdefault(key, []).append(s)

load = [0.0] * a.n
pieces = [[] for _ in range(a.n)]
est = lambda ls: sum(cost.get(x.split()[2], 60.0) for x in ls)
for key, ls in sorted(groups.items(), key=lambda kv: -est(kv[1])):
    k = min(range(a.n), key=lambda i: load[i])
    pieces[k].extend(ls)
    load[k] += est(ls)
for k in range(a.n):
    with open(f"{a.outprefix}.{k + 1}.txt", "w") as f:
        f.write("\n".join(pieces[k]) + "\n")
    print(f"{a.outprefix}.{k + 1}.txt: {len(pieces[k])} runs, ~{load[k] / 60:.0f} min")
