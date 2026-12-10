// Prints the hardware parameters SimX derives for one build, as key=value
// lines. headline_figures/hardware_params.py compiles it once per hardware
// configuration with the run's CONFIGS, against the Vortex headers the runs
// were built from, so every value is the simulator's own.
#include <cstdio>
#include "constants.h"
using namespace vortex;

#define HW_STR2(x) #x
#define HW_STR(x) HW_STR2(x)
#define P(key, value) std::printf("%s=%lld\n", key, (long long)(value))

int main() {
  P("clusters", VX_CFG_NUM_CLUSTERS);
  P("cores_per_cluster", VX_CFG_NUM_CORES);
  P("sockets_per_cluster", NUM_SOCKETS);
  P("warps", VX_CFG_NUM_WARPS);
  P("threads", VX_CFG_NUM_THREADS);
  P("issue_width", VX_CFG_ISSUE_WIDTH);
  P("clock_mhz", VX_CFG_PLATFORM_CLOCK_RATE);
  P("block_bytes", VX_CFG_MEM_BLOCK_SIZE);
  P("dcache_bytes", VX_CFG_DCACHE_SIZE);
  P("dcache_ways", VX_CFG_DCACHE_NUM_WAYS);
  P("dcache_banks", VX_CFG_DCACHE_NUM_BANKS);
  P("icache_bytes", VX_CFG_ICACHE_SIZE);
  P("l1_mem_ports", VX_CFG_L1_MEM_PORTS);
  P("l2_bytes", VX_CFG_L2_SIZE);
  P("l2_ways", VX_CFG_L2_NUM_WAYS);
  P("l2_line_bytes", VX_CFG_L2_LINE_SIZE);
  P("l2_banks", VX_CFG_L2_NUM_BANKS);
  P("l2_mshr", VX_CFG_L2_MSHR_SIZE);
  P("l2_latency", VX_CFG_L2_LATENCY);
  P("l2_mem_ports", VX_CFG_L2_MEM_PORTS);
  P("l2_writeback", VX_CFG_L2_WRITEBACK);
  P("l3_total_bytes", VX_CFG_L3_SIZE);
  P("l3_partitions", MEM_PARTITIONS);
  P("l3_partition_bytes", L3_PARTITION_SIZE);
  P("l3_ways", VX_CFG_L3_NUM_WAYS);
  P("l3_line_bytes", VX_CFG_L3_LINE_SIZE);
  P("l3_banks", VX_CFG_L3_NUM_BANKS);
  P("l3_mshr", VX_CFG_L3_MSHR_SIZE);
  P("l3_latency", VX_CFG_L3_LATENCY);
  P("l3_mem_ports", VX_CFG_L3_MEM_PORTS);
  P("l3_writeback", VX_CFG_L3_WRITEBACK);
  P("dram_channels", VX_CFG_PLATFORM_MEMORY_NUM_BANKS);
  P("dram_data_rate", VX_CFG_PLATFORM_MEMORY_DATA_RATE);
  P("dram_added_latency", VX_CFG_PLATFORM_MEMORY_LATENCY);
  std::printf("dram_type=%s\n", HW_STR(VX_CFG_PLATFORM_MEMORY_TYPE));
  P("chiplet_memory", VX_CFG_CHIPLET_MEMORY);
  P("mem_placement", VX_CFG_MEM_PLACEMENT);
  P("mem_page_bytes", VX_CFG_MEM_PAGE_SIZE);
  P("mem_remote_hops", VX_CFG_MEM_REMOTE_HOPS);
  P("mem_code_local", VX_CFG_MEM_CODE_LOCAL);
  P("link_latency", VX_CFG_DATA_LINK_LATENCY);
  P("link_bw", VX_CFG_DATA_LINK_BW);
  P("link_header_bytes", VX_CFG_DATA_LINK_HEADER);
  P("slow_chiplet", VX_CFG_SLOW_CHIPLET);
  P("slow_link_latency", VX_CFG_SLOW_CHIPLET_LINK_LATENCY);
  P("slow_link_bw", VX_CFG_SLOW_CHIPLET_LINK_BW);
  P("kmu_link_latency", VX_CFG_KMU_LINK_LATENCY);
  P("kmu_launch_credits", VX_CFG_KMU_LAUNCH_CREDITS);
  P("kernel_boundary", VX_CFG_KERNEL_BOUNDARY);
  P("local_barrier", VX_CFG_LOCAL_BARRIER);
  P("host_rtt", VX_CFG_HOST_RTT);
  return 0;
}
