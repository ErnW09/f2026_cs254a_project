#!/usr/bin/env bash
# Debug-build checks for the KMU constructor assert (D2-1).
P=/home/ernwang/coursework/cs254a/project
L=$P/logs/agents/agent-base/dbg
mkdir -p "$L"
B=/work/vortex/.claude/worktrees/d1-d2-quirks/build
run() {
  local label=$1 app=$2 c=$3 k=$4 cfg=$5 args=$6
  local a=""; [ -n "$args" ] && a="--args='$args'"
  "$P/container.sh" exec "cd $B && CONFIGS='$cfg' timeout 1800 ./ci/blackbox.sh --driver=simx --app=$app --clusters=$c --cores=$k --l2cache --l3cache --debug=1 --log=/work/logs/agents/agent-base/dbg/$label.run.log $a" > "$L/$label.log" 2>&1 < /dev/null
  local rc=$?
  local res
  res=$(grep -h -m1 -E 'PASSED!|FAILED|Assertion|Aborted' "$L/$label.log" "$L/$label.run.log" 2>/dev/null | head -1 | cut -c1-150)
  echo "$label rc=$rc: $res"
  rm -f "$L/$label.run.log"   # traces are large; keep only the verdict
}
run vecadd_4x2_m1 vecadd 4 2 "-DVX_CFG_CHIPLET_DISPATCH=1" ""
run vecadd_2x1_m0 vecadd 2 1 "" ""
run vecadd_2x1_m2 vecadd 2 1 "-DVX_CFG_CHIPLET_DISPATCH=2" ""
run vecadd_4x2_m3 vecadd 4 2 "-DVX_CFG_CHIPLET_DISPATCH=3" ""
run chain_2x1_m1 sgemm_chain 2 1 "-DVX_CFG_CHIPLET_DISPATCH=1" ""
echo DBGDONE
