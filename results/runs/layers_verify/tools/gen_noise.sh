#!/usr/bin/env bash
# Write the timing-noise spec: every characterization workload and mode at
# data-link latency 20 and 22 (the sweeps use 21), control latency 1, boundary
# off. Mode 3 sits within 3% of interleaved dispatch on every uniform workload
# and central dispatch within 3% of the fastest mode on several, so the check
# covers every (point, workload). New data-link meaning.
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-layers
l2() { echo "-DVX_CFG_L2_SIZE=$((1048576 / $1))"; }
mode() { if [ "$1" = 3 ]; then echo "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25"; else echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; fi; }
FULL="mlp:sgemm_layers:-p~mlp dec8:sgemm_layers:-p~decode dec4:sgemm_layers:-p~decode~-m~4 mixed:sgemm_layers:-p~mixed irow:sgemm_irregular:-n~64~-o~row icol:sgemm_irregular:-n~64~-o~col"
{
for topo in 4x4 4x8; do
  C=${topo%x*}; K=${topo#*x}
  for lat in 20 22; do
    for d in 0 1 2 3; do
      for w in $FULL; do IFS=: read n app args <<< "$w"
        echo "n_${topo}_${n}_d${d}_lat${lat} - $app $C $K $args -DVX_CFG_DATA_LINK_LATENCY=$lat -DVX_CFG_DATA_LINK_BW=64 $(l2 $C) $(mode $d)"
      done
    done
  done
done
} > $D/noise_spec.txt
wc -l $D/noise_spec.txt
