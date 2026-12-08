#!/usr/bin/env bash
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
BASE="-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
ARGS="--app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
# 1 cluster: first touch differs from hub only in how host uploads reach memory
C1="--app=sgemm_chain --clusters=1 --cores=4 --l2cache --l3cache --args=-n32"
$R c1_ft "$FT" $C1
$R c1_il "-DVX_CFG_CHIPLET_MEMORY=1" $C1
RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R c1_hub_noalloc "" $C1
RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R c1_ft_noalloc "$FT" $C1
# first-touch rows again, with rotating tie-break
for d in 0 1 2; do
  $R tbl_ft_d$d "$BASE -DVX_CFG_CHIPLET_DISPATCH=$d $FT" $ARGS
done
$R shp_ft_d1_hop1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=1 $FT -DVX_CFG_MEM_REMOTE_HOPS=1" $ARGS
$R shp_nolink_ft_d1 "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1 $FT" $ARGS
RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R shp_nolink_hub_d1_noalloc "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1" $ARGS
RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R shp_nolink_ft_d1_noalloc "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1 $FT" $ARGS
# n=128: a chiplet's band spans several pages
A128="--app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n128"
$R n128_hub_d1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=1" $A128
$R n128_il_d1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_CHIPLET_MEMORY=1" $A128
$R n128_ft_d1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=1 $FT" $A128
echo BATCH2_DONE
