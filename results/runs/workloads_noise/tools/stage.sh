#!/usr/bin/env bash
# Strip the raw logs of the workloads_* sets into results/runs/<set>/, with
# tools/ (the specs and these scripts) and notes/ (run times, tables).
# Usage: stage.sh [<raw logs root>]   (default: logs/workloads in this worktree)
# Raw logs: <root>/{char,trace,pcft,noise}/<label>.log, written by
# scripts/run_spec.sh; <root>/*/_*.out and <root>/_q*.out hold run_spec.sh's
# per-run status lines ('PASSED <label> <seconds>s walls=...').
set -e
WT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
L=${1:-$WT/logs/workloads}
R=$WT/results/runs
T=$WT/results/runs/workloads_char/tools
TOOLS="gen_specs.py split_spec.py run_pieces.sh run_phase3.sh stage.sh analyze.py"
mk() {  # set rawdir spec
  local set=$1 raw=$2 spec=$3
  if [ "$set" != workloads_char ]; then rm -rf "$R/$set"; fi
  find "$R/$set" -maxdepth 1 -name '*.txt' -delete 2>/dev/null || true
  python3 "$WT/scripts/strip_log.py" --dir "$L/$raw" "$R/$set"
  mkdir -p "$R/$set/tools" "$R/$set/notes"
  echo new > "$R/$set/LINK_MEANING"
  cp "$WT/scripts/specs/$spec" "$R/$set/tools/"
  if [ "$set" != workloads_char ]; then for f in $TOOLS; do cp "$T/$f" "$R/$set/tools/"; done; fi
  { echo "# label seconds (wall time of the run_spec.sh line, including any SimX rebuild)"
    cat "$L/$raw"/_*.out "$L"/_q*.out 2>/dev/null | grep -E '^(PASSED|FAILED) ' | awk '{print $2, $3}' |
      while read -r lab sec; do [ -f "$R/$set/$lab.txt" ] && echo "$lab ${sec%s}"; done | sort -u
  } > "$R/$set/notes/run_times.txt"
}
mk workloads_char char workloads_char_spec.txt
mk workloads_trace trace workloads_trace_spec.txt
mk workloads_pcft pcft workloads_pcft_spec.txt
mk workloads_noise noise workloads_noise_spec.txt
(cd "$WT" && python3 results/runs/workloads_char/tools/analyze.py results/runs) > "$R/workloads_char/notes/tables.md"
for s in workloads_trace workloads_pcft workloads_noise; do cp "$R/workloads_char/notes/tables.md" "$R/$s/notes/tables.md"; done
for s in workloads_char workloads_trace workloads_pcft workloads_noise; do
  n=$(ls "$R/$s"/*.txt | wc -l)
  t=$(grep -v '^#' "$R/$s/notes/run_times.txt" | awk '{s += $2} END {print s}')
  echo "$s: $n runs, $t s of run time"
done
