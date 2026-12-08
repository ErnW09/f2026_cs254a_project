#!/usr/bin/env bash
# L3 (class 6) and memory (class 7) counters: hub against per-chiplet.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
A="--app=sgemm_chain --clusters=2 --cores=2 --l2cache --l3cache --args=-n32"
for p in 6 7; do
  $R perf${p}_hub "" $A --perf=$p
  $R perf${p}_il "-DVX_CFG_CHIPLET_MEMORY=1" $A --perf=$p
  $R perf${p}_ft "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1" $A --perf=$p
done
echo PERF_DONE
