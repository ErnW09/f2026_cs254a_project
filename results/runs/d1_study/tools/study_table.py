#!/usr/bin/env python3
"""Markdown table of the study runs: feature on vs off at the same settings."""
import re, os
D = '/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1/study'

def load(label):
    p = os.path.join(D, label + '.log')
    if label.startswith('../'):
        p = os.path.join(D, '..', label[3:] + '.log')
    if not os.path.exists(p):
        return None
    t = open(p).read()
    kv = lambda l: dict(re.findall(r'(\w+)=([0-9a-z]+)', l))
    la = [kv(l) for l in re.findall(r'^LAUNCH: wall.*$', t, re.M)]
    bo = [kv(l) for l in re.findall(r'^BOUNDARY:.*$', t, re.M)]
    cl = [kv(l) for l in re.findall(r'^CTRLLINK:.*$', t, re.M)]
    tot = sum(int(x['wall_cycles']) for x in la)
    idle = sum(int(x['core_idle_cycles']) for x in la)
    cores = int(la[0]['cores'])
    return dict(tot=tot, idle=100.0 * idle / (tot * cores), b=bo, c=cl,
                ok='PASSED!' in t, walls=[int(x['wall_cycles']) for x in la])

print('| point | dispatch | L | barrier | total on | total off | change | boundary/kernel | kernel_end - drain_end | idle on | idle off | CTRLLINK (per launch) |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|')
for P in ['c4x4', 'c4x8', 'pcft']:
    for d in [0, 1, 2]:
        cases = []
        if P == 'pcft':
            cases = [(f'pcft_d{d}_on', f'../regress/pc_ft_d{d}', '1', '0' if d else '-')]
        elif d == 0:
            cases = [(f'{P}_d0_L{L}_on', f'{P}_d0_L{L}_off', str(L), '-') for L in (1, 16, 64)]
        else:
            cases = [(f'{P}_d{d}_L{L}_b0_on', f'{P}_d{d}_L1_off', str(L), '0') for L in (1, 16, 64)]
            cases += [(f'{P}_d{d}_L16_b{b}_on', f'{P}_d{d}_L1_off', '16', str(b)) for b in (1, 2)]
        for on, off, L, bar in cases:
            a = load(on)
            o = load(off) if off else None
            if a is None:
                print(f'| {P} | {d} | {L} | {bar} | MISSING |'); continue
            bc = '/'.join(x['boundary_cycles'] for x in a['b'])
            kd = '/'.join(str(int(x['kernel_end']) - int(x['drain_end'])) for x in a['b'])
            c = a['c'][0]
            cs = f"cta {c['cta']}, credit {c['credit']}, completion {c['completion']}, barrier {c['barrier']}, descriptor {c['descriptor']}"
            ot = f"{o['tot']:,}" if o else '—'
            ch = f"{100.0 * (a['tot'] - o['tot']) / o['tot']:+.2f}% ({a['tot'] - o['tot']:+d})" if o else '—'
            oi = f"{o['idle']:.2f}%" if o else '—'
            ok = '' if a['ok'] and (o is None or o['ok']) else ' FAIL'
            print(f"| {P} | {d} | {L} | {bar} | {a['tot']:,}{ok} | {ot} | {ch} | {bc} | {kd} | {a['idle']:.2f}% | {oi} | {cs} |")

# L-independence of the local-view off builds
for P in ['c4x4', 'c4x8']:
    for d in (1, 2):
        x, y = load(f'{P}_d{d}_L1_off'), load(f'{P}_d{d}_L64_off')
        if x and y:
            print(f'{P} d{d} off: L=1 {x["tot"]} vs L=64 {y["tot"]} ->', 'same' if x['walls'] == y['walls'] else 'DIFFERENT')
