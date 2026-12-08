"""First divergence between two simx traces, restricted to lines whose object
name matches a regex. usage: tracediff.py A B REGEX [context]"""
import re
import sys

a, b, pat = sys.argv[1], sys.argv[2], re.compile(sys.argv[3])
ctx = int(sys.argv[4]) if len(sys.argv) > 4 else 5
line_re = re.compile(r"^TRACE\s+(\d+): (\S+) (.*)$")


def load(path):
    out = []
    with open(path, errors="replace") as f:
        for ln in f:
            m = line_re.match(ln)
            if m and pat.search(m.group(2)):
                out.append((int(m.group(1)), m.group(2), m.group(3).rstrip()))
    return out


A, B = load(a), load(b)
print(f"lines: A={len(A)} B={len(B)}")
for i, (x, y) in enumerate(zip(A, B)):
    if x != y:
        print(f"first divergence at index {i}")
        for j in range(max(0, i - ctx), min(len(A), i + ctx)):
            print("A", A[j])
        print("---")
        for j in range(max(0, i - ctx), min(len(B), i + ctx)):
            print("B", B[j])
        break
else:
    print("no divergence in common prefix")
