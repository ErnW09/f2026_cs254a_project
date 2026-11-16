/* Data for the memory hierarchy page (owner: E). Generated from /tmp/memgen/memory.src.js: the code excerpts are
   copied verbatim from the pinned vortex tree (commit 532d749); every other line was written by hand.

   ──────────────────────────────────────────────────────────────────────────────────────────────────
   RULE SETS the page's small simulators follow (each rule cites the line it comes from)

   R1  Role and write policy per level (the toggles on the hierarchy map).
       dcache_is_llc = !L2 && !L3            VX_config.toml:243      l2_is_llc = L2 && !L3         VX_config.toml:242
       l3_is_llc     = L3                    VX_config.toml:244      single_core = cores==1 && clusters==1   VX_config.toml:245
       single_cluster = clusters==1          VX_config.toml:246
       DCACHE_WRITEBACK = dcache_is_llc && single_core   VX_config.toml:278
       L2_WRITEBACK     = l2_is_llc && single_cluster    VX_config.toml:333
       L3_WRITEBACK     = l3_is_llc                      VX_config.toml:358
       a cache with its ENABLE off is built in bypass mode (Config.bypass = !ENABLED)
                                              socket.cpp:61,93   cluster.cpp:87   processor.cpp:129
       lazy_fetch = write-back && is_llc      VX_config.toml:285,335,360
       Line / sector: L1 line = MEM_BLOCK (64 B); an enabled L2 (L3) has 128 B lines and 64 B sectors, a disabled one forwards
       the upstream granule.                  VX_config.toml:85-89
   R2  Address decode of one cache bank (the geometry explorer): sim/simx/mem/cache.cpp:90-131
       offset_bits = L-W; way_bytes = ways << (L+B); sets = size / way_bytes; index_bits = log2ceil(sets)
       word = bits [W, L-1]; bank = [L, L+B-1]; set = [L+B, L+B+index_bits-1]; tag = [L+B+index_bits, addr_width-1];
       sector = [S, L-1]. The bank and set hashes (bank_hash, set_hash) are not modelled.
   R3  Coalescer grouping (the lanes demo): sim/simx/mem/mem_coalescer.cpp:180-247 and constants.h:84-86, VX_config.toml:277
       DCACHE_WORD = min(L1_LINE, MEM_BLOCK, XLENB * 2^((clog2(NT)+1)/2)) with integer division; DCACHE_CHANNELS = ceil(NT*XLENB / WORD)
       lane i belongs to channel group i / (NT/CHANNELS); per round each group takes its lowest unsent lane as the seed and merges
       the later lanes of the group whose address has the same WORD-aligned granule; rounds repeat until every lane is sent; a request
       split into N rounds counts N-1 misses (mem_coalescer.cpp:284-286). Coalescer is wired only when NT > 1 and WORD > XLENB (core.cpp:182).
   R4  Local-memory bank passes (the lanes demo): sim/simx/mem/local_mem.cpp:126-165
       bank = (word index) mod banks, banks = NUM_LSU_LANES (VX_config.toml:391), word = XLENB; each pass gives every bank to its lowest
       pending lane; a plain read also takes every pending lane that reads the same word; a store or atomic takes its bank alone.
   R5  Address class (the router): sim/simx/types.h:918-928 with the windows from VX_types.toml:20-48 and VX_config.toml:384-395.
   R6  CTA slots in LMEM: sim/simx/cta_dispatcher.cpp:82-104 and 137-145: stride = lmem_size rounded up to MEM_BLOCK_SIZE;
       usable slots = min(NUM_WARPS, floor(LMEM_SIZE / stride)), at least 1 (with a warning); slot s starts at LMEM base + s * stride (:202).
   R7  Link round trips (the link sliders): each link adds its latency in each direction (VX_config.toml:300-307, 340-344; docs/simulation.md:301-309).
   ────────────────────────────────────────────────────────────────────────────────────────────────── */
