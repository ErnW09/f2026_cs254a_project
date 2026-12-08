#!/usr/bin/env bash
# 5b isolation: every DMA upload writes around the LLC (threshold 1 byte; 0
# disables write-around), so every mode starts launch 1 with a cold LLC.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
R=$T/run2.sh
C="--l2cache --l3cache --clusters=4 --cores=4"
B="-DVX_CFG_L2_SIZE=262144"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
APP="--app=sgemm_chain --args=-n64"
for m in hub il ft; do
  case $m in hub) mc="" ;; il) mc="$CM -DVX_CFG_MEM_PLACEMENT=0" ;; ft) mc="$CM -DVX_CFG_MEM_PLACEMENT=1" ;; esac
  RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=1" $R n1_${m}_lk_d1_noalloc "$B $mc $LK -DVX_CFG_CHIPLET_DISPATCH=1" $C $APP
  RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=1" $R n1_${m}_nl_d1_noalloc "$B $mc -DVX_CFG_CHIPLET_DISPATCH=1" $C $APP
done
# a longer chain shows the steady state
for m in il ft; do
  case $m in il) mc="$CM -DVX_CFG_MEM_PLACEMENT=0" ;; ft) mc="$CM -DVX_CFG_MEM_PLACEMENT=1" ;; esac
  $R n1_${m}_lk_d1_c6 "$B $mc $LK -DVX_CFG_CHIPLET_DISPATCH=1" $C --app=sgemm_chain "--args=-n64 -c6"
done
echo NOALLOC_DONE
