#!/usr/bin/env python3
"""analyze.py <runs root> [table ...]: tables for docs/workloads_char_discussion.md.

Reads the stripped run files of the sets workloads_char, workloads_trace,
workloads_pcft and workloads_noise under <runs root> (results/runs), and for
the sgemm_chain comparison chiplet_memory/c4x4_n64_{hub,pc_ft}_d{1,2}.txt.
Prints markdown tables:
  1. cycles by mode (L1, L16, L16hub) per workload and point, gap to the fastest;
  2. idle share and data-link bytes per mode at L1;
  3. the kernel boundary: L16hub against L16 (and L16 against L1);
  4. CTAs per launch (mode 3's ctas_per_chiplet and CTRLLINK cta=);
  5. guassian per launch: Fan1 / Fan2 cycles by mode;
  6. small launches: per-launch cycles by mode for grids of 1-4 CTAs;
  7. placement from VORTEX_CTA_TRACE (workloads_trace);
  8. per-chiplet memory with first touch (workloads_pcft) against hub memory;
  9. sgemm2 against sgemm_chain -n64 under first touch and hub memory;
 10. timing noise at data-link latency 20 / 21 / 22 (workloads_noise);
 11. claim 2 from scripts/claim2_control_share.py on the L16hub runs.
Standard library only.
"""
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict

ROOT = sys.argv[1] if len(sys.argv) > 1 else "results/runs"
HERE = os.path.dirname(os.path.abspath(__file__))
CLAIM2 = os.path.join(HERE, "..", "..", "..", "..", "scripts", "claim2_control_share.py")
WL = ["pathfinder", "nw", "lud", "gauss", "sgemm2", "tcu"]
WL_NAME = {"pathfinder": "pathfinder -n64", "nw": "nw -n 256", "lud": "lud -s 64",
           "gauss": "guassian -s 32", "sgemm2": "sgemm2 -n 64 -t 4", "tcu": "sgemm_tcu 64x64x64"}
MODES = ["0", "1", "2", "3"]
MODE_NAME = {"0": "central", "1": "contiguous", "2": "interleaved", "3": "mode 3"}
TOPOS = ["4x4", "4x8"]
VARIANTS = ["L1", "L16", "L16hub"]


def kv(line):
    return {k: v.rstrip(",") for k, v in re.findall(r"(\w+)=([0-9A-Za-z,.\-/]+)", line)}


_cache = {}


def load(set_name, label):
    p = os.path.join(ROOT, set_name, label + ".txt")
    if p in _cache:
        return _cache[p]
    if not os.path.exists(p):
        _cache[p] = None
        return None
    launches, cur = [], None
    trace = []
    passed = False
    for l in open(p, encoding="utf-8", errors="replace"):
        l = l.rstrip("\n")
        if l.startswith("LAUNCH: wall_cycles="):
            k = kv(l)
            cur = dict(wall=int(k["wall_cycles"]), idle=int(k["core_idle_cycles"]),
                       cores=int(k["cores"]), dispatch=None, b=None, ctrl=None,
                       link=Counter(), mem={})
            launches.append(cur)
        elif cur is None:
            pass
        elif l.startswith("LAUNCH: dispatch="):
            cur["dispatch"] = kv(l)
        elif l.startswith("BOUNDARY:"):
            cur["b"] = kv(l)
        elif l.startswith("CTRLLINK:"):
            cur["ctrl"] = {k: int(v) for k, v in kv(l).items()}
        elif l.startswith("DATALINK: link="):
            k = kv(l)
            for kind in ("req_rd", "req_wr", "req_amo", "req_other", "rsp_rd"):
                m, b = k[kind].split("/")
                cur["link"][kind + "_msgs"] += int(m)
                cur["link"][kind + "_bytes"] += int(b)
                cur["link"]["c%s_bytes" % k["cluster"]] += int(b)
        elif l.startswith("MEMHOME: chiplet="):
            k = kv(l)
            cur["mem"][int(k["chiplet"])] = {x: int(k[x]) for x in
                                             ("pages", "local_rd", "local_wr", "remote_rd", "remote_wr")}
        if l.startswith("CTATRACE:"):
            k = kv(l)
            trace.append((int(k["core"]), int(k["ctx"]), k["block"]))
        if l.strip() == "PASSED!":
            passed = True
    r = dict(launches=launches, trace=trace, passed=passed,
             total=sum(x["wall"] for x in launches))
    _cache[p] = r
    return r


