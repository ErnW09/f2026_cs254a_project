"""Per-message link-path delay in a per-chiplet debug-3 trace.
Requests: router 'reqK->H remote' (enters the remote path) to
'remote-reqK->H' (leaves it). Responses: partition L3 'core-rsp' to
mem-return 'rspK' (delivered to the L2), split local/remote.
usage: pathlat.py TRACE PORTS"""
import collections
import re
import sys

path, ports = sys.argv[1], int(sys.argv[2])
rin = re.compile(r"^TRACE\s+(\d+): mem-router req(\d+)->(\d+) remote: .*\(#(\d+)\)")
rout = re.compile(r"^TRACE\s+(\d+): mem-router remote-req(\d+)->(\d+): .*\(#(\d+)\)")
l3rsp = re.compile(r"^TRACE\s+(\d+): l3cache(\d+) core-rsp: tag=0x([0-9a-f]+), hart_id=(\d+) \(#(\d+)\)")
ret = re.compile(r"^TRACE\s+(\d+): mem-return rsp(\d+): tag=0x([0-9a-f]+), hart_id=(\d+) \(#(\d+)\)")
pend_req = collections.defaultdict(collections.deque)
pend_rsp = collections.defaultdict(collections.deque)
req_d = collections.Counter()
rsp_d = {"local": collections.Counter(), "remote": collections.Counter()}
with open(path, errors="replace") as f:
    for ln in f:
        if "mem-r" not in ln and "core-rsp" not in ln:
            continue
        m = rin.match(ln)
        if m:
            pend_req[(m.group(2), m.group(3), m.group(4))].append(int(m.group(1)))
            continue
        m = rout.match(ln)
        if m:
            q = pend_req[(m.group(2), m.group(3), m.group(4))]
            if q:
                req_d[int(m.group(1)) - q.popleft()] += 1
            continue
        m = l3rsp.match(ln)
        if m:
            t, h, tag, hart, uuid = int(m.group(1)), int(m.group(2)), int(m.group(3), 16), m.group(4), m.group(5)
            pend_rsp[(tag >> 1, hart, uuid)].append((t, h))
            continue
        m = ret.match(ln)
        if m:
            t, lane, tag, hart, uuid = int(m.group(1)), int(m.group(2)), int(m.group(3), 16), m.group(4), m.group(5)
            q = pend_rsp[(tag, hart, uuid)]
            if q:
                t0, h = q.popleft()
                cls = "local" if h == lane // ports else "remote"
                rsp_d[cls][t - t0] += 1
name = path.rsplit("/", 1)[-1]
print(f"{name}: request path delay (cycles x count): {dict(sorted(req_d.items()))}")
for cls in ("local", "remote"):
    print(f"{name}: response {cls} L3-send->L2-delivery (cycles x count): {dict(sorted(rsp_d[cls].items()))}")
