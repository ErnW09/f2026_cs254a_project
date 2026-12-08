#!/usr/bin/env bash
# Timing and model questions at 4 clusters x 4 cores, n=64 (total L2 1 MB).
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
R=$T/run2.sh
C="--l2cache --l3cache --clusters=4 --cores=4"
B="-DVX_CFG_L2_SIZE=262144"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
IL="$CM -DVX_CFG_MEM_PLACEMENT=0"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
APP="--app=sgemm_chain --args=-n64"
# 5b: hub / interleaved / first touch, dispatch 1, link on and off
for d in 1 2; do
  for m in hub il ft; do
    case $m in hub) mc="" ;; il) mc="$IL" ;; ft) mc="$FT" ;; esac
    $R t_${m}_lk_d$d "$B $mc $LK -DVX_CFG_CHIPLET_DISPATCH=$d" $C $APP
    $R t_${m}_nl_d$d "$B $mc -DVX_CFG_CHIPLET_DISPATCH=$d" $C $APP
  done
done
# 5b isolation: every upload writes around the LLC, so every mode starts cold
for m in hub il ft; do
  case $m in hub) mc="" ;; il) mc="$IL" ;; ft) mc="$FT" ;; esac
  RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R t_${m}_lk_d1_noalloc "$B $mc $LK -DVX_CFG_CHIPLET_DISPATCH=1" $C $APP
  RUN_ENV="VORTEX_CP_NO_ALLOC_MIN=0" $R t_${m}_nl_d1_noalloc "$B $mc -DVX_CFG_CHIPLET_DISPATCH=1" $C $APP
done
# 5a: first touch with central and interleaved dispatch, link on/off, 1 hop
for d in 0 2; do
  $R t_ft_lk_d${d}_pages "$B $FT $LK -DVX_CFG_CHIPLET_DISPATCH=$d" $C $APP
  $R t_ft_nl_d${d}_pages "$B $FT -DVX_CFG_CHIPLET_DISPATCH=$d" $C $APP
  $R t_ft_lkh1_d${d}_pages "$B $FT $LK -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_CHIPLET_DISPATCH=$d" $C $APP
done
# hub d0 link for MEMHOME-vs-DATALINK comparison
$R t_hub_lk_d0 "$B $LK -DVX_CFG_CHIPLET_DISPATCH=0" $C $APP
$R t_il_lk_d0 "$B $IL $LK -DVX_CFG_CHIPLET_DISPATCH=0" $C $APP
echo TIMING_BATCH_DONE
