#!/usr/bin/env bash
# Debug-3 traces for the single-home audit with pages smaller than a line.
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
T=$WT/logs/verify/tools
R=$T/run2.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
run() {
  local name=$1; shift
  $R "$@"
  mv "$WT/vortex/build/run.log" "$WT/logs/verify/trace_$name.log"
}
run sh_ft_p64_chain sh_ft_p64_chain "$FT $LK -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain --clusters=4 --cores=2 --l2cache --l3cache "--args=-n16 -c2" --debug=3
run sh_ft_p64_fence_mp sh_ft_p64_fence_mp "$FT $LK -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_MEM_REMOTE_HOPS=1" --app=fence_mp --clusters=4 --cores=2 --l2cache --l3cache --args=-m0 --debug=3
run sh_ft_p128_flush sh_ft_p128_flush "$FT -DVX_CFG_MEM_PAGE_SIZE=128 -DVX_CFG_CHIPLET_DISPATCH=2" --app=flush_coherence --clusters=4 --cores=1 --l2cache --l3cache "--args=-n256 -r4" --debug=3
echo TRACE2_DONE
