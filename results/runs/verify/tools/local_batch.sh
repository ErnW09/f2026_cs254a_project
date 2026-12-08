#!/usr/bin/env bash
# Local-access timing: at 1 cluster every access is local, so per-chiplet
# memory must match the hub build cycle for cycle (link off and on).
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
R=$T/run.sh
C="--l2cache --l3cache"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
for tag in hub il ft; do
  case $tag in
    hub) cfg="" ;;
    il)  cfg="$CM -DVX_CFG_MEM_PLACEMENT=0" ;;
    ft)  cfg="$CM -DVX_CFG_MEM_PLACEMENT=1" ;;
  esac
  for link in nolink link; do
    lc=""; [ $link = link ] && lc="$L"
    $R loc_${tag}_${link}_c1x4_sgemm64 "$cfg $lc" --app=sgemm --clusters=1 --cores=4 $C --args=-n64
    $R loc_${tag}_${link}_c1x4_vecadd "$cfg $lc" --app=vecadd --clusters=1 --cores=4 $C
    $R loc_${tag}_${link}_c1x4_mstress "$cfg $lc" --app=mstress --clusters=1 --cores=4 $C
    $R loc_${tag}_${link}_c1x2_chain "$cfg $lc" --app=sgemm_chain --clusters=1 --cores=2 $C --args=-n32
  done
done
echo LOCAL_BATCH_DONE
