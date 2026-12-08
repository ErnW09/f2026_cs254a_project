"""MEMHOME local+remote requests against the hub build's DATALINK counts for
the same dispatch (every hub L2 request crosses the link once)."""
import os
import re
import sys

D = sys.argv[1] if len(sys.argv) > 1 else "."


def parse(path):
    out = []
    cur = None
    for ln in open(path, errors="replace"):
        if ln.startswith("LAUNCH: wall_cycles="):
            cur = {"wall": int(re.search(r"=(\d+)", ln).group(1)), "rd": 0, "wr": 0, "amo": 0, "oth": 0, "rsp": 0,
                   "L": [0, 0], "R": [0, 0], "pages": []}
            out.append(cur)
            continue
        if cur is None:
            continue
        m = re.match(r"DATALINK: link=\d+ .*req_rd=(\d+)/\d+ req_wr=(\d+)/\d+ req_amo=(\d+)/\d+ req_other=(\d+)/\d+ rsp_rd=(\d+)/", ln)
        if m:
            a = list(map(int, m.groups()))
            cur["rd"] += a[0]
            cur["wr"] += a[1]
            cur["amo"] += a[2]
            cur["oth"] += a[3]
            cur["rsp"] += a[4]
            continue
        m = re.match(r"MEMHOME: chiplet=\d+ pages=(\d+) local_rd=(\d+) local_wr=(\d+) remote_rd=(\d+) remote_wr=(\d+)", ln)
        if m:
            p, lr, lw, rr, rw = map(int, m.groups())
            cur["L"][0] += lr
            cur["L"][1] += lw
            cur["R"][0] += rr
            cur["R"][1] += rw
            cur["pages"].append(p)
    return out


def find(name):
    for cand in (name, name + "_pages"):
        p = os.path.join(D, cand + ".log")
        if os.path.exists(p):
            return p
    return None


for d in "012":
    hp = find(f"t_hub_lk_d{d}")
    if not hp:
        continue
    hub = parse(hp)
    for m in ("il", "ft"):
        p = find(f"t_{m}_lk_d{d}")
        if not p:
            continue
        x = parse(p)
        for i, (h, c) in enumerate(zip(hub, x)):
            print(f"d{d} L{i + 1} hub link rd/wr/rsp={h['rd']}/{h['wr']}/{h['rsp']} | {m} local+remote rd={c['L'][0]}+{c['R'][0]}={sum([c['L'][0], c['R'][0]])}"
                  f" wr={c['L'][1]}+{c['R'][1]}={c['L'][1] + c['R'][1]} | {m} link rd/wr/rsp={c['rd']}/{c['wr']}/{c['rsp']} pages={c['pages']}")
