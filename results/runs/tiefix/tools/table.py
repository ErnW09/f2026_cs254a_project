"""One row per log: pass, per-launch wall cycles, their sum, idle share of core
time over all launches, pages per chiplet after the last launch, local/remote
reads summed over launches. usage: table.py LOG..."""
import re
import sys

print(f"{'log':34s} {'ok':6s} {'sum':>7s} {'idle%':>6s} {'pages':12s} {'Lrd':>6s} {'Rrd':>6s} walls")
for path in sys.argv[1:]:
    text = open(path, errors="replace").read()
    name = path.rsplit("/", 1)[-1].removesuffix(".log")
    ok = "PASSED" if "PASSED!" in text else "FAILED"
    launches = re.findall(r"LAUNCH: wall_cycles=(\d+), core_idle_cycles=(\d+), cores=(\d+)", text)
    walls = [int(w) for w, _, _ in launches]
    idle = sum(int(i) for _, i, _ in launches)
    core_time = sum(int(w) * int(c) for w, _, c in launches)
    share = 100.0 * idle / core_time if core_time else 0.0
    m = re.search(r"partitions=(\d+)", text)
    n = int(m.group(1)) if m else 0
    rows = re.findall(r"MEMHOME: chiplet=\d+ pages=(\d+) local_rd=(\d+) local_wr=\d+ remote_rd=(\d+)", text)
    pages = "/".join(p for p, _, _ in rows[-n:]) if n else "-"
    lrd = sum(int(l) for _, l, _ in rows)
    rrd = sum(int(r) for _, _, r in rows)
    print(f"{name:34s} {ok:6s} {sum(walls):7d} {share:6.2f} {pages:12s} {lrd:6d} {rrd:6d} {walls}")
