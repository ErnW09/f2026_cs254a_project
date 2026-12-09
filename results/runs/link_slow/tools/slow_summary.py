#!/usr/bin/env python3
"""Summarize slow-chiplet runs: per-launch wall cycles, idle share, CTAs per
chiplet, and per-cluster link counters (summed over the chain's launches).

usage: slow_summary.py <log>...
"""
import re
import sys
from collections import defaultdict


def kv(line):
    return {k: v.rstrip(',') for k, v in re.findall(r'(\w+)=([\w/,]+)', line)}


for path in sys.argv[1:]:
    walls, idle, cores, ctas = [], 0, 0, []
    clus = defaultdict(lambda: defaultdict(int))
    passed = False
    for line in open(path, errors='replace'):
        if line.startswith('LAUNCH: wall_cycles='):
            d = kv(line)
            walls.append(int(d['wall_cycles']))
            idle += int(d['core_idle_cycles'].rstrip(','))
            cores = int(d['cores'])
        elif line.startswith('LAUNCH: dispatch='):
            ctas.append(line.split('ctas_per_chiplet=')[1].strip())
        elif line.startswith('DATALINK: link='):
            d = kv(line)
            c = clus[int(d['cluster'])]
            for k in ('req_rd', 'req_wr', 'rsp_rd'):
                m, b = d[k].split('/')
                c[k + '_msgs'] += int(m)
                c['bytes'] += int(b)
            c['bytes'] += int(d['req_amo'].split('/')[1]) + int(d['req_other'].split('/')[1])
            c['stall'] += int(d['req_bw_stall']) + int(d['rsp_bw_stall'])
            c['wr_real'] += int(d['wr_real_bytes'])
        elif line.startswith('PASSED'):
            passed = True
    total = sum(walls)
    idle_pct = 100.0 * idle / (cores * total) if total else 0
    name = path.rsplit('/', 1)[-1][:-4]
    print(f'{name}: {"PASSED" if passed else "FAILED"} total={total} per_launch={"/".join(map(str, walls))} '
          f'idle={idle_pct:.2f}% ctas={" ".join(ctas[:1])}')
    for k in sorted(clus):
        c = clus[k]
        print(f'   cluster{k}: rd={c["req_rd_msgs"]} wr={c["req_wr_msgs"]} rsp={c["rsp_rd_msgs"]} '
              f'bytes={c["bytes"]} bw_stall={c["stall"]} wr_real_bytes={c["wr_real"]}')
