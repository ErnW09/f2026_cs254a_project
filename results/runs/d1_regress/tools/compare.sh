#!/usr/bin/env bash
# Usage: compare.sh <set> <spec>: diff LAUNCH/DATALINK/MEMHOME/PERF lines of
# each run against its reference in results/runs.
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1
R=/home/ernwang/coursework/cs254a/project/results/runs
SET=$1; SPEC=$2
pat='^(LAUNCH|DATALINK|MEMHOME|PERF):'
while read -r label ref rest; do
  [ -z "$label" ] && continue
  case "$label" in \#*) continue ;; esac
  a=$(grep -E "$pat" "$R/$ref.txt")
  b=$(grep -E "$pat" "$D/$SET/$label.log")
  walls=$(grep '^LAUNCH: wall' "$D/$SET/$label.log" | sed 's/.*wall_cycles=\([0-9]*\).*/\1/' | tr '\n' ' ')
  tot=$(echo $walls | tr ' ' '\n' | awk '{s+=$1} END {print s}')
  pass=$(grep -c 'PASSED' "$D/$SET/$label.log")
  nl=$(echo "$b" | wc -l)
  if [ "$a" = "$b" ]; then st=IDENTICAL; else st=DIFF; fi
  echo "$label $st lines=$nl passed=$pass walls=[$walls] total=$tot"
done < "$SPEC"
