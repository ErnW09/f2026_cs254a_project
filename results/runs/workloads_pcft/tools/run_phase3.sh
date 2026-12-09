#!/usr/bin/env bash
# How phase 3 was run: three queues on build-wl-5..7 in the rerun-vortex
# worktree, one scripts/run_spec.sh at a time per build dir.
#   wl-5: workloads_trace_spec.txt (VORTEX_CTA_TRACE=1), then noise piece 1
#   wl-6: workloads_pcft_spec.txt, then noise piece 2
#   wl-7: noise piece 3
# The noise pieces are split_spec.py's split of workloads_noise_spec.txt in 3.
# Usage: run_phase3.sh <logs root> <pieces prefix dir>
set -u
WT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
LOGS=${1:-$WT/logs/workloads}
PIECES=${2:-$LOGS/pieces}
B=.claude/worktrees/rerun-vortex
RS=$WT/scripts/run_spec.sh
S=$WT/scripts/specs
python3 "$(dirname "$0")/split_spec.py" "$S/workloads_noise_spec.txt" 3 "$PIECES/noise" \
  --cost pathfinder=8,nw=25,lud=14,guassian=28 > /dev/null
{ "$RS" --build-dir=$B/build-wl-5 --log-dir="$LOGS/trace" --env='VORTEX_CTA_TRACE=1' "$S/workloads_trace_spec.txt"
  "$RS" --build-dir=$B/build-wl-5 --log-dir="$LOGS/noise" "$PIECES/noise.1.txt"; } > "$LOGS/_q5.out" 2>&1 &
{ "$RS" --build-dir=$B/build-wl-6 --log-dir="$LOGS/pcft" "$S/workloads_pcft_spec.txt"
  "$RS" --build-dir=$B/build-wl-6 --log-dir="$LOGS/noise" "$PIECES/noise.2.txt"; } > "$LOGS/_q6.out" 2>&1 &
{ "$RS" --build-dir=$B/build-wl-7 --log-dir="$LOGS/noise" "$PIECES/noise.3.txt"; } > "$LOGS/_q7.out" 2>&1 &
wait
grep -hE '^(PASSED|FAILED) ' "$LOGS"/_q[567].out | sort -k2
