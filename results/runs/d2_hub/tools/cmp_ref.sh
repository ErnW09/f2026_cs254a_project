#!/usr/bin/env bash
# Compare the LAUNCH/DATALINK/MEMHOME/PERF lines of each log with a reference run.
# Usage: cmp_ref.sh <log-dir> <ref-dir>[:<ref-dir>...] label[=reflabel] ...
LOGDIR=$1; shift
REFDIRS=$1; shift
for arg in "$@"; do
  label=${arg%%=*}; ref=${arg#*=}
  ref_file=
  IFS=: read -ra dirs <<< "$REFDIRS"
  for d in "${dirs[@]}"; do
    [ -f "$d/$ref.txt" ] && { ref_file="$d/$ref.txt"; break; }
  done
  log="$LOGDIR/$label.log"
  if [ -z "$ref_file" ] || [ ! -f "$log" ]; then echo "$label: MISSING (ref=$ref_file log=$log)"; continue; fi
  a=$(grep -E '^(LAUNCH|DATALINK|MEMHOME|PERF):|^PASSED' "$ref_file")
  b=$(grep -E '^(LAUNCH|DATALINK|MEMHOME|PERF):|^PASSED' "$log")
  n=$(printf '%s\n' "$b" | grep -c .)
  total=$(printf '%s\n' "$b" | grep '^LAUNCH: wall' | sed 's/.*wall_cycles=\([0-9]*\).*/\1/' | paste -sd+ | bc)
  if [ "$a" == "$b" ]; then echo "$label: IDENTICAL ($n lines, total=$total) vs $ref_file"; else echo "$label: DIFFERS (total=$total) vs $ref_file"; diff <(echo "$a") <(echo "$b") | head -10; fi
done
