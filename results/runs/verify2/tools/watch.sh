#!/usr/bin/env bash
# usage: watch.sh SUMMARY DONE_MARKER  -- prints non-passing run lines as they land, and the marker when done.
f=$1; mark=$2; prev=0
while true; do
  n=$(grep -c "\.log:" "$f" 2>/dev/null || echo 0)
  if [ "$n" != "$prev" ]; then
    grep "\.log:" "$f" | tail -n $((n - prev)) | grep -v ": PASSED" | cut -c1-70
    prev=$n
  fi
  if grep -q "$mark" "$f" 2>/dev/null; then echo "$mark n=$n"; break; fi
  sleep 10
done
