#!/usr/bin/env bash
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
$R b3_demo_hub_lk "$LK" --app=demo --clusters=2 --l2cache --l3cache
$R b3_demo_ft_lk "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 $LK" --app=demo --clusters=2 --l2cache --l3cache
$R b3_amo_hub_c4x2 "-DVX_CFG_EXT_A_ENABLE" --app=amo --clusters=4 --cores=2 --l2cache --l3cache --args=-n8
/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/perf.sh
# one remote crossing, traced: per-chiplet interleaved, 2 clusters, link 20/32, one hop and two hops
for h in 1 2; do
  $R b3_trace_hop$h "-DVX_CFG_CHIPLET_MEMORY=1 $LK -DVX_CFG_MEM_REMOTE_HOPS=$h" --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16 --debug=3 --log=/work/.claude/worktrees/numa-memory/logs/numa/trace_hop$h.log
done
echo BATCH3_DONE
