#!/usr/bin/env bash
# Run a list of blackbox cases sequentially in one build dir and summarize.
# Usage: run_list.sh <build /work path> <list file> <log dir>
# List lines: label|app|clusters|cores|args|configs|timeout_s
set -uo pipefail
BUILD=$1; LIST=$2; LOGS=$3
PROJECT=/home/ernwang/coursework/cs254a/project
mkdir -p "$LOGS"
while IFS='|' read -r label app clusters cores args configs tmo; do
  case "$label" in ''|'#'*) continue ;; esac
  tmo=${tmo:-300}
  bb="./ci/blackbox.sh --driver=simx --app=$app --clusters=$clusters --cores=$cores --l2cache --l3cache"
  [ -n "$args" ] && bb="$bb --args='$args'"
  cmd="cd $BUILD && VORTEX_CP_POLL_TIMEOUT_S=$tmo CONFIGS='$configs' timeout $((tmo * 4)) $bb"
  t0=$SECONDS
  { echo "### run_list $label: $cmd"; "$PROJECT/container.sh" exec "$cmd" 2>&1; echo "### exit=$?"; } > "$LOGS/$label.log" < /dev/null
  dt=$((SECONDS - t0))
  python3 - "$LOGS/$label.log" "$label" "$dt" <<'EOF'
import re, sys
path, label, dt = sys.argv[1:4]
L = open(path, errors="replace").read().splitlines()
walls = [int(re.search(r"wall_cycles=(\d+)", l).group(1)) for l in L if l.startswith("LAUNCH: wall_cycles=")]
bnd = [re.search(r"mode=(\w+).*boundary_cycles=(\d+)", l).groups() for l in L if l.startswith("BOUNDARY:")]
ctl = [l[len("CTRLLINK: "):] for l in L if l.startswith("CTRLLINK:")]
disp = [l[len("LAUNCH: "):] for l in L if l.startswith("LAUNCH: dispatch=")]
st = "PASSED" if any(l.startswith("PASSED!") for l in L) else "FAILED"
ex = next((l for l in L if l.startswith("### exit=")), "")
out = f"{st:6} {label:34} {dt:>4}s total={sum(walls)} ({'/'.join(map(str, walls))})"
if bnd:
    out += f" bnd={bnd[0][0]}:{'/'.join(b[1] for b in bnd)}"
if ctl:
    out += f" ctrl[{ctl[0]}]"
if disp:
    out += f" [{disp[-1]}]"
if st != "PASSED":
    err = [l for l in L if re.search(r"FAILED|[Ee]rror|Assert|abort|timed? ?out|Segmentation", l)]
    out += f" {ex} | {err[-1][:150] if err else ''}"
print(out, flush=True)
EOF
done < "$LIST"
