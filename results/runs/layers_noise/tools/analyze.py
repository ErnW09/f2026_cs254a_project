#!/usr/bin/env python3
"""analyze.py <logdir> [noise_logdir]: tables for the sgemm_layers characterization.

Reads <logdir>/c_<topo>_<workload>_d<mode>_<variant>.log (or .txt, the
stripped copies). Prints markdown tables:
  1. per topology and workload, per mode at control latency 1 with the
     boundary off: chain cycles, per-kernel cycles, idle share, gap to the
     fastest mode;
  2. CTAs per kernel, per core, and per chiplet as dispatched;
  3. the kernel boundary at control latency 16: summed boundary cycles, the
     cycles it added over the same build with the boundary off, and both as a
     share of the chain;
  4. with a noise directory, mode totals at data-link latency 20/21/22.
"""
import os, re, sys
from collections import defaultdict

LOGDIR = sys.argv[1]
NOISE = sys.argv[2] if len(sys.argv) > 2 else None
WL = ['mlp', 'dec8', 'dec4', 'mixed', 'irow', 'icol']
WL_NAME = {'mlp': 'mlp (M=32)', 'dec8': 'decode (M=8)', 'dec4': 'decode (M=4)',
           'mixed': 'mixed (M=32)', 'irow': 'irregular, row', 'icol': 'irregular, col'}
MODES = ['0', '1', '2', '3']
MODE_NAME = {'0': 'central', '1': 'contiguous', '2': 'interleaved', '3': 'mode 3'}

def kv(line):
    return {k: v.rstrip(',') for k, v in re.findall(r'(\w+)=([0-9A-Za-z,.\-]+)', line)}

def load(d, label):
    for ext in ('.log', '.txt'):
        p = os.path.join(d, label + ext)
        if os.path.exists(p):
            break
    else:
        return None
    t = open(p, encoding='utf-8', errors='replace').read()
    lines = t.splitlines()
    launches = []
    cur = None
    for l in lines:
        if l.startswith('LAUNCH: wall_cycles='):
            k = kv(l)
            cur = dict(wall=int(k['wall_cycles']), idle=int(k['core_idle_cycles']),
                       cores=int(k['cores']), dispatch=None, b=None)
            launches.append(cur)
        elif l.startswith('LAUNCH: dispatch=') and cur is not None:
            cur['dispatch'] = kv(l)
        elif l.startswith('BOUNDARY:') and cur is not None:
            cur['b'] = kv(l)
    ctas = [int(m) for m in re.findall(r'\((\d+) CTAs', t)]
    link_rd = sum(int(m) for m in re.findall(r'^DATALINK: link=.* req_rd=(\d+)/', t, re.M))
    ok = ('PASSED' in t) and ('FAILED' not in t)
    return dict(launches=launches, ctas=ctas, ok=ok, link_rd=link_rd)

def total(r):
    return sum(x['wall'] for x in r['launches'])

def idle_share(r):
    tot = sum(x['wall'] * x['cores'] for x in r['launches'])
    return 100.0 * sum(x['idle'] for x in r['launches']) / tot

def fmt(n):
    return f'{n:,}'

runs = {}
for f in os.listdir(LOGDIR):
    m = re.match(r'(c_(\dx\d)_(\w+?)_d(\d)_(\w+))\.(log|txt)$', f)
    if m:
        runs[(m.group(2), m.group(3), m.group(4), m.group(5))] = load(LOGDIR, m.group(1))

topos = sorted({k[0] for k in runs})
bad = [k for k, r in runs.items() if r is None or not r['ok']]
print(f'{len(runs)} runs, {len(bad)} not passed: {bad}\n')
for k in bad:
    del runs[k]

