/* Data for the hardware-hierarchy page (page id: hierarchy). Owner: page B.

   RULE SET (what the explorer computes, and where each rule comes from)
   Knob names below drop the VX_CFG_ prefix. All SimX behaviour is cited against commit 532d749.

   Structure (the object tree)
   - NUM_CORES is per cluster. NUM_SOCKETS = up(NUM_CORES / SOCKET_SIZE)            sim/simx/constants.h:88
     and NUM_CORES must be a multiple of SOCKET_SIZE (static_assert)                sim/simx/constants.h:89
   - cores per cluster = NUM_SOCKETS * SOCKET_SIZE                                  sim/simx/processor.cpp:91
   - total cores = NUM_CLUSTERS * NUM_SOCKETS * SOCKET_SIZE (= number of KMU lanes) sim/simx/processor.cpp:51
   - socket_id = cluster_id * sockets_per_cluster + i                               sim/simx/cluster.cpp:61
   - core_id   = socket_id * SOCKET_SIZE + i                                        sim/simx/socket.cpp:327
     so a core's global id is ((cluster * NUM_SOCKETS) + socket) * SOCKET_SIZE + core, and KMU lane i drives
     cluster i / cores_per_cluster, local core i % cores_per_cluster                sim/simx/processor.cpp:95
   - object names are the snprintf formats in the constructors:
     cluster%d (processor.cpp:67), %s-socket%d (cluster.cpp:62), %s-core%d (socket.cpp:328),
     %s-l2cache (cluster.cpp:80), %s-icache / %s-dcache (socket.cpp:59, :90), l3cache (processor.cpp:128),
     dram (processor.cpp:60), kmu (processor.cpp:52), gbar (processor.cpp:72). The index in a name is local to its
     parent, the id inside the object (Cluster::id, Socket::id, Core::id) is global.
   - GbarUnit exists only when NUM_CLUSTERS > 1                                      sim/simx/processor.cpp:71
   - a disabled L1/L2/L3 is still created, as a bypass: Cache::Config.bypass = !ENABLED
     (processor.cpp:129, cluster.cpp:87, socket.cpp:61, socket.cpp:93); a CacheCluster with 0 units builds one
     bypass cache (cache_cluster.cpp:31-34)

   Derived knobs (VX_config.toml expressions; integer division as in the generated C++)
   - ISSUE_WIDTH = pow(2, clog2(up(NUM_WARPS / 16)));  FETCH_WIDTH = ISSUE_WIDTH & -ISSUE_WIDTH   VX_config.toml:67,71
   - NUM_OPCS = up(NUM_WARPS / (4 * ISSUE_WIDTH))                                    VX_config.toml:73
   - NUM_ICACHES / NUM_DCACHES = up(SOCKET_SIZE / 4) when the L1 is enabled, else 0  VX_config.toml:312-313
   - DCACHE_WORD_SIZE, DCACHE_CHANNELS, DCACHE_NUM_REQS, DCACHE_NUM_BANKS            VX_config.toml:277,315; constants.h:85-86
   - L1_MEM_PORTS, L2_NUM_REQS, L2_NUM_BANKS, L2_MEM_PORTS                           VX_config.toml:328,349,353; constants.h:113,127
   - L3_NUM_REQS, L3_NUM_BANKS, L3_MEM_PORTS                                         VX_config.toml:369-370; constants.h:128
   - LMEM_SIZE = pow(2, clog2(max(16384, LMEM_NUM_BANKS * 2048)))                    VX_config.toml:384-395
   - clog2 is the ceiling log2 of the generated header; up(x) is x if x != 0 else 1 (ci/gen_config.py)

   Modelling simplifications (stated on the page too)
   - VM and the graphics/other VX_CFG_EXT_* units are off by default (VX_CFG_VM_ENABLE = false, toml:22), so the
     walker's PTE-fetch client slot (constants.h:114-125) is not counted.
   - The command processor's DMA client slot IS counted: VX_CFG_CP_LLC_CLIENT defaults to 1 (toml:252-253), so the L3 gets one
     extra core-request input when L3 is on, and the L2 when it is the LLC of a single cluster (constants.h:134-142,
     processor.cpp:207-216). It adds an input (L2_CACHE_REQS / L3_CACHE_REQS) but does not size the banks, which
     use L2_NUM_REQS / L3_NUM_REQS (toml:349,369; constants.h:131-133).
   - XLEN, PLATFORM_MEMORY_NUM_BANKS and the lane counts only matter through the cache banking formulas; XLEN and
     the memory bank count are inputs, lane counts follow SIMD_WIDTH = NUM_THREADS unless a profile pins them.
   - A profile is applied the way configure applies it: the profile's values over the toml defaults. Only the knobs
     the sliders model, plus a few "pins" that override an expression knob, are loaded. Everything else in the
     profile is listed as ignored. */
