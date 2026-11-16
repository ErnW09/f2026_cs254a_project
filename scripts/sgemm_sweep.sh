#!/usr/bin/env bash
# Run sgemm in SimX once per line of a spec file and collect the cycle counts
# in a CSV. Runs go through ./container.sh one at a time, because they share
# vortex/build and blackbox.sh rebuilds the SimX driver for each one.
#
# Usage: scripts/sgemm_sweep.sh <spec-file> <out.csv>
#
# Spec lines (blank lines and # comments are ignored):
#   <label> <clusters> <cores-per-cluster> <n> [extra -D flags ...]
# Every run has L2 and L3 on. Total L2 is held at 1 MB (D5): each cluster
# gets 1 MB / clusters unless a line sets VX_CFG_L2_SIZE itself.
# A run that stops making progress for 120 s is aborted and marked FAILED.
# Full logs go to logs/sweeps/<csv name>/<label>.log (git-ignored).
set -euo pipefail

[ $# -eq 2 ] || { sed -n 2,13p "$0"; exit 1; }
SPEC=$1
OUT=$2
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PROJECT_DIR/logs/sweeps/$(basename "$OUT" .csv)"
TOTAL_L2=1048576
mkdir -p "$LOG_DIR" "$(dirname "$OUT")"

# cycles/ipc: the runtime's PERF line (max busy cycles over cores; leaves out
#   idle time, see processor.cpp). wall_cycles/core_idle_cycles: the SimX
#   LAUNCH lines, summed over the run's kernel launches.
echo "label,clusters,cores_per_cluster,n,configs,instrs,cycles,ipc,launches,wall_cycles,core_idle_cycles,status" > "$OUT"

while read -r label clusters cores n extra; do
  case "$label" in ''|'#'*) continue ;; esac
  configs="$extra"
  if [[ "$configs" != *VX_CFG_L2_SIZE* ]]; then
    configs="$configs -DVX_CFG_L2_SIZE=$((TOTAL_L2 / clusters))"
  fi
  configs="$(echo $configs)"   # trim
  log="$LOG_DIR/$label.log"
  echo "[$(date +%H:%M:%S)] $label: ${clusters}x${cores}, n=$n, $configs"
  "$PROJECT_DIR/container.sh" exec \
    "cd vortex/build && VORTEX_CP_POLL_TIMEOUT_S=120 CONFIGS='$configs' ./ci/blackbox.sh --driver=simx --app=sgemm \
     --clusters=$clusters --cores=$cores --l2cache --l3cache --args=-n$n" \
    > "$log" 2>&1 < /dev/null || true
  perf=$(grep -m1 '^PERF:' "$log" || true)
  instrs=$(sed -n 's/.*instrs=\([0-9]*\).*/\1/p' <<< "$perf")
  cycles=$(sed -n 's/.*cycles=\([0-9]*\).*/\1/p' <<< "$perf")
  ipc=$(sed -n 's/.*IPC=\([0-9.]*\).*/\1/p' <<< "$perf")
  read -r launches wall idle < <(awk -F'[=,]' '/^LAUNCH:/ {n++; w+=$2; i+=$4}
    END {print n+0, w+0, i+0}' "$log")
  status=FAILED
  grep -q '^PASSED!' "$log" && status=PASSED
  echo "$label,$clusters,$cores,$n,\"$configs\",$instrs,$cycles,$ipc,$launches,$wall,$idle,$status" >> "$OUT"
  echo "    cycles=$cycles wall_cycles=$wall core_idle_cycles=$idle $status"
done < "$SPEC"

echo "Wrote $OUT"
