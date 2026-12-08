#!/usr/bin/env bash
# Larger sgemm_chain runs and the multi-threaded executor check (CODE_LOCAL=1).
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
IL="$CM -DVX_CFG_MEM_PLACEMENT=0"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
C4="--clusters=4 --cores=4 --l2cache --l3cache"
C2="--clusters=2 --cores=4 --l2cache --l3cache"
L4="-DVX_CFG_L2_SIZE=262144"
L2="-DVX_CFG_L2_SIZE=524288"
$R big_ft_d1_n128_s1 "$L4 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_MEM_TIE_SEED=1" --app=sgemm_chain $C4 --args=-n128
$R big_il_d2_n128_bw_p64 "$L4 $IL -DVX_CFG_DATA_LINK_BW=8 -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain $C4 --args=-n128
$R big_ft_d0_c6_p64_h1_s2 "$L4 $FT $LK -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_TIE_SEED=2" --app=sgemm_chain $C4 "--args=-n64 -c6"
$R big_ft_d2_c6_c2_s3 "$L2 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_MEM_TIE_SEED=3" --app=sgemm_chain $C2 "--args=-n64 -c6"
$R big_ft_d1_c6_c3_nl_p128 "-DVX_CFG_L3_SIZE=1572864 $FT -DVX_CFG_MEM_PAGE_SIZE=128 -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=3 --cores=4 --l2cache --l3cache "--args=-n64 -c6"
for p in ft il; do
  pc="$FT"; [ $p = il ] && pc="$IL"
  cfg="$L4 $pc $LK -DVX_CFG_MEM_PAGE_SIZE=128 -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_TIE_SEED=1"
  $R mt_serial_$p "$cfg" --app=sgemm_chain $C4 --args=-n64
  $R mt_mt4_$p "$cfg -DSIMX_MT=4" --app=sgemm_chain $C4 --args=-n64
done
echo BIG_BATCH_DONE
