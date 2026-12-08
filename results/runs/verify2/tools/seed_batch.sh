#!/usr/bin/env bash
# Step 5: first touch, 4x4 n=64, link 20/32, CODE_LOCAL=1, seeds 0-7, dispatch 0/1/2.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_L2_SIZE=262144"
for d in ${DS:-0 1 2}; do
  for s in ${SEEDS:-0 1 2 3 4 5 6 7}; do
    $R seed_ft_c4x4_d${d}_s$s "$FT $LK -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_MEM_TIE_SEED=$s" --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64
  done
done
echo SEED_BATCH_DONE
