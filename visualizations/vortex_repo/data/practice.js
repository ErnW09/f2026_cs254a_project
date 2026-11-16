/* Data for the "SimX in practice" page. Owner: I (practice).

   Provenance. Everything here comes from files read at commit 532d749 (branch chiplet):
   sim/simx/processor.cpp, main.cpp, debug.h, core.cpp, csr_unit.cpp, kmu/kmu.{h,cpp}, delay_buffer.h,
   sw/runtime/simx/vortex.cpp, sw/runtime/common/perf.cpp, ci/blackbox.sh, VX_config.toml, VX_types.toml, and the
   project's logs/ and results/.

   Not a simulator. The page has one interactive "counter explorer" and it replays MEASURED rows: the sweep table
   below is copied from project/results/ctrl_link_sweep.csv (columns: link latency L, launch credits D, sgemm -n,
   PERF cycles, LAUNCH wall_cycles, LAUNCH core_idle_cycles, PERF instrs). Nothing is interpolated; a combination
   the sweep did not run is reported as "not measured".

   Code excerpts (D.excerpts) are generated verbatim from the source by line range and carry that range in `ref`.
   Sketches (D.recipes[*].sketches) are illustrative and are labelled as such on the page. */
(function () {
  'use strict';
  const D = (window.VX.data.practice = window.VX.data.practice || {});

  D.excerpts = {
  dcr_route: { ref: "sim/simx/processor.cpp:504-510", code: "int ProcessorImpl::dcr_write(uint32_t addr, uint32_t value) {\n  // KMU DCRs route to the KMU and are not broadcast to cores.\n  bool is_kmu_dcr = (addr >= VX_DCR_KMU_STATE_BEGIN && addr < VX_DCR_KMU_STATE_END);\n  if (is_kmu_dcr) {\n    kmu_->dcr_write(addr, value);\n    return 0;\n  }" },
  launch_reset: { ref: "sim/simx/processor.cpp:433-452", code: "void ProcessorImpl::launch_reset() {\n  if (!cp_llc_port_) {\n    this->reset();\n    return;\n  }\n  // The launch fence follows the CP's DMA writes, and the kernel starts once\n  // the last-level cache has taken them. A write that missed still has its\n  // line fill in flight, as on the hardware, so the memory side keeps its\n  // state across the reset and the kernel meets those fills.\n  if (cp_llc_port_->writes_pending()) {\n    cp_llc_port_->fence();\n  }\n  while (!cp_llc_port_->idle()) {\n    SimPlatform::instance().tick();\n  }\n  SimPlatform::instance().reset_launch();\n  platform_reset_ = true;\n  // The perf_mem_* counters survive: the MPM counters run from device reset.\n  is_cycle_initialized_ = false;\n}" },
  kmu_start: { ref: "sim/simx/kmu/kmu.cpp:91-107", code: "void Kmu::start() {\n  running_ = (block_size_ > 0)\n           && (grid_dim_[0] > 0)\n           && (grid_dim_[1] > 0)\n           && (grid_dim_[2] > 0)\n           && (cluster_dim_[0] > 0)\n           && (cluster_dim_[1] > 0)\n           && (cluster_dim_[2] > 0);\n  ctx_id_ += 1;\n  cluster_locked_ = false;\n  if (running_) {\n    cta_id_          = 0;\n    group_origin_[0] = group_origin_[1] = group_origin_[2] = 0;\n    intra_offset_[0] = intra_offset_[1] = intra_offset_[2] = 0;\n    this->tick_wake();\n  }\n}" },
  run_head: { ref: "sim/simx/processor.cpp:334-337", code: "int ProcessorImpl::run() {\n  this->launch_reset();\n  kmu_->start();\n  this->forward_delegated_launch();" },
  snapshot: { ref: "sim/simx/processor.cpp:339-354", code: "  // CS254A launch accounting. A core's cycle counter (MCYCLE, and so the\n  // runtime's PERF line) advances only while the core has work, so it leaves\n  // out the launch overhead this study measures: cycles a core waits for its\n  // first CTA, for the next CTA over the control link, and after its last\n  // warp. Measure the launch's wall-clock cycles here instead, and count each\n  // core's idle cycles as wall-clock minus busy.\n  constexpr uint32_t cores_per_cluster = NUM_SOCKETS * VX_CFG_SOCKET_SIZE;\n  constexpr uint32_t total_cores = VX_CFG_NUM_CLUSTERS * cores_per_cluster;\n  auto core_busy = [&](uint32_t i) {\n    return clusters_.at(i / cores_per_cluster)->get_core(i % cores_per_cluster)->perf_stats().cycles;\n  };\n  std::vector<uint64_t> busy_start(total_cores);\n  for (uint32_t i = 0; i < total_cores; ++i) {\n    busy_start[i] = core_busy(i);\n  }\n  uint64_t start_cycle = SimPlatform::instance().cycles();" },
  loop: { ref: "sim/simx/processor.cpp:356-367", code: "  bool done;\n  int exitcode = 0;\n  do {\n    SimPlatform::instance().tick();\n    bool any_running = false;\n    for (auto cluster : clusters_) {\n      if (cluster->running()) {\n        any_running = true;\n      } else {\n        exitcode |= cluster->get_exitcode();\n      }\n    }" },
  exit: { ref: "sim/simx/processor.cpp:375-386", code: "    // A page fault kills its accesses. Most warps drain on the kill\n    // responses, but one on a path that owes no response (an instruction\n    // fetch) would stall forever: end the launch as soon as a fault is\n    // latched and the fabric is quiet, and let the host read the report.\n    bool faulted = this->mmu_fault_pending();\n    // Stop only when cores are idle AND the platform holds no undelivered\n    // work: cache pipelines wrap a SimChannel inside TFifo, so cache-pipe\n    // state (and any in-flight cache→memory writethrough) shows up in\n    // idle(), as do launch-lane CTAs and barrier hops between domains.\n    done = (!any_running || faulted) && SimPlatform::instance().idle();\n    perf_mem_latency_ += perf_mem_pending_reads_;\n  } while (!done);" },
  launch_line: { ref: "sim/simx/processor.cpp:388-398", code: "  uint64_t wall_cycles = SimPlatform::instance().cycles() - start_cycle;\n  uint64_t idle_cycles = 0;\n  for (uint32_t i = 0; i < total_cores; ++i) {\n    uint64_t busy = core_busy(i) - busy_start[i];\n    idle_cycles += (wall_cycles > busy) ? (wall_cycles - busy) : 0;\n  }\n  std::cout << \"LAUNCH: wall_cycles=\" << wall_cycles\n            << \", core_idle_cycles=\" << idle_cycles\n            << \", cores=\" << total_cores << std::endl;\n\n  return exitcode;" },
  wrap: { ref: "sim/simx/processor.cpp:656-671", code: "int Processor::run() {\n  try {\n    return impl_->run();\n  } catch (const std::exception& e) {\n    std::cerr << \"Error: exception: \" << e.what() << std::endl;\n    if (std::getenv(\"SIMX_BACKTRACE\") != nullptr) {\n      simx_print_backtrace();\n    }\n  } catch (...) {\n    std::cerr << \"Error: unknown exception.\" << std::endl;\n    if (std::getenv(\"SIMX_BACKTRACE\") != nullptr) {\n      simx_print_backtrace();\n    }\n  }\n  return -1;\n}" },
  perf_cb: { ref: "sim/simx/processor.cpp:225-237", code: "  // set up memory profiling\n  for (uint32_t i = 0; i < VX_CFG_L3_MEM_PORTS; ++i) {\n    memsim_->mem_req_in.at(i).tx_callback([&](const MemReq& req, uint64_t cycle){\n      __unused (cycle);\n      perf_mem_reads_  += !req.is_write();\n      perf_mem_writes_ += req.is_write();\n      perf_mem_pending_reads_ += !req.is_write();\n    });\n    memsim_->mem_rsp_out.at(i).tx_callback([&](const MemRsp&, uint64_t cycle){\n      __unused (cycle);\n      --perf_mem_pending_reads_;\n    });\n  }" },
  perf_agg: { ref: "sim/simx/processor.cpp:597-608", code: "ProcessorImpl::PerfStats ProcessorImpl::perf_stats() const {\n  ProcessorImpl::PerfStats perf;\n  perf.mem_reads   = perf_mem_reads_;\n  perf.mem_writes  = perf_mem_writes_;\n  perf.mem_latency = perf_mem_latency_;\n  perf.l3cache     = l3cache_->perf_stats();\n  perf.memsim      = memsim_->perf_stats();\n#ifdef VX_CFG_VM_ENABLE\n  perf.ptw         = dev_ptw_->perf_stats();\n#endif\n  return perf;\n}" },
  core_cycles: { ref: "sim/simx/core.cpp:484-489", code: "    // spends idle before its first CTA, after its last warp, or while the host\n    // moves data are not charged to it.\n    if (scheduler_->running() || !pending_instrs_.empty()) {\n      ++perf_stats_.cycles;\n    }\n    DPN(2, std::flush);" },
  core_dcr: { ref: "sim/simx/core.cpp:1226-1237", code: "    case VX_DCR_BASE_MPM_VALUE: {\n      uint32_t mpm_class   = tag >> 6;\n      uint32_t mpm_tag_idx = tag & 0x3f;\n      bool     is_hi       = (mpm_tag_idx >> 5) & 1;\n      uint32_t idx         = mpm_tag_idx & 0x1f;\n      uint32_t csr_addr    = is_hi ? (VX_CSR_MPM_BASE_H + idx) : (VX_CSR_MPM_BASE + idx);\n      auto saved_class = mpm_class_;\n      mpm_class_ = mpm_class;\n      *value = static_cast<uint32_t>(this->csr_unit().get_csr(csr_addr, 0, 0));\n      mpm_class_ = saved_class;\n      break;\n    }" },
  mpm_query: { ref: "sw/runtime/common/perf.cpp:274-285", code: "  const uint32_t csr_id  = addr - VX_CSR_MPM_BASE;\n  const uint32_t clss_sh = mpm_class << (16 + 6);\n\n  auto read_one = [&](uint32_t cid, uint64_t* out) -> vx_result_t {\n    uint32_t lo = 0, hi = 0;\n    uint32_t tag_lo = clss_sh | ((csr_id << 16) | cid);\n    uint32_t tag_hi = clss_sh | (((csr_id + 32) << 16) | cid);\n    auto r = device->cp_submit_dcr_read(VX_DCR_BASE_MPM_VALUE, tag_lo, &lo);\n    if (r != VX_SUCCESS) return r;\n    r = device->cp_submit_dcr_read(VX_DCR_BASE_MPM_VALUE, tag_hi, &hi);\n    if (r != VX_SUCCESS) return r;\n    *out = ((uint64_t)hi << 32) | lo;" },
  vortex_start: { ref: "sw/runtime/simx/vortex.cpp:210-216", code: "    h.vortex_start = [this]() {\n      future_ = std::async(std::launch::async, [&] { processor_.run(); });\n    };\n    h.vortex_busy = [this]() -> bool {\n      if (!future_.valid()) return false;\n      return future_.wait_for(std::chrono::seconds(0)) != std::future_status::ready;\n    };" },
  dt_macro: { ref: "sim/simx/debug.h:49-53", code: "#define DT(lvl, x) do { \\\n  if ((lvl) <= VX_DBG_DEBUG_LEVEL) { \\\n    std::cout TRACE_HEADER << std::setw(10) << std::dec << SimPlatform::instance().cycles() << std::setw(0) << \": \" << x << std::endl; \\\n  } \\\n} while(0)" },
  ndebug: { ref: "sim/simx/debug.h:68-76", code: "#else\n\n#define DP(lvl, x) do {} while(0)\n#define DPH(lvl, x) do {} while(0)\n#define DPN(lvl, x) do {} while(0)\n\n#define DT(lvl, x) do {} while(0)\n#define DTH(lvl, x) do {} while(0)\n#define DTN(lvl, x) do {} while(0)" },
  mk_debug: { ref: "sim/simx/Makefile:130-139", code: "ifdef DEBUG\n\tCXXFLAGS += -g -O0 -DVX_DBG_DEBUG_LEVEL=$(DEBUG)\nelse\n\tCXXFLAGS += -O2 -DNDEBUG\nendif\n\n# Enable perf counters\nifdef PERF\n\tCXXFLAGS += -DPERF_ENABLE\nendif" },
  toml_chiplet: { ref: "VX_config.toml:372-381", code: "[chiplet]\n# CS254A chiplet study (SimX only). The control link between the KMU (the\n# coordinator) and each core's CTA dispatcher, in cycles each way: a CTA\n# reaches the core, and its admission credit the KMU, this many cycles later,\n# one message per cycle per lane. 1 is stock Vortex (a single register slice).\nVX_CFG_KMU_LINK_LATENCY = 1\n# Launch buffer depth: the CTAs a core may hold that it has not yet admitted.\n# The buffer sits on the core side of the control link, so a deeper buffer\n# hides a longer link. 2 is stock Vortex.\nVX_CFG_KMU_LAUNCH_CREDITS = 2" },
  kmu_credits: { ref: "sim/simx/kmu/kmu.h:55-60", code: "  // Each core's launch buffer holds VX_CFG_KMU_LAUNCH_CREDITS CTAs it has not\n  // yet admitted (2 in stock Vortex). A deeper buffer hides a longer control\n  // link (VX_CFG_KMU_LINK_LATENCY), but commits work to a busy core early and\n  // keeps it from a core that frees a slot sooner.\n  static constexpr uint32_t LAUNCH_CREDITS = VX_CFG_KMU_LAUNCH_CREDITS;\n  static_assert(LAUNCH_CREDITS >= 1, \"a core needs at least one launch credit\");" },
  dlybuf_req: { ref: "sim/simx/processor.cpp:89-103", code: "  static_assert(VX_CFG_KMU_LINK_LATENCY >= 1, \"the control link needs a registered delay\");\n  constexpr uint32_t ctrl_link_extra = VX_CFG_KMU_LINK_LATENCY - 1;\n  constexpr uint32_t cores_per_cluster = NUM_SOCKETS * VX_CFG_SOCKET_SIZE;\n  for (uint32_t i = 0; i < total_cores; ++i) {\n    snprintf(sname, 100, \"kmu-lane%d\", i);\n    auto slice = RegSlice<kmu_req_t>::Create(sname, 1);\n    auto* core = clusters_.at(i / cores_per_cluster)->get_core(i % cores_per_cluster);\n    if constexpr (ctrl_link_extra != 0) {\n      snprintf(sname, 100, \"kmu-link-req%d\", i);\n      auto link = DelayBuffer<kmu_req_t>::Create(sname, ctrl_link_extra);\n      kmu_->bus_out.at(i).bind(&link->In);\n      link->Out.bind(&slice->In);\n    } else {\n      kmu_->bus_out.at(i).bind(&slice->In);\n    }" },
  target: { ref: "sim/simx/kmu/kmu.cpp:124-160", code: "  // Steering: a locked cluster's remaining members stay with the owning core;\n  // otherwise the next cluster goes to the nearest ready lane from the\n  // round-robin pointer, so a core that drains its work sooner takes the next\n  // cluster instead of the launch waiting on a busy neighbour. One CTA per\n  // cycle — the launch bus carries a single beat. A lane is ready when its\n  // transport has room and the core holds fewer than LAUNCH_CREDITS CTAs it\n  // has not yet admitted.\n  auto lane_ready = [&](uint32_t c) {\n    return !bus_out.at(c).full() && inflight_[c] < LAUNCH_CREDITS;\n  };\n  uint32_t target = num_cores;\n  if (cluster_locked_) {\n    if (lane_ready(cluster_core_)) {\n      target = cluster_core_;\n    }\n  } else {\n    for (uint32_t k = 0; k < num_cores; ++k) {\n      uint32_t c = (rr_ptr_ + k) % num_cores;\n      if (lane_ready(c)) {\n        target = c;\n        break;\n      }\n    }\n  }\n  if (target == num_cores)\n    return; // no ready lane this cycle\n  kmu_req_t req{};\n  if (!this->next_cta(&req, target))\n    return;\n  // the lane slice ticks after the KMU and registers the CTA into the core\n  bus_out.at(target).send(req, 0);\n  ++inflight_[target];\n  if (!cluster_locked_) {\n    // Message complete: advance past the granted core.\n    rr_ptr_ = (target + 1) % num_cores;\n  }\n}" },
  sched_idle: { ref: "sim/simx/core.cpp:538-540", code: "    if (!any_cand) {\n      ++perf_stats_.sched_idle;\n    }" },
  csr_core: { ref: "sim/simx/csr_unit.cpp:136-138", code: "      case VX_DCR_MPM_CLASS_CORE: {\n        switch (addr) {\n        CSR_READ_64(VX_CSR_MPM_SCHED_IDLE, core_perf.sched_idle);" }
};

  D.sweep = {
    source: 'project/results/ctrl_link_sweep.csv',
    clusters: 2, coresPerCluster: 2,
    // [latency, credits, n, perfCycles, wallCycles, idleCycles, instrs]
    rows: [[1, 1, 32, 29240, 29244, 18, 47936], [16, 1, 32, 29225, 29244, 78, 47936], [64, 1, 32, 29177, 29244, 270, 47936], [256, 1, 32, 29125, 29384, 1038, 47936], [1024, 1, 32, 29221, 33527, 17226, 47936], [2048, 1, 32, 29232, 65540, 145236, 47936], [1, 2, 32, 29240, 29244, 18, 47936], [16, 2, 32, 29225, 29244, 78, 47936], [64, 2, 32, 29177, 29244, 270, 47936], [256, 2, 32, 29125, 29384, 1038, 47936], [1024, 2, 32, 29125, 30152, 4110, 47936], [2048, 2, 32, 29179, 34279, 20402, 47936], [1, 4, 32, 29240, 29244, 18, 47936], [16, 4, 32, 29225, 29244, 78, 47936], [64, 4, 32, 29177, 29244, 270, 47936], [256, 4, 32, 29125, 29384, 1038, 47936], [1024, 4, 32, 29125, 30152, 4110, 47936], [2048, 4, 32, 29125, 31176, 8206, 47936], [1, 2, 16, 5042, 5047, 22, 7552], [16, 2, 16, 5027, 5047, 82, 7552], [64, 2, 16, 4979, 5047, 274, 7552], [256, 2, 16, 4927, 5187, 1042, 7552], [1024, 2, 16, 4927, 5955, 4114, 7552], [2048, 2, 16, 4937, 8413, 13912, 7552]],
  };

  /* The annotated run: logs/sweeps/ctrl_link_sweep/L2048_D1_n32.log, lines copied as they appear. */
  D.logFile = 'logs/sweeps/ctrl_link_sweep/L2048_D1_n32.log';   // git-ignored in the project repo (scripts/sgemm_sweep.sh:13)
  D.logLines = [
    { n: 1, text: 'CONFIGS=-DVX_CFG_KMU_LINK_LATENCY=2048 -DVX_CFG_KMU_LAUNCH_CREDITS=1 -DVX_CFG_L2_SIZE=524288 -DVX_CFG_NUM_CLUSTERS=2 -DVX_CFG_NUM_CORES=2 -DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE',
      by: 'ci/blackbox.sh:207', tag: 'blackbox',
      note: 'The `CONFIGS` string `blackbox.sh` will hand to `make`. `--clusters`, `--cores`, `--l2cache` and `--l3cache` were turned into `-D` flags ({{ci/blackbox.sh:76-81}}); the two chiplet knobs and `VX_CFG_L2_SIZE` arrived in the caller\'s `CONFIGS` environment variable ({{ci/blackbox.sh:61}}). Keep this line with every result.' },
    { n: 3, text: 'Running: OPTS="-n32" CONFIGS="…" make -C "./ci/../tests/regression/sgemm" run-simx', elided: 'the CONFIGS string is repeated here; elided for width',
      by: 'ci/blackbox.sh:171', tag: 'blackbox',
      note: 'The run goes through the app\'s own Makefile; `--args=-n32` became `OPTS`. (Line 2 of the log is the same command for the `runtime-simx` build step.)' },
    { n: 22, text: 'LD_LIBRARY_PATH=/work/vortex/build/sw/runtime:/opt/vortex-tools/llvm-vortex/lib:/opt/vortex-tools/mesa-vortex/lib VORTEX_DRIVER=simx ./sgemm -n32',
      by: 'tests/regression/common.mk:245', tag: 'make',
      note: '`make` echoes its recipe. `VORTEX_DRIVER=simx` is what selects the SimX backend: the stub library reads it and `dlopen`s `libvortex-simx.so` ({{sw/runtime/stub/vortex.cpp:57-61}}). This is the host-linked path.' },
    { n: 23, text: 'sgemm vortex2: 32x32',
      by: 'tests/regression/sgemm/main.cpp:74', tag: 'app',
      note: 'The application\'s own banner. Everything from here to `PASSED!` is the process running the simulation.' },
    { n: 24, text: 'LAUNCH: wall_cycles=65540, core_idle_cycles=145236, cores=4',
      by: 'sim/simx/processor.cpp:394', tag: 'simx', key: 'launch',
      note: 'Printed once per `run()` by SimX itself, from the simulation thread, so it appears before the host sees the launch event complete. `wall_cycles` is the platform clock from start to done; `core_idle_cycles` sums, over the 4 cores, wall-clock minus that core\'s busy cycles ({{sim/simx/processor.cpp:389-393}}). Here the 4 cores had 4 x 65,540 = 262,160 core-cycles available and about 55% were idle (derived).' },
    { n: 25, text: 'Elapsed: 268 ms',
      by: 'tests/regression/sgemm/main.cpp:134', tag: 'app',
      note: 'Host wall-clock time for the enqueue-and-wait, in milliseconds. It measures how long the simulator ran on your machine, not simulated time.' },
    { n: 26, text: 'PERF: instrs=47936, cycles=29232, IPC=1.640',
      by: 'sw/runtime/common/perf.cpp:886', tag: 'runtime', key: 'perf',
      note: 'Printed by the runtime when the app calls `vx_device_dump_perf` ({{tests/regression/sgemm/main.cpp:156}}). `instrs` is summed over cores; `cycles` is the **largest per-core MCYCLE** ({{sw/runtime/common/perf.cpp:361}}); IPC is their ratio. It is read after the run, over the DCR path described below.' },
    { n: 27, text: 'PASSED!',
      by: 'tests/regression/sgemm/main.cpp:163', tag: 'app',
      note: 'The app compared the result against a CPU reference.' },
  ];

  /* The two entry points, compared. */
  D.compare = [
    { aspect: 'What you run', host: '`./ci/blackbox.sh --driver=simx --app=...` (or `make run-simx` in an app directory)', alone: '`build/sim/simx/simx [-d] [-p port] [-V] <program>` ({{sim/simx/main.cpp:40}})' },
    { aspect: 'How SimX is reached', host: 'A host app calls the runtime. The stub loads `libvortex-simx.so`, which links `libsimx.so` ({{sw/runtime/simx/Makefile:17}})', alone: '`main()` builds a `Processor` directly ({{sim/simx/main.cpp:96}})' },
    { aspect: 'Who writes the launch DCRs', host: 'The runtime\'s `vx_enqueue_launch`, through the command-processor model ([launch page](#/launch))', alone: '`main()` itself, hard-coded to one 1x1x1 grid of 1-thread blocks ({{sim/simx/main.cpp:107-122}})' },
    { aspect: 'Who starts the kernel', host: 'The `vortex_start` hook runs `processor_.run()` on a `std::async` thread ({{sw/runtime/simx/vortex.cpp:210-212}})', alone: 'The first call to `processor.cycle()` does the reset and `Kmu::start` lazily ({{sim/simx/processor.cpp:493-498}})' },
    { aspect: 'The loop', host: '`ProcessorImpl::run()`: tick until no cluster is running and the platform is idle ({{sim/simx/processor.cpp:358-386}})', alone: '`while (processor.cycle())`, with a COUT drain, an HTIF monitor or a debug-transport server in the loop ({{sim/simx/main.cpp:195-231}})' },
    { aspect: 'Program image', host: 'A `.vxbin` loaded by the runtime into device memory through the command processor', alone: 'ELF, `.vxbin`, `.bin` or `.hex` loaded straight into the RAM model ({{sim/simx/main.cpp:127-148}})' },
    { aspect: 'Prints `LAUNCH:`', host: 'Yes, from `run()`', alone: 'No. `cycle()` has no accounting ({{sim/simx/processor.cpp:488-502}})' },
    { aspect: 'Prints `PERF:`', host: 'Only if the app calls `vx_device_dump_perf`', alone: 'No. Nothing in `main.cpp` reads the counters' },
    { aspect: 'Exit code', host: 'The app\'s own; `run()`\'s return value is dropped by the async lambda', alone: 'Read from memory after the run: `ram.read(&exitcode, VX_MEM_IO_EXIT_CODE, 4)` ({{sim/simx/main.cpp:243}})' },
    { aspect: 'Typically used for', host: 'Every `blackbox.sh` run, regression apps, the study\'s sweeps', alone: 'Single-binary programs: ISA tests under HTIF, the debug module with OpenOCD/GDB ({{docs/kernel_debugging.md:76}})' },
  ];

  /* Click-through detail for the entry-point diagram. */
  D.details = {
    a1: { title: 'ci/blackbox.sh', layer: 'config',
      body: 'Turns flags into `CONFIGS` and environment variables, builds the SimX runtime, then runs the app\'s `run-simx` target. `--perf=N` sets `VORTEX_PROFILING` and `--debug=N` rebuilds SimX with tracing; see the counters and debugging sections.',
      refs: ['ci/blackbox.sh:82-83', 'ci/blackbox.sh:207-210', 'ci/blackbox.sh:171'] },
    a2: { title: 'Host application', layer: 'app',
      body: 'A normal C++ program using the `vortex2.h` API. It never includes anything from `sim/`. At the end it usually calls `vx_device_dump_perf`, which is the only thing that prints the `PERF:` lines. See the [software page](#/software).',
      refs: ['tests/regression/sgemm/main.cpp:156'] },
    a3: { title: 'Stub library, libvortex.so', layer: 'runtime',
      body: 'Picks the backend at the first `vx_device_open`: it reads `VORTEX_DRIVER` (default `simx`) and `dlopen`s `libvortex-<name>.so`. Switching driver is an environment variable, not a rebuild of the app.',
      refs: ['sw/runtime/stub/vortex.cpp:57-61'] },
    a4: { title: 'libvortex-simx.so, class vx_device', layer: 'runtime',
      body: 'The SimX backend. `vx_device` owns the RAM model, a `Processor` and a software `CommandProcessor` whose hooks are wired to SimX: DCR reads and writes, start, busy. It is a transport layer; device memory management lives in the common runtime.',
      refs: ['sw/runtime/simx/vortex.cpp:46-54', 'sw/runtime/simx/vortex.cpp:196-216', 'sw/runtime/simx/vortex.cpp:222-225'] },
    a5: { title: 'libsimx.so', layer: 'simx',
      body: 'Every SimX object compiled without `main.cpp`. The runtime library links it with `-lsimx`; the standalone `simx` binary links the same objects plus `main.o`. That is why the two paths model identical hardware.',
      refs: ['sim/simx/Makefile:222', 'sim/simx/Makefile:238', 'sw/runtime/simx/Makefile:17'] },
    async: { title: 'Launch on a worker thread', layer: 'simx',
      body: 'When the command processor pulses start, the hook launches `processor_.run()` with `std::async`. `vortex_busy` polls the future. The DCR and memory hooks `wait()` on that future first, so the host cannot touch the device while a kernel is running.',
      refs: ['sw/runtime/simx/vortex.cpp:196-216', 'sim/common/cmd_processor.cpp:406-421'] },
    b1: { title: 'simx program', layer: 'simx',
      body: 'Standalone binary. Options accepted by `getopt` are `s`, `h`, `d`, `p` and `V`. `-s` is parsed into `showStats`, which nothing reads, so it has no effect at this commit.',
      refs: ['sim/simx/main.cpp:39-40', 'sim/simx/main.cpp:51', 'sim/simx/main.cpp:43'] },
    b2: { title: 'main(): DCRs and image', layer: 'simx',
      body: 'Writes a fixed kernel descriptor (grid 1x1x1, block 1x1x1, block size 1) and loads the program image. An ELF carries its own entry point; flat images load at 0x80000000.',
      refs: ['sim/simx/main.cpp:101-122', 'sim/simx/main.cpp:124-149'] },
    b3: { title: 'processor.cycle()', layer: 'simx',
      body: 'One tick per call. The first call after construction or `reset()` runs `launch_reset` and `Kmu::start` for you, so the caller needs no explicit start. It returns `any_running()`, which the loop tests.',
      refs: ['sim/simx/processor.cpp:488-502', 'sim/simx/main.cpp:228'] },
    b4: { title: 'Per-tick helpers', layer: 'simx',
      body: 'Plain mode drains the COUT ring every cycle (no host runtime exists to do it). HTIF mode stops when the test writes `tohost`. Debug mode (`-d`) ticks only while the hart is not halted and serves OpenOCD over remote bitbang.',
      refs: ['sim/simx/main.cpp:224-231', 'sim/simx/main.cpp:215-222', 'sim/simx/main.cpp:154-213'] },
    band: { title: 'Processor and ProcessorImpl', layer: 'compute',
      body: 'Both paths end here. `Processor` is a thin wrapper; `ProcessorImpl` builds the `Kmu`, clusters, L3 and DRAM model in its constructor. See the [hierarchy page](#/hierarchy) for the tree and the [SimX page](#/simx) for the engine.',
      refs: ['sim/simx/processor.cpp:42-53', 'sim/simx/processor.cpp:612-614'] },
  };

  /* What survives between launches. Every row cites the code that decides it. */
  D.resetKept = [
    { what: 'KMU progress: `running_`, `cta_id_`, `rr_ptr_`, `inflight_`, the cluster lock', state: 'Reset', why: 'Zeroed by `Kmu::on_reset` ({{sim/simx/kmu/kmu.cpp:55-62}}).' },
    { what: 'KMU kernel descriptor: PC, dims, block size, LMEM size, warp step, cluster dim', state: 'Kept', why: 'Written by `dcr_write` before `run()`, so `on_reset` must not clear it ({{sim/simx/kmu/kmu.cpp:46-50}}).' },
    { what: 'KMU `ctx_id_` (launch identity)', state: 'Kept, +1 per start', why: 'Free-running from device reset so consecutive launches stay distinct ({{sim/simx/kmu/kmu.cpp:99}}).' },
    { what: 'Core PerfStats: MCYCLE and every MPM counter', state: 'Kept', why: 'They accumulate from device reset; clearing them would make each dump show only the last launch ({{sim/simx/core.cpp:466-470}}).' },
    { what: 'ProcessorImpl `perf_mem_reads_/writes_/latency_`', state: 'Kept', why: '"The MPM counters run from device reset" ({{sim/simx/processor.cpp:450}}). Only the pending-read gauge is zeroed, and only by a full `reset()` ({{sim/simx/processor.cpp:484}}).' },
    { what: 'L3 cache and DRAM model, when the CP DMA is an LLC client', state: 'Kept', why: 'Built under `LaunchKeepScope` so a host transfer\'s line fills survive the launch reset ({{sim/simx/processor.cpp:59}}, {{sim/simx/processor.cpp:127}}). On by default whenever the LLC is a single L2 or the L3 ({{VX_config.toml:252-253}}).' },
    { what: 'Everything else (cores, schedulers, L1, L2, channels, link buffers)', state: 'Reset', why: '`reset_launch()` runs `do_reset` on every object not built with the keep flag ({{sim/common/simobject.h:1214-1221}}).' },
    { what: 'Whole machine, when the CP is not an LLC client', state: 'Reset', why: '`launch_reset()` falls back to a full `reset()` ({{sim/simx/processor.cpp:434-437}}), so cache contents do not carry over.' },
  ];

  /* Performance-counter classes. `perf` is the --perf=N value (ci/blackbox.sh:36-37). */
  D.perfClasses = [
    { id: 0, name: 'BASE', konst: 'VX_DCR_MPM_CLASS_BASE', flag: '0 (default)',
      reports: 'Only MCYCLE and MINSTRET, which every class also reads. This is what a run prints with no `--perf`.',
      printed: ['PERF: instrs=<sum>, cycles=<max over cores>, IPC=<ratio>'],
      owner: 'Core::PerfStats `cycles`, `instrs`',
      sources: ['sim/simx/core.cpp:486-488|cycles++', 'sim/simx/core.cpp:1180|instrs++', 'sim/simx/csr_unit.cpp:125-126|CSR read'],
      printRefs: ['sw/runtime/common/perf.cpp:885-886'],
      note: 'The summary line is printed after every class, not only BASE ({{sw/runtime/common/perf.cpp:885-886}}).' },
    { id: 1, name: 'CORE', konst: 'VX_DCR_MPM_CLASS_CORE', flag: '1',
      reports: 'Scheduler occupancy, SIMT utilisation, pipeline stalls by stage, instruction mix, branches and divergence, loads and stores with average latency.',
      printed: [
        'PERF: core<N>: scheduler: idle=..%, occupancy=.. (..%), simt_util=.. (..%)',
        'PERF: core<N>: stalls: fetch=..%, ibuf=..%, scrb=..%, opds=..%, alu=..%, lsu=..%, sfu=..%[, fpu=..%][, tcu=..%]',
        'PERF: core<N>: inst_mix: alu=..%, lsu=..%, sfu=..%[, fpu=..%][, tcu=..%]',
        'PERF: core<N>: branches: total=.., divergent=.. (rate=..%)',
        'PERF: core<N>: memory: ifetch_lat=.., load_lat=.., loads=.., stores=..',
        'PERF: core<N>: instrs=.., cycles=.., IPC=..',
        '(then the same five lines without "core<N>", as totals)'],
      owner: 'Core::PerfStats (one per core)',
      sources: ['sim/simx/core.cpp:496-497|active/stalled warps', 'sim/simx/core.cpp:535-539|issued, sched_idle', 'sim/simx/core.cpp:651|fetch stall', 'sim/simx/core.cpp:758-763|FU stalls', 'sim/simx/core.cpp:1170-1180|inst mix', 'sim/simx/alu_unit.cpp:400|branches', 'sim/simx/wctl_unit.cpp:131|divergence', 'sim/simx/lsu_unit.cpp:815-817|loads, stores', 'sim/simx/csr_unit.cpp:136-167|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:408-541'],
      note: 'The per-core lines appear only when there is more than one core ({{sw/runtime/common/perf.cpp:408}}); the totals always do. Stall percentages for the back-end stages are divided by `cycles x ISSUE_WIDTH` ({{sw/runtime/common/perf.cpp:411}}).' },
    { id: 3, name: 'ICACHE', konst: 'VX_DCR_MPM_CLASS_ICACHE', flag: '3',
      reports: 'Instruction-cache reads, read misses and MSHR stalls, once per socket.',
      printed: ['PERF: core<first core of socket>: icache: reads=.., miss=.. (hit=..%), mshr_st=.. (utility=..%)', 'PERF: icache: disabled'],
      owner: 'Cache::PerfStats, summed over the socket\'s I-cache banks',
      sources: ['sim/simx/socket.cpp:452-455|Socket::perf_stats', 'sim/simx/mem/cache.h:61|Cache::PerfStats', 'sim/simx/mem/cache.cpp:1341-1342|reads/writes', 'sim/simx/csr_unit.cpp:170-177|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:545-562'],
      note: 'The runtime queries one representative core per socket ({{sw/runtime/common/perf.cpp:549-551}}); the line is labelled with that core\'s id, not the socket id.' },
    { id: 4, name: 'DCACHE', konst: 'VX_DCR_MPM_CLASS_DCACHE', flag: '4',
      reports: 'L1 data-cache requests, read and write misses, evictions and bank stalls, once per socket.',
      printed: ['PERF: core<first core of socket>: dcache: reqs=.., miss_r=.. (hit=..%), miss_w=.. (hit=..%), evicts=.., bank_st=.. (utility=..%)', 'PERF: dcache: disabled'],
      owner: 'Cache::PerfStats of the socket\'s D-cache',
      sources: ['sim/simx/socket.cpp:452-455|Socket::perf_stats', 'sim/simx/mem/cache.cpp:1293-1297|miss counting', 'sim/simx/csr_unit.cpp:178-189|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:564-585'],
      note: '' },
    { id: 5, name: 'L2CACHE', konst: 'VX_DCR_MPM_CLASS_L2CACHE', flag: '5',
      reports: 'The same cache counters for each cluster\'s L2.',
      printed: ['PERF: core<first core of cluster>: l2cache: reqs=.., miss_r=.. (hit=..%), miss_w=.. (hit=..%), evicts=..', 'PERF: l2cache: disabled'],
      owner: 'Cache::PerfStats, via Cluster::perf_stats',
      sources: ['sim/simx/cluster.cpp:483-484|Cluster::perf_stats', 'sim/simx/csr_unit.cpp:190-201|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:587-608'],
      note: 'One line per cluster, so with the study\'s chiplets-as-clusters mapping this is the per-chiplet L2 view.' },
    { id: 6, name: 'L3CACHE', konst: 'VX_DCR_MPM_CLASS_L3CACHE', flag: '6',
      reports: 'The shared L3, one line.',
      printed: ['PERF: l3cache: reqs=.., miss_r=.. (hit=..%), miss_w=.. (hit=..%), evicts=..', 'PERF: l3cache: disabled'],
      owner: 'ProcessorImpl::PerfStats `l3cache`',
      sources: ['sim/simx/processor.cpp:602|l3cache_->perf_stats()', 'sim/simx/csr_unit.cpp:202-212|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:610-625'],
      note: 'The L2-to-L3 path is the planned data link, so this is where its traffic shows up first.' },
    { id: 7, name: 'MEM', konst: 'VX_DCR_MPM_CLASS_MEM', flag: '7',
      reports: 'Per-core local memory and coalescer counters, per-core TLB/PTW counters when virtual memory is on, and the global off-chip memory traffic and average latency.',
      printed: [
        'PERF: core<N>: lmem: reqs=.., bank_stalls=.. (utility=..%)',
        'PERF: core<N>: coalescer: misses=..',
        'PERF: core<N>: vm: tlb_reads=.., hit=..%, evicts=.., ptw_walks=.., ptw_avg_lat=..   (VM builds only)',
        'PERF: memory: reqs=.. (r=.., w=..), lat=.. cyc, bank_st=.. (utility=..%)'],
      owner: 'ProcessorImpl `perf_mem_*`, Memory::PerfStats, LocalMem::PerfStats, MemCoalescer::PerfStats',
      sources: ['sim/simx/processor.cpp:227-232|reads/writes counted on request delivery', 'sim/simx/processor.cpp:385|latency += pending reads', 'sim/simx/mem/memory.cpp:77|bank_stalls', 'sim/simx/mem/local_mem.cpp:215|lmem reads', 'sim/simx/mem/mem_coalescer.cpp:286|coalescer misses', 'sim/simx/csr_unit.cpp:213-241|CSR reads'],
      printRefs: ['sw/runtime/common/perf.cpp:627-669'],
      note: 'Memory latency is the sum, over every cycle, of reads in flight, divided by reads ({{sw/runtime/common/perf.cpp:665-666}}); the gauge is bumped and dropped in the DRAM port callbacks ({{sim/simx/processor.cpp:225-237}}).' },
    { id: 11, name: 'TCU, DXA, RASTER, TEX, OM, RTU', konst: 'VX_DCR_MPM_CLASS_TCU (11), _RASTER (12), _TEX (13), _OM (14), _RTU (15), _DXA (16)', flag: '11 to 16',
      reports: 'Counters for the extension units. Each class is compiled in only when its `VX_CFG_EXT_*_ENABLE` is set; otherwise the runtime prints "<unit> not supported".',
      printed: ['PERF: TCU not supported   (and the same for TEX, RASTER, OM, RTU when absent)'],
      owner: 'Per-unit PerfStats (tcu_unit, dxa_core, ...)',
      sources: ['sim/simx/csr_unit.cpp:242-251|TCU', 'sim/simx/csr_unit.cpp:252-264|DXA'],
      printRefs: ['sw/runtime/common/perf.cpp:706-710'],
      note: 'Outside the launch-path study. See the [subsystems page](#/subsystems).' },
  ];

  /* The path a counter takes from SimX to the PERF line. */
  D.readPath = [
    { step: 'App', what: 'Calls `vx_device_dump_perf(dev, stdout)` after the run. The class comes from the `VORTEX_PROFILING` environment variable, which `blackbox.sh` sets from `--perf=N`.', refs: ['tests/regression/sgemm/main.cpp:156', 'sw/runtime/common/perf.cpp:44-46', 'ci/blackbox.sh:210'] },
    { step: 'Runtime', what: '`vx_device_mpm_query` builds a DCR tag, `class << 22 | csr_id << 16 | core`, and reads a 64-bit value as two 32-bit halves (low at `csr_id`, high at `csr_id + 32`).', refs: ['sw/runtime/common/perf.cpp:265-287'] },
    { step: 'Host-side CP model', what: 'The read goes through the command processor to the `vortex_dcr_read` hook, which first waits for any running kernel to finish.', refs: ['sw/runtime/simx/vortex.cpp:203-209'] },
    { step: 'ProcessorImpl, Cluster, Socket', what: 'The read is passed down the tree. The socket matches the core id in the low bits of the tag and hands `tag >> 16` to that core.', refs: ['sim/simx/processor.cpp:577-582', 'sim/simx/cluster.cpp:609-613', 'sim/simx/socket.cpp:489-499'] },
    { step: 'Core', what: '`Core::dcr_read` splits the tag into class and counter index, installs the class as `mpm_class_` for the duration of the call, and reads the CSR.', refs: ['sim/simx/core.cpp:1226-1237'] },
    { step: 'CsrUnit', what: 'A switch on the class returns one field of a `PerfStats` struct. The struct is copied on every CSR read, so a new field is picked up automatically.', refs: ['sim/simx/csr_unit.cpp:51', 'sim/simx/csr_unit.cpp:128-136'] },
  ];

  /* Debug macros (sim/simx/debug.h). Counts are grep results over sim/simx for the literal call `DT(<level>,` / `DP(<level>,`. */
  D.debugMacros = [
    { macro: '`DP(lvl, x)`', header: '`DEBUG `', cycle: 'no', use: 'Object-level debug message. Ends the line.' },
    { macro: '`DPH` / `DPN`', header: '`DEBUG ` / none', cycle: 'no', use: 'Start a line / continue a line, for multi-part messages.' },
    { macro: '`DT(lvl, x)`', header: '`TRACE ` + cycle', cycle: 'yes, 10 wide', use: 'Cycle-stamped trace line. This is what the pipeline trace uses.' },
    { macro: '`DTH` / `DTN`', header: '`TRACE ` + cycle / none', cycle: 'yes / no', use: 'Start / continue a trace line.' },
  ];
  D.debugLevels = [
    { level: '0', shows: 'Nothing. A build without `--debug` defines `NDEBUG`, so every macro expands to an empty statement.' },
    { level: '1', shows: 'Almost nothing: two `DP(1, ...)` call sites in `sim/simx`.' },
    { level: '2', shows: 'No `DT(2, ...)` or `DP(2, ...)` call sites exist. `--debug=2` prints what level 1 does.' },
    { level: '3', shows: 'The pipeline trace: 100 `DT(3, ...)` sites (schedule, fetch, decode, issue, commit, memory requests) plus 6 `DP(3, ...)` sites. This is the useful level.' },
    { level: '4', shows: 'Level 3 plus 36 `DT(4, ...)` sites, such as the I-buffer stall.' },
  ];

  /* Where to add things. */
  D.recipes = [
    {
      id: 'knob', label: 'Config knob', concept: { text: 'Config, build and run', href: '#/controls' },
      intro: 'A knob is one line in `VX_config.toml`, read in SimX as a `VX_CFG_*` macro. The two chiplet knobs added in 532d749 are the template: copy their shape.',
      files: [
        { chip: 'VX_config.toml:372-381', what: 'Add the key to the `[chiplet]` section (after line 381), with a comment that says the unit and what the stock value means.' },
        { chip: 'sim/simx/kmu/kmu.h:59-60', what: 'Read it as a `static constexpr` and `static_assert` its range, exactly like `LAUNCH_CREDITS`. A `constexpr` lets `if constexpr` compile the stock value to stock code.' },
        { chip: 'sim/simx/processor.cpp:89-90', what: 'Or consume it where the object is wired, as `ctrl_link_extra` does.' },
        { chip: 'AGENTS.md:55-56', what: 'After a toml edit, re-run `../configure` from `build/`. The generated header is only rebuilt when the toml is newer, and a stale header silently runs the old value.' },
      ],
      sketches: [
        { title: 'Sketch, not in the repo: a new knob (VX_config.toml)', lang: 'toml', code:
`[chiplet]
# ... existing VX_CFG_KMU_LINK_LATENCY and VX_CFG_KMU_LAUNCH_CREDITS ...
# Launch target policy. 0 is stock round-robin over every core; 1 is a static
# contiguous slice of the grid per cluster.
VX_CFG_KMU_POLICY = 0` },
        { title: 'Sketch, not in the repo: reading it (sim/simx/kmu/kmu.h, beside LAUNCH_CREDITS)', lang: 'cpp', code:
`static constexpr uint32_t POLICY = VX_CFG_KMU_POLICY;
static_assert(POLICY <= 1, "unknown KMU launch policy");` },
        { title: 'Sketch: setting it for one run (from build/, as the sweep script does)', lang: 'sh', code:
`CONFIGS="-DVX_CFG_KMU_POLICY=1" ./ci/blackbox.sh --driver=simx --app=sgemm \\
  --clusters=2 --cores=2 --l2cache --l3cache --args=-n32` },
      ],
      model: ['project/scripts/sgemm_sweep.sh:38-40'], excerpts: ['toml_chiplet', 'kmu_credits'],
      pitfalls: [
        'The first line of every sweep log is the `CONFIGS` string. A knob that is not in that line was not set; compare it to the log before trusting a result.',
        'Every key takes the `VX_CFG_` prefix ({{AGENTS.md:115}}). Do not add `-D` overrides to a Makefile to work around a stale header ({{AGENTS.md:56}}).',
        'A knob whose value feeds a size (a queue depth, an MSHR count) usually needs an `"expr: ..."` line too. See the pitfall in the link-latency recipe.',
      ],
    },
    {
      id: 'link', label: 'Link latency', concept: { text: 'Memory hierarchy and link latencies', href: '#/memory' },
      intro: 'The control link already works this way: a `DelayBuffer` is inserted in front of the 1-cycle slice when the latency is above 1 ({{sim/simx/processor.cpp:89-103}}). The L1 and L2 links use the same buffer in both directions ({{sim/simx/cluster.cpp:126-143}}). The L2-to-L3 binding has none today ({{sim/simx/processor.cpp:177-182}}); that is where the planned data link goes.',
      files: [
        { chip: 'sim/simx/processor.cpp:177-182', what: 'Replace the two direct `bind` calls per cluster port with a request buffer and a response buffer.' },
        { chip: 'sim/simx/cluster.cpp:126-143', what: 'The model to copy: `if constexpr (LATENCY != 0)`, one `DelayBuffer<MemReq>` and one `DelayBuffer<MemRsp>`, bound In/Out in each direction.' },
        { chip: 'sim/simx/delay_buffer.h:23-50', what: 'The semantics: a packet that enters on cycle t leaves on t + latency, one per cycle; the latency must be at least 1; capacity grows with the latency.' },
        { chip: 'VX_config.toml:113-117', what: 'Little\'s-law expressions that size the miss-tracking queues. They already include `2 * VX_CFG_L2_LINK_LATENCY`; a new link latency needs a term here.' },
        { chip: 'VX_config.toml:344', what: 'The existing `VX_CFG_L2_LINK_LATENCY = 0` and its comment: the model for the knob text.' },
      ],
      sketches: [
        { title: 'Sketch, not in the repo: a data link on the L2 to L3 ports (sim/simx/processor.cpp, replacing lines 177-182)', lang: 'cpp', code:
`// VX_CFG_DATA_LINK_LATENCY: cycles each way, 0 = stock (direct bind).
for (uint32_t i = 0; i < VX_CFG_NUM_CLUSTERS; ++i) {
  for (uint32_t j = 0; j < VX_CFG_L2_MEM_PORTS; ++j) {
    uint32_t p = i * VX_CFG_L2_MEM_PORTS + j;
    auto& req_src = clusters_.at(i)->mem_req_out.at(j);
    auto& rsp_dst = clusters_.at(i)->mem_rsp_in.at(j);
    if constexpr (VX_CFG_DATA_LINK_LATENCY != 0) {
      snprintf(sname, 100, "data-link-req%d.%d", i, j);
      auto req_link = DelayBuffer<MemReq>::Create(sname, VX_CFG_DATA_LINK_LATENCY);
      snprintf(sname, 100, "data-link-rsp%d.%d", i, j);
      auto rsp_link = DelayBuffer<MemRsp>::Create(sname, VX_CFG_DATA_LINK_LATENCY);
      req_src.bind(&req_link->In);
      req_link->Out.bind(&l3cache_->core_req_in.at(p));
      l3cache_->core_rsp_out.at(p).bind(&rsp_link->In);
      rsp_link->Out.bind(&rsp_dst);
    } else {
      req_src.bind(&l3cache_->core_req_in.at(p));
      l3cache_->core_rsp_out.at(p).bind(&rsp_dst);
    }
  }
}` },
        { title: 'Sketch: size the miss queues for the longer round trip (VX_config.toml:113)', lang: 'toml', code:
`mem_bytes_in_flight = "expr: ($VX_CFG_PLATFORM_MEMORY_PEAK_BW // $VX_CFG_PLATFORM_CLOCK_RATE) * ($VX_CFG_PLATFORM_MEMORY_LATENCY + 2 * $VX_CFG_DATA_LINK_LATENCY)"` },
      ],
      model: ['sim/simx/cluster.cpp:126-143', 'sim/simx/socket.cpp:333-345', 'sim/simx/processor.cpp:113-121'], excerpts: ['dlybuf_req'],
      pitfalls: [
        'The control link inserts `latency - 1` extra cycles because its slice already costs one ({{sim/simx/processor.cpp:90}}). A link with no slice gets the full latency from the `DelayBuffer`, which asserts it is at least 1 ({{sim/simx/delay_buffer.h:40}}).',
        'A `DelayBuffer` moves one packet per cycle per direction. It adds latency, not a bandwidth limit; for bandwidth see the new-SimObject recipe.',
        'Latency changes the bytes in flight. `mem_bytes_in_flight` sets the L2 and L3 MSHR depths ({{VX_config.toml:337}}, {{VX_config.toml:362}}); if the link term is missing those [[mshr|MSHR]] depths stay at their floors and a long link can look bandwidth-limited for the wrong reason.',
        'Why a `DelayBuffer` and not a multi-cycle `RegSlice`: the in-code comment says the slice keeps its 1-cycle registered crossing and extra latency goes in a buffer, "the same way the L2 link is built" ({{sim/simx/processor.cpp:84-88}}). The [SimX page](#/simx) compares them.',
      ],
    },
    {
      id: 'counter', label: 'Perf counter', concept: { text: 'What a run prints, and the launch path', href: '#/launch' },
      intro: 'There are two sizes of change. Counting something in the uncore and printing it beside `LAUNCH:` touches two files. Making it a real MPM counter that `vx_device_dump_perf` can print touches five. Pick the first unless an app must read the value.',
      files: [
        { chip: 'sim/simx/kmu/kmu.cpp:154-155', what: 'Small change: count at the send site, next to `++inflight_[target]`.' },
        { chip: 'sim/simx/processor.cpp:388-396', what: 'Small change: print it in `run()` by appending fields to the `LAUNCH:` line. Keep the existing fields first: the sweep script splits the line on `=` and `,` and reads fields 2 and 4 ({{project/scripts/sgemm_sweep.sh:46-47}}).' },
        { chip: 'sim/simx/processor.cpp:225-237', what: 'Another counting pattern: a `tx_callback` on a channel, as the DRAM read and write counters do.' },
        { chip: 'sim/simx/core.h:40', what: 'Full path, 1 of 5: add the field to `Core::PerfStats`.' },
        { chip: 'sim/simx/core.cpp:538-540', what: 'Full path, 2 of 5: increment it where the event happens (this is where `sched_idle` is counted).' },
        { chip: 'VX_types.toml:683-684', what: 'Full path, 3 of 5: claim a free CSR in `[csr_mpm_core]`. The block uses 0xB03 to 0xB1E; 0xB1F (and 0xB9F for the high half) is unused. The window ends at 0xB1F ({{sim/simx/csr_unit.cpp:128-130}}), so after that the CORE class needs a new class id.' },
        { chip: 'sim/simx/csr_unit.cpp:136-138', what: 'Full path, 4 of 5: add one `CSR_READ_64` line in the CORE class. The macro supplies the high-half address ({{sim/simx/csr_unit.cpp:39-46}}).' },
        { chip: 'sw/runtime/common/perf.cpp:115', what: 'Full path, 5 of 5: add it to `CoreCounters`, query it ({{sw/runtime/common/perf.cpp:375}}), sum it ({{sw/runtime/common/perf.cpp:464}}) and print it ({{sw/runtime/common/perf.cpp:505}}).' },
      ],
      sketches: [
        { title: 'Sketch, not in the repo: count control-link messages and report idle per cluster (small change)', lang: 'cpp', code:
`// sim/simx/kmu/kmu.h: a per-lane counter, and a getter
std::vector<uint64_t> ctas_sent_;      // sized num_cores in the constructor, zeroed in start()
uint64_t ctas_sent(uint32_t lane) const { return ctas_sent_.at(lane); }

// sim/simx/kmu/kmu.cpp, on_tick(), at the send site (kmu.cpp:154-155)
bus_out.at(target).send(req, 0);
++inflight_[target];
++ctas_sent_[target];                  // NEW

// sim/simx/processor.cpp, run(), replacing the idle loop at lines 389-393
std::vector<uint64_t> idle_by_cluster(VX_CFG_NUM_CLUSTERS, 0);
uint64_t idle_cycles = 0;
for (uint32_t i = 0; i < total_cores; ++i) {
  uint64_t busy = core_busy(i) - busy_start[i];
  uint64_t idle = (wall_cycles > busy) ? (wall_cycles - busy) : 0;
  idle_cycles += idle;
  idle_by_cluster[i / cores_per_cluster] += idle;   // NEW
}
std::cout << "LAUNCH: wall_cycles=" << wall_cycles
          << ", core_idle_cycles=" << idle_cycles
          << ", cores=" << total_cores;          // existing fields stay first
for (uint32_t c = 0; c < VX_CFG_NUM_CLUSTERS; ++c)
  std::cout << ", idle_c" << c << "=" << idle_by_cluster[c];   // NEW, appended
std::cout << std::endl;` },
        { title: 'Sketch: the five touch points of an MPM counter (one block per file)', lang: 'cpp', code:
`// 1. sim/simx/core.h, struct Core::PerfStats
uint64_t launch_waits = 0;

// 2. sim/simx/core.cpp, where the event happens (cf. line 539: ++perf_stats_.sched_idle)
++perf_stats_.launch_waits;

// 3. VX_types.toml, [csr_mpm_core]
//    VX_CSR_MPM_LAUNCH_WAITS   = 0xB1F  # cycles waiting for a CTA
//    VX_CSR_MPM_LAUNCH_WAITS_H = 0xB9F

// 4. sim/simx/csr_unit.cpp, inside case VX_DCR_MPM_CLASS_CORE
CSR_READ_64(VX_CSR_MPM_LAUNCH_WAITS, core_perf.launch_waits);

// 5. sw/runtime/common/perf.cpp: CoreCounters field, then in the per-core loop
CHECK_ERR(vx_device_mpm_query(hdevice, mpm_class, VX_CSR_MPM_LAUNCH_WAITS, core_id, &c.launch_waits), { return err; });
//    ... accumulate into tot, and print it in the "scheduler:" or a new line` },
      ],
      model: ['sim/simx/processor.cpp:225-237', 'project/scripts/sgemm_sweep.sh:24-27'], excerpts: ['sched_idle', 'csr_core'],
      pitfalls: [
        'Fields in `Core::PerfStats` are **not** cleared between launches ({{sim/simx/core.cpp:466-470}}). For a per-launch number, snapshot at the top of `run()` and subtract at the end, the way `core_busy` and `busy_start` do ({{sim/simx/processor.cpp:347-353}}).',
        '`tx_callback` fires on delivery, in the endpoint domain\'s context, so a callback should touch only endpoint-side state ({{sim/common/simobject.h:729-732}}). Counting in the sender\'s own `on_tick`, as above, avoids the question.',
        'Model code under `sim/simx` must not use threads, atomics or locks ({{ci/check_simx_mt_boundary.sh:3-8}}); plain members updated from the owning object are fine.',
        'The `PERF_ENABLE` define that `--perf` adds to `CONFIGS` is not read by any SimX source ({{sim/simx/Makefile:136-139}}): counters are always compiled in. Do not wrap your counter in it.',
      ],
    },
    {
      id: 'object', label: 'New SimObject', concept: { text: 'The SimX engine', href: '#/simx' },
      intro: 'A new component is a class derived from `SimObject<Self>` with `SimChannel` ports, created with `Self::Create` and connected with `bind`. `DelayBuffer` is the smallest real example, and it is header-only, so a new header needs no Makefile change. This sketch is a bandwidth limiter for the planned data link.',
      files: [
        { chip: 'sim/simx/delay_buffer.h:27-75', what: 'The model to copy: ports are `SimChannel` members, `on_reset` and `on_tick` are protected, and `friend class SimObject<Self>` is required.' },
        { chip: 'sim/common/simobject.h:1052-1055', what: '`Create` forwards to the platform, which registers the object so it is ticked.' },
        { chip: 'sim/simx/processor.cpp:96-103', what: 'Where an object is created and bound in the uncore: `Create`, then `bind` on both sides.' },
        { chip: 'sim/simx/Makefile:35-37', what: 'Only for a new `.cpp`: add it to `SRCS`, as `kmu/kmu.cpp` is. Header-only needs nothing.' },
        { chip: 'sim/simx/processor.cpp:59', what: 'If the object holds state that must survive launches, create it under a `LaunchKeepScope` (the L3 and DRAM are).' },
      ],
      sketches: [
        { title: 'Sketch, not in the repo: sim/simx/bw_limiter.h, modeled on delay_buffer.h', lang: 'cpp', code:
`#pragma once
#include <cstdint>
#include "types.h"

namespace vortex {

// Forwards at most one packet every \`interval\` cycles.
template <typename Type>
class BwLimiter : public SimObject<BwLimiter<Type>> {
public:
  using Ptr = std::shared_ptr<BwLimiter<Type>>;

  SimChannel<Type> In;
  SimChannel<Type> Out;

  BwLimiter(const SimContext& ctx, const char* name, uint32_t interval)
    : SimObject<BwLimiter<Type>>(ctx, name)
    , In(this, 2)                 // waiting room for two packets
    , Out(this)
    , interval_(interval)
    , next_ok_(0) {}

protected:
  void on_reset() { next_ok_ = 0; }

  void on_tick() {
    uint64_t now = SimPlatform::instance().cycles();
    if (!In.empty() && now >= next_ok_ && Out.try_send(In.peek(), 1)) {
      In.pop();
      next_ok_ = now + interval_;
    }
    if (In.size() == 0) {
      this->tick_sleep();         // a later send into In wakes it again
    }
  }

private:
  uint32_t interval_;
  uint64_t next_ok_;
  friend class SimObject<BwLimiter<Type>>;
};

} // namespace vortex` },
        { title: 'Sketch: wiring it into the data link (processor.cpp, after the DelayBuffer)', lang: 'cpp', code:
`auto lim = BwLimiter<MemReq>::Create("data-link-bw", VX_CFG_DATA_LINK_INTERVAL);
req_link->Out.bind(&lim->In);
lim->Out.bind(&l3cache_->core_req_in.at(p));` },
      ],
      model: ['sim/simx/delay_buffer.h:27-75', 'sim/simx/regslice.h:32-96', 'sim/simx/kmu/kmu.h:43-48'], excerpts: [],
      pitfalls: [
        'Go to sleep only when `In.size() == 0`. `size()` counts packets still on their way in, so a packet in flight keeps the object awake ({{sim/simx/delay_buffer.h:64-67}}).',
        'Tick order matters. The KMU\'s comment says its lane slice "ticks after the KMU" so the packet registers into the core ({{sim/simx/kmu/kmu.cpp:153}}); creation order is the tie-break, which the [SimX page](#/simx) covers.',
        'A leaf object inherits the execution domain that is current when it is created ({{sim/common/simobject.h:265}}). A send into another domain must carry a delay of at least 1 ({{sim/common/simobject.h:756}}), which is why `Out.try_send(..., 1)` has the 1.',
        'One packet per `interval` is a packet rate, not bytes per cycle. To charge bytes, set the next-ok time from the packet\'s size.',
      ],
    },
    {
      id: 'policy', label: 'KMU policy', concept: { text: 'Kernel launch, end to end', href: '#/launch' },
      intro: 'Target selection is 25 lines in `Kmu::on_tick`: build a `lane_ready` test, then pick the first ready lane from the round-robin pointer. Dispatch policies D2 and D4 in {{project/docs/engineering_decisions.md}} change exactly this block.',
      files: [
        { chip: 'sim/simx/kmu/kmu.cpp:124-160', what: 'The block to change: the `lane_ready` lambda, the cluster-lock branch, the round-robin scan, and the pointer update.' },
        { chip: 'sim/simx/kmu/kmu.cpp:19', what: 'The constructor takes only `num_cores`. A policy that knows chiplet boundaries needs the cores-per-cluster value too.' },
        { chip: 'sim/simx/processor.cpp:50-52', what: 'Where the KMU is created. `cores_per_cluster` is computed at line 91, below it, so hoist it.' },
        { chip: 'sim/simx/kmu/kmu.h:105-107', what: '`rr_ptr_` is the only policy state today. Per-chiplet pointers or a "pool" counter (D2) go beside it and are zeroed in `on_reset`.' },
        { chip: 'sim/simx/kmu/kmu.cpp:162-253', what: '`next_cta` fills the message after the target is chosen, so the policy can read `cta_id_` (the id about to be issued) but must not change it.' },
      ],
      sketches: [
        { title: 'Sketch, not in the repo: static contiguous slices (D4a) inside Kmu::on_tick', lang: 'cpp', code:
`// Candidate lanes: all of them (stock), or the owning chiplet's slice.
uint32_t first = 0, count = num_cores;
if constexpr (POLICY == 1) {
  uint32_t total = grid_dim_[0] * grid_dim_[1] * grid_dim_[2];   // CTAs in the grid
  uint32_t chiplet = uint64_t(cta_id_) * num_chiplets_ / total;  // contiguous slice
  first = chiplet * cores_per_chiplet_;
  count = cores_per_chiplet_;
}
uint32_t target = num_cores;
if (cluster_locked_) {
  if (lane_ready(cluster_core_)) target = cluster_core_;          // unchanged
} else {
  for (uint32_t k = 0; k < count; ++k) {
    uint32_t c = first + (rr_ptr_ + k) % count;                   // rotate inside the slice
    if (lane_ready(c)) { target = c; break; }
  }
}
if (target == num_cores) return;                                  // wait: static means no stealing` },
        { title: 'Sketch: the interleaved variant (D4b) changes one line', lang: 'cpp', code:
`uint32_t chiplet = cta_id_ % num_chiplets_;   // CTA id mod chiplets, instead of cta_id_ * C / total` },
        { title: 'Sketch: "chunk, then rebalance" (D2) is the same code with a pool', lang: 'cpp', code:
`// The first (1 - f) of the grid is static; the last f goes to whichever lane is ready.
uint32_t static_ctas = total - (total * POOL_PERCENT) / 100;
bool pooled = (cta_id_ >= static_ctas);
if constexpr (POLICY == 2) {
  if (!pooled) { /* restrict [first, count) to the owning chiplet as above */ }
  else         { first = 0; count = num_cores; }                  // stock scan for the tail
}` },
      ],
      model: ['sim/simx/kmu/kmu.h:105-107', 'project/docs/engineering_decisions.md'], excerpts: ['target'],
      pitfalls: [
        'Cluster locking comes first. When `cluster_dim` is above 1, the rest of a cluster must go to the core that took its first CTA ({{sim/simx/kmu/kmu.cpp:162-168}}), so a policy only chooses the core for each new cluster.',
        'Pick the target **before** `next_cta`, which advances `cta_id_` and the grid walk ({{sim/simx/kmu/kmu.cpp:212}}).',
        'There are no `DT` trace statements in `kmu.cpp` or `cta_dispatcher.cpp` (checked with `grep`). Add `DT(3, ...)` in `on_tick` ({{sim/simx/kmu/kmu.cpp:109}}) before debugging a policy; see the debugging section.',
        'The "same total cores and L2" rule (D5) is set in the sweep script, which divides a 1 MB L2 by the cluster count ({{project/scripts/sgemm_sweep.sh:32-34}}).',
      ],
    },
  ];

  /* Planned work from the project docs, mapped to the code it touches. */
  D.planned = [
    { plan: 'Data link: latency and bandwidth per chiplet-to-L3 path', where: '{{sim/simx/processor.cpp:177-182}}, plus `VX_config.toml` knobs', how: 'Link-latency and new-SimObject recipes', doc: '{{project/docs/checkin.md}} §4' },
    { plan: 'Byte and message counters per link, by message type', where: '{{sim/simx/kmu/kmu.cpp:154-155}} for CTA messages, {{sim/simx/kmu/kmu.h:23-39}} for the format, the lane and credit buffers for credits', how: 'Perf-counter recipe, small change', doc: 'D3 in {{project/docs/engineering_decisions.md}}' },
    { plan: 'Split idle cycles into kernel start and tail; per-chiplet idle', where: '{{sim/simx/processor.cpp:389-396}}', how: 'Perf-counter recipe, small change', doc: '{{project/docs/checkin.md}} §4' },
    { plan: 'Static per-chiplet dispatch, contiguous and interleaved', where: '{{sim/simx/kmu/kmu.cpp:124-160}}', how: 'KMU-policy recipe', doc: 'D4' },
    { plan: '"Chunk, then rebalance" coordinator policy', where: '{{sim/simx/kmu/kmu.cpp:124-160}}', how: 'KMU-policy recipe', doc: 'D2' },
    { plan: 'CTA completion messages and an on-device kernel queue', where: 'The warp-retirement loop in {{sim/simx/cta_dispatcher.cpp:112-120}} (the decision doc names line 118); a credit-style channel and `DelayBuffer` pair modeled on {{sim/simx/processor.cpp:105-122}}; a completion counter in the KMU', how: 'Link-latency and new-SimObject recipes', doc: 'D1' },
  ];
})();
