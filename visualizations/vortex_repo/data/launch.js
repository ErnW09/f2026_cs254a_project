/* Data and the KMU launch simulator for the "Kernel launch, end to end" page.  Owner: page D.

   ======================================================================================================
   KMU MINI-SIMULATOR: RULE SET
   Every rule below was read from the SimX sources at commit 532d749 (branch `chiplet`).  The engine
   (VX.data.launch.simulate) is a cycle-by-cycle port of these rules, not a closed-form formula.
   Cycle numbers are SimPlatform cycles; the first KMU tick of a launch is cycle 0.

   EXACT (ported rule by rule)
   K1  Each KMU tick first drains every credit_in channel and decrements inflight_[core] per credit.
       {{sim/simx/kmu/kmu.cpp:109-119}}
   K2  A lane is ready when its transport is not full AND inflight_[c] < LAUNCH_CREDITS.
       {{sim/simx/kmu/kmu.cpp:131-133}}   LAUNCH_CREDITS = VX_CFG_KMU_LAUNCH_CREDITS (default 2).
       {{sim/simx/kmu/kmu.h:59}}
       The "transport not full" term is evaluated against the lane's real capacity. It never fires for
       any setting this page offers (see N1), so only the credit term ever blocks a lane.
   K3  Steering. If a cluster is locked, only cluster_core_ may be used. Otherwise scan the cores
       k = 0..N-1 from rr_ptr_ and take the first ready lane. If the target is not ready, the KMU does
       nothing this cycle; it does not try another core. {{sim/simx/kmu/kmu.cpp:134-149}}
   K4  At most one CTA leaves per cycle. next_cta() builds the request, bus_out[target].send(req, 0),
       ++inflight_[target]. {{sim/simx/kmu/kmu.cpp:150-155}}
   K5  rr_ptr_ = (target + 1) % N only when the CTA just sent left the KMU unlocked, i.e. it was the
       last CTA of its cluster (every CTA when cluster_dim is 1x1x1). Members in the middle of a locked
       cluster do not move rr_ptr_. {{sim/simx/kmu/kmu.cpp:156-159}} (lock set at {{sim/simx/kmu/kmu.cpp:171-175}})
   K6  Grid walk: intra_offset fills the cluster in X, Y, Z order, then group_origin advances by
       cluster_dim in X, Y, Z order; running_ clears after the last group. {{sim/simx/kmu/kmu.cpp:212-250}}
   L1  Control link, request direction. The lane is RegSlice(delay 1) -> core dispatcher, with a
       DelayBuffer(latency L-1) in front of it only when VX_CFG_KMU_LINK_LATENCY L > 1.
       {{sim/simx/processor.cpp:90-104}}  A RegSlice forwards one entry per tick with a 1-cycle send
       {{sim/simx/regslice.h:58-64}}; a DelayBuffer releases an entry at arrival + latency - 1 and then sends with
       a 1-cycle delay {{sim/simx/delay_buffer.h:57-63}}. Tracing the tick order and the cross-domain
       call (due next cycle, {{sim/common/simobject.h:442-452}}) gives: a CTA sent by the KMU at cycle t is
       in the dispatcher's bus_in at cycle t + L. (Derived by reading, not by running SimX.)
   L2  Control link, credit direction. Same structure back: RegSlice(1) + DelayBuffer(L-1)
       {{sim/simx/processor.cpp:105-121}}. A credit sent when the dispatcher admits at cycle a is
       drained by the KMU at its tick at cycle a + L. (Derived, as L1.)
   D1  The dispatcher holds one CTA at a time (has_cta_). Its launch buffer bus_in has capacity
       LAUNCH_CREDITS. {{sim/simx/cta_dispatcher.cpp:25}} {{sim/simx/cta_dispatcher.cpp:128-135}}
   D2  Credits return on ADMISSION: bus_in.pop() then credit_out.send(1, 0), in the same step.
       {{sim/simx/cta_dispatcher.cpp:190-193}}  Completion of the CTA is never reported.
   D3  Admission needs a free LMEM slot. stride = align(lmem_size, MEM_BLOCK_SIZE=64);
       usable_slots = min(NUM_WARPS, floor(LMEM_SIZE / stride)), at least 1 {{sim/simx/cta_dispatcher.cpp:82-104}}
       {{sim/simx/cta_dispatcher.cpp:143-145}}.  Slots are handed out round-robin from tail_slot_ and the
       tail slot must be empty (slot_rem_warps_ == 0), so a busy tail slot blocks admission even if a
       later slot is free. A cluster's first CTA needs K consecutive free slots.
       {{sim/simx/cta_dispatcher.cpp:149-176}}
   D4  A warp's retirement lands 3 cycles after the warp exits and decrements its slot's counter; the
       slot is free when all of the CTA's warps have landed. No CTA is admitted on a cycle in which a
       retirement lands. {{sim/simx/cta_dispatcher.cpp:112-121}} {{sim/simx/cta_dispatcher.cpp:133}} {{sim/simx/cta_dispatcher.cpp:272-279}}
   D5  In the step() call that admits, init_wait_ is set to 1 and decremented back to 0 at once (that call
       launches no warp), so the first warp launches on the next cycle, a + 1. When FETCH_WIDTH > 1 and the
       CTA's warp_step/block_dim differ from the dispatcher's cached shape, init_wait_ also gets FETCH_WIDTH
       more cycles. Then it launches up to one warp per launch lane
       per cycle into free warp slots (lane = wid % FETCH_WIDTH). A warp slot is free once its previous warp
       has exited. After the last warp it spends one cleanup cycle, so consecutive admissions on one core
       are at least ceil(warps / FETCH_WIDTH) + 2 cycles apart. {{sim/simx/cta_dispatcher.cpp:209-270}}
       FETCH_WIDTH = ISSUE_WIDTH & -ISSUE_WIDTH = ISSUE_WIDTH = 2^clog2(up(floor(NUM_WARPS / 16))),
       with up(x) = x if x != 0 else 1 (the generator uses floor division) {{VX_config.toml:67-71}} {{ci/gen_config.py:717-724}}
   D6  A warp picked by step() at cycle s is activated by schedule_begin at s + 1, where it is also stalled for
       that cycle; it is first schedulable at s + 2. {{sim/simx/scheduler.cpp:162-166}} {{sim/simx/scheduler.cpp:252}}
       The engine's "active window" (s + 1 up to the exit cycle) measures how long the warp counts as active
       and holds its warp slot; it does not claim the warp issues from s + 1.
   E1  Launch end: after each tick, run() stops when no core is running AND the platform has no
       undelivered packet (SimPlatform::idle()). wall_cycles = cycles at exit minus cycles at start.
       {{sim/simx/processor.cpp:358-394}} A core is "running" while it has an active warp, a CTA being
       dispatched or a CTA waiting in bus_in. {{sim/simx/scheduler.cpp:259-265}} The KMU's own running_ flag
       is NOT tested. {{sim/simx/processor.cpp:362}}
   E2  core_idle_cycles = sum over cores of (wall_cycles - cycles the core counted as busy). A core counts a
       cycle while its scheduler is running or it has instructions in flight.
       {{sim/simx/processor.cpp:388-393}} {{sim/simx/core.cpp:486-488}}

   N1  Why the "transport not full" term of K2 never fires here: the KMU sends at most one request per
       cycle per lane and a request leaves the lane's first stage within max(L-2, 0) + 1 cycles, so at most
       L-1 requests ever sit in a DelayBuffer's In channel, whose capacity is size_for(L-1) =
       (L-1 > 1 ? 2^ceil(log2(L-1)) : 0) + 2 (so 2 for L = 2).
       {{sim/simx/delay_buffer.h:48-50}} With L = 1 the first stage is a RegSlice whose In channel
       holds 0 entries when the KMU ticks. The engine still evaluates the term and counts any violation
       (result.laneFullEvents). It was 0 in a node-side sweep of 1080 configurations; the page's own
       self-test does not assert it.

   ABSTRACTED (not SimX)
   A1  CTA EXECUTION TIME. A CTA's warps do not run instructions. Each warp stays active for exactly R
       cycles after it is activated (R = "CTA run time", optionally varied per CTA). All warps of a CTA use
       the same R. There is no memory system, pipeline stall or barrier. This is the only free parameter
       that stands in for the kernel.
   A2  Anything after the last warp exits (draining the LSU, pending instructions, cache write-back) is
       zero cycles. A core is busy for the R cycles between a warp's activation and exit.
   A3  The dispatcher's per-thread index bookkeeping, startup-stub tracking (do_init) and CTA_ID CSR values
       are not modeled; they do not change timing.
   A4  Cluster members that cannot all be co-resident would deadlock a real kernel that rendezvous across
       them (the DXA multicast pattern). Here CTAs never rendezvous, so they just serialize.
   A5  One launch from a freshly built device: the dispatcher's cached warp_step/block_dim shape starts at zero
       (the constructor zeroes it, on_reset does not {{sim/simx/cta_dispatcher.cpp:73}}), so only each core's first CTA can pay
       the extra FETCH_WIDTH wait. A later launch with the same shape would not.
   A6  Cores are numbered as the KMU sees them: cluster by cluster. {{sim/simx/processor.cpp:92-95}}
   ======================================================================================================
*/
(function () {
  'use strict';
  const D = (window.VX.data.launch = window.VX.data.launch || {});

  // ---------------------------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------------------------
  const clog2 = (x) => { let n = 0; while ((1 << n) < x) n++; return n; };
  const ceilDiv = (a, b) => Math.floor((a + b - 1) / b);
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Constants taken from VX_config.toml / the sources (see the rule set above).
  D.CONST = {
    MEM_BLOCK_SIZE: 64,       // VX_config.toml:78
    LMEM_SIZE: 16384,         // default: pow(2, clog2(max(16384, banks * 2048)))  VX_config.toml:385-395
    RETIRE_LATENCY: 3,        // cta_dispatcher.cpp:278
    INIT_WAIT: 1,             // cta_dispatcher.cpp:209
  };

  /** Quantities the dispatcher derives from the configuration. */
  D.derive = function (cfg) {
    const NW = cfg.numWarps;
    const issue = Math.pow(2, clog2(Math.max(1, Math.floor(NW / 16))));   // up(x) = x if x != 0 else 1
    const fetch = issue & -issue;
    const ctaSize = cfg.warpsPerCta;
    const stride = cfg.lmemPerCta === 0 ? 0 : ceilDiv(cfg.lmemPerCta, D.CONST.MEM_BLOCK_SIZE) * D.CONST.MEM_BLOCK_SIZE;
    let usable = NW, overrun = false;
    if (stride !== 0) {
      let fit = Math.floor(cfg.lmemSize / stride);
      if (fit > NW) fit = NW;
      if (fit === 0) { fit = 1; overrun = true; }
      usable = fit;
    }
    const warpLimit = Math.max(0, Math.floor(NW / ctaSize));
    const resident = Math.min(usable, warpLimit);   // CTAs that can execute at once; admission is bounded by `usable` slots alone
    const launchCycles = ceilDiv(ctaSize, fetch);
    return { issue, fetch, ctaSize, stride, usable, overrun, warpLimit, resident, launchCycles, spacing: launchCycles + 2 };
  };

  // ---------------------------------------------------------------------------------------------
  // Grid walker: a line-by-line port of Kmu::next_cta (kmu.cpp:162-253)
  // ---------------------------------------------------------------------------------------------
  D.makeWalker = function (grid, cluster) {
    const w = {
      grid: grid.slice(), cluster: cluster.slice(),
      ctaId: 0, origin: [0, 0, 0], intra: [0, 0, 0], locked: false, core: 0,
      running: grid.every((v) => v > 0) && cluster.every((v) => v > 0),
    };
    w.next = function (coreId) {
      if (!w.running) return null;
      const i = w.intra, o = w.origin, cl = w.cluster, g = w.grid;
      const last = (i[0] + 1 === cl[0]) && (i[1] + 1 === cl[1]) && (i[2] + 1 === cl[2]);
      w.locked = !last;
      w.core = coreId;
      const req = {
        cta_id: w.ctaId,
        block_idx: [o[0] + i[0], o[1] + i[1], o[2] + i[2]],
        group_origin: o.slice(), intra_offset: i.slice(),
        first: i[0] === 0 && i[1] === 0 && i[2] === 0,
        last,
      };
      w.ctaId++;
      if (i[0] + 1 !== cl[0]) { i[0]++; }
      else {
        i[0] = 0;
        if (i[1] + 1 !== cl[1]) { i[1]++; }
        else {
          i[1] = 0;
          if (i[2] + 1 !== cl[2]) { i[2]++; }
          else {
            i[2] = 0;
            const ox = o[0] + cl[0];
            if (ox === g[0]) {
              o[0] = 0;
              const oy = o[1] + cl[1];
              if (oy === g[1]) {
                o[1] = 0;
                const oz = o[2] + cl[2];
                if (oz === g[2]) { o[2] = 0; w.running = false; } else { o[2] = oz; }
              } else { o[1] = oy; }
            } else { o[0] = ox; }
          }
        }
      }
      return req;
    };
    return w;
  };

  /** CTA emission order with every lane always ready (what the grid-walk widget shows). */
  D.walkSequence = function (grid, cluster, numCores) {
    const w = D.makeWalker(grid, cluster);
    let rr = 0;
    const out = [];
    let guard = 0;
    while (w.running && guard++ < 100000) {
      const target = w.locked ? w.core : rr;
      const stateBefore = { locked: w.locked, rr };
      const req = w.next(target);
      if (!req) break;
      req.core = target;
      req.lockedBefore = stateBefore.locked;
      req.rrBefore = stateBefore.rr;
      if (!w.locked) rr = (target + 1) % numCores;
      req.rrAfter = rr;
      req.lockedAfter = w.locked;
      out.push(req);
    }
    return out;
  };

  // ---------------------------------------------------------------------------------------------
  // The simulator
  // ---------------------------------------------------------------------------------------------
  D.DEFAULTS = {
    nCtas: 32, clusters: 2, coresPerCluster: 2, numWarps: 4, warpsPerCta: 4, lmemPerCta: 0,
    lmemSize: 16384, credits: 2, linkLatency: 1, runTime: 100, imbalance: 'none', clusterSize: 1, seed: 7,
    maxCycles: 200000,
  };

  function normalize(c0) {
    const c = Object.assign({}, D.DEFAULTS, c0);
    c.numWarps = Math.max(1, c.numWarps | 0);
    c.warpsPerCta = Math.min(c.numWarps, Math.max(1, c.warpsPerCta | 0));
    c.credits = Math.max(1, c.credits | 0);
    c.linkLatency = Math.max(1, c.linkLatency | 0);
    c.clusterSize = Math.max(1, c.clusterSize | 0);
    c.clusters = Math.max(1, c.clusters | 0);
    c.coresPerCluster = Math.max(1, c.coresPerCluster | 0);
    c.runTime = Math.max(1, c.runTime | 0);
    // the runtime rejects a grid that is not a whole number of clusters (queue.cpp:329)
    c.nCtas = Math.max(c.clusterSize, Math.floor(Math.max(1, c.nCtas | 0) / c.clusterSize) * c.clusterSize);
    return c;
  }
  D.normalize = normalize;

  /** Per-CTA run times for the chosen imbalance pattern. */
  function runTimes(cfg) {
    const n = cfg.nCtas, R = cfg.runTime, out = new Array(n);
    const rnd = mulberry32(cfg.seed);
    for (let i = 0; i < n; i++) {
      let r = R;
      if (cfg.imbalance === 'alternate') r = (i % 4 === 3) ? R * 4 : R;
      else if (cfg.imbalance === 'ramp') r = R * (1 + 2 * (n > 1 ? i / (n - 1) : 0));
      else if (cfg.imbalance === 'random') r = R * (0.5 + 1.5 * rnd());
      out[i] = Math.max(1, Math.round(r));
    }
    return out;
  }

  function makeCore(id, cfg, dv) {
    const NW = cfg.numWarps;
    return {
      id,
      busIn: [], pending: [], credPending: [],
      hasCta: false, ctaDone: false, curSlot: 0, curRec: null, ctaSize: 0, rank: 0,
      ctaWids: new Set(), laneRr: 0, initWait: 0, shapeSet: false,
      slotRem: new Array(NW).fill(0), slotOwner: new Array(NW).fill(null), tail: 0,
      retiring: [], widToSlot: new Array(NW).fill(-1),
      wLaunch: new Array(NW).fill(Infinity), wExit: new Array(NW).fill(-1), exits: [],
      busy: 0, busySegs: [], runStart: -1, activeWarps: 0,
      sends: [],     // send cycles still inside the link's first stage (for the lane-full check)
    };
  }

  /** Port of CtaDispatcher::step (cta_dispatcher.cpp:106-270). Returns the warps launched this cycle. */
  function dispatcherStep(core, c, cfg, dv, stats) {
    const NW = cfg.numWarps, FW = dv.fetch;
    // retirements that land this cycle (lines 112-121)
    let retireWrite = false;
    for (let i = 0; i < core.retiring.length;) {
      const r = core.retiring[i];
      if (r.land > c) { i++; continue; }
      core.slotRem[r.slot]--;
      if (core.slotRem[r.slot] === 0 && core.slotOwner[r.slot]) {
        core.slotOwner[r.slot].freeT = c;
        core.slotOwner[r.slot] = null;
      }
      retireWrite = retireWrite || (r.land === c);
      core.retiring.splice(i, 1);
    }
    if (core.ctaDone) { core.ctaDone = false; core.hasCta = false; core.curRec && (core.curRec.cleanupT = c); return 0; }
    if (!core.hasCta) {
      if (core.busIn.length === 0 || retireWrite) return 0;
      const rec = core.busIn[0];
      const stride = dv.stride;
      const maxSlots = dv.usable;
      if (core.tail >= maxSlots) core.tail = 0;
      let base = core.tail;
      let k = 1;
      if (rec.first) {
        k = cfg.clusterSize;
        if (base + k > maxSlots) base = 0;
        if (k > maxSlots) k = maxSlots;
        for (let i = 0; i < k; i++) if (core.slotRem[base + i] !== 0) { stats.slotBlocked++; return 0; }
      } else if (core.slotRem[base] !== 0) { stats.slotBlocked++; return 0; }

      core.busIn.shift();                         // bus_in.pop()
      stats.reqOut--;
      rec.admitT = c;
      rec.creditT = c + cfg.linkLatency;          // credit_out.send(1, 0) -> KMU drains it at a + L
      stats.credOut++;
      stats.coreOf[rec.core].credPending.push(rec.creditT);

      core.curRec = rec;
      core.ctaSize = dv.ctaSize;
      core.rank = 0;
      core.ctaWids = new Set();
      core.curSlot = base;
      rec.slot = base;
      core.slotRem[base] = core.ctaSize;
      core.slotOwner[base] = rec;
      core.tail = (base + 1) % maxSlots;
      core.hasCta = true;
      core.initWait = D.CONST.INIT_WAIT;
      if (FW > 1 && !core.shapeSet) { core.initWait += FW; }
      core.shapeSet = true;
    }
    if (core.initWait !== 0) { core.initWait--; return 0; }

    let count = 0;
    const rec = core.curRec;
    for (let o = 0; o < FW && !core.ctaDone; ++o) {
      const lane = (core.laneRr + o) % FW;
      let free = -1;
      for (let wid = lane; wid < NW; wid += FW) {
        const busy = core.wLaunch[wid] < c && c <= core.wExit[wid];
        if (!busy && !core.ctaWids.has(wid)) { free = wid; break; }
      }
      if (free < 0) continue;
      // next_warp (lines 298-357)
      core.rank++;
      if (core.rank >= core.ctaSize) core.ctaDone = true;
      const f = c + 1 + rec.runTime;               // warp exits R cycles after activation (A1)
      core.wLaunch[free] = c;
      core.wExit[free] = f;
      core.widToSlot[free] = core.curSlot;
      core.ctaWids.add(free);
      core.exits.push({ f, wid: free });
      if (rec.firstLaunch < 0) rec.firstLaunch = c;
      rec.lastLaunch = c;
      rec.exitT = Math.max(rec.exitT, f);
      count++;
    }
    core.laneRr = (core.laneRr + count) % FW;
    return count;
  }

  /**
   * Run one launch. Returns a result object:
   *   ctas[i]   {id, core, sendT, arriveT, admitT, creditT, firstLaunch, lastLaunch, exitT, freeT, slot, runTime, first, last, blockIdx}
   *   kmu       {act: Int16Array (target core, -1 blocked, -2 idle), rrAfter: Int16Array}
   *   cores[c]  {busy, busySegs, startIdle, gapIdle, tailIdle, ctas:[...]}
   *   wall, idle, finished, dv, cfg, laneFullEvents, prematureExit, blockedCycles
   */
  D.simulate = function (cfg0) {
    const cfg = normalize(cfg0);
    const dv = D.derive(cfg);
    const NC = cfg.clusters * cfg.coresPerCluster;
    const L = cfg.linkLatency, C = cfg.credits;
    const R = runTimes(cfg);
    const walker = D.makeWalker([cfg.nCtas, 1, 1], [cfg.clusterSize, 1, 1]);
    const cores = [];
    for (let i = 0; i < NC; i++) cores.push(makeCore(i, cfg, dv));
    const inflight = new Array(NC).fill(0);
    let rr = 0;
    const stats = { reqOut: 0, credOut: 0, slotBlocked: 0, coreOf: cores };
    const ctas = [];
    const act = [], rrAfter = [];
    let laneFullEvents = 0, blockedCycles = 0, idleCycles = 0;
    const extra = L - 1;
    const laneCap = L > 1 ? ((extra > 1 ? (1 << clog2(extra)) : 0) + 2) : 2;   // DelayBuffer::size_for / default channel
    let wall = -1, finished = false, prematureExit = false;

    for (let c = 0; c < cfg.maxCycles; c++) {
      // deliveries that land at the start of this cycle
      for (const core of cores) {
        while (core.pending.length && core.pending[0].arriveT === c) core.busIn.push(core.pending.shift());
      }
      // ---- KMU tick (kmu.cpp:109-160)
      for (let k = 0; k < NC; k++) {
        const cp = cores[k].credPending;
        while (cp.length && cp[0] === c) { cp.shift(); inflight[k]--; stats.credOut--; }
      }
      let a = -2;
      if (walker.running) {
        const laneFull = (k) => {
          if (L === 1) return false;
          const s = cores[k].sends;
          while (s.length && s[0] < c - extra + 1) s.shift();       // left the DelayBuffer at s + extra - 1
          const occ = s.filter((t) => t < c).length;
          const full = occ >= laneCap;
          if (full) laneFullEvents++;
          return full;
        };
        const ready = (k) => !laneFull(k) && inflight[k] < C;
        let target = NC;
        if (walker.locked) { if (ready(walker.core)) target = walker.core; }
        else {
          for (let k = 0; k < NC; k++) {
            const k2 = (rr + k) % NC;
            if (ready(k2)) { target = k2; break; }
          }
        }
        if (target === NC) { a = -1; blockedCycles++; }
        else {
          const req = walker.next(target);
          const rec = {
            id: req.cta_id, core: target, blockIdx: req.block_idx, first: req.first, last: req.last,
            sendT: c, arriveT: c + L, admitT: -1, creditT: -1, firstLaunch: -1, lastLaunch: -1, exitT: -1, freeT: -1,
            cleanupT: -1, slot: -1, runTime: R[req.cta_id],
          };
          ctas.push(rec);
          cores[target].pending.push(rec);
          cores[target].sends.push(c);
          inflight[target]++;
          stats.reqOut++;
          if (!walker.locked) rr = (target + 1) % NC;
          a = target;
        }
      }
      act.push(a); rrAfter.push(rr);

      // ---- cores
      for (const core of cores) {
        core.exits.sort((x, y) => x.f - y.f);
        while (core.exits.length && core.exits[0].f <= c) {
          const e = core.exits.shift();
          if (core.widToSlot[e.wid] >= 0) core.retiring.push({ slot: core.widToSlot[e.wid], land: c + D.CONST.RETIRE_LATENCY });
          core.widToSlot[e.wid] = -1;
        }
        const n = dispatcherStep(core, c, cfg, dv, stats);
        let active = 0;
        for (let w = 0; w < cfg.numWarps; w++) if (core.wLaunch[w] + 1 <= c && c < core.wExit[w]) active++;
        core.activeWarps = active;
        const running = active > 0 || n > 0 || core.hasCta || core.busIn.length > 0;
        if (running) {
          core.busy++;
          if (core.runStart < 0) core.runStart = c;
        } else if (core.runStart >= 0) {
          core.busySegs.push([core.runStart, c]);
          core.runStart = -1;
        }
      }
      // ---- done test (processor.cpp:358-386)
      let anyCoreRunning = false;
      for (const co of cores) if (co.runStart >= 0) anyCoreRunning = true;
      if (!anyCoreRunning && stats.reqOut === 0 && stats.credOut === 0) {
        wall = c + 1; finished = true;
        if (walker.running) prematureExit = true;
        break;
      }
    }
    if (!finished) wall = cfg.maxCycles;
    for (const core of cores) {
      if (core.runStart >= 0) { core.busySegs.push([core.runStart, wall]); core.runStart = -1; }
    }
    // per-core idle split
    const out = [];
    for (const core of cores) {
      const segs = core.busySegs;
      const first = segs.length ? segs[0][0] : wall;
      const lastEnd = segs.length ? segs[segs.length - 1][1] : wall;
      const busy = segs.reduce((s, g) => s + (g[1] - g[0]), 0);
      out.push({
        id: core.id, busy, busySegs: segs,
        startIdle: first, tailIdle: Math.max(0, wall - lastEnd),
        gapIdle: Math.max(0, wall - busy - first - Math.max(0, wall - lastEnd)),
        idle: Math.max(0, wall - busy),
      });
      idleCycles += Math.max(0, wall - busy);
    }
    // a CTA still waiting for its last retirement when run() exits keeps the architectural landing time
    ctas.forEach((r) => { if (r.freeT < 0 && r.exitT >= 0) r.freeT = r.exitT + D.CONST.RETIRE_LATENCY; });
    const byCore = out.map(() => []);
    ctas.forEach((r) => byCore[r.core].push(r));
    out.forEach((o, i) => { o.ctas = byCore[i]; });
    return {
      cfg, dv, NC, wall, idle: idleCycles, finished, ctas, cores: out,
      kmu: { act: Int16Array.from(act), rrAfter: Int16Array.from(rrAfter) },
      laneFullEvents, prematureExit, blockedCycles, slotBlocked: stats.slotBlocked,
      firstWarp: ctas.length ? Math.min.apply(null, ctas.map((r) => r.firstLaunch).filter((x) => x >= 0)) : 0,
      lastSend: ctas.length ? ctas[ctas.length - 1].sendT : 0,
    };
  };

  /** What each core looks like at the end of cycle c (for the live panel). */
  D.stateAt = function (res, c) {
    const cfg = res.cfg;
    const rows = res.cores.map((core) => {
      let inflight = 0, onLink = 0, buffered = 0, resident = 0, executing = 0;
      let disp = 'idle';
      for (const r of core.ctas) {
        if (r.sendT <= c && (r.creditT < 0 || r.creditT > c)) inflight++;
        if (r.sendT <= c && c < r.arriveT) onLink++;
        else if (r.arriveT <= c && (r.admitT < 0 || r.admitT > c)) buffered++;
        if (r.admitT >= 0 && r.admitT <= c && (r.freeT < 0 || c < r.freeT)) resident++;
        if (r.firstLaunch >= 0 && r.firstLaunch + 1 <= c && c < r.exitT) {
          executing += 1;
        }
        if (r.admitT === c) disp = 'admit CTA ' + r.id;
        else if (r.admitT >= 0 && r.admitT < c && c <= r.lastLaunch) disp = 'launching warps of CTA ' + r.id;
        else if (r.lastLaunch >= 0 && c === r.lastLaunch + 1) disp = 'cleanup';
      }
      if (disp === 'idle' && buffered > 0) disp = 'waiting (slot or warps busy)';
      return { id: core.id, inflight, onLink, buffered, resident, executing, disp };
    });
    let kmu;
    if (c >= res.kmu.act.length) kmu = { text: 'KMU finished', kind: 'idle' };
    else {
      const t = res.kmu.act[c];
      const rrPrev = c > 0 ? res.kmu.rrAfter[c - 1] : 0, rrNow = res.kmu.rrAfter[c];
      if (t >= 0) {
        const r = res.ctas.find((x) => x.sendT === c);
        kmu = { kind: 'send', target: t, rrPrev, rrNow, cta: r ? r.id : -1 };
      } else if (t === -1) kmu = { kind: 'blocked', rrPrev, rrNow };
      else kmu = { kind: 'idle', rrPrev, rrNow };
    }
    return { rows, kmu, cfg };
  };

  // ---------------------------------------------------------------------------------------------
  // Presets for the simulator page
  // ---------------------------------------------------------------------------------------------
  D.PRESETS = [
    { id: 'stock', label: 'Stock Vortex', note: 'L = 1, 2 credits, whole-core CTAs: the launch bus as shipped.',
      cfg: { linkLatency: 1, credits: 2, runTime: 100, warpsPerCta: 4, clusterSize: 1, imbalance: 'none', lmemPerCta: 0 } },
    { id: 'slow', label: 'Slow link, short CTAs', note: 'Link latency 40 and 2 credits: a credit takes 2L = 80 cycles to come back, longer than the two CTAs it covers take to run, so cores wait.',
      cfg: { linkLatency: 40, credits: 2, runTime: 20, warpsPerCta: 4, clusterSize: 1, imbalance: 'none', lmemPerCta: 0 } },
    { id: 'deep', label: 'Deeper buffer', note: 'Same link, 8 credits: each core can hold 8 CTAs in its launch buffer. The mid-run stalls go away; the L cycles at the start and end of the launch remain.',
      cfg: { linkLatency: 40, credits: 8, runTime: 20, warpsPerCta: 4, clusterSize: 1, imbalance: 'none', lmemPerCta: 0 } },
    { id: 'onewarp', label: 'One-warp CTAs', note: 'Four CTAs fit on a core at once (decision D6 sensitivity point); the dispatcher admits one every 3 cycles.',
      cfg: { linkLatency: 1, credits: 2, runTime: 100, warpsPerCta: 1, clusterSize: 1, imbalance: 'none', lmemPerCta: 0 } },
    { id: 'lmem', label: 'LMEM-limited', note: 'One-warp CTAs that each need 8 KB of local memory: only 2 slots fit in 16 KB, so two warp slots sit empty.',
      cfg: { linkLatency: 1, credits: 2, runTime: 100, warpsPerCta: 1, clusterSize: 1, imbalance: 'none', lmemPerCta: 8192 } },
    { id: 'imbalance', label: 'Imbalance', note: 'Every fourth CTA runs 4x longer. Credits let the KMU skip a busy core, but a CTA already sent stays put.',
      cfg: { linkLatency: 1, credits: 2, runTime: 60, warpsPerCta: 4, clusterSize: 1, imbalance: 'alternate', lmemPerCta: 0 } },
  ];

  // ---------------------------------------------------------------------------------------------
  // kmu_req_t anatomy (kmu.h:23-39). Bytes are the sum of the field widths, as in decision D3.
  // ---------------------------------------------------------------------------------------------
  D.FIELDS = [
    { name: 'PC', type: 'uint64_t', bytes: 8, kind: 'kernel', set: 'STARTUP_ADDR0/1', line: 24, what: 'Program image base: where every warp starts (`__vx_cta_entry`).' },
    { name: 'entry', type: 'uint64_t', bytes: 8, kind: 'kernel', set: 'KERNEL_ENTRY0/1', line: 25, what: 'The selected kernel function; read by the warp through `VX_CSR_CTA_ENTRY`.' },
    { name: 'param', type: 'uint64_t', bytes: 8, kind: 'kernel', set: 'STARTUP_ARG0/1', line: 26, what: 'Address of the kernel-argument block; reaches the kernel as `MSCRATCH`.' },
    { name: 'cta_id', type: 'uint32_t', bytes: 4, kind: 'cta', set: 'KMU counter', line: 27, what: 'Running count of CTAs sent in this launch (0, 1, 2, ...).' },
    { name: 'block_idx[3]', type: 'uint32_t[3]', bytes: 12, kind: 'cta', set: 'KMU grid walk', line: 28, what: '`blockIdx` x, y, z: `group_origin + intra_offset`.' },
    { name: 'block_dim[3]', type: 'uint32_t[3]', bytes: 12, kind: 'kernel', set: 'BLOCK_DIM_X/Y/Z', line: 29, what: 'Threads per CTA along each axis.' },
    { name: 'grid_dim[3]', type: 'uint32_t[3]', bytes: 12, kind: 'kernel', set: 'GRID_DIM_X/Y/Z', line: 30, what: 'CTAs per launch along each axis.' },
    { name: 'lmem_size', type: 'uint32_t', bytes: 4, kind: 'kernel', set: 'LMEM_SIZE', line: 31, what: 'Local memory per CTA; sets the slot stride at the dispatcher.' },
    { name: 'block_size', type: 'uint32_t', bytes: 4, kind: 'kernel', set: 'BLOCK_SIZE', line: 32, what: 'Threads per CTA; the dispatcher turns it into warps.' },
    { name: 'warp_step[3]', type: 'uint32_t[3]', bytes: 12, kind: 'kernel', set: 'WARP_STEP_X/Y/Z', line: 33, what: 'How the thread index advances from one warp of a CTA to the next.' },
    { name: 'cluster_dim[3]', type: 'uint32_t[3]', bytes: 12, kind: 'kernel', set: 'CLUSTER_DIM_X/Y/Z', line: 34, what: 'CTAs that must land on one core together.' },
    { name: 'is_first_of_cluster', type: 'bool', bytes: 1, kind: 'cta', set: 'KMU grid walk', line: 35, what: 'True for the first member of a cluster; tells the dispatcher to reserve a slot window.' },
    { name: 'ctx_id', type: 'uint8_t', bytes: 1, kind: 'kernel', set: 'bumped by `start()`', line: 38, what: 'Launch identity, so two launches of the same kernel are distinct contexts.' },
  ];

  // ---------------------------------------------------------------------------------------------
  // End-to-end stepper. `nodes` and `edges` are ids in the path diagram on the page.
  // ---------------------------------------------------------------------------------------------
  D.STEPS = [
    {
      title: 'The host enqueues a launch', tag: 'host', layer: 'app', nodes: ['host'], edges: [],
      body: 'The application fills a `vx_launch_info_t` (kernel handle, argument blob, `grid_dim`, `block_dim`, optional `cluster_dim`, `lmem_size`) and calls `vx_enqueue_launch` on a queue. In `sgemm` the block size comes from `vx_device_max_occupancy_grid`, which sizes one block to fill a core (`NUM_THREADS × NUM_WARPS`).',
      refs: ['tests/regression/sgemm/main.cpp:85|block sizing', 'tests/regression/sgemm/main.cpp:129|sgemm call', 'sw/runtime/include/vortex2.h:349', 'sw/runtime/common/runtime_helpers.cpp:20|max_occupancy_grid'],
    },
    {
      title: '`Queue::enqueue_launch` checks the launch', tag: 'runtime', layer: 'runtime', nodes: ['queue'], edges: ['e-host-queue'],
      body: 'Before anything is queued the runtime rejects launches the hardware cannot take. Each grid axis must be a whole multiple of the cluster shape. A block may not exceed `NUM_THREADS × NUM_WARPS` threads. `lmem_size` may not exceed the core\'s local memory. The args blob is copied by value so the caller can reuse it. The work is captured in a lambda and pushed on the queue\'s FIFO; the call returns, and the queue\'s single worker thread runs the lambda later, in order.',
      refs: ['sw/runtime/common/queue.cpp:329|grid % cluster', 'sw/runtime/common/queue.cpp:360|block size', 'sw/runtime/common/queue.cpp:364|lmem', 'sw/runtime/common/queue.cpp:372|work lambda', 'sw/runtime/common/queue.cpp:153|push on the FIFO', 'sw/runtime/common/queue.cpp:98|worker runs it'],
    },
    {
      title: 'On the worker thread, the lambda derives the descriptor and writes 20 DCRs', tag: 'runtime', layer: 'runtime', nodes: ['ring'], edges: ['e-queue-ring'],
      body: 'The lambda computes `block_size` and `warp_step` (how the thread index steps between the warps of one CTA), stages the args blob in device scratch, then writes the KMU [[launch-dcr|descriptor registers]] one by one: 6 for PCs and args, 3 + 3 for block and grid dims, `lmem_size`, `block_size`, 3 for `warp_step`, 3 for `cluster_dim`. Each write is a CP ring command (`CMD_DCR_WRITE`) followed by a doorbell and a poll of the sequence number. The batch path packs the same list into one `CMD_LAUNCH_QMD` instead.',
      refs: ['sw/runtime/common/queue.cpp:404-410|warp_step', 'sw/runtime/common/queue.cpp:452-477|DCR writes', 'sw/runtime/common/device.cpp:832|cp_submit_dcr_write', 'sw/runtime/common/device.cpp:689|ring + doorbell + poll'],
    },
    {
      title: 'The simulated command processor replays them into SimX', tag: 'simx', layer: 'control', nodes: ['cp'], edges: ['e-ring-cp'],
      body: 'In the SimX driver backend the [[cp]] is a software model in the host process. Its engine decodes `OP_DCR_WRITE` and calls the `vortex_dcr_write` hook, which waits for any previous `run()` to finish and calls `Processor::dcr_write`. The simx backend drives the CP by ticking it up to 256 times around each MMIO access.',
      refs: ['sw/runtime/simx/vortex.cpp:75-79|cp_reg_write', 'sim/common/cmd_processor.cpp:496-502|OP_DCR_WRITE', 'sw/runtime/simx/vortex.cpp:196-202|dcr hook'],
    },
    {
      title: '`ProcessorImpl::dcr_write` routes KMU registers to the KMU only', tag: 'simx', layer: 'control', nodes: ['dcrw'], edges: ['e-cp-dcrw'],
      body: 'Addresses in the KMU state range are not broadcast to the cores. They go to `Kmu::dcr_write`, which just stores each value in a member (`PC_`, `grid_dim_`, `block_size_`, ...). Nothing is walked yet.',
      refs: ['sim/simx/processor.cpp:504-509|route', 'sim/simx/kmu/kmu.cpp:65|Kmu::dcr_write'],
    },
    {
      title: '`CMD_LAUNCH` starts `ProcessorImpl::run()` on a thread', tag: 'simx', layer: 'control', nodes: ['start'], edges: ['e-dcrw-start'],
      body: 'The launch command puts the CP\'s launch FSM into `PulseStart`. It calls `vortex_start`, which starts `processor_.run()` with `std::async`. The FSM then waits for the processor to be busy, then for it to stop being busy. `run()` resets the launch state, calls `Kmu::start()` and enters the tick loop. `start()` bumps `ctx_id_`, and only if `block_size_`, `grid_dim_` and `cluster_dim_` are all non-zero does it zero the walk counters and wake the KMU.',
      refs: ['sim/common/cmd_processor.cpp:404-419|launch FSM', 'sw/runtime/simx/vortex.cpp:210-212|async run', 'sim/simx/processor.cpp:334-337|run() start', 'sim/simx/kmu/kmu.cpp:91-107|Kmu::start'],
    },
    {
      title: 'Every cycle the KMU picks a ready core', tag: 'kmu', layer: 'control', nodes: ['ktick'], edges: ['e-start-ktick'],
      body: 'A [[launch-credit|credit]] is returned for each CTA a core has admitted; the KMU first applies those. It then scans cores from [[rr-ptr|rr_ptr_]] for the first one whose lane has room and whose in-flight count is below `LAUNCH_CREDITS`. If none is ready, it waits. If one is, it builds the next request, sends it with no delay, and counts one more in-flight CTA. Only the last CTA of a cluster moves `rr_ptr_`. At most one CTA leaves per cycle.',
      refs: ['sim/simx/kmu/kmu.cpp:109-119|credits in', 'sim/simx/kmu/kmu.cpp:131-133|readiness', 'sim/simx/kmu/kmu.cpp:140-146|rr scan', 'sim/simx/kmu/kmu.cpp:154-159|send + rr advance'],
      rtl: ['hw/rtl/VX_kmu.sv:16'],
    },
    {
      title: '`next_cta` walks the grid', tag: 'kmu', layer: 'control', nodes: ['ktick'], edges: [],
      body: 'The request is filled from the latched descriptor plus the walk state. [[grid-walk|The walk]] is a nested counter: `intra_offset` fills one CTA cluster first, then `group_origin` steps to the next cluster in X, Y, Z order. The first member of a cluster locks the KMU to that core until the cluster\'s last member has been sent.',
      refs: ['sim/simx/kmu/kmu.cpp:171-175|cluster lock', 'sim/simx/kmu/kmu.cpp:178-208|fill request', 'sim/simx/kmu/kmu.cpp:212-250|advance counters'],
    },
    {
      title: 'The request crosses the control link', tag: 'link', layer: 'control', nodes: ['lane'], edges: ['e-ktick-lane'],
      body: 'Each core has its own lane: a `RegSlice` with a 1-cycle delay in front of the core\'s dispatcher, plus a `DelayBuffer` of `VX_CFG_KMU_LINK_LATENCY − 1` cycles when that setting is above 1. A CTA sent at cycle `t` is in the dispatcher\'s `bus_in` at `t + L`. The lane carries one request per cycle and is never the bottleneck; credits are.',
      refs: ['sim/simx/processor.cpp:92-104|lane wiring', 'sim/simx/regslice.h:58-68|RegSlice::on_tick', 'sim/simx/delay_buffer.h:57-63|DelayBuffer::on_tick', 'VX_config.toml:377|KMU_LINK_LATENCY'],
      rtl: ['hw/rtl/Vortex.sv:275|device-level kmu_arb'],
    },
    {
      title: 'The core\'s dispatcher admits the CTA and returns the credit', tag: 'dispatcher', layer: 'control', nodes: ['disp'], edges: ['e-lane-disp', 'e-credit'],
      body: 'The [[cta-dispatcher|dispatcher]] works on one CTA at a time. It needs the next [[lmem-slot|LMEM slot]] in its ring to be empty (or a window of K slots for a cluster\'s first CTA), and no warp retirement landing this cycle. It then pops `bus_in`, claims the slot, and sends one credit back. That credit crosses the same link in reverse, so the KMU sees it `L` cycles later.',
      refs: ['sim/simx/cta_dispatcher.cpp:133-176|admission test', 'sim/simx/cta_dispatcher.cpp:190-193|pop + credit', 'sim/simx/cta_dispatcher.cpp:25|bus_in capacity', 'sim/simx/processor.cpp:105-121|credit path'],
      rtl: ['hw/rtl/core/VX_cta_dispatch.sv'],
    },
    {
      title: 'Warps are launched, one per lane per cycle', tag: 'dispatcher', layer: 'control', nodes: ['disp', 'sched'], edges: ['e-disp-sched'],
      body: 'The cycle after admission, `step()` launches up to one warp per launch lane into free warp slots (lane = `wid % FETCH_WIDTH`). Each warp record carries the CTA\'s PC, `entry`, `block_idx`, `lmem_addr`, rank and thread index. The `Scheduler` copies it into the warp\'s CTA CSRs and marks the warp active on the next cycle (it is first schedulable a cycle later). Then the dispatcher spends one cleanup cycle before it can admit another CTA.',
      refs: ['sim/simx/cta_dispatcher.cpp:206-209|accept', 'sim/simx/cta_dispatcher.cpp:234-267|warp launch loop', 'sim/simx/scheduler.cpp:111-146|activate_warp', 'sim/simx/scheduler.cpp:162-166|schedule_begin'],
    },
    {
      title: 'The warp runs `__vx_cta_entry`, then the kernel', tag: 'kernel', layer: 'kernel', nodes: ['kern'], edges: ['e-sched-kern'],
      body: 'Every warp of every CTA starts at the same [[startup-pc|startup PC]]. `__vx_cta_entry` sets up the stack and thread pointer, then reads the kernel address from `VX_CSR_CTA_ENTRY` and the argument pointer from `MSCRATCH` and calls the kernel. Inside the kernel `blockIdx.x` is just a CSR read, answered from the warp\'s CTA CSRs. A warp slot reused for a later CTA rewinds its PC by 20 bytes to skip the one-time prologue.',
      refs: ['sw/kernel/src/vx_start.S:67|__vx_cta_entry', 'sw/kernel/src/vx_start.S:123-129|per-CTA window', 'sw/kernel/include/vx_spawn2.h:50|blockIdx.x', 'sim/simx/csr_unit.cpp:112|CSR read', 'sim/simx/scheduler.cpp:117|PC rewind'],
    },
    {
      title: 'The warp retires; the CTA frees its slot', tag: 'dispatcher', layer: 'control', nodes: ['exit'], edges: ['e-kern-exit'],
      body: 'When the kernel returns, the warp waits for its instructions to drain and executes `tmc x0`. That empties its thread mask, so the scheduler deactivates the warp and tells the dispatcher. The retirement reaches the slot table 3 cycles later and decrements the CTA\'s warp count. When the last warp has landed the slot is free for a new CTA. Nothing tells the KMU: the credit was already returned at admission.',
      refs: ['sw/kernel/src/vx_start.S:132-134|wsync; tmc x0', 'sim/simx/scheduler.cpp:289-309|setTmask', 'sim/simx/cta_dispatcher.cpp:272-279|warp_done', 'sim/simx/cta_dispatcher.cpp:112-121|retire lands'],
    },
    {
      title: '`run()` polls until nothing is running', tag: 'simx', layer: 'control', nodes: ['loop'], edges: ['e-exit-loop'],
      body: 'After every tick `run()` asks each cluster `running()` and the platform `idle()`. A cluster is running while any core has an active warp, a CTA in its dispatcher or launch buffer, or instructions in flight. `idle()` is false while any packet sits in a channel, including a launch request or a credit still crossing the link. The launch is over on the first tick where both say "quiet".',
      refs: ['sim/simx/processor.cpp:358-386|poll loop', 'sim/simx/scheduler.cpp:259-265|Scheduler::running', 'sim/simx/core.cpp:1192-1195|Core::running', 'sim/common/simobject.h:260-262|idle()'],
    },
    {
      title: 'The launch line is printed and `run()` returns', tag: 'simx', layer: 'control', nodes: ['ret'], edges: ['e-loop-ret'],
      body: '`run()` prints the `LAUNCH:` line, with wall-clock cycles and the sum of per-core idle cycles. The stock `MCYCLE`-based counter leaves out cycles when a core had no work, so it cannot see launch overhead. The study added this line for that reason.',
      refs: ['sim/simx/processor.cpp:388-396|LAUNCH line', 'sim/simx/core.cpp:486-488|core cycle counter'],
    },
    {
      title: 'The CP retires the launch and the host unblocks', tag: 'runtime', layer: 'runtime', nodes: ['cpwait', 'hostret'], edges: ['e-ret-cpwait', 'e-cpwait-hostret'],
      body: 'The async `run()` future becomes ready, so `vortex_busy` goes false. The CP\'s launch FSM returns to `Idle`, the engine retires the command and the sequence number advances. The host\'s poll in `cp_submit_launch` sees it, drains the console ring and returns. Back in the runtime, the worker marks the launch\'s completion event complete. `sgemm` does not wait on that event directly: it waits on the read event, which was enqueued with the launch event as a dependency.',
      refs: ['sw/runtime/simx/vortex.cpp:213-216|vortex_busy', 'sim/common/cmd_processor.cpp:416-419|WaitDrain', 'sim/common/cmd_processor.cpp:584-589|WaitDone', 'sw/runtime/common/device.cpp:867-894|cp_submit_launch', 'sw/runtime/common/queue.cpp:110|event complete', 'tests/regression/sgemm/main.cpp:130|read depends on launch', 'tests/regression/sgemm/main.cpp:132|host waits'],
    },
  ];

  // Conditions for the "what keeps run() looping" checklist (processor.cpp:358-386).
  D.BUSY_CONDITIONS = [
    { id: 'warp', label: 'A warp is active on some core', keeps: 'cluster->running()', cite: 'sim/simx/scheduler.cpp:260|active_warps_.any()' },
    { id: 'fire', label: 'The dispatcher launched a warp last cycle (`cta_fire_cnt_`)', keeps: 'cluster->running()', cite: 'sim/simx/scheduler.cpp:260' },
    { id: 'disp', label: 'A CTA is being dispatched, or waits in a core\'s `bus_in`', keeps: 'cluster->running()', cite: 'sim/simx/cta_dispatcher.h:79-81|CtaDispatcher::running' },
    { id: 'lsu', label: 'A core still has instructions in flight or stores not yet sent', keeps: 'cluster->running()', cite: 'sim/simx/core.cpp:1194' },
    { id: 'pkt', label: 'Any packet is in a channel (launch request, credit, memory request)', keeps: 'SimPlatform::idle()', cite: 'sim/common/simobject.h:260-262|idle()' },
    { id: 'cross', label: 'A cross-domain call is still pending', keeps: 'SimPlatform::idle()', cite: 'sim/common/simobject.h:261' },
    { id: 'kmu', label: 'The KMU still has CTAs to walk (`Kmu::running()`)', keeps: 'nothing: `run()` never reads it', cite: 'sim/simx/kmu/kmu.h:71|running()' },
  ];
})();
