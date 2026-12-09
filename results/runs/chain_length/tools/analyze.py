#!/usr/bin/env python3
"""Tables for the A1-A3 experiment sets, from results/all_runs.csv.

Usage: scripts/experiments/analyze.py [--csv results/all_runs.csv] [SET ...]
  SET: equal_cores, launch_depth, chain_length (default: all three)
Prints one markdown table group per set ("cycles" = the chain's wall clock,
the sum of the LAUNCH wall_cycles; "idle" = core idle share; "link rd" = data
link read requests over the chain).
"""
import argparse
import csv
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(HERE))
DNAME = {"0": "central", "1": "contiguous", "2": "interleaved", "3": "mode 3"}


def load(path, set_name):
    with open(path, newline="") as f:
        return {r["label"]: r for r in csv.DictReader(f) if r["set"] == set_name}


def pct(a, b):
    return 100.0 * (a - b) / b


def i(r, c):
    return int(r[c]) if r.get(c) not in (None, "") else 0


def equal_cores(R):
    out = []
    for total, shapes in ((8, ((2, 4), (4, 2))), (16, ((2, 8), (4, 4)))):
        mono = R[f"c1x{total}_mono"]
        mw = i(mono, "wall_cycles")
        out.append(f"\n#### {total} cores (monolithic 1x{total}: {mw:,} cycles, idle {mono['idle_pct']}%)\n")
        out.append("| build | link | dispatch | cycles | vs monolithic | idle % | link rd |")
        out.append("|---|---|---|---|---|---|---|")
        for c, k in shapes:
            for lk in ("nolink", "link"):
                for d in ("0", "1", "2", "3"):
                    r = R[f"c{c}x{k}_{lk}_d{d}"]
                    w = i(r, "wall_cycles")
                    out.append(f"| {c}x{k} | {'on' if lk == 'link' else 'off'} | {DNAME[d]} | {w:,} | "
                               f"{pct(w, mw):+.2f}% | {r['idle_pct']} | {r['link_rd'] or '-'} |")
            for d in ("0", "3"):
                vals = [i(R[f"c{c}x{k}_link_d{d}_lat{lat}"], "wall_cycles") for lat in (20, 22)]
                base = i(R[f"c{c}x{k}_link_d{d}"], "wall_cycles")
                out.append(f"| {c}x{k} | on, latency 20 / 21 / 22 | {DNAME[d]} | "
                           f"{vals[0]:,} / {base:,} / {vals[1]:,} | "
                           f"{pct(vals[0], base):+.2f}% / 0 / {pct(vals[1], base):+.2f}% (vs 21) | | |")
    return out


def launch_depth(R):
    out = []
    for c, k in ((4, 4), (4, 8)):
        out.append(f"\n#### {c}x{k}, link on: cycles (idle %) by launch-buffer depth\n")
        out.append("| dispatch | control latency | depth 1 | depth 2 | depth 4 | depth 8 |")
        out.append("|---|---|---|---|---|---|")
        for d in ("0", "3"):
            for L in ("1", "16"):
                cells = []
                for D in ("1", "2", "4", "8"):
                    r = R[f"c{c}x{k}_d{d}_L{L}_D{D}"]
                    extra = f", stolen {r['ctas_stolen']}" if d == "3" else ""
                    cells.append(f"{i(r, 'wall_cycles'):,} ({r['idle_pct']}{extra})")
                out.append(f"| {DNAME[d]} | {L} | " + " | ".join(cells) + " |")
        for d in ("1", "2"):
            cells = []
            for D in ("1", "2", "4", "8"):
                r = R.get(f"c{c}x{k}_d{d}_L1_D{D}")
                cells.append(f"{i(r, 'wall_cycles'):,} ({r['idle_pct']})" if r else "")
            out.append(f"| {DNAME[d]} | 1 | " + " | ".join(cells) + " |")
    out.append("\n#### 4x4, link on, chiplet 3 slow (42 cycles, 64 B/cycle), mode 3, latency 1\n")
    out.append("| depth | cycles | idle % | stolen | CTAs per chiplet (last launch) |")
    out.append("|---|---|---|---|---|")
    for D in ("1", "2", "4", "8"):
        r = R[f"c4x4_d3_L1_D{D}_slow3_42"]
        out.append(f"| {D} | {i(r, 'wall_cycles'):,} | {r['idle_pct']} | {r['ctas_stolen']} | "
                   f"{per_chiplet(r)} |")
    return out


LAUNCHES = None


def per_chiplet(r):
    global LAUNCHES
    if LAUNCHES is None:
        with open(os.path.join(PROJ, "results", "launches.csv"), newline="") as f:
            LAUNCHES = list(csv.DictReader(f))
    rows = [l for l in LAUNCHES if l["set"] == r["set"] and l["label"] == r["label"]]
    return rows[-1]["ctas_per_chiplet"] if rows else ""


def chain_length(R):
    out = ["\n#### 4x4, 64x64, link on: cycles per kernel, and the boundary's share of the chain\n",
           "| chain | dispatch | no boundary: cycles/kernel | hub barrier (L=16): cycles/kernel | boundary share | "
           "host round trip (L=16): cycles/kernel | boundary share |",
           "|---|---|---|---|---|---|---|"]
    for ch in ("1", "3", "6", "12"):
        for d in ("0", "2", "3"):
            r0 = R[f"c4x4_ch{ch}_d{d}_kb0"]
            rh = R[f"c4x4_ch{ch}_d{d}_kb1_L16hub"]
            rs = R[f"c4x4_ch{ch}_d{d}_kb1_L16host"]
            n = int(ch)

            def share(r):
                w = i(r, "wall_cycles")
                return f"{100.0 * i(r, 'boundary_cycles') / w:.2f}% ({i(r, 'boundary_cycles'):,})"
            out.append(f"| {ch} | {DNAME[d]} | {i(r0, 'wall_cycles') / n:,.0f} | "
                       f"{i(rh, 'wall_cycles') / n:,.0f} ({pct(i(rh, 'wall_cycles'), i(r0, 'wall_cycles')):+.2f}%) | "
                       f"{share(rh)} | {i(rs, 'wall_cycles') / n:,.0f} "
                       f"({pct(i(rs, 'wall_cycles'), i(r0, 'wall_cycles')):+.2f}%) | {share(rs)} |")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--csv", default=os.path.join(PROJ, "results", "all_runs.csv"))
    ap.add_argument("sets", nargs="*", default=["equal_cores", "launch_depth", "chain_length"])
    a = ap.parse_args()
    fn = {"equal_cores": equal_cores, "launch_depth": launch_depth, "chain_length": chain_length}
    for s in a.sets:
        R = load(a.csv, s)
        bad = [l for l, r in R.items() if r["status"] != "PASSED"]
        print(f"### {s} ({len(R)} runs{', not passed: ' + ' '.join(bad) if bad else ', all passed'})")
        print("\n".join(fn[s](R)))
        print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
