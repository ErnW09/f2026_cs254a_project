#!/usr/bin/env python3
"""Tabulate the preserved run outputs under results/runs/ into CSVs.

Usage: scripts/tabulate_runs.py [--runs DIR] [--out DIR]
  --runs DIR  the preserved runs, one sub-directory per set holding
              <label>.txt files written by scripts/strip_log.py
              (default: results/runs)
  --out DIR   where the CSVs go (default: results)

Writes all_runs.csv (one row per run), per_core.csv, per_cluster.csv,
memhome.csv, datalink.csv and launches.csv. The set is the sub-directory name and the label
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
classes were printed (noted). status: PASSED (a 'PASSED!' line, or a bare
'PASSED' line with no FAILED line, as cta_cluster prints; noted), COMPLETED
(no 'PASSED!' marker, but the program printed its PERF summary with no make
error and no FAILED line, e.g. the amo test), FAILED, BUILD_FAILED (the
driver did not build) or NO_OUTPUT (a --debug run whose output file was not
kept). A run whose SimX lines were printed in hexadecimal (the program left
std::cout in std::hex) gets empty SimX columns, a 'hex' note, and no
memhome/datalink rows. Hex is detected by a-f digits in a value, by a
LAUNCH cores= or MEMHOME page_size= that only matches the configuration read
as hex, or by wall cycles below the PERF busy cycles that read as hex do not.

Kernel boundary, rebalance dispatch, slow chiplet and the link fixes:
  kernel_boundary       VX_CFG_KERNEL_BOUNDARY (default 0). When it is on,
                        LAUNCH wall_cycles includes the boundary.
  local_barrier         VX_CFG_LOCAL_BARRIER as hub/direct/host (default
                        hub), only in local view (dispatch 1, 2 or 4) with
                        kernel_boundary on, else empty (a central KMU's
                        boundary is mode=coordinator)
  host_rtt              VX_CFG_HOST_RTT (default 2000), likewise
  rebalance_base        VX_CFG_REBALANCE_BASE as contiguous/interleaved/table
  rebalance_pool        VX_CFG_REBALANCE_POOL (default 25); both only for
                        dispatch 3 (rebalance), else empty
  slow_chiplet          VX_CFG_SLOW_CHIPLET (default -1, none);
                        slow_chiplet_link_latency and slow_chiplet_link_bw
                        the matching flags (default 0), only when a slow
                        chiplet is named, else empty
  link_meaning          which meaning the link settings had: 'old' (setting
                        + 1 cycles per crossing when a link is built, BW per
                        lane, i.e. per L2 memory port) or 'new' (setting =
                        cycles a crossing adds, BW per chiplet per direction).
                        Empty when no link is built (latency and bw 0 and
                        no slow chiplet; a slow chiplet exists only in the
                        new meaning). Taken
                        from <set>/LINK_MEANING (a file holding 'old' or
                        'new') when present, else 'new' when DATALINK lines
                        carry wr_real_bytes (printed only by the fixed link),
                        else 'old'. Every run made before the fix is 'old'.
  link_added_cycles     cycles one crossing adds, in either meaning
  link_chiplet_bw       bytes/cycle per chiplet per direction, in either
                        meaning (old: bw x ports_per_cluster from the DATALINK
                        header, 2 if absent); 0 = no bandwidth limit. Both
                        describe the global link, not a slow chiplet's
  boundary_cycles       BOUNDARY boundary_cycles summed over launches
  ctrl_cta, ctrl_credit, ctrl_completion, ctrl_barrier, ctrl_descriptor
                        CTRLLINK message counts (die crossings) summed over
                        launches
  link_wr_real_bytes, link_amo_real_bytes  DATALINK wr_real_bytes and
                        amo_real_bytes (each write or atomic charged its
                        header plus the bytes its byte mask enables) summed
                        over lanes and launches
  ctas_stolen           sum of stolen_per_chiplet over the rebalance LAUNCH
                        lines
  table_entries, table_pinned  the dispatch table's entries and pinned
                        entries, summed over launches (dispatch 4, and 3 with
                        rebalance_base table)
  dispatch_table        the table file a table-mode run read
                        (VORTEX_DISPATCH_TABLE, from the '###' or 'Running:'
                        lines), below its 'tables/' directory if any
  workload, preset, m, dims, order  sgemm_layers (-p, -m, -d; M and dims as
                        the program printed them) and sgemm_irregular (-o):
                        workload is 'layers:<preset>:M<m>:<dims>' or
                        'irregular:<row|col>:n<n>' ('custom' for no preset,
                        '<preset>+' when -m/-d override it)
  CTATRACE lines (VORTEX_CTA_TRACE) are kept in the stripped files and not
  tabulated.
  Empty when the lines are absent, as above.
launches.csv: one row per kernel launch with the LAUNCH, BOUNDARY and
CTRLLINK fields of that launch (lines printed after its 'LAUNCH:
wall_cycles=' line). Lines are read as key=value pairs by name, so new keys
do not break the parse; keys this script does not know go to the 'extra'
column as key=value;... . datalink.csv gains wr_real_bytes, amo_real_bytes
and an 'extra' column for any other key=value field appended to a DATALINK
link= line. A lane with no link (only the slow chiplet linked) prints no
line, so it has no row. BOUNDARY modes: coordinator (central KMU, 2+
clusters), hub/direct/host (local view), monolithic (one cluster: no die
crossing, all CTRLLINK counts 0). boundary_incomplete is 1 for a launch that
ended before its kernel did (boundary_cycles is then 0; noted in all_runs).
"""
import argparse
import csv
import os
import re
import sys

