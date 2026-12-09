#!/usr/bin/env bash
# Usage: batch.sh <set> <extra-configs> <spec> <nqueues>
# Spec lines: label ref app clusters cores args(- for none) configs...
# Runs the spec over build, build2.. in parallel queues.
set -u
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1
SET=$1; EXTRA=$2; SPEC=$3; NQ=$4
run_queue() {
  local q=$1 b=$2 i=0
  while read -r label ref app cl co args cfg; do
    [ -z "$label" ] && continue
    case "$label" in \#*) continue ;; esac
    if [ $((i % NQ)) -eq "$q" ]; then
      [ "$args" = "-" ] && args=""
      "$D/run.sh" "$b" "$SET" "$label" "$app" "$cl" "$co" "$args" $cfg $EXTRA
    fi
    i=$((i + 1))
  done < "$SPEC"
}
builds=(build build2 build3 build4)
for q in $(seq 0 $((NQ - 1))); do
  run_queue "$q" "${builds[$q]}" &
done
wait
