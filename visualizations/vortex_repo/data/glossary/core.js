/* Cross-cutting glossary terms (owner: foundation). Page owners add page-specific terms
   in data/glossary/<page>.js and must not redefine these ids. See SPEC.md §Glossary. */
window.VX.glossary.add('core', [
  // ---------- execution model ----------
  {
    id: 'thread', term: 'Thread', category: 'model',
    short: 'The smallest unit of work. Each thread has its own integer and floating-point registers and runs the kernel on its own indices.',
    cuda: 'CUDA thread.',
    refs: ['docs/designs/microarchitecture.md:7'],
    related: ['warp', 'simt'],
  },
  {
    id: 'warp', term: 'Warp', category: 'model',
    short: 'A group of `NUM_THREADS` threads that share one PC and issue one instruction at a time, with a [[tmask]] saying which threads are active. Each core holds `NUM_WARPS` warps (default 4 warps × 4 threads).',
    cuda: 'Warp (32 threads on NVIDIA; configurable and much smaller in Vortex).',
    simx: ['sim/simx/scheduler.h:79-80|warp state'],
    refs: ['VX_config.toml:59-60'],
    related: ['thread', 'tmask', 'simt', 'core'],
  },
  {
    id: 'simt', term: 'SIMT', expand: 'Single Instruction, Multiple Threads', category: 'model',
    short: 'The execution model: one instruction is fetched per warp and executed by all of its active threads. Divergent branches are handled by masking threads off and reconverging later.',
    cuda: 'Same model as NVIDIA GPUs.',
    refs: ['docs/designs/microarchitecture.md:3'],
    related: ['warp', 'tmask'],
  },
  {
    id: 'tmask', term: 'Thread mask', aka: ['tmask'], category: 'model',
    short: 'Per-warp bitmask of active threads. Writeback and memory accesses only happen for set bits; divergence narrows it and reconvergence restores it.',
    cuda: 'The active mask.',
    simx: ['sim/simx/scheduler.h:80'],
    related: ['warp', 'simt'],
  },
  {
    id: 'cta', term: 'CTA', expand: 'Cooperative Thread Array', aka: ['thread block', 'block', 'workgroup'], category: 'model',
    short: 'A thread block: the unit of work the [[kmu]] hands to a core. All warps of one CTA run on one core and share its local memory. By default the runtime sizes a block to fill a core (`NUM_WARPS × NUM_THREADS` threads).',
    cuda: 'Thread block (blockIdx / blockDim). OpenCL: work-group.',
    simx: ['sim/simx/kmu/kmu.h:23|kmu_req_t', 'sim/simx/cta_dispatcher.h:46'],
    refs: ['docs/designs/cta_dispatch_architecture.md', 'sw/runtime/common/runtime_helpers.cpp:20|max_occupancy_grid'],
    related: ['grid', 'kmu', 'core'],
  },
  {
    id: 'grid', term: 'Grid', aka: ['NDRange'], category: 'model',
    short: 'All CTAs of one kernel launch, indexed in up to three dimensions (`grid_dim[3]`). The [[kmu]] walks the grid and emits one CTA at a time.',
    cuda: 'Grid (gridDim). OpenCL: NDRange.',
    simx: ['sim/simx/kmu/kmu.h:30|grid_dim'],
    related: ['cta', 'kmu'],
  },
  {
    id: 'kernel', term: 'Kernel', category: 'model',
    short: 'A device function launched over a grid. Every Vortex kernel enters through the shared prologue `__vx_cta_entry` and then jumps to its entry (for example `kernel_main`).',
    cuda: '`__global__` function.',
    refs: ['sw/kernel/src/vx_start.S:67', 'tests/regression/sgemm/kernel.cpp:4'],
    related: ['host', 'device', 'grid'],
  },
  {
    id: 'host', term: 'Host', category: 'model',
    short: 'The CPU-side program (for example `tests/regression/sgemm/main.cpp`). It allocates buffers, loads the kernel binary and enqueues launches through the runtime API.',
    refs: ['tests/regression/sgemm/main.cpp:77'],
    related: ['device', 'kernel'],
  },
  {
    id: 'device', term: 'Device', category: 'model',
    short: 'The GPU side: either a simulator (SimX, rtlsim) or an FPGA. Device code lives in `sw/kernel` and is compiled for RISC-V.',
    related: ['host', 'simx'],
  },

  // ---------- hierarchy ----------
  {
    id: 'processor', term: 'Processor', aka: ['ProcessorImpl', 'device top'], category: 'hierarchy',
    short: 'The top of the hardware hierarchy: all clusters plus the processor-level services — the [[kmu]], the L3 cache, DRAM (`Memory`) and, with more than one cluster, the global barrier unit.',
    simx: ['sim/simx/processor_impl.h:26', 'sim/simx/processor.cpp:42'],
    rtl: ['hw/rtl/Vortex.sv:16'],
    related: ['cluster', 'kmu'],
  },
  {
    id: 'cluster', term: 'Cluster', category: 'hierarchy',
    short: 'A group of sockets sharing one L2 cache. `VX_CFG_NUM_CORES` counts cores per cluster, so total cores = clusters × cores.',
    cuda: 'No exact analogue (NVIDIA\'s L2 is global). Loosely a GPC. In the chiplet study, one cluster = one compute chiplet.',
    simx: ['sim/simx/cluster.h:44'],
    rtl: ['hw/rtl/VX_cluster.sv:16'],
    refs: ['VX_config.toml:4-5'],
    related: ['socket', 'processor', 'compute-chiplet'],
  },
  {
    id: 'socket', term: 'Socket', category: 'hierarchy',
    short: 'A group of `VX_CFG_SOCKET_SIZE` cores sharing L1 instruction and data caches (one L1 per up to 4 cores). Sockets per cluster = ⌈cores / socket size⌉.',
    cuda: 'No direct analogue; it is the L1-sharing group (NVIDIA L1 is per SM).',
    simx: ['sim/simx/socket.h:35', 'sim/simx/socket.cpp:60|icaches', 'sim/simx/socket.cpp:92|dcaches'],
    rtl: ['hw/rtl/VX_socket.sv:16'],
    refs: ['sim/simx/constants.h:88|NUM_SOCKETS', 'VX_config.toml:6'],
    related: ['core', 'cluster'],
  },
  {
    id: 'core', term: 'Core', category: 'hierarchy',
    short: 'One SIMT core: warp scheduler, pipeline, register files, functional units and its own local memory (LMEM). Its CTA dispatcher admits CTAs from the [[kmu]].',
    cuda: 'Streaming Multiprocessor (SM), much smaller.',
    simx: ['sim/simx/core.h:38', 'sim/simx/core.cpp:202|local_mem'],
    rtl: ['hw/rtl/core/VX_core.sv:20'],
    related: ['socket', 'warp', 'cta'],
  },

  // ---------- control plane ----------
  {
    id: 'kmu', term: 'KMU', expand: 'Kernel Management Unit', category: 'launch',
    short: 'One per processor. It latches the launch descriptor from the KMU DCRs, walks the grid, and sends one CTA per cycle to a ready core (round-robin), gated by per-core launch credits.',
    cuda: 'Roughly the compute work distributor that assigns thread blocks to SMs.',
    simx: ['sim/simx/kmu/kmu.h:43', 'sim/simx/kmu/kmu.cpp'],
    rtl: ['hw/rtl/VX_kmu.sv:16'],
    related: ['cta', 'grid', 'dcr', 'coordinator'],
  },
  {
    id: 'cp', term: 'CP', expand: 'Command Processor', category: 'launch',
    short: 'The control plane the host submits work through: memory copies, DCR writes, kernel launch, fences and events. SimX and rtlsim use a functional C++ twin; FPGA builds use the RTL CP.',
    cuda: 'The GPU front end / host interface that consumes stream command buffers.',
    simx: ['sim/common/cmd_processor.h:73'],
    rtl: ['hw/rtl/cp/VX_cp_core.sv:77'],
    refs: ['docs/designs/command_processor.md'],
    related: ['dcr', 'kmu'],
  },
  {
    id: 'dcr', term: 'DCR', expand: 'Device Control Register', category: 'launch',
    short: 'Host-written configuration registers. The KMU block (`0x010`–`0x023`) holds the launch descriptor: start PC, kernel args, grid and block dimensions. The host writes them, then pulses start.',
    refs: ['VX_types.toml:107-128|KMU DCRs'],
    simx: ['sim/simx/kmu/kmu.h:64|Kmu::dcr_write'],
    related: ['kmu', 'cp', 'csr'],
  },
  {
    id: 'csr', term: 'CSR', expand: 'Control and Status Register', category: 'pipeline',
    short: 'RISC-V registers a kernel reads with `csrr`. Vortex uses them to expose thread, warp and CTA identity, e.g. `VX_CSR_CTA_BLOCK_ID_X` (0xCD6) is `blockIdx.x`, plus performance counters.',
    cuda: 'PTX special registers (%tid, %ctaid, %clock).',
    refs: ['VX_types.toml:567'],
    related: ['dcr', 'cta'],
  },

  // ---------- simulators & code bases ----------
  {
    id: 'simx', term: 'SimX', category: 'simx',
    short: 'Vortex\'s cycle-approximate C++ simulator. ISA semantics and timing live in the same module, so it mirrors the RTL module by module and serves as the RTL\'s timing model.',
    refs: ['sim/simx/', 'docs/designs/simx_simulator_architecture.md'],
    related: ['rtlsim', 'rtl'],
  },
  {
    id: 'rtlsim', term: 'rtlsim', category: 'simx',
    short: 'The Verilator simulation of the processor RTL, driven by the same host programs as SimX (`--driver=rtlsim`). Slower than SimX; cycle counts must stay within tolerance of SimX (the `model_parity` CI gate).',
    refs: ['sim/rtlsim/', 'docs/simulation.md'],
    related: ['simx', 'rtl'],
  },
  {
    id: 'rtl', term: 'RTL', expand: 'Register-Transfer Level (SystemVerilog)', category: 'simx',
    short: 'The synthesizable hardware in `hw/rtl/`. Every major SimX object has an RTL counterpart (Processor ↔ `Vortex.sv`, Cluster ↔ `VX_cluster.sv`, Kmu ↔ `VX_kmu.sv`, …).',
    refs: ['hw/rtl/'],
    related: ['simx', 'rtlsim'],
  },

  // ---------- config & tooling ----------
  {
    id: 'vx-config', term: 'VX_config.toml', category: 'config',
    short: 'The single source of truth for build-time hardware parameters. `configure` turns it into `VX_config.h` (C++) and `.vh` (Verilog) headers that SimX, RTL and the runtime all include.',
    refs: ['VX_config.toml:1', 'docs/designs/build_configuration_system.md'],
    related: ['configs', 'blackbox'],
  },
  {
    id: 'configs', term: 'CONFIGS', aka: ['VX_CFG_ macro', '-DVX_CFG'], category: 'config',
    short: 'Environment variable of `-DVX_CFG_*` overrides applied to one build, e.g. `CONFIGS="-DVX_CFG_NUM_CORES=4"`. `blackbox.sh` flags such as `--cores=4` append to it.',
    refs: ['ci/blackbox.sh:76-81'],
    related: ['vx-config', 'blackbox'],
  },
  {
    id: 'blackbox', term: 'blackbox.sh', category: 'config',
    short: 'The universal launcher (`ci/blackbox.sh`): picks a driver (`--driver=simx`), applies architecture flags to `CONFIGS`, rebuilds the driver if needed and runs an app. Run it from the build directory.',
    refs: ['ci/blackbox.sh:72'],
    related: ['configs', 'vx-config'],
  },

  // ---------- CS254A chiplet study ----------
  {
    id: 'coordinator', term: 'Coordinator chiplet', aka: ['coordinator'], category: 'chiplet',
    short: 'In the CS254A study: a dedicated die holding the launch logic (kernel queue, KMU, dispatch policy) and seeing every compute chiplet. In SimX it is the processor-level `Kmu`.',
    simx: ['sim/simx/kmu/kmu.h:43'],
    refs: ['project/docs/checkin.md'],
    related: ['kmu', 'control-link', 'compute-chiplet'],
  },
  {
    id: 'compute-chiplet', term: 'Compute chiplet', category: 'chiplet',
    short: 'In the CS254A study, one Vortex cluster (its cores, L1s and private L2) modeled as a separate die.',
    simx: ['sim/simx/cluster.h:44'],
    refs: ['project/docs/checkin.md'],
    related: ['cluster', 'coordinator', 'base-die'],
  },
  {
    id: 'base-die', term: 'Base die', category: 'chiplet',
    short: 'In the CS254A study, the die holding the shared L3 and DRAM interface. Each cluster reaches it over its own [[data-link]].',
    refs: ['project/docs/checkin.md'],
    related: ['compute-chiplet', 'data-link'],
  },
  {
    id: 'control-link', term: 'Control link', category: 'chiplet',
    short: 'The coordinator-to-core path: per-core KMU launch lanes plus credit returns. Modeled by `VX_CFG_KMU_LINK_LATENCY`, a `DelayBuffer` added in front of each 1-cycle `RegSlice` (commit 532d749).',
    simx: ['sim/simx/processor.cpp:79-127|launch bus wiring'],
    refs: ['VX_config.toml:372-381'],
    related: ['coordinator', 'kmu', 'data-link'],
  },
  {
    id: 'data-link', term: 'Data link', category: 'chiplet',
    short: 'In the CS254A study, each cluster\'s L2-to-L3 path. Stock SimX binds the cluster\'s memory ports straight to the L3 with no delay; the study plans a latency + bandwidth model here.',
    simx: ['sim/simx/processor.cpp:179-180|L2 → L3 binding'],
    refs: ['project/docs/checkin.md'],
    related: ['control-link', 'base-die'],
  },
]);
