#!/usr/bin/env python3
"""Tables for grouped_char (and the per-run summary for grouped_verify).

Reads every <label>.txt (stripped) or <label>.log (raw) in the given
directories. Per run: status, wall cycles (sum over LAUNCH lines), core idle %,
the dispatch line's CTAs and steals per chiplet, and, from the core-side
CTATRACE lines matched with the test's GGEMM_WORK line, each chiplet's CTAs
and work (row tiles) as it actually ran.

Usage: analyze.py [--summary] DIR [DIR ...]
  --summary  one line per run (any label), no comparison tables
Labels g_<point>_s<seed>_<cfg>[_lat<L>] give the comparison tables.
"""
import argparse
import glob
import os
import re
import sys

CFG_ORDER = ["d0", "d1", "d2", "d3b1", "d3b0", "d3b1p100", "d4o", "d4s", "d3b2s", "d4t"]
CFG_NAME = {
    "d0": "mode 0 (central)", "d1": "mode 1 (contiguous)", "d2": "mode 2 (interleaved)",
    "d3b1": "mode 3, interleaved base, pool 25", "d3b0": "mode 3, contiguous base, pool 25",
    "d3b1p100": "mode 3, interleaved base, pool 100", "d4o": "mode 4, oracle table",
    "d4s": "mode 4, stale table", "d3b2s": "mode 3, stale table base, pool 25",
    "d4t": "mode 4, N-tile table (no loads)",
}


def parse(path):
    txt = open(path, errors="replace").read()
    r = {"label": os.path.splitext(os.path.basename(path))[0], "path": path}
    r["passed"] = bool(re.search(r"^PASSED!?$", txt, re.M))
    walls = [int(x) for x in re.findall(r"^LAUNCH: wall_cycles=(\d+), core_idle_cycles=(?:\d+), cores=\d+", txt, re.M)]
    idles = [int(x) for x in re.findall(r"^LAUNCH: wall_cycles=\d+, core_idle_cycles=(\d+), cores=\d+", txt, re.M)]
    cores = re.findall(r"^LAUNCH: wall_cycles=\d+, core_idle_cycles=\d+, cores=(\d+)", txt, re.M)
    r["cycles"] = sum(walls) if walls else None
    r["cores"] = int(cores[0]) if cores else None
    r["idle"] = (100.0 * sum(idles) / (r["cores"] * sum(walls))) if walls else None
    m = re.search(r"^LAUNCH: dispatch=(\w+).*?ctas_per_chiplet=(\d+(?:,\d+)*)(?:, stolen_per_chiplet=(\d+(?:,\d+)*))?", txt, re.M)
    r["dispatch"] = m.group(1) if m else ("central" if walls else None)
    r["kmu_ctas"] = [int(x) for x in m.group(2).split(",")] if m else None
    r["stolen"] = [int(x) for x in m.group(3).split(",")] if m and m.group(3) else None
    m = re.search(r"GGEMM_WORK: grid=(\d+),(\d+),(\d+) rows_per_tile=\d+ work=([\d,]+)", txt)
    r["work"] = None
    if m:
        gx, gy, gz = (int(m.group(i)) for i in (1, 2, 3))
        work = [int(x) for x in m.group(4).split(",")]
        r["work"] = work
        r["grid"] = (gx, gy, gz)
    r["trace"] = [tuple(int(v) for v in t) for t in
                  re.findall(r"CTATRACE: core=(\d+) ctx=\d+ block=(\d+),(\d+),(\d+)", txt)]
    m = re.search(r"^Error: (.*)$", txt, re.M) or re.search(r"(option requires an argument -- '\w')", txt)
    r["error"] = m.group(1) if m else None
    return r


