"""Single-home audit of a first-touch debug-3 trace (global addresses at every
partition). Every cacheable request a partition's L3 banks see, and every
request its DRAM sees that did not bypass the cache (flags io bit clear), must
be for a page homed at that partition at that time.
usage: singlehome.py TRACE PAGE_BITS PORTS CLUSTERS"""
import re
import sys

path, pbits, ports, nclusters = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
router_re = re.compile(r"^TRACE\s+(\d+): mem-router req(\d+)->(\d+)( remote)?: op=(\w+), addr=0x([0-9a-f]+), .*flags=(0x[0-9a-f]+)")
l3_re = re.compile(r"^TRACE\s+(\d+): l3cache(\d+)-bank\d+ core-req: op=(\w+), addr=0x([0-9a-f]+), .*flags=(0x[0-9a-f]+)")
dram_re = re.compile(r"^TRACE\s+(\d+): dram(\d+) mem-req\d+: op=(\w+), addr=0x([0-9a-f]+), .*flags=(0x[0-9a-f]+)")
home = {}
seen = {"l3": 0, "dram": 0, "dram_io": 0}
viol = []
with open(path, errors="replace") as f:
    for ln in f:
        m = router_re.match(ln)
        if m:
            t, lane, h = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if lane < nclusters * ports:
                page = int(m.group(6), 16) >> pbits
                if int(m.group(7), 16) & 0x10:  # flush token: broadcast, not placed
                    continue
                if page not in home:
                    home[page] = h
                elif home[page] != h:
                    viol.append(("router-home-changed", t, page, home[page], h))
            continue
        m = l3_re.match(ln)
        if m:
            t, h, addr, flags = int(m.group(1)), int(m.group(2)), int(m.group(4), 16), int(m.group(5), 16)
            page = addr >> pbits
            seen["l3"] += 1
            if page in home and home[page] != h:
                viol.append(("l3-wrong-partition", t, page, home[page], h))
            elif page not in home:
                viol.append(("l3-unplaced-page", t, page, None, h))
            continue
        m = dram_re.match(ln)
        if m:
            t, h, addr, flags = int(m.group(1)), int(m.group(2)), int(m.group(4), 16), int(m.group(5), 16)
            if flags & 0x10:  # forwarded flush token
                continue
            page = addr >> pbits
            seen["dram"] += 1
            if page in home and home[page] != h:
                viol.append(("dram-wrong-partition", t, page, home[page], h, hex(flags)))
print(f"{path.rsplit('/', 1)[-1]}: pages placed={len(home)} l3 core-reqs={seen['l3']} dram reqs={seen['dram']} violations={len(viol)}")
for v in viol[:15]:
    print("  ", v)
