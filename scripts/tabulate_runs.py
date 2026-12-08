#!/usr/bin/env python3
"""Tabulate the preserved run outputs under results/runs/ into CSVs.

Usage: scripts/tabulate_runs.py [--runs DIR] [--out DIR]
  --runs DIR  the preserved runs, one sub-directory per set holding
              <label>.txt files written by scripts/strip_log.py
              (default: results/runs)
  --out DIR   where the CSVs go (default: results)

Writes all_runs.csv (one row per run), per_core.csv, per_cluster.csv,
memhome.csv and datalink.csv. The set is the sub-directory name and the label
the file name; every other identity field comes from the run's own lines: the
'CONFIGS=' line (the -D flags), the 'Running:' lines (app, OPTS args, DEBUG),
the '### ...' wrapper line where present (ENV, --perf), and for sgemm and
sgemm_chain the program's own 'sgemm_chain vortex2: 64x64, chain=3' line.
An optional <set>/run_env.tsv ('label<TAB>env') gives the host environment
of runs whose logs do not record it.

Shared columns follow scripts/sgemm_sweep.sh:
  instrs, cycles, ipc   the first 'PERF: instrs=' line (cycles = max busy
                        cycles over cores; leaves out idle time)
  launches              number of 'LAUNCH: wall_cycles=' lines
  wall_cycles, core_idle_cycles  summed over launches; wall_per_launch joined
                        with '/'
  idle_pct              100 x core_idle_cycles / sum(cores x wall_cycles)
  link_rd, link_wr      request messages on the data links (DATALINK link=)
  link_bytes            bytes of req_rd + req_wr + req_amo + req_other + rsp_rd
  link_bw_stall         req_bw_stall + rsp_bw_stall
  mem_*                 MEMHOME chiplet= lines summed over launches;
                        mem_pages = pages per chiplet after the last launch
  A column is empty when its lines are absent.
Defaults for absent -D flags: clusters 1, cores 1, dispatch 0, hub memory,
link latency 0 and bw 0 (link off), kmu_link_latency 1, launch_credits 2,
tie_seed 0, l2_size 1048576 when the L2 is on; placement, page_size (4096)
and remote_hops (2) only for per-chiplet memory, else empty.
perf: the --perf level from the '###' line, else inferred from which PERF
classes were printed (noted). status: PASSED (a 'PASSED!' line), COMPLETED
(no 'PASSED!' marker, but the program printed its PERF summary with no make
error and no FAILED line, e.g. the amo test), FAILED, BUILD_FAILED (the
driver did not build) or NO_OUTPUT (a --debug run whose output file was not
kept). A run whose SimX lines were printed in hexadecimal (the program left
std::cout in std::hex) gets empty SimX columns, a 'hex' note, and no
memhome/datalink rows. Hex is detected by a-f digits in a value, by a
LAUNCH cores= or MEMHOME page_size= that only matches the configuration read
as hex, or by wall cycles below the PERF busy cycles that read as hex do not.
"""
import argparse
import csv
import os
import re
import sys

ENC = dict(encoding="utf-8", errors="surrogateescape")

ALL_COLS = ("set label app args clusters cores_per_cluster n chain dispatch memory placement "
            "page_size remote_hops tie_seed code_local link_latency link_bw kmu_link_latency "
            "launch_credits l2_size perf configs instrs cycles ipc launches wall_cycles "
            "wall_per_launch core_idle_cycles idle_pct link_rd link_wr link_bytes "
            "link_bw_stall mem_local_rd mem_local_wr mem_remote_rd mem_remote_wr mem_pages "
            "status sim_seconds env debug elapsed_ms notes").split()
CORE_COLS = ("set label core cluster instrs busy_cycles ipc load_lat ifetch_lat "
             "dcache_reqs dcache_miss_r dcache_miss_w").split()
CLUSTER_COLS = "set label cluster l2_reqs l2_miss_r l2_miss_w".split()
MEM_COLS = "set label launch chiplet pages local_rd local_wr remote_rd remote_wr".split()
LINK_KINDS = ["req_rd", "req_wr", "req_amo", "req_other", "rsp_rd"]
LINK_COLS = (["set", "label", "launch", "link", "cluster", "port"]
             + [f"{k}_{x}" for k in LINK_KINDS for x in ("msgs", "bytes")]
             + ["req_bw_stall", "rsp_bw_stall"])

