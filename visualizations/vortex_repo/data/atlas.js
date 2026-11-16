/* Data for the Repo atlas page (page id `atlas`). Owner: A.
   Everything here comes from directory listings (ls/find) of the vortex checkout at 532d749 plus the file named in
   each node's `basis`. Strings go through VX.rich, so `{{path:line}}`, `[[term]]` and backticks work.

   Node fields: name (path relative to the repo root), layer, role (one line), start (1-3 chip specs),
   page (id of the site page that covers it), basis (the doc or header the role was taken from),
   gen (true for generated/instantiated output), kids (children). */
(function () {
  'use strict';
  const D = (window.VX.data.atlas = {});

  // n(name, layer, role, {start, page, basis, gen}, kids)
  const n = (name, layer, role, o, kids) => Object.assign({ name, layer, role, kids: kids || [] }, o || {});

  // ------------------------------------------------------------------ the tree
  const simxSub = [
    n('sim/simx/kmu', 'control', 'The `Kmu` SimObject ([[kmu]]): latches the launch descriptor, walks the grid, and sends one [[cta]] per cycle to a core that has a launch credit.',
      { start: ['sim/simx/kmu/kmu.h:43', 'sim/simx/kmu/kmu.cpp:109'], page: 'launch', basis: 'sim/simx/kmu/kmu.h:23' }),
    n('sim/simx/mem', 'memory', 'The memory objects: `Cache`, `CacheCluster` (L1/L2/L3 wrappers), `Memory` (DRAM), `LocalMem`, the coalescer, and the [[mmu]], [[tlb]] and page-table walker ([[ptw]]).',
      { start: ['sim/simx/mem/cache.h:21', 'sim/simx/mem/memory.h:23', 'sim/simx/mem/local_mem.h:27'], page: 'memory', basis: 'docs/designs/simx_simulator_architecture.md:119' }),
    n('sim/simx/amo', 'memory', 'RISC-V A-extension read-modify-write kernel plus the per-hart LR/SC reservations; owned by the cache banks, so it is not a SimObject.',
      { start: ['sim/simx/amo/amo_unit.h:33'], page: 'subsystems', basis: 'sim/simx/amo/amo_unit.h:33' }),
    n('sim/simx/tcu', 'compute', 'Tensor core (WMMA/WGMMA): micro-op generator, the `TcuUnit` functional unit and its tile buffer. Compiled only when `VX_CFG_EXT_TCU_ENABLE` is set.',
      { start: ['sim/simx/tcu/tcu_unit.h:62', 'sim/simx/tcu/tcu_tbuf.h:37'], page: 'subsystems', basis: 'sim/simx/Makefile:52' }),
    n('sim/simx/dxa', 'compute', 'Async bulk-copy engine ([[dxa]]): a per-core `DxaUnit` (helper inside the core\'s [[sfu]]) feeds a socket-resident `DxaCore`. Opt-in via `VX_CFG_EXT_DXA_ENABLE`.',
      { start: ['sim/simx/dxa/dxa_unit.h:43', 'sim/simx/dxa/dxa_core.h:29'], page: 'subsystems', basis: 'sim/simx/dxa/dxa_core.h:25' }),
    n('sim/simx/rtu', 'compute', 'Ray-tracing unit ([[rtu]]): per-core `RtuUnit`, socket-level `RtuCore` that walks the BVH, intersection and ray-log helpers. Opt-in via `VX_CFG_EXT_RTU_ENABLE`.',
      { start: ['sim/simx/rtu/rtu_unit.h:70', 'sim/simx/rtu/rtu_core.h:34'], page: 'subsystems', basis: 'sim/simx/rtu/rtu_unit.h:14' }),
    n('sim/simx/raster', 'compute', 'Rasterizer model ([[raster]]), one `RasterCore` per cluster. Opt-in via `VX_CFG_EXT_RASTER_ENABLE`.',
      { start: ['sim/simx/raster/raster_core.h:29'], page: 'subsystems', basis: 'docs/designs/graphics_hardware_stack.md:9' }),
    n('sim/simx/tex', 'compute', 'Texture sampler ([[tex]]): per-core `TexUnit`, socket-resident `TexCore`. Opt-in via `VX_CFG_EXT_TEX_ENABLE`.',
      { start: ['sim/simx/tex/tex_unit.h:85', 'sim/simx/tex/tex_core.h:27'], page: 'subsystems', basis: 'docs/designs/graphics_hardware_stack.md:9' }),
    n('sim/simx/om', 'compute', 'Output merger ([[om]]; depth, stencil, blend), one `OmCore` per cluster. Opt-in via `VX_CFG_EXT_OM_ENABLE`.',
      { start: ['sim/simx/om/om_unit.h:72', 'sim/simx/om/om_core.h:28'], page: 'subsystems', basis: 'docs/designs/graphics_hardware_stack.md:9' }),
    n('sim/simx/dtm', 'simx', 'RISC-V debug module, JTAG transport ([[dtm]]) and an OpenOCD remote-bitbang server; used by the standalone `simx -d` mode.',
      { start: ['sim/simx/dtm/debug_module.h:119', 'sim/simx/main.cpp:40'], page: 'subsystems', basis: 'docs/kernel_debugging.md:1' }),
    n('sim/simx/sst', 'simx', '[[sst]] wrapper: an `SST::Component` that owns a SimX `Processor` and steps it once per SST clock. Built only with `USE_SST=1`.',
      { start: ['sim/simx/sst/vortex_simulator.h:21', 'sim/simx/Makefile:117'], page: 'subsystems', basis: 'docs/designs/simx_simulator_architecture.md:151' }),
    n('sim/simx/gem5', 'simx', 'C ABI library plus a [[gem5]] `VortexGPGPU` SimObject; hosts a SimX `Processor` and the `CommandProcessor` inside gem5. Built with `USE_GEM5=1`.',
      { start: ['sim/simx/gem5/vortex_gpgpu.h:14', 'sim/simx/Makefile:127'], page: 'subsystems', basis: 'sim/simx/gem5/vortex_gpgpu.h:14' }),
  ];

  const hwRtl = [
    n('hw/rtl/core', 'rtl', 'Core pipeline: fetch, decode, issue, execute, LSU, commit. `VX_core.sv` is the top.', { start: ['hw/rtl/core/VX_core.sv:20'], page: 'pipeline', basis: 'docs/codebase.md:22' }),
    n('hw/rtl/cache', 'rtl', 'Cache subsystem: banks, MSHR, AMO engine, flush.', { start: ['hw/rtl/cache/VX_cache.sv:16'], page: 'memory', basis: 'docs/codebase.md:23' }),
    n('hw/rtl/mem', 'rtl', 'Memory subsystem: arbiters, adapters, local memory, the global-barrier unit.', { start: ['hw/rtl/mem/VX_lmem_unit.sv:35', 'hw/rtl/mem/VX_gbar_unit.sv:16'], page: 'memory', basis: 'docs/codebase.md:24' }),
    n('hw/rtl/fpu', 'rtl', 'Floating-point unit.', { start: ['hw/rtl/fpu/VX_fpu_unit.sv:16'], page: 'subsystems', basis: 'docs/codebase.md:25' }),
    n('hw/rtl/cp', 'rtl', 'Command processor ([[cp]]).', { start: ['hw/rtl/cp/VX_cp_core.sv:77'], page: 'subsystems', basis: 'docs/codebase.md:26' }),
    n('hw/rtl/tcu', 'rtl', 'Tensor core unit (WGMMA, structured sparsity).', { start: ['hw/rtl/tcu/VX_tcu_unit.sv:16'], page: 'subsystems', basis: 'docs/codebase.md:27' }),
    n('hw/rtl/dxa', 'rtl', 'Asynchronous data-transfer accelerator (DMA and multicast).', { start: ['hw/rtl/dxa/VX_dxa_core.sv:16'], page: 'subsystems', basis: 'docs/codebase.md:28' }),
    n('hw/rtl/rtu', 'rtl', 'Ray-tracing unit (BVH traversal, intersection).', { start: ['hw/rtl/rtu/VX_rtu_core.sv:44'], page: 'subsystems', basis: 'docs/codebase.md:29' }),
    n('hw/rtl/raster', 'rtl', 'Rasterizer, part of the graphics fixed-function pipeline.', { start: ['hw/rtl/raster/VX_raster_core.sv:18'], page: 'subsystems', basis: 'docs/codebase.md:30' }),
    n('hw/rtl/tex', 'rtl', 'Texture sampler, part of the graphics fixed-function pipeline.', { start: ['hw/rtl/tex/VX_tex_unit.sv:33'], page: 'subsystems', basis: 'docs/codebase.md:30' }),
    n('hw/rtl/om', 'rtl', 'Output merger, part of the graphics fixed-function pipeline.', { start: ['hw/rtl/om/VX_om_core.sv:16'], page: 'subsystems', basis: 'docs/codebase.md:30' }),
    n('hw/rtl/mufu', 'rtl', 'Multi-function (special-math) unit datapath: reciprocal, rsqrt, exp2, log2, sin/cos, tanh. Not listed in `docs/codebase.md`.', { start: ['hw/rtl/mufu/VX_mufu_unit.sv:3'], page: 'subsystems', basis: 'ci/testcases/isa/mufu.yaml:1' }),
    n('hw/rtl/vm', 'rtl', 'Virtual memory: MMU, L1/L2 TLBs, page-table walker. Not listed in `docs/codebase.md`.', { start: ['hw/rtl/vm/VX_mmu.sv:24', 'hw/rtl/vm/VX_ptw.sv:23'], page: 'subsystems', basis: 'docs/designs/virtual_memory_subsystem.md:10' }),
    n('hw/rtl/afu', 'rtl', 'FPGA accelerator functional unit shells ([[afu]]); subdirectories `opae`, `xrt`, `aved`, `firesim`, `foldsim`, `common`.', { start: ['hw/rtl/afu'], page: 'software', basis: 'docs/codebase.md:32' }),
    n('hw/rtl/interfaces', 'rtl', 'SystemVerilog interfaces for inter-module communication (the `*_if.sv` bundles).', { start: ['hw/rtl/interfaces/VX_kmu_bus_if.sv'], page: 'launch', basis: 'docs/codebase.md:33' }),
    n('hw/rtl/libs', 'rtl', 'General-purpose modules: queues, arbiters, crossbars, encoders.', { start: ['hw/rtl/libs/VX_fifo_queue.sv', 'docs/hardware_library.md'], page: 'atlas', basis: 'docs/codebase.md:34' }),
    n('hw/rtl/*.sv', 'rtl', 'The top-level RTL twins of the SimX hierarchy: `Vortex`, `VX_cluster`, `VX_socket`, and the KMU `VX_kmu`.', { start: ['hw/rtl/Vortex.sv:16', 'hw/rtl/VX_cluster.sv:16', 'hw/rtl/VX_socket.sv:16'], page: 'hierarchy', basis: 'hw/rtl/VX_kmu.sv:16' }),
  ];

  const rtSub = [
    n('sw/runtime/include', 'runtime', 'Public driver headers (installed). `vortex2.h` is the async API; `vortex.h` is the legacy one.', { start: ['sw/runtime/include/vortex2.h', 'sw/runtime/include/vortex.h'], page: 'software', basis: 'docs/codebase.md:49' }),
    n('sw/runtime/common', 'runtime', 'The API implementation shared by every backend: device, queue, buffer, module and event objects.', { start: ['sw/runtime/common/queue.cpp', 'sw/runtime/common/module.cpp'], page: 'software', basis: 'docs/designs/vortex_runtime_api.md:9' }),
    n('sw/runtime/stub', 'runtime', 'Driver stub library: dispatches to a backend chosen at run time.', { start: ['sw/runtime/stub/vortex.cpp'], page: 'software', basis: 'docs/codebase.md:50' }),
    n('sw/runtime/simx', 'runtime', 'Backend that links SimX into the host process; owns a `Processor` and a `CommandProcessor`. This is what `--driver=simx` loads.', { start: ['sw/runtime/simx/vortex.cpp:31', 'sw/runtime/simx/Makefile:17'], page: 'practice', basis: 'docs/codebase.md:51' }),
    n('sw/runtime/rtlsim', 'runtime', 'Backend for the Verilator RTL simulator.', { start: ['sw/runtime/rtlsim/vortex.cpp'], page: 'software', basis: 'docs/codebase.md:52' }),
    n('sw/runtime/opae', 'runtime', 'Intel [[opae]] FPGA driver (targets: fpga, asesim, opaesim).', { start: ['sw/runtime/opae/vortex.cpp'], page: 'software', basis: 'docs/codebase.md:53' }),
    n('sw/runtime/xrt', 'runtime', 'Xilinx [[xrt]] FPGA driver (targets: hw, hw_emu, sw_emu).', { start: ['sw/runtime/xrt/vortex.cpp'], page: 'software', basis: 'docs/codebase.md:54' }),
    n('sw/runtime/gem5', 'runtime', 'Backend for gem5 full-system integration.', { start: ['sw/runtime/gem5/vortex.cpp'], page: 'subsystems', basis: 'docs/codebase.md:55' }),
    n('sw/runtime/aved', 'runtime', 'Backend for the AMD Alveo V80 (AVED/SLASH). Not listed in `docs/codebase.md`.', { start: ['sw/runtime/aved/vortex.cpp'], page: 'software', basis: 'docs/designs/aved_driver_architecture.md:1' }),
    n('sw/runtime/firesim', 'runtime', 'Backend for [[firesim]] runs. Not listed in `docs/codebase.md`; see the `--driver` list in `blackbox.sh`.', { start: ['sw/runtime/firesim/vortex.cpp', 'ci/blackbox.sh:29'], page: 'subsystems', basis: 'ci/blackbox.sh:29' }),
    n('sw/runtime/foldsim', 'runtime', 'Backend for [[foldsim]] runs (Verilator image of the folded design, or the V80 card). Not listed in `docs/codebase.md`.', { start: ['sw/runtime/foldsim/vortex.cpp', 'ci/blackbox.sh:33'], page: 'subsystems', basis: 'ci/blackbox.sh:33' }),
  ];

  const kernelSub = [
    n('sw/kernel/include', 'kernel', 'Public device-side headers (installed): `vx_intrinsics.h`, `vx_spawn2.h`, `vx_tensor.h`, `vx_dxa.h`, `vx_raytrace.h`, ...', { start: ['sw/kernel/include/vx_intrinsics.h', 'sw/kernel/include/vx_spawn2.h'], page: 'software', basis: 'docs/codebase.md:45' }),
    n('sw/kernel/src', 'kernel', 'Kernel runtime implementation: startup code (`vx_start.S`), `vx_spawn.c`, print and syscall support.', { start: ['sw/kernel/src/vx_start.S:67'], page: 'launch', basis: 'docs/codebase.md:46' }),
    n('sw/kernel/scripts', 'kernel', 'Linker scripts (`link32.ld`, `link64.ld`) and `vxbin.py`, which converts a kernel ELF into a `.vxbin`. `docs/codebase.md` calls this directory `linker`, which does not exist.', { start: ['sw/kernel/scripts/link32.ld', 'sw/kernel/scripts/vxbin.py', 'tests/regression/common.mk:193'], page: 'software', basis: 'docs/codebase.md:47' }),
  ];

  const testSub = [
    n('tests/regression', 'test', 'Host + kernel regression apps: `sgemm`, `vecadd`, `diverge`, and accelerator tests such as `sgemm_tcu` and `dxa_copy`. Each has a host `main.cpp` and a device `kernel.cpp`.', { start: ['tests/regression/sgemm/main.cpp', 'tests/regression/sgemm/kernel.cpp'], page: 'software', basis: 'docs/codebase.md:69' }),
    n('tests/kernel', 'test', 'Device kernel tests (`hello`, `fibonacci`, `vecadd`, `conform`).', { start: ['tests/kernel/common.mk:46'], page: 'software', basis: 'docs/codebase.md:68' }),
    n('tests/riscv', 'test', 'RISC-V conformance tests (`isa`, `benchmarks`).', { start: ['tests/riscv/Makefile'], page: 'practice', basis: 'docs/codebase.md:67' }),
    n('tests/unittest', 'test', 'Host-side unit tests (DRAM model, linked list, RVC decompressor, graphics helpers).', { start: ['tests/unittest/Makefile'], page: 'practice', basis: 'docs/codebase.md:70' }),
    n('tests/runtime', 'test', 'Driver API tests (`test_basic.cpp`, `test_async.cpp`, `test_timeline_events.cpp`).', { start: ['tests/runtime/test_basic.cpp'], page: 'software', basis: 'docs/codebase.md:76' }),
    n('tests/opencl', 'test', 'OpenCL benchmarks and tests.', { start: ['tests/opencl/Makefile'], page: 'software', basis: 'docs/codebase.md:71' }),
    n('tests/graphics', 'test', 'Graphics pipeline tests (`gfx_raster`, `gfx_tex`, `gfx_om`).', { start: ['tests/graphics/gfx_raster/Makefile:4'], page: 'subsystems', basis: 'docs/codebase.md:74' }),
    n('tests/raytracing', 'test', 'Ray-tracing unit tests (`rt_smoke`, `rt_raycast`, ...).', { start: ['tests/raytracing/rt_smoke/Makefile:4'], page: 'subsystems', basis: 'docs/codebase.md:75' }),
    n('tests/vulkan', 'test', 'Vulkan tests (via the mesa-vortex driver).', { start: ['tests/vulkan/Makefile'], page: 'software', basis: 'docs/codebase.md:72' }),
    n('tests/hip', 'test', 'HIP tests (via chipStar).', { start: ['tests/hip/Makefile'], page: 'software', basis: 'docs/codebase.md:73' }),
    n('tests/mpi', 'test', 'Multi-process tests.', { start: ['tests/mpi/Makefile'], page: 'software', basis: 'docs/codebase.md:77' }),
  ];

  const ciSub = [
    n('ci/blackbox.sh', 'config', 'Universal application launcher for all drivers: `--driver`, `--app`, `--cores`, `--warps`, `--perf`, `--debug`, ...', { start: ['ci/blackbox.sh:29', 'ci/blackbox.sh:103'], page: 'controls', basis: 'docs/codebase.md:16' }),
    n('ci/gen_config.py', 'config', 'Turns `VX_config.toml` into a Verilog header, a C++ header, or compiler flags (`-f verilog | cpp | cflags`).', { start: ['ci/gen_config.py'], page: 'controls', basis: 'ci/gen_config.py:19' }),
    n('ci/testcases', 'test', 'Declarative test catalog (YAML), executed by the pytest harness. `isa/`, `integration/` and `sw/` hold per-category files.', { start: ['ci/testcases/regression.yaml', 'ci/testcases/isa/amo.yaml'], page: 'practice', basis: 'docs/codebase.md:11' }),
    n('ci/baselines', 'test', 'Golden performance and synthesis baselines. Never hand-edited (`AGENTS.md` §4).', { start: ['ci/baselines/perf/core.json', 'AGENTS.md:90'], page: 'controls', basis: 'docs/codebase.md:12' }),
    n('ci/regression.sh.in', 'test', 'Template for `regression.sh`, the local entry point into the CI catalog. `configure` instantiates it into `build/ci/`.', { start: ['ci/regression.sh.in'], page: 'controls', basis: 'docs/codebase.md:17' }),
    n('ci/check_sw_sim_boundary.sh', 'test', 'Guard for the `sw/` versus `sim/`+`hw/` isolation rule (see the boundary diagram below).', { start: ['ci/check_sw_sim_boundary.sh:46'], page: 'atlas', basis: 'ci/check_sw_sim_boundary.sh:2' }),
    n('ci/check_config_boundary.sh', 'test', 'Guard that no `sw/` or `tests/` file includes the hardware-private `VX_config.h`.', { start: ['ci/check_config_boundary.sh:19'], page: 'controls', basis: 'ci/check_config_boundary.sh:2' }),
    n('ci/check_simx_mt_boundary.sh', 'test', 'Guard that SimX model code carries no threading vocabulary (the multithreaded engine lives in `sim/common`).', { start: ['ci/check_simx_mt_boundary.sh:2'], page: 'simx', basis: 'ci/check_simx_mt_boundary.sh:2' }),
  ];

  const buildSub = [
    n('build/Makefile · config.mk', 'config', 'Top-level makefile and tool paths, instantiated from `Makefile.in` and `config.mk.in` with `@VORTEX_HOME@`, `@XLEN@`, `@TOOLDIR@` filled in.', { start: ['configure:75', 'config.mk.in:59'], page: 'controls', basis: 'configure:66', gen: true }),
    n('build/sw/VX_config.h · hw/VX_config.vh', 'config', 'Generated from `VX_config.toml` (and `VX_types.*` from `VX_types.toml`). SimX and the RTL `#include` these; they are rebuilt only when the toml is newer.', { start: ['configure:271', 'configure:272'], page: 'controls', basis: 'configure:247', gen: true }),
    n('build/ci', 'test', 'A copy of the files in `ci/` (`.in` templates instantiated) plus the `testcases/` YAML. Run `blackbox.sh` from here.', { start: ['configure:212', 'configure:236'], page: 'controls', basis: 'configure:212', gen: true }),
    n('build/sim · sw · hw · tests', 'config', 'Makefiles, `*.mk` fragments and instantiated `.in` files only. Sources stay in the source tree. Make then writes objects and binaries here (`build/sim/simx/simx`, `build/sw/runtime/libvortex-simx.so`, `build/sw/kernel/libvortex.a`).', { start: ['configure:112', 'sim/simx/Makefile:17'], page: 'controls', basis: 'configure:112', gen: true }),
  ];

  const thirdSub = [
    n('third_party/softfloat', 'simx', 'Berkeley SoftFloat, linked into SimX as `softfloat.a`.', { start: ['third_party/Makefile:1', 'sim/simx/Makefile:29'], page: 'controls', basis: 'docs/codebase.md:78' }),
    n('third_party/ramulator', 'simx', 'Ramulator2, the DRAM timing model behind `sim/common/dram_sim`. `ramulator_ext` builds the GDDR6 model Ramulator ships but does not build.', { start: ['sim/common/dram_sim.h', 'third_party/Makefile:16'], page: 'memory', basis: 'docs/codebase.md:78' }),
    n('third_party/cvfpu', 'rtl', 'OpenHW CVFPU. Its `fpnew` sources back the RTL floating-point option `VX_fpu_fpnew`.', { start: ['hw/rtl/fpu/VX_fpu_fpnew.sv:18', 'hw/syn/extensions.mk:55'], page: 'subsystems', basis: 'hw/syn/extensions.mk:55' }),
    n('third_party/hardfloat', 'rtl', 'Berkeley HardFloat Verilog sources, added to the RTL simulator builds.', { start: ['sim/rtlsim/Makefile:74'], page: 'atlas', basis: 'sim/rtlsim/Makefile:74' }),
    n('third_party/cocogfx', 'runtime', 'Graphics helper headers (color, fixed-point, math), included by `sw/common/gfx_ff_model.cpp`.', { start: ['sw/common/gfx_ff_model.cpp:19', 'third_party/Makefile:1'], page: 'subsystems', basis: 'sw/common/gfx_ff_model.cpp:19' }),
  ];

  D.tree = [
    n('VX_config.toml', 'config', 'Single source of truth for build-time parameters: every `VX_CFG_*` knob, its default and its expression. Sections include `[platform]`, `[pipeline]`, caches, `[chiplet]`.', { start: ['VX_config.toml:3', 'VX_config.toml:372'], page: 'controls', basis: 'docs/codebase.md:5' }),
    n('VX_types.toml', 'config', 'ISA/ABI contract constants shared with software (CSR and DCR addresses and similar); software gets these through `VX_types.h`, never `VX_config.h`.', { start: ['VX_types.toml:556', 'ci/check_config_boundary.sh:9'], page: 'controls', basis: 'ci/check_config_boundary.sh:9' }),
    n('configure', 'config', 'Run from a build directory. Copies Makefiles and `ci/`, instantiates `*.in` templates and generates `VX_config.h`/`.vh`.', { start: ['configure:212', 'configure:263'], page: 'controls', basis: 'configure:49' }),
    n('AGENTS.md', 'doc', 'Contributor rules: build and test rules (§2, §4), SimX Cardinal Rule (§5), the `sw/` isolation rule (§6).', { start: ['AGENTS.md:155', 'AGENTS.md:54'], page: 'practice', basis: 'AGENTS.md:3' }),
    n('profiles', 'config', 'Hardware profiles: named machines (`a100`, `rtx5080`, `tinygpu`, ...) layered over `VX_config.toml`. `configure --profile=<name>` applies one.', { start: ['profiles/tinygpu.json', 'configure:269'], page: 'hierarchy', basis: 'docs/codebase.md:8' }),

    n('sim', 'simx', 'Simulators. SimX is the C++ model; `rtlsim`, `opaesim`, `xrtsim`, `avedsim` wrap the RTL in Verilator; `firesim` and `foldsim` target FPGA simulation.', { start: ['sim/simx/processor.cpp:42', 'sim/simx/main.cpp:86'], page: 'simx', basis: 'docs/codebase.md:59' }, [
      n('sim/simx', 'simx', 'SimX, the cycle-approximate C++ simulator. About one header and source pair per hardware block; its objects talk only through channels.', { start: ['sim/simx/processor.cpp:42', 'sim/simx/core.h:38', 'sim/simx/Makefile:36'], page: 'simx', basis: 'docs/codebase.md:60' }, simxSub),
      n('sim/common', 'simx', 'Shared simulator infrastructure: the `SimObject`/`SimChannel` framework, the command-processor model, the Ramulator-backed DRAM model, the ELF loader.', { start: ['sim/common/simobject.h:1048', 'sim/common/cmd_processor.h:73', 'sim/common/dram_sim.h'], page: 'simx', basis: 'docs/codebase.md:64' }),
      n('sim/rtlsim', 'rtl', 'Verilator-based processor RTL simulator.', { start: ['sim/rtlsim/main.cpp', 'sim/rtlsim/processor.cpp'], page: 'practice', basis: 'docs/codebase.md:61' }),
      n('sim/opaesim', 'rtl', 'Intel OPAE AFU RTL simulator.', { start: ['sim/opaesim/opae_sim.cpp'], page: 'software', basis: 'docs/codebase.md:62' }),
      n('sim/xrtsim', 'rtl', 'Xilinx XRT AFU RTL simulator.', { start: ['sim/xrtsim/xrt_sim.cpp'], page: 'software', basis: 'docs/codebase.md:63' }),
      n('sim/avedsim', 'rtl', 'AFU RTL simulator for the AVED shell; shares AXI bus models with `xrtsim`. Not listed in `docs/codebase.md`.', { start: ['sim/avedsim/Makefile:7'], page: 'software', basis: 'sim/avedsim/Makefile:7' }),
      n('sim/firesim', 'rtl', 'FireSim emulation glue (`firesim_sim.cpp`). Not SimX: it simulates the RTL on an FPGA.', { start: ['sim/firesim/firesim_sim.cpp', 'docs/designs/firesim_integration.md:1'], page: 'subsystems', basis: 'docs/designs/firesim_integration.md:1' }),
      n('sim/foldsim', 'rtl', 'Foldsim kernel in Verilator, as a library the runtime links. Not SimX.', { start: ['sim/foldsim/Makefile:3', 'docs/designs/foldsim.md:1'], page: 'subsystems', basis: 'sim/foldsim/Makefile:3' }),
    ]),

    n('hw', 'rtl', 'Hardware: RTL, DPI models, synthesis flows, RTL unit tests and build scripts. The RTL is the twin of SimX, and always secondary on this site.', { start: ['hw/rtl/Vortex.sv:16'], page: 'atlas', basis: 'docs/codebase.md:20' }, [
      n('hw/rtl', 'rtl', 'Hardware RTL sources. The directory layout mirrors the SimX object hierarchy: `Vortex` → `VX_cluster` → `VX_socket` → `VX_core`.', { start: ['hw/rtl/Vortex.sv:16', 'hw/rtl/core/VX_core.sv:20'], page: 'hierarchy', basis: 'docs/codebase.md:21' }, hwRtl),
      n('hw/dpi', 'rtl', 'DPI models shared by the RTL simulators.', { start: ['hw/dpi/dpi_float.cpp'], page: 'atlas', basis: 'docs/codebase.md:35' }),
      n('hw/syn', 'rtl', 'Synthesis flows: `altera`, `xilinx`, `synopsys`, `yosys`. The listing also has `firesim`, `foldsim` and `libs`, which `docs/codebase.md` omits.', { start: ['hw/syn/common.mk'], page: 'atlas', basis: 'docs/codebase.md:36' }),
      n('hw/unittest', 'test', 'Verilator-based unit tests for individual hardware components (`cp_*`, `kmu`, `cta_dispatcher`, `tcu_unit`, ...).', { start: ['hw/unittest/Makefile'], page: 'practice', basis: 'docs/codebase.md:41' }),
      n('hw/scripts', 'rtl', 'RTL build and preprocessing utilities.', { start: ['hw/scripts/gen_sources.sh'], page: 'atlas', basis: 'docs/codebase.md:42' }),
    ]),

    n('sw', 'runtime', 'Software stack: device-side kernel library, host runtime and drivers, a shared internal layer.', { start: ['sw/runtime/include/vortex2.h', 'sw/kernel/include/vx_spawn2.h'], page: 'software', basis: 'docs/codebase.md:43' }, [
      n('sw/kernel', 'kernel', 'Device-side kernel API (runs on the GPU). Installed.', { start: ['sw/kernel/src/vx_start.S:67', 'sw/kernel/include/vx_spawn2.h'], page: 'software', basis: 'docs/codebase.md:44' }, kernelSub),
      n('sw/runtime', 'runtime', 'Host-side runtime and drivers. One API (`vortex2.h`), one backend per target.', { start: ['sw/runtime/include/vortex2.h', 'sw/runtime/common/queue.cpp'], page: 'software', basis: 'docs/codebase.md:48' }, rtSub),
      n('sw/common', 'runtime', 'Vortex-internal shared layer ([[sw-common]]): on-wire ABI structs, host-side hardware models, helpers. Never installed; the one place all four layers may share code.', { start: ['sw/common/util.h', 'sw/common/vm_types.h', 'ci/check_sw_sim_boundary.sh:15'], page: 'atlas', basis: 'docs/codebase.md:56' }),
      n('sw/gfx', 'runtime', 'Graphics fixed-function software emitters.', { start: ['sw/gfx/gfx_sw_abi.cpp'], page: 'subsystems', basis: 'docs/codebase.md:58' }),
    ]),

    n('tests', 'test', 'Test suites. Most are host app + device kernel pairs built against the generated `build/` tree.', { start: ['tests/Makefile:4', 'tests/regression/sgemm/main.cpp'], page: 'practice', basis: 'docs/codebase.md:66' }, testSub),
    n('ci', 'test', 'Continuous-integration scripts, the test catalog and baselines, plus the launcher `blackbox.sh` and the config generator. `configure` copies its scripts into `build/ci`.', { start: ['ci/blackbox.sh:29', 'ci/testcases/regression.yaml'], page: 'controls', basis: 'docs/codebase.md:10' }, ciSub),
    n('docs', 'doc', 'Documentation. `docs/codebase.md` is the file map; `docs/designs/` holds one design document per subsystem; `simulation.md`, `testing.md`, `debugging.md` are the how-tos.', { start: ['docs/codebase.md:1', 'docs/designs/simx_simulator_architecture.md:1', 'docs/simulation.md'], page: 'atlas', basis: 'docs/codebase.md:18' }),
    n('third_party', 'doc', 'External libraries, mostly git submodules. Built by `third_party/Makefile`. Layer colors below show who uses each one.', { start: ['third_party/Makefile:1'], page: 'controls', basis: 'docs/codebase.md:78' }, thirdSub),
    n('build', 'config', 'Generated by `configure`; not source (`/build*` is in `.gitignore`). Run tests and apps from here, not from the source tree.', { start: ['configure:232', 'AGENTS.md:54', 'AGENTS.md:78'], page: 'controls', basis: 'AGENTS.md:54', gen: true }, buildSub),
    n('miscs', 'doc', 'Miscellaneous resources: Docker and Apptainer recipes (each with a README), two patches (`musl_libc`, `riscv-benchmarks`), `vortex.cmake`.', { start: ['miscs/docker/README.md', 'miscs/apptainer/README.md'], page: 'atlas', basis: 'docs/codebase.md:82' }),
    n('trace', 'simx', 'Holds `ramulator.log.ch0` and `.ch1`. The DRAM model defaults to `./trace/ramulator.log` relative to the working directory. No doc describes this directory.', { start: ['sim/common/dram_sim.cpp:201'], page: 'memory', basis: 'sim/common/dram_sim.cpp:201' }),
  ];

  // ------------------------------------------------------------------ generated vs source
  // Rules mirror `configure` (SUBDIRS at line 212, copy_files, header generation at 247-273).
  D.generated = {
    // Order matters: first match wins.
    rules: [
      { id: 'toml', test: /^(?:[\w.-]+)\.toml$/, kind: 'generated', where: (p) => 'build/sw/' + p.replace(/\.toml$/, '.h') + ' and build/hw/' + p.replace(/\.toml$/, '.vh'),
        why: 'The source toml stays where it is. `configure` runs `gen_config.py` on every root `*.toml` and writes a C++ header and a Verilog header into the build tree, only when the toml is newer.', ref: 'configure:263' },
      { id: 'root-in', test: /^(?:Makefile|config\.mk)\.in$/, kind: 'instantiated', where: (p) => 'build/' + p.replace(/\.in$/, ''),
        why: 'Root `.in` templates are instantiated with `sed`, replacing `@VORTEX_HOME@`, `@XLEN@`, `@TOOLDIR@`, `@BUILDDIR@` and friends.', ref: 'configure:75' },
      { id: 'ci-yaml', test: /^ci\/testcases\/.+\.yaml$/, kind: 'copied', where: (p) => 'build/' + p,
        why: 'The YAML catalog is copied by a separate step because the file-level `ci/` copy does not recurse.', ref: 'configure:236' },
      { id: 'ci-in', test: /^ci\/[^/]+\.in$/, kind: 'instantiated', where: (p) => 'build/' + p.replace(/\.in$/, ''),
        why: '`ci/` is copied whole. Files ending in `.in` go through the same `sed` instantiation, so `regression.sh.in` becomes `build/ci/regression.sh` with the build path baked in.', ref: 'configure:212' },
      { id: 'ci', test: /^ci\/[^/]+$/, kind: 'copied', where: (p) => 'build/' + p,
        why: '`ci` is marked `!ci` in `SUBDIRS`: a full copy of the files in that directory. That is why the generated scripts, not the source ones, are the ones to run.', ref: 'configure:212' },
      { id: 'ci-nested', test: /^ci\/.+\/.+$/, kind: 'source', where: () => 'not copied (only the YAML catalog is)',
        why: '`!ci` copies the files directly inside `ci/`, not its subdirectories. Only `ci/testcases/**/*.yaml` gets a separate copy step, so `baselines/` and other subdirectories stay in the source tree.', ref: 'configure:234' },
      { id: 'part-in', test: /^(?:hw|sw|sim|tests)\/(?:.+\/)?[^/]+\.in$/, kind: 'instantiated', where: (p) => 'build/' + p.replace(/\.in$/, ''),
        why: 'Partially-copied directories get every `*.in` template instantiated into the build tree.', ref: 'configure:125' },
      { id: 'part-mk', test: /^(?:hw|sw|sim|tests)\/(?:.+\/)?(?:Makefile|[^/]+\.mk)$/, kind: 'copied', where: (p) => 'build/' + p,
        why: 'A partially-copied directory gets its Makefile and every `*.mk` fragment it includes (copying only some is the footgun the comment warns about).', ref: 'configure:123' },
      { id: 'part-src', test: /^(?:hw|sw|sim|tests)\/.+$/, kind: 'source', where: () => 'stays in the source tree',
        why: 'Sources are not copied. The build-tree Makefile reaches them through `$(VORTEX_HOME)`; for example SimX uses `SRC_DIR = $(VORTEX_HOME)/sim/simx`.', ref: 'sim/simx/Makefile:17' },
      { id: 'untouched', test: /^.+$/, kind: 'source', where: () => 'not touched by `configure`',
        why: 'Not in `SUBDIRS`, so `configure` ignores it. Docs, profiles (read by the config generator, not copied), third-party code and root documents stay in place.', ref: 'configure:212' },
    ],
    examples: [
      'VX_config.toml', 'Makefile.in', 'ci/blackbox.sh', 'ci/regression.sh.in', 'ci/testcases/isa/amo.yaml',
      'sim/simx/Makefile', 'sim/simx/core.cpp', 'tests/regression/sgemm/main.cpp', 'profiles/tinygpu.json', 'docs/codebase.md',
    ],
    kinds: {
      generated: { label: 'generated', layer: 'config' },
      instantiated: { label: 'instantiated from .in', layer: 'config' },
      copied: { label: 'copied', layer: 'test' },
      source: { label: 'not copied', layer: 'doc' },
    },
  };

  // ------------------------------------------------------------------ boundary
  D.boundary = {
    // Rules between the four layers and sw/common, from ci/check_sw_sim_boundary.sh and ci/check_config_boundary.sh.
    groups: [
      { id: 'swpub', label: 'sw/kernel + sw/runtime', sub: 'the installed SDK' },
      { id: 'common', label: 'sw/common', sub: 'internal, never installed' },
      { id: 'simhw', label: 'sim/ + hw/', sub: 'simulators and RTL' },
    ],
    // verdict(from, to) for the checker
    rules: [
      { from: 'swpub', to: 'simhw', ok: false, why: '`sw/kernel` and `sw/runtime` must not include or reference anything in `hw/*` or `sim/*`.', ref: 'ci/check_sw_sim_boundary.sh:46' },
      { from: 'simhw', to: 'swpub', ok: false, why: '`sim/*` and `hw/*` must not include or reference `sw/kernel` or `sw/runtime` headers or add `-I` paths into them.', ref: 'ci/check_sw_sim_boundary.sh:52' },
      { from: 'swpub', to: 'common', ok: true, why: '`sw/common` is the shared escape hatch, accessible from all four layers.', ref: 'ci/check_sw_sim_boundary.sh:15' },
      { from: 'simhw', to: 'common', ok: true, why: 'The SimX Makefile adds `-I$(SW_COMMON_DIR)` and compiles files from it (`util.cpp`, `rvfloats.cpp`).', ref: 'sim/simx/Makefile:21' },
      { from: 'common', to: 'swpub', ok: null, why: 'Not covered by the script. Its comment says sibling files within `sw/common` are not the install-facing layer.', ref: 'ci/check_sw_sim_boundary.sh:53' },
      { from: 'common', to: 'simhw', ok: null, why: 'Not covered by the script: it only scans `sw/kernel`, `sw/runtime`, `sim` and `hw`.', ref: 'ci/check_sw_sim_boundary.sh:46' },
    ],
  };

  // ------------------------------------------------------------------ SimX file map
  // Groups follow docs/designs/simx_simulator_architecture.md §3, with the files checked against `ls sim/simx`.
  D.simxMap = [
    { id: 'orch', title: 'Orchestration', layer: 'compute', page: 'hierarchy', blurb: 'Builds the object tree and drives the run.',
      files: [
        ['main.cpp', 'Standalone `simx` command-line driver.', 'sim/simx/main.cpp:86'],
        ['processor.{h,cpp}', '`Processor` facade and `ProcessorImpl`: creates the KMU, DRAM, clusters, L3 and the launch lanes; `run()` is the tick loop.', 'sim/simx/processor.cpp:42'],
        ['cluster.{h,cpp}', '`Cluster`: sockets, L2, and the cluster-level units (raster, OM, L2 TLB).', 'sim/simx/cluster.h:44'],
        ['socket.{h,cpp}', '`Socket`: cores, L1 I$/D$, and the socket-level units (tex, RTU, DXA).', 'sim/simx/socket.h:35'],
        ['core.{h,cpp}', '`Core`: wires the whole per-core pipeline and its memory path.', 'sim/simx/core.h:38'],
        ['gbar_unit.{h,cpp}', 'Device-level global barrier; only built into the tree with more than one cluster.', 'sim/simx/gbar_unit.h:26'],
        ['constants.h · types.h · debug.h', 'Derived constants, shared types (`MemReq`, `MemRsp`, `OpType`) and the `DT` debug macros.', 'sim/simx/types.h:1291'],
      ] },
    { id: 'ctl', title: 'Launch control', layer: 'control', page: 'launch', blurb: 'From DCR writes to warps.',
      files: [
        ['kmu/kmu.{h,cpp}', '`Kmu`, `kmu_req_t`: grid walk, target-core choice and launch credits.', 'sim/simx/kmu/kmu.h:43'],
        ['cta_dispatcher.{h,cpp}', '`CtaDispatcher`: admits a CTA on a core and turns it into warps.', 'sim/simx/cta_dispatcher.h:46'],
        ['barrier_unit.{h,cpp}', '`BarrierUnit`: barrier arrival and release.', 'sim/simx/barrier_unit.h:26'],
      ] },
    { id: 'pipe', title: 'Per-core pipeline', layer: 'compute', page: 'pipeline', blurb: 'Front end to issue, in pipeline order.',
      files: [
        ['scheduler.{h,cpp}', '`Scheduler`: per-warp PC, thread mask, IPDOM stack, barriers; owns the dispatcher.', 'sim/simx/scheduler.h:115'],
        ['decompressor.{h,cpp}', '`Decompressor`: RVC fetch decompressor.', 'sim/simx/decompressor.h:46'],
        ['decode.{h,cpp}', '`Decoder`: RISC-V decode into an `Instr`.', 'sim/simx/decode.h:23'],
        ['sequencer.{h,cpp}', '`Sequencer`: expands multi-micro-op instructions (TCU, RTU, graphics).', 'sim/simx/sequencer.h:40'],
        ['scoreboard.{h,cpp}', '`Scoreboard`: register-hazard tracking.', 'sim/simx/scoreboard.h:25'],
        ['operands · opc_unit', '`Operands` routes to `OpcUnit`s, which own the register files and write back.', 'sim/simx/opc_unit.h:29'],
        ['dispatcher.{h,cpp}', '`Dispatcher`: issue ports onto per-unit execution lanes.', 'sim/simx/dispatcher.h:24'],
        ['instr.h · instr_trace.h', '`Instr` (decoded instruction) and `instr_trace_t` (the record that travels the pipeline).', 'sim/simx/instr_trace.h:26'],
      ] },
    { id: 'fu', title: 'Functional units', layer: 'compute', page: 'pipeline', blurb: 'Each unit owns its ISA semantics (no central emulator).',
      files: [
        ['func_unit.h', '`FuncUnit<NUM_BLOCKS>`: the CRTP base every unit derives from.', 'sim/simx/func_unit.h:39'],
        ['alu_unit', '`AluUnit`: integer and branch.', 'sim/simx/alu_unit.h:20'],
        ['fpu_unit', '`FpuUnit`: floating point, four per-class pipelines.', 'sim/simx/fpu_unit.h:21'],
        ['lsu_unit', '`LsuUnit`: loads, stores, AMOs.', 'sim/simx/lsu_unit.h:84'],
        ['sfu_unit · wctl_unit · csr_unit · mufu_unit', '`SfuUnit` routes to sub-units: warp control, CSRs, MUFU, and the optional TEX, RTU, DXA helpers.', 'sim/simx/sfu_unit.h:60'],
      ] },
    { id: 'mem', title: 'Memory', layer: 'memory', page: 'memory', blurb: 'LSU to DRAM.',
      files: [
        ['mem/mem_coalescer · lsu_mem_adapter · local_mem_switch', 'Per-core request merging and routing between local memory and the caches.', 'sim/simx/mem/mem_coalescer.h:18'],
        ['mem/local_mem', '`LocalMem`: per-core shared (local) memory.', 'sim/simx/mem/local_mem.h:27'],
        ['mem/cache · cache_cluster', '`Cache` (tags, MSHRs, replacement, line data) and `CacheCluster` (the L1/L2/L3 wrapper).', 'sim/simx/mem/cache.h:21'],
        ['mem/memory', '`Memory`: the DRAM model at the bottom, timed by `sim/common/dram_sim`.', 'sim/simx/mem/memory.h:23'],
        ['mem/mmu* · ptw · tlb_l2 · amo/', 'Virtual memory (opt-in) and the AMO kernel.', 'sim/simx/mem/mmu.h:37'],
        ['cp_llc_port.h', '`CpLlcPort`: the command processor\'s DMA port into the last-level cache.', 'sim/simx/cp_llc_port.h:31'],
      ] },
    { id: 'acc', title: 'Accelerators (opt-in)', layer: 'compute', page: 'subsystems', blurb: 'Built only when their `VX_CFG_EXT_*` knob is set.',
      files: [
        ['tcu/', 'Tensor core: `TcuUnit`, `TcuTbuf`.', 'sim/simx/tcu/tcu_unit.h:62'],
        ['dxa/', 'Async copy: `DxaUnit` (per core), `DxaCore` (per socket).', 'sim/simx/dxa/dxa_core.h:29'],
        ['rtu/', 'Ray tracing: `RtuUnit`, `RtuCore`, BVH walkers, intersection.', 'sim/simx/rtu/rtu_core.h:34'],
        ['raster/ · tex/ · om/', 'Graphics fixed-function: `RasterCore`, `TexCore`/`TexUnit`, `OmCore`/`OmUnit`.', 'sim/simx/raster/raster_core.h:29'],
        ['gfx_doctrine.h', 'Structural assertion that every fixed-function op crosses the FF/SIMT boundary in a declared way.', 'sim/simx/gfx_doctrine.h:14'],
        ['fragment_layout.h · stack_interleave.h', 'Matrix-fragment register layout (TCU, `vx_ldm`) and the stack-address interleave used by the LSU.', 'sim/simx/stack_interleave.h:29'],
      ] },
    { id: 'frame', title: 'Framework elements', layer: 'simx', page: 'simx', blurb: 'The engine itself is in `sim/common/simobject.h`.',
      files: [
        ['regslice.h', '`RegSlice`: credit-gated registered stage; required on any edge that crosses an execution domain.', 'sim/simx/regslice.h:33'],
        ['delay_buffer.h', '`DelayBuffer`: fixed extra latency in front of a channel.', 'sim/simx/delay_buffer.h:28'],
      ] },
    { id: 'integ', title: 'Integration and tooling', layer: 'simx', page: 'subsystems', blurb: 'Ways to host or debug SimX.',
      files: [
        ['sst/', 'SST component wrapper (`USE_SST=1`).', 'sim/simx/sst/vortex_simulator.h:21'],
        ['gem5/', 'gem5 device library and SimObject (`USE_GEM5=1`).', 'sim/simx/gem5/vortex_gpgpu.h:14'],
        ['dtm/', 'Debug module and OpenOCD bridge (`simx -d`).', 'sim/simx/dtm/debug_module.h:119'],
      ] },
  ];

  // ------------------------------------------------------------------ SimX <-> RTL twins
  // `by`: how the pairing is justified. doc = a design doc names both; name = same role and matching module name.
  D.twins = [
    { level: 'Processor', simx: 'ProcessorImpl', simxRef: 'sim/simx/processor_impl.h:26', rtl: ['hw/rtl/Vortex.sv:16'], page: 'hierarchy', note: 'RTL top. SimX also owns the DRAM model, which has no RTL module.', by: 'name' },
    { level: 'Processor', simx: 'Cluster', simxRef: 'sim/simx/cluster.h:44', rtl: ['hw/rtl/VX_cluster.sv:16'], page: 'hierarchy', by: 'name' },
    { level: 'Processor', simx: 'Socket', simxRef: 'sim/simx/socket.h:35', rtl: ['hw/rtl/VX_socket.sv:16'], page: 'hierarchy', by: 'name' },
    { level: 'Processor', simx: 'Core', simxRef: 'sim/simx/core.h:38', rtl: ['hw/rtl/core/VX_core.sv:20'], page: 'pipeline', by: 'name' },
    { level: 'Launch', simx: 'Kmu', simxRef: 'sim/simx/kmu/kmu.h:43', rtl: ['hw/rtl/VX_kmu.sv:16', 'hw/rtl/core/VX_kmu_bus_arb.sv:36'], page: 'launch', note: 'RTL fans launches out through a tree of routers; SimX uses one lane per core.', by: 'doc', doc: 'docs/designs/cta_dispatch_architecture.md:11' },
    { level: 'Launch', simx: 'CtaDispatcher', simxRef: 'sim/simx/cta_dispatcher.h:46', rtl: ['hw/rtl/core/VX_cta_dispatch.sv:19'], page: 'launch', by: 'doc', doc: 'docs/designs/cta_dispatch_architecture.md:15' },
    { level: 'Launch', simx: 'CommandProcessor', simxRef: 'sim/common/cmd_processor.h:73', rtl: ['hw/rtl/cp/VX_cp_core.sv:77'], page: 'subsystems', note: 'SimX uses a functional C++ model of the CP.', by: 'doc', doc: 'docs/designs/command_processor.md:14' },
    { level: 'Pipeline', simx: 'Scheduler', simxRef: 'sim/simx/scheduler.h:115', rtl: ['hw/rtl/core/VX_warp_sched.sv:21', 'hw/rtl/core/VX_scheduler.sv:19'], page: 'pipeline', note: 'RTL splits warp scheduling per frontend slice from core-wide scheduling.', by: 'name' },
    { level: 'Pipeline', simx: 'Decompressor', simxRef: 'sim/simx/decompressor.h:46', rtl: ['hw/rtl/core/VX_decompressor.sv:68'], page: 'pipeline', by: 'name' },
    { level: 'Pipeline', simx: 'Decoder', simxRef: 'sim/simx/decode.h:23', rtl: ['hw/rtl/core/VX_decode.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Pipeline', simx: 'Sequencer', simxRef: 'sim/simx/sequencer.h:40', rtl: ['hw/rtl/core/VX_uop_sequencer.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Pipeline', simx: 'Scoreboard', simxRef: 'sim/simx/scoreboard.h:25', rtl: ['hw/rtl/core/VX_scoreboard.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Pipeline', simx: 'Operands + OpcUnit', simxRef: 'sim/simx/opc_unit.h:29', rtl: ['hw/rtl/core/VX_operands.sv:16', 'hw/rtl/core/VX_opc_unit.sv:25'], page: 'pipeline', by: 'doc', doc: 'docs/designs/simx_simulator_architecture.md:98' },
    { level: 'Pipeline', simx: 'Dispatcher', simxRef: 'sim/simx/dispatcher.h:24', rtl: ['hw/rtl/core/VX_dispatcher.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'AluUnit', simxRef: 'sim/simx/alu_unit.h:20', rtl: ['hw/rtl/core/VX_alu_unit.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'FpuUnit', simxRef: 'sim/simx/fpu_unit.h:21', rtl: ['hw/rtl/fpu/VX_fpu_unit.sv:16'], page: 'subsystems', by: 'doc', doc: 'docs/designs/floating_point_unit.md:7' },
    { level: 'Units', simx: 'LsuUnit', simxRef: 'sim/simx/lsu_unit.h:84', rtl: ['hw/rtl/core/VX_lsu_unit.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'SfuUnit', simxRef: 'sim/simx/sfu_unit.h:60', rtl: ['hw/rtl/core/VX_sfu_unit.sv:20'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'WctlUnit', simxRef: 'sim/simx/wctl_unit.h:26', rtl: ['hw/rtl/core/VX_wctl_unit.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'CsrUnit', simxRef: 'sim/simx/csr_unit.h:28', rtl: ['hw/rtl/core/VX_csr_unit.sv:20'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'BarrierUnit', simxRef: 'sim/simx/barrier_unit.h:26', rtl: ['hw/rtl/core/VX_bar_unit.sv:16'], page: 'pipeline', by: 'name' },
    { level: 'Units', simx: 'GbarUnit', simxRef: 'sim/simx/gbar_unit.h:26', rtl: ['hw/rtl/mem/VX_gbar_unit.sv:16'], page: 'subsystems', by: 'doc', doc: 'docs/designs/mlp_optimizations.md:430' },
    { level: 'Memory', simx: 'MemCoalescer', simxRef: 'sim/simx/mem/mem_coalescer.h:18', rtl: ['hw/rtl/libs/VX_mem_coalescer.sv:17'], page: 'memory', by: 'name' },
    { level: 'Memory', simx: 'LocalMem', simxRef: 'sim/simx/mem/local_mem.h:27', rtl: ['hw/rtl/mem/VX_lmem_unit.sv:35'], page: 'memory', by: 'name' },
    { level: 'Memory', simx: 'LocalMemSwitch', simxRef: 'sim/simx/mem/local_mem_switch.h:20', rtl: ['hw/rtl/mem/VX_lmem_switch.sv:24'], page: 'memory', by: 'name' },
    { level: 'Memory', simx: 'LsuMemAdapter', simxRef: 'sim/simx/mem/lsu_mem_adapter.h:20', rtl: ['hw/rtl/mem/VX_lsu_adapter.sv:16'], page: 'memory', by: 'name' },
    { level: 'Memory', simx: 'Cache', simxRef: 'sim/simx/mem/cache.h:21', rtl: ['hw/rtl/cache/VX_cache.sv:16', 'hw/rtl/cache/VX_cache_wrap.sv:16'], page: 'memory', note: 'The SimX `Cache` embeds the AMO unit.', by: 'name' },
    { level: 'Memory', simx: 'CacheCluster', simxRef: 'sim/simx/mem/cache_cluster.h:20', rtl: ['hw/rtl/cache/VX_cache_cluster.sv:16'], page: 'memory', by: 'name' },
    { level: 'Memory', simx: 'Memory (DRAM)', simxRef: 'sim/simx/mem/memory.h:23', rtl: [], page: 'memory', note: 'No RTL module. DRAM is timed by the shared `sim/common/dram_sim` in every simulator.', by: 'doc', doc: 'docs/designs/simx_simulator_architecture.md:124' },
    { level: 'Optional', simx: 'AmoUnit', simxRef: 'sim/simx/amo/amo_unit.h:33', rtl: ['hw/rtl/cache/VX_amo_unit.sv:43'], page: 'subsystems', by: 'doc', doc: 'docs/designs/atomic_memory_operations.md:12' },
    { level: 'Optional', simx: 'Mmu · Ptw · L2Tlb', simxRef: 'sim/simx/mem/mmu.h:37', rtl: ['hw/rtl/vm/VX_mmu.sv:24', 'hw/rtl/vm/VX_ptw.sv:23', 'hw/rtl/vm/VX_tlb_l2.sv:21'], page: 'subsystems', by: 'doc', doc: 'docs/designs/virtual_memory_subsystem.md:10' },
    { level: 'Optional', simx: 'TcuUnit', simxRef: 'sim/simx/tcu/tcu_unit.h:62', rtl: ['hw/rtl/tcu/VX_tcu_unit.sv:16'], page: 'subsystems', by: 'doc', doc: 'docs/designs/tensor_core_wgmma_engine.md:9' },
    { level: 'Optional', simx: 'DxaCore', simxRef: 'sim/simx/dxa/dxa_core.h:29', rtl: ['hw/rtl/dxa/VX_dxa_core.sv:16'], page: 'subsystems', by: 'doc', doc: 'docs/designs/dxa_async_copy_multicast.md:6' },
    { level: 'Optional', simx: 'RtuCore', simxRef: 'sim/simx/rtu/rtu_core.h:34', rtl: ['hw/rtl/rtu/VX_rtu_core.sv:44'], page: 'subsystems', by: 'doc', doc: 'docs/designs/ray_tracing_architecture.md:14' },
    { level: 'Optional', simx: 'TexCore', simxRef: 'sim/simx/tex/tex_core.h:27', rtl: ['hw/rtl/tex/VX_tex_core.sv:18'], page: 'subsystems', by: 'doc', doc: 'docs/designs/graphics_hardware_stack.md:9' },
    { level: 'Optional', simx: 'RasterCore', simxRef: 'sim/simx/raster/raster_core.h:29', rtl: ['hw/rtl/raster/VX_raster_core.sv:18'], page: 'subsystems', by: 'doc', doc: 'docs/designs/graphics_hardware_stack.md:9' },
    { level: 'Optional', simx: 'OmCore', simxRef: 'sim/simx/om/om_core.h:28', rtl: ['hw/rtl/om/VX_om_core.sv:16'], page: 'subsystems', by: 'doc', doc: 'docs/designs/graphics_hardware_stack.md:9' },
    { level: 'Optional', simx: 'MufuUnit', simxRef: 'sim/simx/mufu_unit.h:25', rtl: ['hw/rtl/mufu/VX_mufu_unit.sv:3'], page: 'subsystems', by: 'doc', doc: 'ci/testcases/isa/mufu.yaml:11' },
  ];
})();
