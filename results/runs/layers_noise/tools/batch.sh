#!/usr/bin/env bash
# Usage: batch.sh <set> <extra-configs> <spec> <nqueues>
# Spec lines: label ref app clusters cores args(- for none, ~ for a space) configs...
# Consecutive lines with the same clusters, cores and configs form a group;
# a group runs in one queue, so the SimX driver is rebuilt once per group.
# Queues run in parallel on build, build2, ...
set -u
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-layers
SET=$1; EXTRA=$2; SPEC=$3; NQ=$4
run_queue() {
  local q=$1 b=$2 g=-1 prev=""
  while read -r label ref app cl co args cfg; do
    [ -z "$label" ] && continue
    case "$label" in \#*) continue ;; esac
    key="$cl $co $cfg"
    if [ "$key" != "$prev" ]; then g=$((g + 1)); prev=$key; fi
    if [ $((g % NQ)) -eq "$q" ]; then
      [ "$args" = "-" ] && args=""
      args="${args//\~/ }"
      "$D/run.sh" "$b" "$SET" "$label" "$app" "$cl" "$co" "$args" $cfg $EXTRA
    fi
  done < "$SPEC"
}
builds=(build build2 build3 build4)
for q in $(seq 0 $((NQ - 1))); do
  run_queue "$q" "${builds[$q]}" &
done
wait
