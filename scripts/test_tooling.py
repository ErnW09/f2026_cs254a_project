#!/usr/bin/env python3
"""Synthetic tests for the updated tooling, until real runs of the new
features exist.

Usage: scripts/test_tooling.py [--runs RESULTS_RUNS] [--keep DIR]
  --runs  the project's results/runs, read only (default: results/runs next
          to this scripts dir, or $CS254A_PROJECT/results/runs if that is
          missing)
  --keep  write the fixtures and outputs here instead of a temp dir

Builds fixtures from two preserved runs by inserting the new output lines
(the formats given by the D1, D2 and link-fix agents, which may still move),
then checks:
  1. claim2_control_share.py reproduces c2_mode2_link_discussion.md §5 item 3
     (16x16, 2 chiplets, 16 CTAs per launch, credits ignored): format (a)
     1,568 B, 9.1% / 15.7%; format (b) 418 B, 2.6% / 4.7%.
  2. claim2 charges credits/completions/barriers and the (c) format, and
     falls back to one descriptor per chiplet when CTRLLINK reports none.
  3. tabulate_runs.py reads the new settings, BOUNDARY/CTRLLINK lines, the
     rebalance LAUNCH line and DATALINK lines with appended fields, and
     detects/overrides the link meaning.
  4. strip_log.py loss-checks the new BOUNDARY/CTRLLINK lines.
Exit 1 on any failure.
"""
import argparse
import csv
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = HERE
FAILS = []


def check(cond, what):
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        FAILS.append(what)


def run(*args):
    r = subprocess.run([sys.executable, *args], capture_output=True, text=True)
    if r.returncode:
        print(r.stdout, r.stderr)
    return r


