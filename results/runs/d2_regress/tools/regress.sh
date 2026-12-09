#!/usr/bin/env bash
# Run inside the container from a build dir: regression apps with mode 3 on.
# Usage: regress.sh <log-dir> <clusters> <cores> <extra CONFIGS>
LOG=$1; CL=$2; CO=$3; EXTRA=$4
mkdir -p "$LOG"
run() {
  local name=$1 app=$2 args=$3 cfg=$4
  local f="$LOG/${name}_c${CL}x${CO}.log"
  CONFIGS="-DVX_CFG_CHIPLET_DISPATCH=3 $EXTRA $cfg" timeout 600 ./ci/blackbox.sh --driver=simx --app=$app \
    --clusters=$CL --cores=$CO --l2cache --l3cache ${args:+--args="$args"} > "$f" 2>&1
  local rc=$?
  local res; res=$(grep -c '^PASSED' "$f")
  echo "$name ${CL}x${CO} rc=$rc passed_lines=$res $(grep -m1 '^LAUNCH: dispatch' "$f")"
}
run vecadd vecadd "" ""
run sgemm sgemm "-n32" ""
run fence fence "" ""
run printf printf "" ""
run multikernel multikernel "" ""
run cta_cluster cta_cluster "-g9" "-DVX_CFG_EXT_DXA_ENABLE"
run async_gbarrier async_gbarrier "" ""
