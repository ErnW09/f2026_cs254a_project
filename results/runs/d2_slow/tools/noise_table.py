#!/usr/bin/env python3
"""Print the timing-noise table: chain cycles at global latency 20 / 21 / 22.

Usage: noise_table.py SLOW.csv NOISE.csv

For each group in NOISE.csv, every run's cycles at 20 / 21 / 22, the best static
mode at each latency, and whether each mode-3 run beats every static mode at
all three.
"""
import csv
import re
import sys
from collections import defaultdict


def load(path):
    return {r["label"]: (int(r["wall_cycles"]) if r["status"] == "PASSED" else None)
            for r in csv.DictReader(open(path))}


def main():
    main_runs, noise = load(sys.argv[1]), load(sys.argv[2])
    table = defaultdict(lambda: defaultdict(dict))
    for label, c in noise.items():
        m = re.match(r"(.*)_(d[0-3][^g]*?)_g(\d+)$", label)
        g, d, lat = m.group(1), m.group(2), int(m.group(3))
        table[g][d][lat] = c
        table[g][d][21] = main_runs.get(f"{g}_{d}")
    for g in sorted(table):
        print(f"## {g}")
        rows = table[g]
        best = {lat: min(rows[d][lat] for d in ("d0", "d1", "d2")) for lat in (20, 21, 22)}
        for d in sorted(rows):
            cells = " / ".join(f"{rows[d][lat]:,}" for lat in (20, 21, 22))
            note = ""
            if d.startswith("d3"):
                diffs = [100.0 * (rows[d][lat] / best[lat] - 1) for lat in (20, 21, 22)]
                wins = all(x < 0 for x in diffs)
                note = "  vs best static " + " / ".join(f"{x:+.1f}%" for x in diffs) + \
                       ("  WINS AT ALL THREE" if wins else "")
            print(f"  {d:12} {cells}{note}")
        print(f"  {'best static':12} " + " / ".join(f"{best[lat]:,}" for lat in (20, 21, 22)))


if __name__ == "__main__":
    main()
