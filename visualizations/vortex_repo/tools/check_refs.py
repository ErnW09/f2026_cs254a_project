#!/usr/bin/env python3
"""Check every code reference in the site's JS against the Vortex source tree.

Finds {{path:line}} markup and quoted 'path:line' specs in data/ and js/pages/, then
verifies that the file exists and the line (range) is inside it. With --show, prints
the cited source line so a human (or agent) can eyeball that the citation is right.

Usage (stdlib only):
  python3 tools/check_refs.py                     # all files
  python3 tools/check_refs.py data/launch.js js/pages/launch.js --show
  VORTEX_ROOT=/path/to/vortex python3 tools/check_refs.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
# visualizations/vortex_repo -> project root -> vortex
DEFAULT_PROJECT = os.path.abspath(os.path.join(SITE, "..", ".."))
CANDIDATE_ROOTS = [
    os.environ.get("VORTEX_ROOT"),
    os.path.join(DEFAULT_PROJECT, "vortex"),
    "/home/ernwang/coursework/cs254a/project/vortex",
]
PROJECT_ROOTS = [
    os.environ.get("PROJECT_ROOT"),
    DEFAULT_PROJECT,
    "/home/ernwang/coursework/cs254a/project",
]

TOP = r"(?:sim|hw|sw|docs|tests|ci|profiles|third_party|miscs|project)/[\w.\-/+]*|VX_config\.toml|VX_types\.toml|configure|config\.mk\.in|Makefile\.in|AGENTS\.md|README\.md"
MARKUP = re.compile(r"\{\{\s*(" + TOP + r")(?::(\d+)(?:-(\d+))?)?\s*(?:\|[^}]*)?\}\}")
QUOTED = re.compile(r"""['"](""" + TOP + r""")(?::(\d+)(?:-(\d+))?)?(?:\|[^'"]*)?['"]""")


def find_root(cands, probe):
    for c in cands:
        if c and os.path.exists(os.path.join(c, probe)):
            return c
    return None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    show = "--show" in sys.argv
    vroot = find_root(CANDIDATE_ROOTS, "sim/simx/processor.cpp")
    proot = find_root(PROJECT_ROOTS, "docs/checkin.md") or find_root(PROJECT_ROOTS, "docs")
    if not vroot:
        print("cannot find the vortex source tree; set VORTEX_ROOT", file=sys.stderr)
        return 2
    files = []
    if args:
        files = [os.path.join(SITE, a) if not os.path.isabs(a) else a for a in args]
    else:
        for d in ("data", "js/pages"):
            for dp, _, fns in os.walk(os.path.join(SITE, d)):
                files += [os.path.join(dp, f) for f in fns if f.endswith(".js")]
    cache = {}
    bad = 0
    total = 0
    for f in sorted(files):
        text = open(f, encoding="utf-8").read()
        seen = set()
        for rx in (MARKUP, QUOTED):
            for m in rx.finditer(text):
                path, a, b = m.group(1), m.group(2), m.group(3)
                key = (path, a, b)
                if key in seen:
                    continue
                seen.add(key)
                total += 1
                lineno = text.count("\n", 0, m.start()) + 1
                where = f"{os.path.relpath(f, SITE)}:{lineno}"
                if path.startswith("project/"):
                    full = os.path.join(proot or "", path[len("project/"):])
                else:
                    full = os.path.join(vroot, path)
                if not os.path.exists(full):
                    print(f"MISSING  {where}: {path}")
                    bad += 1
                    continue
                if a is None or os.path.isdir(full):
                    continue
                if full not in cache:
                    try:
                        cache[full] = open(full, encoding="utf-8", errors="replace").read().split("\n")
                    except OSError:
                        cache[full] = []
                n = len(cache[full])
                lo, hi = int(a), int(b or a)
                if lo < 1 or hi > n or hi < lo:
                    print(f"RANGE    {where}: {path}:{a}{'-' + b if b else ''} (file has {n} lines)")
                    bad += 1
                    continue
                if show:
                    src = cache[full][lo - 1].strip()
                    print(f"ok       {where}: {path}:{lo}  | {src[:110]}")
    print(f"\nchecked {total} references, {bad} problems (vortex root: {vroot})")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
