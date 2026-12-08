#!/usr/bin/env bash
# Hub-mode (CHIPLET_MEMORY=0) regression on 5c0e100 against base-commit values.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
L="-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
C="--l2cache --l3cache"
for d in 0 1 2; do
  $R hub_c4x8_link_d$d "$L -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
done
$R hub_perf1_c4x8_link_d0 "$L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64 --perf=1
$R hub_perf4_c4x8_link_d2 "$L -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64 --perf=4
echo HUB_BATCH_DONE
