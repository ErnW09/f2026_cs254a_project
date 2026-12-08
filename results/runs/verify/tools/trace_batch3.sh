#!/usr/bin/env bash
# 5a: first-touch placement order with the link off (no remote-latency lead).
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
T=$WT/logs/verify/tools
R=$T/run2.sh
FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
C4="--clusters=4 --cores=4 --l2cache --l3cache"
run() {
  local name=$1; shift
  $R "$@"
  mv "$WT/vortex/build/run.log" "$WT/logs/verify/trace_$name.log"
}
run p5a_ft_nl_d2 p5a_ft_nl_d2 "-DVX_CFG_L2_SIZE=262144 $FT -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain $C4 "--args=-n32 -c1" --debug=3
run p5a_ft_nl_d0 p5a_ft_nl_d0 "-DVX_CFG_L2_SIZE=262144 $FT -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain $C4 "--args=-n32 -c1" --debug=3
echo TRACE3_DONE
