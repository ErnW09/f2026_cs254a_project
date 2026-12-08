#!/usr/bin/env bash
# Functional stress of per-chiplet memory: every run must print PASSED!.
T=/home/ernwang/coursework/cs254a/project/.claude/worktrees/numa-memory/logs/verify/tools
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
D0="-DVX_CFG_CHIPLET_DISPATCH=0"
D1="-DVX_CFG_CHIPLET_DISPATCH=1"
D2="-DVX_CFG_CHIPLET_DISPATCH=2"
C3="-DVX_CFG_L3_SIZE=1572864"
A="-DVX_CFG_EXT_A_ENABLE"

# config A: 4 clusters x 2, first touch, central dispatch, 64 B pages, 1 hop, link on
CA="$FT $D0 $P64 $H1 $LK $A"
# config B: 3 clusters x 2, interleaved, interleaved dispatch, 128 B pages, 2 hops, bandwidth-only link
CB="$IL $D2 $P128 $BW $C3 $A"
# config C: 2 clusters x 2, first touch, contiguous dispatch, 4 KB pages, 2 hops, link on
CC="$FT $D1 $LK $A"

for tag in A B C; do
  case $tag in
    A) cfg="$CA"; cl="--clusters=4 --cores=2" ;;
    B) cfg="$CB"; cl="--clusters=3 --cores=2" ;;
    C) cfg="$CC"; cl="--clusters=2 --cores=2" ;;
  esac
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
  $R fn${tag}_printf "$cfg" --app=printf $cl $C
  $R fn${tag}_demo "$cfg" --app=demo $cl $C
  $R fn${tag}_fence "$cfg" --app=fence $cl $C
  $R fn${tag}_raw_order "$cfg" --app=raw_order $cl $C
  $R fn${tag}_ldst_order "$cfg" --app=ldst_order $cl $C
  $R fn${tag}_chain_c6 "$cfg" --app=sgemm_chain $cl $C "--args=-n32 -c6"
done
echo FN_BATCH_DONE