RUN_START = re.compile(r"^(LD_LIBRARY_PATH=\S+ )?(\S+=\S* )*VORTEX_DRIVER=\S+ .*\./\S+")
HEX_DIGITS = re.compile(r"^[0-9a-f]*[a-f][0-9a-f]*$")
PERF_CLASSES = [  # (level, pattern), first match wins
    (1, re.compile(r"^PERF: core\d+: (scheduler|stalls|inst_mix|branches):")),
    (3, re.compile(r"^PERF: core\d+: icache:")),
    (4, re.compile(r"^PERF: core\d+: dcache:")),
    (5, re.compile(r"^PERF: core\d+: l2cache:")),
    (6, re.compile(r"^PERF: l3cache:")),
    (7, re.compile(r"^PERF: core\d+: (coalescer|lmem):")),
]


def kv(line):
    out = {}
    for f in re.split(r"[ ,]+", line):
        p = f.find("=")
        if p > 0:
            out[f[:p]] = f[p + 1:]
    return out


def num(v):
    return int(v) if v not in (None, "") and re.fullmatch(r"-?\d+", v) else None


def d(x):
    return "" if x is None else str(x)


def parse_identity(lines, label, env_override):
    ident, notes = {}, []
    hdr = next((l for l in lines if l.startswith("### ")
                and not l.startswith("### run output from")), "")
    cfg = next((l[len("CONFIGS="):] for l in lines
                if l.startswith("CONFIGS=") and not l.startswith('CONFIGS="')), "")
    running = [l for l in lines if l.startswith("Running: ")]
    run_line = next((l for l in running if re.search(r"\brun-\w+", l)), "")
    app = ""
    for l in [run_line] + running:
        m = re.search(r'make -C "[^"]*/tests/[^/"]+/([^"/]+)"', l)
        if m:
            app = m.group(1)
            break
    m = re.search(r'\bOPTS="([^"]*)"', run_line)
    args = m.group(1) if m else ""
    m = re.search(r"\bDEBUG=(\d+)", run_line or (running[0] if running else ""))
    debug = m.group(1) if m else ""
    m = re.search(r"ENV='([^']*)'", hdr)
    env = m.group(1) if m else ""
    if label in env_override:
        if env and env != env_override[label]:
            notes.append(f"env in log '{env}' differs from run_env.tsv")
        env = env or env_override[label]
        notes.append("env from run_env.tsv (not recorded in the log)")

    D = {}
    for tok in cfg.split():
        if tok.startswith("-D"):
            k, _, v = tok[2:].partition("=")
            D[k] = v
    g = lambda k, dflt: D.get("VX_CFG_" + k, dflt)
    clusters, cores = int(g("NUM_CLUSTERS", 1)), int(g("NUM_CORES", 1))
    pc = g("CHIPLET_MEMORY", "0") not in ("0", "")
    l2on = "VX_CFG_L2_ENABLE" in D
    ident.update(app=app, args=args, clusters=clusters, cores_per_cluster=cores,
                 dispatch=g("CHIPLET_DISPATCH", "0"),
                 memory="per-chiplet" if pc else "hub",
                 placement=({"0": "interleaved", "1": "first-touch"}.get(
                     g("MEM_PLACEMENT", "0"), g("MEM_PLACEMENT", "0")) if pc else ""),
                 page_size=g("MEM_PAGE_SIZE", "4096") if pc else "",
                 remote_hops=g("MEM_REMOTE_HOPS", "2") if pc else "",
                 tie_seed=g("MEM_TIE_SEED", "0"),
                 code_local=g("MEM_CODE_LOCAL", "") if pc else "",
                 link_latency=g("DATA_LINK_LATENCY", "0"), link_bw=g("DATA_LINK_BW", "0"),
                 kmu_link_latency=g("KMU_LINK_LATENCY", "1"),
                 launch_credits=g("KMU_LAUNCH_CREDITS", "2"),
                 l2_size=g("L2_SIZE", "1048576") if l2on else "",
                 configs=cfg.strip(), env=env, debug=debug)
    if not cfg and not running:
        notes.append("no CONFIGS or Running line")

    # perf level
    perf = ""
    m = re.search(r"--perf=(\d+)", hdr)
    if m:
        perf = m.group(1)
    elif "PERF_ENABLE" in D:
        for lvl, rx in PERF_CLASSES:
            if any(rx.match(l) for l in lines):
                perf = str(lvl)
                break
        notes.append(f"perf level inferred from PERF lines ({perf or 'none printed'})")
    ident["perf"] = perf

    # n and chain for the sgemm family: args first, the program's print second
    n = chain = ""
    if app.startswith("sgemm"):
        m = re.search(r"(?:^|\s)-n\s*(\d+)", args)
        n = m.group(1) if m else ""
        if app == "sgemm_chain":
            m = re.search(r"(?:^|\s)-c\s*(\d+)", args)
            chain = m.group(1) if m else ""
        pm = next((re.match(r"^sgemm\w* vortex\d*: (\d+)x\d+(?:, chain=(\d+))?", l)
                   for l in lines if re.match(r"^sgemm\w* vortex\d*: \d+x", l)), None)
        if pm:
            if n and n != pm.group(1):
                notes.append(f"args -n{n} but program printed {pm.group(1)}")
            if chain and pm.group(2) and chain != pm.group(2):
                notes.append(f"args -c{chain} but program printed chain={pm.group(2)}")
            n = n or pm.group(1)
            chain = chain or (pm.group(2) or "")
    ident.update(n=n, chain=chain)
    return ident, notes


