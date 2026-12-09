#!/usr/bin/env bash
# The gate of docs/grouped_gemm_discussion.md §3: per-seed shares and makespan
# model for seeds 1-3 at the defaults, then a 200-seed summary for the default
# order (-g 4) and the two plain orders (-g 1, -g 16).
# Usage: results/runs/grouped_char/tools/gate_report.sh > results/runs/grouped_char/notes/gate.txt
set -euo pipefail
G="python3 -I scripts/grouped_gemm_gate.py"
echo '$ python3 -I scripts/grouped_gemm_gate.py --seeds 1,2,3'
$G --seeds 1,2,3
for order in 4 1 16; do
  echo
  echo "\$ python3 -I scripts/grouped_gemm_gate.py -g $order --scan 200"
  $G -g "$order" --scan 200
done
