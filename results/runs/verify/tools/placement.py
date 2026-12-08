"""First-touch placement order from a debug-3 trace: for each page, the first
router request (cycle, lane, home) and, per page, the first cycle each other
chiplet requested it. usage: placement.py TRACE PAGE_BITS PORTS CLUSTERS"""
import re
import sys

path, pbits, ports, nclusters = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
rx = re.compile(r"^TRACE\s+(\d+): mem-router (?:remote-)?req(\d+)->(\d+)( remote)?: op=(\w+), addr=0x([0-9a-f]+), type=(\w+).*flags=(0x[0-9a-f]+)")
first = {}
per_chiplet = {}
with open(path, errors="replace") as f:
    for ln in f:
        if "mem-router req" not in ln:
            continue
        m = rx.match(ln)
        if not m:
            continue
        t, lane, home, op, addr, typ = int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(5), int(m.group(6), 16), m.group(7)
        if lane >= nclusters * ports:
            continue
        page = addr >> pbits
        chiplet = lane // ports
        if page not in first:
            first[page] = (t, lane, chiplet, home, op, typ)
        per_chiplet.setdefault(page, {}).setdefault(chiplet, t)
print("page      first_cycle lane chiplet home op type | first cycle per chiplet")
for page, (t, lane, ch, home, op, typ) in sorted(first.items(), key=lambda kv: kv[1][0]):
    others = " ".join(f"c{c}@{tc}" for c, tc in sorted(per_chiplet[page].items()))
    print(f"0x{page:06x} {t:10d} {lane:4d} {ch:7d} {home:4d} {op:3s} {typ:6s} | {others}")
