#!/usr/bin/env python3
"""Write a compact, loss-checked copy of a ci/blackbox.sh run log.

Usage:
  scripts/strip_log.py [--run-log TRACE] RAW.log OUT.txt
  scripts/strip_log.py --dir RAWDIR OUTDIR [--include GLOB]... [--exclude GLOB]...

A raw log is a blackbox.sh run: an optional '### ...' line written by the
caller's wrapper, the 'CONFIGS=...' line, the 'Running: ...' lines, the build
(hundreds of long compiler and make lines), then the program and simulator
output (LAUNCH:, DATALINK:, MEMHOME:, PERF:, BOUNDARY:, CTRLLINK:, the test's
prints, PASSED!/FAILED)
and, for timed runs, the real/user/sys lines.

The copy keeps every line except build noise, which is only:
  make[N]: Entering/Leaving directory, make[N]: Nothing to be done / is up to
  date, the quoted CONFIGS="..." echo of make, OBJCOPY=... and DESTDIR=...
  lines, and compiler/archiver command lines (clang, g++, ar, llvm-*, ...).
Between the program's command line (LD_LIBRARY_PATH=... VORTEX_DRIVER=... ./app)
and the make line that closes the run, every line is kept verbatim. Compiler
errors and warnings are kept (a failed build is the result of some runs).

Loss check: for each file the number of lines containing LAUNCH:, DATALINK:,
MEMHOME:, PERF:, BOUNDARY:, CTRLLINK:, CTATRACE:, PASSED! and FAILED, and the
number of '### ', 'CONFIGS=' header, 'Running:' and real/user/sys lines, must
be the same in the copy as in the raw log. On a mismatch nothing is written and the exit status is 1.

--run-log TRACE: a --debug run sends the program's output to run.log, which the
study scripts saved as a trace file (trace_<name>.log, gigabytes of DEBUG/TRACE
lines). The trace's non-DEBUG/TRACE lines, stripped as above, are appended to
the copy after a '### run output from <trace>' marker and loss-checked against
the trace (no DEBUG/TRACE line carries any of the counted tokens).

--dir: strip every RAWDIR/*.log (or those matching --include) into
OUTDIR/<name>.txt. trace_*.log files are not copied; each is attached with
--run-log to the debug run that wrote it (<name>.log, dbg_<x>.log for
trace_<x>.log, or <prefix>_trace_<x>.log for trace_<x>.log). Files with no run
identity (no '###', 'CONFIGS=' or 'Running:' line, e.g. build logs) are
skipped and listed. Exit status 1 if any file failed its loss check.
"""
import argparse
import fnmatch
import os
import re
import sys

ENC = dict(encoding="utf-8", errors="surrogateescape")

TOKENS = ["LAUNCH:", "DATALINK:", "MEMHOME:", "PERF:", "BOUNDARY:", "CTRLLINK:", "CTATRACE:", "PASSED!",
          "FAILED"]
HEADS = {
    "###": re.compile(r"^### "),
    "CONFIGS=": re.compile(r"^CONFIGS=(?!\")"),
    "Running:": re.compile(r"^Running: "),
    "real/user/sys": re.compile(r"^(real|user|sys)\s+\d"),
}

RUN_START = re.compile(r"^(LD_LIBRARY_PATH=\S+ )?(\S+=\S* )*VORTEX_DRIVER=\S+ .*\./\S+")
RUN_END = re.compile(r"^make(\[\d+\])?: (Leaving directory '.*/tests/[^/]+/[^/']+'|\*\*\*)")
NOISE = [
    re.compile(r"^make(\[\d+\])?: (Entering|Leaving) directory "),
    re.compile(r"^make(\[\d+\])?: Nothing to be done for "),
    re.compile(r"^make(\[\d+\])?: '.*' is up to date\.$"),
    re.compile(r"^CONFIGS=\""),
    re.compile(r"^(OBJCOPY|DESTDIR)=\S+ "),
    re.compile(r"^(\S*/)?(clang\+\+|clang|g\+\+|gcc|c\+\+|cc|ar|ld|ranlib|ccache|llvm-[\w-]+)(-\d+)? "),
]
DEBUG_LINE = re.compile(r"^(DEBUG|TRACE)\b")


def counts(lines):
    c = {t: sum(1 for l in lines if t in l) for t in TOKENS}
    for k, rx in HEADS.items():
        c[k] = sum(1 for l in lines if rx.match(l))
    return c


