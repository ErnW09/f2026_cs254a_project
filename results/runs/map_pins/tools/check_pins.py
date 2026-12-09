#!/usr/bin/env python3
"""Check a run against its dispatch table, from the core side.

With VORTEX_CTA_TRACE=1 every core prints one line per CTA it admits:
    CTATRACE: core=<global core id> ctx=<launch context> block=<x>,<y>,<z>
This script maps each block to its CTA group (the table's numbering: x first,
cluster_dim groups), finds the table section of that launch (launches are
numbered in order of their context ids), and checks that the CTA ran on a
core of the entry's chiplet (core // K) and, for a pinned entry, on the
pinned core (core % K). It also checks that every group of every launch ran
exactly cluster-size CTAs.

Usage: check_pins.py LOG TABLE -K CORES_PER_CHIPLET [--cluster X Y Z] [--launches N]
Exit status 1 on any mismatch.
"""
import argparse
import re
import sys
from collections import defaultdict


def load_table(path):
    sections, cur = [], None
    for raw in open(path):
        line = raw.split("#")[0].split()
        if not line:
            continue
        if line[0] == "launch":
            cur = {"launch": int(line[1]), "grid": None, "entries": {}}
            sections.append(cur)
            continue
        if cur is None:
            cur = {"launch": 0, "grid": None, "entries": {}}
            sections.append(cur)
        if line[0] == "grid":
            cur["grid"] = tuple(int(x) for x in line[1:4])
            continue
        g, c, core = int(line[0]), int(line[1]), line[2]
        cur["entries"][g] = (c, None if core == "-" else int(core))
    return sections


def section_for(sections, launch):
    best = None
    for s in sections:
        if s["launch"] <= launch:
            best = s
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("log")
    ap.add_argument("table")
    ap.add_argument("-K", type=int, required=True)
    ap.add_argument("--cluster", nargs=3, type=int, default=[1, 1, 1])
    a = ap.parse_args()
    sections = load_table(a.table)
    ctx_order, runs = [], defaultdict(list)
    for l in open(a.log, errors="replace"):
        m = re.search(r"CTATRACE: core=(\d+) ctx=(\d+) block=(\d+),(\d+),(\d+)", l)
        if not m:
            continue
        core, ctx = int(m.group(1)), int(m.group(2))
        blk = tuple(int(m.group(i)) for i in (3, 4, 5))
        if ctx not in ctx_order:
            ctx_order.append(ctx)
        runs[ctx].append((core, blk))
    bad = 0
    total = pinned_ok = any_ok = 0
    for launch, ctx in enumerate(ctx_order):
        sec = section_for(sections, launch)
        gx, gy, gz = sec["grid"]
        cx, cy, cz = a.cluster
        GX, GY = gx // cx, gy // cy
        count = defaultdict(int)
        for core, (x, y, z) in runs[ctx]:
            g = x // cx + GX * (y // cy + GY * (z // cz))
            count[g] += 1
            chiplet, pin = sec["entries"][g]
            total += 1
            if core // a.K != chiplet or (pin is not None and core % a.K != pin):
                bad += 1
                print(f"MISMATCH launch {launch} group {g}: ran on core {core} "
                      f"(chiplet {core // a.K}, core {core % a.K}), table says chiplet {chiplet} core {pin}")
            elif pin is not None:
                pinned_ok += 1
            else:
                any_ok += 1
        size = cx * cy * cz
        for g in sec["entries"]:
            if count[g] != size:
                bad += 1
                print(f"MISMATCH launch {launch} group {g}: {count[g]} CTAs ran, expected {size}")
    print(f"{'OK' if bad == 0 and total else 'FAIL'}: {len(ctx_order)} launches, {total} CTAs traced; "
          f"{pinned_ok} on their pinned core, {any_ok} unpinned on the right chiplet, {bad} mismatches")
    sys.exit(0 if bad == 0 and total else 1)


if __name__ == "__main__":
    main()
