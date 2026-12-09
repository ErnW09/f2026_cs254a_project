#!/usr/bin/env bash
# Stage agent-d2's raw logs into one directory per run set, then strip each
# into shared/runs/<set>/ with the staged strip_log.py, and copy specs/tools.
set -euo pipefail
L=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d2
SH=/home/ernwang/coursework/cs254a/project/vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/shared
STRIP=$SH/project-tooling/scripts/strip_log.py
S=$L/stage
rm -rf "$S"; mkdir -p "$S"
for set in d2_invariant d2_static_vs_mode3 d2_sensitivity d2_first_touch d2_hub d2_split9 d2_regress; do
  mkdir -p "$S/$set"
done
cp "$L"/inv/*.log "$S/d2_invariant/"
for f in c2x4_n32_hub_d3_b0_p0 c2x4_n32_hub_d3_b1_p0 c4x4_n64_hub_d3_b0_p0 c4x4_n64_hub_d3_b1_p0 \
         c4x8_n64_hub_d3_b0_p0 c4x8_n64_hub_d3_b1_p0; do
  cp "$L/m3/$f.log" "$S/d2_static_vs_mode3/"
done
cp "$L"/x/c4x8_n64_hub_d3_b0_p25.log "$L"/x/c4x8_n64_hub_d3_b1_p25.log "$S/d2_static_vs_mode3/"
cp "$L"/x/*_l19.log "$L"/x/*_l21.log "$S/d2_sensitivity/"
cp "$L"/m3/*pc_ft*.log "$L"/y/*.log "$L"/x/*cr1*.log "$L"/x/*kl16*.log "$L"/x/perf1_*.log "$S/d2_first_touch/"
for b in 0 1; do for p in 10 25 50 100; do
  cp "$L/m3/c4x4_n64_hub_d3_b${b}_p${p}.log" "$S/d2_hub/"
done; done
cp "$L"/n12_*.log "$S/d2_split9/"
cp "$L"/regress/*.log "$S/d2_regress/"
for f in "$L"/regress_b1p100/*.log; do cp "$f" "$S/d2_regress/b1p100_$(basename "$f")"; done

for set in d2_invariant d2_static_vs_mode3 d2_sensitivity d2_first_touch d2_hub d2_split9 d2_regress; do
  echo "== $set: $(ls "$S/$set" | wc -l) logs"
  rm -rf "${SH:?}/runs/$set"
  python3 "$STRIP" --dir "$S/$set" "$SH/runs/$set"
  mkdir -p "$SH/runs/$set/tools" "$SH/runs/$set/notes"
  cp "$L"/summ.sh "$L"/cmp_ref.sh "$SH/runs/$set/tools/"
done
echo old > "$SH/runs/d2_invariant/LINK_MEANING"
echo old > "$SH/runs/d2_static_vs_mode3/LINK_MEANING"
echo old > "$SH/runs/d2_sensitivity/LINK_MEANING"
echo old > "$SH/runs/d2_first_touch/LINK_MEANING"
echo old > "$SH/runs/d2_hub/LINK_MEANING"
cp "$L"/specs/inv_*.txt "$SH/runs/d2_invariant/tools/"
cp "$L"/inv_*.out "$L"/inv_*.csv "$SH/runs/d2_invariant/notes/"
cp "$L"/specs/m3_a.txt "$L"/specs/x_b.txt "$SH/runs/d2_static_vs_mode3/tools/"
cp "$L"/m3_a.out "$L"/m3_a.csv "$L"/x_b.out "$L"/x_b.csv "$SH/runs/d2_static_vs_mode3/notes/"
cp "$L"/specs/x_a.txt "$L"/specs/x_b.txt "$SH/runs/d2_sensitivity/tools/"
cp "$L"/x_a.out "$L"/x_a.csv "$L"/x_b.out "$L"/x_b.csv "$SH/runs/d2_sensitivity/notes/"
cp "$L"/specs/m3_b.txt "$L"/specs/m3_c.txt "$L"/specs/m3_d.txt "$L"/specs/x_c.txt "$L"/specs/x_d.txt "$L"/specs/y_*.txt "$SH/runs/d2_first_touch/tools/"
cp "$L"/m3_[bcd].out "$L"/m3_[bcd].csv "$L"/x_[cd].out "$L"/x_[cd].csv "$L"/y_*.out "$L"/y_*.csv "$SH/runs/d2_first_touch/notes/"
cp "$L"/specs/m3_a.txt "$L"/specs/m3_b.txt "$L"/specs/m3_c.txt "$SH/runs/d2_hub/tools/"
cp "$L"/m3_[abc].out "$L"/m3_[abc].csv "$SH/runs/d2_hub/notes/"
cp "$L"/regress.sh "$SH/runs/d2_regress/tools/"
cp "$L"/regress_c2.out "$L"/regress_c4.out "$SH/runs/d2_regress/notes/"
echo done
