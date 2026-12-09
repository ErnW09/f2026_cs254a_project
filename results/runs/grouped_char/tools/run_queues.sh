#!/usr/bin/env bash
# Run a queue file (tools/queue_*.tsv from gen_specs.py): one scripts/run_spec.sh
# call per line, the lines of each build directory in order, the build
# directories in parallel. Each run's log goes to <log dir>/<label>.log.
# Usage: results/runs/grouped_char/tools/run_queues.sh QUEUE.tsv [BUILD-REGEX]  (from the project folder)
set -uo pipefail
Q=$1
ONLY=${2:-.}
builds=$(cut -f1 "$Q" | grep -E "$ONLY" | sort -u)
for b in $builds; do
  (
    while IFS=$'\t' read -r build spec logdir only env; do
      [ "$build" = "$b" ] || continue
      scripts/run_spec.sh --build-dir="$build" --log-dir="$logdir" --only="$only" --env="$env" "$spec" | grep -v '^Logs in'
    done < "$Q"
  ) &
done
wait