ENC = dict(encoding="utf-8", errors="surrogateescape")

ALL_COLS = ("set label app args clusters cores_per_cluster n chain workload preset m dims "
            "order dispatch memory placement "
            "page_size remote_hops tie_seed code_local link_latency link_bw kmu_link_latency "
            "launch_credits l2_size kernel_boundary local_barrier host_rtt rebalance_base "
            "rebalance_pool dispatch_table slow_chiplet slow_chiplet_link_latency "
            "slow_chiplet_link_bw "
            "link_meaning link_added_cycles link_chiplet_bw "
            "perf configs instrs cycles ipc launches wall_cycles "
            "wall_per_launch core_idle_cycles idle_pct link_rd link_wr link_bytes "
            "link_bw_stall mem_local_rd mem_local_wr mem_remote_rd mem_remote_wr mem_pages "
            "boundary_cycles ctrl_cta ctrl_credit ctrl_completion ctrl_barrier "
            "ctrl_descriptor link_wr_real_bytes link_amo_real_bytes ctas_stolen "
            "table_entries table_pinned "
            "status sim_seconds env debug elapsed_ms notes").split()
CTRL_KINDS = ["cta", "credit", "completion", "barrier", "descriptor"]
BOUNDARY_KEYS = ["mode", "last_retire", "kernel_end", "drain_end", "boundary_cycles",
                 "incomplete"]
DISPATCH_KEYS = ["dispatch", "base", "pool_pct", "ctas_per_chiplet", "stolen_per_chiplet",
                 "entries", "pinned"]
LAUNCH_COLS = (["set", "label", "launch", "wall_cycles", "core_idle_cycles", "cores"]
               + DISPATCH_KEYS + [f"boundary_{k}" if k != "boundary_cycles" else k
                                  for k in BOUNDARY_KEYS]
               + [f"ctrl_{k}" for k in CTRL_KINDS] + ["extra"])
CORE_COLS = ("set label core cluster instrs busy_cycles ipc load_lat ifetch_lat "
             "dcache_reqs dcache_miss_r dcache_miss_w").split()
CLUSTER_COLS = "set label cluster l2_reqs l2_miss_r l2_miss_w".split()
MEM_COLS = "set label launch chiplet pages local_rd local_wr remote_rd remote_wr".split()
LINK_KINDS = ["req_rd", "req_wr", "req_amo", "req_other", "rsp_rd"]
LINK_COLS = (["set", "label", "launch", "link", "cluster", "port"]
             + [f"{k}_{x}" for k in LINK_KINDS for x in ("msgs", "bytes")]
             + ["req_bw_stall", "rsp_bw_stall", "wr_real_bytes", "amo_real_bytes", "extra"])
LINK_KNOWN = {"link", "cluster", "port", "req_bw_stall", "rsp_bw_stall", "wr_real_bytes",
              "amo_real_bytes",
              *LINK_KINDS}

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


