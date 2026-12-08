"""L2 fill latency (fill-req -> fill-rsp at the same L2 bank and MSHR tag),
split by whether the block's interleaved home is the requesting cluster.
usage: l2lat.py TRACE NUM_PARTITIONS PAGE_BITS"""
import collections
import re
import sys

path, nparts, pbits = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
req_re = re.compile(r"^TRACE\s+(\d+): (cluster(\d+)-l2cache-bank\d+) fill-req: op=\w+, addr=0x([0-9a-f]+), .*?tag=0x([0-9a-f]+),")
rsp_re = re.compile(r"^TRACE\s+(\d+): (cluster(\d+)-l2cache-bank\d+) fill-rsp: tag=0x([0-9a-f]+),")
pending = {}
lat = collections.defaultdict(list)
with open(path, errors="replace") as f:
    for ln in f:
        m = req_re.match(ln)
        if m:
            t, obj, cl, addr, tag = int(m.group(1)), m.group(2), int(m.group(3)), int(m.group(4), 16), m.group(5)
            home = (addr >> pbits) % nparts
            cls = "local" if (nparts == 1 or home == cl) else "remote"
            pending[(obj, tag)] = (t, cls)
            continue
        m = rsp_re.match(ln)
        if m:
            t, obj, tag = int(m.group(1)), m.group(2), m.group(4)
            if (obj, tag) in pending:
                t0, cls = pending.pop((obj, tag))
                lat[cls].append(t - t0)
for cls, v in sorted(lat.items()):
    v.sort()
    hist = collections.Counter(v)
    common = ", ".join(f"{k}x{c}" for k, c in sorted(hist.items())[:6])
    print(f"{path.rsplit('/', 1)[-1]} {cls}: n={len(v)} min={v[0]} median={v[len(v)//2]} smallest: {common}")
