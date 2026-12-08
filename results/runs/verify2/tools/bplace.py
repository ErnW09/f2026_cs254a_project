"""First-touch placement reading from a debug-3 trace.
Prints the host DMA buffers (runs of pages the CP writes), the first router
requests of the kernel, and per page its home and the first cycle each chiplet's
data request and fetch for it reached the router.
usage: bplace.py TRACE PAGE_BITS PORTS CLUSTERS [FIRST_N]"""
import re
import sys

path, pbits, ports, ncl = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
first_n = int(sys.argv[5]) if len(sys.argv) > 5 else 40
cp = re.compile(r"^TRACE\s+(\d+): cp-llc-port req: op=ST, addr=0x([0-9a-f]+), type=Global")
rq = re.compile(r"^TRACE\s+(\d+): mem-router req(\d+)->(\d+)( remote)?: op=(\w+), addr=0x([0-9a-f]+), .*tag=0x([0-9a-f]+), hart_id=(\d+), flags=0x([0-9a-f]+)")
runs = []
home = {}
first_rows = []
data_first = {}
fetch_first = {}
with open(path, errors="replace") as f:
    for ln in f:
        m = cp.match(ln)
        if m:
            page = int(m.group(2), 16) >> pbits
            if not runs or runs[-1][1] + 1 < page or page < runs[-1][0]:
                runs.append([page, page])
            else:
                runs[-1][1] = max(runs[-1][1], page)
            continue
        m = rq.match(ln)
        if not m:
            continue
        t, lane, h = int(m.group(1)), int(m.group(2)), int(m.group(3))
        flags = int(m.group(9), 16)
        if lane >= ncl * ports or flags & 0x10:
            continue
        page = int(m.group(6), 16) >> pbits
        ch = lane // ports
        fetch = bool(flags & 0x80)
        home.setdefault(page, h)
        tbl = fetch_first if fetch else data_first
        tbl.setdefault(page, {}).setdefault(ch, t)
        if len(first_rows) < first_n:
            first_rows.append(f"  t={t} lane={lane} c{ch} -> home {h}{' remote' if m.group(4) else ''} {m.group(5)} page=0x{page:x} {'FETCH' if fetch else 'data'}{' direct' if int(m.group(7), 16) & 2 else ''}")
print("host DMA buffers (page runs, in write order):", ", ".join(f"0x{a:x}-0x{b:x}" for a, b in runs))
print(f"first {len(first_rows)} chiplet requests at the router:")
print("\n".join(first_rows))
print("page      home | first data request per chiplet | first fetch per chiplet")
for page in sorted(home):
    d = " ".join(f"c{c}@{t}" for c, t in sorted(data_first.get(page, {}).items()))
    fe = " ".join(f"c{c}@{t}" for c, t in sorted(fetch_first.get(page, {}).items()))
    print(f"0x{page:x} {home[page]:4d} | {d} | {fe}")
