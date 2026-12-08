#!/usr/bin/env bash
# usage: run.sh <name> "<CONFIGS>" <blackbox args...>
set -u
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
name=$1; shift
cfg=$1; shift
cd "$WT"
./container.sh exec "cd .claude/worktrees/numa-memory/vortex/build && ${RUN_ENV:-} CONFIGS='$cfg' ./ci/blackbox.sh --driver=simx $*" > "logs/numa/$name.log" 2>&1
python3 -I "$WT/logs/numa/tools/summ.py" "logs/numa/$name.log"
