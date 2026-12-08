import re
import sys

for path in sys.argv[1:]:
    txt = open(path, errors="replace").read()
    walls = [int(x) for x in re.findall(r"^LAUNCH: wall_cycles=(\d+)", txt, re.M)]
    launches = re.split(r"^LAUNCH: wall_cycles=", txt, flags=re.M)[1:]
    rds = []
    for l in launches:
        r = [int(x) for x in re.findall(r"^DATALINK: link=\d+ .*? req_rd=(\d+)/", l, re.M)]
        rds.append(sum(r) if r else None)
    mh = []
    for l in launches:
        rows = re.findall(r"^MEMHOME: chiplet=(\d+) pages=(\d+) local_rd=(\d+) local_wr=(\d+) remote_rd=(\d+) remote_wr=(\d+)", l, re.M)
        if rows:
            t = [sum(int(r[i]) for r in rows) for i in range(2, 6)]
            pg = [int(r[1]) for r in rows]
            mh.append("pages=%s L(rd/wr)=%d/%d R(rd/wr)=%d/%d" % (",".join(map(str, pg)), *t))
    perf = re.findall(r"^PERF: instrs=(\d+), cycles=(\d+)", txt, re.M)
    ok = "PASSED" if "PASSED!" in txt else "NOT-PASSED"
    errs = re.findall(r"(error:.*|Assertion.*|FAILED.*|static assertion.*|Error.*)", txt)
    print("%s: %s walls=%s sum=%d perf=%s linkrd=%s" % (path.split("/")[-1], ok, walls, sum(walls), perf, rds))
    for m in mh:
        print("   MEMHOME", m)
    for e in errs[:3]:
        print("   ERR", e[:240])
