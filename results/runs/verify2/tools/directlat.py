"""Direct-path evidence from a per-chiplet debug-3 trace (CODE_LOCAL=1).
Per chiplet request routed by mem-router: class (fetch/data x local/direct/remote),
whether it ever entered a remote path, router->L3-response and L3-response->L2
delivery delays. Also data requests to pages that fetches reference.
usage: directlat.py TRACE PORTS CLUSTERS PAGE_BITS"""
import collections
import re
import sys

path, ports, ncl, pbits = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
rreq = re.compile(r"^TRACE\s+(\d+): mem-router req(\d+)->(\d+)( remote)?: op=(\w+), addr=0x([0-9a-f]+), .*tag=0x([0-9a-f]+), hart_id=(\d+), flags=0x([0-9a-f]+) \(#(\d+)\)")
rrem = re.compile(r"^TRACE\s+(\d+): mem-router remote-req(\d+)->(\d+): .*tag=0x([0-9a-f]+), hart_id=(\d+), flags=0x([0-9a-f]+) \(#(\d+)\)")
l3rsp = re.compile(r"^TRACE\s+(\d+): l3cache(\d+) core-rsp: tag=0x([0-9a-f]+), hart_id=(\d+) \(#(\d+)\)")
ret = re.compile(r"^TRACE\s+(\d+): mem-return rsp(\d+): tag=0x([0-9a-f]+), hart_id=(\d+) \(#(\d+)\)")

pend = collections.defaultdict(collections.deque)   # (tag, hart, uuid) -> [record]
wait_ret = collections.defaultdict(collections.deque)
cnt = collections.Counter()
fetch_remote_lines = 0
fetch_remote_path = 0
tot = collections.defaultdict(collections.Counter)
leg = collections.defaultdict(collections.Counter)
svc = collections.defaultdict(collections.Counter)
fetch_pages = set()
data_on_code = collections.Counter()
data_on_code_rows = []
with open(path, errors="replace") as f:
    for ln in f:
        if "mem-r" not in ln and "core-rsp" not in ln:
            continue
        m = rreq.match(ln)
        if m:
            t, lane, home, remote = int(m.group(1)), int(m.group(2)), int(m.group(3)), bool(m.group(4))
            op, addr, tag, hart, flags, uuid = m.group(5), int(m.group(6), 16), int(m.group(7), 16), m.group(8), int(m.group(9), 16), m.group(10)
            if lane >= ncl * ports or flags & 0x10:
                continue
            chiplet = lane // ports
            fetch = bool(flags & 0x80)
            direct = bool(tag & 2)
            page = addr >> pbits
            if fetch:
                fetch_pages.add(page)
                if remote:
                    fetch_remote_lines += 1
            if direct and not fetch:
                cnt["DIRECT-WITHOUT-FETCH"] += 1
            if direct and home == chiplet:
                cnt["DIRECT-TO-OWN-HOME"] += 1
            if fetch and home != chiplet and not direct:
                cnt["FETCH-REMOTE-NOT-DIRECT"] += 1
            cls = ("fetch" if fetch else "data") + "-" + ("local" if home == chiplet else ("direct" if direct else "remote"))
            cnt[cls + ":" + op] += 1
            if not fetch and page in fetch_pages:
                k = "data-on-code-page-" + ("local" if home == chiplet else ("remote" if remote else "NOT-REMOTE"))
                data_on_code[k] += 1
                if len(data_on_code_rows) < 6:
                    data_on_code_rows.append(ln.strip()[:170])
            if op == "LD":
                pend[(tag, hart, uuid)].append([t, cls])
            continue
        m = rrem.match(ln)
        if m:
            if int(m.group(6), 16) & 0x80:
                fetch_remote_path += 1
            if int(m.group(4), 16) & 2:
                cnt["DIRECT-ON-REMOTE-PATH"] += 1
            continue
        m = l3rsp.match(ln)
        if m:
            t, tag, hart, uuid = int(m.group(1)), int(m.group(3), 16), m.group(4), m.group(5)
            q = pend.get((tag, hart, uuid))
            if q:
                t0, cls = q.popleft()
                svc[cls][t - t0] += 1
                wait_ret[(tag >> 2, hart, uuid)].append((t, t0, cls))
            continue
        m = ret.match(ln)
        if m:
            t, lane, tag, hart, uuid = int(m.group(1)), int(m.group(2)), int(m.group(3), 16), m.group(4), m.group(5)
            q = wait_ret.get((tag, hart, uuid))
            if q:
                t1, t0, cls = q.popleft()
                leg[cls][t - t1] += 1
                tot[cls][t - t0] += 1

name = path.rsplit("/", 1)[-1]
print(f"{name}: router requests by class: {dict(sorted(cnt.items()))}")
print(f"  fetch-flagged router lines marked remote: {fetch_remote_lines}; fetch-flagged requests leaving a remote path: {fetch_remote_path}")
print(f"  pages fetched: {len(fetch_pages)} -> {[hex(p) for p in sorted(fetch_pages)][:8]}")
print(f"  data requests to fetched pages: {dict(data_on_code)}")
for r in data_on_code_rows:
    print("    " + r)


def top(c, n=8):
    return ", ".join(f"{k}:{v}" for k, v in sorted(c.items())[:n]) + (" ..." if len(c) > n else "")


for cls in sorted(tot):
    n = sum(tot[cls].values())
    mean = sum(k * v for k, v in tot[cls].items()) / n
    print(f"  {cls}: n={n} router->L2 mean={mean:.1f}  L3rsp->L2 leg {{{top(leg[cls])}}}  router->L3rsp min={min(svc[cls])} hist {{{top(svc[cls])}}}")
