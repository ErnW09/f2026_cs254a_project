#!/usr/bin/env python3
"""Compare each regenerated run with its committed version, value by value.

Usage: scripts/rerun/compare.py [--list FILE] [--runs DIR] [--rev REV] [--only REGEX]
                                [--out FILE]
  --rev   the committed version to compare with (default HEAD)
  --out   write the full report here too

For every run of the list (status 'run') whose results/runs/<set>/<label>.txt
differs from <rev>, it compares the lines that carry results:
  LAUNCH (wall-cycles and dispatch lines), DATALINK, MEMHOME, BOUNDARY,
  CTRLLINK and PERF lines, key by key; the run's status (PASSED / FAILED /
  BUILD_FAILED / ...); dispatch-table errors and static-assert messages, with
  paths removed.
Lines are matched in order within each kind (e.g. 'DATALINK: link=',
'PERF: core3: dcache:'). Allowed, and reported by category:
  hex      the old run printed its SimX lines in hexadecimal (tabulate_runs.py
           detects it); old values are read as hex (Vortex e16eda7 prints them
           in decimal)
  appended keys the new line has after the old line's keys (e.g.
           wr_real_bytes, entries), or a kind of line the old run did not
           print at all (e.g. 'LAUNCH: dispatch=', BOUNDARY)
Anything else is a DIFF and is listed with both values. Exit 1 on any DIFF.
"""
import argparse
import csv
import importlib.util
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(HERE))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("tabulate_runs", os.path.join(PROJ, "scripts", "tabulate_runs.py"))
tab = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tab)

PREFIX = ("LAUNCH:", "DATALINK:", "MEMHOME:", "BOUNDARY:", "CTRLLINK:", "PERF:")
SIMX_HEX = ("LAUNCH:", "DATALINK:", "MEMHOME:")   # printed through the shared stream


def kind(line):
    m = re.match(r"^(PERF: core\d+: \w+:|PERF: \w+:|[A-Z]+: \w+)", line)
    k = m.group(1) if m else line.split(" ", 1)[0]
    return re.sub(r"core\d+", "coreN", k)


def lines_of(text):
    out = defaultdict(list)
    errs = []
    for l in text.splitlines():
        if l.startswith(PREFIX):
            out[kind(l)].append(l)
        elif re.match(r"^Error: dispatch table ", l):
            errs.append(re.sub(r"^Error: dispatch table \S*?([^/\s]+)(:\d+)?:", r"Error: dispatch table \1\2:", l))
        elif "static assertion failed" in l:
            errs.append(l[l.index("static assertion failed"):])
    return out, errs


def same_value(o, n, hexrun):
    if o == n:
        return True
    if not hexrun:
        return False
    po, pn = re.split(r"([/,])", o), re.split(r"([/,])", n)
    if len(po) != len(pn):
        return False
    for x, y in zip(po, pn):
        if x == y:
            continue
        if re.fullmatch(r"[0-9a-f]+", x) and re.fullmatch(r"\d+", y) and int(x, 16) == int(y):
            continue
        return False
    return True


def compare(old, new, set_name, label):
    """Return (diffs, categories)."""
    cats, diffs = Counter(), []
    o_row = tab.parse_run(old.splitlines(), set_name, label, {})[0]
    n_row = tab.parse_run(new.splitlines(), set_name, label, {})[0]
    hexrun = o_row["notes"].startswith("hex")
    if o_row["status"] != n_row["status"]:
        diffs.append(f"status {o_row['status']} -> {n_row['status']}")
    ol, oe = lines_of(old)
    nl, ne = lines_of(new)
    if oe != ne:
        diffs.append(f"errors {oe} -> {ne}")
    for k in sorted(set(ol) | set(nl)):
        a, b = ol.get(k, []), nl.get(k, [])
        if not a:
            cats[f"new line kind '{k}'"] += 1
            continue
        if not b:
            diffs.append(f"'{k}' lines missing ({len(a)} in old)")
            continue
        if len(a) != len(b):
            diffs.append(f"'{k}': {len(a)} lines -> {len(b)}")
        for x, y in zip(a, b):
            kx, ky = tab.kv_list(x), tab.kv_list(y)
            dx, dy = dict(kx), dict(ky)
            for key, v in kx:
                if key not in dy:
                    diffs.append(f"'{k}' lost {key}: {x}")
                    break
                if not same_value(v, dy[key], hexrun and x.startswith(SIMX_HEX)):
                    diffs.append(f"{key}: {v} -> {dy[key]} in '{x}' / '{y}'")
                    break
                if v != dy[key]:
                    cats["hex -> decimal"] += 1
            extra = [key for key, _ in ky if key not in dx]
            if extra:
                cats["appended " + ",".join(extra)] += 1
            if not kx and x != y:   # a line with no key=value pairs
                diffs.append(f"'{x}' -> '{y}'")
    return diffs, cats


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--list", default=os.path.join(HERE, "runlist.tsv"))
    ap.add_argument("--runs", default=os.path.join(PROJ, "results", "runs"))
    ap.add_argument("--rev", default="HEAD")
    ap.add_argument("--only")
    ap.add_argument("--out")
    a = ap.parse_args()
    with open(a.list) as f:
        rows = [r for r in csv.DictReader([l for l in f if not l.startswith("#")], delimiter="\t")
                if r["status"] == "run"]
    if a.only:
        rows = [r for r in rows if re.search(a.only, f"{r['set']}/{r['label']}")]
    report, per_set = [], defaultdict(Counter)
    total_cats = Counter()
    for r in rows:
        rel = f"results/runs/{r['set']}/{r['label']}.txt"
        new = open(os.path.join(PROJ, rel), errors="surrogateescape").read()
        p = subprocess.run(["git", "show", f"{a.rev}:{rel}"], cwd=PROJ, capture_output=True,
                           text=True, errors="surrogateescape")
        if p.returncode:
            per_set[r["set"]]["no old file"] += 1
            report.append(f"NOOLD {r['set']}/{r['label']}")
            continue
        old = p.stdout
        if "### rerun " not in new:
            per_set[r["set"]]["not regenerated"] += 1
            continue
        diffs, cats = compare(old, new, r["set"], r["label"])
        total_cats.update(cats)
        if diffs:
            per_set[r["set"]]["differ"] += 1
            report.append(f"DIFF {r['set']}/{r['label']} [{r['link_map']}]")
            report += ["    " + d for d in diffs[:6]] + (["    ..."] if len(diffs) > 6 else [])
        else:
            tag = "identical" if not cats else "same values (" + "; ".join(sorted(cats)) + ")"
            per_set[r["set"]]["identical" if not cats else "same values"] += 1
            report.append(f"OK   {r['set']}/{r['label']}: {tag}")
    lines = report + ["", "per set:"]
    for s in sorted(per_set):
        lines.append(f"  {s}: " + ", ".join(f"{k} {v}" for k, v in sorted(per_set[s].items())))
    lines.append("categories over all runs: " + "; ".join(f"{k} x{v}" for k, v in sorted(total_cats.items())))
    text = "\n".join(lines) + "\n"
    if a.out:
        open(a.out, "w").write(text)
    print(text)
    return 1 if any(c["differ"] for c in per_set.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
