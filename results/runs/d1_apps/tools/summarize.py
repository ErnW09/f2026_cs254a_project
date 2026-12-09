#!/usr/bin/env python3
"""summarize.py <set> <spec>: one row per run with per-launch BOUNDARY fields."""
import re, sys, os
D = '/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1'
SET, SPEC = sys.argv[1], sys.argv[2]

def kv(line):
    return dict(re.findall(r'(\w+)=([0-9a-z]+)', line))

rows = {}
for raw in open(SPEC):
    f = raw.split()
    if not f or f[0].startswith('#'):
        continue
    label = f[0]
    cfg = ' '.join(f[6:])
    L = int(re.search(r'KMU_LINK_LATENCY=(\d+)', cfg).group(1)) if 'KMU_LINK_LATENCY' in cfg else 1
    path = os.path.join(D, SET, label + '.log')
    if not os.path.exists(path):
        print(label, 'MISSING'); continue
    text = open(path, encoding="utf-8", errors="replace").read()
    launches = [kv(l) for l in re.findall(r'^LAUNCH: wall.*$', text, re.M)]
    bounds = [kv(l) for l in re.findall(r'^BOUNDARY:.*$', text, re.M)]
    ctrl = [kv(l) for l in re.findall(r'^CTRLLINK:.*$', text, re.M)]
    # these tests leave std::cout in hex, so their LAUNCH lines are hex
    base = 16 if f[2] in ('demo', 'printf', 'io_addr', 'fence', 'mstress') else 10
    walls = [int(x['wall_cycles'], base) for x in launches]
    idle = sum(int(x['core_idle_cycles'], base) for x in launches)
    cores = int(launches[0]['cores'], base) if launches else 0
    total = sum(walls)
    passed = 'PASSED' in text and 'FAILED' not in text
    rows[label] = dict(total=total, walls=walls, idle=idle, cores=cores, b=bounds, c=ctrl, L=L, passed=passed)
    idle_pct = 100.0 * idle / (total * cores) if total else 0
    bc = [int(b['boundary_cycles']) for b in bounds]
    ext = [int(b['kernel_end']) - int(b['drain_end']) for b in bounds]
    mode = bounds[0]['mode'] if bounds else 'off'
    cl = ctrl[0] if ctrl else {}
    print(f"{label:24s} {'PASS' if passed else 'FAIL'} mode={mode:11s} L={L:<3d} total={total:7d} walls={walls} "
          f"idle={idle_pct:5.2f}% boundary={bc} kend-drain={ext} "
          f"ctrl=cta:{cl.get('cta','-')},cr:{cl.get('credit','-')},cmp:{cl.get('completion','-')},bar:{cl.get('barrier','-')},desc:{cl.get('descriptor','-')}")
