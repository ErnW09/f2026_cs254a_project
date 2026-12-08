#!/usr/bin/env bash
# Unsupported per-chiplet combinations must fail to build with a clear message.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/numa/tools/run.sh
$R sa_no_l3 "-DVX_CFG_CHIPLET_MEMORY=1" --app=sgemm --clusters=2 --l2cache --args=-n16
$R sa_vm "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_VM_ENABLE" --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16
$R sa_c3_l3size "-DVX_CFG_CHIPLET_MEMORY=1" --app=sgemm --clusters=3 --l2cache --l3cache --args=-n16
$R sa_page32 "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PAGE_SIZE=32" --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16
$R sa_hops0 "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_REMOTE_HOPS=0" --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16
echo ASSERTS_DONE
