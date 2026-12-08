#!/usr/bin/env bash
# Per-chiplet memory functional matrix.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
PC="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$PC -DVX_CFG_MEM_PLACEMENT=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
L3="--l2cache --l3cache"
# lane service order must not move interleaved results: same as pc_c4x4_n64_link_il_d0 (183982)
$R tbl_il_d0 "-DVX_CFG_L2_SIZE=262144 $PC $LK" --app=sgemm_chain --clusters=4 --cores=4 $L3 --args=-n64
# sgemm_chain: sizes, chain length, cluster/core counts, dispatch, placement, link, hops, page size
$R fn_chain_c2x1_n16_il "$PC" --app=sgemm_chain --clusters=2 $L3
$R fn_chain_c2x4_n32_ft_d1_lk "-DVX_CFG_L2_SIZE=524288 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=2 --cores=4 $L3 --args=-n32
$R fn_chain_c4x8_n64_ft_d2 "-DVX_CFG_L2_SIZE=262144 $FT -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain --clusters=4 --cores=8 $L3 --args=-n64
$R fn_chain_c4x1_n16_il_hop1_lk "$PC $LK -DVX_CFG_MEM_REMOTE_HOPS=1" --app=sgemm_chain --clusters=4 --cores=1 $L3 --args=-n16
$R fn_chain_c4x4_n128_ft_d1_lk "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=4 --cores=4 $L3 --args=-n128
$R fn_chain_c4x4_n64c6_il_d2_lk "-DVX_CFG_L2_SIZE=262144 $PC $LK -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain --clusters=4 --cores=4 $L3 "--args='-n64 -c6'"
$R fn_chain_c4x4_n64_il_pg64_d1_lk "-DVX_CFG_L2_SIZE=262144 $PC $LK -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_PAGE_SIZE=64" --app=sgemm_chain --clusters=4 --cores=4 $L3 --args=-n64
$R fn_chain_c4x4_n64_ft_pg256_d0_lk "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_MEM_PAGE_SIZE=256" --app=sgemm_chain --clusters=4 --cores=4 $L3 --args=-n64
$R fn_chain_c4x4_n64_ft_pg64k_d1_lk "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_PAGE_SIZE=65536" --app=sgemm_chain --clusters=4 --cores=4 $L3 --args=-n64
$R fn_chain_c3x2_n32_il_d2_lk "-DVX_CFG_L3_SIZE=1572864 $PC $LK -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain --clusters=3 --cores=2 $L3 --args=-n32
$R fn_chain_c3x2_n32_ft_d1 "-DVX_CFG_L3_SIZE=1572864 $FT -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=3 --cores=2 $L3 --args=-n32
$R fn_chain_c1x1_n16_ft_lk "$FT $LK" --app=sgemm_chain --clusters=1 --cores=1 $L3 --args=-n16
$R fn_chain_c2x2_n32_il_bwonly "$PC -DVX_CFG_DATA_LINK_BW=32" --app=sgemm_chain --clusters=2 --cores=2 $L3 --args=-n32
# other apps
$R fn_sgemm_c2_n16_il_lk "$PC $LK" --app=sgemm --clusters=2 $L3 --args=-n16
$R fn_sgemm_c4x2_n32_ft_d1_lk "$FT $LK -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm --clusters=4 --cores=2 $L3 --args=-n32
$R fn_demo_c2_ft_lk "$FT $LK" --app=demo --clusters=2 $L3
$R fn_demo_c4x2_il "$PC" --app=demo --clusters=4 --cores=2 $L3
# fences, barriers, kernel-boundary coherence, atomics, IO
$R fn_fence_mp_c2x2_ft_lk "$FT $LK" --app=fence_mp --clusters=2 --cores=2 $L3
$R fn_fence_mp_c2x2_il "$PC" --app=fence_mp --clusters=2 --cores=2 $L3
$R fn_flush_coh_c2x2_ft_lk "$FT $LK" --app=flush_coherence --clusters=2 --cores=2 $L3
$R fn_flush_coh_chain_c2x2_il_lk "$PC $LK" --app=flush_coherence --clusters=2 --cores=2 $L3 "--args='-n2048 -r16 -c'"
$R fn_async_gbar_c2x2_ft_lk "$FT $LK" --app=async_gbarrier --clusters=2 --cores=2 $L3
$R fn_gbar_phase_c2x2_il "$PC" --app=gbar_phase --clusters=2 --cores=2 $L3
$R fn_amo_c2x2_ft_lk "-DVX_CFG_EXT_A_ENABLE $FT $LK" --app=amo --clusters=2 --cores=2 $L3 --args=-n8
$R fn_amo_c4x2_il "-DVX_CFG_EXT_A_ENABLE $PC" --app=amo --clusters=4 --cores=2 $L3 --args=-n8
$R fn_printf_c2_ft_lk "$FT $LK" --app=printf --clusters=2 $L3
$R fn_io_addr_c2_il "$PC" --app=io_addr --clusters=2 $L3
$R fn_lazy_fetch_c2_ft "$FT" --app=lazy_fetch --clusters=2 $L3
$R fn_multikernel_c2_ft_lk "$FT $LK" --app=multikernel --clusters=2 $L3
echo FUNCTIONAL_DONE
