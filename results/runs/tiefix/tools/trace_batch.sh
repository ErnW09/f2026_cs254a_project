#!/usr/bin/env bash
# Debug-3 traces of the first launch for placement reading and the single-home audit.
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
R=$WT/logs/tiefix/tools/run.sh
C="--l2cache --l3cache --clusters=4 --cores=4"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_L2_SIZE=262144"
run() {
  local name=$1; shift
  $R "$name" "$@"
  mv "$WT/vortex/build/run.log" "$WT/logs/tiefix/trace_$name.log"
}
run d0_s0 "$FT $L -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_TIE_SEED=0" --app=sgemm_chain $C "--args=-n64 -c1" --debug=3
run d0_s1 "$FT $L -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_TIE_SEED=1" --app=sgemm_chain $C "--args=-n64 -c1" --debug=3
run d1_s0 "$FT $L -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_TIE_SEED=0" --app=sgemm_chain $C "--args=-n64 -c1" --debug=3
run d1_s1 "$FT $L -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_TIE_SEED=1" --app=sgemm_chain $C "--args=-n64 -c1" --debug=3
run p64_d2_s1 "$FT $L -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_MEM_TIE_SEED=1" --app=sgemm_chain $C "--args=-n32 -c1" --debug=3
echo TRACE_BATCH_DONE
