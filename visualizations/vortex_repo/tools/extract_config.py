#!/usr/bin/env python3
"""Extract the Vortex configuration knobs into data/config_knobs.js (stdlib only).

Regenerate (from visualizations/vortex_repo/):

    python3 tools/extract_config.py                 # vortex root = the project checkout
    python3 tools/extract_config.py --vortex /path/to/vortex

What it reads (all read-only; nothing in the vortex tree is modified or run through git):

  * VX_config.toml, line by line, so the comment block directly above each key is kept
    (a blank line detaches a comment) along with trailing `# ...` comments, the [section],
    the [[enum]] / [[param]] / [[builtin]] blocks and "expr: ..." values.
  * VX_types.toml: only a compact section summary (name, line, key count, namespaces).
  * sim/simx and sim/common: every VX_CFG_* / VX_DBG_* token, so each knob lists where SimX
    uses it (first hit per file, capped at MAX_HITS, plus the real total).
  * profiles/*.json: name, description, xlen, extends and the knob values by section.
  * ci/gen_config.py, run as a subprocess with the same flags the Makefiles use, to record
    each knob's resolved default for XLEN 32 and 64, and a "what-if" table: which derived
    knobs change when one override is applied. The numbers therefore come from the real
    generator, not from a re-implementation. Use --no-resolve to skip this step.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
DEFAULT_VORTEX = "/home/ernwang/coursework/cs254a/project/vortex"
DEFAULT_OUT = os.path.join(SITE, "data", "config_knobs.js")
MAX_HITS = 6
SRC_DIRS = ("sim/simx", "sim/common")
SRC_EXT = (".cpp", ".h", ".hpp", ".cc", ".inl")

# Single overrides whose effect on derived knobs is recorded (label, cflags).
WHATIFS = [
    ("-DVX_CFG_NUM_THREADS=8", "-DVX_CFG_NUM_THREADS=8"),
    ("-DVX_CFG_NUM_THREADS=32", "-DVX_CFG_NUM_THREADS=32"),
    ("-DVX_CFG_NUM_WARPS=16", "-DVX_CFG_NUM_WARPS=16"),
    ("-DVX_CFG_NUM_WARPS=64", "-DVX_CFG_NUM_WARPS=64"),
    ("-DVX_CFG_NUM_CORES=4", "-DVX_CFG_NUM_CORES=4"),
    ("-DVX_CFG_NUM_CLUSTERS=2", "-DVX_CFG_NUM_CLUSTERS=2"),
    ("-DVX_CFG_SOCKET_SIZE=4", "-DVX_CFG_SOCKET_SIZE=4"),
    ("-DVX_CFG_L2_ENABLE", "-DVX_CFG_L2_ENABLE"),
    ("-DVX_CFG_L3_ENABLE", "-DVX_CFG_L3_ENABLE"),
    ("-DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE", "-DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE"),
    ("-DVX_CFG_DCACHE_SIZE=32768", "-DVX_CFG_DCACHE_SIZE=32768"),
    ("-DVX_CFG_L2_SIZE=4194304", "-DVX_CFG_L2_ENABLE -DVX_CFG_L2_SIZE=4194304"),
    ("-DVX_CFG_MEM_BLOCK_SIZE=128", "-DVX_CFG_MEM_BLOCK_SIZE=128"),
    ("-DVX_CFG_EXT_TCU_ENABLE", "-DVX_CFG_EXT_TCU_ENABLE"),
    ("-DVX_CFG_EXT_C_ENABLE", "-DVX_CFG_EXT_C_ENABLE"),
    ("-DVX_CFG_FPU_TYPE_DPI", "-DVX_CFG_FPU_TYPE_DPI"),
    ("-DVX_CFG_LMEM_DISABLE", "-DVX_CFG_LMEM_DISABLE"),
    ("-DVX_CFG_KMU_LINK_LATENCY=16", "-DVX_CFG_KMU_LINK_LATENCY=16"),
    ("-DVX_CFG_KMU_LAUNCH_CREDITS=4", "-DVX_CFG_KMU_LAUNCH_CREDITS=4"),
    ("-DL2_ENABLE (misspelled: no VX_CFG_ prefix)", "-DL2_ENABLE"),
]

SECTION_RE = re.compile(r"^\[([A-Za-z0-9_]+)\]\s*(?:#.*)?$")
ARRAY_RE = re.compile(r"^\[\[([A-Za-z0-9_]+)\]\]\s*(?:#.*)?$")
KEY_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$")
DOLLAR_RE = re.compile(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?")
TOKEN_RE = re.compile(r"\b(?:VX_CFG|VX_DBG)_[A-Z0-9_]+\b")
PUBLIC_RE = re.compile(r"^[A-Z0-9_]+$")


def split_trailing_comment(rest):
    """Split 'value  # note' into (value, note), ignoring '#' inside quotes."""
    quote = None
    for i, ch in enumerate(rest):
        if quote:
            if ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch == "#":
            return rest[:i].rstrip(), rest[i + 1:].strip()
    return rest.rstrip(), ""


def parse_value(raw):
    """Classify a raw toml value. Returns (kind, expr, values)."""
    v = raw.strip()
    if v in ("true", "false"):
        return "bool", None, None
    if v.startswith("[") and v.endswith("]"):
        items = [x.strip().strip("\"'") for x in v[1:-1].split(",") if x.strip()]
        return "list", None, items
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        s = v[1:-1]
        if s.strip().startswith("expr:"):
            return "expr", s.strip()[len("expr:"):].strip(), None
        return "string", None, None
    if re.fullmatch(r"[+-]?0[xX][0-9A-Fa-f_]+", v):
        return "hex", None, None
    if re.fullmatch(r"[+-]?\d+", v):
        return "int", None, None
    return "string", None, None


def parse_toml(path):
    """Line-by-line parse that keeps comments. Returns (entries, sections, enums, others)."""
    entries = []
    sections = []
    enums = {}
    others = []  # [[param]] / [[builtin]] / [[extern]] declarations
    section = None
    block = None  # name of the current [[array]] block, or None
    comment = []
    prev_blank = True
    with open(path, encoding="utf-8") as f:
        lines = f.read().splitlines()
    for ln, line in enumerate(lines, 1):
        s = line.strip()
        if not s:
            comment = []
            prev_blank = True
            continue
        if s.startswith("#"):
            comment.append(s[1:].strip())
            prev_blank = False
            continue
        m = ARRAY_RE.match(s)
        if m:
            block, section = m.group(1), None
            comment = []
            continue
        m = SECTION_RE.match(s)
        if m:
            section, block = m.group(1), None
            sections.append({"name": section, "line": ln, "keys": 0, "public": 0})
            comment = []
            continue
        m = KEY_RE.match(s)
        if not m:
            raise SystemExit("%s:%d: unrecognized line: %r" % (path, ln, line))
        name = m.group(1)
        value, trailing = split_trailing_comment(m.group(2))
        kind, expr, items = parse_value(value)
        if block == "enum":
            enums[name] = {"values": items or [], "line": ln}
        elif block in ("param", "builtin", "extern"):
            others.append({"name": name, "block": block, "type": value.strip("\"'"), "line": ln})
        else:
            entries.append({
                "name": name, "section": section, "line": ln, "raw": value,
                "kind": kind, "expr": expr,
                "comment": " ".join(comment).strip(),
                "trailing": trailing,
            })
            if sections:
                sections[-1]["keys"] += 1
                if PUBLIC_RE.match(name):
                    sections[-1]["public"] += 1
        comment = []
    return entries, sections, enums, others


def build_knobs(entries, enums, others):
    by_name = {e["name"]: e for e in entries}
    knobs = []
    for e in entries:
        name = e["name"]
        k = {
            "name": name, "section": e["section"], "line": e["line"], "raw": e["raw"],
            "kind": e["kind"], "comment": e["comment"],
        }
        if e["trailing"]:
            k["trailing"] = e["trailing"]
        if not PUBLIC_RE.match(name):
            k["kind"] = "private"
            k["private"] = True
            if e["kind"] == "expr":
                k["expr"] = e["expr"]
        elif name in enums:
            k["kind"] = "enum"
            k["values"] = enums[name]["values"]
            k["enumLine"] = enums[name]["line"]
            if e["kind"] == "expr":
                k["expr"] = e["expr"]
        elif e["kind"] == "expr":
            k["kind"] = "expr"
            k["expr"] = e["expr"]
        # an *_ENABLE boolean (literal or expr) gets an integer *_ENABLED mirror
        if name.endswith("_ENABLE") and PUBLIC_RE.match(name):
            k["mirror"] = name + "D"
        if k.get("expr"):
            deps = []
            for d in DOLLAR_RE.findall(k["expr"]):
                c = canon_dep(d, by_name, enums)
                if c and c not in deps:
                    deps.append(c)
            k["deps"] = deps
            k["refs"] = sorted(set(DOLLAR_RE.findall(k["expr"])))
        knobs.append(k)
    # enum declarations that have no section entry (VX_CFG_XLEN)
    for name, spec in enums.items():
        if name not in by_name:
            knobs.append({"name": name, "section": "[[enum]]", "line": spec["line"],
                          "raw": "[" + ", ".join(spec["values"]) + "]", "kind": "enum",
                          "values": spec["values"], "enumLine": spec["line"],
                          "comment": "", "noDefault": True})
    for o in others:
        knobs.append({"name": o["name"], "section": "[[%s]]" % o["block"], "line": o["line"],
                      "raw": o["type"], "kind": o["block"], "comment": ""})
    # reverse edges
    index = {k["name"]: k for k in knobs}
    for k in knobs:
        for d in k.get("deps", []):
            if d in index:
                index[d].setdefault("usedIn", []).append(k["name"])
    return knobs


def canon_dep(d, by_name, enums):
    """Map a $NAME reference to the knob that defines it (or None for toolchain builtins)."""
    if d in by_name or d in enums:
        return d
    if d.endswith("_ENABLED") and d[:-1] in by_name:
        return d[:-1]
    if "_" in d:
        base = d.rsplit("_", 1)[0]
        if base in enums:
            return base
    return None


def scan_sources(vortex):
    """token -> [(relpath, line, snippet)] over sim/simx and sim/common."""
    index = {}
    nfiles = 0
    for sub in SRC_DIRS:
        root = os.path.join(vortex, sub)
        for dp, dn, fn in os.walk(root):
            dn.sort()
            for name in sorted(fn):
                if not name.endswith(SRC_EXT):
                    continue
                path = os.path.join(dp, name)
                rel = os.path.relpath(path, vortex)
                nfiles += 1
                try:
                    with open(path, encoding="utf-8", errors="replace") as f:
                        for ln, text in enumerate(f, 1):
                            for t in set(TOKEN_RE.findall(text)):
                                snip = " ".join(text.split())
                                if len(snip) > 110:
                                    snip = snip[:107] + "..."
                                index.setdefault(t, []).append((rel, ln, snip))
                except OSError:
                    pass
    return index, nfiles


def attach_hits(knobs, index):
    for k in knobs:
        name = k["name"]
        if not PUBLIC_RE.match(name) or not name.startswith(("VX_CFG_", "VX_DBG_")):
            continue
        toks = [name]
        if k.get("mirror"):
            toks.append(k["mirror"])
        for v in k.get("values", []) if k["kind"] == "enum" else []:
            toks.append("%s_%s" % (name, v))
        seen, hits = set(), []
        for t in toks:
            for h in index.get(t, []):
                if (h[0], h[1]) not in seen:
                    seen.add((h[0], h[1]))
                    hits.append(h)
        if not hits:
            continue
        hits.sort(key=lambda h: (h[0], h[1]))
        files = []
        for h in hits:
            if h[0] not in files:
                files.append(h[0])
        picked, used = [], set()
        for f in files:  # first hit of each file, then fill
            for h in hits:
                if h[0] == f:
                    picked.append(h)
                    used.add((h[0], h[1]))
                    break
            if len(picked) >= MAX_HITS:
                break
        for h in hits:
            if len(picked) >= MAX_HITS:
                break
            if (h[0], h[1]) not in used:
                picked.append(h)
        picked.sort(key=lambda h: (h[0], h[1]))
        k["hitCount"] = len(hits)
        k["fileCount"] = len(files)
        k["hits"] = [{"p": h[0], "l": h[1], "t": h[2]} for h in picked]


def run_gen(vortex, cflags, xlen):
    """Run ci/gen_config.py --cflags and return {NAME: value} (flag-only names map to True)."""
    gen = os.path.join(vortex, "ci", "gen_config.py")
    env = dict(os.environ, XLEN=str(xlen))
    cmd = [sys.executable, "-I", gen, "--config", os.path.join(vortex, "VX_config.toml"),
           "--cflags", "-DVX_CFG_XLEN=%d %s" % (xlen, cflags)]
    r = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "gen_config failed")
    out = {}
    for tok in r.stdout.split():
        if not tok.startswith("-D"):
            continue
        n, _, v = tok[2:].partition("=")
        out[n] = v if _ else True
    return out


def value_of(k, resolved):
    n = k["name"]
    if k["kind"] == "private":
        return None
    if n in resolved:
        v = resolved[n]
        return "on" if v is True else v
    if n.endswith("_ENABLE"):
        return "off"
    return None


def attach_resolved(knobs, vortex):
    r32 = run_gen(vortex, "", 32)
    r64 = run_gen(vortex, "", 64)
    for k in knobs:
        if k["kind"] in ("private", "param", "builtin", "extern"):
            continue
        a, b = value_of(k, r32), value_of(k, r64)
        if a is not None:
            k["v32"] = a
        if b is not None and b != a:
            k["v64"] = b
    return r32


def whatifs(vortex, base):
    out = []
    for label, cflags in WHATIFS:
        entry = {"label": label, "cflags": cflags}
        try:
            res = run_gen(vortex, cflags, 32)
        except RuntimeError as e:
            entry["error"] = str(e)
            out.append(entry)
            continue
        changed = []
        for n in sorted(set(base) | set(res)):
            if n.endswith("_ENABLED"):
                continue
            a, b = base.get(n), res.get(n)
            if a == b:
                continue
            # flag-only names (booleans) show as on/off
            fa = "off" if a is None else ("on" if a is True else a)
            fb = "off" if b is None else ("on" if b is True else b)
            # enum companions (X_TYPE_DPI) just restate the enum value
            if (a is True or a is None) and (b is True or b is None) and re.search(r"_(TYPE|XLEN)_", n):
                continue
            changed.append([n, fa, fb])
        entry["changed"] = changed
        out.append(entry)
    return out


def read_profiles(vortex):
    out = []
    pdir = os.path.join(vortex, "profiles")
    if not os.path.isdir(pdir):
        return out
    for fn in sorted(os.listdir(pdir)):
        if not fn.endswith(".json"):
            continue
        with open(os.path.join(pdir, fn), encoding="utf-8") as f:
            d = json.load(f)
        out.append({
            "id": fn[:-5], "name": d.get("name", fn[:-5]), "description": d.get("description", ""),
            "xlen": d.get("xlen"), "extends": d.get("extends"),
            "core": d.get("core", {}), "chip": d.get("chip", {}), "platform": d.get("platform", {}),
        })
    return out


def types_summary(path):
    entries, sections, enums, others = parse_toml(path)
    by_sec = {}
    for e in entries:
        by_sec.setdefault(e["section"], []).append(e)
    out = []
    for s in sections:
        keys = by_sec.get(s["name"], [])
        prefixes = sorted({"_".join(e["name"].split("_")[:2]) for e in keys if PUBLIC_RE.match(e["name"])})
        out.append({"name": s["name"], "line": s["line"], "keys": s["keys"], "public": s["public"],
                    "prefixes": prefixes[:4], "first": keys[0]["name"] if keys else ""})
    return out


def js_dump(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--vortex", default=DEFAULT_VORTEX, help="vortex checkout (default: %(default)s)")
    ap.add_argument("--out", default=DEFAULT_OUT, help="output JS file (default: %(default)s)")
    ap.add_argument("--no-resolve", action="store_true", help="skip ci/gen_config.py (no resolved defaults / what-ifs)")
    a = ap.parse_args()

    vortex = os.path.abspath(a.vortex)
    toml = os.path.join(vortex, "VX_config.toml")
    if not os.path.isfile(toml):
        raise SystemExit("not a vortex checkout (no VX_config.toml): %s" % vortex)

    entries, sections, enums, others = parse_toml(toml)
    knobs = build_knobs(entries, enums, others)
    index, nfiles = scan_sources(vortex)
    attach_hits(knobs, index)

    what = []
    resolve_note = "skipped (--no-resolve)"
    if not a.no_resolve:
        try:
            base = attach_resolved(knobs, vortex)
            what = whatifs(vortex, base)
            resolve_note = "ci/gen_config.py --cflags, XLEN 32 and 64"
        except (RuntimeError, OSError) as e:
            resolve_note = "failed: %s" % e
            print("warning: could not run gen_config.py: %s" % e, file=sys.stderr)

    types_path = os.path.join(vortex, "VX_types.toml")
    types = types_summary(types_path) if os.path.isfile(types_path) else []
    with open(toml, "rb") as f:
        sha = hashlib.sha256(f.read()).hexdigest()[:12]

    meta = {
        "source": "VX_config.toml", "sha256": sha, "lines": sum(1 for _ in open(toml, encoding="utf-8")),
        "knobs": len(knobs),
        "public": sum(1 for k in knobs if k["kind"] not in ("private", "param", "builtin", "extern") and PUBLIC_RE.match(k["name"])),
        "searchedFiles": nfiles, "searchedDirs": list(SRC_DIRS), "maxHits": MAX_HITS, "resolved": resolve_note,
    }
    data = {"meta": meta, "sections": sections, "knobs": knobs, "whatifs": what,
            "profiles": read_profiles(vortex), "typesSections": types}

    header = (
        "/* GENERATED by tools/extract_config.py - do not edit by hand.\n"
        "   Regenerate (from visualizations/vortex_repo/):\n"
        "       python3 tools/extract_config.py [--vortex <path to vortex checkout>]\n"
        "   Source: VX_config.toml (sha256 %s), sim/simx + sim/common, profiles/*.json, ci/gen_config.py.\n"
        "   Shape: {meta, sections[], knobs[], whatifs[], profiles[], typesSections[]}. A knob is\n"
        "   {name, section, line, raw, kind, comment, trailing?, expr?, deps?, usedIn?, values?, mirror?,\n"
        "    v32?, v64?, hitCount?, fileCount?, hits?[{p,l,t}]}; kind is bool|int|hex|string|enum|expr|private|param|builtin. */\n"
    ) % sha
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(header)
        f.write("window.VX.data.config_knobs = {\n")
        f.write('"meta":%s,\n' % js_dump(meta))
        f.write('"sections":%s,\n' % js_dump(sections))
        f.write('"knobs":[\n' + ",\n".join(js_dump(k) for k in knobs) + "\n],\n")
        f.write('"whatifs":[\n' + ",\n".join(js_dump(w) for w in what) + "\n],\n")
        f.write('"profiles":[\n' + ",\n".join(js_dump(p) for p in data["profiles"]) + "\n],\n")
        f.write('"typesSections":%s\n' % js_dump(types))
        f.write("};\n")
    size = os.path.getsize(a.out)
    print("wrote %s (%d bytes): %d knobs (%d public), %d sections, %d what-ifs, %d profiles, %d source files scanned"
          % (a.out, size, meta["knobs"], meta["public"], len(sections), len(what), len(data["profiles"]), nfiles))


if __name__ == "__main__":
    main()
