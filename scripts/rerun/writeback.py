#!/usr/bin/env python3
"""Write the rerun's logs back into results/runs.

Usage: scripts/rerun/writeback.py [--list FILE] [--logs DIR] [--runs DIR] [--vortex SHA]
                                  [--build-root PATH] [--only REGEX]

For every run of the list whose log is complete ('### rerun exit=' at its
end), strips the log with scripts/strip_log.py into
results/runs/<set>/<label>.txt, replacing the old file (a --debug run's
program output, <label>.trace.log, is attached with --run-log, DEBUG/TRACE
lines dropped). Kept runs and runs not yet complete are left alone. Then, for
each set with a regenerated run:
  - LINK_MEANING is set to 'new' (every rerun used the new data-link meaning;
    old-meaning runs were mapped, see gen_runlist.py);
  - notes/regenerated.txt lists the date, the project and Vortex commits, and
    per run its build dir, the link mapping, and the old (git HEAD) and new
    chain totals (sum of LAUNCH wall_cycles) with old and new status.
Exit 1 if a strip fails its loss check.
"""
import argparse
import csv
import datetime
import importlib.util
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(os.path.dirname(HERE))
sys.dont_write_bytecode = True


def module(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(PROJ, "scripts", name + ".py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


strip = module("strip_log")
tab = module("tabulate_runs")


def load(path):
    with open(path) as f:
        return list(csv.DictReader([l for l in f if not l.startswith("#")], delimiter="\t"))


def complete(log):
    if not os.path.isfile(log):
        return None
    with open(log, errors="replace") as f:
        text = f.read()
    m = re.search(r"^### rerun exit=(\d+) seconds=(\d+)", text, re.M)
    return (text, m) if m else None


def head_text(rel):
    p = subprocess.run(["git", "show", f"HEAD:{rel}"], cwd=PROJ, capture_output=True,
                       text=True, errors="surrogateescape")
    return p.stdout if p.returncode == 0 else None


def summary(text, set_name, label):
    lines = text.splitlines()
    row = tab.parse_run(lines, set_name, label, {})[0]
    walls = re.findall(r"^LAUNCH: wall_cycles=(\w+)", text, re.M)
    hexrun = row["notes"].startswith("hex")
    if hexrun:
        tot = sum(int(w, 16) for w in walls)
        return f"{tot} (hex)", row["status"]
    return (str(sum(int(w) for w in walls)) if walls else "-"), row["status"]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--list", default=os.path.join(HERE, "runlist.tsv"))
    ap.add_argument("--logs", default=os.path.join(PROJ, "logs", "rerun"))
    ap.add_argument("--runs", default=os.path.join(PROJ, "results", "runs"))
    ap.add_argument("--vortex", default="")
    ap.add_argument("--only")
    a = ap.parse_args()
    rows = load(a.list)
    proj_sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=PROJ,
                              capture_output=True, text=True).stdout.strip()
    by_set, bad = {}, 0
    for r in rows:
        if r["status"] != "run":
            continue
        if a.only and not re.search(a.only, f"{r['set']}/{r['label']}"):
            continue
        log = os.path.join(a.logs, r["set"], r["label"] + ".log")
        c = complete(log)
        if not c:
            continue
        text, m = c
        trace = os.path.join(a.logs, r["set"], r["label"] + ".trace.log")
        out = os.path.join(a.runs, r["set"], r["label"] + ".txt")
        err = strip.strip_file(log, out, trace if (r["debug"] and os.path.isfile(trace)) else None)
        if err:
            print("ERROR", err, file=sys.stderr)
            bad += 1
            continue
        build = re.search(r"cd (\S+) &&", text.splitlines()[0])
        old = head_text(os.path.relpath(out, PROJ))
        o_tot, o_st = summary(old, r["set"], r["label"]) if old is not None else ("-", "-")
        n_tot, n_st = summary(open(out, errors="surrogateescape").read(), r["set"], r["label"])
        by_set.setdefault(r["set"], []).append(
            [r["label"], os.path.basename(build.group(1)) if build else "", r["link_map"],
             o_tot, n_tot, o_st, n_st, m.group(1), m.group(2)])
    today = datetime.date.today().isoformat()
    for s, entries in sorted(by_set.items()):
        sdir = os.path.join(a.runs, s)
        with open(os.path.join(sdir, "LINK_MEANING"), "w") as f:
            f.write("new\n")
        os.makedirs(os.path.join(sdir, "notes"), exist_ok=True)
        kept = [r for r in rows if r["set"] == s and r["status"] == "kept"]
        with open(os.path.join(sdir, "notes", "regenerated.txt"), "w") as f:
            f.write(f"# {s}: regenerated {today} from the project at {proj_sha}"
                    + (f", Vortex {a.vortex}" if a.vortex else "") + ",\n")
            f.write("# by scripts/rerun (gen_runlist.py, run.py, writeback.py). Old = the file at\n"
                    "# git HEAD before the rerun; totals are the sum of LAUNCH wall_cycles over\n"
                    "# the run's launches (old hex output converted). link_map: how an\n"
                    "# old-meaning run's data-link flags were mapped to the new meaning.\n")
            for r in kept:
                f.write(f"# kept, not rerun: {r['label']}: {r['reason']}\n")
            f.write("label\tbuild_dir\tlink_map\told_total\tnew_total\told_status\tnew_status"
                    "\texit\tseconds\n")
            for e in sorted(entries):
                f.write("\t".join(e) + "\n")
        print(f"{s}: {len(entries)} runs written back")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
