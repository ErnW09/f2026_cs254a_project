#!/usr/bin/env bash
# 4 clusters x 4 cores, n=64, link 20/32: hub vs per-chiplet interleaved vs first touch.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
BASE="-DVX_CFG_L2_SIZE=262144 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
ARGS="--app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
for d in 0 1 2; do
  $R tbl_hub_d$d "$BASE -DVX_CFG_CHIPLET_DISPATCH=$d" $ARGS
  [ $d = 0 ] || $R tbl_il_d$d "$BASE -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_CHIPLET_MEMORY=1" $ARGS
  $R tbl_ft_d$d "$BASE -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1" $ARGS
done
# one hop instead of two
$R shp_ft_d1_hop1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_MEM_REMOTE_HOPS=1" $ARGS
$R shp_il_d0_hop1 "$BASE -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_REMOTE_HOPS=1" $ARGS
# link off: per-chiplet against the hub gate's 153339 (d0) / 154016 (d1) / 149879 (d2)
NL="-DVX_CFG_L2_SIZE=262144"
$R shp_nolink_il_d0 "$NL -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_CHIPLET_MEMORY=1" $ARGS
$R shp_nolink_ft_d1 "$NL -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1" $ARGS
echo TABLE_DONE
