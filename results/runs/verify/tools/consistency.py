"""Per launch and chiplet: DATALINK messages on the chiplet's lanes against
MEMHOME remote counts. usage: consistency.py LOG..."""
import re
import sys

dl_re = re.compile(r"^DATALINK: link=\S+ cluster=(\S+) port=\S+ req_rd=(\w+)/\w+ req_wr=(\w+)/\w+ req_amo=(\w+)/\w+ req_other=(\w+)/\w+ rsp_rd=(\w+)/")
mh_re = re.compile(r"^MEMHOME: chiplet=(\d+) pages=\d+ local_rd=(\d+) local_wr=(\d+) remote_rd=(\d+) remote_wr=(\d+)")

for path in sys.argv[1:]:
    launches = []
    cur = None
    hexmode = False
    for ln in open(path, errors="replace"):
        if ln.startswith("LAUNCH: wall_cycles="):
            cur = {"dl": {}, "mh": {}}
            launches.append(cur)
            hexmode = bool(re.search(r"wall_cycles=[0-9]*[a-f]", ln))
            continue
        if cur is None:
            continue
        m = dl_re.match(ln)
        if m:
            if any(re.search("[a-f]", x) for x in m.group(1, 2, 3, 4, 5, 6)):
                hexmode = True
                cur["hex"] = True
            base = 16 if hexmode else 10
            c = int(m.group(1), base)
            vals = [int(x, base) for x in m.group(2, 3, 4, 5, 6)]
            acc = cur["dl"].setdefault(c, [0] * 5)
            for i, v in enumerate(vals):
                acc[i] += v
            continue
        m = mh_re.match(ln)
        if m:
            cur["mh"][int(m.group(1))] = [int(x) for x in m.group(2, 3, 4, 5)]
    name = path.rsplit("/", 1)[-1]
    bad = 0
    tokens = 0
    for li, l in enumerate(launches):
        if not l["dl"] or not l["mh"]:
            continue
        for c, (lrd, lwr, rrd, rwr) in l["mh"].items():
            rd, wr, amo, other, rsp = l["dl"].get(c, [0] * 5)
            extra_rd = rd - rrd
            if wr + amo != rwr or extra_rd < 0 or other != 0:
                bad += 1
                print(f"  {name} launch {li} chiplet {c}: link rd={rd} wr={wr} amo={amo} other={other} rsp={rsp} | memhome remote rd={rrd} wr={rwr}")
            tokens += extra_rd
    n = sum(1 for l in launches if l["dl"] and l["mh"])
    hx = " (host left cout in hex: DATALINK parsed as hex)" if any(l.get("hex") for l in launches) else ""
    print(f"{name}: launches compared={n} mismatches={bad} extra link reads (fence-token copies)={tokens}{hx}")
