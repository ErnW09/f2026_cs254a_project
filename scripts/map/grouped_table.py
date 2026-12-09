#!/usr/bin/env python3
"""Write a dispatch table for the grouped_gemm test from its printed work.

The test prints one line with every CTA group's work in walk order (x first):
    GGEMM_WORK: grid=<x>,<y>,<z> rows_per_tile=<b> work=w0,w1,...
(scripts/grouped_gemm_gate.py --emit-work SEED prints the same line without a
run.) This script assigns the groups to chiplets by longest processing time
first: groups in decreasing work (lowest group id first on a tie), each to the
chiplet with the least work so far (lowest id on a tie). Each chiplet issues
its groups in that order, heaviest first, on any of its cores ('-').

The table is in the format of vortex sim/simx/kmu/dispatch_table.h, with the
grid line, and holds for any cores per chiplet. Built from the same seed as the
run it is an "oracle" table; built from another seed, a "stale" one.

--policy ntile ignores the work: group (x, y, z) goes to chiplet y % C (its
N-tile), each chiplet's groups in walk order. Every expert's N-tiles are then
dealt evenly over the chiplets, which balances any token counts when the
N-tile count is a multiple of C: a split that knows the kernel's structure but
not the loads.

Usage: grouped_table.py WORKFILE -C CHIPLETS [-o OUT] [--policy lpt|ntile] [--overhead H]
  WORKFILE   a run log or any file holding one GGEMM_WORK line
  --overhead lpt: add H to every group's work before assigning (default 0)
"""
import argparse
import re
import sys


def read_work(path):
    found = []
    for line in open(path, errors="replace"):
        m = re.search(r"GGEMM_WORK: grid=(\d+),(\d+),(\d+) rows_per_tile=(\d+) work=([\d,]+)\s*$", line)
        if m:
            found.append(m)
    if len(found) != 1:
        raise SystemExit(f"{path}: expected one GGEMM_WORK line, found {len(found)}")
    m = found[0]
    grid = tuple(int(m.group(i)) for i in (1, 2, 3))
    work = [int(x) for x in m.group(5).split(",")]
    if len(work) != grid[0] * grid[1] * grid[2]:
        raise SystemExit(f"{path}: {len(work)} work values for grid {grid}")
    return grid, int(m.group(4)), work


def lpt(work, C, overhead):
    order = sorted(range(len(work)), key=lambda g: (-work[g], g))
    load = [0.0] * C
    lists = [[] for _ in range(C)]
    for g in order:
        k = min(range(C), key=lambda c: (load[c], c))
        load[k] += work[g] + overhead
        lists[k].append(g)
    return lists


def ntile(grid, C):
    gx, gy, gz = grid
    lists = [[] for _ in range(C)]
    for g in range(gx * gy * gz):
        lists[(g // gx) % gy % C].append(g)
    return lists


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("workfile")
    ap.add_argument("-C", type=int, required=True, help="chiplets (clusters)")
    ap.add_argument("-o", "--out")
    ap.add_argument("--policy", choices=["lpt", "ntile"], default="lpt")
    ap.add_argument("--overhead", type=float, default=0.0)
    a = ap.parse_args()
    if a.C < 1:
        raise SystemExit("-C must be at least 1")
    grid, rows, work = read_work(a.workfile)
    lists = lpt(work, a.C, a.overhead) if a.policy == "lpt" else ntile(grid, a.C)
    sums = [sum(work[g] for g in l) for l in lists]
    mean = sum(sums) / a.C
    f = open(a.out, "w") if a.out else sys.stdout
    f.write(f"# grouped_table.py {' '.join(sys.argv[1:])}\n")
    f.write(f"# grid {grid[0]}x{grid[1]}x{grid[2]}, {len(work)} groups, rows_per_tile {rows}, "
            f"total work {sum(work)} row tiles\n")
    name = "LPT" if a.policy == "lpt" else "N-tile % C, walk order,"
    f.write(f"# {name} over {a.C} chiplets: work {'-'.join(map(str, sums))} "
            f"(busiest / mean {max(sums) / mean:.3f}), groups {'-'.join(str(len(l)) for l in lists)}\n")
    f.write(f"grid {grid[0]} {grid[1]} {grid[2]}\n")
    for k, l in enumerate(lists):
        for g in l:
            f.write(f"{g} {k} -\n")
    if a.out:
        f.close()
        print(f"wrote {a.out}: work per chiplet {'-'.join(map(str, sums))}", file=sys.stderr)


if __name__ == "__main__":
    main()
