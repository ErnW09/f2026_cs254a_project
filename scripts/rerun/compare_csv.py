#!/usr/bin/env python3
"""Compare rebuilt tables with the committed ones by row key, column by column.

Usage: scripts/rerun/compare_csv.py OLD_DIR NEW_DIR [--show N]

Rows are matched by key (all_runs: set,label; per_core: set,label,core;
per_cluster: set,label,cluster; memhome: set,label,launch,chiplet; datalink:
set,label,launch,link; launches: set,label,launch), not by position. For each
table it prints the rows only in one side, and for every column of the old
table the number of matched rows that changed, split into 'filled' (old empty,
new set: a value the old run did not print or a hex run now in decimal),
'emptied', and 'changed' (both set, different). With --show N, the first N
changed rows of each column.
"""
import csv
import os
import sys
from collections import defaultdict

KEYS = {"all_runs": ["set", "label"], "per_core": ["set", "label", "core"],
        "per_cluster": ["set", "label", "cluster"], "memhome": ["set", "label", "launch", "chiplet"],
        "datalink": ["set", "label", "launch", "link"], "launches": ["set", "label", "launch"]}


def load(path, key):
    with open(path, newline="", encoding="utf-8", errors="surrogateescape") as f:
        rows = list(csv.DictReader(f))
    return {tuple(r[k] for k in key): r for r in rows}, (list(rows[0].keys()) if rows else [])


def main():
    a = sys.argv[1:]
    show = 0
    if "--show" in a:
        i = a.index("--show")
        show = int(a[i + 1])
        del a[i:i + 2]
    old_dir, new_dir = a
    for name, key in KEYS.items():
        po, pn = os.path.join(old_dir, name + ".csv"), os.path.join(new_dir, name + ".csv")
        if not (os.path.exists(po) and os.path.exists(pn)):
            continue
        old, cols = load(po, key)
        new, ncols = load(pn, key)
        only_old = sorted(set(old) - set(new))
        only_new = sorted(set(new) - set(old))
        print(f"== {name}: {len(old)} old rows, {len(new)} new rows; {len(only_old)} only old, "
              f"{len(only_new)} only new; columns added: {[c for c in ncols if c not in cols]}")
        for k in only_old[:show]:
            print("   only old:", k)
        for k in only_new[:show]:
            print("   only new:", k)
        stats = defaultdict(lambda: [0, 0, 0])
        examples = defaultdict(list)
        for k in set(old) & set(new):
            for c in cols:
                o, n = old[k][c], new[k].get(c, "")
                if o == n:
                    continue
                i = 0 if (o == "" and n != "") else 1 if (n == "" and o != "") else 2
                stats[c][i] += 1
                if len(examples[c]) < show and i == 2:
                    examples[c].append((k, o, n))
        for c in cols:
            if c in stats:
                f, e, ch = stats[c]
                print(f"   {c}: filled {f}, emptied {e}, changed {ch}")
                for k, o, n in examples[c]:
                    print(f"      {k}: {o[:100]!r} -> {n[:100]!r}")


if __name__ == "__main__":
    main()
