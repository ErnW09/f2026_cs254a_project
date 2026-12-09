#!/usr/bin/env python3
"""Run the reconstructed runs (scripts/rerun/runlist.tsv) through
./container.sh, one at a time per build dir, several build dirs in parallel.

Usage: scripts/rerun/run.py --build-dirs B1,B2,... [--list FILE] [--logs DIR]
                            [--only REGEX] [--project-work PATH] [--dry-run]
  --build-dirs   Vortex build dirs as /work paths in the container, e.g.
                 /work/vortex/build-rerun-1,/work/vortex/build-rerun-2
  --list         the run list (default: scripts/rerun/runlist.tsv)
  --logs         where raw logs go (default: logs/rerun); one
                 <logs>/<set>/<label>.log per run, and for a --debug run its
                 program output in <label>.trace.log
  --only         run only the '<set>/<label>' that match (Python regex)
  --project-work this project as a /work path in the container (default
                 /work): dispatch tables and debug logs are passed by it
  --dry-run      print the plan, run nothing

Runs with identical CONFIGS (and --perf/--debug) form a group and stay on one
build dir, so the driver is rebuilt once per group; groups are dealt to the
build dirs largest first. A run is skipped when its log already ends with a
'### rerun exit=' line, so the runner can be stopped and restarted. Each log
starts with a '### rerun <set>/<label>: <command>' line (with ENV='...' for a
host environment the original run recorded) and ends with
'### rerun exit=<status> seconds=<s>'. One summary line per run on stdout.
"""
import argparse
import csv
import os
import re
import shlex
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(HERE))
LOCK = threading.Lock()


def load(path):
    with open(path) as f:
        lines = [l for l in f if not l.startswith("#")]
    rows = list(csv.DictReader(lines, delimiter="\t"))
    return [r for r in rows if r["status"] == "run"]


def done(log):
    if not os.path.isfile(log):
        return False
    with open(log, "rb") as f:
        f.seek(0, 2)
        f.seek(max(0, f.tell() - 400))
        return b"### rerun exit=" in f.read()


def command(r, build, work, logs_work):
    env = r["env"].split() if r["env"] else []
    if r["table"]:
        env.append(f"VORTEX_DISPATCH_TABLE={work}/{r['table']}")
    big = re.search(r"-n\s*256\b", r["args"]) is not None
    env.append(f"VORTEX_CP_POLL_TIMEOUT_S={1800 if big else 900}")
    bb = f"./ci/blackbox.sh --driver=simx --app={r['app']}"
    if r["args"]:
        bb += f" --args={shlex.quote(r['args'])}"
    if r["perf"]:
        bb += f" --perf={r['perf']}"
    if r["debug"]:
        bb += f" --debug={r['debug']} --log={logs_work}/{r['set']}/{r['label']}.trace.log"
    cmd = (f"cd {build} && {' '.join(env)} CONFIGS={shlex.quote(r['configs'])} "
           f"timeout {7200 if big else 3600} {bb}")
    return cmd


def run_one(r, build, a):
    log = os.path.join(a.logs, r["set"], r["label"] + ".log")
    if done(log):
        return "skip", 0
    os.makedirs(os.path.dirname(log), exist_ok=True)
    logs_work = a.project_work + "/" + os.path.relpath(os.path.abspath(a.logs), PROJ)
    cmd = command(r, build, a.project_work, logs_work)
    hdr_env = f" ENV='{r['env']}'" if r["env"] else ""
    t0 = time.time()
    with open(log, "w") as f:
        f.write(f"### rerun {r['set']}/{r['label']}:{hdr_env} {cmd}\n")
        f.flush()
        p = subprocess.run([os.path.join(PROJ, "container.sh"), "exec", cmd],
                           stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        dt = time.time() - t0
        f.write(f"### rerun exit={p.returncode} seconds={dt:.0f}\n")
    return p.returncode, dt


def worker(build, groups, a, stats):
    for g in groups:
        for r in g:
            st, dt = run_one(r, build, a)
            if st == "skip":
                with LOCK:
                    stats["skipped"] += 1
                continue
            log = os.path.join(a.logs, r["set"], r["label"] + ".log")
            text = open(log, errors="replace").read()
            walls = re.findall(r"^LAUNCH: wall_cycles=(\w+)", text, re.M)
            ok = "PASSED" if re.search(r"^PASSED!?$", text, re.M) else "no-PASSED"
            with LOCK:
                stats["ran"] += 1
                print(f"{time.strftime('%H:%M:%S')} {os.path.basename(build):16} exit={st:<3} {dt:5.0f}s "
                      f"{ok:9} {r['set']}/{r['label']} walls={'/'.join(walls)}", flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--build-dirs", required=True)
    ap.add_argument("--list", default=os.path.join(HERE, "runlist.tsv"))
    ap.add_argument("--logs", default=os.path.join(PROJ, "logs", "rerun"))
    ap.add_argument("--only")
    ap.add_argument("--project-work", default="/work")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    builds = a.build_dirs.split(",")
    rows = load(a.list)
    if a.only:
        rows = [r for r in rows if re.search(a.only, f"{r['set']}/{r['label']}")]
    groups = {}
    for r in rows:
        groups.setdefault((r["configs"], r["perf"], r["debug"]), []).append(r)
    # cost: a driver build per group plus its runs (large matrices weigh more)
    def cost(g):
        c = 60
        for r in g:
            m = re.search(r"-n\s*(\d+)", r["args"])
            n = int(m.group(1)) if m else 64
            c += 20 * max(1, (n / 64) ** 3)
        return c
    order = sorted(groups.values(), key=cost, reverse=True)
    plan = {b: [] for b in builds}
    load_ = {b: 0.0 for b in builds}
    for g in order:
        b = min(builds, key=lambda x: load_[x])
        plan[b].append(g)
        load_[b] += cost(g)
    print(f"{len(rows)} runs in {len(groups)} CONFIGS groups over {len(builds)} build dirs", flush=True)
    for b in builds:
        print(f"  {b}: {len(plan[b])} groups, {sum(len(g) for g in plan[b])} runs, ~{load_[b] / 60:.0f} min",
              flush=True)
    if a.dry_run:
        for b in builds:
            for g in plan[b]:
                for r in g:
                    print(b, command(r, b, a.project_work, a.project_work + "/logs/rerun"))
        return
    stats = {"ran": 0, "skipped": 0}
    t0 = time.time()
    ths = [threading.Thread(target=worker, args=(b, plan[b], a, stats)) for b in builds]
    for t in ths:
        t.start()
    for t in ths:
        t.join()
    print(f"done: {stats['ran']} ran, {stats['skipped']} skipped (already complete), "
          f"{(time.time() - t0) / 60:.1f} min", flush=True)


if __name__ == "__main__":
    main()
