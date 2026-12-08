#!/usr/bin/env bash
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
$R gate_sgemm_c2 "" --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16
$R gate_chain_c2 "" --app=sgemm_chain --clusters=2 --l2cache --l3cache
$R gate_chain_c2_link "-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32" --app=sgemm_chain --clusters=2 --l2cache --l3cache
for d in 0 1 2; do
  $R gate_c4x8_link_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain --clusters=4 --cores=8 --l2cache --l3cache --args=-n64
done
for d in 0 1 2; do
  $R gate_c4x4_nolink_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=$d" --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64
done
echo HUB_GATE_DONE