def link_bytes(L):
    return sum(v for k, v in L["link"].items() if k.endswith("_bytes") and not k.startswith("c"))


def run_link_bytes(r):
    return sum(link_bytes(L) for L in r["launches"])


def idle_pct(r):
    cw = sum(L["cores"] * L["wall"] for L in r["launches"])
    return 100.0 * sum(L["idle"] for L in r["launches"]) / cw if cw else 0.0


def fmt(n):
    return f"{n:,}"


def gap_text(vals):
    """vals: {mode: total}; 'name +x.x%' for each mode behind the fastest."""
    best = min(vals.values())
    bm = [m for m, v in vals.items() if v == best]
    parts = []
    for m, v in vals.items():
        if m in bm:
            continue
        parts.append(f"{MODE_NAME[m]} +{100.0 * (v - best) / best:.1f}%")
    return f"fastest {'/'.join(MODE_NAME[m] for m in bm)}; " + ", ".join(parts)


def char(label):
    return load("workloads_char", label)


def t_cycles():
    for v in VARIANTS:
        print(f"\n### Cycles by mode, {v}\n")
        print("| Point | Workload | Kernels | Central | Contiguous | Interleaved | Mode 3 | Behind the fastest |")
        print("|---|---|---|---|---|---|---|---|")
        for topo in TOPOS:
            for w in WL:
                vals, n = {}, ""
                for m in MODES:
                    r = char(f"c_{topo}_{w}_d{m}_{v}")
                    if r is None:
                        continue
                    if not r["passed"]:
                        vals[m] = None
                        continue
                    vals[m] = r["total"]
                    n = len(r["launches"])
                if not vals:
                    continue
                cells = [fmt(vals[m]) if vals.get(m) else ("FAILED" if m in vals else "-") for m in MODES]
                ok = {m: x for m, x in vals.items() if x}
                print(f"| {topo} | {WL_NAME[w]} | {n} | " + " | ".join(cells) + f" | {gap_text(ok)} |")


def t_idle_link():
    print("\n### Idle share and data-link bytes, L1\n")
    print("| Point | Workload | Idle: central / contiguous / interleaved / mode 3 | Link MB: central / contiguous / interleaved / mode 3 |")
    print("|---|---|---|---|")
    for topo in TOPOS:
        for w in WL:
            rs = {m: char(f"c_{topo}_{w}_d{m}_L1") for m in MODES}
            if not any(rs.values()):
                continue
            idl = " / ".join(f"{idle_pct(r):.1f}%" if r else "-" for r in rs.values())
            lb = " / ".join(f"{run_link_bytes(r) / 1e6:.2f}" if r else "-" for r in rs.values())
            print(f"| {topo} | {WL_NAME[w]} | {idl} | {lb} |")


