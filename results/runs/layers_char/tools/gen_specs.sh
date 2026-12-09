#!/usr/bin/env bash
# Write the verification and characterization specs for sgemm_layers and
# sgemm_irregular. Spec line: <label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>
# where <args> uses '~' for a space ('-' for none). New data-link meaning.
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-layers
LINK="-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"
l2() { [ "$1" = 1 ] && echo "-DVX_CFG_L2_SIZE=1048576" || echo "-DVX_CFG_L2_SIZE=$((1048576 / $1))"; }
mode() { if [ "$1" = 3 ]; then echo "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25"; else echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; fi; }

# Workloads: name app args
SMALL="small:sgemm_layers:-m~8~-d~16,32,8,16 small_mix:sgemm_layers:-m~4~-d~8,64,4,16 irow16:sgemm_irregular:-n~16~-o~row icol16:sgemm_irregular:-n~16~-o~col"
FULL="mlp:sgemm_layers:-p~mlp dec8:sgemm_layers:-p~decode dec4:sgemm_layers:-p~decode~-m~4 mixed:sgemm_layers:-p~mixed irow:sgemm_irregular:-n~64~-o~row icol:sgemm_irregular:-n~64~-o~col"

{
echo "# verification: every workload, topology and dispatch mode, link on, hub memory"
for topo in 1x1 2x1; do
  C=${topo%x*}; K=${topo#*x}
  for d in 0 1 2 3; do
    for w in $SMALL; do IFS=: read n app args <<< "$w"; echo "v_${topo}_${n}_d$d - $app $C $K $args $LINK $(l2 $C) $(mode $d)"; done
  done
done
for topo in 2x4; do
  C=${topo%x*}; K=${topo#*x}
  for d in 0 1 2 3; do
    for w in $FULL; do IFS=: read n app args <<< "$w"; echo "v_${topo}_${n}_d$d - $app $C $K $args $LINK $(l2 $C) $(mode $d)"; done
  done
done
echo "# 4x4 and 4x8 at control latency 1 are the c_*_L1 runs of the characterization"
echo "# features at 4x4: kernel boundary (L=16, hub barrier), per-chiplet first touch, slow chiplet 1"
for d in 0 1 2 3; do
  for w in $FULL; do IFS=: read n app args <<< "$w"
    echo "f_pcft_${n}_d$d - $app 4 4 $args $LINK $(l2 4) $(mode $d) -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
  done
  for w in $FULL; do IFS=: read n app args <<< "$w"
    echo "f_slow_${n}_d$d - $app 4 4 $args $LINK $(l2 4) $(mode $d) -DVX_CFG_SLOW_CHIPLET=1 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY=42 -DVX_CFG_SLOW_CHIPLET_LINK_BW=64"
  done
done
echo "# the kernel boundary on is the c_*_hub and c_*_host runs of the characterization"
echo "# input validation: these must be refused"
echo "x_bad_m - sgemm_layers 2 1 -m~6~-d~16,16 $LINK $(l2 2)"
echo "x_bad_d - sgemm_layers 2 1 -m~8~-d~16,10 $LINK $(l2 2)"
echo "x_bad_n - sgemm_irregular 2 1 -n~18 $LINK $(l2 2)"
} > $D/verify_spec.txt

# Characterization: 4x4 and 4x8, link on, hub memory, total L2 1 MB.
{
for topo in 4x4 4x8; do
  C=${topo%x*}; K=${topo#*x}
  for d in 0 1 2 3; do
    vars="L1:"
    vars="$vars L16hub:-DVX_CFG_KMU_LINK_LATENCY=16~-DVX_CFG_KERNEL_BOUNDARY=1~-DVX_CFG_LOCAL_BARRIER=0"
    if [ "$d" = 0 ] || [ "$d" = 3 ]; then
      vars="$vars L16:-DVX_CFG_KMU_LINK_LATENCY=16"
    else
      vars="$vars L16host:-DVX_CFG_KMU_LINK_LATENCY=16~-DVX_CFG_KERNEL_BOUNDARY=1~-DVX_CFG_LOCAL_BARRIER=2"
    fi
    for v in $vars; do
      tag=${v%%:*}; extra=${v#*:}; extra=${extra//\~/ }
      for w in $FULL; do IFS=: read n app args <<< "$w"
        echo "c_${topo}_${n}_d${d}_${tag} - $app $C $K $args $LINK $(l2 $C) $(mode $d) $extra"
      done
    done
  done
done
} > $D/char_spec.txt
wc -l $D/verify_spec.txt $D/char_spec.txt
