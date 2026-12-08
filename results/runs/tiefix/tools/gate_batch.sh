#!/usr/bin/env bash
# Hub-memory and interleaved-placement gates.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/tiefix/tools/run.sh
C="--l2cache --l3cache"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
IL="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0"
$R hub_sgemm_c2 "" --app=sgemm --clusters=2 $C --args=-n16
$R hub_chain_c2 "" --app=sgemm_chain --clusters=2 $C
$R hub_chain_c2_link "$L" --app=sgemm_chain --clusters=2 $C
for d in 0 1 2; do
  $R hub_c4x8_link_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
done
for d in 0 1 2; do
  $R il_c4x4_d$d "-DVX_CFG_L2_SIZE=262144 $IL -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
  $R il_c2x4_d$d "-DVX_CFG_L2_SIZE=524288 $IL -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=2 --cores=4 $C --args=-n32
  $R il_c4x8_d$d "-DVX_CFG_L2_SIZE=262144 $IL -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
done
echo GATE_BATCH_DONE
