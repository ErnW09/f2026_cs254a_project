/* Data for the "Core pipeline & SIMT" page (owner: C). Every code citation was read in this session
   against vortex @ 532d749. Strings are rich text (VX.rich / VX.richBlock).

   RULE SET of the divergence demo (js/pages/pipeline.js, "SIMT and divergence"). The demo is a functional
   re-implementation of WctlUnit::process for SPLIT, JOIN and PRED. It has no timing.
     R1 SPLIT   then = tmask & cond; else = tmask & ~cond. Divergent only if both are non-empty
                (wctl_unit.cpp:109-115). rd gets the stack size BEFORE any push, on every thread of the mask the
                instruction entered with (wctl_unit.cpp:116-121; trace->tmask is the mask at schedule time,
                scheduler.cpp:233, and writeback gates on it, opc_unit.cpp:156).
                If divergent: new tmask = the smaller side (then wins a tie) and the stack gets
                {orig_tmask = full mask, else_PC = SPLIT PC + 4, fallthrough = false}; perf `divergence` += 1
                (wctl_unit.cpp:129-132). A full stack aborts; capacity is NUM_THREADS - 1 (scheduler.cpp:66,
                wctl_unit.cpp:125). If not divergent: nothing is pushed and the mask is unchanged (wctl_unit.cpp:133).
     R2 JOIN    reads the stack pointer from rs1 (the SPLIT's rd) and compares it with the current stack size
                (wctl_unit.cpp:137-142). Equal: no-op (the split pushed nothing). Not equal: top entry decides.
                fallthrough == false: tmask = ~tmask & orig_tmask, PC = else_PC, fallthrough = true
                (wctl_unit.cpp:151-153). fallthrough == true: tmask = orig_tmask and pop (wctl_unit.cpp:148-149).
     R3 PRED    pred[t] = tmask[t] && (rs1[t] bit0 XOR is_cond_neg). If any thread is left: tmask & pred;
                otherwise tmask = rs2 of the last active thread, taken as a raw mask (wctl_unit.cpp:42-49).
                An empty result retires the warp (scheduler.cpp:296-305).
     R4 branch  BR is decided by the last active thread only (alu_unit.cpp:387-399). The demo flags a branch
                whose active threads disagree, because SimX would silently follow thread_last.
   MODELING SIMPLIFICATIONS: one warp, no cycle counts, branch conditions are one bit per thread, and the
   instruction layout (split; beqz; body; j; join) is an illustrative lowering written for this page, not
   compiler output. The C source it mirrors is tests/kernel/conform/tests.cpp:147-183. */
window.VX.data.pipeline = window.VX.data.pipeline || {};

