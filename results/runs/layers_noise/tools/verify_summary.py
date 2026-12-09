#!/usr/bin/env python3
"""verify_summary.py <verify_dir> <char_dir>: pass/fail matrix of the verification runs.

Rows: run group (topology, or feature at 4x4). Columns: workload. Cells: the
dispatch modes that passed, out of 0-3; with the chain cycles of mode 0.
The 4x4 and 4x8 runs at control latency 1 and the kernel-boundary runs come
from the characterization directory.
"""
import os, re, sys
from collections import defaultdict

V, C = sys.argv[1], sys.argv[2]

def status(path):
    t = open(path, encoding='utf-8', errors='replace').read()
    walls = re.findall(r'^LAUNCH: wall_cycles=(\d+)', t, re.M)
    ok = 'PASSED' in t and 'FAILED' not in t
    return ok, sum(map(int, walls))

cells = defaultdict(dict)
for d, pat in ((V, r'v_(\dx\d)_(\w+?)_d(\d)\.(?:log|txt)$'),
               (V, r'f_(pcft|slow)_(\w+?)_d(\d)\.(?:log|txt)$'),
               (C, r'c_(\dx\d)_(\w+?)_d(\d)_L1\.(?:log|txt)$'),
               (C, r'c_(\dx\d)_(\w+?)_d(\d)_(L16hub|L16host)\.(?:log|txt)$')):
    for f in sorted(os.listdir(d)):
        m = re.match(pat, f)
        if not m:
            continue
        g = m.groups()
        row = g[0] if len(g) == 3 else f'{g[0]} boundary {g[3][3:]}'
        if row in ('pcft', 'slow'):
            row = {'pcft': '4x4 per-chiplet first touch', 'slow': '4x4 slow chiplet 1'}[row]
        ok, tot = status(os.path.join(d, f))
        cells[row].setdefault(g[1], []).append((g[2], ok, tot))

total = sum(len(v) for r in cells.values() for v in r.values())
failed = [(r, w, m) for r, ws in cells.items() for w, l in ws.items() for m, ok, _ in l if not ok]
print(f'{total} runs, {len(failed)} failed: {failed}\n')
wls = ['small', 'small_mix', 'irow16', 'icol16', 'mlp', 'dec8', 'dec4', 'mixed', 'irow', 'icol']
print('| Runs | ' + ' | '.join(w for w in wls) + ' |')
print('|---|' + '---|' * len(wls))
for row in sorted(cells):
    out = []
    for w in wls:
        l = sorted(cells[row].get(w, []))
        out.append(' '.join(m for m, ok, _ in l if ok) or '—')
    print(f'| {row} | ' + ' | '.join(out) + ' |')