def read_rows(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def fixture_claim2(src, dst, ctrl):
    """c2_mode2_link with a CTRLLINK line per launch and wr_real_bytes =
    8 B header + 8 B data per write (the docs' estimate, printed as SimX
    does: header included) and amo_real_bytes=0 on every DATALINK lane."""
    out = []
    for l in open(src):
        l = l.rstrip("\n")
        m = re.match(r"^DATALINK: link=.* req_wr=(\d+)/", l)
        if m:
            l += f" wr_real_bytes={int(m.group(1)) * 16} amo_real_bytes=0"
        out.append(l)
        if l.startswith("LAUNCH: wall_cycles="):
            out.append("CTRLLINK: " + ", ".join(f"{k}={v}" for k, v in ctrl.items()))
    open(dst, "w").write("\n".join(out) + "\n")


def fixture_new(src, dst):
    """c4x4_n64_hub_d1 turned into a run with every new feature on."""
    out, k = [], 0
    for l in open(src):
        l = l.rstrip("\n")
        if l.startswith("CONFIGS=") or l.startswith("Running: "):
            l = (l.replace("-DVX_CFG_CHIPLET_DISPATCH=1", "-DVX_CFG_CHIPLET_DISPATCH=3 "
                           "-DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=30 "
                           "-DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_LOCAL_BARRIER=1 "
                           "-DVX_CFG_SLOW_CHIPLET=2 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY=40")
                 .replace("-DVX_CFG_DATA_LINK_LATENCY=20", "-DVX_CFG_DATA_LINK_LATENCY=21")
                 .replace("-DVX_CFG_DATA_LINK_BW=32", "-DVX_CFG_DATA_LINK_BW=64"))
        if l.startswith("LAUNCH: dispatch=contiguous"):
            k += 1
            l = ("LAUNCH: dispatch=rebalance, base=interleaved, pool_pct=30, "
                 "ctas_per_chiplet=60,66,64,66, stolen_per_chiplet=0,2,1,3")
            out.append(l)
            out.append(f"BOUNDARY: mode=coordinator, last_retire={1000 * k}, kernel_end="
                       f"{1000 * k + 40}, drain_end={1000 * k + 90}, boundary_cycles={90 + k}")
            out.append(f"CTRLLINK: cta=0, credit=0, completion=12, barrier=6, descriptor=3, "
                       f"newkey={k}")
            continue
        m = re.match(r"^DATALINK: link=.* req_wr=(\d+)/", l)
        if m:
            l += f" wr_real_bytes={int(m.group(1)) * 12} amo_real_bytes=0 wr_real_msgs={m.group(1)}"
        out.append(l)
    open(dst, "w").write("\n".join(out) + "\n")


def main():
    ap = argparse.ArgumentParser()
    proj = os.path.dirname(SCRIPTS)
    if not os.path.isdir(os.path.join(proj, "results", "runs")):
        proj = os.environ.get("CS254A_PROJECT", proj)
    ap.add_argument("--runs", default=os.path.join(proj, "results", "runs"))
    ap.add_argument("--keep")
    a = ap.parse_args()
    tmp = a.keep or tempfile.mkdtemp(prefix="tooling_test_")
    os.makedirs(tmp, exist_ok=True)

    # ---- 1. claim 2 against the docs' §5 estimate -------------------------
    c2 = os.path.join(tmp, "c2_s5.txt")
    fixture_claim2(os.path.join(a.runs, "sgemm_chain", "c2_mode2_link.txt"), c2,
                   dict(cta=16, credit=0, completion=0, barrier=0, descriptor=2))
    out = os.path.join(tmp, "c2_s5.csv")
    check(run(os.path.join(SCRIPTS, "claim2_control_share.py"), c2, "--out", out).returncode == 0,
          "claim2 runs on the §5 fixture")
    rows = read_rows(out)
    L1 = rows[0]
    check(L1["data_full_bytes"] == "15616", f"§4.2 link bytes per launch 15616 ({L1['data_full_bytes']})")
    check(L1["data_real_bytes"] == str(640 + 128 * 16 + 5760),
          f"real-bytes data per launch 8448 ({L1['data_real_bytes']})")
    check(L1["ctrl_bytes_a"] == "1568" and L1["ctrl_bytes_b"] == "418",
          f"§5 control bytes (a) 1568, (b) 418 ({L1['ctrl_bytes_a']}, {L1['ctrl_bytes_b']})")
    got = [round(float(L1[f"share_{f}_{r}"]), 1) for f in "ab" for r in ("full", "real")]
    check(got == [9.1, 15.7, 2.6, 4.7], f"§5 shares 9.1/15.7/2.6/4.7 ({got})")
    check(L1["ctrl_bytes_c"] == str(162 + 16 * 4), f"(c) = 2x81 + 16x4 = 226 ({L1['ctrl_bytes_c']})")
    tot = rows[-1]
    check(tot["launch"] == "all" and tot["ctrl_bytes_a"] == str(3 * 1568)
          and tot["data_full_bytes"] == str(3 * 15616), "per-run row sums the 3 launches")

    # ---- 2. credits, fallback descriptor, estimate for old runs -----------
    c2b = os.path.join(tmp, "c2_credits.txt")
    fixture_claim2(os.path.join(a.runs, "sgemm_chain", "c2_mode2_link.txt"), c2b,
                   dict(cta=16, credit=16, completion=16, barrier=2, descriptor=0))
    r = run(os.path.join(SCRIPTS, "claim2_control_share.py"), c2b, "--credit-bytes=4",
            "--completion-bytes=4", "--barrier-bytes=8", "--runs-only")
    rows = list(csv.DictReader(r.stdout.splitlines()))
    t = rows[0]
    per = 16 * 4 + 16 * 4 + 2 * 8
    check(t["desc_src"] == "chiplets" and t["desc_charged"] == "6",
          f"no descriptor count: one per chiplet per launch charged (6 over 3 launches; {t['desc_charged']})")
    check(t["ctrl_bytes_b"] == str(3 * (162 + 256 + per)),
          f"(b) with credits/completions/barriers = {3 * (162 + 256 + per)} ({t['ctrl_bytes_b']})")
    old = os.path.join(a.runs, "sgemm_chain", "c2_mode2_link.txt")
    r = run(os.path.join(SCRIPTS, "claim2_control_share.py"), old)
    check(r.stdout.count("\n") == 1 and "skipped" in r.stderr,
          "a run with no CTRLLINK lines is skipped and named")
    # an old run (no wr_real_bytes): --est-wr-real 8 gives the same real bytes
    c2c = os.path.join(tmp, "c2_old_ctrl.txt")
    txt = re.sub(r" wr_real_bytes=\d+ amo_real_bytes=\d+", "", open(c2).read())
    open(c2c, "w").write(txt)
    r = run(os.path.join(SCRIPTS, "claim2_control_share.py"), c2c, "--est-wr-real", "8")
    rows = list(csv.DictReader(r.stdout.splitlines()))
    check(rows[0]["data_real_bytes"] == "8448" and rows[0]["wr_real_src"].startswith("est"),
          f"--est-wr-real 8 on an old run: 8448 real bytes per launch ({rows[0]['data_real_bytes']})")
    r = run(os.path.join(SCRIPTS, "claim2_control_share.py"), c2c)
    rows = list(csv.DictReader(r.stdout.splitlines()))
    check(rows[0]["data_real_bytes"] == "" and rows[0]["share_a_full"] != "",
          "an old run without the estimate: real-rule columns empty, full rule filled")

    # ---- 3. tabulate_runs.py on the new formats ----------------------------
    runs = os.path.join(tmp, "runs")
    for s in ("synth_auto", "synth_forced_old"):
        os.makedirs(os.path.join(runs, s), exist_ok=True)
    fixture_new(os.path.join(a.runs, "chiplet_memory", "c4x4_n64_hub_d1.txt"),
                os.path.join(runs, "synth_auto", "allnew.txt"))
    shutil.copy(c2, os.path.join(runs, "synth_auto", "c2_s5.txt"))
    shutil.copy(os.path.join(a.runs, "chiplet_memory", "c4x4_n64_hub_d1.txt"),
                os.path.join(runs, "synth_forced_old", "c4x4_n64_hub_d1.txt"))
    open(os.path.join(runs, "synth_forced_old", "LINK_MEANING"), "w").write("new\n")
    tout = os.path.join(tmp, "tables")
    os.makedirs(tout, exist_ok=True)
    check(run(os.path.join(SCRIPTS, "tabulate_runs.py"), "--runs", runs, "--out", tout)
          .returncode == 0, "tabulate_runs runs on the fixtures")
    ar = {r["label"]: r for r in read_rows(os.path.join(tout, "all_runs.csv"))}
    n = ar["allnew"]
    want = dict(dispatch="3", kernel_boundary="1", local_barrier="", host_rtt="",
                rebalance_base="interleaved", rebalance_pool="30", slow_chiplet="2",
                slow_chiplet_link_latency="40", slow_chiplet_link_bw="0",
                link_latency="21", link_bw="64", link_meaning="new", link_added_cycles="21",
                link_chiplet_bw="64", boundary_cycles=str(91 + 92 + 93), ctrl_cta="0",
                ctrl_completion="36", ctrl_barrier="18", ctrl_descriptor="9", ctas_stolen="18",
                status="PASSED", wall_cycles="170318")
    for k, v in want.items():
        check(n[k] == v, f"all_runs allnew {k} = {v} ({n[k]})")
    check(n["link_wr_real_bytes"] == str(12 * int(n["link_wr"])),
          f"all_runs link_wr_real_bytes = 12 B x writes ({n['link_wr_real_bytes']})")
    check("BOUNDARY" not in n["notes"], f"no mode mismatch noted ({n['notes']})")
    c2r = ar["c2_s5"]
    # (the source runs may be in either meaning; in the new one the latency
    # setting is the cycles added and the bandwidth is per chiplet)
    check(c2r["link_meaning"] == "new" and c2r["link_added_cycles"] == c2r["link_latency"]
          and c2r["ctrl_cta"] == "48",
          f"c2_s5: wr_real_bytes present -> meaning new (setting {c2r['link_latency']} "
          f"read as {c2r['link_added_cycles']} cycles)")
    f = ar["c4x4_n64_hub_d1"]
    check(f["slow_chiplet"] == "-1" and f["slow_chiplet_link_bw"] == "",
          "no slow chiplet: slow_chiplet -1, its link columns empty")
    check(n["link_amo_real_bytes"] == "0", f"all_runs link_amo_real_bytes 0 ({n['link_amo_real_bytes']})")
    check(f["link_meaning"] == "new" and f["link_chiplet_bw"] == f["link_bw"],
          f"LINK_MEANING file overrides detection ({f['link_bw']} read as per-chiplet bw)")
    lr = [r for r in read_rows(os.path.join(tout, "launches.csv")) if r["label"] == "allnew"]
    check(len(lr) == 3, f"launches.csv: 3 rows for allnew ({len(lr)})")
    r2 = lr[1]
    want = dict(wall_cycles="56526", dispatch="rebalance", base="interleaved", pool_pct="30",
                ctas_per_chiplet="60,66,64,66", stolen_per_chiplet="0,2,1,3",
                boundary_mode="coordinator", boundary_last_retire="2000", boundary_kernel_end="2040",
                boundary_drain_end="2090", boundary_cycles="92", ctrl_completion="12",
                ctrl_descriptor="3", extra="ctrl.newkey=2")
    for k, v in want.items():
        check(r2[k] == v, f"launches.csv launch 2 {k} = {v} ({r2[k]})")
    dl = [r for r in read_rows(os.path.join(tout, "datalink.csv")) if r["label"] == "allnew"]
    check(len(dl) == 24 and all(r["wr_real_bytes"] != "" for r in dl)
          and all(r["extra"].startswith("wr_real_msgs=") for r in dl),
          "datalink.csv: wr_real_bytes and the unknown appended field in 'extra'")
    check(all(r["req_wr_msgs"] == r["extra"].split("=")[1] for r in dl),
          "datalink.csv: pre-existing fields still parsed with fields appended")
    # a mismatch is noted
    bad = os.path.join(runs, "synth_auto", "allnew.txt")
    txt = open(bad).read().replace("BOUNDARY: mode=coordinator", "BOUNDARY: mode=host", 1)
    os.makedirs(os.path.join(runs, "synth_bad"), exist_ok=True)
    open(os.path.join(runs, "synth_bad", "mismatch.txt"), "w").write(txt)
    run(os.path.join(SCRIPTS, "tabulate_runs.py"), "--runs", runs, "--out", tout)
    ar = {r["label"]: r for r in read_rows(os.path.join(tout, "all_runs.csv"))}
    check("BOUNDARY mode=host, configs give coordinator" in ar["mismatch"]["notes"],
          "a BOUNDARY mode that contradicts the configs is noted")

    # monolithic (one cluster) and an incomplete boundary
    mono = open(os.path.join(runs, "synth_auto", "allnew.txt")).read()
    mono = mono.replace("-DVX_CFG_NUM_CLUSTERS=4", "-DVX_CFG_NUM_CLUSTERS=1")
    mono = mono.replace("BOUNDARY: mode=coordinator", "BOUNDARY: mode=monolithic")
    mono = re.sub(r"(BOUNDARY: .*boundary_cycles=)\d+", r"\g<1>0, incomplete=1", mono, count=1)
    os.makedirs(os.path.join(runs, "synth_mono"), exist_ok=True)
    open(os.path.join(runs, "synth_mono", "mono.txt"), "w").write(mono)
    run(os.path.join(SCRIPTS, "tabulate_runs.py"), "--runs", runs, "--out", tout)
    ar = {r["label"]: r for r in read_rows(os.path.join(tout, "all_runs.csv"))}
    m = ar["mono"]
    check("BOUNDARY mode" not in m["notes"] and "launch 1: boundary incomplete" in m["notes"],
          f"mode=monolithic accepted for one cluster; incomplete noted ({m['notes'][:90]})")
    lm = [r for r in read_rows(os.path.join(tout, "launches.csv")) if r["label"] == "mono"]
    check(lm[0]["boundary_mode"] == "monolithic" and lm[0]["boundary_incomplete"] == "1"
          and lm[1]["boundary_incomplete"] == "" and lm[0]["extra"] == "ctrl.newkey=1",
          "launches.csv: boundary_mode monolithic, boundary_incomplete 1 on launch 1 only")

    # ---- 4. strip_log.py counts the new lines -----------------------------
    raw = os.path.join(tmp, "raw.log")
    lines = open(os.path.join(runs, "synth_auto", "allnew.txt")).read().splitlines()
    lines.insert(3, "clang++ -O2 -c foo.cpp -o foo.o")
    open(raw, "w").write("\n".join(lines) + "\n")
    r = run(os.path.join(SCRIPTS, "strip_log.py"), raw, os.path.join(tmp, "stripped.txt"))
    st = open(os.path.join(tmp, "stripped.txt")).read() if r.returncode == 0 else ""
    check(r.returncode == 0 and st.count("BOUNDARY:") == 3 and st.count("CTRLLINK:") == 3
          and "clang++" not in st, "strip_log keeps BOUNDARY/CTRLLINK lines and drops build noise")
    import importlib.util
    sys.dont_write_bytecode = True   # leave no __pycache__ next to the scripts
    spec =importlib.util.spec_from_file_location("strip_log", os.path.join(SCRIPTS, "strip_log.py"))
    sl = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sl)
    check("BOUNDARY:" in sl.TOKENS and "CTRLLINK:" in sl.TOKENS,
          "strip_log loss check counts BOUNDARY: and CTRLLINK:")

    # ---- 4b. round 2: table dispatch, CTATRACE, the new apps ---------------
    src = open(os.path.join(a.runs, "chiplet_memory", "c4x4_n64_hub_d1.txt")).read()
    os.makedirs(os.path.join(runs, "synth_r2"), exist_ok=True)
    tbl = "/work/somewhere/map/tables/study/t1.txt"
    m4 = (src.replace("-DVX_CFG_CHIPLET_DISPATCH=1", "-DVX_CFG_CHIPLET_DISPATCH=4 -DVX_CFG_KERNEL_BOUNDARY=1")
          .replace("-DVX_CFG_DATA_LINK_LATENCY=20", "-DVX_CFG_DATA_LINK_LATENCY=21")
          .replace("-DVX_CFG_DATA_LINK_BW=32", "-DVX_CFG_DATA_LINK_BW=64"))
    m4 = f"### run_cases t: cd build && VORTEX_DISPATCH_TABLE={tbl} CONFIGS='x' ./ci/blackbox.sh\n" + m4
    m4 = m4.replace("LAUNCH: dispatch=contiguous, ctas_per_chiplet=64,64,64,64",
                    "LAUNCH: dispatch=table, entries=256, pinned=16, ctas_per_chiplet=64,64,64,64\n"
                    "BOUNDARY: mode=hub, last_retire=10, kernel_end=43, drain_end=40, boundary_cycles=33\n"
                    "CTRLLINK: cta=0, credit=0, completion=0, barrier=8, descriptor=4")
    k = m4.index("LAUNCH: wall_cycles=")
    m4 = m4[:k] + "CTATRACE: core=0 ctx=1 block=0,0,0\nCTATRACE: core=5 ctx=1 block=1,0,0\n" + m4[k:]
    m4 = re.sub(r"(DATALINK: link=.* req_wr=(\d+)/\d+.*)", lambda mm: mm.group(1)
                + f" wr_real_bytes={int(mm.group(2)) * 16} amo_real_bytes=0", m4)
    open(os.path.join(runs, "synth_r2", "m4.txt"), "w").write(m4)
    m3 = (src.replace("-DVX_CFG_CHIPLET_DISPATCH=1", "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2")
          .replace("LAUNCH: dispatch=contiguous, ctas_per_chiplet=64,64,64,64",
                   "LAUNCH: dispatch=rebalance, base=table, pool_pct=25, ctas_per_chiplet=64,64,64,64, "
                   "stolen_per_chiplet=0,0,0,0, entries=256, pinned=0"))
    m3 = f"### run_cases t3: cd build && VORTEX_DISPATCH_TABLE=/x/g16.txt CONFIGS='x' ./ci/blackbox.sh\n" + m3
    open(os.path.join(runs, "synth_r2", "m3t.txt"), "w").write(m3)
    lay = (src.replace("tests/regression/sgemm_chain", "tests/regression/sgemm_layers")
           .replace('OPTS="-n64"', 'OPTS="-p mixed"'))
    lay = re.sub(r"^sgemm_chain vortex2: .*$", "sgemm_layers vortex2: M=32, dims 64,128,16,256,8,64, layers=5",
                 lay, flags=re.M)
    open(os.path.join(runs, "synth_r2", "lay.txt"), "w").write(lay)
    irr = (src.replace("tests/regression/sgemm_chain", "tests/regression/sgemm_irregular")
           .replace('OPTS="-n64"', 'OPTS="-n 64 -o col"'))
    irr = re.sub(r"^sgemm_chain vortex2: .*$", "sgemm_irregular vortex2: 64x64, work varies by column",
                 irr, flags=re.M)
    open(os.path.join(runs, "synth_r2", "irr.txt"), "w").write(irr)
    run(os.path.join(SCRIPTS, "tabulate_runs.py"), "--runs", runs, "--out", tout)
    ar = {r["label"]: r for r in read_rows(os.path.join(tout, "all_runs.csv"))}
    r4, r3, rl, ri = ar["m4"], ar["m3t"], ar["lay"], ar["irr"]
    check(r4["dispatch"] == "4" and r4["dispatch_table"] == "study/t1.txt"
          and r4["table_entries"] == "768" and r4["table_pinned"] == "48"
          and r4["local_barrier"] == "hub",
          f"mode 4: table file, entries/pinned summed, local view ({r4['dispatch_table']}, "
          f"{r4['table_entries']}, {r4['table_pinned']}, {r4['local_barrier']})")
    check("configs give" not in r4["notes"], f"mode 4 BOUNDARY mode hub accepted ({r4['notes'][:80]})")
    check(r3["rebalance_base"] == "table" and r3["dispatch_table"] == "g16.txt"
          and r3["table_entries"] == "768" and "configs give" not in r3["notes"],
          f"mode 3 base=table: base, table, entries ({r3['rebalance_base']}, {r3['table_entries']})")
    lr = [r for r in read_rows(os.path.join(tout, "launches.csv")) if r["label"] == "m4"]
    check(lr[0]["dispatch"] == "table" and lr[0]["entries"] == "256" and lr[0]["pinned"] == "16"
          and lr[0]["extra"] == "", "launches.csv: dispatch=table with entries and pinned")
    check(rl["workload"] == "layers:mixed:M32:64,128,16,256,8,64" and rl["preset"] == "mixed"
          and rl["m"] == "32" and rl["dims"] == "64,128,16,256,8,64",
          f"sgemm_layers workload columns ({rl['workload']})")
    check(ri["workload"] == "irregular:col:n64" and ri["order"] == "col" and ri["n"] == "64",
          f"sgemm_irregular workload columns ({ri['workload']})")
    raw = os.path.join(tmp, "m4raw.log")
    open(raw, "w").write(m4)
    r = run(os.path.join(SCRIPTS, "strip_log.py"), raw, os.path.join(tmp, "m4strip.txt"))
    check(r.returncode == 0 and open(os.path.join(tmp, "m4strip.txt")).read().count("CTATRACE:") == 2,
          "strip_log keeps CTATRACE lines (loss-checked); tabulate ignores them")
    r = run(os.path.join(SCRIPTS, "claim2_control_share.py"), "--runs-only", "--table-entry-bytes", "4",
            os.path.join(runs, "synth_r2", "m4.txt"))
    t = list(csv.DictReader(r.stdout.splitlines()))[0]
    check(t["table_entries"] == "768" and t["table_bytes"] == str(768 * 4)
          and t["ctrl_bytes_b"] == str(3 * (4 * 81 + 8 * 8) + 768 * 4),
          f"claim2 --table-entry-bytes charges the table with the descriptor ({t['ctrl_bytes_b']})")

    # ---- 5. spec conversion is the stated mapping and nothing else --------
    r = run(os.path.join(SCRIPTS, "convert_link_specs.py"), "--check")
    check(r.returncode == 0, "convert_link_specs --check: the _newlink specs are up to date")
    sdir = os.path.join(SCRIPTS, "specs")
    nconv = nlink = 0
    for fn in sorted(os.listdir(sdir)):
        if not fn.endswith("_newlink.txt"):
            continue
        nconv += 1
        new = open(os.path.join(sdir, fn)).read().splitlines()
        old = open(os.path.join(sdir, fn.replace("_newlink", ""))).read().splitlines()
        new = new[7:]   # the generated header

        def back(l):
            out_ = l
            m = re.search(r"-DVX_CFG_DATA_LINK_LATENCY=(\d+)", l)
            b = re.search(r"-DVX_CFG_DATA_LINK_BW=(\d+)", l)
            if m:
                out_ = out_.replace(m.group(0), f"-DVX_CFG_DATA_LINK_LATENCY={int(m.group(1)) - 1}")
            if b:
                out_ = out_.replace(b.group(0), f"-DVX_CFG_DATA_LINK_BW={int(b.group(1)) // 2}")
            return out_
        ok = len(new) == len(old) and all(back(a) == b for a, b in zip(new, old))
        nlink += sum(1 for a, b in zip(new, old) if a != b)
        check(ok, f"{fn}: every line is its old line with latency+1 and bw x2 inverted")
    check(nconv == 6, f"6 specs set the link and have a _newlink copy ({nconv})")

    print(f"{'PASS' if not FAILS else 'FAIL'}: {len(FAILS)} failure(s)"
          + (f"; fixtures in {tmp}" if a.keep or FAILS else ""))
    if not a.keep and not FAILS:
        shutil.rmtree(tmp)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
