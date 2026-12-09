#!/usr/bin/env bash
# Usage: run.sh <build> <set> <label> <app> <clusters> <cores> <args> [CONFIGS...]
# Runs one blackbox run in the container (build dir relative to the worktree),
# log to logs/agents/agent-layers/<set>/<label>.log. Prints a summary line.
set -u
B=$1; SET=$2; LABEL=$3; APP=$4; CL=$5; CO=$6; ARGS=$7; shift 7
CFG="$*"
WT=/work/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/agent-layers
LOGD=/work/logs/agents/agent-layers/$SET
HLOGD=/home/ernwang/coursework/cs254a/project/logs/agents/agent-layers/$SET
mkdir -p "$HLOGD"
ARGFLAG=""
[ -n "$ARGS" ] && ARGFLAG="--args='$ARGS'"
/home/ernwang/coursework/cs254a/project/container.sh exec "cd $WT/$B && CONFIGS='$CFG' timeout 900 ./ci/blackbox.sh --driver=simx --app=$APP --clusters=$CL --cores=$CO --l2cache --l3cache $ARGFLAG > $LOGD/$LABEL.log 2>&1; echo \$? > $LOGD/$LABEL.rc" > /dev/null 2>&1
L=$HLOGD/$LABEL.log
rc=$(cat $HLOGD/$LABEL.rc 2>/dev/null)
walls=$(grep '^LAUNCH: wall' "$L" | sed 's/.*wall_cycles=\([0-9a-fx]*\).*/\1/' | tr '\n' ' ')
st=$(grep -q 'PASSED' "$L" && echo PASS || echo FAIL)
echo "$LABEL rc=$rc $st walls=[$walls]"
