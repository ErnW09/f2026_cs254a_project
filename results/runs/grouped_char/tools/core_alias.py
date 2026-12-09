#!/usr/bin/env python3
"""Does a core keep getting the same expert? For each run file: the share of
each core's CTAs that belong to its most common expert-in-group (block x),
averaged over cores. Spread at random over the 4 positions this is about 0.3
to 0.4 for 8 to 16 CTAs per core; a dealer that hands out CTAs round-robin in
step with the group of 4 experts gives more.
Usage: core_alias.py RUN.txt [...]"""
import re
import sys
from collections import Counter

print("| Run | Mean share of a core's CTAs at its most common x |")
print("|---|---|")
for path in sys.argv[1:]:
    txt = open(path, errors="replace").read()
    per = {}
    for c, x, y, z in re.findall(r"CTATRACE: core=(\d+) ctx=\d+ block=(\d+),(\d+),(\d+)", txt):
        per.setdefault(int(c), Counter())[int(x)] += 1
    dom = [max(v.values()) / sum(v.values()) for _, v in sorted(per.items())]
    print(f"| {path.split('/')[-1].rsplit('.', 1)[0]} | {sum(dom) / len(dom):.2f} |")
