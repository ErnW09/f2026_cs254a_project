#!/usr/bin/env bash
# Gates for VX_CFG_MEM_CODE_LOCAL: hub unchanged, CODE_LOCAL=0 equals the committed state,
# one cluster matches hub.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/tiefix/tools/run.sh
C="--l2cache --l3cache"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
IL="$CM -DVX_CFG_MEM_PLACEMENT=0"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
C0="-DVX_CFG_MEM_CODE_LOCAL=0"
$R cl_hub_sgemm_c2 "" --app=sgemm --clusters=2 $C --args=-n16
$R cl_hub_chain_c2 "" --app=sgemm_chain --clusters=2 $C
$R cl_hub_chain_c2_link "$L" --app=sgemm_chain --clusters=2 $C
for d in 0 1 2; do
  $R cl_hub_c4x8_link_d$d "-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
done
for d in 0 1 2; do
  $R cl0_il_c4x4_d$d "-DVX_CFG_L2_SIZE=262144 $IL $C0 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
  $R cl0_il_c2x4_d$d "-DVX_CFG_L2_SIZE=524288 $IL $C0 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=2 --cores=4 $C --args=-n32
  $R cl0_il_c4x8_d$d "-DVX_CFG_L2_SIZE=262144 $IL $C0 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=8 $C --args=-n64
  $R cl0_ft_c4x4_d$d "-DVX_CFG_L2_SIZE=262144 $FT $C0 -DVX_CFG_CHIPLET_DISPATCH=$d $L" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
done
$R cl0_ft_c4x4_nl_d1 "-DVX_CFG_L2_SIZE=262144 $FT $C0 -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
# one cluster: per-chiplet memory against hub, link off
$R c1_hub "" --app=sgemm_chain --clusters=1 --cores=4 $C --args=-n32
$R c1_il "$IL" --app=sgemm_chain --clusters=1 --cores=4 $C --args=-n32
$R c1_ft "$FT" --app=sgemm_chain --clusters=1 --cores=4 $C --args=-n32
echo CL_GATE_DONE
