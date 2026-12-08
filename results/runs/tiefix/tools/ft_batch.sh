#!/usr/bin/env bash
# First-touch sensitivity (dispatch x seed) and functional coverage.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/tiefix/tools/run.sh
C="--l2cache --l3cache"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
C4="-DVX_CFG_L2_SIZE=262144"
C2="-DVX_CFG_L2_SIZE=524288"
P64="-DVX_CFG_MEM_PAGE_SIZE=64"
D() { echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; }
S() { echo "-DVX_CFG_MEM_TIE_SEED=$1"; }

# sensitivity: 4x4 n=64, link on, dispatch x seed; link off, dispatch 1
for d in 0 1 2; do
  for s in 0 1 2 3; do
    $R ft_c4x4_lk_d${d}_s$s "$C4 $FT $L $(D $d) $(S $s)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
  done
done
for s in 0 1 2 3; do
  $R ft_c4x4_nl_d1_s$s "$C4 $FT $(D 1) $(S $s)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
done

# coverage: 2 clusters, n=32, link on and off
for d in 0 1 2; do
  $R ft_c2x4_lk_d${d}_s$d "$C2 $FT $L $(D $d) $(S $d)" --app=sgemm_chain --clusters=2 --cores=4 $C --args=-n32
  $R ft_c2x4_nl_d${d}_s$((d + 1)) "$C2 $FT $(D $d) $(S $((d + 1)))" --app=sgemm_chain --clusters=2 --cores=4 $C --args=-n32
done
# 64-byte pages
$R ft_c4x4_lk_p64_d0_s0 "$C4 $FT $L $P64 $(D 0) $(S 0)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
$R ft_c4x4_lk_p64_d1_s1 "$C4 $FT $L $P64 $(D 1) $(S 1)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
$R ft_c4x4_nl_p64_d2_s2 "$C4 $FT $P64 $(D 2) $(S 2)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
$R ft_c2x4_nl_p64_d1_s3 "$C2 $FT $P64 $(D 1) $(S 3)" --app=sgemm_chain --clusters=2 --cores=4 $C --args=-n32
# n=128 and a longer chain
$R ft_c4x4_lk_n128_d1_s0 "$C4 $FT $L $(D 1) $(S 0)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n128
$R ft_c4x4_lk_c6_d2_s1 "$C4 $FT $L $(D 2) $(S 1)" --app=sgemm_chain --clusters=4 --cores=4 $C "--args=-n64 -c6"

# fence_mp, flush_coherence, amo: the reviewer's configs A (4x2, 64 B pages,
# 1 hop, central dispatch) and C (2x2, 4 KB pages, contiguous dispatch)
A="-DVX_CFG_EXT_A_ENABLE"
CA="$FT $(D 0) $P64 -DVX_CFG_MEM_REMOTE_HOPS=1 $L $A"
CC="$FT $(D 1) $L $A"
for tag in A C; do
  case $tag in
    A) cfg="$CA $(S 1)"; cl="--clusters=4 --cores=2" ;;
    C) cfg="$CC $(S 2)"; cl="--clusters=2 --cores=2" ;;
  esac
  $R fn${tag}_fence_mp_m0 "$cfg" --app=fence_mp $cl $C --args=-m0
  $R fn${tag}_fence_mp_m1 "$cfg" --app=fence_mp $cl $C --args=-m1
  $R fn${tag}_fence_mp_m2 "$cfg" --app=fence_mp $cl $C --args=-m2
  $R fn${tag}_flush_coh "$cfg" --app=flush_coherence $cl $C
  $R fn${tag}_flush_coh_c "$cfg" --app=flush_coherence $cl $C --args=-c
  $R fn${tag}_flush_coh_b "$cfg" --app=flush_coherence $cl $C --args=-b8
  $R fn${tag}_amo "$cfg" --app=amo $cl $C
done
# link off, 4 clusters, dispatch 2
cfg="$FT $(D 2) $A $(S 3)"
$R fnN_fence_mp_m1 "$cfg" --app=fence_mp --clusters=4 --cores=2 $C --args=-m1
$R fnN_flush_coh "$cfg" --app=flush_coherence --clusters=4 --cores=2 $C
$R fnN_amo "$cfg" --app=amo --clusters=4 --cores=2 $C

# determinism: a rerun, and the multi-threaded executor
$R ft_c4x4_lk_d0_s0_rerun "$C4 $FT $L $(D 0) $(S 0)" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
$R ft_c4x4_lk_d1_s2_mt4 "$C4 $FT $L $(D 1) $(S 2) -DSIMX_MT=4" --app=sgemm_chain --clusters=4 --cores=4 $C --args=-n64
echo FT_BATCH_DONE
