#!/usr/bin/env bash
# usage: [RUN_ENV="VAR=val ..."] run2.sh <name> "<CONFIGS>" <blackbox args...>
# As run.sh, with optional environment for the host program.
set -u
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
name=$1; shift
cfg=$1; shift
args=$(printf "%q " "$@")
envs=${RUN_ENV:-}
log=$WT/logs/verify/$name.log
cd /home/ernwang/coursework/cs254a/project
{
  echo "### ENV='$envs' CONFIGS='$cfg' blackbox $args"
  ./container.sh exec "cd .claude/worktrees/numa-memory/vortex/build && $envs CONFIGS='$cfg' ./ci/blackbox.sh --driver=simx $args"
} > "$log" 2>&1
rc=$?
python3 -I "$WT/logs/verify/tools/summ.py" "$log"
exit $rc