def kv_list(line):
    """key=value pairs of a line, in order, where a value may hold commas
    (ctas_per_chiplet=64,64,64,64). Pairs are separated by whitespace or by
    a comma that comes before the next key; the 'NAME:' prefix is skipped."""
    out = []
    for tok in line.split():
        for piece in re.split(r",(?=[A-Za-z_]\w*=)", tok.rstrip(",")):
            k, eq, v = piece.partition("=")
            if eq and re.fullmatch(r"[A-Za-z_]\w*", k):
                out.append((k, v))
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
    # Kernel boundary (D1), rebalance dispatch (D2), slow chiplet (link fixes)
    kb = g("KERNEL_BOUNDARY", "0")
    kb_on = kb not in ("0", "")
    # the barrier settings apply to local view (dispatch 1 and 2) only
    kb_local = kb_on and ident["dispatch"] in ("1", "2", "4")
    lb = g("LOCAL_BARRIER", "0")
    rb = ident["dispatch"] == "3"
    base = g("REBALANCE_BASE", "0")
    slow_c = g("SLOW_CHIPLET", "-1")
    slow = slow_c not in ("-1", "")
    ident.update(
        kernel_boundary=kb,
        local_barrier={"0": "hub", "1": "direct", "2": "host"}.get(lb, lb) if kb_local else "",
        host_rtt=g("HOST_RTT", "2000") if kb_local else "",
        rebalance_base={"0": "contiguous", "1": "interleaved", "2": "table"}.get(base, base)
                       if rb else "",
        rebalance_pool=g("REBALANCE_POOL", "25") if rb else "",
        slow_chiplet=slow_c,
        slow_chiplet_link_latency=g("SLOW_CHIPLET_LINK_LATENCY", "0") if slow else "",
        slow_chiplet_link_bw=g("SLOW_CHIPLET_LINK_BW", "0") if slow else "")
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

    # sgemm_layers (-p preset, -m M, -d dims) and sgemm_irregular (-o row|col):
    # args first, the program's own print line second
    preset = m_ = dims = order = workload = ""
    if app == "sgemm_layers":
        mm = re.search(r"(?:^|\s)-p\s*(\S+)", args)
        preset = mm.group(1) if mm else ""
        pm = next((re.match(r"^sgemm_layers vortex\d*: M=(\d+), dims (\S+), layers=(\d+)", l)
                   for l in lines if l.startswith("sgemm_layers vortex")), None)
        if pm:
            m_, dims = pm.group(1), pm.group(2)
        else:
            mm = re.search(r"(?:^|\s)-m\s*(\d+)", args)
            m_ = mm.group(1) if mm else ""
            mm = re.search(r"(?:^|\s)-d\s*(\S+)", args)
            dims = mm.group(1) if mm else ""
        explicit = re.search(r"(?:^|\s)-[md]\s", args + " ")
        name = preset if preset and not explicit else (preset + "+" if preset else "custom")
        workload = f"layers:{name}:M{m_}:{dims}" if (m_ or dims) else f"layers:{name}"
    elif app == "sgemm_irregular":
        mm = re.search(r"(?:^|\s)-o\s*(row|col)", args)
        order = mm.group(1) if mm else ""
        pm = next((re.match(r"^sgemm_irregular vortex\d*: \d+x\d+, work varies by (row|column)", l)
                   for l in lines if l.startswith("sgemm_irregular vortex")), None)
        if pm:
            order = order or {"row": "row", "column": "col"}[pm.group(1)]
        order = order or "row"   # the test's default
        workload = f"irregular:{order}:n{n}"
    ident.update(preset=preset, m=m_, dims=dims, order=order, workload=workload)

    # the dispatch table a table-mode run read (VORTEX_DISPATCH_TABLE), as the
    # path below a 'tables/' directory when there is one
    table = ""
    if ident["dispatch"] == "4" or (rb and base == "2"):
        for l in [hdr] + running:
            mm = re.search(r"VORTEX_DISPATCH_TABLE=(\S+)", l)
            if mm:
                t = mm.group(1)
                table = t.split("/tables/", 1)[1] if "/tables/" in t else os.path.basename(t)
                break
        if not table:
            notes.append("table mode, but the log does not name its dispatch table")
    ident["dispatch_table"] = table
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


