"""Compare the program output (from the program's command line to its end)
of same-named logs in two directories. Usage: cmp_prog.py OLD_DIR NEW_DIR"""
import os
import re
import sys

START = re.compile(r"VORTEX_DRIVER=\S+ .*\./\S+")
NOISE = re.compile(r"^(Elapsed: |make(\[\d+\])?: |### |g\+\+ |clang|/opt/vortex-tools/|ar |real\s|user\s|sys\s)")


def prog(path):
    out, on = [], False
    for l in open(path, errors="replace"):
        l = l.rstrip("\n")
        if not on:
            on = bool(START.search(l))
            continue
        if not NOISE.match(l):
            out.append(l)
    return out


old, new = sys.argv[1], sys.argv[2]
same = diff = 0
for fn in sorted(os.listdir(new)):
    if not fn.endswith(".log") or not os.path.exists(os.path.join(old, fn)):
        continue
    a, b = prog(os.path.join(old, fn)), prog(os.path.join(new, fn))
    if a == b:
        same += 1
    else:
        diff += 1
        k = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
        print(f"DIFF {fn}: line {k + 1}: old '{a[k] if k < len(a) else ''}' new '{b[k] if k < len(b) else ''}'")
print(f"{same} identical, {diff} differ")
