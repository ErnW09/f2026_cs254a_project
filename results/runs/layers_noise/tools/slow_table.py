#!/usr/bin/env python3
"""slow_table.py <verify_dir> <slow_noise_dir>: 4x4 with chiplet 1 slow.

Chain cycles by mode at link latency 21 (slow chiplet 42), and modes 2 and 3
with every link latency moved by one cycle (20 / 41 and 22 / 43).
"""
import os, re, sys
V, N = sys.argv[1], sys.argv[2]
WL = ['mlp', 'dec8', 'dec4', 'mixed', 'irow', 'icol']

def tot(d, label):
    for ext in ('.log', '.txt'):
        p = os.path.join(d, label + ext)
        if os.path.exists(p):
            t = open(p, encoding='utf-8', errors='replace').read()
            if 'PASSED' not in t or 'FAILED' in t:
                return None
            return sum(map(int, re.findall(r'^LAUNCH: wall_cycles=(\d+)', t, re.M)))
    return None

f = lambda n: f'{n:,}' if n else '—'
print('| Workload | Central 21 | Contiguous 21 | Interleaved 20 / 21 / 22 | Mode 3 20 / 21 / 22 | Mode 3 vs interleaved 20 / 21 / 22 |')
print('|---|---|---|---|---|---|')
for w in WL:
    m = {d: tot(V, f'f_slow_{w}_d{d}') for d in '0123'}
    i = [tot(N, f's_4x4_{w}_d2_lat20'), m['2'], tot(N, f's_4x4_{w}_d2_lat22')]
    r = [tot(N, f's_4x4_{w}_d3_lat20'), m['3'], tot(N, f's_4x4_{w}_d3_lat22')]
    g = ' / '.join(f'{100.0 * (b - a) / a:+.1f}%' if a and b else '—' for a, b in zip(i, r))
    print(f"| {w} | {f(m['0'])} | {f(m['1'])} | {' / '.join(map(f, i))} | {' / '.join(map(f, r))} | {g} |")
