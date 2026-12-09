#!/usr/bin/env python3
"""Helpers for accept.sh: extract the compared lines of a run log, compare
them with a golden, and check a case's headline numbers.

  accept_lines.py extract LOG                 print the compared lines
  accept_lines.py compare GOLDEN NEW [--tolerate=PFX,...] [--expect=SPEC]
        exit 0 when NEW matches GOLDEN; prints one summary line either way
  accept_lines.py summary LINES               print total/per-launch numbers

Compared lines: those starting with LAUNCH:, DATALINK:, MEMHOME:, PERF: and
the PASSED! marker, in order. --tolerate names line prefixes (e.g. DATALINK)
whose lines may carry extra key=value fields appended at the end: the new
line must start with every token of the golden line, in order and with the
same values, and every extra token must be key=value.

--expect checks headline numbers (comma-separated, all optional):
  total=N          sum of 'LAUNCH: wall_cycles=' over the launches
  walls=A/B/C      wall_cycles of each launch
  cycles=N         PERF cycles     instrs=N  PERF instrs
  link_rd=N        DATALINK req_rd messages in every launch (each launch)
"""
import re
import sys

PREFIXES = ("LAUNCH:", "DATALINK:", "MEMHOME:", "PERF:", "PASSED!")


def extract(path):
    out = []
    with open(path, encoding="utf-8", errors="surrogateescape") as f:
        for line in f:
            line = line.rstrip("\n")
            if line.startswith(PREFIXES):
                out.append(line.rstrip())
    return out


def tokens(line):
    return [t for t in re.split(r"[ ,]+", line) if t]


def line_match(g, n, tolerate):
    if g == n:
        return True
    if not any(g.startswith(p) for p in tolerate):
        return False
    gt, nt = tokens(g), tokens(n)
    if len(nt) < len(gt) or nt[:len(gt)] != gt:
        return False
    return all(re.fullmatch(r"[A-Za-z_]\w*=\S*", t) for t in nt[len(gt):])


def kv(line):
    out = {}
    for t in tokens(line):
        p = t.find("=")
        if p > 0:
            out[t[:p]] = t[p + 1:]
    return out


def summary(lines):
    walls, link_rd, cur = [], [], None
    perf = {}
    for l in lines:
        if l.startswith("LAUNCH: wall_cycles="):
            walls.append(int(kv(l)["wall_cycles"]))
            cur = len(walls) - 1
            link_rd.append(0)
        elif l.startswith("DATALINK: link=") and cur is not None:
            link_rd[cur] += int(kv(l).get("req_rd", "0/0").split("/")[0])
        elif l.startswith("PERF: instrs=") and not perf:
            K = kv(l)
            perf = dict(instrs=K.get("instrs"), cycles=K.get("cycles"))
    has_link = any(l.startswith("DATALINK: link=") for l in lines)
    return dict(walls=walls, total=sum(walls), link_rd=link_rd if has_link else None,
                passed=any(l.startswith("PASSED!") for l in lines), **perf)


def check_expect(s, spec):
    errs = []
    for item in filter(None, spec.split(",")):
        k, _, v = item.partition("=")
        if k == "total" and s["total"] != int(v):
            errs.append(f"total {s['total']} != {v}")
        elif k == "walls" and "/".join(map(str, s["walls"])) != v:
            errs.append(f"walls {'/'.join(map(str, s['walls']))} != {v}")
        elif k in ("cycles", "instrs") and s.get(k) != v:
            errs.append(f"{k} {s.get(k)} != {v}")
        elif k == "link_rd" and (s["link_rd"] is None or any(x != int(v) for x in s["link_rd"])):
            errs.append(f"link_rd per launch {s['link_rd']} != {v}")
    return errs


def compare(golden, new, tolerate, expect):
    g = [l.rstrip("\n") for l in open(golden, encoding="utf-8")]
    n = extract(new) if not new.endswith(".lines") else \
        [l.rstrip("\n") for l in open(new, encoding="utf-8")]
    errs = []
    if len(g) != len(n):
        errs.append(f"{len(n)} compared lines, golden has {len(g)}")
    for i, (a, b) in enumerate(zip(g, n)):
        if not line_match(a, b, tolerate):
            errs.append(f"line {i + 1} differs: golden '{a}' new '{b}'")
            break
    s = summary(n)
    if not s["passed"]:
        errs.append("no PASSED! line")
    if expect:
        errs += check_expect(s, expect)
    walls = "/".join(map(str, s["walls"]))
    msg = f"total={s['total']} ({walls})"
    if s["link_rd"] is not None:
        msg += f" link_rd/launch={'/'.join(map(str, s['link_rd']))}"
    print(msg + ("" if not errs else " | " + "; ".join(errs)))
    return 0 if not errs else 1


def main():
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        return 2
    if a[0] == "extract":
        print("\n".join(extract(a[1])))
        return 0
    if a[0] == "summary":
        lines = [l.rstrip("\n") for l in open(a[1], encoding="utf-8")]
        print(summary(lines))
        return 0
    if a[0] == "compare":
        tol, exp = [], ""
        for x in a[3:]:
            if x.startswith("--tolerate="):
                tol += [p if p.endswith(":") else p + ":" for p in x.split("=", 1)[1].split(",") if p]
            elif x.startswith("--expect="):
                exp = x.split("=", 1)[1]
        return compare(a[1], a[2], tol, exp)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
