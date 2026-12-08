#!/usr/bin/env bash
# Functional stress of 5c0e100 with defaults (CODE_LOCAL=1): every run must pass.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify2/tools
R=$T/run.sh
C="--l2cache --l3cache"
CM="-DVX_CFG_CHIPLET_MEMORY=1"
FT="$CM -DVX_CFG_MEM_PLACEMENT=1"
IL="$CM -DVX_CFG_MEM_PLACEMENT=0"
LK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
BW="-DVX_CFG_DATA_LINK_BW=8"
H1="-DVX_CFG_MEM_REMOTE_HOPS=1"
P64="-DVX_CFG_MEM_PAGE_SIZE=64"
P128="-DVX_CFG_MEM_PAGE_SIZE=128"
C3="-DVX_CFG_L3_SIZE=1572864"
A="-DVX_CFG_EXT_A_ENABLE"
S() { echo "-DVX_CFG_MEM_TIE_SEED=$1"; }
D() { echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; }

declare -A CFG CL
CFG[A]="$FT $(D 0) $P64 $H1 $LK $A $(S 0)";        CL[A]="--clusters=4 --cores=2"
CFG[B]="$IL $(D 2) $P128 $BW $C3 $A $(S 1)";       CL[B]="--clusters=3 --cores=2"
CFG[C]="$FT $(D 1) $LK $A $(S 2)";                 CL[C]="--clusters=2 --cores=2"
CFG[D]="$FT $(D 2) $P128 $A $(S 3)";               CL[D]="--clusters=4 --cores=2"
CFG[E]="$IL $(D 0) $P64 $H1 $LK $A $(S 3)";        CL[E]="--clusters=2 --cores=2"
CFG[F]="$FT $(D 1) $H1 $BW $C3 $A $(S 1)";         CL[F]="--clusters=3 --cores=2"

for tag in ${TAGS:-A B C D E F}; do
  cfg="${CFG[$tag]}"; cl="${CL[$tag]}"
  echo "## config $tag: $cfg $cl"
  $R fn${tag}_fence_mp_m0 "$cfg" --app=fence_mp $cl $C --args=-m0
  $R fn${tag}_fence_mp_m1 "$cfg" --app=fence_mp $cl $C --args=-m1
  $R fn${tag}_fence_mp_m2 "$cfg" --app=fence_mp $cl $C --args=-m2
  $R fn${tag}_flush_coh "$cfg" --app=flush_coherence $cl $C
  $R fn${tag}_flush_coh_c "$cfg" --app=flush_coherence $cl $C --args=-c
  $R fn${tag}_flush_coh_b "$cfg" --app=flush_coherence $cl $C --args=-b8
  $R fn${tag}_async_gbar "$cfg" --app=async_gbarrier $cl $C
  $R fn${tag}_gbar_phase "$cfg" --app=gbar_phase $cl $C
  $R fn${tag}_amo "$cfg" --app=amo $cl $C
  $R fn${tag}_io_addr "$cfg" --app=io_addr $cl $C
  $R fn${tag}_lazy_fetch "$cfg" --app=lazy_fetch $cl $C
  $R fn${tag}_multikernel "$cfg" --app=multikernel $cl $C
  $R fn${tag}_demo "$cfg" --app=demo $cl $C
  $R fn${tag}_raw_order "$cfg" --app=raw_order $cl $C
  $R fn${tag}_ldst_order "$cfg" --app=ldst_order $cl $C
  $R fn${tag}_chain_c6 "$cfg" --app=sgemm_chain $cl $C "--args=-n32 -c6"
done
echo FN_BATCH_DONE