def split_runs(lines):
    """Split a file holding several blackbox invocations (e.g. smoke-test)
    at each driver-build 'Running:' line and the header lines just before it."""
    starts = []
    for i, l in enumerate(lines):
        if re.match(r"^Running: .*\bruntime-\w+", l):
            j = i
            while j > 0 and (lines[j - 1].startswith("### ") and not lines[j - 1].startswith(
                    "### run output from") or re.match(r'^CONFIGS=(?!")', lines[j - 1])):
                j -= 1
            starts.append(j)
    if len(starts) <= 1:
        return [lines]
    starts[0] = 0
    return [lines[a:b] for a, b in zip(starts, starts[1:] + [len(lines)])]


def parse_run(lines, set_name, label, env_override):
    ident, notes = parse_identity(lines, label, env_override)
    clusters, cpc = ident["clusters"], ident["cores_per_cluster"]

    perf = None
    launch = 0
    walls, idle, core_wall = [], 0, 0
    launch_cores = []
    link = None
    mem = None
    pages, parts = {}, 0
    hexflag = []
    memhome, datalink = [], []
    cores = {}
    l2 = {}
    passed = failed_lines = 0
    started = any(RUN_START.match(l) for l in lines)
    sim_seconds = elapsed = ""
    mem_hdrs = []

    def chk_hex(where, vals):
        for v in vals:
            for part in str(v).split("/"):
                if HEX_DIGITS.match(part):
                    hexflag.append(where)
                    return

    for l in lines:
        if l.startswith("PERF: instrs=") and perf is None:
            K = kv(l)
            perf = (K.get("instrs", ""), K.get("cycles", ""), K.get("IPC", ""))
        elif l.startswith("LAUNCH: wall_cycles="):
            K = kv(l)
            chk_hex("LAUNCH", [K.get("wall_cycles"), K.get("core_idle_cycles"), K.get("cores")])
            launch += 1
            w, i, c = num(K.get("wall_cycles")), num(K.get("core_idle_cycles")), num(K.get("cores"))
            walls.append(K.get("wall_cycles", ""))
            idle += i or 0
            core_wall += (c or 0) * (w or 0)
            launch_cores.append(K.get("cores", ""))
        elif l.startswith("DATALINK: link="):
            K = kv(l)
            vals = [K.get(k, "0/0") for k in LINK_KINDS]
            chk_hex("DATALINK", vals + [K.get("req_bw_stall"), K.get("rsp_bw_stall")])
            if link is None:
                link = [0, 0, 0, 0]
            mb = [(v.split("/") + ["0"])[:2] for v in vals]
            msgs = [num(a) or 0 for a, _ in mb]
            byts = [num(b) or 0 for _, b in mb]
            rs, ps = num(K.get("req_bw_stall")) or 0, num(K.get("rsp_bw_stall")) or 0
            link[0] += msgs[0]
            link[1] += msgs[1]
            link[2] += sum(byts)
            link[3] += rs + ps
            row = [set_name, label, launch, K.get("link", ""), K.get("cluster", ""),
                   K.get("port", "")]
            for a, b in zip(msgs, byts):
                row += [a, b]
            datalink.append(row + [rs, ps])
        elif l.startswith("MEMHOME: chiplet="):
            K = kv(l)
            chk_hex("MEMHOME", [K.get(k) for k in
                                ("pages", "local_rd", "local_wr", "remote_rd", "remote_wr")])
            if mem is None:
                mem = [0, 0, 0, 0]
            c = num(K.get("chiplet")) or 0
            parts = max(parts, c + 1)
            pages[c] = K.get("pages", "")
            v = [num(K.get(k)) or 0 for k in ("local_rd", "local_wr", "remote_rd", "remote_wr")]
            mem = [a + b for a, b in zip(mem, v)]
            memhome.append([set_name, label, launch, c, K.get("pages", "")] + v)
        elif l.startswith("MEMHOME: "):
            K = kv(l)
            parts = max(parts, num(K.get("partitions")) or 0)
            mem_hdrs.append(K)
        elif l.startswith("PERF: core"):
            m = re.match(r"^PERF: core(\d+): (\w+): (.*)$", l)
            if m:
                c, kind, rest = int(m.group(1)), m.group(2), m.group(3)
                K = kv(rest)
                if kind == "memory":
                    cores.setdefault(c, {}).update(
                        ifetch_lat=K.get("ifetch_lat", ""), load_lat=K.get("load_lat", ""))
                elif kind == "dcache":
                    cores.setdefault(c, {}).update(
                        dcache_reqs=K.get("reqs", ""), dcache_miss_r=K.get("miss_r", ""),
                        dcache_miss_w=K.get("miss_w", ""))
                elif kind == "l2cache":
                    l2[c] = (K.get("reqs", ""), K.get("miss_r", ""), K.get("miss_w", ""))
            else:
                m = re.match(r"^PERF: core(\d+): instrs=", l)
                if m:
                    K = kv(l)
                    cores.setdefault(int(m.group(1)), {}).update(
                        instrs=K.get("instrs", ""), busy_cycles=K.get("cycles", ""),
                        ipc=K.get("IPC", ""))
        elif l.startswith("PASSED!"):
            passed += 1
        if "FAILED" in l:
            failed_lines += 1
        m = re.match(r"^real\s+(\d+)m([\d.]+)s", l)
        if m:
            sim_seconds = f"{int(m.group(1)) * 60 + float(m.group(2)):.3f}"
        m = re.match(r"^Elapsed: (\d+) ms", l)
        if m:
            elapsed = m.group(1)

    # hex: letters in a value, or values that only make sense read as hex
    exp_cores = clusters * cpc
    for c in launch_cores:
        if c and c != str(exp_cores) and re.fullmatch(r"[0-9a-f]+", c) \
                and int(c, 16) == exp_cores:
            hexflag.append("LAUNCH cores")
    exp_pg = ident["page_size"] or "4096"
    for K in mem_hdrs:
        ps = K.get("page_size", "")
        if ps and ps != exp_pg and re.fullmatch(r"[0-9a-f]+", ps) and int(ps, 16) == int(exp_pg):
            hexflag.append("MEMHOME page_size")
    # all-digit hex: the wall clock cannot be shorter than the busiest core
    pc = num(perf[1]) if perf else None
    if not hexflag and pc and walls and all(re.fullmatch(r"\d+", w) for w in walls):
        if sum(map(int, walls)) < pc <= sum(int(w, 16) for w in walls):
            hexflag.append("wall_cycles below PERF cycles")
    is_hex = bool(hexflag)
    if is_hex:
        raw = "/".join(walls)
        notes.append("hex: SimX LAUNCH/DATALINK/MEMHOME values printed in hexadecimal "
                     f"(raw wall_cycles {raw}); SimX columns left empty")
    else:
        # identity cross-checks against what SimX reports
        for c in set(launch_cores):
            if c and c != str(exp_cores):
                notes.append(f"LAUNCH cores={c}, configs give {exp_cores}")
        for K in mem_hdrs[:1]:
            want = {"mode": ident["memory"], "page_size": ident["page_size"],
                    "remote_hops": ident["remote_hops"], "placement": ident["placement"]}
            for k, v in want.items():
                if v and K.get(k) not in (None, v):
                    notes.append(f"MEMHOME {k}={K.get(k)}, configs give {v}")
            # A per-chiplet run made before VX_CFG_MEM_CODE_LOCAL existed prints no
            # code_local key: it fetched code over the link, which is the setting's 0.
            ident["code_local"] = K.get("code_local", "0")

    if passed:
        status = "PASSED"
    elif any("Error building driver" in l for l in lines):
        status = "BUILD_FAILED"
        err = next((l for l in lines if re.search(r"\berror:", l)), "")
        if err:
            notes.append("build error: " + re.sub(r"^\S*/", "", err)[:160])
    elif not started and ident["debug"]:
        status = "NO_OUTPUT"
        notes.append("--debug run: output went to a trace file that was not kept")
    elif (started and perf and not failed_lines
          and not any(re.match(r"^make(\[\d+\])?: \*\*\*", l) for l in lines)):
        status = "COMPLETED"
        k = sum(1 for l in lines if re.search(r"\bPASSED\b", l))
        notes.append(f"no PASSED! line, but the program ran to the end with no error "
                     f"and no FAILED line ({k} per-test PASSED lines)")
    else:
        status = "FAILED"
        if not started:
            notes.append("program never started")
        reason = next((l for l in reversed(lines) if re.search(
            r"FAILED|[Ee]rror|Assertion|abort|timed? ?out|Segmentation|terminate", l)), "")
        if reason:
            notes.append("last error line: " + reason[:160])
    if any(l.startswith("### run output from") for l in lines):
        notes.append("--debug run: output taken from its trace file")
    if failed_lines and status == "PASSED":
        notes.append(f"{failed_lines} line(s) containing FAILED")
    if launch == 0 and started:
        notes.append("no LAUNCH lines")

    pct = (f"{100 * idle / core_wall:.2f}" if launch and core_wall > 0 else "")
    row = dict(ident)
    row.update(set=set_name, label=label, status=status, sim_seconds=sim_seconds,
               elapsed_ms=elapsed, notes="; ".join(notes))
    if perf:
        row.update(instrs=perf[0], cycles=perf[1], ipc=perf[2])
    if not is_hex:
        row.update(launches=launch if (launch or started) else "",
                   wall_cycles=sum(num(w) or 0 for w in walls) if launch else "",
                   wall_per_launch="/".join(walls), core_idle_cycles=idle if launch else "",
                   idle_pct=pct)
        if link:
            row.update(link_rd=link[0], link_wr=link[1], link_bytes=link[2],
                       link_bw_stall=link[3])
        if mem:
            row.update(mem_local_rd=mem[0], mem_local_wr=mem[1], mem_remote_rd=mem[2],
                       mem_remote_wr=mem[3],
                       mem_pages="/".join(d(pages.get(c, "")) for c in range(parts)))
    else:
        row.update(launches=launch)
        memhome, datalink = [], []

    core_rows = []
    if ident["perf"] or cores:
        for c in sorted(cores):
            e = cores[c]
            core_rows.append([set_name, label, c, c // cpc] +
                             [e.get(k, "") for k in CORE_COLS[4:]])
    cluster_rows = [[set_name, label, c // cpc, *l2[c]] for c in sorted(l2)]
    return row, core_rows, cluster_rows, memhome, datalink


def load_env(path):
    out = {}
    if os.path.isfile(path):
        with open(path, **ENC) as f:
            for l in f:
                if l.strip() and not l.startswith("#"):
                    k, _, v = l.rstrip("\n").partition("\t")
                    out[k.strip()] = v.strip()
    return out


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--runs", default=os.path.join(root, "results", "runs"))
    ap.add_argument("--out", default=os.path.join(root, "results"))
    a = ap.parse_args()

    tables = {"all_runs": [], "per_core": [], "per_cluster": [], "memhome": [], "datalink": []}
    for set_name in sorted(os.listdir(a.runs)):
        sdir = os.path.join(a.runs, set_name)
        if not os.path.isdir(sdir):
            continue
        env = load_env(os.path.join(sdir, "run_env.tsv"))
        for fn in sorted(os.listdir(sdir)):
            if not fn.endswith(".txt"):
                continue
            with open(os.path.join(sdir, fn), **ENC) as f:
                segs = split_runs(f.read().splitlines())
            for k, seg in enumerate(segs, 1):
                label = fn[:-4] if len(segs) == 1 else f"{fn[:-4]}#{k}"
                row, cr, kr, mr, dr = parse_run(seg, set_name, label, env)
                if len(segs) > 1:
                    row["notes"] = "; ".join(filter(None, [
                        f"run {k} of {len(segs)} in {fn}", row["notes"]]))
                tables["all_runs"].append([d(row.get(c)) for c in ALL_COLS])
                tables["per_core"] += cr
                tables["per_cluster"] += kr
                tables["memhome"] += mr
                tables["datalink"] += dr
    heads = {"all_runs": ALL_COLS, "per_core": CORE_COLS, "per_cluster": CLUSTER_COLS,
             "memhome": MEM_COLS, "datalink": LINK_COLS}
    for name, rows in tables.items():
        out = os.path.join(a.out, name + ".csv")
        with open(out, "w", newline="", **ENC) as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(heads[name])
            w.writerows(rows)
        print(f"{out}: {len(rows)} rows")


if __name__ == "__main__":
    main()
