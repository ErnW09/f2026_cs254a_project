#!/usr/bin/env bash
# Run check_pins.py on every case of lists/pins.txt.
# Usage: check_all_pins.sh LOGDIR
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOGDIR=$1
rc=0
grep -v '^#' "$HERE/lists/pins.txt" | while read -r label app clusters cores args table flags; do
  [ -n "$label" ] || continue
  cl="1 1 1"; [ "$app" = cta_cluster ] && cl="4 1 1"
  printf '%-40s ' "$label"
  python3 "$HERE/check_pins.py" "$LOGDIR/$label.log" "$HERE/tables/$table" -K "$cores" --cluster $cl || rc=1
done
exit $rc
