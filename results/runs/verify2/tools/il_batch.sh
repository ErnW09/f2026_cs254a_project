#!/usr/bin/env bash
# Interleaved 4x4 n=64 with local code (dispatch 0/1/2), and the spread of central
# dispatch under small perturbations (link latency 19/21) to judge the d0 change.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
IL="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0 -DVX_CFG_L2_SIZE=262144"
C4="--clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
for d in 0 1 2; do
  $R il_cl1_d$d "$IL -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain $C4
done
for cl in 0 1; do
  for lat in 19 21; do
    $R il_cl${cl}_d0_lat$lat "$IL -DVX_CFG_MEM_CODE_LOCAL=$cl -DVX_CFG_DATA_LINK_LATENCY=$lat -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain $C4
  done
done
echo IL_BATCH_DONE
