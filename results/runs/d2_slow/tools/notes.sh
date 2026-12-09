#!/usr/bin/env bash
# Write notes/summary.txt, notes/noise_table.txt and notes/perf1_busy.txt for d2_slow
# from the raw logs (agent-d2's logs/agents/agent-d2/slow/).
set -euo pipefail
T=$(cd "$(dirname "$0")" && pwd)
N=$T/../notes
L=${1:-/home/ernwang/coursework/cs254a/project/logs/agents/agent-d2/slow}
{
  echo "# summ.sh over the main sweep, then the noise runs: chain cycles, per launch,"
  echo "# idle %, link reads, CTAs and stolen per chiplet summed over launches, pages."
  # shellcheck disable=SC2046
  bash "$T/summ.sh" "$L/logs" $(grep -v '^#' "$T/slow.txt" | awk 'NF{print $1}')
  echo
  # shellcheck disable=SC2046
  bash "$T/summ.sh" "$L/logs" $(grep -v '^#' "$T/noise.txt" | awk 'NF{print $1}')
} > "$N/summary.txt"
python3 "$T/noise_table.py" "$L/slow.csv" "$L/noise.csv" > "$N/noise_table.txt"
{
  echo "# Mean busy cycles per core over the chain, per chiplet (--perf=1, mode 1)."
  for f in $(grep -v '^#' "$T/perf1.txt" | awk 'NF{print $1}'); do
    k=4; case $f in *c4x8*) k=8;; esac
    echo "== $f"
    grep -E "^PERF: core[0-9]+: instrs" "$L/logs/$f.log" | awk -v K=$k '{gsub(/core|:/,"",$2); split($4,b,"="); c=int($2/K); cyc[c]+=b[2]} END {for (c=0;c<4;c++) printf "chiplet %d mean_busy=%d\n", c, cyc[c]/K}'
  done
} > "$N/perf1_busy.txt"
echo done
