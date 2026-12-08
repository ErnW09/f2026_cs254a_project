#!/usr/bin/env bash
# Debug-3 traces for latency (step 4) and placement order (5a).
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
T=$WT/logs/verify/tools
R=$T/run2.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1"
P64="-DVX_CFG_MEM_PAGE_SIZE=64"
LAT="-DVX_CFG_DATA_LINK_LATENCY=20"
C2="--clusters=2 --cores=1 --l2cache --l3cache"
run() {
  local name=$1; shift
  $R "$@"
  mv "$WT/vortex/build/run.log" "$WT/logs/verify/trace_$name.log"
}
run e4_hub_nl e4_hub_nl "" --app=sgemm $C2 --args=-n16 --debug=3
run e4_hub_lat20 e4_hub_lat20 "$LAT" --app=sgemm $C2 --args=-n16 --debug=3
run e4_il_nl e4_il_nl "$CM $P64" --app=sgemm $C2 --args=-n16 --debug=3
run e4_il_lat20_h1 e4_il_lat20_h1 "$CM $P64 $LAT -DVX_CFG_MEM_REMOTE_HOPS=1" --app=sgemm $C2 --args=-n16 --debug=3
run e4_il_lat20_h2 e4_il_lat20_h2 "$CM $P64 $LAT" --app=sgemm $C2 --args=-n16 --debug=3
C4="--clusters=4 --cores=4 --l2cache --l3cache"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
run p5a_ft_lk_d2 p5a_ft_lk_d2 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain $C4 "--args=-n32 -c1" --debug=3
run p5a_ft_lk_d0 p5a_ft_lk_d0 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain $C4 "--args=-n32 -c1" --debug=3
echo TRACE_BATCH_DONE
