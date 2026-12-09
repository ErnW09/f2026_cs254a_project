#!/usr/bin/env bash
# Write the dispatch tables of grouped_char and grouped_verify from the work
# the test will print, replayed on the host by scripts/grouped_gemm_gate.py
# (tools/check_work.py later checks every run's GGEMM_WORK line against it).
# The replayed work lines are kept in grouped_char/tools/work/.
#   grouped_char/tools/tables/oracle_s<k>.txt  LPT table from seed k (4 chiplets)
#   grouped_char/tools/tables/stale_s<k>.txt   LPT table from seed 2, 3, 1 for k = 1, 2, 3
#   grouped_char/tools/tables/ntile.txt        chiplet = N-tile % 4, no loads (any seed)
#   grouped_verify/tools/tables/<workload>_c<C>.txt  per workload, C = 1 or 2
# Usage: results/runs/grouped_char/tools/make_tables.sh   (from the project folder)
set -euo pipefail
G="python3 -I scripts/grouped_gemm_gate.py"
T="python3 -I scripts/map/grouped_table.py"
CT=results/runs/grouped_char/tools/tables
VT=results/runs/grouped_verify/tools/tables
W=results/runs/grouped_char/tools/work
mkdir -p "$W"
mkdir -p "$CT" "$VT"
for s in 1 2 3; do $G --emit-work $s > "$W/def_s$s.txt"; done
declare -A from=([1]=2 [2]=3 [3]=1)
for s in 1 2 3; do
  $T "$W/def_s$s.txt" -C 4 -o "$CT/oracle_s$s.txt"
  $T "$W/def_s${from[$s]}.txt" -C 4 -o "$CT/stale_s$s.txt"
done
# Load-oblivious: chiplet = N-tile % 4; the same table for every seed.
$T "$W/def_s1.txt" -C 4 --policy ntile -o "$CT/ntile.txt"
emit() { local name=$1; shift; $G "$@" > "$W/$name.txt"; }
emit w8s1   -e 8 -g 4 -t 4 -s 16 --emit-work 1
emit w8s2   -e 8 -g 4 -t 4 -s 16 --emit-work 2
emit w8s3   -e 8 -g 4 -t 4 -s 16 --emit-work 3
emit w8g1   -e 8 -g 1 -t 4 -s 16 --emit-work 4
emit w8g8a4 -e 8 -g 8 -t 2 -s 16 -a 4 --emit-work 5
cp "$W/def_s1.txt" "$W/defs1.txt"
cp "$W/def_s2.txt" "$W/defs2.txt"
for wl in w8s1 w8s2 w8s3 w8g1 w8g8a4 defs1 defs2; do
  for c in 1 2; do $T "$W/$wl.txt" -C $c -o "$VT/${wl}_c$c.txt"; done
done
