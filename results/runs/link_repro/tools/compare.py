#!/usr/bin/env python3
"""Compare new run logs against reference outputs, line by line.

usage: compare.py <log dir>   (raw <label>.log or stripped <label>.txt)
Compares every LAUNCH:, DATALINK:, MEMHOME:, PERF: and PASSED! line, after
stripping the appended ' wr_real_bytes=N amo_real_bytes=N' fields.
"""
import re
import sys
from pathlib import Path

RUNS = Path('/home/ernwang/coursework/cs254a/project/results/runs')
REF = {
    'r1_sgemm_c2': 'tiefix/cl_hub_sgemm_c2',
    'r2_chain_c2': 'tiefix/cl_hub_chain_c2',
    'r3_chain_c2_link': 'tiefix/cl_hub_chain_c2_link',
    'm_c2_mode2_bw8': 'sgemm_chain/c2_mode2_bw8',
    'm_c2_stock_lat1': 'sgemm_chain/c2_stock_lat1',
    'm_c2_stock_bwhuge': 'sgemm_chain/c2_stock_bwhuge',
    'm_c2_mode2_bw32': 'sgemm_chain/c2_mode2_bw32',
    'r7_c4x4_nolink_d0': 'sgemm_chain/scale_4x4',
    'r7_c4x4_nolink_d1': 'sgemm_chain/c4x4_mode1',
    'r7_c4x4_nolink_d2': 'sgemm_chain/c4x4_mode2',
}
for d in (0, 1, 2):
    REF[f'r4_c2x4_hub_d{d}'] = f'chiplet_memory/c2x4_n32_hub_d{d}'
    REF[f'r5_c4x4_hub_d{d}'] = f'chiplet_memory/c4x4_n64_hub_d{d}'
    REF[f'r6_c4x8_hub_d{d}'] = f'chiplet_memory/c4x8_n64_hub_d{d}'
    REF[f'r8_c4x4_pc_il_d{d}'] = f'chiplet_memory/c4x4_n64_pc_il_d{d}'
    REF[f'r8_c4x4_pc_ft_d{d}'] = f'chiplet_memory/c4x4_n64_pc_ft_d{d}'
    REF[f'm_c4x4_pc_ft_h1_d{d}'] = f'chiplet_memory/c4x4_n64_pc_ft_h1_d{d}'
    REF[f'm_c4x8_hub_l19_d{d}'] = f'central_sensitivity/c4x8_n64_hub_l19_d{d}'
    REF[f'm_c4x8_hub_l21_d{d}'] = f'central_sensitivity/c4x8_n64_hub_l21_d{d}'

KEEP = re.compile(r'^(LAUNCH:|DATALINK:|MEMHOME:|PERF:|PASSED!)')
APPENDED = re.compile(r' wr_real_bytes=\d+ amo_real_bytes=\d+$')


def lines(path, strip):
    out = []
    for line in Path(path).read_text(errors='replace').splitlines():
        if KEEP.match(line):
            out.append(APPENDED.sub('', line) if strip else line)
    return out


def wall(ls):
    return sum(int(re.search(r'wall_cycles=(\d+)', l).group(1)) for l in ls if l.startswith('LAUNCH: wall'))


def main():
    logdir = Path(sys.argv[1])
    print('label | reference | ref wall | new wall | lines | identical')
    for label, ref in REF.items():
        log = logdir / f'{label}.log'
        if not log.exists():
            log = logdir / f'{label}.txt'
        if not log.exists():
            continue
        a = lines(RUNS / f'{ref}.txt', False)
        raw = lines(log, False)
        b = lines(log, True)
        appended = sum(1 for l in raw if l.startswith('DATALINK: link=') and APPENDED.search(l))
        links = sum(1 for l in raw if l.startswith('DATALINK: link='))
        same = (a == b)
        note = '' if appended == links else f' (appended fields on {appended}/{links} link lines)'
        print(f'{label} | {ref} | {wall(a)} | {wall(b)} | {len(a)}/{len(b)} | {"yes" if same else "NO"}{note}')
        if not same:
            for i, (x, y) in enumerate(zip(a, b)):
                if x != y:
                    print(f'   first diff at line {i}:\n   ref: {x}\n   new: {y}')
                    break


if __name__ == '__main__':
    main()
