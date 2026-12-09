#!/usr/bin/env python3
"""Check that re-tabulated CSVs reproduce reference CSVs on the reference
columns.

Usage: scripts/compare_tables.py REF_DIR NEW_DIR [NAME ...]
  NAME  table names without .csv (default: all_runs per_core per_cluster
        memhome datalink)

For each table, the rows must be the same in number and order, and every
column of the reference must exist in the new table with the same value in
every row. Columns only in the new table are listed, not compared. Exit 1 on
any difference.
"""
import csv
import os
import sys


def load(path):
    with open(path, newline="", encoding="utf-8", errors="surrogateescape") as f:
        r = csv.reader(f)
        head = next(r)
        return head, list(r)


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        print(__doc__)
        return 2
    ref, new = a[0], a[1]
    names = a[2:] or ["all_runs", "per_core", "per_cluster", "memhome", "datalink"]
    bad = 0
    for name in names:
        rh, rr = load(os.path.join(ref, name + ".csv"))
        nh, nr = load(os.path.join(new, name + ".csv"))
        missing = [c for c in rh if c not in nh]
        added = [c for c in nh if c not in rh]
        idx = [(c, rh.index(c), nh.index(c)) for c in rh if c in nh]
        diffs = []
        if len(rr) != len(nr):
            diffs.append(f"{len(nr)} rows, reference has {len(rr)}")
        for i, (x, y) in enumerate(zip(rr, nr)):
            for c, ri, ni in idx:
                if x[ri] != y[ni]:
                    diffs.append(f"row {i + 2} column {c}: '{x[ri]}' -> '{y[ni]}'")
        ok = not missing and not diffs
        bad += not ok
        print(f"{'OK  ' if ok else 'DIFF'} {name}.csv: {len(rr)} rows, {len(idx)} reference "
              f"columns compared" + (f"; new columns: {' '.join(added)}" if added else ""))
        if missing:
            print(f"     missing columns: {' '.join(missing)}")
        for dd in diffs[:10]:
            print("     " + dd)
        if len(diffs) > 10:
            print(f"     ... {len(diffs) - 10} more")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
