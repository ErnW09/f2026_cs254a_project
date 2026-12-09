#!/usr/bin/env bash
# Run a spec over one or more build dirs in parallel (blackbox.sh rebuilds the
# driver per run, so one build dir runs one spec line at a time). Lines are
# dealt round-robin to the build dirs; each part runs through the project's
# sweep script; the parts' CSVs are joined into OUT.csv.
#
# Usage (from anywhere on the host):
#   run_slow.sh SPEC OUT.csv LOGDIR BUILD [BUILD ...]
#     BUILD: build dir relative to /work in the container
#   SWEEP=/path/to/sgemm_sweep.sh overrides the sweep script (default: the
#   project's scripts/sgemm_sweep.sh; it must sit next to container.sh's
#   project folder, so the staged copy in project-tooling cannot run as is).
#   FLAGS='--perf=1' passes extra blackbox.sh flags to every run.
#
# The two phases:
#   run_slow.sh slow.txt slow.csv <logs>/d2_slow <builds...>
#   make_noise_spec.py slow.txt slow.csv > noise.txt
#   run_slow.sh noise.txt noise.csv <logs>/d2_slow <builds...>
set -euo pipefail
PROJECT=/home/ernwang/coursework/cs254a/project
SWEEP=${SWEEP:-$PROJECT/scripts/sgemm_sweep.sh}
SPEC=$1; OUT=$2; LOGDIR=$3; shift 3
BUILDS=("$@")
N=${#BUILDS[@]}
[ "$N" -ge 1 ] || { echo "no build dir given" >&2; exit 1; }
TMP=$(mktemp -d)
i=0
grep -v '^\s*#' "$SPEC" | grep -v '^\s*$' | while read -r line; do
  echo "$line" >> "$TMP/part$((i % N)).txt"; i=$((i + 1))
done
pids=()
for k in $(seq 0 $((N - 1))); do
  [ -f "$TMP/part$k.txt" ] || continue
  "$SWEEP" --app=sgemm_chain --build-dir="${BUILDS[$k]}" --log-dir="$LOGDIR" --flags="${FLAGS:-}" \
    "$TMP/part$k.txt" "$TMP/part$k.csv" > "$TMP/part$k.out" 2>&1 &
  pids+=($!)
done
rc=0
for p in "${pids[@]}"; do wait "$p" || rc=1; done
first=1
for k in $(seq 0 $((N - 1))); do
  [ -f "$TMP/part$k.csv" ] || continue
  if [ $first = 1 ]; then cat "$TMP/part$k.csv"; first=0; else tail -n +2 "$TMP/part$k.csv"; fi
done > "$OUT"
cat "$TMP"/part*.out
echo "Wrote $OUT ($(($(wc -l < "$OUT") - 1)) rows); temp parts in $TMP"
exit $rc
