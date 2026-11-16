/* SimX engine page: the SimObject/SimChannel/SimPlatform rules, a channel playground, one tick step by step,
   RegSlice vs DelayBuffer, a real object graph and how to write a SimObject. Owner: F (simx). */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.simx;

  /*ENGINE-START*/
  // A small re-implementation of the timed kernel's rules (see rules R1-R9 in data/simx.js).
  // One execution domain, no tick gating, opaque packets.
  class Chan {
    constructor(sim, cap, name) {
      this.sim = sim; this.cap = cap == null ? 2 : cap; this.name = name || '';
      this.queue = []; this.pending = 0; this.sink = null;
      this.regReady = false; this.freedCycle = -1; this.freedCount = 0;
      this.txcb = null; this.popcb = null;
    }
    bind(sink) { if (this.sink) throw new Error('channel already bound'); this.sink = sink; }
    ep() { let e = this; while (e.sink) e = e.sink; return e; }
    freedNow() { return (this.regReady && this.freedCycle === this.sim.cycle) ? this.freedCount : 0; }
    full() {
      if (this.sink) return this.sink.full();
      return this.queue.length + this.pending + this.freedNow() >= this.cap;          // R3
    }
    size() { return this.sink ? this.sink.size() : this.queue.length + this.pending; } // occupancy
    capacity() { return this.sink ? this.sink.capacity() : this.cap; }
    empty() { return this.queue.length === 0; }
    peek() { return this.queue[0]; }
    reserve() { if (this.sink) this.sink.reserve(); else { this.pending++; this.sim.inflight++; } }
    send(pkt, delay) {
      if (delay == null) delay = 1;
      if (this.full()) throw new Error('channel is full');                              // R2
      this.reserve();
      this.sim.schedule(this, pkt, delay);
    }
    trySend(pkt, delay) { if (this.full()) return false; this.send(pkt, delay); return true; }
    receive(pkt) {                                                                       // R4
      if (this.txcb) this.txcb(pkt, this.sim.cycle);
      if (this.sink) { this.sink.receive(pkt); return; }
      this.pending--; this.queue.push(pkt);
    }
    pop() {                                                                              // R5, R6
      if (this.regReady) {
        if (this.freedCycle !== this.sim.cycle) { this.freedCycle = this.sim.cycle; this.freedCount = 0; }
        this.freedCount++;
      }
      const p = this.queue.shift();
      this.sim.inflight--;
      if (this.popcb) this.popcb();
      return p;
    }
  }

  class Sim {
    constructor() { this.cycle = 0; this.objs = []; this.wheel = new Map(); this.imm = []; this.cross = []; this.inflight = 0; }
    add(o) { this.objs.push(o); return o; }
    schedule(ch, pkt, delay) {
      if (delay === 0) this.imm.push({ ch, pkt });                                       // R2: delta event
      else {
        const c = this.cycle + delay;
        if (!this.wheel.has(c)) this.wheel.set(c, []);
        this.wheel.get(c).push({ ch, pkt, due: c });
      }
    }
    fireImm() { while (this.imm.length) { const e = this.imm.shift(); e.ch.receive(e.pkt); } }
    tick() {                                                                             // R1
      const due = this.cross.filter((e) => e.due <= this.cycle);
      this.cross = this.cross.filter((e) => e.due > this.cycle);
      due.forEach((e) => e.fn());
      this.fireImm();
      for (const o of this.objs) { o.tick(); this.fireImm(); }
      this.cycle++;
      const b = this.wheel.get(this.cycle);
      if (b) { this.wheel.delete(this.cycle); b.forEach((e) => e.ch.receive(e.pkt)); }
    }
    idle() { return this.inflight === 0 && this.cross.length === 0; }
    inFlight(ch) {   // packets scheduled on the wheel toward channel ch's endpoint
      const out = [];
      const ep = ch.ep();
      for (const list of this.wheel.values()) list.forEach((e) => { if (e.ch.ep() === ep) out.push({ pkt: e.pkt, due: e.due }); });
      return out.sort((a, b) => a.due - b.due || a.pkt.id - b.pkt.id);
    }
  }

  // RegSlice (regslice.h:33-96): one packet per tick, credit-gated, owned by the sender.
  class RegSliceObj {
    constructor(sim, delay, sinkChan) {
      this.sim = sim; this.delay = delay;
      this.In = new Chan(sim, 2); this.Out = new Chan(sim, 2);
      this.Out.bind(sinkChan);
      const ep = this.Out.ep();
      this.credits = this.Out.capacity();                                               // init_credits
      ep.popcb = () => { sim.cross.push({ due: sim.cycle + 1, fn: () => { this.credits++; } }); };
    }
    tick() {
      if (!this.In.empty() && this.credits > 0) {
        this.Out.send(this.In.peek(), this.delay);
        this.credits--;
        this.In.pop();
      }
    }
  }

  // DelayBuffer (delay_buffer.h:28-75)
  const log2ceil = (n) => (n <= 1 ? 0 : Math.ceil(Math.log2(n)));
  const dbSize = (lat) => (lat > 1 ? (1 << log2ceil(lat)) : 0) + 2;
  class DelayBufObj {
    constructor(sim, latency, sinkChan) {
      this.sim = sim; this.lat = latency; this.arrivals = [];
      this.In = new Chan(sim, dbSize(latency)); this.Out = new Chan(sim, 2);
      this.Out.bind(sinkChan);
      this.In.txcb = (p, cy) => { this.arrivals.push(cy); };
    }
    tick() {
      const now = this.sim.cycle;
      if (!this.In.empty() && this.arrivals[0] + this.lat - 1 <= now && this.Out.trySend(this.In.peek(), 1)) {
        this.In.pop(); this.arrivals.shift();
      }
    }
  }

  // Link comparison: producer -> [link] -> endpoint(cap) -> consumer (one pop per k cycles).
  // kind: 'channel' | 'regslice' | 'delaybuf' | 'both'
  function runLink(kind, L, cap, k, M) {
    const sim = new Sim();
    const E = new Chan(sim, cap);
    const arrivals = [], pops = [];
    E.txcb = (p, cy) => { arrivals.push(cy); };
    let head = null, dly = 0, refused = 0, sent = 0;
    const objs = [];
    if (kind === 'channel') { head = E; dly = L; }
    else if (kind === 'regslice') { const s = new RegSliceObj(sim, L, E); head = s.In; dly = 0; objs.push(s); }
    else if (kind === 'delaybuf') { const d = new DelayBufObj(sim, L, E); head = d.In; dly = 0; objs.push(d); }
    else {   // 'both': DelayBuffer(L-1) in front of a 1-cycle RegSlice (processor.cpp:89-122)
      const s = new RegSliceObj(sim, 1, E);
      if (L > 1) { const d = new DelayBufObj(sim, L - 1, s.In); head = d.In; objs.push(s, d); }
      else { head = s.In; objs.push(s); }
      dly = 0;
    }
    const producer = { tick() { if (sent < M) { if (head.trySend({ id: sent }, dly)) sent++; else refused++; } } };
    const consumer = { tick() { if (sim.cycle % k === 0 && !E.empty()) { E.pop(); pops.push(sim.cycle); } } };
    sim.add(producer); objs.forEach((o) => sim.add(o)); sim.add(consumer);
    let guard = 0;
    while (pops.length < M && guard++ < 2000) sim.tick();
    return { arrivals, pops, refused, done: pops.length === M, cycles: sim.cycle };
  }
  /*ENGINE-END*/

  // ---------------------------------------------------------------------------------------------
  const CSS = `
.simx-code pre { white-space: normal; }
.simx-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; }
.simx-note { color: var(--text-2); font-size: .86rem; margin: 4px 0 10px; }
.simx-log table { font-size: .8rem; }
.simx-log td, .simx-log th { padding: 4px 8px; white-space: nowrap; }
.simx-log td.simx-bad { color: var(--bad); font-weight: 600; }
.simx-log td.simx-ok { color: var(--ok); font-weight: 600; }
.simx-detail { background: var(--surface); border: 1px solid var(--border); border-left: 4px solid var(--c-simx); border-radius: var(--radius); padding: 10px 14px; margin: 10px 0; }
.simx-detail h3 { margin: 0 0 2px; font-size: 1rem; }
.simx-detail .simx-where { color: var(--text-2); font-size: .82rem; margin-bottom: 6px; }
.simx-slot-q { fill: var(--c-simx); stroke: var(--c-simx); stroke-width: 1.5; }
.simx-slot-p { fill: color-mix(in srgb, var(--c-simx) 10%, var(--surface)); stroke: var(--c-simx); stroke-width: 1.8; stroke-dasharray: 5 3; }
.simx-slot-f { fill: var(--surface-2); stroke: var(--border-strong); stroke-width: 1.2; stroke-dasharray: 2 3; }
.simx-pkt { fill: color-mix(in srgb, var(--c-simx) 18%, var(--surface)); stroke: var(--c-simx); stroke-width: 1.8; }
.simx-txt { fill: var(--text); font: 600 13px var(--mono); text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
.simx-txt-w { fill: #fff; font: 700 13px var(--mono); text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
.simx-txt-s { fill: var(--text-2); font: 500 12.5px var(--font); dominant-baseline: middle; }
.simx-txt-b { fill: var(--bad); font: 700 13px var(--font); dominant-baseline: middle; }
.simx-txt-g { fill: var(--ok); font: 700 13px var(--font); dominant-baseline: middle; }
.simx-axis { stroke: var(--border-strong); stroke-width: 1; }
.simx-cell { fill: var(--surface-2); stroke: var(--border); stroke-width: .6; }
.simx-pop { fill: var(--c-simx); }
.simx-arr { fill: none; stroke: var(--c-memory); stroke-width: 2; }
.simx-first { fill: none; stroke: var(--c-control); stroke-width: 2.2; }
.simx-hl-row > rect { fill: color-mix(in srgb, var(--c-simx) 10%, transparent); }
.vx-table tr.is-hl td { background: color-mix(in srgb, var(--c-simx) 9%, transparent); }
.vx-table tr.is-refused td { background: color-mix(in srgb, var(--bad) 8%, transparent); }
.simx-off > rect { stroke-dasharray: 4 4; opacity: .45; }
.simx-off text { opacity: .55; }
.simx-wire { stroke: var(--border-strong); stroke-width: 2; }
.simx-tick { stroke: var(--text-3); stroke-width: 1; }
.simx-legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: .82rem; color: var(--text-2); margin: 4px 0 8px; }
.simx-legend span { display: inline-flex; align-items: center; gap: 6px; }
.simx-sw { width: 16px; height: 14px; border-radius: 3px; display: inline-block; }
.simx-sw-q { background: var(--c-simx); }
.simx-sw-p { border: 2px dashed var(--c-simx); }
.simx-sw-f { border: 1.5px dotted var(--border-strong); background: var(--surface-2); }
.simx-grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
details.simx-det { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); padding: 6px 12px; margin: 10px 0; }
details.simx-det > summary { cursor: pointer; font-weight: 600; font-size: .92rem; padding: 4px 0; }
`;

  const EX_TITLE = {
    cardinal: 'The rule, from the design doc',
    simobject: '`SimObject` base class',
    createObject: '`create_object`: auto-skip and registration',
    channelFull: '`full()` follows the bind chain',
    channelReserve: '`reserve()`: a send takes a slot at the endpoint',
    channelRecv: '`receive_packet()`: delivery',
    eventLink: '`SimEventLink::send`',
    gbarBind: 'Binding an event link (global barrier)',
    schedule: '`SimPlatform::schedule`',
    idle: '`SimPlatform::idle()`',
    regslice: '`RegSlice`: tick and credits',
    delaybuf: '`DelayBuffer`',
    tfifo: '`TFifo`',
    domainScope: 'A socket opens its own domain',
    mtBoundary: 'CI lint for the threading boundary',
    tickBody: 'The serial tick path and `tick_domain`',
    launchBus: 'The launch bus: `ProcessorImpl` constructor',
    myfifo: 'A module with an input and an output channel',
    myunit: 'The shape of every `SimObject`',
    kmuTick: 'A real `on_tick`: `Kmu::on_tick` (start)',
    resetLaunch: '`reset_launch()`',
    resetPlatform: '`reset()`',
    keepScope: '`LaunchKeepScope`',
    runLoop: '`ProcessorImpl::run`: the tick loop',
  };

  function ex(name, opts) {
    const e = D.excerpts[name];
    const cb = VX.codeblock(Object.assign({
      title: EX_TITLE[name] || null, ref: e.ref, start: e.start, code: e.code,
      lang: name === 'mtBoundary' ? 'sh' : 'cpp',
    }, opts || {}));
    cb.classList.add('simx-code');
    return cb;
  }

  // richBlock needs a blank line wherever the block type changes (paragraph, bullets, numbered list).
  function fixBlocks(s) {
    const kind = (l) => (/^- /.test(l) ? 'b' : /^\d+\. /.test(l) ? 'n' : 'p');
    const out = [];
    String(s).split('\n').forEach((l) => {
      if (l.trim() === '') { out.push(''); return; }
      const prev = out.length ? out[out.length - 1] : null;
      if (prev !== null && prev !== '' && kind(prev.trim()) !== kind(l.trim())) out.push('');
      out.push(l);
    });
    return out.join('\n');
  }
  const RB = (s) => VX.richBlock(fixBlocks(s));

  const text = (parent, x, y, str, cls, anchor) => {
    const t = VX.s('text', { x, y, class: cls || 'simx-txt-s', 'text-anchor': anchor || 'start' }, str);
    parent.appendChild(t);
    return t;
  };

  // ---------------------------------------------------------------------------------------------
  // 1. The Cardinal Rule
  function ruleSection() {
    return VX.section({
      id: 'rule', title: 'The Cardinal Rule',
      intro: 'One rule explains most of SimX\'s structure. **Modules communicate only through channels and event links.** A [[simobject]] may observe or change another module only through its bound [[simchannel]] ports, or by sending on a [[simeventlink]]. It never reaches across the ownership hierarchy ([[cardinal-rule]]).',
    },
      ex('cardinal'),
      RB([
        '- **The channels are the wires.** The channel graph is the SimX model of the chip\'s connectivity. A module whose only path to the system is its bound ports cannot model hardware that does not exist.',
        '- **Timing and function stay consistent.** A unit that side-doors the backing store can read a value that, on silicon, is still in flight through the caches. Going through the channel path keeps SimX a faithful oracle for the RTL.',
        '- **Ownership is not a call graph.** `Core` owns its units and `Processor` owns `Memory`, for lifetime and construction. Do not walk that tree upward (`child->parent()->…`) or sideways to call a sibling.',
        '- **It buys parallelism.** A model that follows the rule gets deterministic multi-threading for free, and `ci/check_simx_mt_boundary.sh` fails the build if model code uses threading vocabulary ([[simx-mt]]).',
      ].join('\n')),
      VX.refs(['docs/designs/simobject.md:29', 'ci/check_simx_mt_boundary.sh:38-42', 'docs/designs/simx_simulator_architecture.md:64']),
      VX.callout({ kind: 'rtl', body: 'The same module boundaries exist in `hw/rtl` ({{hw/rtl/VX_cluster.sv}}, {{hw/rtl/VX_socket.sv}}, {{hw/rtl/core/VX_core.sv}}); a channel plays the role of a valid/ready interface with a FIFO. The design doc calls SimX a module-by-module twin of the RTL ({{docs/designs/simx_simulator_architecture.md:27}}).' }),
    );
  }

  // ---------------------------------------------------------------------------------------------
  // 2. Building blocks
  function blocksSection() {
    const tabs = D.blocks.map((b) => ({
      id: b.id, label: b.label,
      render: () => h('div', null,
        h('h3', { style: { margin: '2px 0 6px', fontSize: '1.02rem' } }, VX.rich(b.title)),
        RB(b.body),
        b.table ? [VX.table({ columns: b.table.columns, rows: b.table.rows, compact: true }), VX.refs([b.table.cite])] : null,
        VX.refs(b.refs),
        b.show.map((n) => ex(n))),
    }));
    return VX.section({
      id: 'blocks', title: 'The building blocks',
      intro: 'Four framework primitives (`SimObject`, `SimChannel`, `SimEventLink`, `SimPlatform`) and three library elements built on them (`RegSlice`, `DelayBuffer`, `TFifo`), plus the rules for splitting work across threads. Pick one; each tab has a short explanation, the real code and chips.',
    }, VX.tabs(tabs));
  }

  // ---------------------------------------------------------------------------------------------
  // 3. Channel playground
  const PRESETS = [
    { id: 'stock', label: 'Stock: delay 1, capacity 2', v: { delay: 1, cap: 2, pper: 1, cper: 1, order: 'pc', stall: false, rr: false },
      note: 'The default `send(pkt)` has delay 1. A packet sent in cycle t is popped in cycle t+1, one packet per cycle, and the producer is never refused.' },
    { id: 'long', label: 'Long wire, small queue: delay 4, capacity 2', v: { delay: 4, cap: 2, pper: 1, cper: 1, order: 'pc', stall: false, rr: false },
      note: 'Each packet holds a slot from the send until the consumer pops it, so two slots cover only two packets per delay + 1 cycles. Watch `pending_count` fill while the queue stays empty: the producer is refused although nothing has arrived. Throughput is about 2 packets per 5 cycles.' },
    { id: 'deep', label: 'Same wire, capacity 5', v: { delay: 4, cap: 5, pper: 1, cper: 1, order: 'pc', stall: false, rr: false },
      note: 'With capacity delay + 1 the slots cover the whole flight and the channel runs at one packet per cycle again. Latency is still 4: capacity buys throughput, delay is latency.' },
    { id: 'slow', label: 'Slow consumer: pops every 4 cycles', v: { delay: 1, cap: 2, pper: 1, cper: 4, order: 'pc', stall: false, rr: false },
      note: 'Backpressure: the queue fills, `full()` turns true, and the producer is refused until a pop frees a slot. Throughput settles at the consumer\'s rate.' },
    { id: 'd0pc', label: 'Delay 0, producer ticks first', v: { delay: 0, cap: 2, pper: 1, cper: 1, order: 'pc', stall: false, rr: false },
      note: 'A delay-0 send is a delta event, delivered right after the producer returns. The consumer ticks later in the same cycle and pops it at once: latency 0.' },
    { id: 'd0cp', label: 'Delay 0, consumer ticks first', v: { delay: 0, cap: 2, pper: 1, cper: 1, order: 'cp', stall: false, rr: false },
      note: 'Same channel, opposite creation order. The consumer has already run when the delta event fires, so it sees the packet next cycle: latency 1. Creation order is part of the timing.' },
    { id: 'c1pc', label: 'Capacity 1, producer first', v: { delay: 1, cap: 1, pper: 1, cper: 1, order: 'pc', stall: false, rr: false },
      note: 'The producer checks `full()` before the consumer pops, so it sees the slot as taken and is refused every other cycle: half rate.' },
    { id: 'c1cp', label: 'Capacity 1, consumer first', v: { delay: 1, cap: 1, pper: 1, cper: 1, order: 'cp', stall: false, rr: false },
      note: 'The consumer pops first, so the slot is already free when the producer checks: full rate. The only change from the previous case is tick order.' },
    { id: 'c1rr', label: 'Capacity 1, consumer first, registered ready', v: { delay: 1, cap: 1, pper: 1, cper: 1, order: 'cp', stall: false, rr: true },
      note: 'With `set_registered_ready(true)` a slot freed in cycle t is offered from t+1 in either order, so this case and "producer first" both run at half rate. That is the point: the behavior no longer depends on who ticks first.' },
  ];

  function playground(ctx) {
    const C = {};
    let sim, ch, hist, rec, stats, vals, nextId, timer = null;

    const restart = (autoRun) => {
      stop();
      vals = {
        delay: C.delay.get(), cap: C.cap.get(), pper: C.pper.get(), cper: C.cper.get(),
        order: C.order.get(), stall: C.stall.get(), rr: C.rr.get(),
      };
      sim = new Sim(); ch = new Chan(sim, vals.cap); ch.regReady = vals.rr;
      hist = []; nextId = 1; rec = null;
      stats = { sent: 0, refused: 0, popped: 0, latSum: 0, maxOcc: 0 };
      ch.txcb = (p) => { rec.delivered.push(p.id); };
      const prod = { tick() {
        if (sim.cycle % vals.pper !== 0) return;
        rec.fullSeen = ch.full();
        if (!rec.fullSeen) { const id = nextId++; ch.send({ id, t: sim.cycle }, vals.delay); rec.sent = id; stats.sent++; }
        else { rec.refused = true; stats.refused++; }
      } };
      const cons = { tick() {
        if (vals.stall || sim.cycle % vals.cper !== 0 || ch.empty()) return;
        const p = ch.pop(); rec.popped = p.id; stats.popped++; stats.latSum += sim.cycle - p.t;
      } };
      if (vals.order === 'pc') { sim.add(prod); sim.add(cons); } else { sim.add(cons); sim.add(prod); }
      if (autoRun) for (let i = 0; i < 7; i++) stepOnce();
      draw();
    };

    function stepOnce() {
      rec = { cycle: sim.cycle, fullSeen: null, sent: null, refused: false, popped: null, delivered: [] };
      sim.tick();
      rec.q = ch.queue.map((p) => p.id);
      rec.p = sim.inFlight(ch).map((e) => ({ id: e.pkt.id, due: e.due }));
      hist.push(rec);
      if (hist.length > 400) hist.shift();
      stats.maxOcc = Math.max(stats.maxOcc, rec.q.length + rec.p.length);
    }
    const step = (n) => { for (let i = 0; i < n; i++) stepOnce(); draw(); };
    function stop() { if (timer) { clearInterval(timer); timer = null; } if (C.play) C.play.textContent = '▶ Play'; }
    function play() {
      if (timer) { stop(); return; }
      C.play.textContent = '❚❚ Pause';
      timer = ctx.interval(() => step(1), 550);
    }

    // controls
    const onCtl = () => restart(true);
    C.delay = VX.ui.slider({ label: 'Send delay (`send(pkt, delay)`)', min: 0, max: 8, value: 1, onInput: onCtl, hint: 'Cycles from the send to the delivery. 0 is a delta event.' });
    C.cap = VX.ui.slider({ label: 'Capacity of the endpoint channel', min: 1, max: 8, value: 2, onInput: onCtl, hint: 'The `capacity` argument; default 2.' });
    C.pper = VX.ui.slider({ label: 'Producer tries every N cycles', min: 1, max: 6, value: 1, onInput: onCtl });
    C.cper = VX.ui.slider({ label: 'Consumer pops one packet every N cycles', min: 1, max: 8, value: 1, onInput: onCtl });
    C.order = VX.ui.select({ label: 'Creation (tick) order', options: [{ value: 'pc', label: 'Producer first, consumer second' }, { value: 'cp', label: 'Consumer first, producer second' }], value: 'pc', onChange: onCtl });
    C.stall = VX.ui.toggle({ label: 'Consumer stalled (never pops)', value: false, onChange: onCtl });
    C.rr = VX.ui.toggle({ label: 'Registered ready', value: false, onChange: onCtl, hint: '`set_registered_ready(true)`' });

    const presetNote = h('div', { class: 'simx-note' });
    const preset = VX.ui.select({
      label: 'Scenario', options: PRESETS.map((p) => ({ value: p.id, label: p.label })), value: 'stock',
      onChange: (id) => {
        const p = PRESETS.find((x) => x.id === id);
        Object.keys(p.v).forEach((k) => C[k].set(p.v[k]));
        presetNote.replaceChildren(VX.rich(p.note));
        restart(true);
      },
    });
    presetNote.replaceChildren(VX.rich(PRESETS[0].note));

    const metrics = VX.ui.metrics([
      { id: 'cycle', label: 'Next cycle', value: 0 }, { id: 'sent', label: 'Sent', value: 0 }, { id: 'refused', label: 'Refused (full)', value: 0 },
      { id: 'popped', label: 'Popped', value: 0 }, { id: 'lat', label: 'Avg send→pop', value: '—' }, { id: 'rate', label: 'Pops / cycle', value: '—' },
    ]);

    const svgBox = h('div');
    const logBox = h('div', { class: 'simx-log' });

    function drawSvg() {
      const v = vals;
      const svg = VX.dg.svg({ width: 960, height: 262, label: 'Channel playground: producer, wire, endpoint channel, consumer', minWidth: 700 });
      const T = sim.cycle;
      const last = hist[hist.length - 1];
      const q = last ? last.q : [];
      const p = last ? last.p : [];
      const occ = q.length + p.length;
      const fullNow = occ + 0 >= v.cap;

      VX.dg.node(svg, { id: 'prod', x: 10, y: 66, w: 120, h: 92, tag: 'producer', label: 'try_send', sub: v.pper === 1 ? 'every cycle' : 'every ' + v.pper + ' cycles', layer: 'compute' });
      VX.dg.node(svg, { id: 'cons', x: 830, y: 66, w: 120, h: 92, tag: 'consumer', label: 'peek / pop', sub: v.stall ? 'stalled' : (v.cper === 1 ? 'every cycle' : 'every ' + v.cper + ' cycles'), layer: 'compute' });
      text(svg, 70, 182, 'full() = ' + (fullNow ? 'true' : 'false'), fullNow ? 'simx-txt-b' : 'simx-txt-g', 'middle');
      text(svg, 70, 200, '(at the start of cycle ' + T + ')', 'simx-txt-s', 'middle');

      // wire with in-flight packets
      const x0 = 160, x1 = 440, y = 112;
      svg.appendChild(VX.s('line', { x1: x0 - 22, y1: y, x2: x1 + 14, y2: y, class: 'simx-wire', 'marker-end': 'url(#' + svg.dataset.marker + '-a)' }));
      const d = v.delay;
      if (d >= 2) {
        for (let i = 0; i <= d; i++) {
          const x = x0 + (x1 - x0) * (i / d);
          svg.appendChild(VX.s('line', { x1: x, y1: y - 6, x2: x, y2: y + 6, class: 'simx-tick' }));
        }
        text(svg, x0, y + 30, 'sent', 'simx-txt-s', 'middle');
        text(svg, x1, y + 30, 'due', 'simx-txt-s', 'middle');
        text(svg, (x0 + x1) / 2, y + 30, 'in flight: counted in pending_count', 'simx-txt-s', 'middle');
        p.forEach((e) => {
          const rem = e.due - T;
          const el = d - rem;
          const x = x0 + (x1 - x0) * (el / d);
          const g = VX.s('g', null,
            VX.s('circle', { cx: x, cy: y - 22, r: 12, class: 'simx-pkt' }),
            VX.s('text', { x, y: y - 22, class: 'simx-txt' }, '#' + e.id));
          svg.appendChild(g);
        });
      } else {
        text(svg, (x0 + x1) / 2, y - 24, d === 1 ? 'delay 1: lands at the end of the sending cycle' : 'delay 0: delta event, lands right after the producer returns', 'simx-txt-s', 'middle');
        text(svg, (x0 + x1) / 2, y + 30, 'no packet is ever in flight at the start of a cycle', 'simx-txt-s', 'middle');
      }

      // endpoint channel slots
      const n = v.cap, gap = 8, avail = 330;
      const w = Math.min(72, (avail - (n - 1) * gap) / n);
      const sx = 460;
      text(svg, sx, 34, 'endpoint channel, capacity ' + n, 'dg-label', 'start');
      text(svg, sx, 52, 'queue_size = ' + q.length + '   pending_count = ' + p.length + '   occupancy = ' + occ, 'simx-txt-s', 'start');
      for (let i = 0; i < n; i++) {
        const x = sx + i * (w + gap);
        const slotG = VX.s('g');
        if (i < q.length) {
          slotG.appendChild(VX.s('rect', { x, y: 78, width: w, height: 68, rx: 6, class: 'simx-slot-q' }));
          slotG.appendChild(VX.s('text', { x: x + w / 2, y: 112, class: 'simx-txt-w' }, '#' + q[i]));
        } else if (i < q.length + p.length) {
          const e = p[i - q.length];
          slotG.appendChild(VX.s('rect', { x, y: 78, width: w, height: 68, rx: 6, class: 'simx-slot-p' }));
          slotG.appendChild(VX.s('text', { x: x + w / 2, y: 104, class: 'simx-txt' }, '#' + e.id));
          slotG.appendChild(VX.s('text', { x: x + w / 2, y: 124, class: 'simx-txt-s', 'text-anchor': 'middle' }, 'in ' + (e.due - T)));
        } else {
          slotG.appendChild(VX.s('rect', { x, y: 78, width: w, height: 68, rx: 6, class: 'simx-slot-f' }));
        }
        svg.appendChild(slotG);
      }
      svg.appendChild(VX.s('line', { x1: sx + avail + 6, y1: y, x2: 826, y2: y, class: 'simx-wire', 'marker-end': 'url(#' + svg.dataset.marker + '-a)' }));
      text(svg, sx + avail / 2, 176, 'consumer reads the head of the queue (left)', 'simx-txt-s', 'middle');

      // last-cycle action line
      if (last) {
        const parts = [];
        if (last.sent != null) parts.push('producer sent #' + last.sent);
        else if (last.refused) parts.push('producer refused (full)');
        else parts.push('producer idle');
        parts.push(last.popped != null ? 'consumer popped #' + last.popped : 'consumer popped nothing');
        if (last.delivered.length) parts.push('delivered ' + last.delivered.map((i) => '#' + i).join(', '));
        text(svg, 10, 246, 'Cycle ' + last.cycle + ': ' + parts.join('  ·  '), 'simx-txt-s', 'start');
      } else {
        text(svg, 10, 246, 'Press Step to run the first cycle.', 'simx-txt-s', 'start');
      }
      return VX.dg.wrap(svg);
    }

    function drawLog() {
      const rows = hist.slice(-14).map((r) => ({
        cycle: r.cycle,
        prod: r.sent != null ? 'send #' + r.sent : (r.refused ? 'refused' : '–'),
        full: r.fullSeen == null ? '–' : (r.fullSeen ? 'true' : 'false'),
        lands: r.delivered.length ? r.delivered.map((i) => '#' + i).join(', ') + (vals.delay === 0 ? ' (Δ)' : '') : '–',
        queued: r.q.length ? r.q.map((i) => '#' + i).join(' ') : '–',
        pend: r.p.length ? r.p.map((e) => '#' + e.id).join(' ') : '–',
        cons: r.popped != null ? 'pop #' + r.popped : '–',
        _r: r,
      }));
      return VX.table({
        compact: true,
        columns: [
          { key: 'cycle', label: 'Cycle', num: true },
          { key: 'prod', label: 'Producer', render: (r) => h('span', { class: r._r.refused ? 'simx-bad' : '' }, r.prod) },
          { key: 'full', label: 'full() seen' },
          { key: 'cons', label: 'Consumer' },
          { key: 'lands', label: 'Delivered' },
          { key: 'queued', label: 'Queued after' },
          { key: 'pend', label: 'In flight after' },
        ],
        rows, rowClass: (r) => (r._r.refused ? 'is-refused' : ''),
      });
    }

    function draw() {
      metrics.set('cycle', sim.cycle); metrics.set('sent', stats.sent); metrics.set('refused', stats.refused); metrics.set('popped', stats.popped);
      metrics.set('lat', stats.popped ? (stats.latSum / stats.popped).toFixed(1) : '—');
      metrics.set('rate', hist.length ? (stats.popped / hist.length).toFixed(2) : '—');
      svgBox.replaceChildren(drawSvg());
      logBox.replaceChildren(drawLog());
    }

    const btns = h('div', { class: 'btn-row' },
      VX.ui.button({ label: 'Step', primary: true, onClick: () => { stop(); step(1); } }),
      VX.ui.button({ label: 'Run 10', onClick: () => { stop(); step(10); } }),
      (C.play = VX.ui.button({ label: '▶ Play', onClick: play })),
      VX.ui.button({ label: 'Reset', onClick: () => restart(false) }));

    restart(true);
    const legend = h('div', { class: 'simx-legend' },
      h('span', null, h('i', { class: 'simx-sw simx-sw-q' }), VX.rich('queued: delivered, waiting for `pop()`')),
      h('span', null, h('i', { class: 'simx-sw simx-sw-p' }), VX.rich('pending: sent, still in flight ("in k" = cycles to go)')),
      h('span', null, h('i', { class: 'simx-sw simx-sw-f' }), 'free slot'));
    return h('div', null,
      VX.ui.panel('Scenario and parameters', [preset, C.delay, C.cap, C.pper, C.cper, C.order, C.stall, C.rr], presetNote),
      btns, metrics.el, legend, svgBox,
      h('div', { class: 'simx-note' }, VX.rich('Last 14 cycles. A packet in the **Delivered** column of cycle t is in the queue from the start of cycle t+1 (delay ≥ 1); a delay-0 packet is delivered during cycle t itself, after the producer ticks.')),
      logBox);
  }

  function channelSection(ctx) {
    const rulesTable = VX.table({
      compact: true,
      columns: [{ key: 'id', label: '' }, { key: 'title', label: 'Rule' }, { key: 'text', label: 'What the code does' }, { key: 'refs', label: 'Source', render: (r) => VX.refs(r.refs) }],
      rows: D.rules,
    });
    return VX.section({
      id: 'channel', title: 'Channel playground',
      intro: 'A producer calls `try_send` into one endpoint channel and a consumer calls `pop`. The engine below re-implements the timed kernel\'s rules (listed under the playground, each with its source line), so you can see why a slot is taken at **send** time, what "full" means to a producer, and when a packet becomes visible. Start with the scenarios.',
    },
      playground(ctx),
      h('details', { class: 'simx-det', open: true },
        h('summary', null, 'The rule set this playground implements'),
        rulesTable,
        RB('**Simplified, on purpose.** One [[execution-domain]] (a cross-domain send is re-issued by the target domain with one less delay and lands on the same absolute cycle, {{sim/common/simobject.h:749-763}}). [[tick-sleep]] is not modelled, because it only skips ticks that would do nothing. Packets are opaque numbers, and the wheel is not size-limited (the real one has 4096 buckets). [[simeventlink]], bind converters and the functional kernel are left out.')),
      VX.callout({ kind: 'tip', title: 'Reading pending_count vs queue_size', body: 'A consumer can only see the **queue**. A producer is limited by **queue + pending**. So a long wire into a small endpoint makes the producer stall while the consumer\'s queue is empty (scenario "Long wire, small queue"). The cure is capacity at the endpoint or a different element that stores the packets in flight elsewhere, which is what a [[delaybuffer]] does (next sections).' }),
    );
  }

  // ---------------------------------------------------------------------------------------------
  // 4. One tick, step by step
  function tickSection(ctx) {
    const svg = VX.dg.svg({ width: 980, height: 290, label: 'Phases of one SimPlatform tick', minWidth: 800 });
    const N = (o) => VX.dg.node(svg, o);
    text(svg, 10, 18, 'one call of SimPlatform::tick(), serial path, for cycle t', 'dg-label', 'start');
    const Y = 36, H = 64;
    N({ id: 'host', x: 10, y: Y, w: 84, h: H, tag: 'host', label: 'run()', sub: 'calls tick()', layer: 'runtime' });
    N({ id: 'drain', x: 106, y: Y, w: 104, h: H, tag: 'start', label: 'drain calls', sub: 'cross-domain', layer: 'simx' });
    N({ id: 'imm0', x: 222, y: Y, w: 92, h: H, label: 'delta events', sub: 'leftover', layer: 'simx' });
    N({ id: 'objA', x: 326, y: Y, w: 92, h: H, tag: 'in order', label: 'object A', sub: 'on_tick()', layer: 'compute' });
    N({ id: 'immA', x: 430, y: Y, w: 60, h: H, label: 'Δ', sub: 'settle', layer: 'simx' });
    N({ id: 'objB', x: 502, y: Y, w: 92, h: H, label: 'object B', sub: 'on_tick()', layer: 'compute' });
    N({ id: 'immB', x: 606, y: Y, w: 60, h: H, label: 'Δ', sub: 'settle', layer: 'simx' });
    N({ id: 'objN', x: 678, y: Y, w: 56, h: H, label: '…', sub: 'objects', layer: 'compute' });
    N({ id: 'inc', x: 746, y: Y, w: 84, h: H, label: '++cycles_', sub: 't → t+1', layer: 'control' });
    N({ id: 'deliver', x: 842, y: Y, w: 130, h: H, tag: 'wheel', label: 'deliver events', sub: 'due at t+1', layer: 'memory' });
    VX.dg.edge(svg, { id: 'dA', from: [380, Y + H], via: [[380, 140], [460, 140]], to: [460, Y + H], label: 'send(pkt, 0)', labelAt: [420, 160] });
    text(svg, 420, 180, 'B ticks later: sees it in cycle t', 'simx-txt-s', 'middle');
    text(svg, 420, 198, 'objects before A: see it in t+1', 'simx-txt-s', 'middle');
    VX.dg.edge(svg, { id: 'd1', from: [350, Y + H], via: [[350, 262], [907, 262]], to: [907, Y + H], label: 'send(pkt, 1): lands at the end of this tick; every object sees it in cycle t+1', labelAt: [640, 250], kind: 'ctrl' });

    const code = ex('tickBody');
    const stepper = VX.stepper({
      title: 'One tick', ctx, autoplayMs: 4200,
      steps: D.tickSteps.map((s) => ({ title: s.title, tag: s.tag, layer: 'simx', body: s.body, refs: s.refs })),
      onStep(i) {
        const s = D.tickSteps[i];
        VX.dg.setActive(svg, s.active, { dimOthers: true });
        code.highlight(s.hl);
      },
    });
    return VX.section({
      id: 'tick', title: 'One tick, step by step',
      intro: 'The order of events inside `SimPlatform::tick()` is the whole timing model. Step through it; the diagram and the code highlight the phase you are in. This is the serial path, which the multi-threaded executor reproduces cycle for cycle ([[tick]]).',
    },
      VX.dg.wrap(svg, 'Solid arrow: a delta event (delay 0). Dashed arrow: a registered event on the [[timing-wheel]] (delay 1). A send with delay `d` lands at the delivery phase that makes `cycles_` equal `t+d`.'),
      stepper.el,
      code,
      VX.table({
        compact: true,
        columns: [{ key: 'rule', label: 'Consequence' }, { key: 'why', label: 'Why' }],
        rows: [
          { rule: 'Same-cycle visibility depends on creation order.', why: 'Objects tick in the order `create_object` ran, and a delta event fires between two ticks. A pop frees a slot at once, so a producer ticking later sees it.' },
          { rule: 'A registered hop (delay 1) never depends on order.', why: 'It is delivered after the last object ticked, so every object sees it in the next cycle.' },
          { rule: 'Credits and event-link messages arrive at the start of the next cycle.', why: 'A deferred call made in cycle `t` is due at `t+1` and drained before any object ticks.' },
          { rule: 'The host sees a consistent state between ticks.', why: 'Run loops read module state and test [[sim-idle]] only after `tick()` returns.' },
        ],
      }));
  }

  // ---------------------------------------------------------------------------------------------
  // 5. RegSlice vs DelayBuffer vs plain channel
  const VARIANTS = [
    { kind: 'channel', label: 'A  plain channel', long: '`send(pkt, L)` straight into the endpoint' },
    { kind: 'regslice', label: 'B  RegSlice(L)', long: 'one `RegSlice` with delay L' },
    { kind: 'delaybuf', label: 'C  DelayBuffer(L)', long: 'a `DelayBuffer` with latency L (how the L1 and L2 links are built)' },
    { kind: 'both', label: 'D  DelayBuffer(L−1) + RegSlice(1)', long: 'what `532d749` builds for the control link; at L = 1 just the slice' },
  ];

  function linksSection(ctx) {
    const M = 16;
    const L = VX.ui.slider({ label: 'Link latency L (cycles)', min: 1, max: 12, value: 4, onInput: () => draw(), hint: 'The `VX_CFG_KMU_LINK_LATENCY` role: cycles from send to visible.' });
    const Cap = VX.ui.slider({ label: 'Endpoint capacity', min: 1, max: 8, value: 2, onInput: () => draw(), hint: 'The dispatcher\'s `bus_in` holds `LAUNCH_CREDITS` (default 2).' });
    const K = VX.ui.slider({ label: 'Consumer pops every N cycles', min: 1, max: 6, value: 1, onInput: () => draw() });
    const out = h('div');

    function draw() {
      const l = L.get(), c = Cap.get(), k = K.get();
      const res = VARIANTS.map((v) => Object.assign({ v }, runLink(v.kind, l, c, k, M)));
      const maxT = Math.min(120, Math.max.apply(null, res.map((r) => r.pops[r.pops.length - 1] + 1)));
      const rows = res.map((r) => {
        const first = r.arrivals[0];
        const lastPop = r.pops[r.pops.length - 1];
        const span = r.pops[r.pops.length - 1] - r.pops[0];
        return {
          name: r.v.label, long: r.v.long, first, last: lastPop, refused: r.refused,
          rate: span > 0 ? ((r.pops.length - 1) / span).toFixed(2) : '—', _r: r,
        };
      });
      const table = VX.table({
        compact: true,
        columns: [
          { key: 'name', label: 'Link', render: (r) => h('span', null, h('strong', null, r.name), h('br'), h('span', { class: 'muted small' }, VX.rich(r.long))) },
          { key: 'first', label: 'First packet visible (cycle)', num: true },
          { key: 'last', label: M + 'th packet popped (cycle)', num: true },
          { key: 'rate', label: 'Steady rate (pkt/cycle)', num: true },
          { key: 'refused', label: 'Producer refusals', num: true },
        ],
        rows, rowClass: (r) => (r._r.v.kind === 'both' ? 'is-hl' : ''),
      });

      // strip chart
      const cw = Math.min(16, 700 / maxT), px = 250, rh = 34;
      const svg = VX.dg.svg({ width: 960, height: 30 + rh * res.length + 28, label: 'When each of the ' + M + ' packets is popped, per link', minWidth: 640 });
      res.forEach((r, i) => {
        const y = 22 + i * rh;
        const g = VX.s('g', { class: r.v.kind === 'both' ? 'simx-hl-row' : null });
        g.appendChild(VX.s('rect', { x: 4, y: y - 4, width: 952, height: rh - 4, rx: 4, fill: 'none' }));
        svg.appendChild(g);
        text(svg, 10, y + 11, r.v.label, 'dg-label', 'start');
        for (let t = 0; t < maxT; t++) svg.appendChild(VX.s('rect', { x: px + t * cw, y, width: cw - 1, height: 22, class: 'simx-cell' }));
        r.pops.forEach((t, j) => {
          if (t < maxT) svg.appendChild(VX.s('rect', { x: px + t * cw, y, width: cw - 1, height: 22, class: 'simx-pop' }, VX.s('title', null, 'packet ' + (j + 1) + ' popped in cycle ' + t)));
        });
        svg.appendChild(VX.s('rect', { x: px + r.arrivals[0] * cw, y: y - 2, width: cw - 1, height: 26, class: 'simx-first', rx: 2 }, VX.s('title', null, 'first packet lands in cycle ' + r.arrivals[0])));
      });
      const ay = 22 + res.length * rh + 4;
      for (let t = 0; t <= maxT; t += 5) {
        svg.appendChild(VX.s('line', { x1: px + t * cw, y1: ay - 6, x2: px + t * cw, y2: ay, class: 'simx-axis' }));
        text(svg, px + t * cw, ay + 12, String(t), 'simx-txt-s', 'middle');
      }
      text(svg, px, 12, 'cycle (filled cell = a packet is popped; orange outline = first packet lands)', 'simx-txt-s', 'start');

      out.replaceChildren(table, VX.dg.wrap(svg, 'The producer calls `try_send` every cycle until ' + M + ' packets are accepted. Same producer, consumer and endpoint for every row; only the link differs.'));
    }
    draw();

    return VX.section({
      id: 'links', title: 'RegSlice vs DelayBuffer vs plain channel',
      intro: 'All three add latency to a link. They differ in **where the packets in flight are stored**, and that decides throughput. The control link of the coordinator study is built from two of them, which is why this matters for your changes ([[regslice]], [[delaybuffer]]).',
    },
      VX.table({
        compact: true,
        columns: [{ key: 'e', label: 'Element' }, { key: 'lat', label: 'How it delays' }, { key: 'store', label: 'Where packets in flight sit' }, { key: 'bp', label: 'Backpressure' }, { key: 'src', label: 'Source', render: (r) => VX.refs(r.src) }],
        rows: [
          { e: '**Plain channel** `send(pkt, d)`', lat: 'The send delay `d`: one wheel event per packet.', store: 'In the **endpoint\'s** slots (`pending_count`), from the send until the consumer pops.', bp: '`full()` = queued + pending ≥ capacity.', src: ['sim/common/simobject.h:747', 'sim/common/simobject.h:884'] },
          { e: '**RegSlice** `(delay)`', lat: 'Forwards one packet per tick as soon as it holds a credit: `Out.send(pkt, delay)`.', store: 'Also in the **downstream** endpoint, one credit per packet; a credit returns one cycle after the pop.', bp: 'Local credit counter, never the foreign `full()`.', src: ['sim/simx/regslice.h:58-68', 'sim/simx/regslice.h:81'] },
          { e: '**DelayBuffer** `(latency)`', lat: 'Holds each packet until `arrival + latency − 1`, then `try_send(pkt, 1)`.', store: 'In its **own** `In` FIFO, sized `size_for(latency)` for full-rate flight.', bp: '`In` full refuses the producer; `Out.try_send` checks the endpoint.', src: ['sim/simx/delay_buffer.h:48-50', 'sim/simx/delay_buffer.h:57-62'] },
          { e: '**TFifo** `(delay, cap)`', lat: '`try_send(value, delay)` on its own channel.', store: 'In its channel, like a plain channel.', bp: 'Its channel\'s capacity.', src: ['sim/simx/types.h:1465-1467'] },
        ],
      }),
      RB('Try it. The four rows below build the same transfer of ' + M + ' packets four ways, using the engine above (R8 and R9 for the two library elements). At latency 1 all four look alike. Raise the latency while the endpoint capacity stays at its stock value of 2 and watch the rows separate.'),
      VX.ui.panel('Link, endpoint and consumer', [L, Cap, K]),
      out,
      RB([
        '**What you should see.** A and B pin the endpoint\'s slots for the whole flight. B holds each credit from the send until one cycle after the pop, so its rate is capped at about `capacity / (latency + 1)` packets per cycle. C and D keep the packets in flight in a buffer that is sized for it, so the endpoint sees a steady one packet per cycle and the rate stays at 1 for any latency, as long as the endpoint can pop that fast. Latency is the same in all four rows.',
        '**Why D, and not C.** A `DelayBuffer` alone gives the right latency and throughput. But the launch lane crosses from the uncore domain into the core\'s domain, and a chain that crosses a domain must contain a `RegSlice`. So the slice stays at one cycle, as the boundary stage, and the extra `L − 1` cycles go into a `DelayBuffer` in front of it. The comment in `processor.cpp` says this directly: the slices "keep their 1-cycle registered crossing; any further latency is a DelayBuffer on the uncore side (before the lane slice, after the credit slice), the same way the L2 link is built" {{sim/simx/processor.cpp:83-88}}.',
      ].join('\n\n')),
      VX.callout({ kind: 'warn', title: 'What is and is not verified about the hang', body: [
        'The commit message for `532d749` says a `RegSlice` with a multi-cycle delay **hung the launch**. I could not find a deadlock by reading `regslice.h`, so the mechanism is **unverified** here, and I do not claim one.',
        'What the code does show: a `RegSlice` spends a downstream credit at the send and gets it back only one cycle after the pop {{sim/simx/regslice.h:61-63}} {{sim/simx/regslice.h:85-88}}, and its credits equal the endpoint\'s capacity {{sim/simx/regslice.h:81}}. For the lane that capacity is `bus_in`, which is `LAUNCH_CREDITS` {{sim/simx/cta_dispatcher.cpp:25}}, and the dispatcher pops it only on admission {{sim/simx/cta_dispatcher.cpp:191}}. A multi-cycle slice therefore keeps those few credits busy for `delay + 1` cycles per packet. That is a throughput limit (row B above), not by itself a deadlock.',
      ].join('\n\n') }),
      VX.callout({ kind: 'chiplet', title: 'What this means for the control link', body: [
        'The launch bus uses D on both directions: a request lane and a credit return per core, each `VX_CFG_KMU_LINK_LATENCY` cycles {{sim/simx/processor.cpp:89-122}}. Because the KMU gates on `inflight_ < LAUNCH_CREDITS` and credits come back on admission, a core can have at most `LAUNCH_CREDITS` CTAs outstanding per round trip. If the dispatcher admits at once, a round trip is about `2 × latency` cycles, so the per-core rate is bounded by roughly `LAUNCH_CREDITS / (2 × latency)` (derived from these rules, not measured). That is the case for a 1–2 CTA buffer per chiplet in claim 1, and the launch page simulates it ([launch simulator](#/launch)). The change is described in {{project/docs/checkin.md}}.',
      ].join('\n') }),
    );
  }

  // ---------------------------------------------------------------------------------------------
  // 6. A real object graph
  function graphSection(ctx) {
    let current = { kind: 'launch', id: 'kmu' };
    const detail = h('div');
    const showDetail = (kind, id) => {
      current = { kind, id };
      const d = D.graph[kind][id];
      detail.replaceChildren(h('div', { class: 'simx-detail' },
        h('h3', null, VX.rich(d.title)),
        h('div', { class: 'simx-where' }, 'Domain: ', VX.rich(d.where)),
        RB(d.body),
        VX.refs(d.refs)));
    };

    const launchBox = h('div');
    const L = VX.ui.select({
      label: '`VX_CFG_KMU_LINK_LATENCY`', options: [1, 2, 3, 4, 8].map((n) => ({ value: n, label: String(n) + (n === 1 ? ' (stock)' : '') })), value: 1,
      onChange: () => drawLaunch(),
    });
    const lm = VX.ui.metrics([
      { id: 'req', label: 'KMU send → dispatcher sees it', value: '' }, { id: 'cred', label: 'Admission → KMU sees credit', value: '' },
      { id: 'objs', label: 'Extra DelayBuffers per core', value: '' }, { id: 'cap', label: 'Link FIFO capacity, size_for(L−1)', value: '' },
    ]);

    function drawLaunch() {
      const lat = +L.get();
      const extra = lat - 1;
      const svg = VX.dg.svg({ width: 980, height: 292, label: 'Launch bus objects for one core', minWidth: 800 });
      const N = (o) => {
        const g = VX.dg.node(svg, Object.assign({ onClick: () => { showDetail('launch', o.id); VX.dg.setActive(svg, [o.id]); } }, o));
        return g;
      };
      N({ id: 'dom0', x: 8, y: 8, w: 470, h: 276, container: true, tag: 'execution domain 0 (uncore)', label: '', layer: 'simx', onClick: null });
      N({ id: 'domS', x: 498, y: 8, w: 474, h: 276, container: true, tag: 'socket domain (the core\'s)', label: '', layer: 'compute', onClick: null });
      N({ id: 'kmu', x: 24, y: 66, w: 116, h: 64, tag: 'Kmu', label: 'bus_out[i]', sub: 'send(req, 0)', layer: 'control', chiplet: { role: 'coordinator', text: 'coordinator' } });
      const gl = N({ id: 'linkreq', x: 174, y: 66, w: 116, h: 64, tag: 'kmu-link-req', label: 'DelayBuffer', sub: extra ? 'latency ' + extra : 'not built (L=1)', layer: 'simx', cls: extra ? '' : 'simx-off' });
      N({ id: 'lane', x: 324, y: 66, w: 116, h: 64, tag: 'kmu-lane', label: 'RegSlice', sub: 'delay 1', layer: 'simx' });
      N({ id: 'disp', x: 540, y: 66, w: 170, h: 64, tag: 'CtaDispatcher', label: 'bus_in · credit_out', sub: 'pops on admission', layer: 'control', chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
      N({ id: 'cslice', x: 554, y: 196, w: 116, h: 64, tag: 'kmu-credit', label: 'RegSlice', sub: 'delay 1', layer: 'simx' });
      N({ id: 'linkcred', x: 174, y: 196, w: 116, h: 64, tag: 'kmu-link-credit', label: 'DelayBuffer', sub: extra ? 'latency ' + extra : 'not built (L=1)', layer: 'simx', cls: extra ? '' : 'simx-off' });
      // request path
      if (extra) {
        VX.dg.edge(svg, { id: 'e1', from: [140, 98], to: [174, 98] });
        VX.dg.edge(svg, { id: 'e2', from: [290, 98], to: [324, 98] });
      } else {
        VX.dg.edge(svg, { id: 'e1', from: [82, 66], via: [[82, 46], [382, 46]], to: [382, 66], kind: 'ctrl' });
      }
      VX.dg.edge(svg, { id: 'e3', from: [440, 98], to: [540, 98], label: 'send(pkt, 1)', labelAt: [490, 86], chiplet: { role: 'control-link', text: 'control link' }, chipletAt: [490, 116] });
      // credit path
      VX.dg.edge(svg, { id: 'e4', from: [612, 130], to: [612, 196], label: 'send(1, 0)', labelAt: [624, 166], labelAnchor: 'start' });
      if (extra) {
        VX.dg.edge(svg, { id: 'e5', from: [554, 228], to: [290, 228], label: 'send(…, 1)', labelAt: [422, 218], chiplet: { role: 'control-link' } });
        VX.dg.edge(svg, { id: 'e6', from: [174, 228], via: [[82, 228]], to: [82, 130], label: 'try_send(…, 1)', labelAt: [90, 180], labelAnchor: 'start' });
      } else {
        VX.dg.edge(svg, { id: 'e5', from: [554, 228], via: [[82, 228]], to: [82, 130], label: 'send(…, 1)', labelAt: [330, 218], kind: 'ctrl' });
      }
      text(svg, 740, 40, 'request: ' + lat + ' cycle' + (lat > 1 ? 's' : ''), 'simx-txt-s', 'start');
      text(svg, 740, 252, 'credit return: ' + lat + ' cycle' + (lat > 1 ? 's' : ''), 'simx-txt-s', 'start');
      VX.dg.setActive(svg, [current.kind === 'launch' ? current.id : 'kmu']);
      launchBox.replaceChildren(VX.dg.wrap(svg, 'Names are the real `snprintf` names with the core index `i`. The slices keep a 1-cycle crossing; at latency above 1 a `DelayBuffer` is added on the uncore side. Click a box.'));
      const cyc = lat + (lat === 1 ? ' cycle' : ' cycles');
      lm.set('req', cyc); lm.set('cred', cyc); lm.set('objs', extra ? '2' : '0'); lm.set('cap', extra ? String((extra > 1 ? (1 << log2ceil(extra)) : 0) + 2) : 'n/a');
    }

    const memSvg = (() => {
      const svg = VX.dg.svg({ width: 980, height: 292, label: 'Objects between a core and DRAM', minWidth: 800 });
      const N = (o) => VX.dg.node(svg, Object.assign({ onClick: () => { showDetail('mem', o.id); VX.dg.setActive(svg, [o.id]); } }, o));
      N({ id: 'domM0', x: 8, y: 8, w: 964, h: 108, container: true, tag: 'socket domain (one per socket)', label: '', layer: 'compute', onClick: null });
      N({ id: 'domM1', x: 8, y: 160, w: 964, h: 124, container: true, tag: 'execution domain 0 (uncore)', label: '', layer: 'simx', onClick: null });
      N({ id: 'core', x: 30, y: 40, w: 150, h: 62, tag: 'Core', label: 'socket0-core0', sub: 'LSU, I$ port', layer: 'compute' });
      N({ id: 'l1link', x: 230, y: 40, w: 160, h: 62, tag: 'if L1_LINK_LATENCY', label: 'DelayBuffer', sub: 'l1link0-req0', layer: 'simx' });
      N({ id: 'l1', x: 440, y: 40, w: 160, h: 62, tag: 'L1 D$ + arbiter', label: 'CacheCluster', sub: 'dcache, l1_arb0', layer: 'memory' });
      N({ id: 'breq', x: 650, y: 40, w: 160, h: 62, tag: 'boundary stage', label: 'MemReqSlice', sub: 'breq0 (RegSlice)', layer: 'simx' });
      N({ id: 'l2link', x: 650, y: 196, w: 160, h: 62, tag: 'if L2_LINK_LATENCY', label: 'DelayBuffer', sub: 'cluster0-l2link-req0', layer: 'simx' });
      N({ id: 'l2', x: 440, y: 196, w: 160, h: 62, tag: 'per cluster', label: 'Cache (L2)', sub: 'cluster0-l2cache', layer: 'memory' });
      N({ id: 'l3', x: 230, y: 196, w: 160, h: 62, tag: 'per processor', label: 'Cache (L3)', sub: 'l3cache', layer: 'memory', chiplet: { role: 'base-die', text: 'base die' } });
      N({ id: 'dram', x: 30, y: 196, w: 150, h: 62, tag: 'DRAM model', label: 'Memory', sub: 'dram', layer: 'memory', chiplet: { role: 'base-die' } });
      VX.dg.edge(svg, { from: [180, 71], to: [230, 71] });
      VX.dg.edge(svg, { from: [390, 71], to: [440, 71] });
      VX.dg.edge(svg, { from: [600, 71], to: [650, 71] });
      VX.dg.edge(svg, { from: [730, 102], to: [730, 196], label: 'registered crossing', labelAt: [742, 148], labelAnchor: 'start' });
      VX.dg.edge(svg, { from: [650, 227], to: [600, 227] });
      VX.dg.edge(svg, { from: [440, 227], to: [390, 227], chiplet: { role: 'data-link', text: 'data link (no delay yet)' }, chipletAt: [415, 276] });
      VX.dg.edge(svg, { from: [230, 227], to: [180, 227] });
      text(svg, 826, 62, 'requests shown;', 'simx-txt-s', 'start');
      text(svg, 826, 80, 'responses return', 'simx-txt-s', 'start');
      text(svg, 826, 98, 'on a mirror path', 'simx-txt-s', 'start');
      VX.dg.setActive(svg, ['core']);
      return VX.dg.wrap(svg, 'One request path, simplified: a miss goes core → L1 → L2 → L3 → DRAM. Each `-link` is a `DelayBuffer` when its latency knob is non-zero. The memory page covers what the boxes do.');
    })();

    drawLaunch();
    showDetail('launch', 'kmu');
    const tabs = VX.tabs([
      { id: 'launch', label: 'Launch bus (one core)', render: () => h('div', null,
        VX.ui.panel('Control-link latency', [L]), lm.el, launchBox) },
      { id: 'mem', label: 'Core to DRAM (one miss)', render: () => memSvg },
    ], { onChange: (i) => { const k = i === 0 ? 'launch' : 'mem'; showDetail(k, k === 'launch' ? 'kmu' : 'core'); } });

    return VX.section({
      id: 'graph', title: 'A real object graph',
      intro: 'These are the real objects and names that `ProcessorImpl`, `Cluster` and `Socket` build. Every box is a [[simobject]]; every arrow is a [[simchannel]] bind. The shaded regions are [[execution-domain]]s: the places where a chain must pass through a [[regslice]]. Click a box for its class, its domain, its capacity and the line that builds it.',
    },
      tabs, detail,
      RB('The launch bus is built in one loop of the `ProcessorImpl` constructor. This is the code behind the first diagram:'),
      ex('launchBus'),
      VX.callout({ kind: 'chiplet', title: 'Where the study sits on this graph', body: 'The coordinator is the single `Kmu`; each compute chiplet is a `Cluster` with its sockets. Commit `532d749` added the two `DelayBuffer`s per core around the launch bus, which is the control link {{sim/simx/processor.cpp:96-100}}. The planned data link ({{project/docs/checkin.md:46}}) would sit where each cluster\'s memory ports bind to the L3, which today is a direct bind {{sim/simx/processor.cpp:179-180}}.' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 7. Writing a SimObject
  function writeSection() {
    const tabs = [
      { id: 'skeleton', label: 'Skeleton', render: () => h('div', null,
        RB('Every module has this shape. The design doc\'s examples are the canonical pair: the empty shell, then a module that moves packets from an input channel to an output channel.'),
        ex('myunit'), ex('myfifo'),
        RB([
          '**Recipe**',
          '1. Derive from `SimObject<Self>`; add `using Ptr = std::shared_ptr<Self>`. Declare channels as members and pass `this` as their owner. Arrays use `make_sim_channels<Pkt, N>(this)`.',
          '2. Put `on_tick()` and `on_reset()` under `protected:` and add `friend class SimObject<Self>`.',
          '3. In `on_tick()`: read inputs with `empty()`/`peek()`/`pop()`; before you send, check `full()` on the output or use `try_send`; choose the delay (default 1).',
          '4. Create it with `Self::Create(name, …)`, and **bind** channels at elaboration, in the constructor of the object that owns the topology. Creation order sets tick order.',
          '5. Under a socket, the object inherits the socket\'s domain automatically. If its output leaves the domain, add a [[regslice]].',
          '6. If the object only owns channels, leave `on_tick()` out. If it holds state, `on_reset()` must clear its queues and counters.',
        ].join('\n')),
        RB('A real `on_tick` to read next is the KMU\'s. Its first lines drain returned credits and put the object to sleep when no launch is running; the rest is the launch page.'),
        ex('kmuTick'),
        VX.refs(['sim/simx/kmu/kmu.cpp:109', 'sim/simx/kmu/kmu.cpp:132', 'sim/simx/kmu/kmu.cpp:154', 'sim/simx/kmu/kmu.h:43']),
        VX.callout({ kind: 'note', body: 'Common-pattern recipes (an array of channels, a pure plumbing object, snooping with `tx_callback`, deferred work with `SimPlatform::schedule`) are in {{docs/designs/simobject.md:343}}.' }),
      ) },
      { id: 'reset', label: 'Reset and launches', render: () => h('div', null,
        RB([
          '`SimPlatform` has two resets, and which one a launch uses decides what survives it. `reset()` is a cold start. `reset_launch()` is for a launch that follows a data transfer: **the hardware does not reset between a transfer and the launch**, so a transfer\'s line fills may still be in flight in the memory side when the kernel starts. Objects built under a [[launch-keep-scope]] carry their state and in-flight events across it.',
          '`ProcessorImpl::launch_reset()` picks: with no CP port on the last-level cache it calls `reset()`; otherwise it fences the CP\'s writes, drains the port, and calls `reset_launch()` {{sim/simx/processor.cpp:433-448}}.',
        ].join('\n\n')),
        VX.table({
          compact: true,
          columns: [{ key: 'what', label: '' }, { key: 'full', label: 'reset() (cold)' }, { key: 'launch', label: 'reset_launch() (CP launch)' }, { key: 'refs', label: 'Source', render: (r) => VX.refs(r.refs) }],
          rows: D.resetRows,
        }),
        RB('Which objects are kept? The ones built inside a `LaunchKeepScope`: the DRAM `Memory` and the `l3cache` ({{sim/simx/processor.cpp:59}}, {{sim/simx/processor.cpp:127}}), each cluster\'s L2 when the CP writes into it ({{sim/simx/cluster.cpp:85}}), and the CP\'s cache port ({{sim/simx/processor.cpp:208}}). Everything else, the KMU, the cores, the slices and the L1s, is reset. `on_reset` must therefore leave an object in a state a new launch can start from; `RegSlice::on_reset` refills its credits for that reason.'),
        ex('resetLaunch'), ex('keepScope'),
        VX.callout({ kind: 'warn', title: 'Reset only from quiescence', body: '`reset()` drops undelivered events without unwinding their slot reservations, so callers reset only when `idle()` is true ({{sim/common/simobject.h:1228-1230}}). The platform does not reset `inflight_count`.' }),
      ) },
      { id: 'checklist', label: 'Checklist', render: () => RB([
        '- **Never reach across the hierarchy.** No `parent()->…`, no sibling calls. Add a channel or an event link instead ({{docs/designs/simobject.md:29}}).',
        '- **Do not read another domain\'s `full()` or `size()`.** Use `RegSlice` credits or an event link. Across a domain a send needs delay ≥ 1 ({{sim/common/simobject.h:756}}).',
        '- **Check before you send.** `send` asserts the channel is not full; `try_send` returns false. In the functional kernel `full()` is always false, so a missing check shows up only in timed builds ({{docs/designs/simobject.md:494}}).',
        '- **Do not hand-roll termination.** Use `SimPlatform::idle()`; a launch is over only when the cores are idle **and** the platform is ({{sim/simx/processor.cpp:384}}).',
        '- **Only call `tick_sleep()` when nothing is queued or in flight toward you.** `size()` includes packets still in flight, which is why `DelayBuffer` and `RegSlice` test `In.size() == 0` ({{sim/simx/regslice.h:65}}).',
        '- **Creation order is behavior.** If two objects interact by a delay-0 send or by `full()` checks in the same cycle, their order changes the result. Prefer delay ≥ 1 or [[registered-ready]].',
        '- **Lint.** No `std::atomic`, threads, locks, `cross_call` or `->domain()` in `sim/simx` ({{ci/check_simx_mt_boundary.sh:38-48}}).',
        '- **Link by reference, not by `shared_ptr`.** Module-to-module pointers are raw pointers or `weak_ptr`; the platform owns the objects ({{docs/designs/simobject.md:423}}).',
      ].join('\n')) },
    ];
    return VX.section({
      id: 'write', title: 'Writing a SimObject',
      intro: 'A skeleton, what survives a reset, and the rules that keep a new module correct under serial and parallel runs. For where to add one in practice, see [SimX in practice](#/practice).',
    }, VX.tabs(tabs));
  }

  // ---------------------------------------------------------------------------------------------
  VX.pages.register({
    id: 'simx', title: 'SimX engine', group: 'simx', order: 60, layer: 'simx',
    summary: 'SimObject, SimChannel, the SimPlatform tick loop, RegSlice, DelayBuffer and the Cardinal Rule.',
    render(root, ctx) {
      root.append(
        h('style', null, CSS),
        VX.pageHead({
          kicker: 'SimX framework',
          title: 'The SimX engine',
          lede: 'Every box in [[simx]] is a [[simobject]] and every wire is a [[simchannel]]: the send delay is the latency and the capacity is the backpressure. A global [[simplatform]] ticks the objects in creation order, then delivers the packets that are due. This page makes those rules exact, then lets you test them.',
        }),
        ruleSection(),
        blocksSection(),
        channelSection(ctx),
        tickSection(ctx),
        linksSection(ctx),
        graphSection(ctx),
        writeSection(),
      );
    },
  });
})();
