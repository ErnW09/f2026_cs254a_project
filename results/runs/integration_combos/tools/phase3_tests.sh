#!/usr/bin/env bash
# Phase 3 verification on the integration build (release).
P=/home/ernwang/coursework/cs254a/project
L=$P/logs/agents/agent-base
S=$P/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/shared
B=/work/vortex/.claude/worktrees/d1-d2-quirks/build
BASE=/work/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/agent-base/build
"$P/container.sh" exec "cd $B && ../configure --xlen=32 --tooldir=/opt/vortex-tools > /dev/null && make -s > /dev/null 2>&1; echo release_build=\$?" > $L/p3_build.out 2>&1
$S/accept.sh $B --new-link --log-dir=$L/p3_accept > $L/p3_accept.out 2>&1; echo exit=$? >> $L/p3_accept.out
bash $L/run_list.sh $B $L/list_refs.txt $L/p3_refs > $L/p3_refs.out 2>&1
bash $L/run_list.sh $B $L/list_combos.txt $L/p3_combos > $L/p3_combos.out 2>&1
bash $L/run_list.sh $B $L/list_appsA.txt $L/p3_apps > $L/p3_apps.out 2>&1
bash $L/run_list.sh $B $L/list_hex.txt $L/p3_hex > $L/p3_hex.out 2>&1
bash $L/run_list.sh $B $L/list_mono.txt $L/p3_mono > $L/p3_mono.out 2>&1
bash $L/run_list.sh $BASE $L/list_hexbase.txt $L/p3_hexbase > $L/p3_hexbase.out 2>&1
# leave the integration build as a release build of the default configuration
"$P/container.sh" exec "cd $B && make -s > /dev/null 2>&1; echo final_build=\$?" >> $L/p3_build.out 2>&1
echo P3DONE >> $L/p3_build.out
