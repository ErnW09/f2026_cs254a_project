#!/usr/bin/env bash
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools
$T/hub_gate.sh
# per-chiplet anchors: 1-cluster identity with hub (87575), and first touch d1 at 4x4 (183437)
$R last_c1_il "-DVX_CFG_CHIPLET_MEMORY=1" --app=sgemm_chain --clusters=1 --cores=4 --l2cache --l3cache --args=-n32
$R last_ft_d1 "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1" --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64
echo LAST_DONE
