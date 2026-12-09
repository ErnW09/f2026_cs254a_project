#!/usr/bin/env python3
"""Compare runs pairwise: every LAUNCH, DATALINK, MEMHOME, PERF, BOUNDARY and
CTRLLINK line, and PASSED!, must be equal, except the `LAUNCH: dispatch=`
line, of which only ctas_per_chiplet and stolen_per_chiplet are compared.

Usage: cmp_pairs.py LOGDIR A=B [A=B ...]     (labels; logs are LOGDIR/<label>.log)
"""
import re
import sys

KEEP = re.compile(r"^(LAUNCH|DATALINK|MEMHOME|PERF|BOUNDARY|CTRLLINK):|^PASSED!")


def lines(path):
    out = []
    for l in open(path, errors="replace"):
        l = l.rstrip("\n")
        if not KEEP.match(l):
            continue
        if l.startswith("LAUNCH: dispatch="):
            keep = re.findall(r"((?:ctas|stolen)_per_chiplet=[0-9]+(?:,[0-9]+)*)", l)
            l = "LAUNCH: dispatch " + " ".join(keep)
        out.append(l)
    return out


def total(ls):
    return sum(int(re.search(r"wall_cycles=(\d+)", l).group(1)) for l in ls if l.startswith("LAUNCH: wall"))


def main():
    d = sys.argv[1]
    bad = 0
    for pair in sys.argv[2:]:
        a, b = pair.split("=")
        la, lb = lines(f"{d}/{a}.log"), lines(f"{d}/{b}.log")
        ok = la == lb and any(l.startswith("PASSED") for l in la)
        print(f"{'IDENTICAL' if ok else 'DIFFERS  '} {b} vs {a}: {len(lb)} lines, total {total(lb)} vs {total(la)}")
        if not ok:
            bad += 1
            for x, y in zip(la, lb):
                if x != y:
                    print(f"    {a}: {x}\n    {b}: {y}")
                    break
            if len(la) != len(lb):
                print(f"    line counts {len(la)} vs {len(lb)}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