def per_chiplet(r, C):
    if not r["trace"] or r["work"] is None or not r["cores"]:
        return None, None
    K = r["cores"] // C
    gx, gy, _ = r["grid"]
    n, w = [0] * C, [0] * C
    for core, x, y, z in r["trace"]:
        g = x + gx * (y + gy * z)
        n[core // K] += 1
        w[core // K] += r["work"][g]
    return n, w


def core_imbalance(r):
    """Busiest core's work over the mean per core, from CTATRACE."""
    if not r["trace"] or r["work"] is None or not r["cores"]:
        return None
    gx, gy, _ = r["grid"]
    w = [0] * r["cores"]
    for core, x, y, z in r["trace"]:
        w[core] += r["work"][x + gx * (y + gy * z)]
    return max(w) / (sum(w) / len(w))


def label_key(label):
    m = re.match(r"g_(4x\d+)_s(\d+)_(\w+?)(?:_lat(\d+))?$", label)
    if not m:
        return None
    return m.group(1), int(m.group(2)), m.group(3), int(m.group(4) or 21)


def fmt(n):
    return f"{n:,}" if n is not None else "—"


def pct(a, b):
    return f"{100.0 * (a - b) / b:+.1f}%"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--summary", action="store_true")
    ap.add_argument("dirs", nargs="+")
    a = ap.parse_args()
    runs = []
    for d in a.dirs:
        files = sorted(glob.glob(os.path.join(d, "*.txt")) + glob.glob(os.path.join(d, "*.log")))
        runs += [parse(f) for f in files if not os.path.basename(f).startswith(("queue", "LINK"))]
    if a.summary:
        print("| Label | Status | Cycles | Idle | KMU CTAs per chiplet | Stolen | Traced CTAs / work per chiplet |")
        print("|---|---|---|---|---|---|---|")
        for r in runs:
            m = re.search(r"_(\d+)x(\d+)_", r["label"])
            C = int(m.group(1)) if m else (len(r["kmu_ctas"]) if r["kmu_ctas"] else None)
            n, w = per_chiplet(r, C) if C else (None, None)
            st = "PASSED" if r["passed"] else ("refused: " + r["error"] if r["error"] else "FAILED")
            idle = "" if r["idle"] is None else f"{r['idle']:.1f}%"
            print(f"| {r['label']} | {st} | {fmt(r['cycles'])} | {idle} | "
                  f"{'-'.join(map(str, r['kmu_ctas'])) if r['kmu_ctas'] else ''} | "
                  f"{'-'.join(map(str, r['stolen'])) if r['stolen'] else ''} | "
                  f"{('-'.join(map(str, n)) + ' / ' + '-'.join(map(str, w))) if n else ''} |")
        return

    by = {}
    for r in runs:
        k = label_key(r["label"])
        if k:
            by[k] = r
    bad = [r["label"] for r in runs if label_key(r["label"]) and not r["passed"]]
    print(f"{len(by)} runs; not passed: {bad if bad else 'none'}\n")
    points = sorted({(k[0], k[1]) for k in by if k[3] == 21})
    shapes = sorted({k[0] for k in by})
    seeds = sorted({k[1] for k in by})

    print("## Cycles at data-link latency 21\n")
    print("| Point | Seed | " + " | ".join(CFG_ORDER) + " |")
    print("|---|---|" + "---|" * len(CFG_ORDER))
    for sh, s in points:
        row = [fmt(by[(sh, s, c, 21)]["cycles"]) if (sh, s, c, 21) in by else "—" for c in CFG_ORDER]
        print(f"| {sh} | {s} | " + " | ".join(row) + " |")

    print("\n## Each configuration against the best static split, the stale table and the oracle table\n")
    print("Best static = the faster of modes 1 and 2. Negative is faster.\n")
    print("| Point | Seed | Best static | " + " | ".join(f"{c}: vs static / stale / oracle" for c in CFG_ORDER) + " |")
    print("|---|---|---|" + "---|" * len(CFG_ORDER))
    for sh, s in points:
        g = lambda c: by.get((sh, s, c, 21), {}).get("cycles")
        bs = min(x for x in (g("d1"), g("d2")) if x)
        bsn = "d1" if g("d1") == bs else "d2"
        cells = []
        for c in CFG_ORDER:
            v = g(c)
            cells.append("—" if v is None else f"{pct(v, bs)} / {pct(v, g('d4s'))} / {pct(v, g('d4o'))}")
        print(f"| {sh} | {s} | {fmt(bs)} ({bsn}) | " + " | ".join(cells) + " |")

    print("\n## Per chiplet: CTAs and work (row tiles) as run, from CTATRACE; steals from the LAUNCH line\n")
    print("| Point | Seed | Config | Cycles | Idle | CTAs per chiplet | Work per chiplet | Busiest chiplet / mean | Busiest core / mean | Stolen |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for sh, s in points:
        for c in CFG_ORDER:
            r = by.get((sh, s, c, 21))
            if not r:
                continue
            n, w = per_chiplet(r, 4)
            imb = max(w) / (sum(w) / len(w)) if w else None
            ci = core_imbalance(r)
            print(f"| {sh} | {s} | {c} | {fmt(r['cycles'])} | {r['idle']:.1f}% | {'-'.join(map(str, n)) if n else ''} | "
                  f"{'-'.join(map(str, w)) if w else ''} | {'' if imb is None else f'{imb:.3f}'} | {'' if ci is None else f'{ci:.2f}'} | "
                  f"{'-'.join(map(str, r['stolen'])) if r['stolen'] else ''} |")

    print("\n## Headline: each kind of dispatch against the best static split (negative is faster)\n")
    print("| Point | Seed | Best static | Mode 0 | Best mode 3, no table | Stale table (mode 4) | Mode 3 on stale table "
          "| N-tile table (mode 4) | Oracle table (mode 4) |")
    print("|---|---|---|---|---|---|---|---|---|")
    for sh, s in points:
        g = lambda c: by.get((sh, s, c, 21), {}).get("cycles")
        bs = min(g("d1"), g("d2"))
        bsn = "mode 1" if g("d1") == bs else "mode 2"
        m3 = min((g(c), c) for c in ("d3b1", "d3b0", "d3b1p100"))
        cell = lambda v: f"{fmt(v)} ({pct(v, bs)})" if v else "—"
        print(f"| {sh} | {s} | {fmt(bs)} ({bsn}) | {cell(g('d0'))} | {cell(m3[0])} [{m3[1]}] | {cell(g('d4s'))} | "
              f"{cell(g('d3b2s'))} | {cell(g('d4t'))} | {cell(g('d4o'))} |")

    lats = sorted({k[3] for k in by})
    if len(lats) > 1:
        print("\n## Timing noise, 4x4: cycles at data-link latency " + " / ".join(map(str, lats)) + "\n")
        print("| Seed | " + " | ".join(CFG_ORDER) + " |")
        print("|---|" + "---|" * len(CFG_ORDER))
        for s in seeds:
            cells = []
            for c in CFG_ORDER:
                vs = [by.get(("4x4", s, c, L), {}).get("cycles") for L in lats]
                cells.append(" / ".join(fmt(v) for v in vs))
            print(f"| {s} | " + " | ".join(cells) + " |")
        print("\nSpread over the three latencies, (max - min) / min, 4x4:\n")
        print("| Seed | " + " | ".join(CFG_ORDER) + " |")
        print("|---|" + "---|" * len(CFG_ORDER))
        for s in seeds:
            cells = []
            for c in CFG_ORDER:
                vs = [by.get(("4x4", s, c, L), {}).get("cycles") for L in lats]
                cells.append(f"{100.0 * (max(vs) - min(vs)) / min(vs):.1f}%" if all(vs) else "—")
            print(f"| {s} | " + " | ".join(cells) + " |")
        print("\nRank of each configuration at each latency (1 = fastest), 4x4:\n")
        print("| Seed | Latency | Order, fastest first |")
        print("|---|---|---|")
        for s in seeds:
            for L in lats:
                vals = [(by[("4x4", s, c, L)]["cycles"], c) for c in CFG_ORDER if ("4x4", s, c, L) in by]
                vals.sort()
                print(f"| {s} | {L} | " + ", ".join(f"{c} {v:,}" for v, c in vals) + " |")


if __name__ == "__main__":
    main()
