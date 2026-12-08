#!/usr/bin/env bash
# Compare a test's printed output (sorted, minus timing and model report lines)
# between two logs. usage: outcmp.sh A.log B.log
filt() {
  awk '/LD_LIBRARY_PATH=.*VORTEX_DRIVER=simx/{p=1; next} p' "$1" \
    | grep -v "^LAUNCH:\|^DATALINK:\|^MEMHOME:\|^PERF:\|^Elapsed\|^make\|VXDRV" | sort
}
a=$(filt "$1" | md5sum | cut -c1-8); b=$(filt "$2" | md5sum | cut -c1-8)
na=$(filt "$1" | wc -l); nb=$(filt "$2" | wc -l)
nd=$(diff <(filt "$1") <(filt "$2") | grep -c '^[<>]')
echo "$(basename "$1") [$na lines, $a] vs $(basename "$2") [$nb lines, $b]: differing lines=$nd"
