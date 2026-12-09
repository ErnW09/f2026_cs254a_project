#!/usr/bin/env bash
# Run the pieces split_spec.py wrote, one scripts/run_spec.sh per build dir,
# all in parallel. Never two run_spec.sh on one build dir (blackbox.sh
# rebuilds the driver whenever CONFIGS change).
#
# Usage: run_pieces.sh <log dir> <piece prefix> <build dir>... [-- <run_spec.sh options>]
#   piece k (<prefix>.<k>.txt) runs in the k-th build dir, given relative to
#   /work in the container, e.g. .claude/worktrees/rerun-vortex/build-wl-1.
#   Each piece's progress goes to <log dir>/_<prefix name>.<k>.out.
set -u
WT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
LOGDIR=$1; PREFIX=$2; shift 2
BUILDS=(); EXTRA=()
while [ $# -gt 0 ]; do
  if [ "$1" = "--" ]; then shift; EXTRA=("$@"); break; fi
  BUILDS+=("$1"); shift
done
mkdir -p "$LOGDIR"
t0=$SECONDS
k=0
for b in "${BUILDS[@]}"; do
  k=$((k + 1))
  [ -s "$PREFIX.$k.txt" ] || continue
  "$WT/scripts/run_spec.sh" --build-dir="$b" --log-dir="$LOGDIR" "${EXTRA[@]}" "$PREFIX.$k.txt" \
    > "$LOGDIR/_$(basename "$PREFIX").$k.out" 2>&1 &
done
wait
cat "$LOGDIR/_$(basename "$PREFIX")".*.out | grep -E '^(PASSED|FAILED) ' | sort -k2
echo "all pieces done in $((SECONDS - t0))s"
