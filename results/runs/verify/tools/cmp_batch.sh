#!/usr/bin/env bash
# Output comparison against the hub build, and the multi-threaded executor.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
R=$T/run2.sh
C="--l2cache --l3cache --clusters=4 --cores=2"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FTX="$CM -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
for app in printf demo io_addr; do
  $R cmp_hub_$app "" --app=$app $C
  $R cmp_ft_$app "$FTX" --app=$app $C
done
# serial vs 4 host threads, same configuration
MTC="-DVX_CFG_L2_SIZE=262144 $CM -DVX_CFG_MEM_PLACEMENT=0 -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
$R mt_serial_il_d2 "$MTC" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n64
$R mt_mt4_il_d2 "$MTC -DSIMX_MT=4" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n64
MTF="-DVX_CFG_L2_SIZE=262144 $CM -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_PAGE_SIZE=128 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
$R mt_serial_ft_d0 "$MTF" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n64
$R mt_mt4_ft_d0 "$MTF -DSIMX_MT=4" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n64
# larger problems: n=128, and a long chain at n=64
B="-DVX_CFG_L2_SIZE=262144 $CM"
$R big_ft_d0_p128_nl_n128 "$B -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_PAGE_SIZE=128" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n128
$R big_il_d1_p64_bw_n128 "$B -DVX_CFG_MEM_PLACEMENT=0 -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_DATA_LINK_BW=8" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 --args=-n128
$R big_ft_d2_h1_c6_n64 "$B -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32" --app=sgemm_chain --l2cache --l3cache --clusters=4 --cores=4 "--args=-n64 -c6"
echo CMP_BATCH_DONE
