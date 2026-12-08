#!/usr/bin/env bash
# VX_CFG_MEM_CODE_LOCAL=1 (default): measurements and functional coverage.
R=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/tiefix/tools/run.sh
C="--l2cache --l3cache"
L="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
IL="$CM -DVX_CFG_MEM_PLACEMENT=0"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
C4="-DVX_CFG_L2_SIZE=262144"
C2="-DVX_CFG_L2_SIZE=524288"
P64="-DVX_CFG_MEM_PAGE_SIZE=64"
D() { echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; }
S() { echo "-DVX_CFG_MEM_TIE_SEED=$1"; }
A44="--app=sgemm_chain --clusters=4 --cores=4 $C"
A24="--app=sgemm_chain --clusters=2 --cores=4 $C"

# measurements, 4x4 n=64
for d in 0 1 2; do
  $R cl_il_c4x4_lk_d$d "$C4 $IL $L $(D $d)" $A44 --args=-n64
done
for d in 0 1 2; do
  for s in 0 1 2 3; do
    $R cl_ft_c4x4_lk_d${d}_s$s "$C4 $FT $L $(D $d) $(S $s)" $A44 --args=-n64
  done
done
for s in 0 1 2 3; do
  $R cl_ft_c4x4_nl_d1_s$s "$C4 $FT $(D 1) $(S $s)" $A44 --args=-n64
done
$R cl_ft_c4x4_lk_h1_d1_s0 "$C4 $FT $L -DVX_CFG_MEM_REMOTE_HOPS=1 $(D 1) $(S 0)" $A44 --args=-n64

# measurements, 2x4 n=32
for d in 0 1 2; do
  $R cl_il_c2x4_lk_d$d "$C2 $IL $L $(D $d)" $A24 --args=-n32
  $R cl_ft_c2x4_lk_d${d}_s0 "$C2 $FT $L $(D $d) $(S 0)" $A24 --args=-n32
done
for s in 1 2 3; do
  $R cl_ft_c2x4_lk_d1_s$s "$C2 $FT $L $(D 1) $(S $s)" $A24 --args=-n32
done

# coverage: link off at 2 clusters, 64-byte pages, n=128, longer chain
$R cl_ft_c2x4_nl_d0_s2 "$C2 $FT $(D 0) $(S 2)" $A24 --args=-n32
$R cl_il_c2x4_nl_d2 "$C2 $IL $(D 2)" $A24 --args=-n32
$R cl_ft_c4x4_lk_p64_d0_s1 "$C4 $FT $L $P64 $(D 0) $(S 1)" $A44 --args=-n64
$R cl_ft_c4x4_nl_p64_d2_s2 "$C4 $FT $P64 $(D 2) $(S 2)" $A44 --args=-n64
$R cl_il_c4x4_lk_p64_d1 "$C4 $IL $L $P64 $(D 1)" $A44 --args=-n64
$R cl_ft_c2x4_lk_p64_d1_s3 "$C2 $FT $L $P64 $(D 1) $(S 3)" $A24 --args=-n32
$R cl_ft_c4x4_lk_n128_d1_s1 "$C4 $FT $L $(D 1) $(S 1)" $A44 --args=-n128
$R cl_ft_c4x4_lk_c6_d0_s2 "$C4 $FT $L $(D 0) $(S 2)" $A44 "--args=-n64 -c6"

# fence_mp, flush_coherence, amo: the reviewer's configs A and C
A="-DVX_CFG_EXT_A_ENABLE"
for tag in A C; do
  case $tag in
    A) cfg="$FT $(D 0) $P64 -DVX_CFG_MEM_REMOTE_HOPS=1 $L $A $(S 1)"; cl="--clusters=4 --cores=2" ;;
    C) cfg="$FT $(D 1) $L $A $(S 2)"; cl="--clusters=2 --cores=2" ;;
  esac
  $R clfn${tag}_fence_mp_m0 "$cfg" --app=fence_mp $cl $C --args=-m0
  $R clfn${tag}_fence_mp_m1 "$cfg" --app=fence_mp $cl $C --args=-m1
  $R clfn${tag}_fence_mp_m2 "$cfg" --app=fence_mp $cl $C --args=-m2
  $R clfn${tag}_flush_coh "$cfg" --app=flush_coherence $cl $C
  $R clfn${tag}_flush_coh_c "$cfg" --app=flush_coherence $cl $C --args=-c
  $R clfn${tag}_flush_coh_b "$cfg" --app=flush_coherence $cl $C --args=-b8
  $R clfn${tag}_amo "$cfg" --app=amo $cl $C
done

# determinism
$R cl_ft_c4x4_lk_d0_s0_rerun "$C4 $FT $L $(D 0) $(S 0)" $A44 --args=-n64
$R cl_ft_c4x4_lk_d2_s1_mt4 "$C4 $FT $L $(D 2) $(S 1) -DSIMX_MT=4" $A44 --args=-n64
echo CL_FT_DONE