window.VX.data["memory"] = {

  /* ---------- hierarchy map: node details (click a box) ---------- */
  nodes: {
    lsu: {
      title: 'LsuUnit', layer: 'compute', cls: 'LsuUnit',
      simx: ['sim/simx/core.cpp:178-179|created in Core', 'sim/simx/lsu_unit.cpp:553|process_request_step', 'sim/simx/lsu_unit.cpp:315|process_response_step'],
      rtl: ['hw/rtl/core/VX_lsu_unit.sv'],
      does: 'Turns a memory instruction into one `LsuReq` per beat of `NUM_LSU_LANES` lanes and parks every load in a pending pool; the pool slot is the request\'s tag. On the way back it picks each lane\'s word out of the returned block, formats it, and releases the slot.',
      wires: 'Sends to `lmem_switch(b)->ReqIn` {{sim/simx/lsu_unit.cpp:810}} and drains `lmem_switch(b)->RspOut` {{sim/simx/lsu_unit.cpp:316}}. One block `b` per issue slice.',
      knobs: '`NUM_LSU_LANES` {{VX_config.toml:128}}, `NUM_LSU_BLOCKS` {{VX_config.toml:129}}, `LSU_PENDING_SIZE` {{VX_config.toml:139}}',
      page: ['#/pipeline', 'Core pipeline and SIMT: the LSU'],
    },
    sw: {
      title: 'LocalMemSwitch', layer: 'memory', cls: 'LocalMemSwitch',
      simx: ['sim/simx/mem/local_mem_switch.h:20', 'sim/simx/mem/local_mem_switch.cpp:35|on_tick', 'sim/simx/core.cpp:211-215|one per LSU block'],
      rtl: ['hw/rtl/mem/VX_lmem_switch.sv:24'],
      does: 'Splits each warp request lane by lane with `get_addr_type`: lanes in the local-memory window go to `ReqOutLmem`, all other lanes (global and I/O) to `ReqOutDC`. A request with both kinds of lane is sent to both outputs. Responses from either side merge into one response buffer toward the LSU.',
      wires: '`ReqIn`/`RspOut` to the LSU, `ReqOutLmem`/`RspInLmem` to `LocalMem` {{sim/simx/core.cpp:217-221}}, `ReqOutDC`/`RspInDC` to the coalescer or adapter {{sim/simx/core.cpp:227-258}}.',
      knobs: '`VX_CFG_LMEM_ENABLE` {{VX_config.toml:15}}. When off, `get_addr_type` never returns `Shared` {{sim/simx/types.h:922}}, so every lane takes the cache path.',
      page: ['#/memory/lanes', 'Lanes: coalescer and local memory'],
    },
    co: {
      title: 'MemCoalescer / LsuMemAdapter', layer: 'memory', cls: 'MemCoalescer',
      simx: ['sim/simx/mem/mem_coalescer.h:18', 'sim/simx/mem/mem_coalescer.cpp:51|on_tick', 'sim/simx/mem/lsu_mem_adapter.h:20', 'sim/simx/core.cpp:181-193|choice'],
      rtl: ['hw/rtl/libs/VX_mem_coalescer.sv:17', 'hw/rtl/mem/VX_lsu_adapter.sv:16'],
      does: 'Converts a warp-wide `LsuReq` into per-channel `MemReq`s. The coalescer merges lanes that fall in the same cache-word granule and keeps the LSU tag in its own table; the adapter is a plain per-lane conversion that replaces it when the core has a single thread (no coalescing is possible).',
      wires: 'Memory side: `ReqOut[c]`/`RspIn[c]` for each of `DCACHE_CHANNELS` channels, bound to the core\'s `dcache_req_out` {{sim/simx/core.cpp:313-316}}.',
      knobs: '`DCACHE_WORD_SIZE` {{VX_config.toml:277}} sets the granule and the channel count {{sim/simx/constants.h:84-86}}.',
      page: ['#/memory/lanes', 'Lanes: coalescer and local memory'],
    },
    lmem: {
      title: 'LocalMem', layer: 'memory', cls: 'LocalMem',
      simx: ['sim/simx/mem/local_mem.h:27', 'sim/simx/core.cpp:201-209|created in Core', 'sim/simx/mem/local_mem.cpp:126|bank_of'],
      rtl: ['hw/rtl/mem/VX_lmem_unit.sv:35'],
      does: 'The core\'s scratchpad: one bank per LSU lane, word-interleaved. It serves a warp request in passes: each pass gives every bank to its lowest pending lane, so lanes that collide on a bank are served in later passes. It is not behind the cache and never misses.',
      wires: '`ReqIn[b]`/`RspOut[b]` per LSU block to the switch, plus row-wide DMA ports for the DXA and tensor-core tile buffer.',
      knobs: '`LMEM_NUM_BANKS` {{VX_config.toml:391}}, `LMEM_SIZE` {{VX_config.toml:395}}',
      page: ['#/memory/lanes', 'Lanes: coalescer and local memory'],
    },
    fetch: {
      title: 'Core::fetch (instruction fetch)', layer: 'compute', cls: 'Core fetch',
      simx: ['sim/simx/core.cpp:556|fetch slice', 'sim/simx/core.cpp:660-664|MemReq out'],
      rtl: [],
      does: 'Each frontend slice sends one `MemReq` per fetch (`tag` = its pending-icache slot, `hart_id` = core id) on its own I$ port and decodes the instruction from the returned block.',
      wires: '`icache_req_out[f]`/`icache_rsp_in[f]` bound straight to the socket\'s I$ {{sim/simx/socket.cpp:355-358}}: no L1 link on this side.',
      knobs: '`FETCH_WIDTH` {{VX_config.toml:71}}',
      page: ['#/pipeline', 'Core pipeline and SIMT: fetch'],
    },
    l1link: {
      title: 'L1 link', layer: 'memory', cls: 'DelayBuffer × 2 per D$ port',
      simx: ['sim/simx/socket.cpp:334-351|bind_l1_link', 'sim/simx/delay_buffer.h:28|DelayBuffer'],
      rtl: [],
      does: 'Optional extra delay between a core\'s D$ port and the D$, in cycles each way, at full throughput. Built only when `VX_CFG_L1_LINK_LATENCY` is non-zero; otherwise the channels are bound directly. Stands for a GPU whose global loads pass through an L1/texture pipeline. Local memory does not use it.',
      wires: 'One request `DelayBuffer<MemReq>` and one response `DelayBuffer<MemRsp>` per D$ port {{sim/simx/socket.cpp:360-363}}.',
      knobs: '`VX_CFG_L1_LINK_LATENCY` = 0 {{VX_config.toml:307}}',
      page: ['#/memory/links', 'Link latencies'],
    },
    dcache: {
      title: 'L1 D$', layer: 'memory', cls: 'CacheCluster → Cache', cache: 'dcache',
      simx: ['sim/simx/socket.cpp:90-122|Config', 'sim/simx/mem/cache_cluster.cpp:18|CacheCluster ctor', 'sim/simx/mem/cache.cpp:3074|Cache::Impl'],
      rtl: ['hw/rtl/cache/VX_cache_cluster.sv:16', 'hw/rtl/cache/VX_cache_bank.sv:16'],
      does: 'One `CacheCluster` per socket holding `NUM_DCACHES = up(SOCKET_SIZE/4)` `Cache` units; the cores of a socket reach them through a round-robin arbiter per port. A unit has `NUM_BANKS` banks, each with its own tags, data, MSHR and pipeline FIFO. Non-cacheable (I/O) requests are split off ahead of the banks.',
      wires: 'In: `core_req_in[core][port]` from each core. Out: `mem_req_out[port]` to the socket\'s memory arbiter {{sim/simx/socket.cpp:301-312}}.',
      knobs: '`DCACHE_SIZE` {{VX_config.toml:272}}, `NUM_WAYS` {{VX_config.toml:273}}, `NUM_BANKS` {{VX_config.toml:315}}, `MSHR_SIZE` {{VX_config.toml:290}}, `LATENCY` {{VX_config.toml:299}}',
      page: ['#/memory/cache', 'Inside a SimX Cache'],
    },
    icache: {
      title: 'L1 I$', layer: 'memory', cls: 'CacheCluster → Cache', cache: 'icache',
      simx: ['sim/simx/socket.cpp:59-88|Config', 'sim/simx/mem/cache_cluster.cpp:18|CacheCluster ctor'],
      rtl: ['hw/rtl/cache/VX_cache_cluster.sv:16'],
      does: 'The instruction cache: one `CacheCluster` per socket, built write-through and never the last-level cache, with a 4 B word and one port per fetch slice. A bank merges same-line fetches from the slices in the same cycle (`READ_MERGE`).',
      wires: 'In: `icache_req_out` from each core\'s fetch {{sim/simx/socket.cpp:355-358}}. Out: shares the socket memory port with the D$, I$ first {{sim/simx/socket.cpp:301-312}}.',
      knobs: '`ICACHE_SIZE` {{VX_config.toml:256}}, `NUM_WAYS` {{VX_config.toml:257}}, `MSHR_SIZE` {{VX_config.toml:259}}, `LATENCY` {{VX_config.toml:270}}, `READ_MERGE` {{VX_config.toml:269}}',
      page: ['#/memory/cache', 'Inside a SimX Cache'],
    },
    l2link: {
      title: 'L2 link', layer: 'memory', cls: 'DelayBuffer × 2 per port',
      simx: ['sim/simx/cluster.cpp:125-144|bind_l2_link', 'sim/simx/cluster.cpp:190-196|used for every socket port'],
      rtl: [],
      does: 'Optional extra delay between each socket memory port and the cluster\'s L2 input, in cycles each way. It is on the wire, not in the cache: it is built even when the L2 is disabled and then sits in front of the pass-through.',
      wires: 'One `DelayBuffer<MemReq>` and one `DelayBuffer<MemRsp>` per (socket, port) {{sim/simx/cluster.cpp:193}}.',
      knobs: '`VX_CFG_L2_LINK_LATENCY` = 0 {{VX_config.toml:344}}',
      page: ['#/memory/links', 'Link latencies'],
    },
    l2: {
      title: 'L2', layer: 'memory', cls: 'Cache (one per cluster)', cache: 'l2',
      simx: ['sim/simx/cluster.cpp:80-116|Cache::Create', 'sim/simx/mem/cache.cpp:3074|Cache::Impl'],
      rtl: ['hw/rtl/cache/VX_cache_wrap.sv:16'],
      does: 'A single `Cache` per cluster, shared by its sockets. Built with 128 B lines and 64 B sectors when enabled (a fill moves one 64 B sector). Disabled by default; the object is still built and then holds only a bypass arbiter.',
      wires: 'In: `core_req_in[i]` from the sockets through the L2 link (plus an optional CP DMA slot). Out: `mem_req_out[port]` bound to the L3 {{sim/simx/processor.cpp:179-180}}.',
      knobs: '`L2_ENABLE` {{VX_config.toml:16}}, `L2_SIZE` {{VX_config.toml:331}}, `NUM_WAYS` {{VX_config.toml:332}}, `NUM_BANKS` {{VX_config.toml:349}}, `LATENCY` {{VX_config.toml:339}}',
      page: ['#/memory/cache', 'Inside a SimX Cache'],
    },
    l3: {
      title: 'L3', layer: 'memory', cls: 'Cache (one per processor)', cache: 'l3',
      simx: ['sim/simx/processor.cpp:124-155|Cache::Create', 'sim/simx/processor.cpp:176-182|inputs from every cluster'],
      rtl: ['hw/rtl/cache/VX_cache_wrap.sv:16'],
      does: 'The single cache shared by all clusters, with one core input per (cluster, L2 memory port). When enabled it is the last-level cache and write-back. Disabled by default.',
      wires: 'In: `core_req_in[cluster * L2_MEM_PORTS + port]`, bound directly to each cluster. Out: `mem_req_out[port]` to the DRAM model {{sim/simx/processor.cpp:220-223}}.',
      knobs: '`L3_ENABLE` {{VX_config.toml:17}}, `L3_SIZE` {{VX_config.toml:356}}, `NUM_WAYS` {{VX_config.toml:357}}, `NUM_BANKS` {{VX_config.toml:369}}, `LATENCY` {{VX_config.toml:364}}',
      page: ['#/memory/cache', 'Inside a SimX Cache'],
    },
    dram: {
      title: 'Memory (DRAM model)', layer: 'memory', cls: 'Memory + DramSim',
      simx: ['sim/simx/processor.cpp:54-61|created in ProcessorImpl', 'sim/simx/mem/memory.cpp:32|Memory::Impl', 'sim/common/dram_sim.cpp:352|platform_config'],
      rtl: [],
      does: 'A crossbar over the memory banks (block address interleaved), then one Ramulator-timed DRAM channel per bank. A read takes its data from the backing RAM when the request arrives; only the response is delayed. `ProcessorImpl` counts the reads and writes arriving at its request ports {{sim/simx/processor.cpp:226-232}}.',
      wires: '`mem_req_in[port]`/`mem_rsp_out[port]` per L3 memory port {{sim/simx/processor.cpp:220-223}}.',
      knobs: '`PLATFORM_MEMORY_NUM_BANKS` {{VX_config.toml:92}}, `TYPE` {{VX_config.toml:105}}, `DATA_RATE` {{VX_config.toml:106}}, `LATENCY` {{VX_config.toml:107}}',
      page: ['#/memory/more', 'AMOs, flush and the DRAM model'],
    },
  },

  /* ---------- journey stepper ---------- */
  steps: [
    {
      title: 'The LSU issues a warp-wide request', tag: 'LSU', layer: 'compute',
      hl: ['lsu', 'sw', 'e-lsu-sw'],
      body: 'A load reaches `LsuUnit`. For each beat of `NUM_LSU_LANES` lanes it builds an `LsuReq`: the op, a lane mask, one address per active lane, and the issuing core and warp. A load takes a slot in the LSU\'s `pending_reqs` pool, and that slot index is the request\'s [[mem-tag|tag]]. Plain stores take no slot because they normally get no response. The request enters the [[lmem-switch]] in the same cycle.',
      refs: ['sim/simx/lsu_unit.cpp:725|LsuReq built', 'sim/simx/lsu_unit.cpp:803|tag = pending slot', 'sim/simx/lsu_unit.cpp:810|send to the switch'],
      msg: { kind: 'LsuReq', note: 'Example: a 4-thread warp, all lanes active, 4 B stride.', rows: [
        ['op', 'LD', ''], ['mask', '0b1111', 'lanes that take part'], ['addrs[0..3]', '0x80001a40, a44, a48, a4c', 'one byte address per lane'],
        ['tag', 'LSU pending slot', 'allocated here'], ['cid / wid', 'core id / warp id', ''], ['uuid', 'trace id of the instruction', 'only for debug output'], ['tids[]', 'thread index per lane', 'for hart_id later'] ] },
    },
    {
      title: 'The switch sorts lanes: local memory or the cache path', tag: 'switch', layer: 'memory',
      hl: ['sw', 'co', 'e-sw-co'],
      body: 'For each active lane the switch calls `get_addr_type`. A lane inside the local-memory window (`Shared`) is copied into the LMEM request; every other lane, I/O addresses included, into the data-cache request. If both requests are non-empty, both outputs are sent. Here every lane is `Global`, so one request with the same mask moves on toward the [[coalescer]]. The `op`, `tag`, `cid`, `wid`, `uuid` and `tids` are copied unchanged.',
      refs: ['sim/simx/mem/local_mem_switch.cpp:81|classify each lane', 'sim/simx/mem/local_mem_switch.cpp:86|Shared → LMEM', 'sim/simx/mem/local_mem_switch.cpp:113-115|send to the DC side', 'sim/simx/types.h:918-928|get_addr_type'],
      msg: { kind: 'LsuReq', note: 'The dcache-side copy; only the lane selection changed.', rows: [
        ['mask', '0b1111', 'Global lanes only'], ['tag', 'LSU pending slot', 'unchanged'], ['addrs[]', 'as issued', 'copied for Global lanes']] },
    },
    {
      title: 'The coalescer turns lanes into MemReqs', tag: 'coalescer', layer: 'memory',
      hl: ['co', 'e-co-l1link'],
      body: 'In the stock 4-thread core (XLEN 32) the D$ word is 8 B and there are two channels, so lanes 0-1 form channel 0 and lanes 2-3 channel 1. Within a group, lanes whose addresses fall in the same 8 B granule merge: here lane 0 (…a40) and lane 1 (…a44), and lanes 2 and 3. The coalescer allocates a slot in its read table, stores the LSU\'s tag and the lane mask there, and builds one [[memreq|MemReq]] per channel with its own tag, a `hart_id` from `make_hart_id(cid, wid, tid)` and the `io`/`local` flags. It builds a batch on one tick and issues it the next. A one-thread core has no coalescer; a `LsuMemAdapter` converts the request when the channels are bound.',
      refs: ['sim/simx/core.cpp:182-193|coalescer or adapter', 'sim/simx/mem/mem_coalescer.cpp:186|granule address', 'sim/simx/mem/mem_coalescer.cpp:256|read-table tag', 'sim/simx/mem/mem_coalescer.cpp:268-279|MemReq built', 'sim/simx/mem/mem_coalescer.cpp:288-293|build tick, then drain tick'],
      code: { ref: 'sim/simx/mem/mem_coalescer.cpp:251-257', text: "  uint32_t tag = 0;\n  if (!in_req.is_write() || in_is_amo) {\n    // Allocate a response tag for read requests and AMOs (which always\n    // return rd). Without the AMO branch the response would route through\n    // the write path and the LSU MSHR replay would never fire.\n    tag = pending_rd_reqs_.allocate(pending_req_t{in_req.tag, cur_mask});\n  }" },
      msg: { kind: 'MemReq', note: 'One of the two requests (channel 0). The coalescer\'s demo below shows how lanes group.', rows: [
        ['op', 'LD', ''], ['addr', '0x80001a40', 'lane address rounded down to the 8 B granule'], ['data / byteen', 'none / 0', 'a load carries no payload'],
        ['tag', 'coalescer slot', 'the LSU tag now lives in the coalescer\'s table'], ['hart_id', 'make_hart_id(core, warp, 0)', 'thread index 0 for a non-atomic'],
        ['uuid', 'same as the LsuReq', ''], ['flags', 'io=0, local=0', 'from the address class']] },
    },
    {
      title: 'Across the L1 link into the data cache', tag: 'L1 link', layer: 'memory',
      hl: ['l1link', 'e-l1link-dc', 'dcache'],
      body: 'The request leaves the core on `dcache_req_out`. A two-entry buffer sits ahead of the port that can carry a fence token. With `VX_CFG_L1_LINK_LATENCY` non-zero the socket inserts a `DelayBuffer` pair (request and response) between the core and the cache; at zero the channels are simply bound. Inside the `CacheCluster`, a round-robin arbiter per port picks among the cores that share the D$ unit, and the `Cache` hands the request to its port arbiter, which sends it to a bank. The I$ path is the same without the link.',
      refs: ['sim/simx/core.cpp:260-270|flush buffer ahead of the port', 'sim/simx/core.cpp:313-316|direct bind (no VM)', 'sim/simx/socket.cpp:334-351|L1 link', 'sim/simx/mem/cache_cluster.cpp:44-52|input arbiters', 'sim/simx/mem/cache.cpp:3164-3166|port arbiter'],
      msg: { kind: 'MemReq', note: 'Same message. The tag only grows if several cores share a D$ unit (the arbiter appends the core index).', rows: [
        ['tag', 'coalescer slot (+ core index bits)', 'arbiters append input bits'], ['addr', '0x80001a40', 'unchanged']] },
    },
    {
      title: 'The bank admits the request', tag: 'L1 D$', layer: 'memory',
      hl: ['dcache'],
      body: 'Each cycle a bank starts at most one new item, in priority order: a replay, then a [[fill]], then a core request. A new core request first needs a free [[mshr]] slot (the check counts requests still in the pipe), and it may join an existing miss chain on the same (set, tag, sector). Otherwise it is pushed into `pipe_req_`, a FIFO whose depth is the cache\'s `latency` (`VX_CFG_DCACHE_LATENCY`, 2 by default). The tag check happens when it comes out the other end.',
      refs: ['sim/simx/mem/cache.cpp:978-985|input priority', 'sim/simx/mem/cache.cpp:1229-1232|MSHR slot check', 'sim/simx/mem/cache.cpp:1256-1262|join an existing chain', 'sim/simx/mem/cache.cpp:1324|push into the pipe', 'sim/simx/mem/cache.cpp:805|pipe_req_ depth = latency'],
      msg: { kind: 'bank_req_t', note: 'Internal bank record built from the core request.', rows: [
        ['type', 'Core', 'other types: Fill, Replay, Park, AmoProbe, AmoWb'], ['addr', '0x80001a40', ''], ['req_tag', 'coalescer slot', 'saved to answer with'],
        ['hart_id, uuid', 'as in the MemReq', ''], ['write', 'false', ''], ['adm_seq', 'admission counter', 'replays drain oldest first']] },
    },
    {
      title: 'Tag check misses: allocate an MSHR, send a fill', tag: 'L1 D$', layer: 'memory',
      hl: ['dcache'],
      body: 'At the head of the pipe the bank decodes the address into set, tag and [[sector]], scans the ways of the set (`tag_match`) and tests the sector\'s valid bit. On a miss the tag array is not touched yet; the victim way is chosen when the fill arrives. The request goes into an MSHR slot. If no fill is already pending for that sector, the bank builds a new `MemReq`: `addr` rounded to the sector, `tag` = the MSHR slot, same `hart_id` and `uuid`. `send_mem_req` delays it by `MEM_REQ_DELAY` (2 cycles in the stock config). `read_misses` is incremented.',
      refs: ['sim/simx/mem/cache.cpp:1940|tag_match', 'sim/simx/mem/cache.cpp:1945|sector hit?', 'sim/simx/mem/cache.cpp:2052|miss branch', 'sim/simx/mem/cache.cpp:2111|MSHR enqueue', 'sim/simx/mem/cache.cpp:2117-2123|fill MemReq', 'sim/simx/mem/cache.cpp:2129|read_misses', 'sim/simx/mem/cache.cpp:775-782|MEM_REQ_DELAY'],
      code: { ref: 'sim/simx/mem/cache.cpp:2111-2125', text: "          int mshr_id = mshr_.enqueue(bank_req, set_id, addr_tag, sector_id, partial_resident);\n          DT(3, this->name() << \" mshr-enqueue: \" << bank_req);\n          if (lazy_alloc || refetch_loop) {\n            lazy_q_->push(mshr_id);\n            DT(3, this->name() << (lazy_alloc ? \" lazy-alloc: \" : \" refetch-loop: \") << bank_req);\n          } else if (!fill_pending) {\n            MemReq fill;\n            fill.addr  = params_.mem_addr_sector(bank_id_, set_id, addr_tag, sector_id);\n            // op defaults to MemOp::LD \u2014 fill is a load.\n            fill.tag   = mshr_id; // routes the fill response back here\n            fill.hart_id   = bank_req.hart_id;\n            fill.uuid  = bank_req.uuid;\n            this->send_mem_req(fill);\n            DT(3, this->name() << \" fill-req: \" << fill);\n            ++pending_fill_reqs_;" },
      msg: { kind: 'MemReq', note: 'The fill request this bank sends down. Address granularity changed from 8 B to a 64 B sector.', rows: [
        ['op', 'LD', 'default: a fill is a load'], ['addr', '0x80001a00', 'sector base (was 0x…a40)'], ['tag', 'L1 MSHR slot', 'routes the response back to this MSHR'],
        ['hart_id, uuid', 'copied from the request', ''], ['data / byteen', 'none / 0', '']] },
    },
    {
      title: 'Out of the socket, optionally across the L2 link', tag: 'socket', layer: 'memory',
      hl: ['dcache', 'e-dc-l2link', 'l2link'],
      body: 'The bank request passes the bank-to-port arbiter and the non-cacheable arbiter to the cache\'s `mem_req_out`. In a stock socket (no TEX, RTU or DXA) one more arbiter merges the I$ and D$ ports, I$ first, and each direction crosses a one-cycle `RegSlice` onto the socket\'s memory port. Every arbiter that merges inputs appends the input index to the tag\'s low bits; the response path removes them. In the cluster, `VX_CFG_L2_LINK_LATENCY` inserts another `DelayBuffer` pair between the socket port and the L2 input. That link is part of the wiring, so it exists whether or not the L2 is enabled.',
      refs: ['sim/simx/mem/cache.cpp:3135-3152|bank → port arbiters', 'sim/simx/socket.cpp:301-312|I$/D$ arbiter', 'sim/simx/socket.cpp:233-249|RegSlice on the memory port', 'sim/simx/types.h:1840|tag gets input bits', 'sim/simx/cluster.cpp:127-144|L2 link', 'sim/simx/cluster.cpp:190-195|bound for every socket port'],
      msg: { kind: 'MemReq', note: 'Tag shape after the socket arbiter (symbolic).', rows: [
        ['tag', '{ L1 MSHR slot, D$/I$ input bit }', 'appended at the low end'], ['addr', '0x80001a00', ''] ] },
    },
    {
      title: 'L2: the same machinery one level down', tag: 'L2', layer: 'memory',
      hl: ['l2link', 'e-l2link-l2', 'l2'],
      body: 'The [[l2-cache|L2]] is the same `Cache` class built with a different `Config`. To it, the L1\'s fill is an ordinary core request: it goes through the same admission, tag check, miss, MSHR and fill steps, with sets sized for 128 B lines and 64 B sectors. On a miss it sends its own fill out of the cluster, with a new tag, its own MSHR slot. (This walk-through assumes the L2 and the L3 are enabled. L2 and L3 are off in the stock config; see the section on bypass.)',
      refs: ['sim/simx/cluster.cpp:86|Cache::Create for the L2', 'VX_config.toml:86-87|L2 line and sector', 'sim/simx/mem/cache.cpp:2117-2123|same fill code', 'sim/simx/cluster.cpp:119-123|L2 memory ports → cluster ports'],
      msg: { kind: 'MemReq', note: 'The L2\'s fill. hart_id and uuid are carried along so a trace can follow the request.', rows: [
        ['addr', '0x80001a00', 'still the 64 B sector'], ['tag', 'L2 MSHR slot (+ arbiter bits)', 'new tag'], ['hart_id, uuid', 'same as at L1', '']] },
    },
    {
      title: 'Across the L2 → L3 binding: no delay today', tag: 'data link', layer: 'memory',
      hl: ['l2', 'e-l2-l3', 'l3'],
      body: 'The cluster\'s `mem_req_out` ports are bound straight to the L3\'s core inputs, one per (cluster, port) pair, and the L3\'s `core_rsp_out` straight back. No `DelayBuffer`, no `RegSlice`, no bandwidth limit: this is the one hop between two cache levels that has no link setting.',
      refs: ['sim/simx/processor.cpp:177-181|cluster → L3 binding', 'sim/simx/processor.cpp:179|request', 'sim/simx/processor.cpp:180|response'],
      chiplet: 'This is the wire that becomes each chiplet\'s data link. Planned: a latency and a bandwidth limit on every `(cluster, port)` pair ({{project/docs/checkin.md|checkin §4}}). See the links section for the existing pattern.',
      msg: { kind: 'MemReq', note: 'Unchanged across the binding.', rows: [['tag', 'L2 MSHR slot (+ arbiter bits)', ''], ['addr', '0x80001a00', '']] },
    },
    {
      title: 'L3 misses; the DRAM model takes the request', tag: 'L3 + DRAM', layer: 'memory',
      hl: ['l3', 'e-l3-dram', 'dram'],
      body: 'The [[l3-cache|L3]] misses the same way and sends a fill from `l3cache.mem_req_out` to the processor\'s `Memory` object. `Memory` routes each request through a crossbar that interleaves by block address across its channels, performs the read against the backing RAM immediately (the response will carry that 64 B block), and hands the request to `DramSim`, which times it with Ramulator. Only the response is delayed.',
      refs: ['sim/simx/processor.cpp:220-223|L3 → memsim', 'sim/simx/mem/memory.cpp:63-67|crossbar by block address', 'sim/simx/mem/memory.cpp:96-121|read RAM at arrival', 'sim/simx/mem/memory.cpp:132|dram_sim_.send_request'],
      msg: { kind: 'MemReq', note: 'The L3\'s fill, as the DRAM model sees it.', rows: [['addr', '0x80001a00', ''], ['tag', 'L3 MSHR slot (+ arbiter bits)', ''], ['op', 'LD', '']] },
    },
    {
      title: 'DRAM responds', tag: 'DRAM', layer: 'memory',
      hl: ['dram', 'e-l3-dram', 'l3'],
      body: 'When `DramSim` completes the access it calls back into `Memory`, which builds a [[memrsp|MemRsp]] from the request\'s tag, hart id and uuid, attaches the block it read earlier, and sends it through the crossbar with a fixed `RSP_BOUNDARY_DELAY` of 3 cycles. Writes produce no response here: the callback only frees them.',
      refs: ['sim/simx/mem/memory.cpp:38|RSP_BOUNDARY_DELAY = 3', 'sim/simx/mem/memory.cpp:138-141|writes: no response', 'sim/simx/mem/memory.cpp:142-144|MemRsp built and sent'],
      code: { ref: 'sim/simx/mem/memory.cpp:136-151', text: "\t\t\t\t[](void* arg)->bool {\n\t\t\t\t\tauto rsp_args = reinterpret_cast<const DramCallbackArgs*>(arg);\n\t\t\t\t\tif (rsp_args->request.is_write()) {\n\t\t\t\t\t\tdelete rsp_args;\n\t\t\t\t\t\treturn true;\n\t\t\t\t\t} else {\n\t\t\t\t\t\t\t\tMemRsp mem_rsp{rsp_args->request.tag, rsp_args->request.hart_id, rsp_args->request.uuid};\n\t\t\t\t\t\tmem_rsp.data = rsp_args->rsp_data;\n\t\t\t\t\t\tif (rsp_args->memsim->mem_xbar_->RspIn.at(rsp_args->bank_id).try_send(mem_rsp, RSP_BOUNDARY_DELAY)) {\n\t\t\t\t\t\t\tDT(3, rsp_args->memsim->simobject_->name() << \" mem-rsp\" << rsp_args->bank_id << \": \" << mem_rsp);\n\t\t\t\t\t\t\tdelete rsp_args;\n\t\t\t\t\t\t\treturn true;\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t\treturn false; // stall\n\t\t\t\t}," },
      msg: { kind: 'MemRsp', note: 'The DRAM response.', rows: [
        ['tag', 'L3 MSHR slot (+ arbiter bits)', 'copied from the request'], ['hart_id, uuid', 'copied from the request', ''], ['data', 'shared_ptr to the 64 B block', 'not copied between levels'], ['merged_tags', 'none', 'only used with read merging']] },
    },
    {
      title: 'The fill wakes the chain and installs the sector (L3)', tag: 'L3 fill', layer: 'memory',
      hl: ['l3'],
      body: 'The L3 bank takes the response off `mem_rsp_in` only when no replay is pending. The response\'s tag is the MSHR slot. The bank builds a `Fill` record carrying the data and marks every entry waiting on that (set, tag, sector) for replay. When the fill reaches the head of the pipe, `processFill` picks a way (a free one, else the victim chosen by the replacement policy), writes back the victim\'s dirty sectors if this is a write-back cache, and sets the tag, the sector\'s valid bit and its data. Meanwhile the leading reads of the chain are answered straight from the staged fill data ("fill-forward") without waiting for the install.',
      refs: ['sim/simx/mem/cache.cpp:1067|slot = response tag', 'sim/simx/mem/cache.cpp:1077-1087|Fill record', 'sim/simx/mem/cache.cpp:1092|wake the chain', 'sim/simx/mem/cache.cpp:1098-1102|arm fill-forward', 'sim/simx/mem/cache.cpp:1357|processFill', 'sim/simx/mem/cache.cpp:1394|choose the way', 'sim/simx/mem/cache.cpp:1419-1435|write back dirty sectors', 'sim/simx/mem/cache.cpp:1496|processForward'],
      code: { ref: 'sim/simx/mem/cache.cpp:1446-1462', text: "    auto &line = set.lines.at(line_id);\n    line.tag     = addr_tag;\n    line.lru_ctr = 0;\n    auto &sec    = line.sectors.at(sector_id);\n    if (bank_req.nodata) {\n      sec.valid      = true;\n      sec.dirty      = false;\n      sec.partial    = true;\n      sec.dirty_mask = 0;\n      sec.data.reset();\n    } else {\n      sec.valid      = true;\n      sec.dirty      = false;\n      sec.partial    = false;\n      sec.dirty_mask = 0;\n      sec.data       = bank_req.data;\n    }" },
      msg: { kind: 'bank_req_t', note: 'The internal Fill record.', rows: [
        ['type', 'Fill', ''], ['mshr_id', 'response tag', 'finds the waiting chain'], ['addr', '0x80001a00', 'rebuilt from set, tag, sector'], ['data', 'the 64 B block', 'installed in the sector']] },
    },
    {
      title: 'The answer climbs back through L2 and L1', tag: 'responses', layer: 'memory',
      hl: ['l3', 'e-l2-l3', 'l2', 'e-l2link-l2', 'l2link', 'e-dc-l2link', 'dcache'],
      body: 'The L3\'s answer is a `MemRsp` on `core_rsp_out` with the tag the L2 sent and a pointer to the block. It crosses the L2→L3 binding (again with no delay) and the L2 link, then the L2 repeats the fill, forward and replay sequence and answers the L1\'s fill. The L1 does the same and finally answers the coalescer\'s tag. Each arbiter removes the bits it added. The block is passed by pointer, not copied.',
      refs: ['sim/simx/processor.cpp:180|L3 response → cluster', 'sim/simx/mem/cache.cpp:1520-1523|fill-forward response', 'sim/simx/mem/cache.cpp:1916-1921|replay response', 'sim/simx/types.h:1900-1901|arbiter strips the input bits', 'sim/simx/types.h:62-65|shared block'],
      msg: { kind: 'MemRsp', note: 'The L1\'s answer to the coalescer.', rows: [
        ['tag', 'coalescer slot', 'the request\'s original tag (req_tag)'], ['hart_id, uuid', 'as in the request', ''], ['data', 'the 64 B sector block', 'a pointer to the L1\'s sector storage']] },
    },
    {
      title: 'Coalescer and LSU deliver the data', tag: 'core', layer: 'compute',
      hl: ['dcache', 'l1link', 'co', 'sw', 'lsu', 'e-l1link-dc', 'e-co-l1link', 'e-sw-co', 'e-lsu-sw'],
      body: 'The response crosses the L1 link\'s response `DelayBuffer` and reaches the coalescer. It looks up its own tag, restores the LSU\'s tag and the lane mask, and fans the same block out to every lane that merged into the request. The switch\'s response buffer forwards it to the LSU. The LSU finds the pending entry by tag, reads each lane\'s word at `addr & (MEM_BLOCK_SIZE - 1)` from the block, extends it to the register width, writes the lane\'s destination value, frees the pending slot and passes the instruction on toward writeback.',
      refs: ['sim/simx/mem/mem_coalescer.cpp:99|LSU tag restored', 'sim/simx/mem/mem_coalescer.cpp:123|read-table slot freed', 'sim/simx/mem/local_mem_switch.cpp:44-50|response buffer', 'sim/simx/lsu_unit.cpp:321|pending entry by tag', 'sim/simx/lsu_unit.cpp:377-379|word out of the block', 'sim/simx/lsu_unit.cpp:414|slot freed', 'sim/simx/lsu_unit.cpp:430|to writeback'],
      msg: { kind: 'LsuRsp', note: 'What the LSU receives.', rows: [
        ['mask', '0b1111', 'lanes served by this response'], ['tag', 'LSU pending slot', 'restored by the coalescer'], ['data[lane]', 'the same block pointer for merged lanes', 'word picked by addr & 63'], ['cid, uuid', 'as issued', '']] },
    },
  ],

  /* ---------- message anatomy ---------- */
  memreq: [
    { field: 'op', type: 'MemOp', meaning: 'Load, store, flush or an atomic. Defaults to `LD`: a cache fill is a plain load.', set: '{{sim/simx/mem/mem_coalescer.cpp:268|coalescer}}, {{sim/simx/mem/lsu_mem_adapter.cpp:140|adapter}}', read: '{{sim/simx/types.h:1324|is_write()}} everywhere' },
    { field: 'addr', type: 'uint64', meaning: 'Byte address. The coalescer rounds it to the cache-word granule; a cache\'s own fill uses the sector base.', set: '{{sim/simx/mem/mem_coalescer.cpp:243|coalescer}}, {{sim/simx/mem/cache.cpp:2118|fill}}', read: '{{sim/simx/mem/cache.cpp:153-188|decode into bank, set, tag}}' },
    { field: 'data', type: 'shared_ptr<mem_block_t>', meaning: 'One block (`VX_CFG_MEM_BLOCK_SIZE`, 64 B). Present on stores and write-backs; null on a load request.', set: '{{sim/simx/mem/mem_coalescer.cpp:216-237|merged lane payloads}}', read: '{{sim/simx/mem/cache.cpp:2013|sector_merge}}, {{sim/simx/mem/memory.cpp:109-116|RAM write}}' },
    { field: 'byteen', type: 'uint64', meaning: 'Per-byte write enable inside the block. A write-back eviction sends the sector\'s dirty mask.', set: '{{sim/simx/mem/cache.cpp:1431|dirty_mask on eviction}}', read: '{{sim/simx/mem/memory.cpp:111|per-byte RAM write}}' },
    { field: 'amo_cmp', type: 'uint64', meaning: 'Comparand for compare-and-swap; the data block holds the swap value.', set: '{{sim/simx/mem/mem_coalescer.cpp:244}}', read: '{{sim/simx/mem/cache.cpp:1776|AMO forward}}' },
    { field: 'tag', type: 'uint32', meaning: 'Identifies this request to its sender. Each stage allocates its own; arbiters append input bits. See the tag ladder below.', set: '{{sim/simx/mem/mem_coalescer.cpp:273}}, {{sim/simx/mem/cache.cpp:2120|MSHR slot}}', read: '{{sim/simx/mem/cache.cpp:1067|fill response}}' },
    { field: 'hart_id', type: 'uint32', meaning: 'Global thread id: core, warp and thread bits (`make_hart_id`). Fetch uses the core id. Atomics use it for load-reserved reservations.', set: '{{sim/simx/types.h:1283-1289|make_hart_id}}, {{sim/simx/core.cpp:662|fetch}}', read: '{{sim/simx/mem/cache.cpp:1428|copied into write-backs}}' },
    { field: 'uuid', type: 'uint64', meaning: 'The instruction\'s trace id, copied through every level. Only used for `#N` in debug output.', set: '{{sim/simx/mem/mem_coalescer.cpp:275}}', read: '{{sim/simx/types.h:1334|operator<<}}' },
    { field: 'flags', type: 'MemFlags (32 bit)', meaning: 'Per-request bits; see the MemFlags tab.', set: '{{sim/simx/mem/mem_coalescer.cpp:276-279}}', read: '{{sim/simx/mem/cache.cpp:1698|strsp}}' },
    { field: 'merged_tags', type: 'shared_ptr<vector<uint32>>', meaning: 'Only with read merging: the tags of the ports merged into this read, so the response can serve each.', set: '{{sim/simx/mem/cache.cpp:1313}}', read: '{{sim/simx/mem/cache.cpp:2047}}' },
  ],
  memrsp: [
    { field: 'tag', type: 'uint64', meaning: 'The request\'s tag, as the sender allocated it (arbiter bits already stripped on the way up).', set: '{{sim/simx/mem/cache.cpp:1917|cache}}, {{sim/simx/mem/memory.cpp:142|DRAM}}', read: '{{sim/simx/mem/mem_coalescer.cpp:66|coalescer}}, {{sim/simx/mem/cache.cpp:1067|cache fill}}' },
    { field: 'hart_id', type: 'uint32', meaning: 'Copied from the request. Reaches the LSU as `LsuRsp.cid`.', set: '{{sim/simx/mem/cache.cpp:1917}}', read: '{{sim/simx/mem/mem_coalescer.cpp:100}}' },
    { field: 'uuid', type: 'uint64', meaning: 'Copied from the request.', set: '{{sim/simx/mem/cache.cpp:1917}}', read: '{{sim/simx/types.h:1360}}' },
    { field: 'data', type: 'shared_ptr<mem_block_t>', meaning: 'For a read, a pointer to the 64 B block the word lives in. Null for store responses.', set: '{{sim/simx/mem/cache.cpp:1919|rsp.data = hit_sec.data}}', read: '{{sim/simx/lsu_unit.cpp:377-379|LSU picks the word}}' },
    { field: 'merged_tags', type: 'shared_ptr<vector<uint32>>', meaning: 'Rides back with a merged read.', set: '{{sim/simx/mem/cache.cpp:1920}}', read: '(read-merge response path)' },
  ],
  memflags: [
    { field: 'strsp', type: 'bit 0', meaning: 'A store asks for a response. Without it, stores normally get none.', set: '(no source in sim/simx sets it; it is only read)', read: '{{sim/simx/mem/cache.cpp:1698}}, {{sim/simx/mem/mmu.cpp:182|MMU}}' },
    { field: 'io', type: 'bit 1', meaning: 'Uncacheable I/O: the port arbiter splits it off and it bypasses the banks.', set: '{{sim/simx/mem/mem_coalescer.cpp:278}}', read: '{{sim/simx/mem/cache.cpp:3261-3266|IoOut path}}, {{sim/simx/mem/cache.cpp:2771}}' },
    { field: 'local', type: 'bit 2', meaning: 'The address is in the local-memory window.', set: '{{sim/simx/mem/mem_coalescer.cpp:279}}', read: '{{sim/simx/mem/cache.cpp:2771|read merging skips it}}' },
    { field: 'amo_unsigned', type: 'bit 3', meaning: 'Signedness of an atomic MIN or MAX.', set: '{{sim/simx/lsu_unit.cpp:734}}', read: '{{sim/simx/mem/cache.cpp:1549|LLC AMO}}' },
    { field: 'flush', type: 'bit 4', meaning: 'This request is a flush token (a fence), not data.', set: '{{sim/simx/lsu_unit.cpp:520}}', read: '{{sim/simx/mem/cache.cpp:3278|port arbiter sees a token}}' },
    { field: 'flush_l1', type: 'bit 5', meaning: 'An L1-only flush: stops at the shared last-level cache.', set: '{{sim/simx/lsu_unit.cpp:525}}', read: '{{sim/simx/mem/cache.cpp:3496|keep_lines_}}' },
    { field: 'noalloc', type: 'bit 6', meaning: 'A write that misses a write-around cache goes to memory without allocating.', set: '{{sim/simx/lsu_unit.cpp:526}}', read: '{{sim/simx/mem/cache.cpp:2054}}' },
  ],
  memop: [
    { field: 'LD, ST', type: 'MemOp', meaning: 'Ordinary load and store.', set: '{{sim/simx/lsu_unit.cpp:731-732}}', read: '' },
    { field: 'FLUSH', type: 'MemOp', meaning: 'Declared in the enum; the fence token itself is a load with `flags.flush` set.', set: '{{sim/simx/types.h:419}}', read: '{{sim/simx/lsu_unit.cpp:519-520|token is LD + flush flag}}' },
    { field: 'AMO_LR … AMO_CAS', type: 'MemOp (3..12)', meaning: 'RVA atomics. `memop_is_atomic` is a range check. They travel as loads that also write.', set: '{{sim/simx/types.h:421-435}}', read: '{{sim/simx/types.h:438-440|memop_is_atomic}}' },
  ],
  tagLadder: [
    { hop: 'LSU → switch', tag: 'LSU pending slot', alloc: '{{sim/simx/lsu_unit.cpp:803|pending_reqs.allocate}}', free: '{{sim/simx/lsu_unit.cpp:414|release on last fragment}}' },
    { hop: 'coalescer → D$', tag: 'coalescer read-table slot', alloc: '{{sim/simx/mem/mem_coalescer.cpp:256}}', free: '{{sim/simx/mem/mem_coalescer.cpp:123}}' },
    { hop: 'adapter → D$ (1-thread core)', tag: 'the LSU tag, unchanged', alloc: '{{sim/simx/mem/lsu_mem_adapter.cpp:41|bind-time conversion}}', free: '(the LSU)' },
    { hop: 'inside a cache bank', tag: 'kept in `bank_req.req_tag`, answered later', alloc: '{{sim/simx/mem/cache.cpp:1312}}', free: '{{sim/simx/mem/cache.cpp:1917|used in the response}}' },
    { hop: 'cache → next level (fill)', tag: 'this level\'s MSHR slot', alloc: '{{sim/simx/mem/cache.cpp:2120}}', free: '{{sim/simx/mem/cache.cpp:1067|read from the response}}' },
    { hop: 'every merging arbiter', tag: 'input index appended at the low end', alloc: '{{sim/simx/types.h:1840}}', free: '{{sim/simx/types.h:1900-1901}}' },
    { hop: 'DRAM model', tag: 'copied from the request', alloc: '(the L3\'s MSHR slot)', free: '{{sim/simx/mem/memory.cpp:142}}' },
  ],

  /* ---------- cache anatomy and policy ---------- */
  anatomy: [
    { piece: '`CacheCluster`', file: '{{sim/simx/mem/cache_cluster.h:20}}', role: 'N identical `Cache` units behind a round-robin arbiter per core port. This is how a socket shares its L1. Zero units builds one bypass `Cache`.', where: '{{sim/simx/mem/cache_cluster.cpp:44-52|input arbiters}}' },
    { piece: '`Cache`', file: '{{sim/simx/mem/cache.h:21}}', role: 'The channel interface (`core_req_in`, `core_rsp_out`, `mem_req_out`, `mem_rsp_in`) and a `Config`. All behavior is in `Cache::Impl`.', where: '{{sim/simx/mem/cache.cpp:3074|Cache::Impl}}' },
    { piece: '`CachePortArb`', file: '{{sim/simx/mem/cache.cpp:2370}}', role: 'Sorts core requests to banks by the bank bits, splits non-cacheable requests off (`IoOut`), and does read merging.', where: '{{sim/simx/mem/cache.cpp:3159-3166}}' },
    { piece: 'Core crossbar', file: '{{sim/simx/mem/cache.cpp:3171-3185}}', role: 'Carries bank responses back to the core ports.', where: '{{sim/simx/mem/cache.cpp:3249-3258|core responses out}}' },
    { piece: '`CacheBank`', file: '{{sim/simx/mem/cache.cpp:770}}', role: 'A pipeline FIFO (`pipe_req_`, depth = latency), the tag/data sets, an `MSHR`, and a lazy-fetch loop-back queue. Starts at most one request per cycle.', where: '{{sim/simx/mem/cache.cpp:925-973|on_tick}}' },
    { piece: '`MSHR`', file: '{{sim/simx/mem/cache.cpp:554}}', role: 'Entries keyed by (set, tag, sector). `enqueue`, `lookup`, `replay` (marks a chain ready) and `dequeue` (oldest first).', where: '{{sim/simx/mem/cache.cpp:588|lookup}}' },
    { piece: 'Memory-side arbiters', file: '{{sim/simx/mem/cache.cpp:3096-3156}}', role: 'A round-robin arbiter merges the banks onto each memory port; a priority arbiter in front of the port lets bank fills share it with the non-cacheable layer.', where: '{{sim/simx/mem/cache.cpp:3135-3152}}' },
  ],
  bankOrder: [
    ['1', '`processRequests`', 'Finish the request at the head of the pipe: tag check and hit/miss handling, a fill install, a replay, or a park.', 'sim/simx/mem/cache.cpp:935-937'],
    ['2', '`processForward`', 'Fill-forward: answer the leading reads of a freshly woken chain from the staged fill data, one per cycle.', 'sim/simx/mem/cache.cpp:942-945'],
    ['3', '`processInputs`', 'Start one new item, priority replay > fill > core request. Flush has its own state machine.', 'sim/simx/mem/cache.cpp:947-950'],
  ],
  policy: [
    { aspect: 'Tag lookup', what: 'A line is resident if some way has the tag and any valid sector. A hit also needs the requested sector valid, and a load or atomic cannot hit a partial (store-allocated) sector.', refs: '{{sim/simx/mem/cache.cpp:313|tag_match}}, {{sim/simx/mem/cache.cpp:240-242|sector_hit}}' },
    { aspect: 'Read miss', what: 'MSHR entry plus one fill request per (set, tag, sector). Further misses to the same sector join the chain and send nothing.', refs: '{{sim/simx/mem/cache.cpp:2095|fill_pending}}, {{sim/simx/mem/cache.cpp:2111-2125}}' },
    { aspect: 'Fill', what: 'Free way if any, else the victim by policy; a sector of an already resident line refills in place. Dirty victim sectors are written back first (write-back caches only).', refs: '{{sim/simx/mem/cache.cpp:1389-1444}}' },
    { aspect: 'Replacement', what: 'Random, FIFO or PLRU. Every level defaults to FIFO.', refs: '{{sim/simx/mem/cache.h:23-27|enum}}, {{VX_config.toml:233|fifo = 1}}, {{VX_config.toml:286|D$ default}}' },
    { aspect: 'Store hit', what: 'Merged into the sector. Write-back: the sector is marked dirty with a per-byte mask. Write-through: the store is also sent to the next level now.', refs: '{{sim/simx/mem/cache.cpp:2012-2026}}' },
    { aspect: 'Store miss', what: 'Write-through: forwarded with an immediate response; no allocation and no fetch (a pending fill on the line adds a merge entry). Write-back: allocate through the MSHR, or with lazy fetch allocate without fetching.', refs: '{{sim/simx/mem/cache.cpp:2064-2087|write-through}}, {{sim/simx/mem/cache.cpp:2088-2126|write-back}}' },
    { aspect: 'Responses', what: 'Every load and atomic gets one. A store gets one only if the cache has `write_reponse` set or the request has `flags.strsp`; the L1 D$ has it off.', refs: '{{sim/simx/mem/cache.cpp:1697-1699}}, {{sim/simx/socket.cpp:104}}' },
    { aspect: 'Latency', what: 'The pipeline FIFO depth is `config.latency`, set from `VX_CFG_*_LATENCY`; a request leaves a bank to memory `MEM_REQ_DELAY` cycles later.', refs: '{{sim/simx/mem/cache.cpp:805}}, {{sim/simx/mem/cache.cpp:775-782}}' },
    { aspect: 'Non-cacheable', what: 'I/O-flagged requests are split off before the banks and sent straight to memory through a priority arbiter; their responses come back the same way.', refs: '{{sim/simx/mem/cache.cpp:3261-3266}}, {{sim/simx/mem/cache.cpp:3533-3543}}' },
  ],

  /* ---------- geometry presets: stock 1 cluster x 1 core x 4 threads, XLEN 32 ---------- */
  geomPresets: [
    { id: 'dcache', label: 'L1 D$', size: 16384, ways: 4, L: 6, S: 6, W: 3, B: 1, aw: 32, note: 'Word 8 B (`DCACHE_WORD_SIZE`), 2 banks (`DCACHE_NUM_BANKS`), line = sector = 64 B.' },
    { id: 'icache', label: 'L1 I$', size: 16384, ways: 4, L: 6, S: 6, W: 2, B: 0, aw: 32, note: 'Word 4 B (`log2ceil(sizeof(uint32_t))`), 1 bank (`pow(2, clog2(FETCH_WIDTH))`).' },
    { id: 'l2', label: 'L2 (enabled)', size: 1048576, ways: 8, L: 7, S: 6, W: 6, B: 1, aw: 32, note: 'Line 128 B, sector 64 B; word = the L1 line (64 B); 2 banks from `L2_NUM_REQS`.' },
    { id: 'l3', label: 'L3 (enabled)', size: 2097152, ways: 8, L: 7, S: 6, W: 6, B: 1, aw: 32, note: 'Line 128 B, sector 64 B; word = the L2 sector (64 B); 2 banks from `L3_NUM_REQS`.' },
  ],

  /* ---------- config knobs ---------- */
  knobGroups: ['Enable', 'Size and geometry', 'Policy', 'Latency and links', 'Local memory', 'DRAM'],
  knobs: [
    { k: 'VX_CFG_ICACHE_ENABLE', lv: 'I$', g: 'Enable', d: 'true', line: 13, m: 'Off builds the I$ as a bypass.' },
    { k: 'VX_CFG_DCACHE_ENABLE', lv: 'D$', g: 'Enable', d: 'true', line: 14, m: 'Off builds the D$ as a bypass.' },
    { k: 'VX_CFG_LMEM_ENABLE', lv: 'LMEM', g: 'Enable', d: 'true', line: 15, m: 'Off: no address is `Shared`.' },
    { k: 'VX_CFG_L2_ENABLE', lv: 'L2', g: 'Enable', d: 'false', line: 16, m: 'Per-cluster L2.' },
    { k: 'VX_CFG_L3_ENABLE', lv: 'L3', g: 'Enable', d: 'false', line: 17, m: 'Processor-level L3.' },
    { k: 'VX_CFG_MEM_BLOCK_SIZE', lv: 'all', g: 'Size and geometry', d: '64', line: 78, m: 'Bytes per memory transaction; the L1 line and every sector.' },
    { k: 'VX_CFG_L1_LINE_SIZE', lv: 'D$ I$', g: 'Size and geometry', d: '= MEM_BLOCK_SIZE', line: 85, m: 'L1 line, and the L2 input word.' },
    { k: 'VX_CFG_L2_LINE_SIZE', lv: 'L2', g: 'Size and geometry', d: '2 × MEM_BLOCK if L2 on, else L1 line', line: 86, m: 'Doubled line halves the tag count.' },
    { k: 'VX_CFG_L2_SECTOR_SIZE', lv: 'L2', g: 'Size and geometry', d: 'MEM_BLOCK if L2 on, else L1 line', line: 87, m: 'Fill and eviction granule.' },
    { k: 'VX_CFG_L3_LINE_SIZE', lv: 'L3', g: 'Size and geometry', d: '2 × MEM_BLOCK if L3 on, else L2 sector', line: 88, m: '' },
    { k: 'VX_CFG_L3_SECTOR_SIZE', lv: 'L3', g: 'Size and geometry', d: 'MEM_BLOCK if L3 on, else L2 sector', line: 89, m: '' },
    { k: 'VX_CFG_ICACHE_SIZE', lv: 'I$', g: 'Size and geometry', d: '16384', line: 256, m: 'Bytes.' },
    { k: 'VX_CFG_DCACHE_SIZE', lv: 'D$', g: 'Size and geometry', d: '16384', line: 272, m: 'Bytes.' },
    { k: 'VX_CFG_L2_SIZE', lv: 'L2', g: 'Size and geometry', d: '1048576', line: 331, m: 'Bytes per cluster. The study holds total L2 constant (D5).' },
    { k: 'VX_CFG_L3_SIZE', lv: 'L3', g: 'Size and geometry', d: '2097152', line: 356, m: 'Bytes.' },
    { k: 'VX_CFG_ICACHE_NUM_WAYS', lv: 'I$', g: 'Size and geometry', d: '4', line: 257, m: '' },
    { k: 'VX_CFG_DCACHE_NUM_WAYS', lv: 'D$', g: 'Size and geometry', d: '4', line: 273, m: '' },
    { k: 'VX_CFG_L2_NUM_WAYS', lv: 'L2', g: 'Size and geometry', d: '8', line: 332, m: '' },
    { k: 'VX_CFG_L3_NUM_WAYS', lv: 'L3', g: 'Size and geometry', d: '8', line: 357, m: '' },
    { k: 'VX_CFG_DCACHE_WORD_SIZE', lv: 'D$', g: 'Size and geometry', d: 'expr: grows with sqrt(lanes), capped at the block', line: 277, m: 'Coalescer granule and bank word.' },
    { k: 'VX_CFG_ICACHE_NUM_BANKS', lv: 'I$', g: 'Size and geometry', d: 'expr: pow(2, clog2(FETCH_WIDTH))', line: 266, m: '' },
    { k: 'VX_CFG_DCACHE_NUM_BANKS', lv: 'D$', g: 'Size and geometry', d: 'expr: pow(2, clog2(min(NUM_REQS, 16)))', line: 315, m: '2 in the stock 4-thread core.' },
    { k: 'VX_CFG_L2_NUM_BANKS', lv: 'L2', g: 'Size and geometry', d: 'expr: pow(2, clog2(min(L2_NUM_REQS, 16)))', line: 349, m: 'Derived from the number of requesters.' },
    { k: 'VX_CFG_L3_NUM_BANKS', lv: 'L3', g: 'Size and geometry', d: 'expr: pow(2, clog2(min(L3_NUM_REQS, 16)))', line: 369, m: '' },
    { k: 'VX_CFG_ICACHE_MSHR_SIZE', lv: 'I$', g: 'Size and geometry', d: '16', line: 259, m: 'Entries per bank.' },
    { k: 'VX_CFG_DCACHE_MSHR_SIZE', lv: 'D$', g: 'Size and geometry', d: 'expr: clamp(…, 16, 64)', line: 290, m: 'Entries per bank; floors at 16 when the platform has no memory latency.' },
    { k: 'VX_CFG_L2_MSHR_SIZE', lv: 'L2', g: 'Size and geometry', d: 'expr: clamp(…, 16, 256) if L2 on else 16', line: 337, m: 'Entries per bank (Little\'s law over the memory latency).' },
    { k: 'VX_CFG_L3_MSHR_SIZE', lv: 'L3', g: 'Size and geometry', d: 'expr: clamp(…, 16, 256) if L3 on else 16', line: 362, m: '' },
    { k: 'VX_CFG_ICACHE_MEM_PORTS', lv: 'I$', g: 'Size and geometry', d: '1', line: 264, m: 'Memory-side ports.' },
    { k: 'VX_CFG_L1_MEM_PORTS', lv: 'D$', g: 'Size and geometry', d: 'expr: min(DCACHE_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS)', line: 328, m: 'Socket memory ports toward the L2.' },
    { k: 'VX_CFG_L2_MEM_PORTS', lv: 'L2', g: 'Size and geometry', d: 'expr: min(L2_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS)', line: 353, m: 'One data link per port.' },
    { k: 'VX_CFG_L3_MEM_PORTS', lv: 'L3', g: 'Size and geometry', d: 'expr: min(L3_NUM_BANKS, PLATFORM_MEMORY_NUM_BANKS)', line: 370, m: 'DRAM-model ports.' },
    { k: 'VX_CFG_ICACHE_REPL_POLICY', lv: 'I$', g: 'Policy', d: 'FIFO (1)', line: 258, m: '0 random, 1 FIFO, 2 PLRU.' },
    { k: 'VX_CFG_DCACHE_REPL_POLICY', lv: 'D$', g: 'Policy', d: 'FIFO (1)', line: 286, m: '' },
    { k: 'VX_CFG_L2_REPL_POLICY', lv: 'L2', g: 'Policy', d: 'FIFO (1)', line: 336, m: '' },
    { k: 'VX_CFG_L3_REPL_POLICY', lv: 'L3', g: 'Policy', d: 'FIFO (1)', line: 361, m: '' },
    { k: 'VX_CFG_DCACHE_WRITEBACK', lv: 'D$', g: 'Policy', d: 'expr: D$ is LLC and single core', line: 278, m: 'Write-through otherwise.' },
    { k: 'VX_CFG_L2_WRITEBACK', lv: 'L2', g: 'Policy', d: 'expr: L2 is LLC and single cluster', line: 333, m: '' },
    { k: 'VX_CFG_L3_WRITEBACK', lv: 'L3', g: 'Policy', d: 'expr: L3 is LLC', line: 358, m: 'Write-back whenever enabled.' },
    { k: 'VX_CFG_DCACHE_LAZY_FETCH', lv: 'D$', g: 'Policy', d: 'expr: write-back and LLC', line: 285, m: 'A store miss allocates without a fill.' },
    { k: 'VX_CFG_L2_LAZY_FETCH', lv: 'L2', g: 'Policy', d: 'expr: write-back and LLC', line: 335, m: '' },
    { k: 'VX_CFG_L3_LAZY_FETCH', lv: 'L3', g: 'Policy', d: 'expr: write-back and LLC', line: 360, m: '' },
    { k: 'VX_CFG_DCACHE_BANK_HASH', lv: 'D$', g: 'Policy', d: 'expr: 1 if ≥ 4 banks', line: 319, m: 'XOR bank-select hash.' },
    { k: 'VX_CFG_DCACHE_SET_HASH', lv: 'D$', g: 'Policy', d: '1', line: 322, m: 'XOR-fold set index.' },
    { k: 'VX_CFG_L2_BANK_HASH', lv: 'L2', g: 'Policy', d: '1', line: 352, m: '' },
    { k: 'VX_CFG_ICACHE_READ_MERGE', lv: 'I$', g: 'Policy', d: '1', line: 269, m: 'Merge same-line fetches from the slices.' },
    { k: 'VX_CFG_DCACHE_READ_MERGE', lv: 'D$', g: 'Policy', d: '1', line: 326, m: 'Same-word reads share one bank access.' },
    { k: 'VX_CFG_ICACHE_LATENCY', lv: 'I$', g: 'Latency and links', d: 'expr: 2 + …', line: 270, m: 'Bank pipeline FIFO depth, cycles.' },
    { k: 'VX_CFG_DCACHE_LATENCY', lv: 'D$', g: 'Latency and links', d: 'expr: 2 + …', line: 299, m: '' },
    { k: 'VX_CFG_L2_LATENCY', lv: 'L2', g: 'Latency and links', d: 'expr: 4 + …', line: 339, m: '' },
    { k: 'VX_CFG_L3_LATENCY', lv: 'L3', g: 'Latency and links', d: 'expr: 4 + …', line: 364, m: '' },
    { k: 'VX_CFG_L1_LINK_LATENCY', lv: 'D$', g: 'Latency and links', d: '0', line: 307, m: 'Core ↔ D$, cycles each way.' },
    { k: 'VX_CFG_L2_LINK_LATENCY', lv: 'L2', g: 'Latency and links', d: '0', line: 344, m: 'Socket ↔ L2, cycles each way.' },
    { k: 'VX_CFG_DCACHE_MRSQ_SIZE', lv: 'D$', g: 'Latency and links', d: '4', line: 308, m: 'Non-zero adds a memory-response queue stage.' },
    { k: 'VX_CFG_L2_MRSQ_SIZE', lv: 'L2', g: 'Latency and links', d: '4', line: 345, m: '' },
    { k: 'VX_CFG_L3_MRSQ_SIZE', lv: 'L3', g: 'Latency and links', d: '4', line: 365, m: '' },
    { k: 'VX_CFG_ICACHE_MRSQ_SIZE', lv: 'I$', g: 'Latency and links', d: '0', line: 260, m: '' },
    { k: 'VX_CFG_LMEM_NUM_BANKS', lv: 'LMEM', g: 'Local memory', d: 'expr: NUM_LSU_LANES', line: 391, m: 'One bank per lane.' },
    { k: 'VX_CFG_LMEM_SIZE', lv: 'LMEM', g: 'Local memory', d: 'expr: power of two, ≥ 16 KB', line: 395, m: '`max(lmem_min_bytes, banks × lmem_bytes_per_bank)`, rounded up.' },
    { k: 'lmem_bytes_per_bank', lv: 'LMEM', g: 'Local memory', d: '2048', line: 384, m: 'Private helper.' },
    { k: 'lmem_min_bytes', lv: 'LMEM', g: 'Local memory', d: '16384', line: 390, m: 'Private helper.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_NUM_BANKS', lv: 'DRAM', g: 'DRAM', d: '2', line: 92, m: 'One DRAM channel per bank.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_DATA_SIZE', lv: 'DRAM', g: 'DRAM', d: '64', line: 94, m: 'Must equal the memory block size.' },
    { k: 'VX_CFG_PLATFORM_CLOCK_RATE', lv: 'DRAM', g: 'DRAM', d: '400', line: 97, m: 'Core clock, MHz.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_TYPE', lv: 'DRAM', g: 'DRAM', d: 'HBM2', line: 105, m: 'HBM2, HBM3 or GDDR6.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_DATA_RATE', lv: 'DRAM', g: 'DRAM', d: 'expr: 2 × clock rate', line: 106, m: 'MT/s per pin.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_LATENCY', lv: 'DRAM', g: 'DRAM', d: '0', line: 107, m: 'Fixed extra read latency, core cycles.' },
    { k: 'VX_CFG_PLATFORM_MEMORY_QUEUE_SIZE', lv: 'DRAM', g: 'DRAM', d: '0', line: 108, m: 'Requests per channel in flight (0 = unbounded).' },
  ],

  /* ---------- bypass section ---------- */
  bypassRows: [
    { lvl: 'L1 I$ / D$', how: '`NUM_ICACHES`/`NUM_DCACHES` become 0 {{VX_config.toml:312-313}}, so `CacheCluster` builds one unit and sets `bypass`. The `Config.bypass` flag is also `!ENABLED` {{sim/simx/socket.cpp:61}} {{sim/simx/socket.cpp:93}}.' },
    { lvl: 'L2', how: '`Cache::Create` with `bypass = !VX_CFG_L2_ENABLED` {{sim/simx/cluster.cpp:87}}.' },
    { lvl: 'L3', how: '`Cache::Create` with `bypass = !VX_CFG_L3_ENABLED` {{sim/simx/processor.cpp:129}}.' },
  ],
  excerpts: {
    cluster0: { ref: 'sim/simx/mem/cache_cluster.cpp:31-34', title: 'CacheCluster: zero units still builds one cache', code: "\tif (0 == num_units) {\n\t\tnum_units = 1;\n\t\tcache_config2.bypass = true;\n\t}" },
    impl: { ref: 'sim/simx/mem/cache.cpp:3082-3094', title: 'Cache::Impl: a bypass cache is one arbiter', code: "    if (config_.bypass) {\n      snprintf(sname, 100, \"%s-bypass_arb\", simobject->name().c_str());\n      auto bypass_arb = MemArbiter::Create(sname, ArbiterType::RoundRobin, config_.num_inputs, config_.mem_ports);\n      for (uint32_t i = 0; i < config_.num_inputs; ++i) {\n        simobject->core_req_in.at(i).bind(&bypass_arb->ReqIn.at(i));\n        bypass_arb->RspOut.at(i).bind(&simobject->core_rsp_out.at(i));\n      }\n      for (uint32_t i = 0; i < config_.mem_ports; ++i) {\n        bypass_arb->ReqOut.at(i).bind(&simobject->mem_req_out.at(i));\n        simobject->mem_rsp_in.at(i).bind(&bypass_arb->RspIn.at(i));\n      }\n      return;\n    }" },
    arb: { ref: 'sim/simx/types.h:1845-1851', title: 'TxRxArbiter: equal input and output counts are a plain bind', code: "    } else {\n      // bypass mode\n      for (uint32_t i = 0; i < num_inputs; ++i) {\n        ReqIn.at(i).bind(&ReqOut.at(i));\n        RspIn.at(i).bind(&RspOut.at(i));\n      }\n    }" },
    tick: { ref: 'sim/simx/mem/cache.cpp:3215-3217', title: 'Cache::Impl::tick: nothing to do in bypass', code: "  void tick() {\n    if (config_.bypass)\n      return;" },
    addrType: { ref: 'sim/simx/types.h:918-928', title: 'get_addr_type: how a lane is classified', code: "inline AddrType get_addr_type(uint64_t addr) {\n  if (addr >= VX_MEM_IO_BASE_ADDR && addr < VX_MEM_IO_END_ADDR) {\n     return AddrType::IO;\n  }\n  if (VX_CFG_LMEM_ENABLED) {\n    if (addr >= VX_MEM_LMEM_BASE_ADDR && (addr-VX_MEM_LMEM_BASE_ADDR) < uint64_t(VX_CFG_LMEM_SIZE)) {\n        return AddrType::Shared;\n    }\n  }\n  return AddrType::Global;\n}" },
    coalesce: { ref: 'sim/simx/mem/mem_coalescer.cpp:180-202', title: 'MemCoalescer: seed a request per channel, merge same-granule lanes of the group', code: "  for (uint32_t o = 0; o < output_size_; ++o) {\n    for (uint32_t r = 0; r < output_ratio_; ++r) {\n      uint32_t i = o * output_ratio_ + r;\n      if (sent_mask_.test(i) || !in_req.mask.test(i))\n        continue;\n\n      uint64_t seed_addr = in_req.addrs.at(i) & addr_mask;\n      cur_mask.set(i);\n\n      // RVA gives no commutativity guarantee across AMO operands \u2014\n      // do not coalesce AMO lanes that share a line; each AMO lane\n      // emits its own request. For non-AMO, matching addresses coalesce.\n      if (!in_is_amo) {\n        for (uint32_t s = r + 1; s < output_ratio_; ++s) {\n          uint32_t j = o * output_ratio_ + s;\n          if (sent_mask_.test(j) || !in_req.mask.test(j))\n            continue;\n          uint64_t match_addr = in_req.addrs.at(j) & addr_mask;\n          if (match_addr == seed_addr) {\n            cur_mask.set(j);\n          }\n        }\n      }" },
    pass: { ref: 'sim/simx/mem/local_mem.cpp:147-165', title: 'LocalMem::select_pass: who wins each bank in a pass', code: "  BitVector<> select_pass(const LsuReq& req, const BitVector<>& pending) const {\n    uint32_t num_banks = 1u << config_.B;\n    std::vector<int32_t> winner(num_banks, -1);\n    BitVector<> served(pending.size());\n    bool join = is_plain_read(req);\n    for (uint32_t i = 0; i < pending.size(); ++i) {\n      if (!pending.test(i)) {\n        continue;\n      }\n      uint32_t b = this->bank_of(req.addrs.at(i));\n      if (winner.at(b) == -1) {\n        winner.at(b) = i;\n        served.set(i);\n      } else if (join && this->bank_word(req.addrs.at(i)) == this->bank_word(req.addrs.at(winner.at(b)))) {\n        served.set(i);\n      }\n    }\n    return served;\n  }" },
    binding: { ref: 'sim/simx/processor.cpp:176-182', title: 'The L2 → L3 binding: plain channel binds', code: "  // connect L3 core interfaces\n  for (uint32_t i = 0; i < VX_CFG_NUM_CLUSTERS; ++i) {\n    for (uint32_t j = 0; j < VX_CFG_L2_MEM_PORTS; ++j) {\n      clusters_.at(i)->mem_req_out.at(j).bind(&l3cache_->core_req_in.at(i * VX_CFG_L2_MEM_PORTS + j));\n      l3cache_->core_rsp_out.at(i * VX_CFG_L2_MEM_PORTS + j).bind(&clusters_.at(i)->mem_rsp_in.at(j));\n    }\n  }" },
    l2link: { ref: 'sim/simx/cluster.cpp:127-144', title: 'The L2 link: the pattern a data link would copy', code: "    auto bind_l2_link = [&](uint32_t port,\n                            SimChannel<MemReq>& req_src, SimChannel<MemReq>& req_dst,\n                            SimChannel<MemRsp>& rsp_src, SimChannel<MemRsp>& rsp_dst) {\n      if constexpr (VX_CFG_L2_LINK_LATENCY != 0) {\n        snprintf(sname, 100, \"%s-l2link-req%d\", name.c_str(), port);\n        auto req_link = DelayBuffer<MemReq>::Create(sname, VX_CFG_L2_LINK_LATENCY);\n        snprintf(sname, 100, \"%s-l2link-rsp%d\", name.c_str(), port);\n        auto rsp_link = DelayBuffer<MemRsp>::Create(sname, VX_CFG_L2_LINK_LATENCY);\n        req_src.bind(&req_link->In);\n        req_link->Out.bind(&req_dst);\n        rsp_src.bind(&rsp_link->In);\n        rsp_link->Out.bind(&rsp_dst);\n      } else {\n        __unused(port);\n        req_src.bind(&req_dst);\n        rsp_src.bind(&rsp_dst);\n      }\n    };" },
    delaybuf: { ref: 'sim/simx/delay_buffer.h:23-33', title: 'DelayBuffer', code: "// Elastic buffer with a fixed latency: a packet that reaches In on cycle t\n// leaves through Out to arrive on cycle t + latency, one per cycle at full\n// throughput. In holds the packets in flight, so its capacity is the buffer's\n// size, and a full buffer back-pressures the producer.\ntemplate <typename Type>\nclass DelayBuffer : public SimObject<DelayBuffer<Type>> {\npublic:\n  using Ptr = std::shared_ptr<DelayBuffer<Type>>;\n\n  SimChannel<Type> In;\n  SimChannel<Type> Out;" },
  },
};
