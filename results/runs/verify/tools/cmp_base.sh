#!/usr/bin/env bash
# Compare program output (minus build noise and timing) of my hub runs with
# the base-commit logs.
B=/home/ernwang/coursework/cs254a/project/logs/sgemm_chain
V=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify
filt() {
  awk "/^sgemm/{p=1} p" "$1" | grep -v "Elapsed\|^make" | sed "s,/work/[^ ]*,,g"
}
while read -r base mine; do
  [ -z "$base" ] && continue
  nb=$(filt "$B/$base.log" | wc -l)
  nm=$(filt "$V/$mine.log" | wc -l)
  nd=$(diff <(filt "$B/$base.log") <(filt "$V/$mine.log") | grep -c '^[<>]')
  np=$(grep -c "LAUNCH\|DATALINK\|PERF" "$V/$mine.log")
  echo "== $base vs $mine: base=$nb lines, mine=$nm lines, differing=$nd, LAUNCH/DATALINK/PERF lines=$np"
  diff <(filt "$B/$base.log") <(filt "$V/$mine.log") | head -${SHOW:-6}
done <<EOF
perf1_c4x8_stock_link hub_perf1_c4x8_link_d0
perf4_c4x8_mode2_link hub_perf4_c4x8_link_d2
perf5_c4x8_mode1_link hub_perf5_c4x8_link_d1
c4x8_stock_link hub_c4x8_link_d0
c4x8_mode1_link hub_c4x8_link_d1
c4x8_mode2_link hub_c4x8_link_d2
c2_stock hub_chain_c2
c2_stock_link hub_chain_c2_link
stock_check_sgemm_c2 hub_sgemm_c2
EOF
