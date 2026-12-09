#!/usr/bin/env bash
# Write notes/summary.txt for each staged set (summ.sh over its raw logs).
set -euo pipefail
L=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d2
SH=/home/ernwang/coursework/cs254a/project/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/shared
for set in d2_invariant d2_static_vs_mode3 d2_sensitivity d2_first_touch d2_hub d2_split9 d2_regress; do
  labels=$(ls "$L/stage/$set" | sed 's/\.log$//')
  {
    echo "# summ.sh over this set's raw logs: chain cycles (sum of LAUNCH wall_cycles),"
    echo "# per launch, idle % = core_idle / (cores x wall), link reads (DATALINK req_rd),"
    echo "# CTAs and stolen per chiplet summed over launches, pages per chiplet after the last launch."
    # shellcheck disable=SC2086
    bash "$L/summ.sh" "$L/stage/$set" $labels
  } > "$SH/runs/$set/notes/summary.txt"
done
cat > "$SH/runs/d2_split9/notes/README.txt" <<'EOF'
n12_mode1_before ran on Vortex 5c0e100 (the tree before the balanced split;
it rounds the contiguous chunk up). The other four ran on the tree committed as
7f84a34. All five: sgemm_chain -n12, 4 clusters x 1 core, L2 and L3 on, link
off, default L2 size.
EOF
cat > "$SH/runs/d2_regress/notes/README.txt" <<'EOF'
Run by tools/regress.sh from a build dir (2 cores per cluster):
  regress.sh <log-dir> 2 2 ''      -> *_c2x2  (mode 3, defaults: contiguous, pool 25)
  regress.sh <log-dir> 4 2 ''      -> *_c4x2
  regress.sh <log-dir> 4 2 '-DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=100'
                                    -> b1p100_*_c4x2
cta_cluster runs with -g9 and -DVX_CFG_EXT_DXA_ENABLE. printf and fence leave
std::cout in hex, so their LAUNCH lines are hexadecimal (pool_pct=19 is 25).
Tree: 7f84a34.
EOF
echo done
