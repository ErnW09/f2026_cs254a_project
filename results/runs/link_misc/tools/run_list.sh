#!/usr/bin/env bash
# usage: run_list.sh <build dir name under the agent-link worktree> <list file> <log dir>
# list lines: label|blackbox args|CONFIGS   (blank and # lines ignored)
build=/work/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/agent-link/$1
list=$2
logdir=$3
mkdir -p "$logdir"
while IFS='|' read -r label args configs; do
  [[ -z "$label" || "$label" == \#* ]] && continue
  echo "### CONFIGS='$configs' blackbox $args" > "$logdir/$label.log"
  /home/ernwang/coursework/cs254a/project/container.sh exec \
    "cd $build && CONFIGS='$configs' ./ci/blackbox.sh --driver=simx $args" >> "$logdir/$label.log" 2>&1 < /dev/null
  echo "$label: $(grep -c '^PASSED' "$logdir/$label.log") passed, wall=$(grep '^LAUNCH: wall' "$logdir/$label.log" | sed 's/.*wall_cycles=\([0-9]*\),.*/\1/' | paste -sd/)"
done < "$list"