print('## Chain cycles by mode (control latency 1, boundary off)\n')
print('| Point | Workload | Kernels | Central | Contiguous | Interleaved | Mode 3 | Fastest | Others vs fastest |')
print('|---|---|---|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        rs = {d: runs.get((tp, w, d, 'L1')) for d in MODES}
        if not all(rs.values()):
            continue
        tots = {d: total(r) for d, r in rs.items()}
        best = min(tots, key=tots.get)
        gaps = ', '.join(f'{d}: {100.0 * (tots[d] - tots[best]) / tots[best]:+.1f}%' for d in MODES if d != best)
        print(f'| {tp} | {WL_NAME[w]} | {len(rs["0"]["launches"])} | ' +
              ' | '.join(fmt(tots[d]) for d in MODES) + f' | {MODE_NAME[best]} | {gaps} |')

print('\n## Link reads over the chain (control latency 1, boundary off)\n')
print('| Point | Workload | Central | Contiguous | Interleaved | Mode 3 |')
print('|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        rs = [runs.get((tp, w, d, 'L1')) for d in MODES]
        if all(rs):
            print(f'| {tp} | {WL_NAME[w]} | ' + ' | '.join(fmt(r['link_rd']) for r in rs) + ' |')

print('\n## Per-kernel cycles and idle share (control latency 1, boundary off)\n')
print('| Point | Workload | Mode | Kernel cycles | Chain | Idle share | Idle share per kernel |')
print('|---|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        for d in MODES:
            r = runs.get((tp, w, d, 'L1'))
            if not r:
                continue
            ks = ' / '.join(fmt(x['wall']) for x in r['launches'])
            ki = ' / '.join(f"{100.0 * x['idle'] / (x['wall'] * x['cores']):.1f}" for x in r['launches'])
            print(f'| {tp} | {WL_NAME[w]} | {MODE_NAME[d]} | {ks} | {fmt(total(r))} | {idle_share(r):.2f}% | {ki} |')

print('\n## CTAs per kernel, per core and per chiplet\n')
print('| Point | Workload | CTAs per kernel | CTAs per core | Per chiplet, contiguous | Per chiplet, interleaved | Per chiplet, mode 3 |')
print('|---|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        r0 = runs.get((tp, w, '0', 'L1'))
        if not r0:
            continue
        cores = r0['launches'][0]['cores']
        per_core = ' / '.join(f'{c / cores:g}' for c in r0['ctas'])
        cells = []
        for d in ('1', '2', '3'):
            r = runs.get((tp, w, d, 'L1'))
            if r and r['launches'] and r['launches'][0]['dispatch']:
                cells.append(' / '.join(x['dispatch'].get('ctas_per_chiplet', '?').replace(',', '-')
                                        for x in r['launches']))
            else:
                cells.append('—')
        print(f"| {tp} | {WL_NAME[w]} | {' / '.join(map(str, r0['ctas']))} | {per_core} | " + ' | '.join(cells) + ' |')

print('\n## Kernel boundary at control latency 16\n')
print('| Point | Workload | Mode | Barrier | Chain off | Chain on | Added | Added share | Boundary per kernel | Boundary sum share |')
print('|---|---|---|---|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        for d in MODES:
            off = runs.get((tp, w, d, 'L16' if d in '03' else 'L1'))
            for var, bname in (('L16hub', 'hub' if d in '12' else '—'), ('L16host', 'host')):
                on = runs.get((tp, w, d, var))
                if not on or not off:
                    continue
                bsum = sum(int(x['b']['boundary_cycles']) for x in on['launches'] if x['b'])
                bk = '/'.join(x['b']['boundary_cycles'] for x in on['launches'] if x['b'])
                t_on, t_off = total(on), total(off)
                print(f'| {tp} | {WL_NAME[w]} | {MODE_NAME[d]} | {bname} | {fmt(t_off)} | {fmt(t_on)} | '
                      f'{t_on - t_off:+,} | {100.0 * (t_on - t_off) / t_on:.2f}% | {bk} | {100.0 * bsum / t_on:.2f}% |')

print('\n## Central dispatch and mode 3 at control latency 16, boundary off, against latency 1\n')
print('| Point | Workload | Central L=1 | Central L=16 | Mode 3 L=1 | Mode 3 L=16 |')
print('|---|---|---|---|---|---|')
for tp in topos:
    for w in WL:
        c = [runs.get((tp, w, d, v)) for d, v in (('0', 'L1'), ('0', 'L16'), ('3', 'L1'), ('3', 'L16'))]
        if all(c):
            print(f'| {tp} | {WL_NAME[w]} | ' + ' | '.join(fmt(total(r)) for r in c) + ' |')

if NOISE:
    nr = {}
    for f in os.listdir(NOISE):
        m = re.match(r'(n_(\dx\d)_(\w+?)_d(\d)_lat(\d+))\.(log|txt)$', f)
        if m:
            nr[(m.group(2), m.group(3), m.group(4), m.group(5))] = load(NOISE, m.group(1))
    print('\n## Data-link latency 20 / 21 / 22 (control latency 1, boundary off)\n')
    print('| Point | Workload | Central | Contiguous | Interleaved | Mode 3 | Order at 20 / 21 / 22 |')
    print('|---|---|---|---|---|---|---|')
    keys = sorted({(k[0], k[1]) for k in nr}, key=lambda k: (k[0], WL.index(k[1])))
    for tp, w in keys:
        cells, orders = [], []
        per_lat = defaultdict(dict)
        for d in MODES:
            vals = []
            for lat in ('20', '21', '22'):
                r = runs.get((tp, w, d, 'L1')) if lat == '21' else nr.get((tp, w, d, lat))
                v = total(r) if r else None
                vals.append(fmt(v) if v else '—')
                if v:
                    per_lat[lat][d] = v
            cells.append(' / '.join(vals))
        for lat in ('20', '21', '22'):
            o = sorted(per_lat[lat], key=per_lat[lat].get)
            orders.append('<'.join(o))
        print(f'| {tp} | {WL_NAME[w]} | ' + ' | '.join(cells) + ' | ' + ' ; '.join(orders) + ' |')
