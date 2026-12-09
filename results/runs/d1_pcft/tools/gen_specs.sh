#!/usr/bin/env bash
# Generate the arithmetic-check and study specs.
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1
KB=-DVX_CFG_KERNEL_BOUNDARY=1
{
for L in 1 16 64; do
  echo "a_d0_L${L} - sgemm_chain 2 1 - $KB -DVX_CFG_KMU_LINK_LATENCY=$L"
  for b in 0 1; do
    echo "a_d1_b${b}_L${L} - sgemm_chain 2 1 - $KB -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_LOCAL_BARRIER=$b -DVX_CFG_KMU_LINK_LATENCY=$L"
  done
done
echo "a_d1_b2_L16 - sgemm_chain 2 1 - $KB -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_LOCAL_BARRIER=2 -DVX_CFG_KMU_LINK_LATENCY=16"
echo "a_d2_b0_L16 - sgemm_chain 2 1 - $KB -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_LOCAL_BARRIER=0 -DVX_CFG_KMU_LINK_LATENCY=16"
for L in 1 16 64; do
  echo "a_off_d0_L${L} - sgemm_chain 2 1 - -DVX_CFG_KMU_LINK_LATENCY=$L"
done
echo "a_off_d1 - sgemm_chain 2 1 - -DVX_CFG_CHIPLET_DISPATCH=1"
echo "a_off_d2 - sgemm_chain 2 1 - -DVX_CFG_CHIPLET_DISPATCH=2"
} > $D/arith_spec.txt

LINK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32 -DVX_CFG_L2_SIZE=262144"
{
for pt in "c4x4 4 4" "c4x8 4 8"; do
  set -- $pt; P=$1; CL=$2; CO=$3
  for L in 1 16 64; do
    echo "${P}_d0_L${L}_on - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_KMU_LINK_LATENCY=$L $KB"
    echo "${P}_d0_L${L}_off - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=0 -DVX_CFG_KMU_LINK_LATENCY=$L"
    for d in 1 2; do
      echo "${P}_d${d}_L${L}_b0_on - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_KMU_LINK_LATENCY=$L -DVX_CFG_LOCAL_BARRIER=0 $KB"
    done
  done
  for d in 1 2; do
    for b in 1 2; do
      echo "${P}_d${d}_L16_b${b}_on - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_KMU_LINK_LATENCY=16 -DVX_CFG_LOCAL_BARRIER=$b $KB"
    done
    echo "${P}_d${d}_L1_off - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=$d"
    echo "${P}_d${d}_L64_off - sgemm_chain $CL $CO -n64 $LINK -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_KMU_LINK_LATENCY=64"
  done
done
for d in 0 1 2; do
  echo "pcft_d${d}_on - sgemm_chain 4 4 -n64 $LINK -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=$d -DVX_CFG_LOCAL_BARRIER=0 $KB"
done
} > $D/study_spec.txt
wc -l $D/arith_spec.txt $D/study_spec.txt
