#!/usr/bin/env bash
# Timing-noise check for the slow-chiplet runs, where mode 3 is 1-3% ahead of
# interleaved dispatch: modes 2 and 3 with every link latency moved by one
# cycle (global 20 / slow 41, and global 22 / slow 43; the runs use 21 / 42).
# 4x4, hub memory, total L2 1 MB. New data-link meaning.
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-layers
mode() { if [ "$1" = 3 ]; then echo "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25"; else echo "-DVX_CFG_CHIPLET_DISPATCH=$1"; fi; }
FULL="mlp:sgemm_layers:-p~mlp dec8:sgemm_layers:-p~decode dec4:sgemm_layers:-p~decode~-m~4 mixed:sgemm_layers:-p~mixed irow:sgemm_irregular:-n~64~-o~row icol:sgemm_irregular:-n~64~-o~col"
{
for lat in 20 22; do
  slow=$((lat + 21))
  for d in 2 3; do
    for w in $FULL; do IFS=: read n app args <<< "$w"
      echo "s_4x4_${n}_d${d}_lat${lat} - $app 4 4 $args -DVX_CFG_DATA_LINK_LATENCY=$lat -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 $(mode $d) -DVX_CFG_SLOW_CHIPLET=1 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY=$slow -DVX_CFG_SLOW_CHIPLET_LINK_BW=64"
    done
  done
done
} > $D/slow_noise_spec.txt
wc -l $D/slow_noise_spec.txt
