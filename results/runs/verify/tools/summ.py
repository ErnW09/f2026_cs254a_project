import re
import sys

for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    name = path.rsplit("/", 1)[-1]
    passed = "PASSED" if "PASSED!" in text else ("FAILED" if "FAILED" in text or "Error" in text else "??")
    walls = [int(x) for x in re.findall(r"LAUNCH: wall_cycles=(\d+)", text)]
    perf = re.findall(r"PERF: instrs=(\d+), cycles=(\d+)", text)
    # link reads per launch: sum req_rd msgs over DATALINK lines between LAUNCH lines
    launches = re.split(r"LAUNCH: wall_cycles=", text)[1:]
    linkrd = []
    for chunk in launches:
        rds = [int(m) for m in re.findall(r"DATALINK: link=\d+ .*?req_rd=(\d+)/", chunk)]
        linkrd.append(sum(rds) if rds else None)
    print(f"{name}: {passed} walls={walls} sum={sum(walls)} perf={perf} linkrd={linkrd}")
    mh = re.findall(r"(MEMHOME: chiplet=\d+ .*)", text)
    if mh:
        hdr = re.findall(r"(MEMHOME: mode=.*)", text)
        print("   " + (hdr[0] if hdr else ""))
        # group per launch
        n = None
        m = re.search(r"partitions=(\d+)", text)
        if m:
            n = int(m.group(1))
        if n:
            for i in range(0, len(mh), n):
                rows = mh[i:i + n]
                vals = [dict(re.findall(r"(\w+)=(\d+)", r)) for r in rows]
                pages = ",".join(v["pages"] for v in vals)
                lr = sum(int(v["local_rd"]) for v in vals)
                lw = sum(int(v["local_wr"]) for v in vals)
                rr = sum(int(v["remote_rd"]) for v in vals)
                rw = sum(int(v["remote_wr"]) for v in vals)
                print(f"   pages={pages} L(rd/wr)={lr}/{lw} R(rd/wr)={rr}/{rw}")