def t_boundary():
    print("\n### Kernel boundary: L16hub against L16, and L16 against L1\n")
    print("Added = L16hub total − L16 total (the boundary at control latency 16). "
          "Boundary = summed BOUNDARY boundary_cycles. Share = added / L16hub total.\n")
    print("| Point | Workload | Kernels | Mode | L1 | L16 | L16hub | L16 − L1 | Added | Added per kernel | Boundary summed | Share |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for topo in TOPOS:
        for w in ["pathfinder", "nw", "lud", "gauss"]:
            for m in MODES:
                r1, r16, rh = (char(f"c_{topo}_{w}_d{m}_{v}") for v in VARIANTS)
                if not (r1 and r16 and rh):
                    continue
                n = len(rh["launches"])
                add = rh["total"] - r16["total"]
                bsum = sum(int(L["b"]["boundary_cycles"]) for L in rh["launches"] if L["b"])
                print(f"| {topo} | {WL_NAME[w]} | {n} | {MODE_NAME[m]} | {fmt(r1['total'])} | {fmt(r16['total'])} | "
                      f"{fmt(rh['total'])} | {r16['total'] - r1['total']:+,} | {add:+,} | {add / n:+.1f} | {fmt(bsum)} | "
                      f"{100.0 * add / rh['total']:.2f}% |")


def compress(xs):
    """Run-length text: 4,4,4 -> '4×3'; a repeated block -> '(32, 1024)×31'."""
    for p in range(2, 4):
        if len(xs) >= 2 * p and len(xs) % p == 0 and xs == xs[:p] * (len(xs) // p):
            return "(" + ", ".join(map(str, xs[:p])) + f")×{len(xs) // p}"
    out, i = [], 0
    while i < len(xs):
        j = i
        while j + 1 < len(xs) and xs[j + 1] == xs[i]:
            j += 1
        out.append(f"{xs[i]}" + (f"×{j - i + 1}" if j > i else ""))
        i = j + 1
    return ", ".join(out)


def t_ctas():
    print("\n### CTAs per launch (4x4)\n")
    print("From mode 3's `LAUNCH: dispatch=` line (sum of ctas_per_chiplet) and from CTRLLINK cta= in the central L16hub run.\n")
    print("| Workload | Launches | CTAs per launch (mode 3) | Total CTAs | CTRLLINK cta total (central, L16hub) |")
    print("|---|---|---|---|---|")
    for w in WL:
        r3 = char(f"c_4x4_{w}_d3_L1")
        rh = char(f"c_4x4_{w}_d0_L16hub")
        if not r3:
            continue
        g = [sum(int(x) for x in L["dispatch"]["ctas_per_chiplet"].split(",")) for L in r3["launches"]]
        ct = sum(L["ctrl"]["cta"] for L in rh["launches"]) if rh else "-"
        print(f"| {WL_NAME[w]} | {len(g)} | {compress(g)} | {fmt(sum(g))} | {fmt(ct) if rh else '-'} |")


def t_gauss():
    print("\n### guassian per launch (L1)\n")
    for topo in TOPOS:
        rs = {m: char(f"c_{topo}_gauss_d{m}_L1") for m in MODES}
        if not all(rs.values()):
            continue
        print(f"\n{topo}:\n")
        print("| Step t | Fan1: central / contiguous / interleaved / mode 3 | Fan2: central / contiguous / interleaved / mode 3 | Fan2 idle share, central / interleaved |")
        print("|---|---|---|---|")
        nsteps = len(rs["0"]["launches"]) // 2
        for t in list(range(0, nsteps, 5)) + ([nsteps - 1] if (nsteps - 1) % 5 else []):
            f1 = " / ".join(fmt(rs[m]["launches"][2 * t]["wall"]) for m in MODES)
            f2 = " / ".join(fmt(rs[m]["launches"][2 * t + 1]["wall"]) for m in MODES)
            ip = []
            for m in ("0", "2"):
                L = rs[m]["launches"][2 * t + 1]
                ip.append(f"{100.0 * L['idle'] / (L['cores'] * L['wall']):.1f}%")
            print(f"| {t} | {f1} | {f2} | {' / '.join(ip)} |")
        s1 = " / ".join(fmt(sum(L["wall"] for L in rs[m]["launches"][0::2])) for m in MODES)
        s2 = " / ".join(fmt(sum(L["wall"] for L in rs[m]["launches"][1::2])) for m in MODES)
        print(f"| sum | {s1} | {s2} | |")


def t_small():
    print("\n### Small launches (4x4, L1): per-launch cycles by mode\n")
    print("| Workload | Launch | CTAs | Central | Contiguous | Interleaved | Mode 3 |")
    print("|---|---|---|---|---|---|---|")
    for w in ["nw", "lud", "pathfinder"]:
        rs = {m: char(f"c_4x4_{w}_d{m}_L1") for m in MODES}
        if not all(rs.values()):
            continue
        g = [sum(int(x) for x in L["dispatch"]["ctas_per_chiplet"].split(",")) for L in rs["3"]["launches"]]
        idx = [i for i, x in enumerate(g) if x <= 4]
        if w == "pathfinder":
            idx = idx[:3]
        if w == "lud":
            idx = idx[:6] + idx[-6:]
        for i in idx:
            print(f"| {w} | {i + 1} | {g[i]} | " + " | ".join(fmt(rs[m]["launches"][i]["wall"]) for m in MODES) + " |")
        for lo, hi, name in [(1, 4, "all launches of 1-4 CTAs"), (5, 10 ** 9, "all launches of 5+ CTAs")]:
            sel = [i for i, x in enumerate(g) if lo <= x <= hi]
            if sel:
                print(f"| {w} | {name} ({len(sel)}) | | " +
                      " | ".join(fmt(sum(rs[m]["launches"][i]["wall"] for i in sel)) for m in MODES) + " |")


def chiplet_of(core, cores_per_chiplet=4):
    return core // cores_per_chiplet


def granges(d):
    """{G: set of values} -> 'G=1-4: 1; 5-8: 2' (runs of grid sizes with the same values)."""
    items = [(G, "/".join(map(str, sorted(v)))) for G, v in sorted(d.items())]
    out, i = [], 0
    while i < len(items):
        j = i
        while j + 1 < len(items) and items[j + 1][1] == items[i][1] and items[j + 1][0] == items[j][0] + 1:
            j += 1
        g = f"{items[i][0]}" if i == j else f"{items[i][0]}-{items[j][0]}"
        out.append(f"{g}: {items[i][1]}")
        i = j + 1
    return "G=" + "; ".join(out)


def t_trace():
    print("\n### Placement from VORTEX_CTA_TRACE (4x4, L1; 4 cores per chiplet)\n")
    print("| Workload | Mode | Launches | Launches of ≤4 CTAs: all on chiplet 0 / one per chiplet / other | "
          "Max CTAs on one chiplet, by grid size | Chiplets used, by grid size | Cycles |")
    print("|---|---|---|---|---|---|---|")
    for w in ["pathfinder", "nw"]:
        for m in ["0", "1", "2"]:
            r = load("workloads_trace", f"t_4x4_{w}_d{m}_L1")
            if not r:
                continue
            by = defaultdict(list)
            for core, ctx, blk in r["trace"]:
                by[ctx].append(chiplet_of(core))
            ctxs = sorted(by)
            a0 = one = other = 0
            maxc, used = defaultdict(set), defaultdict(set)
            for c in ctxs:
                ch = by[c]
                G = len(ch)
                cnt = Counter(ch)
                maxc[G].add(max(cnt.values()))
                used[G].add(len(cnt))
                if G <= 4:
                    if set(ch) == {0}:
                        a0 += 1
                    elif max(cnt.values()) == 1:
                        one += 1
                    else:
                        other += 1
            mc, us = granges(maxc), granges(used)
            ref = char(f"c_4x4_{w}_d{m}_L1")
            same = "" if not ref else (" (= char)" if ref["total"] == r["total"] else f" (char {fmt(ref['total'])})")
            print(f"| {w} | {MODE_NAME[m]} | {len(ctxs)} | {a0} / {one} / {other} | {mc} | {us} | {fmt(r['total'])}{same} |")


def mem_summary(r):
    last = r["launches"][-1]["mem"]
    pages = "/".join(str(last[c]["pages"]) for c in sorted(last))
    lrd = sum(L["mem"][c]["local_rd"] for L in r["launches"] for c in L["mem"])
    rrd = sum(L["mem"][c]["remote_rd"] for L in r["launches"] for c in L["mem"])
    lwr = sum(L["mem"][c]["local_wr"] for L in r["launches"] for c in L["mem"])
    rwr = sum(L["mem"][c]["remote_wr"] for L in r["launches"] for c in L["mem"])
    return pages, lrd, rrd, lwr, rwr


def t_pcft():
    print("\n### Per-chiplet memory, first touch (4x4, L1) against hub memory\n")
    print("| Workload | Mode | Hub cycles | First-touch cycles | Change | Pages per chiplet after the last launch | "
          "Reads local / remote | Writes local / remote | Link MB hub / first touch |")
    print("|---|---|---|---|---|---|---|---|---|")
    for w in ["nw", "lud", "sgemm2"]:
        for m in MODES:
            r = load("workloads_pcft", f"f_pcft_{w}_d{m}")
            h = char(f"c_4x4_{w}_d{m}_L1")
            if not r:
                continue
            pages, lrd, rrd, lwr, rwr = mem_summary(r)
            ch = f"{100.0 * (r['total'] - h['total']) / h['total']:+.1f}%" if h else "-"
            print(f"| {w} | {MODE_NAME[m]} | {fmt(h['total']) if h else '-'} | {fmt(r['total'])} | {ch} | {pages} | "
                  f"{fmt(lrd)} / {fmt(rrd)} | {fmt(lwr)} / {fmt(rwr)} | "
                  f"{run_link_bytes(h) / 1e6 if h else 0:.2f} / {run_link_bytes(r) / 1e6:.2f} |")
    for w in ["nw", "lud"]:
        rs = {m: load("workloads_pcft", f"f_pcft_{w}_d{m}") for m in MODES}
        if all(rs.values()):
            print(f"\n{w} first touch: {gap_text({m: r['total'] for m, r in rs.items()})}")


def t_sgemm2():
    print("\n### sgemm2 against sgemm_chain -n64 (4x4, first launch)\n")
    print("sgemm_chain's first launch is the same 64x64 GEMM (A x B -> C, 256 CTAs of 4x4).\n")
    print("| Run | Cycles (launch 1) | Pages per chiplet after launch 1 | Remote reads per chiplet | Local reads per chiplet | Link bytes launch 1 | Link bytes per cluster |")
    print("|---|---|---|---|---|---|---|")
    rows = [("sgemm2 first touch, contiguous", "workloads_pcft", "f_pcft_sgemm2_d1"),
            ("sgemm2 first touch, interleaved", "workloads_pcft", "f_pcft_sgemm2_d2"),
            ("sgemm_chain first touch, contiguous", "chiplet_memory", "c4x4_n64_pc_ft_d1"),
            ("sgemm_chain first touch, interleaved", "chiplet_memory", "c4x4_n64_pc_ft_d2"),
            ("sgemm2 hub, central", "workloads_char", "c_4x4_sgemm2_d0_L1"),
            ("sgemm2 hub, contiguous", "workloads_char", "c_4x4_sgemm2_d1_L1"),
            ("sgemm2 hub, interleaved", "workloads_char", "c_4x4_sgemm2_d2_L1"),
            ("sgemm_chain hub, central", "chiplet_memory", "c4x4_n64_hub_d0"),
            ("sgemm_chain hub, contiguous", "chiplet_memory", "c4x4_n64_hub_d1"),
            ("sgemm_chain hub, interleaved", "chiplet_memory", "c4x4_n64_hub_d2")]
    for name, s, lab in rows:
        r = load(s, lab)
        if not r:
            print(f"| {name} | (missing) | | | | | |")
            continue
        L = r["launches"][0]
        mem = L["mem"]
        pages = "/".join(str(mem[c]["pages"]) for c in sorted(mem)) if mem else "-"
        rr = "/".join(str(mem[c]["remote_rd"]) for c in sorted(mem)) if mem else "-"
        lr = "/".join(str(mem[c]["local_rd"]) for c in sorted(mem)) if mem else "-"
        pc = "/".join(fmt(L["link"].get(f"c{c}_bytes", 0)) for c in range(4))
        print(f"| {name} | {fmt(L['wall'])} | {pages} | {rr} | {lr} | {fmt(link_bytes(L))} | {pc} |")


def t_noise():
    print("\n### Timing noise (4x4): data-link latency 20 / 21 / 22\n")
    print("| Workload | Central | Contiguous | Interleaved | Mode 3 | Fastest at 20 / 21 / 22 |")
    print("|---|---|---|---|---|---|")
    for w in ["pathfinder", "nw", "lud", "gauss", "tcu"]:
        cells, fastest = [], []
        tot = {}
        for m in MODES:
            if w == "tcu" and m == "3":
                tot.update({("3", lat): None for lat in ("20", "21", "22")})
                cells.append("-")
                continue
            xs = []
            for lat in ("20", "21", "22"):
                r = char(f"c_4x4_{w}_d{m}_L1") if lat == "21" else load("workloads_noise", f"n_4x4_{w}_d{m}_lat{lat}")
                xs.append(r["total"] if r else None)
                tot[(m, lat)] = r["total"] if r else None
            cells.append(" / ".join(fmt(x) if x else "-" for x in xs))
        for lat in ("20", "21", "22"):
            v = {m: tot[(m, lat)] for m in MODES if tot[(m, lat)]}
            if v:
                b = min(v.values())
                fastest.append("/".join(MODE_NAME[m] for m in v if v[m] == b))
        print(f"| {WL_NAME[w]} | " + " | ".join(cells) + f" | {' ; '.join(fastest)} |")
    # gaps against the fastest at each latency
    print("\n| Workload | Mode | Behind the fastest at 20 / 21 / 22 |")
    print("|---|---|---|")
    for w in ["pathfinder", "nw", "lud", "gauss", "tcu"]:
        tot = {}
        for m in MODES:
            for lat in ("20", "21", "22"):
                if w == "tcu" and m == "3":
                    tot[(m, lat)] = None
                    continue
                r = char(f"c_4x4_{w}_d{m}_L1") if lat == "21" else load("workloads_noise", f"n_4x4_{w}_d{m}_lat{lat}")
                tot[(m, lat)] = r["total"] if r else None
        for m in MODES:
            if w == "tcu" and m == "3":
                continue
            parts = []
            for lat in ("20", "21", "22"):
                v = [tot[(x, lat)] for x in MODES if tot[(x, lat)]]
                if tot[(m, lat)] and v:
                    parts.append(f"{100.0 * (tot[(m, lat)] - min(v)) / min(v):.1f}%")
                else:
                    parts.append("-")
            print(f"| {WL_NAME[w]} | {MODE_NAME[m]} | {' / '.join(parts)} |")


def t_claim2():
    print("\n### Claim 2: control share of link bytes (L16hub runs, scripts/claim2_control_share.py --runs-only)\n")
    files = []
    for topo in TOPOS:
        for w in ["pathfinder", "nw", "lud", "gauss"]:
            for m in MODES:
                p = os.path.join(ROOT, "workloads_char", f"c_{topo}_{w}_d{m}_L16hub.txt")
                if os.path.exists(p):
                    files.append(p)
    if not files:
        return
    out = subprocess.run([sys.executable, CLAIM2, "--runs-only"] + files, capture_output=True, text=True)
    import csv
    import io
    rows = list(csv.DictReader(io.StringIO(out.stdout)))
    print("| Run | Control B (a) / (b) / (c) | Data B, full | Share full (a) / (b) / (c) | Share real (a) / (b) / (c) |")
    print("|---|---|---|---|---|")
    for r in rows:
        name = os.path.basename(r["run"]).replace(".txt", "")
        cb = " / ".join(fmt(int(float(r[f"ctrl_bytes_{f}"]))) for f in "abc")
        # the script prints shares in percent
        sf = " / ".join(f"{float(r[f'share_{f}_full']):.2f}%" for f in "abc")
        sr = " / ".join(f"{float(r[f'share_{f}_real']):.2f}%" if r[f"share_{f}_real"] else "-" for f in "abc")
        print(f"| {name} | {cb} | {fmt(int(float(r['data_full_bytes'])))} | {sf} | {sr} |")
    if out.stderr.strip():
        print("\n" + out.stderr.strip())


def t_status():
    print("\n### Runs\n")
    for s in ["workloads_char", "workloads_trace", "workloads_pcft", "workloads_noise"]:
        d = os.path.join(ROOT, s)
        if not os.path.isdir(d):
            continue
        labs = sorted(f[:-4] for f in os.listdir(d) if f.endswith(".txt"))
        bad = [l for l in labs if not load(s, l)["passed"]]
        print(f"- {s}: {len(labs)} runs, {len(labs) - len(bad)} PASSED" + (f"; not passed: {' '.join(bad)}" if bad else ""))


if __name__ == "__main__":
    ALL = (t_status, t_cycles, t_idle_link, t_boundary, t_ctas, t_gauss, t_small, t_trace,
           t_pcft, t_sgemm2, t_noise, t_claim2)
    pick = sys.argv[2:]
    if pick:   # e.g. 'trace pcft': only those tables
        for f in ALL:
            if f.__name__[2:] in pick:
                f()
    else:
        print("# workloads_char tables\n")
        print(f"Generated by results/runs/workloads_char/tools/analyze.py from {ROOT}.")
        for f in ALL:
            f()
