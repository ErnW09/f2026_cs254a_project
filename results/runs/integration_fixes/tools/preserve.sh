#!/usr/bin/env bash
# Preserve the integration-build runs as results/runs-style sets.
set -euo pipefail
L=/home/ernwang/coursework/cs254a/project/logs/agents/agent-base
SH=/home/ernwang/coursework/cs254a/project/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/shared
STRIP=$SH/project-tooling/scripts/strip_log.py
R=$L/preserve_raw
OUT=$SH/runs
mkdir -p "$R" "$OUT"

stage() {   # stage <set> <src files...>
  local set=$1; shift
  mkdir -p "$R/$set"
  cp -p "$@" "$R/$set/"
}

stage integration_accept $L/p3_accept/*.log
stage integration_refs   $L/p3_refs/*.log
stage integration_combos $L/p3_combos/*.log
stage integration_apps   $L/p3_apps/*.log $L/merged_apps/a_*_B_*.log $L/merged_apps/a_*_C_*.log
stage integration_fixes  $L/p3_hex/*.log $L/p3_mono/*.log $L/vmfault_kb.log
mkdir -p "$R/integration_fixes"
for f in $L/dbg/*.log; do cp -p "$f" "$R/integration_fixes/dbg_$(basename "$f")"; done
cp -p $L/dbg_4x2_m1.log "$R/integration_fixes/p2abort_dbg_4x2_m1.log"
cp -p $L/dbg_4x2_m1_run.log "$R/integration_fixes/dbg_4x2_m1_run.log"
stage integration_fixes_base $L/p3_hexbase/*.log

for s in integration_accept integration_refs integration_combos integration_apps \
         integration_fixes integration_fixes_base; do
  python3 "$STRIP" --dir "$R/$s" "$OUT/$s" --exclude '*_run.log'
done
