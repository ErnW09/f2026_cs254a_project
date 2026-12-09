#!/usr/bin/env bash
D=/home/ernwang/coursework/cs254a/project/logs/agents/agent-d1
KB=-DVX_CFG_KERNEL_BOUNDARY=1
{
for app in vecadd sgemm fence mstress printf cta_cluster multikernel async_gbarrier demo; do
  for cl in 2 4; do
    echo "${app}_c${cl}_coord - $app $cl 2 - $KB -DVX_CFG_KMU_LINK_LATENCY=16"
    echo "${app}_c${cl}_d2hub - $app $cl 2 - $KB -DVX_CFG_KMU_LINK_LATENCY=16 -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_LOCAL_BARRIER=0"
  done
done
} > $D/apps_spec.txt
wc -l $D/apps_spec.txt
