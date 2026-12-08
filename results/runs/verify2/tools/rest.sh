#!/usr/bin/env bash
# Runs the remaining batches one after another.
V=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2
T=$V/tools
JOBS="t1 t2 t3 t4" $T/trace_batch.sh > $V/trace_batch_summary.txt 2>&1
$T/nolink_batch.sh > $V/nolink_batch_summary.txt 2>&1
$T/seed_batch.sh > $V/seed_batch_summary.txt 2>&1
$T/big_batch.sh > $V/big_batch_summary.txt 2>&1
echo REST_DONE > $V/rest_done.txt
