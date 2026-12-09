#!/usr/bin/env bash
# Run a list of blackbox cases, each with its own dispatch table, dealt
# round-robin over one or more build dirs (one case at a time per dir:
# blackbox.sh rebuilds the driver for each run).
#
# Usage: run_cases.sh LIST LOGDIR BUILD [BUILD ...]
#   BUILD   build dir as a /work path in the container
#   LIST    lines of: <label> <app> <clusters> <cores> <args|-> <table|-> [-D flags...]
#           table: a file name under shared/map/tables/ (or an absolute host
#           path), passed as VORTEX_DISPATCH_TABLE; '-' for none.
#           sgemm_chain runs get -DVX_CFG_L2_SIZE=1MB/clusters unless set (D5).
#   EXTRA_ENV='K=V ...' adds environment to every run (e.g. VORTEX_CTA_TRACE=1).
# Each log starts with a '### run_cases' line holding the full command,
# environment included. One summary line per case is printed.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT=/home/ernwang/coursework/cs254a/project
LIST=$1; LOGDIR=$2; shift 2
BUILDS=("$@")
N=${#BUILDS[@]}
mkdir -p "$LOGDIR"
to_work() { echo "/work${1#$PROJECT}"; }

run_part() {
  local build=$1 part=$2
  while read -r label app clusters cores args table flags; do
    local env="${EXTRA_ENV:-}"
    if [ "$table" != "-" ]; then
      case "$table" in /*) ;; *) table="$HERE/tables/$table" ;; esac
      env="$env VORTEX_DISPATCH_TABLE=$(to_work "$table")"
    fi
    if [ "$app" = sgemm_chain ] && [[ "$flags" != *VX_CFG_L2_SIZE* ]]; then
      flags="$flags -DVX_CFG_L2_SIZE=$((1048576 / clusters))"
    fi
    local bb="./ci/blackbox.sh --driver=simx --app=$app --clusters=$clusters --cores=$cores --l2cache --l3cache"
    [ "$args" != "-" ] && bb="$bb --args='$args'"
    local cmd="cd $build && VORTEX_CP_POLL_TIMEOUT_S=300 $env CONFIGS='$(echo $flags)' timeout 1200 $bb"
    { echo "### run_cases $label: $cmd"; "$PROJECT/container.sh" exec "$cmd" 2>&1; echo "### exit=$?"; } \
      > "$LOGDIR/$label.log" < /dev/null
    local st=FAILED
    grep -q '^PASSED' "$LOGDIR/$label.log" && st=PASSED
    local walls
    walls=$(grep '^LAUNCH: wall_cycles=' "$LOGDIR/$label.log" | sed 's/.*wall_cycles=\([0-9]*\).*/\1/' | paste -sd+ | bc 2>/dev/null)
    echo "$st $label total=${walls:-} $(grep -m1 '^LAUNCH: dispatch=' "$LOGDIR/$label.log" | cut -c9-) $(grep -m1 '^Error' "$LOGDIR/$label.log")"
  done < "$part"
}

TMP=$(mktemp -d)
i=0
grep -v '^\s*#' "$LIST" | grep -v '^\s*$' | while read -r line; do
  echo "$line" >> "$TMP/part$((i % N)).txt"; i=$((i + 1))
done
for k in $(seq 0 $((N - 1))); do
  [ -f "$TMP/part$k.txt" ] && run_part "${BUILDS[$k]}" "$TMP/part$k.txt" &
done
wait
rm -rf "$TMP"