def parse_run(lines, set_name, label, env_override, link_meaning_override=""):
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
    passed = failed_lines = bare_passed = 0
    started = any(RUN_START.match(l) for l in lines)
    sim_seconds = elapsed = ""
    mem_hdrs = []
    # per-launch rows for launches.csv, keyed by launch number (1-based); lines
    # printed before the first 'LAUNCH: wall_cycles=' line go to launch 1
    lrows = {}
    wr_real = amo_real = None
    ports_per_cluster = None

    def lrow(n):
        return lrows.setdefault(max(n, 1), {"extra": []})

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
            r = lrow(launch)
            for k, v in kv_list(l):
                if k in ("wall_cycles", "core_idle_cycles", "cores"):
                    r[k] = v
                else:
                    r["extra"].append(f"{k}={v}")
        elif l.startswith("LAUNCH: "):
            # per-launch dispatch line, e.g. 'LAUNCH: dispatch=contiguous,
            # ctas_per_chiplet=64,64,64,64' or the rebalance line
            r = lrow(launch)
            for k, v in kv_list(l):
                if k in DISPATCH_KEYS:
                    r[k] = v
                else:
                    r["extra"].append(f"{k}={v}")
        elif l.startswith("BOUNDARY:"):
            r = lrow(launch)
            for k, v in kv_list(l):
                if k in BOUNDARY_KEYS:
                    r[k if k == "boundary_cycles" else "boundary_" + k] = v
                else:
                    r["extra"].append(f"boundary.{k}={v}")
        elif l.startswith("CTRLLINK:"):
            r = lrow(launch)
            for k, v in kv_list(l):
                if k in CTRL_KINDS:
                    r["ctrl_" + k] = v
                else:
                    r["extra"].append(f"ctrl.{k}={v}")
        elif l.startswith("DATALINK: clusters="):
            ports_per_cluster = num(kv(l).get("ports_per_cluster"))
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
            wr = num(K.get("wr_real_bytes"))
            if wr is not None:
                wr_real = (wr_real or 0) + wr
            am = num(K.get("amo_real_bytes"))
            if am is not None:
                amo_real = (amo_real or 0) + am
            extra = ";".join(f"{k}={v}" for k, v in kv_list(l) if k not in LINK_KNOWN)
            datalink.append(row + [rs, ps, d(wr), d(am), extra])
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
        elif l.strip() == "PASSED":
            bare_passed += 1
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
        for n_, r in sorted(lrows.items()):
            if ident["rebalance_base"] and r.get("dispatch") == "rebalance":
                for k, v in (("base", ident["rebalance_base"]),
                             ("pool_pct", ident["rebalance_pool"])):
                    if r.get(k) not in (None, v):
                        notes.append(f"launch {n_}: LAUNCH {k}={r.get(k)}, configs give {v}")
            bm = r.get("boundary_mode")
            want_bm = ("monolithic" if ident["clusters"] == 1
                       else ident["local_barrier"] or "coordinator")
            if bm and ident["kernel_boundary"] != "0" and bm != want_bm:
                notes.append(f"launch {n_}: BOUNDARY mode={bm}, configs give {want_bm}")
            if bm and ident["kernel_boundary"] == "0":
                notes.append(f"launch {n_}: BOUNDARY line with kernel_boundary 0")
            if r.get("boundary_incomplete") not in (None, "", "0"):
                notes.append(f"launch {n_}: boundary incomplete (the launch ended "
                             "before the kernel did, e.g. a page fault)")

    # Link meaning and the link settings in both meanings (see the header)
    lat, bw = num(ident["link_latency"]) or 0, num(ident["link_bw"]) or 0
    meaning = ""
    if lat or bw or ident["slow_chiplet"] not in ("-1", ""):
        if link_meaning_override:
            meaning = link_meaning_override
        elif wr_real is not None:
            meaning = "new"
            notes.append("link_meaning new: DATALINK lines carry wr_real_bytes")
        elif ident["slow_chiplet"] not in ("-1", ""):
            meaning = "new"
            notes.append("link_meaning new: a slow chiplet is named")
        else:
            meaning = "old"
    ports = ports_per_cluster or 2
    ident.update(link_meaning=meaning,
                 link_added_cycles=(lat + 1 if meaning == "old" else lat) if meaning else 0,
                 link_chiplet_bw=(bw * ports if meaning == "old" else bw) if meaning else 0)

    if passed:
        status = "PASSED"
    elif bare_passed and started and not failed_lines and not any(
            re.match(r"^make(\[\d+\])?: \*\*\*", l) for l in lines):
        status = "PASSED"
        notes.append("passed: the program prints 'PASSED' without '!'")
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
    launch_rows = []
    for n_, r in sorted(lrows.items()):
        launch_rows.append([set_name, label, n_] + [r.get(c, "") for c in LAUNCH_COLS[3:-1]]
                           + [";".join(r["extra"])])

    def total(col):
        vals = [num(r.get(col)) for r in lrows.values() if r.get(col) not in (None, "")]
        return sum(v or 0 for v in vals) if vals else ""

    def stolen():
        vals = [r["stolen_per_chiplet"] for r in lrows.values() if r.get("stolen_per_chiplet")]
        return sum(num(x) or 0 for v in vals for x in v.split(",")) if vals else ""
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
        row.update(boundary_cycles=total("boundary_cycles"),
                   **{f"ctrl_{k}": total(f"ctrl_{k}") for k in CTRL_KINDS},
                   link_wr_real_bytes=d(wr_real), link_amo_real_bytes=d(amo_real),
                   ctas_stolen=stolen(), table_entries=total("entries"),
                   table_pinned=total("pinned"))
    else:
        row.update(launches=launch)
        memhome, datalink, launch_rows = [], [], []

    core_rows = []
    if ident["perf"] or cores:
        for c in sorted(cores):
            e = cores[c]
            core_rows.append([set_name, label, c, c // cpc] +
                             [e.get(k, "") for k in CORE_COLS[4:]])
    cluster_rows = [[set_name, label, c // cpc, *l2[c]] for c in sorted(l2)]
    return row, core_rows, cluster_rows, memhome, datalink, launch_rows


def load_meaning(path):
    if os.path.isfile(path):
        with open(path, **ENC) as f:
            v = f.read().strip()
        if v not in ("old", "new"):
            sys.exit(f"{path}: must hold 'old' or 'new', not {v!r}")
        return v
    return ""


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

    tables = {"all_runs": [], "per_core": [], "per_cluster": [], "memhome": [], "datalink": [],
              "launches": []}
    for set_name in sorted(os.listdir(a.runs)):
        sdir = os.path.join(a.runs, set_name)
        if not os.path.isdir(sdir):
            continue
        env = load_env(os.path.join(sdir, "run_env.tsv"))
        meaning = load_meaning(os.path.join(sdir, "LINK_MEANING"))
        for fn in sorted(os.listdir(sdir)):
            if not fn.endswith(".txt"):
                continue
            with open(os.path.join(sdir, fn), **ENC) as f:
                segs = split_runs(f.read().splitlines())
            for k, seg in enumerate(segs, 1):
                label = fn[:-4] if len(segs) == 1 else f"{fn[:-4]}#{k}"
                row, cr, kr, mr, dr, lr = parse_run(seg, set_name, label, env, meaning)
                if len(segs) > 1:
                    row["notes"] = "; ".join(filter(None, [
                        f"run {k} of {len(segs)} in {fn}", row["notes"]]))
                tables["all_runs"].append([d(row.get(c)) for c in ALL_COLS])
                tables["per_core"] += cr
                tables["per_cluster"] += kr
                tables["memhome"] += mr
                tables["datalink"] += dr
                tables["launches"] += lr
    heads = {"all_runs": ALL_COLS, "per_core": CORE_COLS, "per_cluster": CLUSTER_COLS,
             "memhome": MEM_COLS, "datalink": LINK_COLS, "launches": LAUNCH_COLS}
    for name, rows in tables.items():
        out = os.path.join(a.out, name + ".csv")
        with open(out, "w", newline="", **ENC) as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(heads[name])
            w.writerows(rows)
        print(f"{out}: {len(rows)} rows")


if __name__ == "__main__":
    main()
