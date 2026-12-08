#!/usr/bin/env bash
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools
# hub gate on the final tree
$T/hub_gate.sh
# multi-threaded executor must give the same cycles as tbl_ft_d1 (183437)
$R x_ft_d1_mt4 "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 -DSIMX_MT=4" --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64
# the CP not on the LLC: host DMA goes straight to RAM and every launch resets the device
A="--app=sgemm_chain --clusters=2 --cores=2 --l2cache --l3cache --args=-n32"
$R x_nocp_hub "-DVX_CFG_CP_LLC_CLIENT=0" $A
$R x_nocp_ft "-DVX_CFG_CP_LLC_CLIENT=0 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1" $A
$R x_nocp_il "-DVX_CFG_CP_LLC_CLIENT=0 -DVX_CFG_CHIPLET_MEMORY=1" $A
# the bank DRAM backend, one instance per partition
RUN_ENV="VORTEX_DRAM_MODEL=bank" $R x_bankdram_il "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32" $A
# console output through a compacted partition address
$R x_printf_il_c4 "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32" --app=printf --clusters=4 --l2cache --l3cache
$R x_printf_hub_c4 "-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32" --app=printf --clusters=4 --l2cache --l3cache
echo FINAL_DONE