(function () {
  'use strict';
  const D = window.VX.data.pipeline;

  // ------------------------------------------------------------------------------------------------
  // Pipeline stages: the detail panel for every clickable box of the diagram.
  // ------------------------------------------------------------------------------------------------
  D.stages = {
    sched: {
      title: 'Scheduler', layer: 'compute', cls: 'Scheduler',
      summary: 'Owns every warp\'s architectural state (`warp_t`: PC, [[tmask]], IPDOM stack, CSR state) and the two sets `active_warps_` and `stalled_warps_`. Each cycle it hands one ready warp per frontend slice to fetch as a fresh `instr_trace_t`. It picks the **lowest-numbered** ready warp in the slice, not round-robin; rotation between warps comes from the pick suspending a warp until decode or commit resumes it.',
      inputs: [
        'CTA launches from the child `CtaDispatcher`, applied in `schedule_begin()`',
        'resumes: `branch_ctl_in`, `warp_ctl_in`, `bar_unlock_in` (drained by `Core::commit`), plus `resume()` from decode and commit',
        'a pending `wspawn`, applied when only one warp is active',
      ],
      outputs: ['`fetch_latch` (one per frontend slice): a trace carrying `wid`, `PC`, `tmask`'],
      state: ['`warps_[wid]` (`warp_t`), `active_warps_`, `stalled_warps_` (registered) and `stalled_warps_next_`', 'children: `CtaDispatcher`, `BarrierUnit`'],
      knobs: ['`VX_CFG_NUM_WARPS` = 4', '`VX_CFG_FETCH_WIDTH` = 1 (default expression)', '`VX_CFG_IBUF_SIZE` = 4 (a warp whose ibuffer is full is masked out)'],
      refs: ['sim/simx/scheduler.h:115|class Scheduler', 'sim/simx/scheduler.cpp:198|schedule()', 'sim/simx/scheduler.cpp:203|lowest ready warp', 'sim/simx/scheduler.cpp:241|suspend on pick', 'sim/simx/scheduler.h:76|warp_t', 'sim/simx/core.cpp:494|Core::schedule', 'sim/simx/core.cpp:133|created in Core ctor'],
      rtl: ['hw/rtl/core/VX_scheduler.sv', 'hw/rtl/core/VX_warp_sched.sv'],
    },
    ctad: {
      title: 'CtaDispatcher', layer: 'control', cls: 'CtaDispatcher',
      summary: 'Child of the scheduler. It takes CTAs that the [[kmu]] pushed down the launch lane and, at most once per lane per cycle, picks a free warp slot and gives the scheduler a `cta_warp_record_t` to activate. It also frees the slot when the CTA\'s last warp retires. Details are on the [launch page](#/launch/dispatcher).',
      inputs: ['`bus_in` (`kmu_req_t`, the launch-lane endpoint)'],
      outputs: ['warp records returned from `step()`; `credit_out` back to the KMU'],
      state: ['warp slot table, LMEM slot assignment, `retiring_` list'],
      knobs: ['`VX_CFG_FETCH_WIDTH` (one launch lane per frontend slice)'],
      refs: ['sim/simx/cta_dispatcher.h:46|class CtaDispatcher', 'sim/simx/cta_dispatcher.h:53|bus_in', 'sim/simx/cta_dispatcher.h:57|credit_out', 'sim/simx/scheduler.cpp:166|step() called from schedule_begin'],
      rtl: ['hw/rtl/core/VX_cta_dispatch.sv'],
      link: { page: 'launch', anchor: 'dispatcher', label: 'CTA dispatcher on the launch page' },
    },
    bar: {
      title: 'BarrierUnit', layer: 'compute', cls: 'BarrierUnit',
      summary: 'Child of the scheduler. It keeps one `warp_barrier_t` per barrier id (arrival count, phase, wait mask) and releases waiting warps through `unlock_out`, which the core binds to `bar_unlock_in`. A barrier id with bit 31 set is global: the core\'s arrival goes out on `gbar_arrive_out`, through the cluster, to the device-level `GbarUnit`.',
      inputs: ['calls from `WctlUnit` through `Core::barrier_arrive` and `Core::barrier_wait`', '`global_resume` when the cluster releases a global barrier'],
      outputs: ['`unlock_out` (warp ids)', '`gbar_arrive_out` (global barrier arrivals)'],
      state: ['`barriers_[NUM_WARPS * NUM_BARRIERS]`: `count`, `phase`, `wait_mask`, `events`'],
      knobs: ['`VX_CFG_NUM_BARRIERS` = 8'],
      refs: ['sim/simx/barrier_unit.h:26|class BarrierUnit', 'sim/simx/barrier_unit.cpp:70|arrive()', 'sim/simx/barrier_unit.cpp:123|wait()', 'sim/simx/core.cpp:341|unlock_out bound to bar_unlock_in', 'sim/simx/cluster.cpp:73|gbar_arrive_out bound at the cluster', 'sim/simx/processor.cpp:72|device-level GbarUnit'],
      rtl: ['hw/rtl/core/VX_bar_unit.sv'],
    },
    warps: {
      title: 'Warp state (warp_t)', layer: 'compute', cls: 'warp_t',
      summary: 'The architectural state of one warp, held in the scheduler. The register files are **not** here: they live in the operand collectors (`OpcUnit`). The IPDOM stack is a `std::stack` of `ipdom_entry_t` per warp, pushed and popped by `WctlUnit` when it executes SPLIT and JOIN.',
      inputs: ['written by `activate_warp`, `advance_pc` (decode), ALU branch resolution, `setTmask` (warp control)'],
      outputs: ['read when `schedule()` stamps a trace (`PC`, `tmask`) and by CSR reads'],
      state: ['`ipdom_stack`, `tmask`, `PC`, `fcsr`, `mscratch`, trap CSRs, `cta_csrs`'],
      knobs: ['`VX_CFG_NUM_THREADS` = 4 (mask width and IPDOM capacity: `NUM_THREADS - 1`)'],
      refs: ['sim/simx/scheduler.h:76|warp_t', 'sim/simx/scheduler.h:35|ipdom_entry_t', 'sim/simx/scheduler.cpp:66|ipdom_size_ = NUM_THREADS - 1'],
      rtl: ['hw/rtl/core/VX_ipdom_stack.sv'],
    },
    icache: {
      title: 'L1 I$ (outside the core)', layer: 'memory', cls: 'Core::icache_req_out / icache_rsp_in',
      summary: 'The core only sees the instruction cache as one request and one response channel per frontend slice. The cache itself belongs to the socket. See the [memory page](#/memory).',
      inputs: ['`MemReq` from `fetch_slice` (tag = index into `pending_icache`)'],
      outputs: ['`MemRsp` carrying a whole line; fetch extracts the 32-bit word'],
      state: ['none in the core; `pending_icache_` holds the in-flight tags'],
      knobs: ['`VX_CFG_ICACHE_ENABLED`, `VX_CFG_FETCH_WIDTH` (= `ICACHE_NUM_REQS`)'],
      refs: ['sim/simx/core.h:75|icache_req_out', 'sim/simx/core.h:76|icache_rsp_in', 'sim/simx/constants.h:152|ICACHE_NUM_REQS'],
      rtl: [],
      link: { page: 'memory', anchor: '', label: 'Memory hierarchy' },
    },
    fetch: {
      title: 'Fetch', layer: 'compute', cls: 'Core::Impl::fetch_slice',
      summary: 'Not a class of its own: `fetch_slice(f)` is a method of `Core::Impl`. It sends the trace\'s PC to the I$ and, when the line returns, copies the 32-bit word at `PC & (MEM_BLOCK_SIZE - 1)` into `trace->code`. The response is held at the cache output if the warp\'s ibuffer queue is full.',
      inputs: ['`fetch_latch` (a `TFifo`, 1-cycle delay, 2 entries)', '`icache_rsp_in`'],
      outputs: ['`icache_req_out`', '`decode_latch` (a `TFifo`, 1-cycle delay, 2 entries)'],
      state: ['`pending_icache_[f]`: tags of in-flight fetches', '`pending_ifetches_`'],
      knobs: ['`VX_CFG_FETCH_WIDTH` slices, each with its own latches and I$ port'],
      refs: ['sim/simx/core.cpp:558|fetch_slice', 'sim/simx/core.cpp:125|fetch_latch', 'sim/simx/core.cpp:664|icache request', 'sim/simx/core.cpp:600|push to decode_latch', 'sim/simx/core.cpp:610|ibuf_stalls'],
      rtl: ['hw/rtl/core/VX_fetch.sv'],
    },
    decomp: {
      title: 'Decompressor (optional)', layer: 'compute', cls: 'Decompressor',
      summary: 'Only built when `VX_CFG_EXT_C_ENABLE` is on, which it is not by default. It handles 16-bit RVC instructions that straddle a fetch word: it stashes the low half and queues a refetch. Without it fetch copies the word straight into the trace.',
      inputs: ['icache responses, via `on_icache_rsp`'],
      outputs: ['`trace->code` (raw 16- or 32-bit), or a refetch request'],
      state: ['`state_[warp]`: stashed low half; `refetch_queue_`'],
      knobs: ['`VX_CFG_EXT_C_ENABLE` = false'],
      refs: ['sim/simx/decompressor.h:46|class Decompressor', 'sim/simx/core.cpp:144|created only with EXT_C', 'VX_config.toml:29|EXT_C_ENABLE'],
      rtl: ['hw/rtl/core/VX_decompressor.sv'],
    },
    decode: {
      title: 'Decode', layer: 'compute', cls: 'Decoder',
      summary: '`Decoder::decode()` is a pure function from instruction bits to an `Instr`; `Core::Impl::decode_slice` calls it and copies the result into the trace: functional unit, op type, source and destination registers. It also advances the warp\'s PC and decides whether the warp may keep fetching.',
      inputs: ['`decode_latch`'],
      outputs: ['`ibuffers_[wid]`', '`Scheduler::resume(wid)` for instructions that do not stall the warp'],
      state: ['none (one `Decoder` per core, shared by every frontend slice)'],
      knobs: ['-'],
      refs: ['sim/simx/decode.cpp:543|Decoder::decode', 'sim/simx/core.cpp:701|decode call', 'sim/simx/core.cpp:716|fetch_stall = is_wstall', 'sim/simx/core.cpp:733|resume non-stalling', 'sim/simx/core.cpp:741|ibuffer push'],
      rtl: ['hw/rtl/core/VX_decode.sv'],
    },
    ibuf: {
      title: 'IBuffer', layer: 'compute', cls: 'TFifo<instr_trace_t*> (per warp)',
      summary: 'There is no `IBuffer` class: each warp gets a `TFifo` of `IBUF_SIZE + 1` entries (the extra one stands for the warp\'s staging register). The core also counts per warp how many instructions are in flight and registers a "full" flag that masks the warp out of the next `schedule()`.',
      inputs: ['decode pushes in warp order'],
      outputs: ['the head is peeked by `issue()`; popped when the last micro-op issues'],
      state: ['`ibuffers_[wid]`, `ibuf_inflight_`, `ibuf_queued_`, `ibuf_full_r_`'],
      knobs: ['`VX_CFG_IBUF_SIZE` = 4'],
      refs: ['sim/simx/core.cpp:165|ibuffers_ built', 'sim/simx/core.cpp:169|IBUF_SIZE + 1', 'sim/simx/core.cpp:542|full flag', 'sim/simx/core.cpp:784|head peeked at issue'],
      rtl: ['hw/rtl/core/VX_ibuffer.sv'],
    },
    seq: {
      title: 'Sequencer (uop expander)', layer: 'compute', cls: 'Sequencer (one per warp)',
      summary: 'Expands a macro-op (multi-uop instruction: TCU matrix ops, wide LSU ops, RTU/OM ops) into micro-ops. A simple instruction passes through untouched. In SimX it sits **behind** the ibuffer: `issue()` asks the sequencer for the current uop of the ibuffer head, so the scoreboard and the operand stage see uops, not macros.',
      inputs: ['the ibuffer head, from `issue()`'],
      outputs: ['the current uop trace (or the head itself)'],
      state: ['`State`: active, `uop_index`, `uop_count`, current uop'],
      knobs: ['-'],
      refs: ['sim/simx/sequencer.h:40|class Sequencer', 'sim/simx/sequencer.cpp:43|get()', 'sim/simx/sequencer.cpp:129|pass-through', 'sim/simx/core.cpp:787|called from issue()'],
      rtl: ['hw/rtl/core/VX_uop_sequencer.sv'],
    },
    issue: {
      title: 'Issue + Scoreboard', layer: 'compute', cls: 'Core::Impl::issue, Scoreboard',
      summary: 'For each issue slice, `issue()` scans the slice\'s warps (`wid = w * ISSUE_WIDTH + iw`), keeps those whose head uop is not blocked by the [[scoreboard]] (RAW or WAW on an in-use register) and whose target unit has dispatch credits, and lets a greedy arbiter pick one. The pick reserves its destination in the scoreboard, reads its source operands, and goes to the operand collector.',
      inputs: ['`ibuffers_` heads via `Sequencer::get`', '`fu_full_seen_` (dispatch credits)'],
      outputs: ['`operands_[iw]->Input`'],
      state: ['`Scoreboard`: `in_use_regs_`, `pending_releases_`', '`ibuffer_arbs_`, `issue_lock_owner_`, `fu_credits_`'],
      knobs: ['`VX_CFG_ISSUE_WIDTH` (slices)', '`VX_CFG_DISPATCH_QUEUE_SIZE` = 4', 'arbiter: GreedyRR, or GreedyMatrix above 8 warps per slice'],
      refs: ['sim/simx/core.cpp:746|issue()', 'sim/simx/core.cpp:810|scoreboard in_use', 'sim/simx/core.cpp:866|arbiter select', 'sim/simx/core.cpp:889|scoreboard reserve', 'sim/simx/scoreboard.cpp:61|Scoreboard::in_use', 'sim/simx/scoreboard.h:25|class Scoreboard', 'sim/simx/core.cpp:104|arbiter type'],
      rtl: ['hw/rtl/core/VX_issue.sv', 'hw/rtl/core/VX_scoreboard.sv'],
    },
    opc: {
      title: 'Operands / OpcUnit', layer: 'compute', cls: 'Operands → OpcUnit',
      summary: 'One `Operands` per issue slice, holding `NUM_OPCS` `OpcUnit`s. An `OpcUnit` **owns the register files** (int and float, per warp slot) and models operand collection: each source register that lands on an already-used GPR bank costs one extra cycle (the cost is the largest per-bank count minus one). The operand values themselves are copied into the trace at issue (`fetch_operands`); the collector only supplies the timing.',
      inputs: ['`Operands::Input` from `issue()`'],
      outputs: ['`Operands::Output`, drained by the second half of `issue()` into the dispatchers'],
      state: ['`ireg_file`, `freg_file` per warp slot', '`total_stalls_` (bank conflicts)'],
      knobs: ['`VX_CFG_NUM_OPCS` = up(NUM_WARPS / (4 * ISSUE_WIDTH))', '`VX_CFG_NUM_GPR_BANKS` = 4'],
      refs: ['sim/simx/operands.h:24|class Operands', 'sim/simx/operands.cpp:184|fetch_operands', 'sim/simx/opc_unit.h:29|class OpcUnit', 'sim/simx/opc_unit.cpp:59|bank conflicts', 'sim/simx/opc_unit.cpp:139|writeback'],
      rtl: ['hw/rtl/core/VX_operands.sv', 'hw/rtl/core/VX_opc_unit.sv'],
    },
    disp: {
      title: 'Dispatcher', layer: 'compute', cls: 'Dispatcher (one per functional-unit type)',
      summary: 'Sits between the operand collectors and a functional unit. It holds one queue per issue slice, maps slices onto the unit\'s blocks, and splits a warp into **packets** when the unit has fewer lanes than the warp has threads (`NUM_THREADS / NUM_LANES` packets). The core counts a dispatch credit per issued op and gets it back when the op leaves its queue; near-full queues stop `issue()` from picking that unit.',
      inputs: ['`Inputs[iw]` (capacity `DISPATCH_QUEUE_SIZE + 1`), filled by `issue()` with a 2-cycle delay'],
      outputs: ['`Outputs[b]` bound to the unit\'s `input(b)`', '`ReleaseOut` (credit return)'],
      state: ['`batch_idx_` (round-robin over slice batches), `block_pids_`'],
      knobs: ['`VX_CFG_DISPATCH_QUEUE_SIZE` = 4', '`VX_CFG_NUM_*_BLOCKS`, `VX_CFG_NUM_*_LANES`'],
      refs: ['sim/simx/dispatcher.h:24|class Dispatcher', 'sim/simx/core.cpp:382|ALU dispatcher', 'sim/simx/core.cpp:754|operand output into dispatcher', 'sim/simx/dispatcher.cpp:101|packet split', 'sim/simx/core.cpp:966|near-full mark', 'sim/simx/core.cpp:406|bound to unit inputs'],
      rtl: ['hw/rtl/core/VX_dispatcher.sv', 'hw/rtl/core/VX_lane_dispatch.sv'],
    },
    alu: {
      title: 'ALU', layer: 'compute', cls: 'AluUnit',
      summary: 'Integer arithmetic, multiply/divide, **branches and jumps**, and the cross-lane VOTE and SHFL ops. `execute()` computes all active lanes at once from `trace->src_data`. A branch rewrites `warp.PC` right there and releases its warp through `branch_ctl_out`.',
      inputs: ['`Inputs[b]` from the ALU dispatcher'],
      outputs: ['`Outputs[b]` to the commit queues', '`branch_ctl_out` (bound to `Core::branch_ctl_in`)', '`ReleaseOut` (credit, full-bandwidth case)'],
      state: ['`out_ready_`, `out_free_` (output ordering)'],
      knobs: ['`VX_CFG_NUM_ALU_BLOCKS` = ISSUE_WIDTH', '`VX_CFG_NUM_ALU_LANES` = SIMD_WIDTH', 'multiply/divide latency 3 (`kMulDivLatency`)'],
      refs: ['sim/simx/alu_unit.h:20|class AluUnit', 'sim/simx/alu_unit.cpp:108|execute', 'sim/simx/alu_unit.cpp:608|on_tick', 'sim/simx/alu_unit.cpp:624|branch_ctl_out.send', 'VX_config.toml:120|NUM_ALU_LANES'],
      rtl: ['hw/rtl/core/VX_alu_unit.sv'],
    },
    fpu: {
      title: 'FPU', layer: 'compute', cls: 'FpuUnit',
      summary: 'Floating-point pipelines (FMA, divide/sqrt, convert, non-computational) with a round-robin response arbiter per block. With a full-width FPU the commit stage reads its response port directly instead of through a lane gather.',
      inputs: ['`Inputs[b]` from the FPU dispatcher'],
      outputs: ['`Outputs[b]`; `ReleaseOut`'],
      state: ['`results_` per pipeline, `rsp_grant_`'],
      knobs: ['`VX_CFG_NUM_FPU_BLOCKS`, `VX_CFG_NUM_FPU_LANES`', '`VX_CFG_EXT_F_ENABLE` = true'],
      refs: ['sim/simx/fpu_unit.h:21|class FpuUnit', 'sim/simx/fpu_unit.cpp:170|execute', 'sim/simx/fpu_unit.cpp:521|on_tick', 'VX_config.toml:152|NUM_FPU_LANES'],
      rtl: ['hw/rtl/fpu/VX_fpu_block.sv'],
    },
    lsu: {
      title: 'LSU', layer: 'memory', cls: 'LsuUnit',
      summary: 'Loads, stores, fences and atomics. It computes per-lane addresses, then sends one `LsuReq` per warp to its block\'s `LocalMemSwitch`, which routes to local memory or toward the D$ (through the coalescer). Responses come back the same way and are merged per instruction. Loads do **not** stall the warp: only the scoreboard orders their dependents.',
      inputs: ['`Inputs[b]` from the LSU dispatcher'],
      outputs: ['`LsuReq` into `lmem_switch(b)->ReqIn`', '`Outputs[b]` to commit'],
      state: ['per-block `req_queue`, `pending_reqs`'],
      knobs: ['`VX_CFG_NUM_LSU_BLOCKS` = ISSUE_WIDTH', '`VX_CFG_NUM_LSU_LANES` = SIMD_WIDTH'],
      refs: ['sim/simx/lsu_unit.h:84|class LsuUnit', 'sim/simx/lsu_unit.cpp:839|on_tick', 'sim/simx/lsu_unit.cpp:545|request into lmem_switch', 'sim/simx/lsu_unit.cpp:316|response from lmem_switch', 'VX_config.toml:128|NUM_LSU_LANES'],
      rtl: ['hw/rtl/core/VX_lsu_unit.sv'],
      link: { page: 'memory', anchor: '', label: 'Memory hierarchy' },
    },
    sfu: {
      title: 'SFU (WCTL, CSR, ...)', layer: 'compute', cls: 'SfuUnit',
      summary: 'One block by default. It routes each op by type to a helper that is not a SimObject: `WctlUnit` for warp control (TMC, WSPAWN, SPLIT, JOIN, BAR, PRED, WSYNC), `CsrUnit` for CSR reads and writes, and, when built in, the DXA, TEX, OM, RASTER, RTU and MUFU paths. Warp-control results are sent to the scheduler on `warp_ctl_out`.',
      inputs: ['`Inputs[b]` from the SFU dispatcher'],
      outputs: ['`Outputs[b]` to commit', '`warp_ctl_out` (`WarpCtl{wid, exit}`, bound to `Core::warp_ctl_in`)'],
      state: ['`res_rr_` (shared-resource round-robin)', '`bar_arrive_` per block', 'result buffers `PE_BUF_SIZE` = 2'],
      knobs: ['`VX_CFG_NUM_SFU_BLOCKS` = 1', '`VX_CFG_NUM_SFU_LANES` = SIMD_WIDTH'],
      refs: ['sim/simx/sfu_unit.h:60|class SfuUnit', 'sim/simx/sfu_unit.cpp:545|WctlUnit::process', 'sim/simx/sfu_unit.cpp:569|warp_ctl_out.send', 'sim/simx/wctl_unit.h:26|class WctlUnit', 'sim/simx/csr_unit.h:28|class CsrUnit', 'sim/simx/core.cpp:340|warp_ctl_out bound'],
      rtl: ['hw/rtl/core/VX_sfu_unit.sv', 'hw/rtl/core/VX_wctl_unit.sv'],
      link: { page: 'subsystems', anchor: '', label: 'Accelerators that hang off the SFU' },
    },
    tcu: {
      title: 'TCU (optional)', layer: 'compute', cls: 'TcuUnit',
      summary: 'The tensor-core unit. It is only created when `VX_CFG_EXT_TCU_ENABLE` is set, which it is not by default, and its matrix ops are macro-ops that the sequencer expands. See the [subsystem cards](#/subsystems).',
      inputs: ['`Inputs[b]` from the TCU dispatcher'],
      outputs: ['`Outputs[b]` to commit'],
      state: ['tile buffer (`TcuTbuf`) when WGMMA is on'],
      knobs: ['`VX_CFG_EXT_TCU_ENABLE` = false', '`VX_CFG_NUM_TCU_BLOCKS`, `VX_CFG_NUM_TCU_LANES`'],
      refs: ['sim/simx/tcu/tcu_unit.h:62|class TcuUnit', 'sim/simx/core.cpp:344|created under EXT_TCU', 'VX_config.toml:40|EXT_TCU_ENABLE'],
      rtl: ['hw/rtl/tcu/VX_tcu_core.sv'],
    },
    commit: {
      title: 'Commit and writeback', layer: 'compute', cls: 'Core::Impl::commit / retire',
      summary: 'First drains the three resume channels, then moves each unit\'s output into a per-slice, per-unit commit queue and grants **one beat per issue slice per cycle** in fixed priority FPU, ALU, LSU, SFU, TCU. `retire()` writes the destination register through the operand collector, releases the scoreboard entry, counts the instruction and frees the trace.',
      inputs: ['unit `Outputs[b]`', '`branch_ctl_in`, `warp_ctl_in`, `bar_unlock_in`'],
      outputs: ['register writeback (`Operands::writeback`)', 'scoreboard release', '`Scheduler::resume` / `setTmask`'],
      state: ['`commit_queues_[iw][fu]`, `gather_holds_` (lane gather for narrow units)', '`pending_instrs_`'],
      knobs: ['`VX_CFG_ISSUE_WIDTH`', '`NUM_*_LANES` below `SIMD_WIDTH` (lane gather)'],
      refs: ['sim/simx/core.cpp:988|commit()', 'sim/simx/core.cpp:1059|commit priority', 'sim/simx/core.cpp:1143|retire()', 'sim/simx/core.cpp:1157|register writeback', 'sim/simx/core.cpp:1158|scoreboard release', 'sim/simx/scoreboard.h:74|release delay = 2'],
      rtl: ['hw/rtl/core/VX_commit.sv'],
    },
  };

  // ------------------------------------------------------------------------------------------------
  // An instruction's journey. Steps 1-7 are common; the execute / commit / resume steps depend on the kind.
  // Each step names the diagram nodes and edges it highlights.
  // ------------------------------------------------------------------------------------------------
  D.kinds = [
    { id: 'alu', label: 'add x5, x6, x7  (ALU)', note: 'A plain ALU op: nothing stalls the warp, so the scoreboard alone orders dependents.' },
    { id: 'branch', label: 'beq x5, x6, target  (ALU branch)', note: 'A branch stalls its warp from decode until the ALU resolves it.' },
    { id: 'load', label: 'lw x5, 0(x6)  (LSU load)', note: 'A load does not stall the warp; its dependents wait in the scoreboard.' },
    { id: 'split', label: 'vx_split(p)  (SFU / WCTL)', note: 'A warp-control op stalls its warp and changes the warp\'s thread mask while it executes.' },
  ];

  D.journey = {
    common: [
      {
        id: 'schedule', tag: 'Schedule', title: 'The scheduler picks a warp and mints a trace',
        body: '`Core::schedule` builds a mask of warps whose ibuffer is not full, per frontend slice, and `Scheduler::schedule` takes the **lowest-numbered** warp that is active and not stalled. It allocates an `instr_trace_t` from the core\'s pool and stamps `wid`, `PC = warp.PC` and `tmask = warp.tmask`. The warp is then **suspended**; something downstream must resume it. The trace is pushed into `fetch_latch`.',
        refs: ['sim/simx/scheduler.cpp:203', 'sim/simx/scheduler.cpp:227', 'sim/simx/scheduler.cpp:232', 'sim/simx/scheduler.cpp:233', 'sim/simx/scheduler.cpp:241|suspend', 'sim/simx/core.cpp:531|fetch_latch->push'],
        nodes: ['sched', 'warps'], edges: ['e-sched-fetch'],
      },
      {
        id: 'fetch', tag: 'Fetch', title: 'Fetch reads the instruction word from the I$',
        body: '`fetch_slice` sends a `MemReq` for `trace->PC` on the slice\'s I$ port, tagged with an index into `pending_icache`. When the line returns, the word at `PC & (MEM_BLOCK_SIZE - 1)` is copied into `trace->code`. If the warp\'s ibuffer queue is already full, the response waits at the I$ output and `ibuf_stalls` counts it. The trace moves to `decode_latch`.',
        refs: ['sim/simx/core.cpp:664|icache request', 'sim/simx/core.cpp:588|ibuffer room check', 'sim/simx/core.cpp:602|code copied', 'sim/simx/core.cpp:600|push to decode_latch'],
        nodes: ['fetch', 'icache'], edges: ['e-fetch-icache', 'e-fetch-dec'],
      },
      {
        id: 'decode', tag: 'Decode', title: 'Decode fills in the trace and decides whether the warp may go on',
        body: '`Decoder::decode` turns `trace->code` into an `Instr`; the core copies `fu_type`, `op_type` and the source and destination registers into the trace. `wb` is cleared for a destination of `x0`. `fetch_stall` is `instr->is_wstall()`. The PC is advanced by 4 (2 for RVC). If the instruction is **not** a stalling one, `Scheduler::resume(wid)` runs right here and the warp is fetchable again next cycle.',
        refs: ['sim/simx/core.cpp:701', 'sim/simx/core.cpp:704|fu_type', 'sim/simx/core.cpp:714|wb filter x0', 'sim/simx/core.cpp:716|fetch_stall', 'sim/simx/core.cpp:728|advance_pc', 'sim/simx/core.cpp:734|resume'],
        nodes: ['decode', 'warps'], edges: ['e-dec-ibuf'],
      },
      {
        id: 'ibuffer', tag: 'IBuffer', title: 'The trace waits in its warp\'s ibuffer',
        body: '`ibuffer->push(trace)` stamps `ibuf_time`. Each warp has its own FIFO, so a warp blocked on a hazard does not hold up the others. For a simple instruction the [[sequencer]] is a pass-through: `Sequencer::get` returns the head itself. A macro-op would be expanded into [[uop|uops]] here.',
        refs: ['sim/simx/core.cpp:740|ibuf_time', 'sim/simx/core.cpp:741|push', 'sim/simx/core.cpp:787|seq->get', 'sim/simx/sequencer.cpp:129|pass-through'],
        nodes: ['ibuf', 'seq'], edges: ['e-ibuf-seq'],
      },
      {
        id: 'issue', tag: 'Issue', title: 'Issue checks the scoreboard, arbitrates and reads operands',
        body: 'In `issue()`, a warp is **ready** if `Scoreboard::in_use` finds none of its source registers or its destination pending (so RAW and WAW both block) and the unit\'s dispatch credits are not near full. A greedy arbiter picks one ready warp per issue slice. The pick sends the trace to the operand collector, calls `fetch_operands` (**the register values are read now**), spends a dispatch credit and, if the instruction writes a register, `reserve`s it in the scoreboard.',
        refs: ['sim/simx/scoreboard.cpp:61|in_use', 'sim/simx/core.cpp:810', 'sim/simx/core.cpp:843|credit gate', 'sim/simx/core.cpp:866|arbiter', 'sim/simx/core.cpp:876|to operands', 'sim/simx/core.cpp:879|read operands', 'sim/simx/core.cpp:889|reserve'],
        nodes: ['issue', 'ibuf', 'seq'], edges: ['e-seq-issue', 'e-issue-opc'],
      },
      {
        id: 'operands', tag: 'Operands', title: 'The operand collector charges for register-bank conflicts',
        body: 'An `OpcUnit` holds the trace for `1 + stalls` cycles, where `stalls` is the largest number of source registers that map to one GPR bank, minus one. A source of `x0` is skipped. For `add x5, x6, x7` the sources fall in banks 6 mod 4 = 2 and 7 mod 4 = 3, so there is no conflict. The second half of `issue()` then tries to put the trace into the unit\'s dispatcher queue with a 2-cycle delay, and counts a stall for that unit if it is full.',
        refs: ['sim/simx/opc_unit.cpp:59|compute_bank_conflicts', 'sim/simx/opc_unit.cpp:70|bank index', 'sim/simx/opc_unit.cpp:94|release cycle', 'sim/simx/core.cpp:754|dispatcher try_send', 'sim/simx/core.cpp:757|per-unit stall counters'],
        nodes: ['opc', 'disp'], edges: ['e-opc-disp'],
      },
      {
        id: 'dispatch', tag: 'Dispatch', title: 'The dispatcher feeds the functional unit',
        body: 'The `Dispatcher` for the trace\'s unit takes it from the slice queue, splits it into `NUM_THREADS / NUM_LANES` packets (one packet by default, because lanes equal threads) and hands each to the unit\'s input channel when it has room. The core then gets the dispatch credit back in `return_dispatch_credits`.',
        refs: ['sim/simx/dispatcher.cpp:55|on_tick', 'sim/simx/dispatcher.cpp:101|split check', 'sim/simx/dispatcher.cpp:177|output send', 'sim/simx/core.cpp:976|return_dispatch_credits'],
        nodes: ['disp'], edges: [],
      },
    ],
    exec: {
      alu: [{
        id: 'exec', tag: 'Execute', title: 'The ALU computes every active lane at once',
        body: '`AluUnit::on_tick` calls `execute()`, which loops over threads and skips lanes that are off in `trace->tmask`: here `rd_data[t] = rs1[t] + rs2[t]`. An ADD has latency 0 beyond the commit hop, so the result goes straight to the output channel. Nothing touches `warp.PC`.',
        refs: ['sim/simx/alu_unit.cpp:608|on_tick', 'sim/simx/alu_unit.cpp:163|ADD case', 'sim/simx/alu_unit.cpp:170|per-lane add', 'sim/simx/alu_unit.cpp:65|latency 0'],
        nodes: ['alu'], edges: ['e-disp-alu'],
      }],
      branch: [{
        id: 'exec', tag: 'Execute', title: 'The ALU resolves the branch and rewrites the PC',
        body: 'For `BR` the condition is evaluated on **one thread, `thread_last`** (the highest active lane). If taken, `warp.PC = trace->PC + offset` is written immediately. A branch is therefore only correct if all active lanes agree, which is exactly what SPLIT guarantees. The ALU then schedules a release for the warp on `branch_ctl_out`, `2 + wait` cycles out.',
        refs: ['sim/simx/alu_unit.cpp:387|thread_last', 'sim/simx/alu_unit.cpp:397|taken', 'sim/simx/alu_unit.cpp:398|PC update', 'sim/simx/alu_unit.cpp:624|branch_ctl_out.send', 'sim/simx/decode.cpp:656|branches are wstall'],
        nodes: ['alu', 'warps'], edges: ['e-disp-alu'],
      }],
      load: [{
        id: 'exec', tag: 'Execute', title: 'The LSU turns the load into memory requests',
        body: '`LsuUnit` computes the lane addresses, then sends an `LsuReq` for the whole warp to its block\'s `LocalMemSwitch`, which routes it to local memory or to the data cache (via the coalescer). The reply returns the same way and is merged into the instruction\'s result. That path is covered on the [memory page](#/memory).',
        refs: ['sim/simx/lsu_unit.cpp:839|on_tick', 'sim/simx/lsu_unit.h:107|compute_addrs', 'sim/simx/lsu_unit.cpp:545|LsuReq to lmem_switch', 'sim/simx/lsu_unit.cpp:316|response from lmem_switch'],
        nodes: ['lsu'], edges: ['e-disp-lsu'],
      }],
      split: [{
        id: 'exec', tag: 'Execute', title: 'The SFU hands the op to WctlUnit',
        body: '`SfuUnit::on_tick` sees a `WctlType` op and calls `WctlUnit::process`. For SPLIT that function builds the then and else masks, may push an IPDOM entry and installs the new thread mask with `setTmask`, all at this moment. It also writes the pre-push stack size into the destination. The SFU then sends `WarpCtl{wid, exit}` to the scheduler with a delay of 1 cycle (2 for JOIN). The next section follows this in detail.',
        refs: ['sim/simx/sfu_unit.cpp:545|process call', 'sim/simx/wctl_unit.cpp:104|SPLIT case', 'sim/simx/wctl_unit.cpp:133|setTmask', 'sim/simx/sfu_unit.cpp:569|warp_ctl_out.send'],
        nodes: ['sfu', 'warps'], edges: ['e-disp-sfu'],
      }],
    },
    commit: {
      alu: {
        id: 'commit', tag: 'Commit', title: 'Commit writes rd and frees the scoreboard entry',
        body: 'The unit output moves into `commit_queues_[iw][ALU]`, then `commit()` grants one beat per slice (FPU, ALU, LSU, SFU, TCU in that order). `retire()` writes `rd` through the operand collector for the lanes set in `trace->tmask`, and releases the scoreboard entry two cycles later (`kReleaseDelay`). The trace is then returned to the pool.',
        refs: ['sim/simx/core.cpp:1035|commit queue', 'sim/simx/core.cpp:1059|priority', 'sim/simx/core.cpp:1157|writeback', 'sim/simx/opc_unit.cpp:156|lane gate', 'sim/simx/core.cpp:1158|scoreboard', 'sim/simx/core.cpp:1187|trace freed'],
        nodes: ['commit', 'opc', 'issue'], edges: ['e-alu-commit'],
      },
      branch: {
        id: 'commit', tag: 'Commit', title: 'Commit retires the branch (it has no destination)',
        body: '`beq` has no destination register, so `wb` is false: nothing is written and no scoreboard entry is released. `retire()` still counts the instruction and frees the trace. (A `jal` or `jalr` would write the link register.)',
        refs: ['sim/simx/core.cpp:1156|wb gate', 'sim/simx/core.cpp:1180|instrs++', 'sim/simx/core.cpp:1183|pending removed'],
        nodes: ['commit'], edges: ['e-alu-commit'],
      },
      load: {
        id: 'commit', tag: 'Commit', title: 'The load commits when its data has returned',
        body: 'Responses can come back out of order, so a load\'s last response sets `rsp_last` and the lane gather decides when the instruction\'s commit beat is complete. `retire()` writes `rd`, then `scoreboard_->release` frees it, and only now can a dependent instruction pass `in_use`. In between, the warp kept fetching.',
        refs: ['sim/simx/core.cpp:1130|gather_completes', 'sim/simx/core.cpp:1137|rsp_tracked', 'sim/simx/core.cpp:1157|writeback', 'sim/simx/core.cpp:1158|scoreboard release'],
        nodes: ['commit', 'issue'], edges: ['e-lsu-commit'],
      },
      split: {
        id: 'commit', tag: 'Commit', title: 'Commit writes the stack pointer into rd',
        body: 'SPLIT has a destination, so `wb` is true. `retire()` writes `dst_data` (the stack size before the push) into `rd` for the lanes in `trace->tmask`, which is the mask the SPLIT **entered** with. That is why both sides of a divergence later find the same pointer in the register the JOIN reads.',
        refs: ['sim/simx/decode.cpp:964|SPLIT has rd', 'sim/simx/wctl_unit.cpp:119|dst_data = stack size', 'sim/simx/core.cpp:1157|writeback', 'sim/simx/opc_unit.cpp:156|lane gate'],
        nodes: ['commit', 'opc'], edges: ['e-sfu-commit'],
      },
    },
    resume: {
      alu: {
        id: 'resume', tag: 'Warp', title: 'Nothing to resume: the warp has been running ahead',
        body: 'Decode already called `resume`, so this warp has been picked again and again while `add` travelled down the pipe. A later instruction that reads `x5` waits at issue until the scoreboard releases it. The scheduler never learns about commit.',
        refs: ['sim/simx/core.cpp:734|resume at decode', 'sim/simx/scheduler.cpp:195|has_ready'],
        nodes: ['sched'], edges: [],
      },
      branch: {
        id: 'resume', tag: 'Warp', title: 'The branch releases the warp through branch_ctl_in',
        body: '`Core::commit` starts every cycle by draining `branch_ctl_in` into `Scheduler::resume`. The change is written to `stalled_warps_next_` and copied into the registered `stalled_warps_` at `schedule_end`, so the warp can be picked again one cycle later, now with the new PC. Until then the frontend fetched nothing for this warp. That bubble is the cost of every branch.',
        refs: ['sim/simx/core.cpp:993|drain branch_ctl_in', 'sim/simx/scheduler.cpp:278|resume', 'sim/simx/scheduler.cpp:252|registered at schedule_end'],
        nodes: ['commit', 'sched'], edges: ['e-resume'],
      },
      load: {
        id: 'resume', tag: 'Warp', title: 'No warp release for a load',
        body: 'The warp was resumed at decode, as for an ALU op. The only coupling is the scoreboard: a dependent instruction stays in its ibuffer (`scrb_stalls` counts it) until the load\'s destination is released. Other warps keep the issue slot busy meanwhile, which is how SIMT hides memory latency.',
        refs: ['sim/simx/core.cpp:734|resume at decode', 'sim/simx/core.cpp:949|scrb_stalls'],
        nodes: ['sched'], edges: [],
      },
      split: {
        id: 'resume', tag: 'Warp', title: 'warp_ctl_in releases the warp with its new thread mask',
        body: '`Core::commit` drains `warp_ctl_in` and calls `Scheduler::resume(wid)` (or `setTmask` with an empty mask if `exit` is set). The next `Scheduler::schedule` stamps the **new** `warp.tmask` into the next trace, so the narrowed mask takes effect from the next instruction.',
        refs: ['sim/simx/core.cpp:997|drain warp_ctl_in', 'sim/simx/core.cpp:1003|resume', 'sim/simx/scheduler.cpp:233|trace->tmask = warp.tmask'],
        nodes: ['commit', 'sched'], edges: ['e-resume'],
      },
    },
  };

  // ------------------------------------------------------------------------------------------------
  // Verbatim code excerpts (copied from the source; start = real first line number).
  // ------------------------------------------------------------------------------------------------
  D.excerpts = {
    splitjoin: {
      ref: 'sim/simx/wctl_unit.cpp:104-158', start: 104,
      code: String.raw`  case WctlType::SPLIT: {
    Word next_pc = trace->PC + 4;
    ThreadMask then_tmask(num_threads);
    ThreadMask else_tmask(num_threads);
    auto not_pred = wctlArgs.is_cond_neg;
    for (uint32_t t = 0; t < num_threads; ++t) {
      auto cond = (rs1_data.at(t).i & 0x1) ^ not_pred;
      then_tmask[t] = warp.tmask.test(t) && cond;
      else_tmask[t] = warp.tmask.test(t) && !cond;
    }
    ThreadMask next_tmask = warp.tmask;
    bool is_divergent = then_tmask.any() && else_tmask.any();
    auto stack_size = warp.ipdom_stack.size();
    // stack_size captured pre-push is what each pid writes to its
    // dst_data — it's the kernel-visible value at this PC.
    for (uint32_t t = thread_start; t < num_threads; ++t) {
      trace->dst_data[t].i = stack_size;
    }
    // ipdom_stack push + tmask update
    if (trace->eop) {
      if (is_divergent) {
        if (stack_size == sched.ipdom_size()) {
          std::cout << "IPDOM stack is full! size=" << stack_size << ", PC=0x" << std::hex << warp.PC << std::dec << " (#" << trace->uuid << ")\n" << std::flush;
          std::abort();
        }
        next_tmask = (then_tmask.count() <= else_tmask.count()) ? then_tmask : else_tmask;
        warp.ipdom_stack.emplace(warp.tmask, next_pc);
        core_->perf_stats().divergence += 1;
      }
      release_warp = core_->setTmask(trace->wid, next_tmask);
    }
  } break;
  case WctlType::JOIN: {
    auto stack_ptr = rs1_data.at(thread_last).u;
    auto stack_size = warp.ipdom_stack.size();
    ThreadMask next_tmask = warp.tmask;
    // ipdom_stack pop + tmask update
    if (trace->eop) {
      if (stack_ptr != stack_size) {
        if (warp.ipdom_stack.empty()) {
          std::cout << "IPDOM stack is empty!\n" << std::flush;
          std::abort();
        }
        if (warp.ipdom_stack.top().fallthrough) {
          next_tmask = warp.ipdom_stack.top().orig_tmask;
          warp.ipdom_stack.pop();
        } else {
          next_tmask = ~warp.tmask & warp.ipdom_stack.top().orig_tmask;
          warp.PC = warp.ipdom_stack.top().else_PC;
          warp.ipdom_stack.top().fallthrough = true;
        }
      }
      release_warp = core_->setTmask(trace->wid, next_tmask);
    }
  } break;`,
    },
    pred: {
      ref: 'sim/simx/wctl_unit.cpp:42-49', start: 42,
      code: String.raw`  auto wctlArgs = std::get<IntrWctlArgs>(trace->instr_ptr->get_args());
  auto not_pred = wctlArgs.is_cond_neg;
  ThreadMask pred(num_threads);
  for (uint32_t t = 0; t < num_threads; ++t) {
    auto cond = (rs1_data.at(t).i & 0x1) ^ not_pred;
    pred[t] = warp.tmask.test(t) && cond;
  }
  return pred.any() ? (warp.tmask & pred) : ThreadMask(num_threads, rs2_data.at(thread_last).u);`,
    },
  };

  // Line sets of the SPLIT/JOIN excerpt that each demo step exercises.
  D.hl = {
    splitMasks: ['109-113', 115],
    splitDivergent: [129, 130, 131, 133],
    splitUniform: [133],
    splitRd: ['119-121'],
    joinRead: ['137-138', 142],
    joinFirst: [151, 152, 153, 156],
    joinSecond: [147, 148, 149, 156],
    joinNoop: [156],
  };

  // ------------------------------------------------------------------------------------------------
  // ISA extension table: instruction -> vx_intrinsics.h wrapper -> SimX decode -> SimX execute.
  // ------------------------------------------------------------------------------------------------
  D.isa = [
    {
      op: '`TMC`', enc: 'funct3 0', intr: ['sw/kernel/include/vx_intrinsics.h:114|vx_tmc', 'sw/kernel/include/vx_intrinsics.h:119|vx_tmc_zero', 'sw/kernel/include/vx_intrinsics.h:124|vx_tmc_one'],
      dec: 'sim/simx/decode.cpp:951', exe: ['sim/simx/wctl_unit.cpp:88|TMC case', 'sim/simx/wctl_unit.cpp:35|next_tmask'],
      what: 'Sets the warp\'s [[tmask]] from the **bit mask** in `rs1` (read from the last active thread). An empty mask retires the warp: `WctlUnit` sets `exit`, and `Core::commit` calls `setTmask` with an empty mask.',
      note: 'the docs say "activate count threads"; the code treats `rs1` as a mask.',
    },
    {
      op: '`WSPAWN`', enc: 'funct3 1', intr: ['sw/kernel/include/vx_intrinsics.h:143|vx_wspawn'],
      dec: 'sim/simx/decode.cpp:956', exe: ['sim/simx/wctl_unit.cpp:99|WSPAWN case', 'sim/simx/core.cpp:1530|Core::wspawn', 'sim/simx/scheduler.cpp:311|Scheduler::wspawn', 'sim/simx/scheduler.cpp:175|applied in schedule_begin'],
      what: 'Records a pending spawn of `rs1` warps at PC `rs2`. It is applied only when exactly one warp is active; the new warps start with **thread 0 only** active and inherit warp 0\'s `mscratch`.',
      note: '',
    },
    {
      op: '`SPLIT` / `SPLIT.N`', enc: 'funct3 2; `.N` = rs2 nonzero', intr: ['sw/kernel/include/vx_intrinsics.h:148|vx_split', 'sw/kernel/include/vx_intrinsics.h:155|vx_split_n'],
      dec: 'sim/simx/decode.cpp:962', exe: ['sim/simx/wctl_unit.cpp:104|SPLIT case'],
      what: 'Partitions the mask by a per-thread predicate. If both sides are non-empty it pushes an [[ipdom]] entry and runs the **smaller** side first. Always writes the stack size before the push into `rd`.',
      note: '',
    },
    {
      op: '`JOIN`', enc: 'funct3 3', intr: ['sw/kernel/include/vx_intrinsics.h:162|vx_join'],
      dec: 'sim/simx/decode.cpp:969', exe: ['sim/simx/wctl_unit.cpp:136|JOIN case'],
      what: 'Reads the pointer from `rs1`. If it equals the current stack size, it is a no-op. Otherwise the first visit switches to the other side and jumps back to the instruction after the SPLIT; the second visit restores the original mask and pops.',
      note: '',
    },
    {
      op: '`PRED` / `PRED.N`', enc: 'funct3 5; `.N` = rd nonzero', intr: ['sw/kernel/include/vx_intrinsics.h:132|vx_pred', 'sw/kernel/include/vx_intrinsics.h:137|vx_pred_n'],
      dec: 'sim/simx/decode.cpp:982', exe: ['sim/simx/wctl_unit.cpp:192|PRED case', 'sim/simx/wctl_unit.cpp:42|next_tmask (PRED part)'],
      what: 'Narrows the mask to threads whose predicate holds. If none holds, installs the restore mask from `rs2`. No stack involved.',
      note: '',
    },
    {
      op: '`BAR` (sync)', enc: 'funct3 4', intr: ['sw/kernel/include/vx_intrinsics.h:167|vx_barrier'],
      dec: 'sim/simx/decode.cpp:974', exe: ['sim/simx/wctl_unit.cpp:159|BAR case', 'sim/simx/core.cpp:1500|Core::barrier_arrive', 'sim/simx/barrier_unit.cpp:70|BarrierUnit::arrive'],
      what: 'Drains the LSU, then arrives at barrier `rs1` expecting `rs2` warps. The warp stays suspended until the barrier fills; the release comes back on `bar_unlock_in`. A barrier id with bit 31 set is global.',
      note: '',
    },
    {
      op: '`BAR.ARRIVE` / `BAR.WAIT`', enc: 'funct3 6; arrive = rd nonzero', intr: ['sw/kernel/include/vx_intrinsics.h:568|vx_barrier_arrive', 'sw/kernel/include/vx_intrinsics.h:579|vx_barrier_wait', 'sw/kernel/include/vx_intrinsics.h:596|vx_barrier_expect_tx'],
      dec: 'sim/simx/decode.cpp:989', exe: ['sim/simx/wctl_unit.cpp:159|BAR case', 'sim/simx/barrier_unit.cpp:123|BarrierUnit::wait'],
      what: 'The split-phase barrier. Arrive does not stall the warp and returns the barrier\'s current phase bit; wait blocks only while the barrier is still in that phase. `expect_tx` reuses the arrive opcode with `rs2[31]` set to pre-register pending events.',
      note: '',
    },
    {
      op: '`WSYNC`', enc: 'funct3 7', intr: ['sw/kernel/include/vx_intrinsics.h:244|vx_wsync'],
      dec: 'sim/simx/decode.cpp:998', exe: ['sim/simx/wctl_unit.cpp:197|WSYNC case', 'sim/simx/sfu_unit.cpp:528|waits for prior instrs', 'sim/simx/core.cpp:1207|has_pending_instrs'],
      what: 'Holds the warp until all its earlier instructions have retired. `__vx_cta_entry` ends with `wsync` then `tmc x0`.',
      note: '',
    },
    {
      op: '`VOTE.ALL/ANY/UNI/BAL`', enc: 'funct7 1, funct3 0-3', intr: ['sw/kernel/include/vx_intrinsics.h:382|vx_vote_all', 'sw/kernel/include/vx_intrinsics.h:389|vx_vote_any', 'sw/kernel/include/vx_intrinsics.h:396|vx_vote_uni', 'sw/kernel/include/vx_intrinsics.h:403|vx_vote_ballot'],
      dec: 'sim/simx/decode.cpp:1007', exe: ['sim/simx/alu_unit.cpp:268|vote'],
      what: 'Cross-lane reductions over the **active** lanes\' predicate bits. These run in the ALU, not the SFU.',
      note: '',
    },
    {
      op: '`SHFL.UP/DOWN/BFLY/IDX`', enc: 'funct7 1, funct3 4-7', intr: ['sw/kernel/include/vx_intrinsics.h:410|vx_shfl_up', 'sw/kernel/include/vx_intrinsics.h:418|vx_shfl_down', 'sw/kernel/include/vx_intrinsics.h:436|vx_shfl_bfly', 'sw/kernel/include/vx_intrinsics.h:444|vx_shfl_idx'],
      dec: 'sim/simx/decode.cpp:1015', exe: ['sim/simx/alu_unit.cpp:292|shfl'],
      what: 'Lane shuffles inside one SIMD group of `NUM_ALU_LANES`. A masked source lane returns the reader\'s own value.',
      note: '',
    },
  ];

  // ------------------------------------------------------------------------------------------------
  // Docs versus code (where the two disagree, the page follows the code).
  // ------------------------------------------------------------------------------------------------
  D.docDiffs = [
    { topic: 'Issue rate', doc: '`microarchitecture.md` says a single warp issues per cycle.', code: 'Up to `ISSUE_WIDTH` warps issue per cycle, one per issue slice (default 1, so the docs hold at the default).', refs: ['docs/designs/microarchitecture.md:5', 'sim/simx/core.cpp:771|issue loop per slice', 'VX_config.toml:67|ISSUE_WIDTH'] },
    { topic: 'IPDOM stack location', doc: 'Listed under the Schedule stage.', code: 'In SimX the stack is a member of `warp_t` in the scheduler, but it is pushed and popped by `WctlUnit` while the SFU **executes** SPLIT and JOIN.', refs: ['docs/designs/microarchitecture.md:44', 'sim/simx/scheduler.h:79|ipdom_stack', 'sim/simx/wctl_unit.cpp:130|push'] },
    { topic: 'TMC operand', doc: '"`TMC` count: activate count threads".', code: '`rs1` is a bit **mask**, not a count.', refs: ['docs/designs/microarchitecture.md:22', 'sim/simx/wctl_unit.cpp:38|mask from rs1 bits'] },
    { topic: 'Sequencer position', doc: 'The six-stage description does not mention the sequencer or decompressor.', code: 'The sequencer is consulted at issue on the ibuffer head, i.e. behind the ibuffer, not between decode and ibuffer.', refs: ['docs/designs/microarchitecture.md:38', 'sim/simx/core.cpp:787|seq->get at issue'] },
    { topic: 'Which instructions stall a warp', doc: 'A code comment in `decode_slice` lists LSU, SFU, TCU and branches as stalling.', code: '`decode.cpp` sets `wstall` only for branches, SYS and warp-control ops. Loads, stores, ALU and FPU ops do not stall the warp.', refs: ['sim/simx/core.cpp:731|comment', 'sim/simx/decode.cpp:656|branch', 'sim/simx/decode.cpp:954|TMC', 'sim/simx/decode.cpp:680|loads and stores: no set_wstall'] },
    { topic: 'Number of stage objects', doc: '`core_partitioning.md` gives each issue slice its own scoreboard and each frontend slice its own decoder.', code: 'SimX creates one `Scoreboard`, one `Decoder` and one `Scheduler` per core and indexes them by warp id. The doc says SimX models the timing, not the structure.', refs: ['docs/designs/core_partitioning.md:186', 'sim/simx/core.cpp:137|one Decoder', 'sim/simx/core.cpp:150|one Scoreboard'] },
  ];

  // ------------------------------------------------------------------------------------------------
  // Warp lifecycle transitions.
  // ------------------------------------------------------------------------------------------------
  D.lifecycle = [
    {
      n: 1, from: 'Inactive', to: 'Ready', title: 'Activation',
      what: 'Either the CTA dispatcher launches a warp into a free slot, or a `wspawn` fires. `activate_warp` sets `PC`, `tmask`, `mscratch` and the CTA CSRs, clears the IPDOM stack and marks the warp active. A slot that has already run the startup code rewinds the PC by 20 bytes into the per-CTA dispatch window instead of re-running it. The warp is schedulable one cycle after activation.',
      refs: ['sim/simx/scheduler.cpp:111|activate_warp', 'sim/simx/scheduler.cpp:117|PC or PC - 20', 'sim/simx/scheduler.cpp:140|IPDOM cleared', 'sim/simx/scheduler.cpp:162|CTA launch in schedule_begin', 'sim/simx/scheduler.cpp:175|wspawn in schedule_begin', 'sw/kernel/src/vx_start.S:123|dispatch window'],
    },
    {
      n: 2, from: 'Ready', to: 'In flight', title: 'Pick',
      what: '`Scheduler::schedule` picks the lowest ready warp and calls `suspend`. From now on the warp is not schedulable until a `resume` lands.',
      refs: ['sim/simx/scheduler.cpp:198|schedule', 'sim/simx/scheduler.cpp:241|suspend', 'sim/simx/scheduler.cpp:271|Scheduler::suspend'],
    },
    {
      n: 3, from: 'In flight', to: 'Ready', title: 'Resume',
      what: 'Four sources: decode (non-stalling instruction), the ALU (`branch_ctl_in`), the SFU (`warp_ctl_in`) and the barrier unit (`bar_unlock_in`). All write `stalled_warps_next_`; the scheduler sees the change next cycle.',
      refs: ['sim/simx/core.cpp:734|decode', 'sim/simx/core.cpp:993|branch_ctl_in', 'sim/simx/core.cpp:997|warp_ctl_in', 'sim/simx/core.cpp:1007|bar_unlock_in', 'sim/simx/scheduler.cpp:278|Scheduler::resume'],
    },
    {
      n: 4, from: 'In flight', to: 'Inactive', title: 'Retirement',
      what: 'A TMC with an empty mask sets `exit`; `SfuUnit` sends `WarpCtl{wid, exit}`; `Core::commit` calls `setTmask` with an empty mask; the scheduler clears the warp from `active_warps_` and tells the CTA dispatcher, which frees the CTA\'s slot once its last warp is done (after a 3-cycle retirement delay).',
      refs: ['sim/simx/wctl_unit.cpp:91|exit on empty TMC', 'sim/simx/sfu_unit.cpp:569|WarpCtl sent', 'sim/simx/core.cpp:1000|exit handled', 'sim/simx/scheduler.cpp:296|empty mask deactivates', 'sim/simx/cta_dispatcher.cpp:272|warp_done'],
    },
  ];
})();
