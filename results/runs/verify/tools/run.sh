#!/usr/bin/env bash
# usage: run.sh <name> "<CONFIGS>" <blackbox args...>
# Runs one blackbox job in the container from the worktree build dir and
# writes logs/verify/<name>.log; prints a one-line summary.
set -u
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
name=$1; shift
cfg=$1; shift
args=$(printf "%q " "$@")
log=$WT/logs/verify/$name.log
cd /home/ernwang/coursework/cs254a/project
{
  echo "### CONFIGS='$cfg' blackbox $args"
  ./container.sh exec "cd .claude/worktrees/numa-memory/vortex/build && CONFIGS='$cfg' ./ci/blackbox.sh --driver=simx $args"
} > "$log" 2>&1
rc=$?
python3 -I "$WT/logs/verify/tools/summ.py" "$log"
exit $rc
