#!/usr/bin/env bash
# CODE_LOCAL=0 must reproduce the earlier per-chiplet results (4x4 n=64, link 20/32).
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_CODE_LOCAL=0"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_L2_SIZE=262144"
C="--clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
for p in il ft; do
  pl=0; [ $p = ft ] && pl=1
  for d in 0 1 2; do
    $R cl0_${p}_c4x4_d$d "$CM -DVX_CFG_MEM_PLACEMENT=$pl $L -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain $C
  done
done
echo CL0_BATCH_DONE