def strip(lines):
    out, in_run = [], False
    for line in lines:
        if in_run:
            if RUN_END.match(line):
                in_run = False
                if line.startswith("make") and "***" in line:
                    out.append(line)   # a failed run: keep make's error
            else:
                out.append(line)
            continue
        if RUN_START.match(line):
            in_run = True
            out.append(line)
            continue
        if any(rx.match(line) for rx in NOISE):
            continue
        out.append(line)
    return out


def read_lines(path):
    with open(path, **ENC) as f:
        return f.read().splitlines()


def diff(a, b):
    return ", ".join(f"{k}: {a[k]} -> {b[k]}" for k in a if a[k] != b[k])


def strip_file(raw, out, run_log=None):
    """Return an error string, or None on success (file written)."""
    lines = read_lines(raw)
    kept = strip(lines)
    err = diff(counts(lines), counts(kept))
    if err:
        return f"{raw}: loss check failed ({err})"
    if run_log:
        tl = [l for l in read_lines(run_log) if not DEBUG_LINE.match(l)]
        tkept = strip(tl)
        full = counts(read_lines(run_log))
        err = diff(full, counts(tkept))
        if err:
            return f"{run_log}: loss check failed ({err})"
        kept = kept + [f"### run output from {os.path.basename(run_log)} "
                       f"(DEBUG/TRACE lines and build noise dropped)"] + tkept
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    tmp = out + ".tmp"
    with open(tmp, "w", **ENC) as f:
        f.write("\n".join(kept) + ("\n" if kept else ""))
    os.replace(tmp, out)
    return None


def has_identity(path):
    with open(path, **ENC) as f:
        for i, line in enumerate(f):
            if line.startswith(("### ", "Running: ")) or HEADS["CONFIGS="].match(line):
                return True
            if i > 50:
                break
    return False


def debug_redirect(path):
    """For a --debug run, the file its output was redirected to, else None."""
    rx = re.compile(r"^Running: .*\brun-\w+ > (\S+) 2>&1")
    with open(path, **ENC) as f:
        for line in f:
            m = rx.match(line)
            if m:
                return os.path.basename(m.group(1))
    return None


def find_trace(rawdir, name, redirect):
    cands = []
    if redirect and redirect != "run.log" and redirect.endswith(".log"):
        cands.append(redirect[:-4])
    cands.append("trace_" + name)
    if name.startswith("dbg_"):
        cands.append("trace_" + name[4:])
    if "_trace_" in name:
        cands.append("trace_" + name.split("_trace_", 1)[1])
    for c in cands:
        p = os.path.join(rawdir, c + ".log")
        if os.path.isfile(p):
            return p
    return None


def strip_dir(rawdir, outdir, includes, excludes):
    errors, n, skipped, no_trace = [], 0, [], []
    for fn in sorted(os.listdir(rawdir)):
        path = os.path.join(rawdir, fn)
        if not fn.endswith(".log") or not os.path.isfile(path):
            continue
        if includes and not any(fnmatch.fnmatch(fn, g) for g in includes):
            continue
        if any(fnmatch.fnmatch(fn, g) for g in excludes) or fn.startswith("trace_"):
            continue
        if not has_identity(path):
            skipped.append(fn)
            continue
        name = fn[:-4]
        trace = None
        redirect = debug_redirect(path)
        if redirect:
            trace = find_trace(rawdir, name, redirect)
            if not trace:
                no_trace.append(fn)
        err = strip_file(path, os.path.join(outdir, name + ".txt"), trace)
        if err:
            errors.append(err)
        else:
            n += 1
            if trace:
                print(f"  {fn} + {os.path.basename(trace)}")
    print(f"{rawdir}: {n} written to {outdir}")
    if skipped:
        print(f"  skipped (no run identity): {' '.join(skipped)}")
    if no_trace:
        print(f"  debug runs with no trace file found: {' '.join(no_trace)}")
    for e in errors:
        print("ERROR " + e, file=sys.stderr)
    return 1 if errors else 0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dir", action="store_true", help="strip a directory")
    ap.add_argument("--run-log", help="trace file holding a --debug run's output")
    ap.add_argument("--include", action="append", default=[])
    ap.add_argument("--exclude", action="append", default=[])
    ap.add_argument("src")
    ap.add_argument("dst")
    a = ap.parse_args()
    if a.dir:
        sys.exit(strip_dir(a.src, a.dst, a.include, a.exclude))
    err = strip_file(a.src, a.dst, a.run_log)
    if err:
        print("ERROR " + err, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
