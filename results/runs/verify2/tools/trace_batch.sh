#!/usr/bin/env bash
# Debug-3 traces on 5c0e100 (CODE_LOCAL=1): single-home audits, direct-path timing,
# placement order. Traces are cut down to the memory-side objects.
V=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2
T=$V/tools
R=$T/run.sh
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
C="--l2cache --l3cache"
cut() {
  grep -E "mem-router|mem-return|l3cache|dram|l2cache|cp-llc|^LAUNCH|^MEMHOME|^DATALINK|PASSED|FAIL" "$V/trace_$1.log" > "$V/trace_$1.cut" && mv "$V/trace_$1.cut" "$V/trace_$1.log"
}
for job in ${JOBS:-t1 t2 t3 t4}; do
  case $job in
    t1) TRACE=1 $R t1_ft_c4x4_d0_n64c1 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=0" --app=sgemm_chain --clusters=4 --cores=4 $C "--args=-n64 -c1" --debug=3; cut t1_ft_c4x4_d0_n64c1 ;;
    t2) TRACE=1 $R t2_ft_p64_fence_mp "$FT $LK -DVX_CFG_MEM_PAGE_SIZE=64 -DVX_CFG_MEM_REMOTE_HOPS=1 -DVX_CFG_CHIPLET_DISPATCH=0" --app=fence_mp --clusters=4 --cores=2 $C --args=-m1 --debug=3; cut t2_ft_p64_fence_mp ;;
    t3) TRACE=1 $R t3_ft_p128_flush_c "$FT $LK -DVX_CFG_MEM_PAGE_SIZE=128 -DVX_CFG_MEM_TIE_SEED=2 -DVX_CFG_CHIPLET_DISPATCH=1" --app=flush_coherence --clusters=2 --cores=2 $C --args=-c --debug=3; cut t3_ft_p128_flush_c ;;
    t4) TRACE=1 $R t4_ft_printf "$FT $LK -DVX_CFG_CHIPLET_DISPATCH=2" --app=printf --clusters=4 --cores=1 $C --debug=3; cut t4_ft_printf ;;
    t5) TRACE=1 $R t5_ft_c4x4_d1_n64c1 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=1" --app=sgemm_chain --clusters=4 --cores=4 $C "--args=-n64 -c1" --debug=3; cut t5_ft_c4x4_d1_n64c1 ;;
    t6) TRACE=1 $R t6_ft_c4x4_d2_n64c1 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=2" --app=sgemm_chain --clusters=4 --cores=4 $C "--args=-n64 -c1" --debug=3; cut t6_ft_c4x4_d2_n64c1 ;;
    t7) TRACE=1 $R t7_ft_c4x4_d0_n64c1_s1 "-DVX_CFG_L2_SIZE=262144 $FT $LK -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_MEM_TIE_SEED=1" --app=sgemm_chain --clusters=4 --cores=4 $C "--args=-n64 -c1" --debug=3; cut t7_ft_c4x4_d0_n64c1_s1 ;;
    t8) TRACE=1 $R t8_ft_amo_s0 "$FT $LK -DVX_CFG_EXT_A_ENABLE -DVX_CFG_CHIPLET_DISPATCH=2" --app=amo --clusters=4 --cores=1 $C "--args=-s0 -e1 -n4" --debug=3; cut t8_ft_amo_s0 ;;
    t9) TRACE=1 $R t9_ft_amo_lrsc "$FT $LK -DVX_CFG_EXT_A_ENABLE -DVX_CFG_CHIPLET_DISPATCH=2" --app=amo --clusters=4 --cores=1 $C "--args=-t lrsc_counter -n4" --debug=3; cut t9_ft_amo_lrsc ;;
  esac
done
echo TRACE_BATCH_DONE
