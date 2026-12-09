#!/usr/bin/env python3
"""Tabulate study runs per point: chain cycles (sum of LAUNCH wall_cycles),
change against the best of modes 0, 1 and 2, idle share (core_idle_cycles over
cores x wall), link reads, and CTAs / stolen per chiplet summed over launches.

Usage: study_table.py LOGDIR LIST [LIST ...]   (lists in run_cases.sh format)
Points are the label up to `_d<digit>`; a point's static modes are its
`_d0`, `_d1`, `_d2` runs (from any list given).
"""
import os
import re
import sys
from collections import OrderedDict


def parse(path):
    walls, idle, cw, rd = [], 0, 0, 0
    ctas, stolen, ok = None, None, False
    for l in open(path, errors="replace"):
        m = re.match(r"LAUNCH: wall_cycles=(\d+), core_idle_cycles=(\d+), cores=(\d+)", l)
        if m:
            w, i, c = map(int, m.groups())
            walls.append(w)
            idle += i
            cw += c * w
        m = re.match(r"LAUNCH: dispatch=", l)
        if m:
            for key in ("ctas", "stolen"):
                mm = re.search(key + r"_per_chiplet=([0-9]+(?:,[0-9]+)*)", l)
                if mm:
                    v = [int(x) for x in mm.group(1).split(",")]
                    if key == "ctas":
                        ctas = v if ctas is None else [a + b for a, b in zip(ctas, v)]
                    else:
                        stolen = v if stolen is None else [a + b for a, b in zip(stolen, v)]
        m = re.match(r"DATALINK: link=.* req_rd=(\d+)/", l)
        if m:
            rd += int(m.group(1))
        if l.startswith("PASSED!"):
            ok = True
    if not walls:
        return None
    return dict(total=sum(walls), per=walls, idle=100.0 * idle / cw, rd=rd, ctas=ctas, stolen=stolen, ok=ok)


def main():
    d = sys.argv[1]
    labels = []
    for lst in sys.argv[2:]:
        for l in open(lst):
            if l.strip() and not l.startswith("#"):
                labels.append(l.split()[0])
    runs = OrderedDict((lab, parse(os.path.join(d, lab + ".log"))) for lab in labels
                       if os.path.exists(os.path.join(d, lab + ".log")))
    points = OrderedDict()
    for lab in runs:
        p = re.match(r"(.*?)_d\d", lab).group(1)
        points.setdefault(p, []).append(lab)
    for p, labs in points.items():
        stat = [runs.get(f"{p}_d{i}") for i in range(3)]
        best = min(r["total"] for r in stat if r) if any(stat) else None
        print(f"## {p}" + (f"  (best static {best:,})" if best else ""))
        print(f"  {'run':28} {'cycles':>9} {'vs best':>8} {'idle':>6} {'link_rd':>7}  ctas / stolen")
        for lab in labs:
            r = runs[lab]
            if r is None:
                print(f"  {lab[len(p) + 1:]:28} NO OUTPUT")
                continue
            vs = f"{100.0 * (r['total'] / best - 1):+.1f}%" if best else ""
            cs = ",".join(map(str, r["ctas"])) if r["ctas"] else "-"
            st = ",".join(map(str, r["stolen"])) if r["stolen"] else "-"
            flag = "" if r["ok"] else "  NOT PASSED"
            print(f"  {lab[len(p) + 1:]:28} {r['total']:>9,} {vs:>8} {r['idle']:5.2f}% {r['rd']:>7}  {cs} / {st}{flag}")
        print()


if __name__ == "__main__":
    main()
