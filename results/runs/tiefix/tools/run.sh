#!/usr/bin/env bash
# usage: [ENVV='SIMX_MT=4'] run.sh <name> "<CONFIGS>" <blackbox args...>
# Runs one blackbox job from the worktree build dir into logs/tiefix/<name>.log.
set -u
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
name=$1; shift
cfg=$1; shift
args=$(printf "%q " "$@")
log=$WT/logs/tiefix/$name.log
cd "$WT"
{
  echo "### ${ENVV:-} CONFIGS='$cfg' blackbox $args"
  ./container.sh exec "cd .claude/worktrees/numa-memory/vortex/build && ${ENVV:-} CONFIGS='$cfg' ./ci/blackbox.sh --driver=simx $args"
} > "$log" 2>&1
rc=$?
python3 -I "$WT/logs/verify/tools/summ.py" "$log"
exit $rc