(function () {
  'use strict';
  const VX = window.VX;

  // ---------- integer helpers, matching the generated headers (ci/gen_config.py) ----------
  const up = (x) => (x !== 0 ? x : 1);
  const clog2 = (x) => {
    x = Math.floor(x);
    if (x <= 1) return 0;
    let acc = 0;
    while (x > 1) { x = Math.floor((x + 1) / 2); acc++; }
    return acc;
  };
  const pow2 = (n) => Math.pow(2, n);
  const fmtBytes = (n) => (n >= 1048576 && n % 1048576 === 0 ? (n / 1048576) + ' MB' : n >= 1024 ? (Math.round(n / 102.4) / 10) + ' KB' : n + ' B');

  // ---------- defaults (VX_config.toml) ----------
  // NUM_CLUSTERS/NUM_CORES/SOCKET_SIZE :4-6, I$/D$/L2/L3 enables :13-17, NUM_WARPS/NUM_THREADS :59-60,
  // PLATFORM_MEMORY_NUM_BANKS :92, L1/L2 link latency :307,:344, KMU link latency / credits :377,:381, XLEN 32 (configure)
  const DEFAULTS = {
    clusters: 1, cores: 1, socket: 1, warps: 4, threads: 4,
    l2: false, l3: false, icache: true, dcache: true,
    l1link: 0, l2link: 0, kmulink: 1, credits: 2, xlen: 32, membanks: 2,
  };

  // The study's baseline design point: 2 chiplets x 4 cores, L2 and L3 on (engineering_decisions.md D5 and its stage-1 baseline).
  const BASELINE = Object.assign({}, DEFAULTS, { clusters: 2, cores: 4, socket: 2, l2: true, l3: true });

  // ---------- hardware profiles (profiles/*.json), resolved through "extends" ----------
  // Generated from the profile files. k = the modelled knobs the profile sets; pins = expression knobs the profile
  // overrides with a literal; ignored = every other value in the profile (not modelled here).
  const PROFILES = {
    a100: {"chain": ["a100"], "desc": "NVIDIA A100 SXM4 (GA100, Ampere, sm_80) at its 1410 MHz boost clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 108, "l2": true, "l2link": 61, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "DCACHE_NUM_BANKS": 4, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 18, "LMEM_SIZE": 167936, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 64}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_QUEUE_SIZE", "PLATFORM_MEMORY_TYPE", "TCU_INT4_ENABLE", "TCU_INT8_ENABLE", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "VM_ENABLE"]},
    gtx1060: {"chain": ["gtx1080", "gtx1060"], "desc": "NVIDIA GeForce GTX 1060 6GB (GP106, Pascal, sm_61) at its 1506 MHz base clock: one Vortex core per SM; the SM is GP104's (gtx1080).", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 26, "clusters": 1, "cores": 10, "l2": true, "l2link": 52, "membanks": 8}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 8}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    gtx1080: {"chain": ["gtx1080"], "desc": "NVIDIA GeForce GTX 1080 (GP104, Pascal, sm_61) at its 1607 MHz base clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 26, "clusters": 1, "cores": 20, "l2": true, "l2link": 52, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    gtx1080ti: {"chain": ["gtx1080", "gtx1080ti"], "desc": "NVIDIA GeForce GTX 1080 Ti (GP102, Pascal, sm_61) at its 1480 MHz base clock: one Vortex core per SM; the SM is GP104's (gtx1080).", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 26, "clusters": 1, "cores": 28, "l2": true, "l2link": 52, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    gtx480: {"chain": ["gtx480"], "desc": "NVIDIA GeForce GTX 480 (GF100, Fermi, sm_20) at its 700 MHz core clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 48, "threads": 32, "l1link": 34, "clusters": 1, "cores": 15, "l2": true, "l2link": 114, "membanks": 16}, "pins": {"ISSUE_WIDTH": 2, "FETCH_WIDTH": 2, "NUM_LSU_LANES": 16, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 49152, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    gtx980: {"chain": ["gtx1080", "gtx980"], "desc": "NVIDIA GeForce GTX 980 (GM204, Maxwell, sm_52) at its 1126 MHz base clock: one Vortex core per SM; the SM layout is the GTX 1080's (gtx1080).", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 27, "clusters": 1, "cores": 16, "l2": true, "l2link": 51, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    h100: {"chain": ["h100"], "desc": "NVIDIA H100 SXM5 (GH100, Hopper, sm_90) at its 1980 MHz boost clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 132, "l2": true, "l2link": 94, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 18, "LMEM_SIZE": 233472, "LMEM_NUM_BANKS": 16, "DCACHE_NUM_BANKS": 4, "L2_NUM_BANKS": 64}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_DXA_ENABLE", "EXT_MUFU_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_FP8_ENABLE", "TCU_INT8_ENABLE", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "TCU_WGMMA_ENABLE", "VM_ENABLE"]},
    h200: {"chain": ["h100", "h200"], "desc": "NVIDIA H200 SXM5 (GH100, Hopper, sm_90) at its 1980 MHz boost clock: one Vortex core per SM; the chip is the H100's (h100) with HBM3e.", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 132, "l2": true, "l2link": 94, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 18, "LMEM_SIZE": 233472, "LMEM_NUM_BANKS": 16, "DCACHE_NUM_BANKS": 4, "L2_NUM_BANKS": 64}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_DXA_ENABLE", "EXT_MUFU_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_FP8_ENABLE", "TCU_INT8_ENABLE", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "TCU_WGMMA_ENABLE", "VM_ENABLE"]},
    keplertitan: {"chain": ["keplertitan"], "desc": "NVIDIA GeForce GTX TITAN (GK110, Kepler, sm_35) at its 837 MHz base clock: one Vortex core per SMX.", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 4, "clusters": 1, "cores": 14, "l2": true, "l2link": 66, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 4, "NUM_LSU_LANES": 8, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 49152, "LMEM_NUM_BANKS": 32, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    mi300a: {"chain": ["mi300x", "mi300a"], "desc": "AMD Instinct MI300A (CDNA 3, gfx942) at its 2100 MHz peak engine clock: one Vortex core per CU, one cluster per XCD; the XCD is the MI300X's (mi300x).", "xlen": 64, "k": {"warps": 32, "threads": 64, "l1link": 19, "clusters": 6, "cores": 38, "l2": true, "l3": true, "l2link": 42, "membanks": 64}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 1, "NUM_LSU_LANES": 16, "NUM_LSU_BLOCKS": 1, "LMEM_LOG_SIZE": 16, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16, "L3_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_TCU_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FSQRT_PE_RATIO", "ICACHE_SIZE", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "L3_NUM_WAYS", "L3_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_FP8_ENABLE", "TCU_INT8_ENABLE", "TCU_PE_RATIO", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "VM_ENABLE"]},
    mi300x: {"chain": ["mi300x"], "desc": "AMD Instinct MI300X (CDNA 3, gfx942) at its 2100 MHz peak engine clock: one Vortex core per CU, one cluster per XCD.", "xlen": 64, "k": {"warps": 32, "threads": 64, "l1link": 19, "clusters": 8, "cores": 38, "l2": true, "l3": true, "l2link": 42, "membanks": 64}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 1, "NUM_LSU_LANES": 16, "NUM_LSU_BLOCKS": 1, "LMEM_LOG_SIZE": 16, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16, "L3_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_TCU_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FSQRT_PE_RATIO", "ICACHE_SIZE", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "L3_NUM_WAYS", "L3_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_FP8_ENABLE", "TCU_INT8_ENABLE", "TCU_PE_RATIO", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "VM_ENABLE"]},
    p100: {"chain": ["p100"], "desc": "NVIDIA Tesla P100 PCIe (GP100, Pascal, sm_60) at its 1328 MHz boost clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 27, "clusters": 1, "cores": 56, "l2": true, "l2link": 61, "membanks": 32}, "pins": {"ISSUE_WIDTH": 2, "FETCH_WIDTH": 2, "NUM_LSU_LANES": 8, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 65536, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    qv100: {"chain": ["v100", "qv100"], "desc": "NVIDIA Quadro GV100 (GV100, Volta, sm_70) at its 1132 MHz base clock: one Vortex core per SM; the chip is the V100's (v100).", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 80, "l2": true, "l2link": 65, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "DCACHE_NUM_BANKS": 4, "L2_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_PE_RATIO", "VM_ENABLE"]},
    rtx2060: {"chain": ["rtx2060"], "desc": "NVIDIA GeForce RTX 2060 (TU106, Turing, sm_75) at its 1365 MHz base clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 32, "threads": 32, "clusters": 1, "cores": 30, "l2": true, "l2link": 64, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 4, "NUM_LSU_LANES": 4, "DCACHE_NUM_BANKS": 2, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 65536, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_INT4_ENABLE", "TCU_INT8_ENABLE", "TCU_PE_RATIO", "VM_ENABLE"]},
    rtx2060s: {"chain": ["rtx2060", "rtx2060s"], "desc": "NVIDIA GeForce RTX 2060 SUPER (TU106, Turing, sm_75) at its 1470 MHz base clock: one Vortex core per SM; the SM is the RTX 2060's (rtx2060).", "xlen": 64, "k": {"warps": 32, "threads": 32, "clusters": 1, "cores": 34, "l2": true, "l2link": 64, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 4, "NUM_LSU_LANES": 4, "DCACHE_NUM_BANKS": 2, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 65536, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_INT4_ENABLE", "TCU_INT8_ENABLE", "TCU_PE_RATIO", "VM_ENABLE"]},
    rtx5080: {"chain": ["rtx5080"], "desc": "NVIDIA GeForce RTX 5080 (GB203, Blackwell, sm_120) at its 2295 MHz base clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 48, "threads": 32, "l1link": 2, "clusters": 1, "cores": 84, "l2": true, "l2link": 135, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 4, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 102400, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 64}, "ignored": ["CP_LLC_CLIENT", "DCACHE_MSHR_SIZE", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_DXA_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_RTU_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "RTU_TLAS_ENABLE", "TCU_FP4_ENABLE", "TCU_FP8_ENABLE", "TCU_INT8_ENABLE", "TCU_MXFP4_ENABLE", "TCU_MX_ENABLE", "TCU_NVFP4_ENABLE", "TCU_PE_RATIO", "TCU_SPARSE_ENABLE", "TCU_TF32_ENABLE", "VM_ENABLE"]},
    t4: {"chain": ["rtx2060", "t4"], "desc": "NVIDIA Tesla T4 (TU104, Turing, sm_75) at its 1590 MHz boost clock: one Vortex core per SM; the SM is the RTX 2060's (rtx2060).", "xlen": 64, "k": {"warps": 32, "threads": 32, "clusters": 1, "cores": 40, "l2": true, "l2link": 64, "membanks": 16}, "pins": {"ISSUE_WIDTH": 4, "FETCH_WIDTH": 4, "NUM_LSU_LANES": 4, "DCACHE_NUM_BANKS": 2, "LMEM_LOG_SIZE": 16, "LMEM_SIZE": 65536, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 16}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_INT4_ENABLE", "TCU_INT8_ENABLE", "TCU_PE_RATIO", "VM_ENABLE"]},
    tinygpu: {"chain": ["tinygpu"], "desc": "The smallest Vortex: one core of 2 warps x 2 threads with shared memory.", "xlen": null, "k": {"warps": 2, "threads": 2, "clusters": 1, "cores": 1}, "pins": {}, "ignored": []},
    titanv: {"chain": ["v100", "titanv"], "desc": "NVIDIA TITAN V (GV100, Volta, sm_70) at its 1200 MHz base clock: one Vortex core per SM; the SM and L2 slices are the V100's (v100).", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 80, "l2": true, "l2link": 65, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "DCACHE_NUM_BANKS": 4, "L2_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_PE_RATIO", "VM_ENABLE"]},
    titanx: {"chain": ["gtx1080", "titanx"], "desc": "NVIDIA TITAN X (Pascal) (GP102, Pascal, sm_61) at its 1417 MHz base clock: one Vortex core per SM; the SM is GP104's (gtx1080).", "xlen": 64, "k": {"warps": 64, "threads": 32, "l1link": 26, "clusters": 1, "cores": 28, "l2": true, "l2link": 51, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "L2_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_NUM_WAYS", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "VM_ENABLE"]},
    v100: {"chain": ["v100"], "desc": "NVIDIA Tesla V100 SXM2 (GV100, Volta, sm_70) at its 1530 MHz boost clock: one Vortex core per SM.", "xlen": 64, "k": {"warps": 64, "threads": 32, "clusters": 1, "cores": 80, "l2": true, "l2link": 65, "membanks": 32}, "pins": {"ISSUE_WIDTH": 4, "NUM_LSU_LANES": 8, "FETCH_WIDTH": 4, "LMEM_LOG_SIZE": 17, "LMEM_SIZE": 98304, "LMEM_NUM_BANKS": 16, "DCACHE_NUM_BANKS": 4, "L2_NUM_BANKS": 32}, "ignored": ["CP_LLC_CLIENT", "DCACHE_SIZE", "EXT_A_ENABLE", "EXT_MUFU_ENABLE", "EXT_OM_ENABLE", "EXT_RASTER_ENABLE", "EXT_TCU_ENABLE", "EXT_TEX_ENABLE", "EXT_ZACAS_ENABLE", "EXT_ZFHMIN_ENABLE", "FCVT_PE_RATIO", "FDIV_PE_RATIO", "FMA64_PE_RATIO", "FSQRT_PE_RATIO", "L2_MSHR_SIZE", "L2_NUM_WAYS", "L2_SIZE", "NUM_ALU_LANES", "NUM_BARRIERS", "NUM_FPU_LANES", "NUM_MUFU_LANES", "PLATFORM_CLOCK_RATE", "PLATFORM_MEMORY_DATA_RATE", "PLATFORM_MEMORY_LATENCY", "PLATFORM_MEMORY_PEAK_BW", "PLATFORM_MEMORY_TYPE", "TCU_PE_RATIO", "VM_ENABLE"]},
  };

  // ---------- derive(cfg): every number the page shows, from the knobs ----------
  function derive(cfg) {
    const d = { pinned: {} };
    const P = (k, v) => {
      if (cfg.pins && cfg.pins[k] != null) { d.pinned[k] = true; return cfg.pins[k]; }
      return v;
    };
    d.NS = up(Math.floor(cfg.cores / cfg.socket));                         // constants.h:88
    d.multipleOk = cfg.cores % cfg.socket === 0;                           // constants.h:89
    d.cpc = d.NS * cfg.socket;                                             // processor.cpp:91
    d.total = cfg.clusters * d.cpc;                                        // processor.cpp:51
    d.threadsTotal = d.total * cfg.warps * cfg.threads;                    // product, as RTL NUM_STACKS (VX_gpu_pkg.sv:149)
    d.IW = P('ISSUE_WIDTH', pow2(clog2(up(Math.floor(cfg.warps / 16)))));  // toml:67
    d.FW = P('FETCH_WIDTH', d.IW & -d.IW);                                 // toml:71
    d.perIssue = Math.floor(cfg.warps / d.IW);                             // constants.h:146
    d.OPCS = up(Math.floor(cfg.warps / (4 * d.IW)));                       // toml:73
    d.lanes = P('NUM_LSU_LANES', cfg.threads);                             // toml:128 = SIMD_WIDTH = NUM_THREADS (toml:72)
    d.lsuBlocks = P('NUM_LSU_BLOCKS', d.IW);                               // toml:129
    d.nI = cfg.icache ? up(Math.floor(cfg.socket / 4)) : 0;                // toml:312
    d.nD = cfg.dcache ? up(Math.floor(cfg.socket / 4)) : 0;                // toml:313
    const xlenb = cfg.xlen / 8;                                            // constants.h:40
    d.dWord = Math.min(64, Math.min(64, xlenb * pow2(Math.floor((clog2(d.lanes) + 1) / 2)))); // toml:277
    d.dChan = up(Math.floor((d.lanes * xlenb) / d.dWord));                 // constants.h:85
    d.dReqs = d.lsuBlocks * d.dChan;                                       // constants.h:86
    d.dBanks = P('DCACHE_NUM_BANKS', pow2(clog2(Math.min(d.dReqs, 16))));  // toml:315
    d.l1Ports = (cfg.icache || cfg.dcache) ? Math.min(d.dBanks, cfg.membanks) : Math.min(d.dReqs, cfg.membanks); // toml:328
    d.iReqs = d.FW;                                                        // ICACHE_NUM_REQS, constants.h:152
    d.l2Reqs = d.NS * d.l1Ports;                                           // constants.h:113,127
    d.l2Banks = P('L2_NUM_BANKS', pow2(clog2(Math.min(d.l2Reqs, 16))));    // toml:349
    d.l2Ports = cfg.l2 ? Math.min(d.l2Banks, cfg.membanks) : Math.min(d.l2Reqs, cfg.membanks); // toml:353
    d.l3Reqs = cfg.clusters * d.l2Ports;                                   // constants.h:128
    d.cpOnL2 = (cfg.clusters === 1 && cfg.l2 && !cfg.l3) ? 1 : 0;          // constants.h:134-137 (CP_LLC_CLIENT = 1, toml:252)
    d.cpOnL3 = cfg.l3 ? 1 : 0;                                             // constants.h:138
    d.l2Inputs = d.l2Reqs + d.cpOnL2;                                      // L2_CACHE_REQS, constants.h:141
    d.l3Inputs = d.l3Reqs + d.cpOnL3;                                      // L3_CACHE_REQS, constants.h:142
    d.l3Banks = P('L3_NUM_BANKS', pow2(clog2(Math.min(d.l3Reqs, 16))));    // toml:369
    d.l3Ports = cfg.l3 ? Math.min(d.l3Banks, cfg.membanks) : Math.min(d.l3Reqs, cfg.membanks); // toml:370
    d.lmemBanks = P('LMEM_NUM_BANKS', d.lanes);                            // toml:391
    d.lmemLog = P('LMEM_LOG_SIZE', clog2(Math.max(16384, d.lmemBanks * 2048))); // toml:392
    d.lmemSize = P('LMEM_SIZE', pow2(d.lmemLog));                          // toml:395
    d.icaches = cfg.clusters * d.NS * d.nI;                                // arrays across the processor
    d.dcaches = cfg.clusters * d.NS * d.nD;
    d.coresPerL1 = cfg.socket / Math.max(1, d.nD);
    d.launchBuf = d.total * cfg.credits;                                   // kmu.h:59, one buffer per core
    d.kmuLinkObjs = cfg.kmulink > 1 ? 2 * d.total : 0;                     // processor.cpp:90,96-98,114-117
    d.l1linkObjs = cfg.l1link !== 0 ? 2 * d.total * d.dReqs : 0;          // socket.cpp:337-345, per core and dcache port
    d.l2linkObjs = cfg.l2link !== 0 ? 2 * cfg.clusters * d.NS * d.l1Ports : 0; // cluster.cpp:130-135
    d.hasGbar = cfg.clusters > 1;                                          // processor.cpp:71
    return d;
  }

  // ---------- names, exactly as the constructors build them ----------
  const names = {
    cluster: (c) => 'cluster' + c,                                         // processor.cpp:67
    socket: (c, s) => 'cluster' + c + '-socket' + s,                       // cluster.cpp:62
    core: (c, s, k) => 'cluster' + c + '-socket' + s + '-core' + k,        // socket.cpp:328
    l2: (c) => 'cluster' + c + '-l2cache',                                 // cluster.cpp:80
    icache: (c, s) => 'cluster' + c + '-socket' + s + '-icache',           // socket.cpp:59
    dcache: (c, s) => 'cluster' + c + '-socket' + s + '-dcache',           // socket.cpp:90
    gid: (cfg, d, c, s, k) => ((c * d.NS) + s) * cfg.socket + k,           // cluster.cpp:61 + socket.cpp:327
    socketId: (d, c, s) => c * d.NS + s,
  };

  // Decode a global core id (= KMU lane index) back to its place in the tree.
  function decode(cfg, d, gid) {
    if (!(gid >= 0 && gid < d.total)) return null;
    const c = Math.floor(gid / d.cpc);                                     // processor.cpp:95
    const local = gid % d.cpc;                                             // processor.cpp:95
    const s = Math.floor(local / cfg.socket);                              // cluster.cpp:705
    const k = local % cfg.socket;                                          // cluster.cpp:706
    return { c, s, k, local, socketId: c * d.NS + s, name: names.core(c, s, k), lane: 'kmu-lane' + gid };
  }

  // ---------- configuration checks ----------
  function checks(cfg, d) {
    const out = [];
    if (!d.multipleOk) {
      out.push({ lvl: 'bad', text: '`NUM_CORES` (' + cfg.cores + ') is not a multiple of `SOCKET_SIZE` (' + cfg.socket + '). SimX fails to compile: {{sim/simx/constants.h:89}}. The tree below uses the rounded-down socket count.' });
    }
    if (d.total > 1024) {
      out.push({ lvl: 'warn', text: 'Total cores (' + d.total + ') exceed `MAX_NUM_CORES` = 1024, the size of the `CoreMask` bitset: {{sim/simx/constants.h:68}} {{sim/simx/types.h:83}}.' });
    }
    if (d.IW & (d.IW - 1)) out.push({ lvl: 'bad', text: 'Pinned `ISSUE_WIDTH` ' + d.IW + ' is not a power of two (static_assert {{sim/simx/constants.h:153}}).' });
    if (d.FW & (d.FW - 1) || d.FW > cfg.warps || d.IW % d.FW !== 0) {
      out.push({ lvl: 'bad', text: '`FETCH_WIDTH` ' + d.FW + ' must be a power of two that divides `ISSUE_WIDTH` and is at most `NUM_WARPS` (static_assert {{sim/simx/constants.h:155}}).' });
    }
    if (cfg.clusters > 1 && !cfg.l3) {
      out.push({ lvl: 'warn', text: 'More than one cluster with the L3 off. The design doc says stores only become visible to other cores at the first shared level, so an L3 is needed across clusters (a doc claim, not a build assert): {{docs/designs/cache_subsystem.md:95-99}}. The study keeps L2 and L3 on in every build ({{project/docs/engineering_decisions.md:171}}).' });
    } else if (cfg.clusters === 1 && d.NS > 1 && !cfg.l2 && !cfg.l3) {
      out.push({ lvl: 'warn', text: 'More than one socket with no L2 or L3: each socket has its own L1s and nothing shared above them. The design doc says that loses stores across sockets: {{docs/designs/cache_subsystem.md:95-99}}.' });
    }
    return out;
  }

  // ---------- derived-number rows (live) ----------
  // g = group, val(d, cfg) -> number | string, pin = the profile pin that can override it.
  const ROWS = [
    { g: 'structure', id: 'NS', label: 'Sockets per cluster', expr: 'up(NUM_CORES / SOCKET_SIZE)', refs: ['sim/simx/constants.h:88'], val: (d) => d.NS,
      note: 'NUM_CORES must be a multiple of SOCKET_SIZE ({{sim/simx/constants.h:89}}).' },
    { g: 'structure', id: 'cpc', label: 'Cores per cluster', expr: 'NUM_SOCKETS × SOCKET_SIZE', refs: ['sim/simx/processor.cpp:91'], val: (d) => d.cpc },
    { g: 'structure', id: 'total', label: 'Total cores = KMU lanes', expr: 'NUM_CLUSTERS × NUM_SOCKETS × SOCKET_SIZE', refs: ['sim/simx/processor.cpp:51'], val: (d) => d.total,
      note: 'One `kmu-lane` and one `kmu-credit` per core ({{sim/simx/processor.cpp:92}}).' },
    { g: 'structure', id: 'threads', label: 'Hardware threads', expr: 'total cores × NUM_WARPS × NUM_THREADS', refs: ['hw/rtl/VX_gpu_pkg.sv:149'], val: (d) => d.threadsTotal,
      note: 'The RTL package uses the same product for `NUM_STACKS`.' },
    { g: 'structure', id: 'launchBuf', label: 'Launch buffer entries (all cores)', expr: 'total cores × KMU_LAUNCH_CREDITS', refs: ['sim/simx/kmu/kmu.h:59', 'VX_config.toml:381'], val: (d) => d.launchBuf,
      note: 'CTAs the cores may hold that they have not yet admitted.' },

    { g: 'core', id: 'IW', label: 'ISSUE_WIDTH', expr: 'pow(2, clog2(up(NUM_WARPS / 16)))', refs: ['VX_config.toml:67'], pin: 'ISSUE_WIDTH', val: (d) => d.IW,
      note: 'Issue slices per core. A warp belongs to slice `wid mod ISSUE_WIDTH`.' },
    { g: 'core', id: 'FW', label: 'FETCH_WIDTH', expr: 'ISSUE_WIDTH & -ISSUE_WIDTH', refs: ['VX_config.toml:71'], pin: 'FETCH_WIDTH', val: (d) => d.FW,
      note: 'Frontend slices; also `ICACHE_NUM_REQS` ({{sim/simx/constants.h:152}}).' },
    { g: 'core', id: 'perIssue', label: 'Warps per issue slice', expr: 'NUM_WARPS / ISSUE_WIDTH', refs: ['sim/simx/constants.h:146'], val: (d) => d.perIssue },
    { g: 'core', id: 'OPCS', label: 'NUM_OPCS', expr: 'up(NUM_WARPS / (4 × ISSUE_WIDTH))', refs: ['VX_config.toml:73'], val: (d) => d.OPCS },
    { g: 'core', id: 'blocks', label: 'ALU / FPU / LSU blocks', expr: 'ISSUE_WIDTH (SFU blocks = 1)', refs: ['VX_config.toml:121', 'VX_config.toml:129', 'VX_config.toml:153', 'VX_config.toml:125'], pin: 'NUM_LSU_BLOCKS', val: (d) => d.IW + ' / ' + d.IW + ' / ' + d.lsuBlocks },
    { g: 'core', id: 'lmem', label: 'Local memory per core', expr: 'pow(2, clog2(max(16384, LMEM_NUM_BANKS × 2048)))', refs: ['VX_config.toml:391-395'], pin: 'LMEM_SIZE',
      val: (d) => (d.lmemSize >= 1024 ? (d.lmemSize / 1024) + ' KB' : d.lmemSize + ' B'),
      note: 'LMEM_NUM_BANKS defaults to the LSU lane count. Dispatcher slots per CTA are on the launch page.' },

    { g: 'cache', id: 'nI', label: 'L1 I$ units per socket', expr: 'up(SOCKET_SIZE / 4) if ICACHE_ENABLE else 0', refs: ['VX_config.toml:312'], val: (d, c) => d.nI + (d.nI === 0 ? ' (1 bypass)' : '') },
    { g: 'cache', id: 'nD', label: 'L1 D$ units per socket', expr: 'up(SOCKET_SIZE / 4) if DCACHE_ENABLE else 0', refs: ['VX_config.toml:313'], val: (d) => d.nD + (d.nD === 0 ? ' (1 bypass)' : '') },
    { g: 'cache', id: 'coresPerL1', label: 'Cores sharing one L1 D$', expr: 'SOCKET_SIZE / NUM_DCACHES', refs: ['sim/simx/mem/cache_cluster.cpp:41'], val: (d) => (d.nD ? d.coresPerL1 : 'n/a (bypass)'),
      note: 'The CacheCluster arbitrates `num_inputs` cores onto `num_units` caches.' },
    { g: 'cache', id: 'dReqs', label: 'DCACHE_NUM_REQS (per core)', expr: 'NUM_LSU_BLOCKS × DCACHE_CHANNELS', refs: ['sim/simx/constants.h:85', 'sim/simx/constants.h:86', 'VX_config.toml:277'], val: (d) => d.dReqs,
      note: 'DCACHE_CHANNELS = up(LSU_LANES × XLEN/8 / DCACHE_WORD_SIZE).' },
    { g: 'cache', id: 'dBanks', label: 'DCACHE_NUM_BANKS', expr: 'pow(2, clog2(min(DCACHE_NUM_REQS, 16)))', refs: ['VX_config.toml:315'], pin: 'DCACHE_NUM_BANKS', val: (d) => d.dBanks },
    { g: 'cache', id: 'l1Ports', label: 'L1_MEM_PORTS (per socket)', expr: 'min(DCACHE_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS)', refs: ['VX_config.toml:328'], val: (d) => d.l1Ports },
    { g: 'cache', id: 'l2Reqs', label: 'L2 demand requesters', expr: 'NUM_SOCKETS × L1_MEM_PORTS', refs: ['sim/simx/constants.h:113', 'sim/simx/constants.h:127'], val: (d) => d.l2Reqs },
    { g: 'cache', id: 'l2In', label: 'L2 core-request inputs', expr: 'L2_NUM_REQS + CP_ON_L2', refs: ['sim/simx/constants.h:141', 'sim/simx/constants.h:134'], val: (d) => d.l2Inputs,
      note: 'Adds the command processor\'s DMA slot when the L2 is the LLC of a single cluster. It does not size the banks.' },
    { g: 'cache', id: 'l2Banks', label: 'L2_NUM_BANKS', expr: 'pow(2, clog2(min(L2_NUM_REQS, 16)))', refs: ['VX_config.toml:349'], pin: 'L2_NUM_BANKS', val: (d) => d.l2Banks },
    { g: 'cache', id: 'l2Ports', label: 'L2_MEM_PORTS (per cluster)', expr: 'min(L2_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS) if L2 on, else min(L2_NUM_REQS, …)', refs: ['VX_config.toml:353'], val: (d) => d.l2Ports },
    { g: 'cache', id: 'l3Reqs', label: 'L3 demand requesters', expr: 'NUM_CLUSTERS × L2_MEM_PORTS', refs: ['sim/simx/constants.h:128'], val: (d) => d.l3Reqs },
    { g: 'cache', id: 'l3In', label: 'L3 core-request inputs', expr: 'L3_NUM_REQS + CP_ON_L3', refs: ['sim/simx/constants.h:142', 'sim/simx/constants.h:138'], val: (d) => d.l3Inputs,
      note: 'Adds the command processor\'s DMA slot whenever the L3 is on (`VX_CFG_CP_LLC_CLIENT` = 1, {{VX_config.toml:252}}). It does not size the banks.' },
    { g: 'cache', id: 'l3Banks', label: 'L3_NUM_BANKS', expr: 'pow(2, clog2(min(L3_NUM_REQS, 16)))', refs: ['VX_config.toml:369'], pin: 'L3_NUM_BANKS', val: (d) => d.l3Banks },
    { g: 'cache', id: 'l3Ports', label: 'L3_MEM_PORTS = DRAM ports', expr: 'min(L3_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS) if L3 on, else min(L3_NUM_REQS, …)', refs: ['VX_config.toml:370', 'sim/simx/processor.cpp:60'], val: (d) => d.l3Ports },

    { g: 'links', id: 'kmuLink', label: 'KMU link DelayBuffers', expr: '2 × cores if KMU_LINK_LATENCY > 1', refs: ['sim/simx/processor.cpp:90', 'sim/simx/processor.cpp:96'], val: (d) => d.kmuLinkObjs,
      note: '`kmu-link-req{i}` and `kmu-link-credit{i}` per core; none at latency 1 (stock).' },
    { g: 'links', id: 'l1Link', label: 'L1 link DelayBuffers', expr: '2 × cores × DCACHE_NUM_REQS if L1_LINK_LATENCY != 0', refs: ['sim/simx/socket.cpp:337', 'sim/simx/socket.cpp:360'], val: (d) => d.l1linkObjs,
      note: '`…-l1link{core}-req{port}` and `-rsp{port}` per core and D$ port.' },
    { g: 'links', id: 'l2Link', label: 'L2 link DelayBuffers', expr: '2 × clusters × NUM_SOCKETS × L1_MEM_PORTS if L2_LINK_LATENCY != 0', refs: ['sim/simx/cluster.cpp:130', 'sim/simx/cluster.cpp:190'], val: (d) => d.l2linkObjs,
      note: '`…-l2link-req{port}` and `-rsp{port}` per socket memory port.' },
  ];

  // ---------- "what lives at each level" ----------
  const LEVELS = [
    { level: 'Processor', layer: 'compute', cls: '`ProcessorImpl` {{sim/simx/processor_impl.h:26}}',
      owns: '`Kmu` `kmu`, the clusters, `GbarUnit` `gbar` (more than one cluster), the L3 `Cache` `l3cache`, the `Memory` `dram`, and the per-core launch-bus slices {{sim/simx/processor.cpp:42-122}} {{sim/simx/processor.cpp:128|l3cache}}',
      shared: 'Everything below it: one KMU, one L3, one DRAM model, one global-barrier unit',
      knobs: '`NUM_CLUSTERS`, `L3_*`, `PLATFORM_MEMORY_*`, `KMU_LINK_LATENCY`, `KMU_LAUNCH_CREDITS`',
      rtl: 'hw/rtl/Vortex.sv:16',
      count: (cfg, d) => '1 processor, ' + cfg.clusters + ' cluster' + (cfg.clusters > 1 ? 's' : '') },
    { level: 'Cluster', layer: 'compute', cls: '`Cluster` {{sim/simx/cluster.h:44}}',
      owns: 'The sockets, the L2 `Cache` `…-l2cache`, one arrival mask per global barrier, and the L2-to-L3 memory ports {{sim/simx/cluster.cpp:46-123}}',
      shared: 'One L2 shared by every socket of the cluster; one chiplet in the study',
      knobs: '`NUM_CORES` (per cluster), `SOCKET_SIZE`, `L2_*`, `L2_LINK_LATENCY`, `NUM_BARRIERS`',
      rtl: 'hw/rtl/VX_cluster.sv:16',
      count: (cfg, d) => cfg.clusters + ' × ' + d.NS + ' socket' + (d.NS > 1 ? 's' : '') },
    { level: 'Socket', layer: 'compute', cls: '`Socket` {{sim/simx/socket.h:35}}',
      owns: 'The L1 I$ and D$ `CacheCluster`s, the cores, the L1 arbiters, and the registered memory port to the L2. It is also one execution domain {{sim/simx/socket.cpp:49-52}}',
      shared: 'The L1 caches: `SOCKET_SIZE` cores arbitrate onto `NUM_ICACHES` / `NUM_DCACHES` caches',
      knobs: '`SOCKET_SIZE`, `NUM_ICACHES`, `NUM_DCACHES`, `ICACHE_*`, `DCACHE_*`, `L1_MEM_PORTS`, `L1_LINK_LATENCY`',
      rtl: 'hw/rtl/VX_socket.sv:16',
      count: (cfg, d) => (cfg.clusters * d.NS) + ' sockets, ' + d.nI + ' I$ + ' + d.nD + ' D$ each' },
    { level: 'Core', layer: 'compute', cls: '`Core` {{sim/simx/core.h:38}}',
      owns: '`Scheduler` (warp state, CTA dispatcher, barrier unit), decoder, scoreboard, per-warp sequencers and ibuffers, operand collectors, functional units, LSU, coalescers, and local memory {{sim/simx/core.cpp:131-215}} {{sim/simx/core.cpp:324-339|ALU/FPU/SFU}}',
      shared: 'Nothing below it. Private local memory, register files and warp state; it shares the socket\'s L1s and the socket memory port',
      knobs: '`NUM_WARPS`, `NUM_THREADS`, `ISSUE_WIDTH`, `FETCH_WIDTH`, `*_LANES`, `LMEM_*`, `IBUF_SIZE`',
      rtl: 'hw/rtl/core/VX_core.sv:20',
      count: (cfg, d) => d.total + ' cores, ' + cfg.warps + 'w × ' + cfg.threads + 't each' },
  ];

  // ---------- channels bound between levels ----------
  const CHANNELS = [
    { from: 'Kmu', to: 'core dispatcher', how: '`kmu.bus_out[i]` → `kmu-link-req{i}` (DelayBuffer) → `kmu-lane{i}` (RegSlice) → `CtaDispatcher::bus_in`',
      when: 'The DelayBuffer is built only when `KMU_LINK_LATENCY` > 1', at: '{{sim/simx/processor.cpp:92-104}}' },
    { from: 'core dispatcher', to: 'Kmu', how: '`credit_out` → `kmu-credit{i}` (RegSlice, owned by the core\'s domain) → `kmu-link-credit{i}` (DelayBuffer) → `kmu.credit_in[i]`',
      when: 'The DelayBuffer is built only when `KMU_LINK_LATENCY` > 1', at: '{{sim/simx/processor.cpp:105-121}}' },
    { from: 'core', to: 'L1 I$', how: '`icache_req_out[j]` bound straight to `icaches_->core_req_in[core][j]`, j < `ICACHE_NUM_REQS`',
      when: 'Always direct, no link buffer', at: '{{sim/simx/socket.cpp:355-358}}' },
    { from: 'core', to: 'L1 D$', how: '`dcache_req_out[j]` → `…-l1link{core}-req{j}` (DelayBuffer) → `dcaches_->core_req_in[core][j]`, and the same on the response',
      when: 'The DelayBuffers exist only when `L1_LINK_LATENCY` != 0', at: '{{sim/simx/socket.cpp:334-351}} {{sim/simx/socket.cpp:360-363}}' },
    { from: 'L1 I$ + D$', to: 'socket memory port', how: '`…-l1_arb{port}` (priority `MemArbiter`, I$ first) → `…-breq{port}` / `…-brsp{port}` (registered slices)',
      when: 'Per memory port; the TEX, RTU and DXA engines add inputs to port 0 when enabled', at: '{{sim/simx/socket.cpp:299-322}} {{sim/simx/socket.cpp:233-249}}' },
    { from: 'socket', to: 'L2', how: 'socket `mem_req_out[j]` → `…-l2link-req{port}` (DelayBuffer) → `l2cache_->core_req_in[socket × L1_MEM_PORTS + j]`',
      when: 'The DelayBuffers exist only when `L2_LINK_LATENCY` != 0', at: '{{sim/simx/cluster.cpp:127-144}} {{sim/simx/cluster.cpp:190-196}}' },
    { from: 'L2', to: 'L3', how: '`l2cache_->mem_req_out[j]` is the cluster\'s `mem_req_out[j]`; the processor binds it to `l3cache_->core_req_in[cluster × L2_MEM_PORTS + j]`',
      when: 'No delay and no bandwidth limit today. This is where the study\'s data link goes', at: '{{sim/simx/cluster.cpp:119-123}} {{sim/simx/processor.cpp:176-182}}' },
    { from: 'L3', to: 'DRAM', how: '`l3cache_->mem_req_out[i]` ↔ `memsim_->mem_req_in[i]` for i < `L3_MEM_PORTS`',
      when: 'Always', at: '{{sim/simx/processor.cpp:219-223}}' },
    { from: 'core', to: 'gbar', how: 'core `gbar_arrive_out` → cluster `gbar_arrive_in`; cluster `gbar_fwd_out` → `GbarUnit::arrive_in`; `resume_out[i]` comes back down the same path (event links)',
      when: 'The `GbarUnit` exists only with more than one cluster; with one, the cluster resumes its own cores', at: '{{sim/simx/cluster.cpp:68-76}} {{sim/simx/processor.cpp:71-77}} {{sim/simx/cluster.cpp:452-460}}' },
    { from: 'host (DCR writes)', to: 'KMU / every core', how: 'Not a channel: `ProcessorImpl::dcr_write` calls the KMU for KMU DCRs and otherwise every cluster, which calls every socket, which calls every core',
      when: 'KMU DCRs are not broadcast to cores', at: '{{sim/simx/processor.cpp:504-543}} {{sim/simx/cluster.cpp:601-606}} {{sim/simx/socket.cpp:481-486}}' },
  ];

  // ---------- constructor-chain stepper ----------
  const BUILD_STEPS = [
    { tag: 'processor', layer: 'compute', title: 'ProcessorImpl starts with the KMU and the memory model',
      body: 'The processor constructor sizes the KMU by the total core count, then creates the DRAM model with `L3_MEM_PORTS` ports. Both are processor-level singletons.',
      code: `  // create kernel management unit (SimObject)
  constexpr uint32_t total_cores = VX_CFG_NUM_CLUSTERS * NUM_SOCKETS * VX_CFG_SOCKET_SIZE;
  kmu_ = Kmu::Create("kmu", total_cores);

  // create memory simulator; with the CP writing into the last-level cache,
  // the memory side carries a transfer's fills across the launch reset
  auto dram_config = DramSim::platform_config();
  dram_config.block_size = VX_CFG_MEM_BLOCK_SIZE;
  {
    SimPlatform::LaunchKeepScope keep(CP_ON_L2 != 0 || CP_ON_L3 != 0);
    memsim_ = Memory::Create("dram", Memory::Config{VX_CFG_L3_MEM_PORTS, dram_config});
  }`, start: 50, ref: 'sim/simx/processor.cpp:50-61',
      refs: ['sim/simx/processor.cpp:42', 'sim/simx/processor_impl.h:104-107'] },
    { tag: 'processor', layer: 'compute', title: 'One Cluster::Create per cluster, named cluster%d',
      body: 'Clusters are created in index order. The cluster id passed to `Cluster::Create` is the loop index. Everything below a cluster is built inside `Cluster::Impl`, so by the time this loop moves on, the cluster\'s sockets, cores and L2 already exist.',
      code: `  char sname[100];

  // create clusters
  for (uint32_t i = 0; i < VX_CFG_NUM_CLUSTERS; ++i) {
    snprintf(sname, 100, "cluster%d", i);
    clusters_.at(i) = Cluster::Create(sname, i, this);
  }`, start: 63, ref: 'sim/simx/processor.cpp:63-69',
      refs: ['sim/simx/cluster.cpp:743-760'] },
    { tag: 'cluster', layer: 'compute', title: 'Cluster::Impl creates the sockets, then the L2',
      body: 'Each socket gets a global id (`cluster_id × sockets_per_cluster + i`) but a name that only carries the local index. The L2 is created after the sockets and then bound to them with the optional link buffers.',
      code: `    for (uint32_t i = 0; i < sockets_per_cluster; ++i) {
      uint32_t socket_id = cluster_id * sockets_per_cluster + i;
      snprintf(sname, 100, "%s-socket%d", name.c_str(), i);
      // A socket's unit MMU is a cluster-TLB client after every core's two.
      uint32_t unit_tlb_client = sockets_per_cluster * VX_CFG_SOCKET_SIZE * 2 + i;
      sockets_.at(i) = Socket::Create(sname, socket_id, simobject_, unit_tlb_client);
    }`, start: 60, ref: 'sim/simx/cluster.cpp:60-66',
      refs: ['sim/simx/cluster.cpp:80', 'sim/simx/cluster.cpp:86', 'sim/simx/cluster.cpp:190-196'] },
    { tag: 'socket', layer: 'compute', title: 'Socket::Impl creates the L1s, then the cores, then binds them',
      body: 'The socket allocates its own execution domain, creates the I$ and D$ `CacheCluster`s, then creates `SOCKET_SIZE` cores. A core\'s global id is `socket_id × SOCKET_SIZE + i`, while its name uses the local `i`. Core-to-L1 bindings are made last, with `DelayBuffer`s on the D$ side when `L1_LINK_LATENCY` is non-zero.',
      code: `    // create cores
    for (uint32_t i = 0; i < cores_per_socket; ++i) {
      uint32_t core_id = simobject_->id() * cores_per_socket + i;
      snprintf(sname, 100, "%s-core%d", name.c_str(), i);
      cores_.at(i) = Core::Create(sname, core_id, simobject_);
    }`, start: 325, ref: 'sim/simx/socket.cpp:325-330',
      refs: ['sim/simx/socket.cpp:49-52', 'sim/simx/socket.cpp:59-60', 'sim/simx/socket.cpp:90-92', 'sim/simx/socket.cpp:353-364'] },
    { tag: 'core', layer: 'compute', title: 'Core::Impl creates the scheduler first',
      body: 'A core builds its pipeline objects from the knobs: one `Sequencer` and one ibuffer per warp, one `Operands` per issue slice, one coalescer and LMEM switch per LSU block, then the functional units and dispatchers. The `Scheduler` creates the `CtaDispatcher` and `BarrierUnit` that sit inside it. The pipeline page covers the rest.',
      code: `    // create scheduler (SimObject) — also creates the CTA dispatcher.
    snprintf(sname, 100, "%s-scheduler", name.c_str());
    scheduler_ = SimPlatform::instance().create_object<Scheduler>(sname, simobject_);

    // create decoder (SimObject)
    snprintf(sname, 100, "%s-decoder", name.c_str());
    decoder_ = SimPlatform::instance().create_object<Decoder>(sname, instr_pool_);`, start: 131, ref: 'sim/simx/core.cpp:131-137',
      refs: ['sim/simx/scheduler.cpp:71-74', 'sim/simx/core.cpp:153-170', 'sim/simx/core.cpp:201'] },
    { tag: 'processor', layer: 'control', title: 'Back in the processor: global barrier and launch bus',
      body: 'With more than one cluster the processor creates the `GbarUnit` and binds each cluster to it. Then, for every global core index, it finds the core with `get_core` and wires the KMU lane and credit return (details on the launch page).',
      code: `  if constexpr (VX_CFG_NUM_CLUSTERS > 1) {
    gbar_unit_ = GbarUnit::Create("gbar", VX_CFG_NUM_CLUSTERS);
    for (uint32_t i = 0; i < VX_CFG_NUM_CLUSTERS; ++i) {
      clusters_.at(i)->gbar_fwd_out.bind(&gbar_unit_->arrive_in);
      gbar_unit_->resume_out.at(i).bind(&clusters_.at(i)->gbar_fwd_resume_in);
    }
  }`, start: 71, ref: 'sim/simx/processor.cpp:71-77',
      refs: ['sim/simx/processor.cpp:79-122', 'sim/simx/cluster.cpp:702-708'] },
    { tag: 'processor', layer: 'memory', title: 'Last: the L3 is created and every cluster is bound to it',
      body: 'The L3 is created after the clusters and the launch bus. Each cluster port `j` of cluster `i` binds to L3 request port `i × L2_MEM_PORTS + j`, with no delay buffer. Then the L3 binds to the DRAM ports and the constructor ends with `reset()`.',
      code: `  // connect L3 core interfaces
  for (uint32_t i = 0; i < VX_CFG_NUM_CLUSTERS; ++i) {
    for (uint32_t j = 0; j < VX_CFG_L2_MEM_PORTS; ++j) {
      clusters_.at(i)->mem_req_out.at(j).bind(&l3cache_->core_req_in.at(i * VX_CFG_L2_MEM_PORTS + j));
      l3cache_->core_rsp_out.at(i * VX_CFG_L2_MEM_PORTS + j).bind(&clusters_.at(i)->mem_rsp_in.at(j));
    }
  }`, start: 176, ref: 'sim/simx/processor.cpp:176-182',
      refs: ['sim/simx/processor.cpp:128', 'sim/simx/processor.cpp:219-223', 'sim/simx/processor.cpp:252'] },
  ];

  // ---------- code excerpts for the ids section ----------
  const ID_CODE = {
    lane: { code: `  constexpr uint32_t cores_per_cluster = NUM_SOCKETS * VX_CFG_SOCKET_SIZE;
  for (uint32_t i = 0; i < total_cores; ++i) {
    snprintf(sname, 100, "kmu-lane%d", i);
    auto slice = RegSlice<kmu_req_t>::Create(sname, 1);
    auto* core = clusters_.at(i / cores_per_cluster)->get_core(i % cores_per_cluster);`, start: 91, ref: 'sim/simx/processor.cpp:91-95' },
    socket: { code: `    for (uint32_t i = 0; i < sockets_per_cluster; ++i) {
      uint32_t socket_id = cluster_id * sockets_per_cluster + i;
      snprintf(sname, 100, "%s-socket%d", name.c_str(), i);`, start: 60, ref: 'sim/simx/cluster.cpp:60-62' },
    core: { code: `    for (uint32_t i = 0; i < cores_per_socket; ++i) {
      uint32_t core_id = simobject_->id() * cores_per_socket + i;
      snprintf(sname, 100, "%s-core%d", name.c_str(), i);
      cores_.at(i) = Core::Create(sname, core_id, simobject_);`, start: 326, ref: 'sim/simx/socket.cpp:326-329' },
    getcore: { code: `  Core* get_core(uint32_t idx) const {
    uint32_t sockets_per_cluster = sockets_.size();
    if (idx >= sockets_per_cluster * cores_per_socket_) return nullptr;
    uint32_t s = idx / cores_per_socket_;
    uint32_t c = idx % cores_per_socket_;
    return sockets_.at(s)->core(c).get();
  }`, start: 702, ref: 'sim/simx/cluster.cpp:702-708' },
  };

  // ---------- detail panel content, one entry per clickable kind ----------
  // Returns { title, name, layer, cls, blurb, fields:[{k, v}], rtl:[refs], see:[{label, href}] }.
  function detail(kind, m) {
    const cfg = m.cfg, d = m.d;
    const c = m.c || 0, s = m.s || 0, k = m.k || 0;
    const pinNote = (key) => (d.pinned[key] ? ' (pinned by the profile)' : '');
    switch (kind) {
      case 'processor':
        return {
          title: 'Processor', name: 'ProcessorImpl', layer: 'compute',
          cls: '`ProcessorImpl` {{sim/simx/processor_impl.h:26}}, constructor {{sim/simx/processor.cpp:42}}',
          blurb: 'The top of the tree. The host-facing `Processor` wraps one `ProcessorImpl` ({{sim/simx/processor.cpp:612-614}}). Everything else in the picture is created inside its constructor.',
          fields: [
            { k: 'Owns', v: ['`Kmu` named `kmu` {{sim/simx/processor.cpp:52}}', '`Memory` named `dram` {{sim/simx/processor.cpp:60}}',
              cfg.clusters + ' × `Cluster`, named `cluster0` … `cluster' + (cfg.clusters - 1) + '` {{sim/simx/processor.cpp:66-68}}',
              d.hasGbar ? '`GbarUnit` named `gbar` {{sim/simx/processor.cpp:72}}' : 'No `GbarUnit`: it is created only when `NUM_CLUSTERS` > 1 {{sim/simx/processor.cpp:71}}',
              '`Cache` named `l3cache` {{sim/simx/processor.cpp:128}}', d.total + ' launch lanes and credit returns {{sim/simx/processor.cpp:92-122}}'] },
            { k: 'Sized by', v: '`NUM_CLUSTERS` {{VX_config.toml:4}}; everything below is sized by the cluster, socket and core knobs.' },
          ],
          rtl: ['hw/rtl/Vortex.sv:16'],
          see: [{ label: 'SimX in practice: ProcessorImpl::run', href: '#/practice' }],
        };
      case 'kmu':
        return {
          title: 'Kernel management unit', name: 'kmu', layer: 'control',
          cls: '`Kmu` {{sim/simx/kmu/kmu.h:43}}, created as `Kmu::Create("kmu", total_cores)` {{sim/simx/processor.cpp:52}}, sized by {{sim/simx/processor.cpp:51|total_cores}}',
          blurb: 'One KMU for the whole device. It walks the grid and hands one CTA per cycle to a core whose launch lane is ready. Here it matters for the hierarchy because it owns one lane per core, indexed by global core id.',
          fields: [
            { k: 'Owns', v: ['`bus_out`: ' + d.total + ' launch lanes, one per core {{sim/simx/kmu/kmu.h:48}}', '`credit_in`: ' + d.total + ' credit returns {{sim/simx/kmu/kmu.h:53}}',
              'an in-flight CTA count per core {{sim/simx/kmu/kmu.cpp:36}}'] },
            { k: 'Channels', v: 'Lane `i` → `kmu-link-req{i}` (DelayBuffer, only if the link latency > 1) → `kmu-lane{i}` (RegSlice) → the dispatcher of the core with global id `i` {{sim/simx/processor.cpp:92-104}}. Credits return on the mirror path {{sim/simx/processor.cpp:105-121}}.' },
            { k: 'Shared with', v: 'The whole device. KMU DCR writes go only to it and are not broadcast to the cores {{sim/simx/processor.cpp:505-510}}.' },
            { k: 'Sized by', v: 'Total cores (lanes); `KMU_LAUNCH_CREDITS` = ' + cfg.credits + ' {{VX_config.toml:381}}; `KMU_LINK_LATENCY` = ' + cfg.kmulink + ' {{VX_config.toml:377}}.' },
          ],
          rtl: ['hw/rtl/Vortex.sv:106'],
          see: [{ label: 'Kernel launch, end to end', href: '#/launch' }],
        };
      case 'gbar':
        return {
          title: 'Global barrier unit', name: 'gbar', layer: 'compute',
          cls: '`GbarUnit` {{sim/simx/gbar_unit.h:26}}, created as `GbarUnit::Create("gbar", NUM_CLUSTERS)` {{sim/simx/processor.cpp:72}}',
          blurb: d.hasGbar ? 'A barrier that spans clusters. Each cluster counts its own cores\' arrivals, forwards them up, and the unit resumes every cluster once the count is met.'
            : 'Not created with a single cluster ({{sim/simx/processor.cpp:71}}). The cluster then resumes its own cores itself ({{sim/simx/cluster.cpp:455-460}}).',
          fields: [
            { k: 'Owns', v: ['`arrive_in` and `resume_out[NUM_CLUSTERS]` event links {{sim/simx/gbar_unit.h:28-29}}'] },
            { k: 'Channels', v: 'Each cluster\'s `gbar_fwd_out` → `arrive_in`; `resume_out[i]` → that cluster\'s `gbar_fwd_resume_in` {{sim/simx/processor.cpp:74-75}}.' },
            { k: 'Shared with', v: 'Every cluster. Each cluster also keeps `NUM_BARRIERS` arrival masks ({{sim/simx/cluster.cpp:49}}, {{VX_config.toml:61}}).' },
          ],
          rtl: ['hw/rtl/Vortex.sv:425', 'hw/rtl/Vortex.sv:436'],
          see: [{ label: 'Core pipeline: barriers', href: '#/pipeline' }],
        };
      case 'l3':
        return {
          title: 'L3 cache', name: 'l3cache', layer: 'memory',
          cls: '`Cache` {{sim/simx/mem/cache.h:21}}, created as `l3cache` {{sim/simx/processor.cpp:128}}',
          blurb: cfg.l3 ? 'Enabled: the last-level cache for every cluster. It is shared by all clusters and is where cross-cluster stores become visible.'
            : 'Disabled, but still created: `Config.bypass` is `!VX_CFG_L3_ENABLED` ({{sim/simx/processor.cpp:129}}), so it acts as a transparent arbiter and the L2 (or L1) is the last level ({{sim/simx/processor.cpp:124-125}}).',
          fields: [
            { k: 'Owns', v: ['`core_req_in[' + d.l3Inputs + ']`: ' + d.l3Reqs + ' cluster memory ports ({{sim/simx/processor.cpp:179}})' + (d.cpOnL3 ? ' plus one command-processor DMA slot ({{sim/simx/constants.h:142}}, {{sim/simx/processor.cpp:207-216}})' : '') + ' {{sim/simx/constants.h:128}}', '`mem_req_out[' + d.l3Ports + ']` to the DRAM model'] },
            { k: 'Shared with', v: 'All ' + cfg.clusters + ' cluster' + (cfg.clusters > 1 ? 's' : '') + '.' },
            { k: 'Sized by', v: '`L3_ENABLE` {{VX_config.toml:17}}; `L3_SIZE` {{VX_config.toml:356}} (2 MB default); `L3_NUM_BANKS` = ' + d.l3Banks + pinNote('L3_NUM_BANKS') + ' {{VX_config.toml:369}}; `L3_MEM_PORTS` = ' + d.l3Ports + ' {{VX_config.toml:370}}.' },
          ],
          rtl: ['hw/rtl/Vortex.sv:151'],
          see: [{ label: 'Memory hierarchy', href: '#/memory' }],
        };
      case 'dram':
        return {
          title: 'DRAM model', name: 'dram', layer: 'memory',
          cls: '`Memory` {{sim/simx/mem/memory.h:23}}, created as `dram` {{sim/simx/processor.cpp:60}}',
          blurb: 'The processor-level memory model. It is configured from the platform DRAM description and has one request port per L3 memory port.',
          fields: [
            { k: 'Owns', v: ['`mem_req_in[' + d.l3Ports + ']` / `mem_rsp_out` {{sim/simx/mem/memory.h:39-40}}', 'a `DramSim` configured by `DramSim::platform_config()` with block size `MEM_BLOCK_SIZE` {{sim/simx/processor.cpp:56-57}}'] },
            { k: 'Sized by', v: '`L3_MEM_PORTS` ports ({{sim/simx/processor.cpp:60}}), which `PLATFORM_MEMORY_NUM_BANKS` = ' + cfg.membanks + ' caps {{VX_config.toml:92}}; DRAM type and latency {{VX_config.toml:105}} {{VX_config.toml:107}}.' },
          ],
          rtl: [],
          see: [{ label: 'Memory hierarchy', href: '#/memory' }],
        };
      case 'cluster':
        return {
          title: 'Cluster', name: names.cluster(c), layer: 'compute',
          cls: '`Cluster` {{sim/simx/cluster.h:44}}, created by `snprintf(sname, 100, "cluster%d", i)` {{sim/simx/processor.cpp:67}}',
          blurb: 'A group of sockets that share one L2. In the study one cluster is one compute chiplet. This cluster holds global core ids ' + (c * d.cpc) + '–' + ((c + 1) * d.cpc - 1) + '.',
          fields: [
            { k: 'Owns', v: [d.NS + ' × `Socket`, named `' + names.socket(c, 0) + '` … {{sim/simx/cluster.cpp:60-66}}', '`Cache` `' + names.l2(c) + '` {{sim/simx/cluster.cpp:80}}',
              '`gbarriers_[' + 'NUM_BARRIERS' + ']`: per-barrier arrival masks {{sim/simx/cluster.cpp:49}}', '`mem_req_out[' + d.l2Ports + ']` / `mem_rsp_in` {{sim/simx/cluster.cpp:748-749}}'] },
            { k: 'Channels', v: 'Sockets → L2 through optional `l2link` DelayBuffers {{sim/simx/cluster.cpp:127-144}}; L2 → cluster ports {{sim/simx/cluster.cpp:119-123}}; barrier event links {{sim/simx/cluster.cpp:68-76}}.' },
            { k: 'Shared with', v: 'The L2 is shared by all ' + d.NS + ' socket' + (d.NS > 1 ? 's' : '') + '. Across clusters, only the L3, DRAM, KMU and `gbar` are shared.' },
            { k: 'Sized by', v: '`NUM_CORES` (per cluster) {{VX_config.toml:5}}, `SOCKET_SIZE` {{VX_config.toml:6}}, `NUM_CLUSTERS` {{VX_config.toml:4}}.' },
          ],
          rtl: ['hw/rtl/VX_cluster.sv:16'],
          see: [{ label: 'Chiplet mapping', href: '#/hierarchy/chiplet' }],
        };
      case 'l2':
        return {
          title: 'L2 cache', name: names.l2(c), layer: 'memory',
          cls: '`Cache` {{sim/simx/mem/cache.h:21}}, created by `snprintf(sname, 100, "%s-l2cache", name)` {{sim/simx/cluster.cpp:80}}',
          blurb: cfg.l2 ? 'Enabled: one L2 per cluster, shared by its sockets.'
            : 'Disabled, but still created: `Config.bypass` is `!VX_CFG_L2_ENABLE` ({{sim/simx/cluster.cpp:87}}), so it forwards the upstream granule unchanged ({{docs/designs/cache_subsystem.md:71-74}}).',
          fields: [
            { k: 'Owns', v: ['`core_req_in[' + d.l2Inputs + ']`: ' + d.l2Reqs + ' socket memory ports {{sim/simx/cluster.cpp:190-196}}' + (d.cpOnL2 ? ' plus one command-processor DMA slot ({{sim/simx/constants.h:141}}, {{sim/simx/processor.cpp:210-212}})' : ''), '`mem_req_out[' + d.l2Ports + ']` up to the L3 {{sim/simx/cluster.cpp:120-123}}'] },
            { k: 'Shared with', v: 'The ' + d.NS + ' socket' + (d.NS > 1 ? 's' : '') + ' of ' + names.cluster(c) + '.' },
            { k: 'Sized by', v: '`L2_ENABLE` {{VX_config.toml:16}}; `L2_SIZE` {{VX_config.toml:331}} (1 MB default); `L2_NUM_BANKS` = ' + d.l2Banks + pinNote('L2_NUM_BANKS') + ' {{VX_config.toml:349}}; `L2_LINK_LATENCY` = ' + cfg.l2link + ' {{VX_config.toml:344}}.' },
            { k: 'Is it the LLC?', v: (cfg.l2 && !cfg.l3) ? 'Yes: `is_llc` = L2 on and L3 off {{sim/simx/cluster.cpp:102}}.' : 'No' + (cfg.l3 ? ': the L3 is.' : ': it is off.') },
          ],
          rtl: ['hw/rtl/VX_cluster.sv:225'],
          see: [{ label: 'Memory hierarchy', href: '#/memory' }],
        };
      case 'socket':
        return {
          title: 'Socket', name: names.socket(c, s), layer: 'compute',
          cls: '`Socket` {{sim/simx/socket.h:35}}, created by `snprintf(sname, 100, "%s-socket%d", name, i)` {{sim/simx/cluster.cpp:62}}',
          blurb: 'A group of ' + cfg.socket + ' core' + (cfg.socket > 1 ? 's' : '') + ' that share L1 caches. Its `Socket::id()` is ' + names.socketId(d, c, s) + ' (global); the `' + s + '` in the name is the index inside the cluster {{sim/simx/cluster.cpp:61}}.',
          fields: [
            { k: 'Owns', v: ['`CacheCluster` `' + names.icache(c, s) + '`: ' + (d.nI || 1) + (d.nI ? '' : ' bypass') + ' I$ {{sim/simx/socket.cpp:60}}', '`CacheCluster` `' + names.dcache(c, s) + '`: ' + (d.nD || 1) + (d.nD ? '' : ' bypass') + ' D$ {{sim/simx/socket.cpp:92}}',
              cfg.socket + ' × `Core`, named `' + names.core(c, s, 0) + '` … {{sim/simx/socket.cpp:326-330}}',
              d.l1Ports + ' L1 arbiter' + (d.l1Ports > 1 ? 's' : '') + ' `…-l1_arb{port}` and registered `…-breq{port}` / `…-brsp{port}` {{sim/simx/socket.cpp:299-322}}'] },
            { k: 'Shared with', v: 'The L1 caches: the ' + cfg.socket + ' cores arbitrate onto ' + (d.nD || 1) + ' D$ unit' + ((d.nD || 1) > 1 ? 's' : '') + ' with round-robin input arbiters {{sim/simx/mem/cache_cluster.cpp:41-48}}. The socket is one execution domain {{sim/simx/socket.cpp:49-52}}.' },
            { k: 'Sized by', v: '`SOCKET_SIZE` {{VX_config.toml:6}}; `NUM_ICACHES` = ' + d.nI + ' {{VX_config.toml:312}}; `NUM_DCACHES` = ' + d.nD + ' {{VX_config.toml:313}}; `L1_MEM_PORTS` = ' + d.l1Ports + ' {{VX_config.toml:328}}.' },
          ],
          rtl: ['hw/rtl/VX_socket.sv:16'],
          see: [{ label: 'Memory hierarchy', href: '#/memory' }, { label: 'SimX engine: execution domains', href: '#/simx' }],
        };
      case 'l1i':
      case 'l1d': {
        const isI = kind === 'l1i';
        const n = isI ? d.nI : d.nD;
        const en = isI ? cfg.icache : cfg.dcache;
        const nm = isI ? names.icache(c, s) : names.dcache(c, s);
        return {
          title: isI ? 'L1 instruction cache' : 'L1 data cache', name: nm, layer: 'memory',
          cls: '`CacheCluster` {{sim/simx/mem/cache_cluster.h:20}}, created as `' + nm.replace(/^.*-/, '%s-') + '` {{sim/simx/socket.cpp:' + (isI ? '59' : '90') + '}}',
          blurb: en ? n + ' cache unit' + (n > 1 ? 's' : '') + ' behind per-request arbiters, shared by the ' + cfg.socket + ' core' + (cfg.socket > 1 ? 's' : '') + ' of the socket.'
            : 'Disabled: `NUM_' + (isI ? 'ICACHES' : 'DCACHES') + '` is 0, and a `CacheCluster` with 0 units builds one bypass cache instead {{sim/simx/mem/cache_cluster.cpp:31-34}}.',
          fields: [
            { k: 'Owns', v: ['the unit caches, named `' + nm + '0` … (`"%s%d"`) {{sim/simx/mem/cache_cluster.cpp:66}}', 'one `' + nm + '-input-arb{i}` per cache input and `' + nm + '-mem-arb{port}` per memory port {{sim/simx/mem/cache_cluster.cpp:46}} {{sim/simx/mem/cache_cluster.cpp:58}}'] },
            { k: 'Shared with', v: 'The ' + cfg.socket + ' core' + (cfg.socket > 1 ? 's' : '') + ' of ' + names.socket(c, s) + (en ? ' (' + (d.coresPerL1 % 1 ? d.coresPerL1.toFixed(2) : d.coresPerL1) + ' cores per cache).' : '.') },
            { k: 'Sized by', v: isI ? '`ICACHE_ENABLE` {{VX_config.toml:13}}; `ICACHE_SIZE` {{VX_config.toml:256}} (16 KB); `NUM_ICACHES` {{VX_config.toml:312}}; inputs per core = `FETCH_WIDTH` = ' + d.FW + ' {{sim/simx/constants.h:152}}.'
              : '`DCACHE_ENABLE` {{VX_config.toml:14}}; `DCACHE_SIZE` {{VX_config.toml:272}} (16 KB); `NUM_DCACHES` {{VX_config.toml:313}}; `DCACHE_NUM_BANKS` = ' + d.dBanks + pinNote('DCACHE_NUM_BANKS') + ' {{VX_config.toml:315}}; inputs per core = ' + d.dReqs + ' {{sim/simx/constants.h:86}}.' },
          ],
          rtl: [isI ? 'hw/rtl/VX_socket.sv:159' : 'hw/rtl/VX_socket.sv:247'],
          see: [{ label: 'Memory hierarchy', href: '#/memory' }],
        };
      }
      case 'core': {
        const nm = names.core(c, s, k);
        return {
          title: 'Core', name: nm, layer: 'compute',
          cls: '`Core` {{sim/simx/core.h:38}}, constructor {{sim/simx/core.cpp:1439}}, created by `snprintf(sname, 100, "%s-core%d", name, i)` {{sim/simx/socket.cpp:328}}',
          blurb: 'Global core id **' + names.gid(cfg, d, c, s, k) + '**, which is also its KMU lane (`kmu-lane' + names.gid(cfg, d, c, s, k) + '`). The `' + k + '` in the name is the index inside the socket; the id is `socket_id × SOCKET_SIZE + i` = ' + names.socketId(d, c, s) + ' × ' + cfg.socket + ' + ' + k + ' {{sim/simx/socket.cpp:327}}.',
          fields: [
            { k: 'Owns', v: ['`Scheduler` `' + nm + '-scheduler`: ' + cfg.warps + ' warps × ' + cfg.threads + ' threads of state {{sim/simx/scheduler.cpp:65}}, containing `-cta` (`CtaDispatcher`) and `-barrier` (`BarrierUnit`) {{sim/simx/scheduler.cpp:71-74}}',
              '`Decoder` `-decoder` and `Scoreboard` `-scoreboard` {{sim/simx/core.cpp:136}} {{sim/simx/core.cpp:149}}',
              cfg.warps + ' × `Sequencer` `-sequencer{w}` and ' + cfg.warps + ' × ibuffer `-ibuffer{w}` {{sim/simx/core.cpp:153-170}}',
              d.IW + ' × `Operands` `-operand{iw}` {{sim/simx/core.cpp:159-162}}',
              '`LsuUnit` `-lsu`, ' + d.lsuBlocks + ' × `MemCoalescer` `-coalescer{b}` and ' + d.lsuBlocks + ' × `LocalMemSwitch` `-lmem_switch{b}` {{sim/simx/core.cpp:178-188}} {{sim/simx/core.cpp:211-215}}',
              '`LocalMem` `-lmem`, ' + (d.lmemSize / 1024) + ' KB {{sim/simx/core.cpp:201}}',
              '`AluUnit` `-alu`, `FpuUnit` `-fpu`, `SfuUnit` `-sfu` {{sim/simx/core.cpp:325-339}}; the per-unit `Dispatcher`s are created with the core\'s own name unchanged {{sim/simx/core.cpp:382-385}}'] },
            { k: 'Channels', v: '`icache_req_out[' + d.iReqs + ']` and `dcache_req_out[' + d.dReqs + ']` to the socket\'s L1s {{sim/simx/core.cpp:1445-1448}}; barrier links `gbar_arrive_out` / `gbar_resume_in` {{sim/simx/core.cpp:1452-1453}}; the launch lane enters `CtaDispatcher::bus_in` and credits leave by `credit_out` {{sim/simx/cta_dispatcher.cpp:25-26}}.' },
            { k: 'Shared with', v: 'Private: warp state, register files, local memory, functional units. Shared: the socket\'s L1 caches and memory port.' },
            { k: 'Sized by', v: '`NUM_WARPS` = ' + cfg.warps + ' {{VX_config.toml:59}}; `NUM_THREADS` = ' + cfg.threads + ' {{VX_config.toml:60}}; `ISSUE_WIDTH` = ' + d.IW + pinNote('ISSUE_WIDTH') + ' {{VX_config.toml:67}}; `FETCH_WIDTH` = ' + d.FW + ' {{VX_config.toml:71}}; `IBUF_SIZE` {{VX_config.toml:64}}.' },
          ],
          rtl: ['hw/rtl/core/VX_core.sv:20'],
          see: [{ label: 'Core pipeline and SIMT', href: '#/pipeline' }, { label: 'Kernel launch: CTA dispatcher', href: '#/launch' }],
        };
      }
      default:
        return null;
    }
  }

  // ---------- chiplet mapping (overlay) ----------
  const CHIPLET_ROWS = [
    { idea: '[[coordinator]]', box: 'KMU box (top left)', simx: 'The single `Kmu` named `kmu`', where: '{{sim/simx/processor.cpp:52}}' },
    { idea: '[[compute-chiplet]]', box: 'Cluster boxes', simx: 'One `Cluster`: sockets, L1s, one L2', where: '{{sim/simx/processor.cpp:66-68}}' },
    { idea: '[[control-link]]', box: 'Dashed edge from the KMU', simx: 'One `kmu-lane` + `kmu-credit` pair per core, with `DelayBuffer`s when the latency is above 1', where: '{{sim/simx/processor.cpp:92-122}}' },
    { idea: '[[data-link]]', box: 'Edge from each cluster to the L3', simx: 'The cluster memory ports bound straight to the L3, no delay and no bandwidth limit', where: '{{sim/simx/processor.cpp:176-182}}' },
    { idea: '[[base-die]]', box: 'L3 and DRAM boxes', simx: '`l3cache` and `dram`', where: '{{sim/simx/processor.cpp:128}} {{sim/simx/processor.cpp:60}}' },
  ];

  VX.data.hierarchy = {
    defaults: DEFAULTS, baseline: BASELINE, profiles: PROFILES, rows: ROWS, levels: LEVELS, channels: CHANNELS,
    buildSteps: BUILD_STEPS, idCode: ID_CODE, chipletRows: CHIPLET_ROWS,
    derive, decode, checks, detail, names, fmtBytes, clog2, up,
  };
})();
