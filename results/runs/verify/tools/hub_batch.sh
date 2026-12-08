#!/usr/bin/env bash
# Hub-mode (CHIPLET_MEMORY=0) regression gate against base-commit values.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
R=$T/run.sh
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
C="--l2cache --l3cache"
$R hub_sgemm_c2 "" --app=sgemm --clusters=2 $C --args=-n16
$R hub_chain_c2 "" --app=sgemm_chain --clusters=2 $C
$R hub_chain_c2_link "$L" --app=sgemm_chain --clusters=2 $C
for d in 0 1 2; do
  $R hub_c4x8_link_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
done
for d in 0 1 2; do
  $R hub_c4x4_nolink_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
done
$R hub_perf1_c4x8_link_d0 "-DVX_CFG_L2_SIZE=262144 $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64 --perf=1
$R hub_perf4_c4x8_link_d2 "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=2 $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64 --perf=4
$R hub_perf5_c4x8_link_d1 "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1 $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64 --perf=5
echo HUB_BATCH_DONE
