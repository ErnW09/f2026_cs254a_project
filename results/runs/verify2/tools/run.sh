#!/usr/bin/env bash
# usage: [RUN_ENV="VAR=val ..."] [TRACE=1] run.sh <name> "<CONFIGS>" <blackbox args...>
# Runs one blackbox job from the worktree build dir, writes logs/verify2/<name>.log,
# prints a one-line summary. With TRACE=1 moves run.log to logs/verify2/trace_<name>.log.
set -u
WT=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory
name=$1; shift
cfg=$1; shift
args=$(printf "%q " "$@")
envs=${RUN_ENV:-}
log=$WT/logs/verify2/$name.log
cd /home/ernwang/coursework/cs254a/project
{
  echo "### ENV='$envs' CONFIGS='$cfg' blackbox $args"
  ./container.sh exec "cd .claude/worktrees/numa-memory/vortex/build && $envs CONFIGS='$cfg' ./ci/blackbox.sh --driver=simx $args"
} > "$log" 2>&1
rc=$?
if [ "${TRACE:-0}" = 1 ]; then mv "$WT/vortex/build/run.log" "$WT/logs/verify2/trace_$name.log"; fi
python3 -I "$WT/logs/verify/tools/summ.py" "$log"
exit $rc
