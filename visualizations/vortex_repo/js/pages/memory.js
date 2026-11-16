/* Memory hierarchy page (owner: E). Data and the rule sets for the small simulators live in data/memory.js. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.memory;

  const clog2 = (n) => (n <= 1 ? 0 : Math.ceil(Math.log2(n)));
  const isPow2 = (n) => n > 0 && (n & (n - 1)) === 0;
  const hex = (n) => '0x' + n.toString(16);
  const csv = (a) => a.join(', ');

  const CSS = `
  .memory-split { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .memory-detail h3 { margin: 0 0 4px; font-size: 1.05rem; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .memory-detail .memory-state { margin: 6px 0; padding: 6px 10px; border-left: 3px solid var(--c-memory); background: var(--surface-2); border-radius: 4px; font-size: .9rem; }
  .memory-detail p { margin: 6px 0; }
  .dg-node.memory-bypass > rect { stroke-dasharray: 5 4; fill: transparent; }
  .dg-node.memory-off > rect { stroke-dasharray: 2 3; fill: transparent; opacity: .7; }
  .memory-msg .panel-title { display: flex; gap: 8px; align-items: center; }
  .memory-note { color: var(--text-2); font-size: .86rem; margin: 0 0 6px; }
  .memory-bits { display: flex; width: 100%; border: 1px solid var(--border-strong); border-radius: 5px; overflow: hidden; font: 600 .72rem var(--mono); margin: 8px 0 2px; }
  .memory-bits > span { padding: 5px 0; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip; border-right: 1px solid var(--surface); color: var(--text); }
  .memory-bits > span:last-child { border-right: 0; }
  .memory-bits .b-tag { background: color-mix(in srgb, var(--c-memory) 28%, var(--surface)); }
  .memory-bits .b-set { background: color-mix(in srgb, var(--c-compute) 28%, var(--surface)); }
  .memory-bits .b-bank { background: color-mix(in srgb, var(--c-control) 30%, var(--surface)); }
  .memory-bits .b-word { background: color-mix(in srgb, var(--c-simx) 28%, var(--surface)); }
  .memory-bits .b-byte { background: var(--surface-3); }
  .memory-bitnums { display: flex; width: 100%; font: .68rem var(--mono); color: var(--text-3); }
  .memory-bitnums > span { text-align: center; overflow: hidden; white-space: nowrap; }
  .memory-lane { display: inline-block; min-width: 1.7em; padding: 0 5px; margin: 1px 2px 1px 0; text-align: center; border-radius: 4px; border: 1px solid var(--border-strong); font: 600 .78rem var(--mono); background: var(--surface-2); }
  .memory-lane.r0 { background: color-mix(in srgb, var(--c-memory) 24%, var(--surface)); }
  .memory-lane.r1 { background: color-mix(in srgb, var(--c-compute) 26%, var(--surface)); }
  .memory-lane.r2 { background: color-mix(in srgb, var(--c-control) 28%, var(--surface)); }
  .memory-lane.r3 { background: color-mix(in srgb, var(--c-simx) 26%, var(--surface)); }
  .memory-lane.r4 { background: color-mix(in srgb, var(--c-config) 22%, var(--surface)); }
  .memory-lane.r5 { background: color-mix(in srgb, var(--c-kernel) 26%, var(--surface)); }
  .memory-lane.r6 { background: color-mix(in srgb, var(--c-test) 28%, var(--surface)); }
  .memory-lane.r7 { background: color-mix(in srgb, var(--c-app) 24%, var(--surface)); }
  .memory-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 6px 0; color: var(--text-2); }
  .memory-legend i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 5px; vertical-align: -2px; border: 1px solid var(--border-strong); }
  .memory-legend .b-tag { background: color-mix(in srgb, var(--c-memory) 28%, var(--surface)); }
  .memory-legend .b-set { background: color-mix(in srgb, var(--c-compute) 28%, var(--surface)); }
  .memory-legend .b-bank { background: color-mix(in srgb, var(--c-control) 30%, var(--surface)); }
  .memory-legend .b-word { background: color-mix(in srgb, var(--c-simx) 28%, var(--surface)); }
  .memory-legend .b-byte { background: var(--surface-3); }
  .memory-knobs code { white-space: normal; overflow-wrap: anywhere; }
  .memory-result { font: 600 1rem var(--mono); }
  .memory-result .k-Shared { color: var(--c-memory); }
  .memory-result .k-Global { color: var(--c-compute); }
  .memory-result .k-IO { color: var(--c-control); }
  .memory-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; align-items: start; }
  .memory-filter { display: flex; gap: 10px; flex-wrap: wrap; align-items: end; margin: 8px 0; }
  .memory-filter .ctrl { min-width: 160px; }
  `;

  // ---------------------------------------------------------------- shared state

  const S = {
    icache: true, dcache: true, lmem: true, l2: false, l3: false, clusters: 1, cores: 1,
    l1link: 0, l2link: 0,
  };
  const subs = [];
  function setS(patch) { Object.assign(S, patch); subs.forEach((f) => f()); }

  // Rule set R1 (data/memory.js): role and write policy per level.
  function roles(c) {
    const dIsLlc = !c.l2 && !c.l3;
    const l2IsLlc = c.l2 && !c.l3;
    const singleCore = c.cores === 1 && c.clusters === 1;
    const singleCluster = c.clusters === 1;
    return {
      icache: { on: c.icache, llc: false, wb: false, lazy: false },
      dcache: { on: c.dcache, llc: c.dcache && dIsLlc, wb: dIsLlc && singleCore, lazy: dIsLlc && singleCore },
      l2: { on: c.l2, llc: l2IsLlc, wb: l2IsLlc && singleCluster, lazy: l2IsLlc && singleCluster },
      l3: { on: c.l3, llc: c.l3, wb: c.l3, lazy: c.l3 },
    };
  }

  function stateTag(r) {
    if (!r.on) return 'bypass';
    return (r.wb ? 'write-back' : 'write-through') + (r.llc ? ' · LLC' : '');
  }

  // ---------------------------------------------------------------- hierarchy diagram

  function nodeTexts(cfg) {
    const R = roles(cfg);
    const lat = (n) => (n ? n + ' cy each way' : 'wire (0)');
    const cacheSub = (r, on, off) => (r.on ? on : off);
    return {
      R,
      dcache: { tag: stateTag(R.dcache), sub: cacheSub(R.dcache, '64 B line', 'MemArbiter only'), cls: R.dcache.on ? '' : 'memory-bypass' },
      icache: { tag: stateTag(R.icache), sub: cacheSub(R.icache, '64 B line', 'MemArbiter only'), cls: R.icache.on ? '' : 'memory-bypass' },
      l2: { tag: stateTag(R.l2), sub: cacheSub(R.l2, 'line 128 / sector 64', 'MemArbiter only'), cls: R.l2.on ? '' : 'memory-bypass' },
      l3: { tag: stateTag(R.l3), sub: cacheSub(R.l3, 'line 128 / sector 64', 'MemArbiter only'), cls: R.l3.on ? '' : 'memory-bypass' },
      l1link: { sub: lat(cfg.l1link), cls: cfg.l1link ? '' : 'memory-off' },
      l2link: { sub: lat(cfg.l2link), cls: cfg.l2link ? '' : 'memory-off' },
    };
  }

  function drawHierarchy(cfg, { onSelect, selected } = {}) {
    const T = nodeTexts(cfg);
    const svg = VX.dg.svg({ width: 900, height: 574, label: 'SimX memory hierarchy: LSU to DRAM', minWidth: 780 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);
    const click = (id) => (onSelect ? () => onSelect(id) : undefined);
    const note = (x, y, str, w) => VX.dg.text(svg, x, y, str, { cls: 'dg-sub', maxChars: w || 44, lineHeight: 14 });

    // bands
    N({ id: 'b-core', x: 10, y: 14, w: 880, h: 156, container: true, tag: 'Core', layer: 'compute' });
    N({ id: 'b-socket', x: 10, y: 190, w: 880, h: 104, container: true, tag: 'Socket', layer: 'compute' });
    N({ id: 'b-cluster', x: 10, y: 324, w: 880, h: 100, container: true, tag: 'Cluster', layer: 'compute',
      chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
    N({ id: 'b-proc', x: 10, y: 454, w: 880, h: 100, container: true, tag: 'Processor', layer: 'compute' });

    // core band
    N({ id: 'lsu', x: 24, y: 50, w: 124, h: 52, label: 'LsuUnit', sub: 'LsuReq per beat', layer: 'compute', onClick: click('lsu') });
    N({ id: 'sw', x: 170, y: 50, w: 150, h: 52, label: 'LocalMemSwitch', sub: 'lane split by address', layer: 'memory', onClick: click('sw') });
    N({ id: 'co', x: 342, y: 50, w: 190, h: 52, label: 'MemCoalescer', sub: 'else LsuMemAdapter', layer: 'memory', onClick: click('co') });
    N({ id: 'lmem', x: 170, y: 118, w: 150, h: 44, label: 'LocalMem', sub: cfg.lmem ? 'Shared lanes, banked' : 'unused: LMEM off',
      layer: 'memory', cls: cfg.lmem ? '' : 'memory-off', onClick: click('lmem') });
    N({ id: 'fetch', x: 690, y: 50, w: 180, h: 52, label: 'Core::fetch', sub: 'one I$ port per slice', layer: 'compute', onClick: click('fetch') });
    E({ id: 'e-lsu-sw', from: [148, 76], to: [170, 76] });
    E({ id: 'e-sw-co', from: [320, 76], to: [342, 76] });
    E({ id: 'e-sw-lmem', from: [245, 102], to: [245, 118] });
    E({ id: 'e-co-l1link', from: [437, 102], to: [437, 228], label: 'MemReq per channel', labelAt: [449, 150], labelAnchor: 'start' });
    E({ id: 'e-fetch-ic', from: [780, 102], to: [780, 228], label: 'MemReq per fetch', labelAt: [768, 150], labelAnchor: 'end' });

    // socket band
    N({ id: 'l1link', x: 387, y: 228, w: 100, h: 56, label: 'L1 link', sub: T.l1link.sub, layer: 'memory', cls: T.l1link.cls, onClick: click('l1link') });
    N({ id: 'dcache', x: 512, y: 228, w: 160, h: 56, tag: T.dcache.tag, label: 'L1 D$', sub: T.dcache.sub, layer: 'memory', cls: T.dcache.cls, onClick: click('dcache') });
    N({ id: 'icache', x: 690, y: 228, w: 180, h: 56, tag: T.icache.tag, label: 'L1 I$', sub: T.icache.sub, layer: 'memory', cls: T.icache.cls, onClick: click('icache') });
    E({ id: 'e-l1link-dc', from: [487, 256], to: [512, 256] });
    note(24, 252, 'Each L1 is a CacheCluster: one unit per four cores of the socket, shared through a round-robin arbiter. The link is on D$ ports only.', 44);

    // cluster band
    N({ id: 'l2link', x: 512, y: 358, w: 104, h: 56, label: 'L2 link', sub: T.l2link.sub, layer: 'memory', cls: T.l2link.cls, onClick: click('l2link') });
    N({ id: 'l2', x: 640, y: 358, w: 190, h: 56, tag: T.l2.tag, label: 'L2', sub: T.l2.sub, layer: 'memory', cls: T.l2.cls, onClick: click('l2') });
    E({ id: 'e-dc-l2link', from: [552, 284], to: [552, 358], label: 'l1_arb + RegSlice', labelAt: [542, 335], labelAnchor: 'end' });
    E({ id: 'e-ic-l2link', from: [780, 284], via: [[780, 309], [590, 309]], to: [590, 358] });
    E({ id: 'e-l2link-l2', from: [616, 386], to: [640, 386] });
    note(24, 380, 'One Cache per cluster. The link is built even when the L2 is disabled.', 44);

    // processor band
    N({ id: 'l3', x: 520, y: 488, w: 180, h: 56, tag: T.l3.tag, label: 'L3', sub: T.l3.sub, layer: 'memory', cls: T.l3.cls, onClick: click('l3'),
      chiplet: { role: 'base-die' } });
    N({ id: 'dram', x: 724, y: 488, w: 150, h: 56, label: 'Memory', sub: 'DramSim', layer: 'memory', onClick: click('dram'),
      chiplet: { role: 'base-die', text: 'base die: L3 + DRAM' } });
    E({ id: 'e-l2-l3', from: [680, 414], to: [680, 488], label: 'processor.cpp:179-180', labelAt: [692, 432], labelAnchor: 'start',
      chiplet: { role: 'data-link', text: 'data link (no setting)' }, chipletAt: [790, 449] });
    E({ id: 'e-l3-dram', from: [700, 516], to: [724, 516] });
    note(24, 510, 'One L3 input per (cluster, L2 memory port), bound directly. One DRAM channel per memory bank.', 44);

    if (selected) VX.dg.setActive(svg, [selected]);
    return svg;
  }

  // A compact picture of just the request path, for the stepper.
  function drawPath(cfg) {
    const T = nodeTexts(cfg);
    const svg = VX.dg.svg({ width: 900, height: 214, label: 'The path a global load takes', minWidth: 780 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);
    const y1 = 14, y2 = 130, h1 = 56;
    N({ id: 'lsu', x: 10, y: y1, w: 150, h: h1, label: 'LsuUnit', sub: 'LsuReq + tag', layer: 'compute' });
    N({ id: 'sw', x: 188, y: y1, w: 150, h: h1, label: 'LocalMemSwitch', sub: 'lane split by address', layer: 'memory' });
    N({ id: 'co', x: 366, y: y1, w: 160, h: h1, label: 'MemCoalescer', sub: 'LsuReq → MemReq', layer: 'memory' });
    N({ id: 'l1link', x: 554, y: y1, w: 150, h: h1, label: 'L1 link', sub: T.l1link.sub, layer: 'memory', cls: T.l1link.cls });
    N({ id: 'dcache', x: 732, y: y1, w: 158, h: h1, tag: T.dcache.tag, label: 'L1 D$', sub: T.dcache.sub, layer: 'memory', cls: T.dcache.cls });
    N({ id: 'l2link', x: 10, y: y2, w: 150, h: h1, label: 'L2 link', sub: T.l2link.sub, layer: 'memory', cls: T.l2link.cls });
    N({ id: 'l2', x: 188, y: y2, w: 160, h: h1, tag: T.l2.tag, label: 'L2', sub: T.l2.sub, layer: 'memory', cls: T.l2.cls,
      chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
    N({ id: 'l3', x: 490, y: y2, w: 150, h: h1, tag: T.l3.tag, label: 'L3', sub: T.l3.sub, layer: 'memory', cls: T.l3.cls,
      chiplet: { role: 'base-die' } });
    N({ id: 'dram', x: 690, y: y2, w: 150, h: h1, label: 'Memory', sub: 'DramSim', layer: 'memory', chiplet: { role: 'base-die', text: 'base die: L3 + DRAM' } });
    E({ id: 'e-lsu-sw', from: [160, y1 + 28], to: [188, y1 + 28] });
    E({ id: 'e-sw-co', from: [338, y1 + 28], to: [366, y1 + 28] });
    E({ id: 'e-co-l1link', from: [526, y1 + 28], to: [554, y1 + 28] });
    E({ id: 'e-l1link-dc', from: [704, y1 + 28], to: [732, y1 + 28] });
    E({ id: 'e-dc-l2link', from: [811, y1 + h1], via: [[811, 100], [85, 100]], to: [85, y2], label: 'l1_arb + RegSlice, via the socket memory port', labelAt: [450, 92] });
    E({ id: 'e-l2link-l2', from: [160, y2 + 28], to: [188, y2 + 28] });
    E({ id: 'e-l2-l3', from: [348, y2 + 28], to: [490, y2 + 28], label: 'processor.cpp:179-180', labelAt: [419, y2 + 14],
      chiplet: { role: 'data-link', text: 'data link' }, chipletAt: [419, y2 + 46] });
    E({ id: 'e-l3-dram', from: [640, y2 + 28], to: [690, y2 + 28] });
    return svg;
  }

  function mapConfigPanel(onChange) {
    const tI = VX.ui.toggle({ label: 'L1 I$', value: S.icache, hint: 'ICACHE_ENABLE', onChange: (v) => onChange({ icache: v }) });
    const tD = VX.ui.toggle({ label: 'L1 D$', value: S.dcache, hint: 'DCACHE_ENABLE', onChange: (v) => onChange({ dcache: v }) });
    const tM = VX.ui.toggle({ label: 'Local memory', value: S.lmem, hint: 'LMEM_ENABLE', onChange: (v) => onChange({ lmem: v }) });
    const t2 = VX.ui.toggle({ label: 'L2', value: S.l2, hint: 'L2_ENABLE', onChange: (v) => onChange({ l2: v }) });
    const t3 = VX.ui.toggle({ label: 'L3', value: S.l3, hint: 'L3_ENABLE', onChange: (v) => onChange({ l3: v }) });
    const sCl = VX.ui.select({ label: 'Clusters', options: [1, 2, 4], value: S.clusters, hint: 'NUM_CLUSTERS', onChange: (v) => onChange({ clusters: +v }) });
    const sCo = VX.ui.select({ label: 'Cores per cluster', options: [1, 4], value: S.cores, hint: 'NUM_CORES; SOCKET_SIZE 1', onChange: (v) => onChange({ cores: +v }) });
    return { panel: VX.ui.panel('Which levels are enabled', [tI, tD, tM, t2, t3, sCl, sCo]), ctl: { tI, tD, tM, t2, t3, sCl, sCo } };
  }

  function rolesTable(cfg) {
    const R = roles(cfg);
    const rows = [
      { lvl: 'L1 I$', r: R.icache, wp: 'write-through (config)', ls: '64 B line, 64 B sector', cite: '{{sim/simx/socket.cpp:71}}' },
      { lvl: 'L1 D$', r: R.dcache, wp: R.dcache.wb ? 'write-back' : 'write-through', ls: '64 B line, 64 B sector', cite: '{{VX_config.toml:278}}' },
      { lvl: 'L2', r: R.l2, wp: R.l2.wb ? 'write-back' : 'write-through', ls: R.l2.on ? '128 B line, 64 B sector' : 'upstream granule (64 B)', cite: '{{VX_config.toml:333}}' },
      { lvl: 'L3', r: R.l3, wp: R.l3.wb ? 'write-back' : 'write-through', ls: R.l3.on ? '128 B line, 64 B sector' : 'upstream granule', cite: '{{VX_config.toml:358}}' },
    ];
    return VX.table({
      compact: true,
      columns: [
        { key: 'lvl', label: 'Level' },
        { key: 'state', label: 'State', render: (r) => (r.r.on ? 'enabled: banks, tags, MSHR' : '**bypass**: one arbiter, no state') },
        { key: 'role', label: 'Role', render: (r) => (!r.r.on ? '-' : r.r.llc ? 'last-level cache: runs atomics' : 'forwards atomics') },
        { key: 'wp', label: 'Write policy', render: (r) => (r.r.on ? r.wp : '-') },
        { key: 'ls', label: 'Line / sector', render: (r) => r.ls },
        { key: 'cite', label: 'Rule' },
      ],
      rows,
    });
  }

  function coherenceNote(cfg) {
    const out = [];
    if (cfg.cores > 1 && !cfg.l2) out.push('There is no cache shared between the cores of this cluster. The design doc says that with more than one core and no L2, each socket drains to memory independently and stores are lost {{docs/designs/cache_subsystem.md:95-99}}.');
    if (cfg.clusters > 1 && !cfg.l3) out.push('There is no cache shared between clusters. The same argument makes the L3 mandatory across clusters {{docs/designs/cache_subsystem.md:98-99}}.');
    return out.length ? VX.callout({ kind: 'warn', title: 'No shared level', body: out.join('\n\n') }) : null;
  }

  function detailPanel(id, cfg) {
    const n = D.nodes[id];
    const R = roles(cfg);
    const kids = [
      h('h3', null, VX.pill(n.layer === 'compute' ? 'core / compute' : 'memory', n.layer), n.title, h('span', { class: 'small muted mono' }, n.cls)),
      VX.richBlock(n.does),
    ];
    if (n.cache) {
      const r = R[n.cache];
      const txt = !r.on
        ? '**Right now: bypass.** This level is disabled, so the object holds one arbiter and nothing else. Requests pass straight through.'
        : '**Right now: enabled**, ' + (r.llc ? 'the last-level cache' : 'not the last-level cache') + ', ' + (r.wb ? 'write-back' + (r.lazy ? ' with lazy fetch' : '') : 'write-through') + '.';
      kids.push(h('div', { class: 'memory-state' }, VX.rich(txt)));
    }
    if (id === 'l1link' || id === 'l2link') {
      const v = id === 'l1link' ? cfg.l1link : cfg.l2link;
      kids.push(h('div', { class: 'memory-state' }, VX.rich(v ? '**Right now: ' + v + ' cycles each way.** Two `DelayBuffer`s per port are built.' : '**Right now: 0.** No buffer is built; the channels are bound directly.')));
    }
    kids.push(VX.richBlock('**Wiring.** ' + n.wires), VX.richBlock('**Knobs.** ' + n.knobs), VX.refs(n.simx));
    if (n.rtl && n.rtl.length) {
      kids.push(h('div', { class: 'rtl-only refs' }, h('span', { class: 'small muted', style: { alignSelf: 'center' } }, 'RTL counterpart:'), n.rtl.map((r) => VX.ref(r))));
    }
    if (n.page) kids.push(h('p', { class: 'small' }, VX.rich('[' + n.page[1] + '](' + n.page[0] + ')')));
    return h('div', { class: 'panel memory-detail' }, kids);
  }

  function mapSection(ctx) {
    let selected = 'dcache';
    const figure = h('div');
    const rolesBox = h('div');
    const detailBox = h('div');
    const warnBox = h('div');

    function select(id) { selected = id; redraw(); }
    function redraw() {
      const svg = drawHierarchy(S, { onSelect: select, selected });
      VX.clear(figure).append(VX.dg.wrap(svg, 'Solid boxes are enabled; dashed boxes are disabled levels, which still exist as pass-throughs. Click a box for its SimX class, wiring and knobs. Turn on **Chiplet overlay** to see which part becomes a compute chiplet and where the data link sits.'));
      VX.clear(rolesBox).append(rolesTable(S));
      VX.clear(detailBox).append(detailPanel(selected, S));
      VX.clear(warnBox).append(coherenceNote(S) || '');
    }
    const cp = mapConfigPanel((patch) => setS(patch));
    subs.push(() => {
      cp.ctl.tI.set(S.icache); cp.ctl.tD.set(S.dcache); cp.ctl.tM.set(S.lmem); cp.ctl.t2.set(S.l2); cp.ctl.t3.set(S.l3);
      cp.ctl.sCl.set(S.clusters); cp.ctl.sCo.set(S.cores);
      redraw();
    });
    redraw();
    return VX.section({
      id: 'map', title: 'The hierarchy, as SimX builds it',
      intro: 'Every box is a `SimObject` and every arrow a `SimChannel` bound in a constructor: `Core`, `Socket`, `Cluster` and `ProcessorImpl`. A **global** access travels down the picture from the LSU to DRAM; a **shared-memory** access stops at `LocalMem` and never reaches a cache. The toggles rebuild the picture the way the toml knobs would.',
    },
    cp.panel, figure, warnBox, h('div', { class: 'memory-split' }, rolesBox, detailBox),
    VX.callout({ kind: 'chiplet', title: 'Where the study cuts', body: 'A **compute chiplet** is a cluster: its cores, L1s and L2. The **base die** holds the L3 and the DRAM model. The cluster\'s memory ports reach the L3 through `processor.cpp:179-180`, which is the **data link** {{sim/simx/processor.cpp:179-180}}. Every build in the study turns L2 and L3 on and keeps total L2 constant ({{project/docs/engineering_decisions.md:167-171|D5}}, {{project/scripts/sgemm_sweep.sh:10}}).' }));
  }

  // ---------------------------------------------------------------- bypass section

  function bypassSection() {
    const ex = D.excerpts;
    const cb = (e) => VX.codeblock({ title: e.title, ref: e.ref, code: e.code, lang: 'cpp' });
    return VX.section({
      id: 'bypass', title: 'A disabled level is a pass-through, not a missing box',
      intro: 'There is no conditional instantiation in SimX. Turning a cache off still builds the object; the `Cache` is configured with `bypass = true`. Its constructor then wires one round-robin arbiter from the core ports to the memory ports and returns, so there are no banks, no tags and no [[mshr|MSHRs]]. This is the [[cache-bypass]] the L2 and L3 toggles above show.',
    },
    VX.table({
      compact: true,
      columns: [{ key: 'lvl', label: 'Level' }, { key: 'how', label: 'How it becomes a bypass' }],
      rows: D.bypassRows,
    }),
    VX.tabs([
      { id: 'c0', label: 'CacheCluster', render: () => cb(ex.cluster0) },
      { id: 'impl', label: 'Cache::Impl', render: () => cb(ex.impl) },
      { id: 'arb', label: 'The arbiter', render: () => cb(ex.arb) },
      { id: 'tick', label: 'tick and reset', render: () => cb(ex.tick) },
    ]),
    VX.richBlock([
      'What follows from that code:',
      '',
      '- **No state and no timing of its own.** `tick` and `reset` return at once {{sim/simx/mem/cache.cpp:3207}} {{sim/simx/mem/cache.cpp:3216}}. When the input and output counts are equal, the arbiter is only a channel bind. Otherwise it is an arbiter with one cycle each way once there are more than two inputs or outputs {{sim/simx/types.h:1860-1862}}.',
      '- **The link stays.** The L1 and L2 links are wires in the parent, so a disabled L2 still has its `DelayBuffer` pair in front of it {{sim/simx/cluster.cpp:190-196}}.',
      '- **Geometry follows the level above.** A disabled L2 or L3 takes its line and sector size from the upstream level {{VX_config.toml:81-89}}.',
      '- **The last-level role moves down.** `is_llc` is computed from the enables, so with L2 and L3 off the D$ is the LLC and executes atomics {{sim/simx/socket.cpp:108}} {{sim/simx/cluster.cpp:102}} {{sim/simx/processor.cpp:144}}.',
    ].join('\n')),
    VX.callout({ kind: 'warn', title: 'Two different "bypass" mechanisms', body: 'Every **enabled** L1, L2 and L3 also has a non-cacheable layer: requests flagged `io` are split off by the port arbiter and go to memory through a priority arbiter without touching a bank {{sim/simx/mem/cache.cpp:3261-3266}} {{sim/simx/mem/cache.cpp:3533-3543}}. That is separate from the `bypass` of a disabled level. In the code, "bypass" without a qualifier can mean either.' }),
    VX.callout({ kind: 'rtl', body: 'The RTL has the same shape: `VX_cache_cluster` derives `PASSTHRU = (NUM_UNITS == 0)` {{hw/rtl/cache/VX_cache_cluster.sv:83}}, and `VX_cache_wrap` instantiates `VX_cache_bypass` for a disabled L2 or L3 {{hw/rtl/cache/VX_cache_wrap.sv:106}}.' }),
    VX.callout({ kind: 'chiplet', title: 'What this means for the data link', body: 'With L2 and L3 on, the L3 is the LLC, so the D$ and L2 are write-through and only the L3 is write-back {{VX_config.toml:278}} {{VX_config.toml:333}} {{VX_config.toml:358}}. Every store therefore crosses the L2 → L3 binding as a `MemReq` with data, in addition to every L2 fill. The L3 then writes to DRAM only on eviction or flush.' }));
  }

  // ---------------------------------------------------------------- journey

  function msgPanel(msg) {
    return h('div', { class: 'panel memory-msg' },
      h('div', { class: 'panel-title' }, VX.pill(msg.kind, 'memory'), ' message state at this step'),
      msg.note ? h('p', { class: 'memory-note' }, VX.rich(msg.note)) : null,
      VX.table({
        compact: true,
        columns: [{ key: 'f', label: 'Field', render: (r) => '`' + r[0] + '`' }, { key: 'v', label: 'Value', render: (r) => r[1] }, { key: 'n', label: 'Notes', render: (r) => r[2] }],
        rows: msg.rows,
      }));
  }

  function journeySection(ctx) {
    const jcfg = () => Object.assign({}, S, { icache: true, dcache: true, lmem: true, l2: true, l3: true, clusters: 1, cores: 1 });
    const figure = h('div');
    const msgBox = h('div');
    let current = 0;

    function draw() {
      const svg = drawPath(jcfg());
      VX.clear(figure).append(VX.dg.wrap(svg, 'The walk-through assumes L1, L2 and L3 are all enabled, as in the study\'s builds. In the stock config L2 and L3 are off: their steps collapse into a pass-through (see the previous section).'));
      VX.dg.setActive(svg, D.steps[current].hl, { dimOthers: true });
      return svg;
    }
    const stepper = VX.stepper({
      title: 'A load that misses in every cache', steps: D.steps.map((s) => ({
        title: s.title, tag: s.tag, layer: s.layer, refs: s.refs,
        body: [VX.richBlock(s.body), s.code ? VX.codeblock({ ref: s.code.ref, code: s.code.text, lang: 'cpp' }) : null,
          s.chiplet ? VX.callout({ kind: 'chiplet', body: s.chiplet }) : null],
      })),
      autoplayMs: 6000, ctx,
      onStep(i) {
        current = i;
        const svg = figure.querySelector('svg');
        if (svg) VX.dg.setActive(svg, D.steps[i].hl, { dimOthers: true });
        VX.clear(msgBox).append(msgPanel(D.steps[i].msg));
      },
    });
    draw();
    subs.push(() => { draw(); });
    VX.clear(msgBox).append(msgPanel(D.steps[0].msg));
    return VX.section({
      id: 'journey', title: 'A load that misses everywhere',
      intro: 'One warp-wide `lw` follows the real code path: LSU, switch, coalescer, three cache levels, DRAM, and the response back up. Step through it; the picture highlights where the request is. The tag, MSHR and fill steps cite the lines that do them. Addresses and ids are illustrative; the field names and the sequence are the code\'s.',
    }, figure, stepper.el, msgBox,
    VX.callout({ kind: 'simx', body: 'Time is not drawn. Each hop costs what its channel delay says: a bank pipeline of `latency` cycles, `MEM_REQ_DELAY` leaving a bank, one cycle per registered arbiter or `RegSlice`, `RSP_BOUNDARY_DELAY` out of DRAM, and the optional link delays. SimX has no single "miss latency" number; the sum emerges from the objects.' }));
  }

  // ---------------------------------------------------------------- messages

  function messagesSection() {
    const col = [
      { key: 'field', label: 'Field', render: (r) => h('div', null, h('code', null, r.field), h('div', { class: 'small muted mono', style: { marginTop: '3px' } }, r.type)) },
      { key: 'meaning', label: 'Meaning' },
      { key: 'code', label: 'In the code', render: (r) => h('div', null,
        h('div', null, h('span', { class: 'small muted' }, 'set: '), VX.rich(r.set)),
        r.read ? h('div', null, h('span', { class: 'small muted' }, 'read: '), VX.rich(r.read)) : null) },
    ];
    const tab = (id, label, rows) => ({ id, label, render: () => VX.table({ columns: col, rows, compact: true }) });
    return VX.section({
      id: 'messages', title: 'MemReq, MemRsp and the tag ladder',
      intro: '[[memreq|MemReq]] and [[memrsp|MemRsp]] are the two structs every cache, arbiter and the DRAM model speak {{sim/simx/types.h:1291}} {{sim/simx/types.h:1341}}. The warp-wide `LsuReq`/`LsuRsp` above the coalescer {{sim/simx/types.h:1174}} are a different pair with one slot per lane.',
    },
    VX.tabs([
      tab('req', 'MemReq', D.memreq), tab('rsp', 'MemRsp', D.memrsp), tab('flags', 'MemFlags', D.memflags), tab('op', 'MemOp', D.memop),
    ]),
    VX.richBlock('**The tag ladder.** A [[mem-tag|tag]] is only meaningful to the stage that allocated it. On the way down every stage that must remember a request stores its own state under a fresh tag; the response carries that tag back, and the stage swaps the original back in. Responses can therefore come back in any order.'),
    VX.table({
      compact: true,
      columns: [{ key: 'hop', label: 'Hop' }, { key: 'tag', label: 'What the tag names' }, { key: 'alloc', label: 'Allocated' }, { key: 'free', label: 'Freed / read back' }],
      rows: D.tagLadder,
    }),
    VX.callout({ kind: 'chiplet', title: 'Bytes on the data link', body: 'A fill or write-back moves one `mem_block_t` (64 B, `VX_CFG_MEM_BLOCK_SIZE`) as a single message, and a load request carries no payload. The structs have no header-size model, so a byte count per link has to be defined by whatever the counters add up. Per-link byte and message counters are on the plan ({{project/docs/checkin.md:47}}). Today `processor.cpp` counts requests arriving at the DRAM model and collects the L3\'s `PerfStats` {{sim/simx/processor.cpp:597-603}}.' }));
  }

  // ---------------------------------------------------------------- lanes: coalescer and LMEM

  const LS = { xlen: 32, nt: 4, base: '0x80001a40', stride: 4, lstride: 1, lop: 'load', addr: 'lmem-base', lmemBytes: 1024, warps: 4 };

  function derive() {
    const xlenb = LS.xlen / 8;
    const nt = LS.nt;
    const word = Math.min(64, Math.min(64, xlenb * Math.pow(2, Math.floor((clog2(nt) + 1) / 2))));
    const channels = Math.ceil((nt * xlenb) / word);
    const coalescing = nt > 1 && word > xlenb;
    const lmemBytes = Math.pow(2, clog2(Math.max(16384, nt * 2048)));
    return { xlenb, nt, word, channels, coalescing, ratio: nt / channels, lmemBytes };
  }

  function coalesceSim(addrs, dv) {
    // Rule set R3: sim/simx/mem/mem_coalescer.cpp:180-247.
    const mask = ~(BigInt(dv.word) - 1n);
    const nt = dv.nt;
    const sent = new Array(nt).fill(false);
    const lanes = addrs.map((a) => ({ addr: a, gran: a & mask, group: 0, round: -1, seed: false, into: -1 }));
    lanes.forEach((l, i) => { l.group = Math.floor(i / dv.ratio); });
    let round = 0;
    const rounds = [];
    while (sent.some((s) => !s) && round < 64) {
      const cur = [];
      const reqs = [];
      for (let o = 0; o < dv.channels; o++) {
        for (let r = 0; r < dv.ratio; r++) {
          const i = o * dv.ratio + r;
          if (sent[i]) continue;
          const seed = lanes[i].gran;
          cur.push(i);
          lanes[i].seed = true; lanes[i].round = round; lanes[i].into = i;
          const merged = [i];
          for (let s = r + 1; s < dv.ratio; s++) {
            const j = o * dv.ratio + s;
            if (sent[j]) continue;
            if (lanes[j].gran === seed) { cur.push(j); merged.push(j); lanes[j].round = round; lanes[j].into = i; }
          }
          reqs.push({ channel: o, addr: seed, lanes: merged });
          break;
        }
      }
      cur.forEach((i) => { sent[i] = true; });
      rounds.push(reqs);
      round++;
    }
    return { lanes, rounds };
  }

  function lmemSim(words, banks, isRead) {
    // Rule set R4: sim/simx/mem/local_mem.cpp:126-165.
    const pending = words.map(() => true);
    const passes = [];
    let guard = 0;
    while (pending.some(Boolean) && guard++ < 256) {
      const winner = new Array(banks).fill(-1);
      const served = [];
      for (let i = 0; i < words.length; i++) {
        if (!pending[i]) continue;
        const b = words[i] % banks;
        if (winner[b] === -1) { winner[b] = i; served.push(i); }
        else if (isRead && words[i] === words[winner[b]]) served.push(i);
      }
      served.forEach((i) => { pending[i] = false; });
      passes.push(served.map((i) => ({ lane: i, bank: words[i] % banks })));
    }
    return passes;
  }

  function parseBig(s) {
    try { return BigInt(String(s).trim()); } catch (e) { return null; }
  }

  function lanesSection() {
    const metrics1 = VX.ui.metrics([
      { id: 'word', label: 'D$ word (granule)' }, { id: 'ch', label: 'Cache channels' }, { id: 'rounds', label: 'Rounds' },
      { id: 'reqs', label: 'MemReqs' }, { id: 'miss', label: 'perf "misses"', title: 'A request split into N rounds counts N-1 (mem_coalescer.cpp:284-286)' },
    ]);
    const coBox = h('div');
    const coNote = h('div');
    const metrics2 = VX.ui.metrics([{ id: 'banks', label: 'LMEM banks' }, { id: 'passes', label: 'Passes' }, { id: 'size', label: 'LMEM size' }]);
    const lmBox = h('div');
    const routeBox = h('div');
    const ctaBox = h('div');

    function updateCo() {
      const dv = derive();
      const base = parseBig(LS.base);
      if (base === null) { VX.clear(coBox).append(h('p', { class: 'small muted' }, 'Enter the base address as a number such as 0x80001a40.')); return; }
      const addrs = Array.from({ length: dv.nt }, (_, i) => base + BigInt(LS.stride) * BigInt(i));
      metrics1.set('word', dv.word + ' B'); metrics1.set('ch', dv.channels);
      if (!dv.coalescing) {
        metrics1.set('rounds', '1'); metrics1.set('reqs', dv.nt); metrics1.set('miss', 0);
        VX.clear(coNote).append(VX.callout({ kind: 'note', body: 'With ' + dv.nt + ' thread and a ' + dv.xlenb + ' B word the D$ word is not wider than a lane, so `core.cpp` builds no coalescer: a `LsuMemAdapter` converts the request lane by lane at bind time {{sim/simx/core.cpp:182-191}}.' }));
        VX.clear(coBox).append('');
        return;
      }
      VX.clear(coNote).append('');
      const sim = coalesceSim(addrs, dv);
      const nreq = sim.rounds.reduce((a, r) => a + r.length, 0);
      metrics1.set('rounds', sim.rounds.length); metrics1.set('reqs', nreq); metrics1.set('miss', sim.rounds.length - 1);
      const tbl = VX.table({
        compact: true,
        columns: [
          { key: 'lane', label: 'Lane', render: (r) => String(r.i) },
          { key: 'addr', label: 'Address', render: (r) => '`' + hex(r.l.addr) + '`' },
          { key: 'gran', label: 'Granule', render: (r) => '`' + hex(r.l.gran) + '`' },
          { key: 'grp', label: 'Group', render: (r) => String(r.l.group) },
          { key: 'role', label: 'Result', render: (r) => (r.l.seed ? 'seed, round ' + (r.l.round + 1) : 'merged into lane ' + r.l.into) },
        ],
        rows: sim.lanes.map((l, i) => ({ i, l })),
      });
      const roundsView = h('div', { class: 'small' }, sim.rounds.map((reqs, k) => h('div', null,
        h('strong', null, 'Round ' + (k + 1) + ': '), reqs.map((q) => h('span', { class: 'memory-lane r' + (k % 8), title: 'channel ' + q.channel }, 'ch' + q.channel + ' ' + hex(q.addr) + ' ← lanes ' + csv(q.lanes))))));
      VX.clear(coBox).append(roundsView, tbl);
    }

    function updateLm() {
      const dv = derive();
      const banks = dv.nt;
      const words = Array.from({ length: dv.nt }, (_, i) => LS.lstride * i);
      const passes = lmemSim(words, banks, LS.lop === 'load');
      metrics2.set('banks', banks); metrics2.set('passes', passes.length); metrics2.set('size', (dv.lmemBytes / 1024) + ' KiB');
      VX.clear(lmBox).append(VX.table({
        compact: true,
        columns: [
          { key: 'p', label: 'Pass' },
          { key: 'served', label: 'Lanes served (lane → bank)', render: (r) => r.served },
        ],
        rows: passes.map((p, k) => ({ p: String(k + 1), served: p.map((x) => h('span', { class: 'memory-lane r' + (k % 8) }, x.lane + '→' + x.bank)) })),
      }));
    }

    function addrWindows() {
      const dv = derive();
      const top = LS.xlen === 64 ? 0x1FFFC0000n : 0xFFFC0000n;
      const stackBase = top - (top % (BigInt(dv.nt) << 13n));
      return { stackBase, lmemBase: stackBase, lmemSize: BigInt(dv.lmemBytes), ioBase: 0x40n, ioEnd: 0x10000n, dv };
    }
    function classify(a, w) {
      if (a >= w.ioBase && a < w.ioEnd) return 'IO';
      if (S.lmem && a >= w.lmemBase && a - w.lmemBase < w.lmemSize) return 'Shared';
      return 'Global';
    }
    function updateRoute() {
      const w = addrWindows();
      const presets = {
        'lmem-base': w.lmemBase, 'lmem-last': w.lmemBase + w.lmemSize - 1n, 'lmem-end': w.lmemBase + w.lmemSize,
        'below': w.lmemBase - 0x100n, 'io': w.ioBase + 8n, 'heap': 0x80001a40n, 'user': 0x10000n,
      };
      const a = Object.prototype.hasOwnProperty.call(presets, LS.addr) ? presets[LS.addr] : (parseBig(LS.addr) ?? 0n);
      const k = classify(a, w);
      const where = k === 'Shared'
        ? 'LMEM bank ' + (((a % w.lmemSize) >> BigInt(clog2(w.dv.xlenb))) % BigInt(w.dv.nt)) + ' (word ' + ((a % w.lmemSize) >> BigInt(clog2(w.dv.xlenb))) + ' of the window)'
        : k === 'IO' ? 'cache path with `flags.io` set: split off and sent to memory without touching a bank'
          : 'coalescer then L1 D$';
      VX.clear(routeBox).append(
        h('div', { class: 'memory-result' }, hex(a) + ' → ', h('span', { class: 'k-' + k }, k)),
        h('p', { class: 'small' }, VX.rich('Goes to: ' + where + '.')),
        VX.richBlock('Windows for XLEN ' + LS.xlen + ', ' + LS.nt + ' threads: LMEM `[' + hex(w.lmemBase) + ', ' + hex(w.lmemBase + w.lmemSize) + ')`, I/O `[0x40, 0x10000)`. ' + (S.lmem ? '' : '**Local memory is disabled on the map above**, so no address is `Shared`.')));
    }
    function updateCta() {
      const dv = derive();
      const stride = Math.ceil(LS.lmemBytes / 64) * 64;
      const cap = dv.lmemBytes;
      let slots = stride === 0 ? LS.warps : Math.min(LS.warps, Math.floor(cap / stride));
      let warn = null;
      if (stride !== 0 && slots === 0) { slots = 1; warn = 'The CTA does not fit: SimX still grants one slot and prints a warning; the CTA will overrun its slot {{sim/simx/cta_dispatcher.cpp:90-101}}.'; }
      const w = addrWindows();
      const starts = Array.from({ length: slots }, (_, s) => hex(w.lmemBase + BigInt(s * stride)));
      VX.clear(ctaBox).append(
        VX.richBlock('Per-CTA LMEM size ' + LS.lmemBytes + ' B rounds up to a **stride of ' + stride + ' B**. LMEM holds **' + cap + ' B**, so **' + slots + ' CTA slot' + (slots === 1 ? '' : 's') + '** are usable (at most `NUM_WARPS` = ' + LS.warps + '). Slot base addresses: ' + starts.map((x) => '`' + x + '`').join(', ') + '.'),
        warn ? VX.callout({ kind: 'warn', body: warn }) : '');
    }

    function updateAll() { updateCo(); updateLm(); updateRoute(); updateCta(); }

    const selX = VX.ui.select({ label: 'XLEN', options: [32, 64], value: LS.xlen, hint: 'sets the word and the LMEM window', onChange: (v) => { LS.xlen = +v; updateAll(); } });
    const selT = VX.ui.select({ label: 'Threads per warp (NUM_THREADS = LSU lanes)', options: [1, 2, 4, 8, 16, 32], value: LS.nt, onChange: (v) => { LS.nt = +v; updateAll(); } });
    const baseInput = h('input', { type: 'text', value: LS.base, 'aria-label': 'Base address of lane 0', onInput: (e) => { LS.base = e.target.value; updateCo(); } });
    const baseCtl = h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, 'Lane 0 address')), baseInput, h('span', { class: 'ctrl-hint' }, 'lane i reads lane0 + i × stride'));
    const selS = VX.ui.select({ label: 'Stride between lanes (bytes)', options: [0, 4, 8, 16, 32, 64, 128, 256], value: LS.stride, onChange: (v) => { LS.stride = +v; updateCo(); } });
    const selLS = VX.ui.select({ label: 'Stride between lanes (words)', options: [0, 1, 2, 3, 4, 5, 8, 16], value: LS.lstride, hint: '1 = unit stride', onChange: (v) => { LS.lstride = +v; updateLm(); } });
    const selOp = VX.ui.select({ label: 'Operation', options: [{ value: 'load', label: 'Load (same-word lanes share a bank access)' }, { value: 'store', label: 'Store or atomic (one lane per bank per pass)' }], value: LS.lop, onChange: (v) => { LS.lop = v; updateLm(); } });
    const selA = VX.ui.select({
      label: 'Address to classify', value: LS.addr, onChange: (v) => { LS.addr = v; inputA.value = ''; updateRoute(); },
      options: [{ value: 'lmem-base', label: 'First byte of the LMEM window' }, { value: 'lmem-last', label: 'Last byte of the LMEM window' }, { value: 'lmem-end', label: 'One past the LMEM window' },
        { value: 'below', label: 'Just below the window' }, { value: 'io', label: 'Inside the I/O window' }, { value: 'heap', label: 'A device buffer' }, { value: 'user', label: 'First user address (I/O ends here)' }],
    });
    const inputA = h('input', { type: 'text', placeholder: 'or type a hex address', 'aria-label': 'Custom address', onInput: (e) => { LS.addr = e.target.value || 'lmem-base'; updateRoute(); } });
    const selB = VX.ui.select({ label: 'Per-CTA local memory', options: [0, 256, 1024, 4096, 8192, 16384, 32768], value: LS.lmemBytes, hint: 'bytes, from the kernel', onChange: (v) => { LS.lmemBytes = +v; updateCta(); } });
    const selW = VX.ui.select({ label: 'NUM_WARPS', options: [2, 4, 8, 16], value: LS.warps, onChange: (v) => { LS.warps = +v; updateCta(); } });

    updateAll();
    const co = D.excerpts;
    return VX.section({
      id: 'lanes', title: 'Lanes: the coalescer and local memory',
      intro: 'A warp request has one address per lane. The [[lmem-switch]] decides per lane where it goes, the [[coalescer]] shrinks the cache-bound lanes into few requests, and [[lmem|local memory]] serves its lanes from banks in passes. Both small simulators below follow the code\'s rules (listed at the top of `data/memory.js`).',
    },
    VX.ui.panel('Core shape', [selX, selT]),
    h('div', { class: 'memory-two' },
      h('div', null, VX.richBlock('**Coalescer.** Lanes are split into channel groups; within a group, lanes in the same granule merge into the seed lane\'s request. A group can send only one request per round, so each distinct granule in a group costs another round, and a batch issues at most every other cycle.'),
        VX.ui.panel('Lane addresses', [baseCtl, selS]), metrics1.el, coNote, coBox),
      h('div', null, VX.richBlock('**Local memory.** One bank per lane; a word lives in bank `word mod banks`. Each pass gives every bank to its lowest pending lane. A plain read also takes every pending lane reading the same word.'),
        VX.ui.panel('Lane word indices', [selLS, selOp]), metrics2.el, lmBox)),
    VX.tabs([
      { id: 'coal', label: 'MemCoalescer code', render: () => VX.codeblock({ title: co.coalesce.title, ref: co.coalesce.ref, code: co.coalesce.code, lang: 'cpp' }) },
      { id: 'pass', label: 'LocalMem code', render: () => VX.codeblock({ title: co.pass.title, ref: co.pass.ref, code: co.pass.code, lang: 'cpp' }) },
    ]),
    VX.callout({ kind: 'note', body: 'The coalescer\'s granule is the D$ **word** (`DCACHE_WORD_SIZE`, 8 B in the stock core), not the 64 B line. The cache returns a whole 64 B block either way, and a lane takes its bytes out of it at `addr & 63`. The bank, set and tag split is in [the cache section](#/memory/cache).' }),
    VX.richBlock('**Which lanes go to LMEM?** `get_addr_type` classifies each address against fixed windows. The local-memory window starts at `VX_MEM_LMEM_BASE_ADDR`, which equals the stack base {{VX_types.toml:29}}, and covers `LMEM_SIZE` bytes.'),
    VX.ui.panel('Address router', [selA, h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, 'Custom address')), inputA)], routeBox),
    VX.codeblock({ title: D.excerpts.addrType.title, ref: D.excerpts.addrType.ref, code: D.excerpts.addrType.code, lang: 'cpp' }),
    VX.richBlock('**LMEM and CTA slots.** The [[kmu]] hands each CTA to a core with the kernel\'s per-CTA local-memory size. The core\'s CTA dispatcher carves the LMEM window into fixed-stride slots, one per resident CTA, and gives a CTA the slot base as its LMEM address. See [kernel launch: the dispatcher](#/launch/dispatcher).'),
    VX.ui.panel('Slots in LMEM', [selB, selW]), ctaBox,
    VX.callout({ kind: 'rtl', body: 'Same split in the RTL: `VX_lmem_switch` steers lanes {{hw/rtl/mem/VX_lmem_switch.sv:24}}, `VX_mem_coalescer` merges them {{hw/rtl/libs/VX_mem_coalescer.sv:17}}, `VX_lmem_unit` is the banked memory {{hw/rtl/mem/VX_lmem_unit.sv:35}}. One difference the SimX source calls out ({{sim/simx/mem/local_mem_switch.cpp:82-85}}): the RTL switch has no path for a `Shared` atomic, SimX does.' }));
  }

  // ---------------------------------------------------------------- inside a Cache

  function bitFields(g) {
    // Rule set R2 (cache.cpp:90-131). Fields are listed from the most significant bit down.
    const L = g.L, S_ = g.S, W = g.W, B = g.B;
    const wayBytes = g.ways * Math.pow(2, L + B);
    const sets = g.size / wayBytes;
    if (!Number.isInteger(sets) || !isPow2(sets) || W > L || S_ > L) return { error: 'This geometry is not legal in SimX: size / (ways × 2^(L+B)) must be a power of two, with W ≤ L and S ≤ L (the asserts in params_t).' };
    const indexBits = clog2(sets);
    const offsetBits = L - W;
    const f = [];
    f.push({ cls: 'b-byte', name: 'byte', lo: 0, hi: W - 1 });
    if (offsetBits > 0) f.push({ cls: 'b-word', name: 'word', lo: W, hi: L - 1 });
    if (B > 0) f.push({ cls: 'b-bank', name: 'bank', lo: L, hi: L + B - 1 });
    if (indexBits > 0) f.push({ cls: 'b-set', name: 'set', lo: L + B, hi: L + B + indexBits - 1 });
    const tagLo = L + B + indexBits;
    if (g.aw - 1 >= tagLo) f.push({ cls: 'b-tag', name: 'tag', lo: tagLo, hi: g.aw - 1 });
    return { sets, indexBits, offsetBits, wayBytes, fields: f.filter((x) => x.hi >= x.lo), sectorBits: L - S_, linesPerBank: g.ways * sets };
  }

  function geometryExplorer() {
    const P = Object.assign({}, D.geomPresets[0]);
    let addrText = '0x80001a40';
    const box = h('div');
    const presetSel = VX.ui.select({ label: 'Preset (stock 1×1×4, XLEN 32)', options: D.geomPresets.map((p) => ({ value: p.id, label: p.label })), value: 'dcache',
      onChange: (id) => { Object.assign(P, D.geomPresets.find((p) => p.id === id)); sync(); redraw(); } });
    const mk = (label, key, options, hint) => {
      const c = VX.ui.select({ label, options, value: P[key], hint, onChange: (v) => { P[key] = +v; redraw(); } });
      return c;
    };
    const sSize = mk('Size (bytes)', 'size', [4096, 8192, 16384, 32768, 65536, 262144, 1048576, 2097152], 'VX_CFG_*_SIZE');
    const sWays = mk('Ways', 'ways', [1, 2, 4, 8, 16], 'NUM_WAYS');
    const sL = mk('log2 line (L)', 'L', [5, 6, 7, 8], '2^L bytes');
    const sS = mk('log2 sector (S)', 'S', [5, 6, 7], '2^S bytes; S = L means no sectoring');
    const sW = mk('log2 word (W)', 'W', [2, 3, 4, 5, 6], '2^W bytes per core-side request');
    const sB = mk('log2 banks (B)', 'B', [0, 1, 2, 3, 4], '2^B banks');
    const sAW = mk('Address bits', 'aw', [32, 48], 'XLEN or MEM_ADDR_WIDTH');
    const ctrls = { size: sSize, ways: sWays, L: sL, S: sS, W: sW, B: sB, aw: sAW };
    function sync() { Object.keys(ctrls).forEach((k) => ctrls[k].set(P[k])); }
    const addrInput = h('input', { type: 'text', value: addrText, 'aria-label': 'Address to decode', onInput: (e) => { addrText = e.target.value; redraw(); } });

    function redraw() {
      const g = bitFields(P);
      if (g.error) { VX.clear(box).append(VX.callout({ kind: 'warn', body: g.error })); return; }
      const a = parseBig(addrText);
      const aw = BigInt(P.aw);
      const ok = a !== null && a >= 0n && a < (1n << aw);
      const fieldVal = (f) => (ok ? ((a >> BigInt(f.lo)) & ((1n << BigInt(f.hi - f.lo + 1)) - 1n)) : null);
      const widthOf = (f) => f.hi - f.lo + 1;
      const rev = g.fields.slice().reverse();
      const total = P.aw;
      const bar = h('div', { class: 'memory-bits' }, rev.map((f) => h('span', { class: f.cls, style: { width: (widthOf(f) / total * 100) + '%', flex: '0 0 auto' }, title: f.name + ' bits ' + f.hi + '..' + f.lo },
        widthOf(f) >= 3 || f.name === 'tag' ? f.name + (ok ? ' ' + hex(fieldVal(f)) : '') : (ok ? String(fieldVal(f)) : ''))));
      const nums = h('div', { class: 'memory-bitnums' }, rev.map((f) => h('span', { style: { width: (widthOf(f) / total * 100) + '%', flex: '0 0 auto' } }, f.hi + (widthOf(f) > 1 ? '..' + f.lo : ''))));
      const sectorTxt = g.sectorBits ? 'Each line has ' + (1 << g.sectorBits) + ' sectors; the sector index is address bits ' + (P.L - 1) + (g.sectorBits > 1 ? '..' + P.S : '') + ', so it overlaps the word bits.' : 'No sectoring: one sector per line.';
      VX.clear(box).append(
        h('div', { class: 'metrics' },
          metric('Sets per bank', g.sets), metric('Lines per set', P.ways), metric('Banks', 1 << P.B), metric('Lines per bank', g.linesPerBank),
          metric('Words per line', 1 << g.offsetBits), metric('Sectors per line', 1 << g.sectorBits), metric('Tag bits', Math.max(0, P.aw - (P.L + P.B + g.indexBits)))),
        h('div', { class: 'small muted' }, 'Address, most significant bit on the left:'),
        bar, nums,
        h('div', { class: 'memory-legend small' }, [['b-tag', 'tag'], ['b-set', 'set'], ['b-bank', 'bank'], ['b-word', 'word in line'], ['b-byte', 'byte in word']].map((x) => h('span', null, h('i', { class: x[0] }), x[1]))),
        h('p', { class: 'small' }, VX.rich(sectorTxt + (ok ? '' : ' The address text is not a valid number in range.'))),
        h('p', { class: 'small muted' }, VX.rich(P.note + ' The bank and set hashes (`bank_hash`, `set_hash`) are not applied here.')));
    }
    function metric(label, v) { return h('div', { class: 'metric' }, h('span', { class: 'metric-label' }, label), h('span', { class: 'metric-value' }, String(v))); }
    redraw();
    return h('div', null,
      VX.ui.panel('Geometry', [presetSel, sSize, sWays, sL, sS, sW, sB, sAW, h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, 'Address')), addrInput)]),
      box);
  }

  function knobTable() {
    const levels = ['all levels', 'I$', 'D$', 'L2', 'L3', 'LMEM', 'DRAM'];
    let lv = 'all levels';
    let grp = 'Enable';
    let q = '';
    const box = h('div');
    function redraw() {
      const rows = D.knobs.filter((r) => (lv === 'all levels' || r.lv === lv || r.lv === 'all' || (lv === 'D$' && r.lv === 'D$ I$') || (lv === 'I$' && r.lv === 'D$ I$'))
        && (grp === 'all groups' || r.g === grp) && (!q || (r.k + ' ' + r.m).toLowerCase().includes(q)));
      VX.clear(box).append(VX.table({
        compact: true,
        columns: [
          { key: 'k', label: 'Knob', render: (r) => h('div', null, h('code', null, r.k), h('div', { class: 'small muted' }, r.lv)) },
          { key: 'd', label: 'Default', render: (r) => (r.d.startsWith('expr:') ? '`' + r.d.slice(5).trim() + '`' : r.d.startsWith('=') ? '`' + r.d + '`' : r.d) },
          { key: 'm', label: 'Meaning' },
          { key: 'line', label: 'Defined at', render: (r) => '{{VX_config.toml:' + r.line + '}}' },
        ],
        rows,
      }), h('p', { class: 'small muted' }, VX.rich(rows.length + ' of ' + D.knobs.length + ' knobs. Expressions are shown abbreviated; the chip points at the full definition. Resolved values come from `configure` ({{docs/designs/build_configuration_system.md}}); the [controls page](#/controls) lists every knob.')));
    }
    const selLv = VX.ui.select({ label: 'Level', options: levels, value: lv, onChange: (v) => { lv = v; redraw(); } });
    const selG = VX.ui.select({ label: 'Group', options: ['all groups'].concat(D.knobGroups), value: grp, onChange: (v) => { grp = v; redraw(); } });
    const inp = h('input', { type: 'text', placeholder: 'filter by name', 'aria-label': 'Filter knobs', onInput: (e) => { q = e.target.value.toLowerCase(); redraw(); } });
    redraw();
    return h('div', { class: 'memory-knobs' }, h('div', { class: 'memory-filter' }, selLv.el, selG.el, h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, 'Search')), inp)), box);
  }

  function cacheSection() {
    return VX.section({
      id: 'cache', title: 'Inside a SimX Cache',
      intro: 'All four levels (I$, D$, L2, L3) are the same [[cache-cluster|CacheCluster]] / `Cache` code with different `Cache::Config` values {{sim/simx/mem/cache.h:29-59}}. Learn the machinery once and you know every level. The design doc calls the SimX cache a structural, cycle-approximate twin of the RTL, not a functional shortcut {{docs/designs/cache_subsystem.md:901-902}}: a bank has a pipeline, an MSHR and a replay path, as the stepper showed.',
    },
    VX.table({
      compact: true,
      columns: [{ key: 'piece', label: 'Piece' }, { key: 'file', label: 'Class' }, { key: 'role', label: 'What it does' }, { key: 'where', label: 'Built / run at' }],
      rows: D.anatomy,
    }),
    VX.richBlock('**What a bank does each cycle**, in this order:'),
    VX.table({
      compact: true,
      columns: [{ key: 'n', label: '#' }, { key: 'f', label: 'Step' }, { key: 'w', label: 'What it does' }, { key: 'c', label: 'Code', render: (r) => '{{' + r.c + '}}' }],
      rows: D.bankOrder.map((r) => ({ n: r[0], f: r[1], w: r[2], c: r[3] })),
    }),
    h('p', { class: 'small muted' }, VX.rich('A bank sleeps when its queues, pipe and MSHR replay list are all empty, so an idle cache costs no simulation time {{sim/simx/mem/cache.cpp:963-972}}.')),
    VX.richBlock('**Policy by situation.**'),
    VX.table({
      compact: true,
      columns: [{ key: 'aspect', label: 'Situation' }, { key: 'what', label: 'What SimX does' }, { key: 'refs', label: 'Code' }],
      rows: D.policy,
    }),
    VX.richBlock('**Geometry explorer.** A cache address splits into byte, word, bank, set and tag fields (`params_t`). The bank bits sit just above the line offset, so consecutive lines go to consecutive banks. Pick a level\'s stock geometry or change it, then decode an address.'),
    geometryExplorer(),
    VX.richBlock('**Knobs and their defaults.** Every cache knob is a `VX_CFG_*` entry in `VX_config.toml`; the chip on each row is the line that defines it.'),
    knobTable(),
    VX.callout({ kind: 'rtl', body: 'The RTL bank is the same pipeline in hardware: `VX_cache_bank` {{hw/rtl/cache/VX_cache_bank.sv:16}} with its MSHR in `VX_cache_mshr` {{hw/rtl/cache/VX_cache_mshr.sv:45}}. The design doc compares the two models feature by feature {{docs/designs/cache_subsystem.md:899-927}}.' }));
  }

  // ---------------------------------------------------------------- links

  function linksSection(ctx) {
    const s1 = VX.ui.slider({ label: 'L1_LINK_LATENCY (core ↔ D$)', min: 0, max: 8, step: 1, value: S.l1link, format: (v) => v + ' cy', hint: 'cycles each way', onInput: (v) => setS({ l1link: v }) });
    const s2 = VX.ui.slider({ label: 'L2_LINK_LATENCY (socket ↔ L2)', min: 0, max: 16, step: 1, value: S.l2link, format: (v) => v + ' cy', hint: 'cycles each way', onInput: (v) => setS({ l2link: v }) });
    const m = VX.ui.metrics([
      { id: 'l1hit', label: 'Global L1 hit gains', title: '2 × L1_LINK_LATENCY' }, { id: 'beyond', label: 'Past the L1 gains', title: '2 × (L1 + L2 link)' },
      { id: 'cap1', label: 'L1 link buffer capacity' }, { id: 'cap2', label: 'L2 link buffer capacity' }, { id: 'lmem', label: 'LMEM access gains' },
    ]);
    const dlat = VX.ui.slider({ label: 'Data link latency (hypothetical)', min: 0, max: 40, step: 1, value: 0, format: (v) => v + ' cy', hint: 'cycles each way, not in the code', onInput: () => chipUpdate() });
    const sPorts = VX.ui.select({ label: 'Ports per cluster (L2_MEM_PORTS)', options: [1, 2, 4], value: 2, hint: 'one data link per port', onChange: () => chipUpdate() });
    const sClk = VX.ui.select({ label: 'Core clock (MHz)', options: [200, 400, 800, 1000], value: 400, hint: 'PLATFORM_CLOCK_RATE = 400', onChange: () => chipUpdate() });
    const sBanks = VX.ui.select({ label: 'L2 banks', options: [1, 2, 4, 8, 16], value: 2, hint: 'L2_NUM_BANKS', onChange: () => chipUpdate() });
    const sMshr = VX.ui.select({ label: 'L2 MSHR entries per bank', options: [16, 32, 64, 128, 256], value: 16, hint: 'L2_MSHR_SIZE', onChange: () => chipUpdate() });
    const cm = VX.ui.metrics([
      { id: 'peak', label: 'Port peak per cluster' }, { id: 'gbs', label: 'at this clock' }, { id: 'rtt', label: 'RTT lower bound' },
      { id: 'inflight', label: 'Fills in flight (max)' }, { id: 'ceil', label: 'MSHR ceiling' }, { id: 'bind', label: 'Binding limit' },
    ]);
    const capOf = (lat) => (lat > 0 ? (lat > 1 ? Math.pow(2, clog2(lat)) : 0) + 2 : 0);

    function update() {
      const l1 = S.l1link, l2 = S.l2link;
      m.set('l1hit', '+' + (2 * l1) + ' cy'); m.set('beyond', '+' + (2 * (l1 + l2)) + ' cy'); m.set('lmem', '+0 cy');
      m.set('cap1', l1 ? capOf(l1) : 'none'); m.set('cap2', l2 ? capOf(l2) : 'none');
    }
    function chipUpdate() {
      const d = dlat.get(), ports = +sPorts.get(), clk = +sClk.get(), banks = +sBanks.get(), mshr = +sMshr.get();
      const peak = ports * 64;
      const rtt = 2 * d + 4; // L3 pipeline latency VX_CFG_L3_LATENCY = 4 (toml:364) + the two crossings
      const inflight = banks * mshr;
      const ceil = (inflight * 64) / rtt;
      cm.set('peak', peak + ' B/cy'); cm.set('gbs', (peak * clk / 1000).toFixed(1) + ' GB/s'); cm.set('rtt', rtt + ' cy');
      cm.set('inflight', inflight + ' × 64 B'); cm.set('ceil', ceil.toFixed(1) + ' B/cy'); cm.set('bind', ceil < peak ? 'MSHRs' : 'port width');
    }
    subs.push(() => { s1.set(S.l1link); s2.set(S.l2link); update(); });
    update(); chipUpdate();
    const ex = D.excerpts;
    const sketch = h('div', { class: 'codeblock' },
      h('div', { class: 'codeblock-head' }, h('span', null, 'Illustrative sketch, not in the repo'), VX.ref('sim/simx/cluster.cpp:127-144|pattern source')),
      h('pre', { style: { whiteSpace: 'pre', padding: '10px 14px', margin: '0', overflowX: 'auto' } }, [
        '// A data link is the L2 link pattern applied to the L2 -> L3 binding. "VX_CFG_DATA_LINK_LATENCY" is a made-up name.',
        'auto bind_data_link = [&](uint32_t port,',
        '                         SimChannel<MemReq>& req_src, SimChannel<MemReq>& req_dst,',
        '                         SimChannel<MemRsp>& rsp_src, SimChannel<MemRsp>& rsp_dst) {',
        '  if constexpr (VX_CFG_DATA_LINK_LATENCY != 0) {',
        '    auto req_link = DelayBuffer<MemReq>::Create(/* name */, VX_CFG_DATA_LINK_LATENCY);',
        '    auto rsp_link = DelayBuffer<MemRsp>::Create(/* name */, VX_CFG_DATA_LINK_LATENCY);',
        '    req_src.bind(&req_link->In);  req_link->Out.bind(&req_dst);',
        '    rsp_src.bind(&rsp_link->In);  rsp_link->Out.bind(&rsp_dst);',
        '  } else { req_src.bind(&req_dst); rsp_src.bind(&rsp_dst); }',
        '};',
        '// in place of processor.cpp:179-180, for cluster i and port j:',
        'bind_data_link(i * VX_CFG_L2_MEM_PORTS + j,',
        '               clusters_.at(i)->mem_req_out.at(j), l3cache_->core_req_in.at(i * VX_CFG_L2_MEM_PORTS + j),',
        '               l3cache_->core_rsp_out.at(i * VX_CFG_L2_MEM_PORTS + j), clusters_.at(i)->mem_rsp_in.at(j));',
      ].join('\n')));
    return [VX.section({
      id: 'links', title: 'Link latencies today, and where the data link goes',
      intro: 'SimX has two optional latency links, both **0** by default. They are not caches: each is a pair of `DelayBuffer` objects (request and response) on the wire into a level, built only when the knob is non-zero. A packet that enters at cycle t leaves at t + latency, one per cycle at full throughput. The L2 → L3 binding has none.',
    },
    VX.ui.panel('Link latency', [s1, s2], m.el),
    VX.table({
      compact: true,
      columns: [{ key: 'l', label: 'Link' }, { key: 'k', label: 'Knob' }, { key: 'c', label: 'Built at' }, { key: 'n', label: 'Notes' }],
      rows: [
        { l: '**L1 link**: a core\'s D$ port ↔ the D$', k: '{{VX_config.toml:307|L1_LINK_LATENCY = 0}}', c: '{{sim/simx/socket.cpp:334-351}}', n: 'Every global access pays it twice; LMEM does not. D$ ports only: the I$ has no link. The D$ MSHRs do not wait on it; the LSU pending pool does.' },
        { l: '**L2 link**: a socket memory port ↔ the L2 input', k: '{{VX_config.toml:344|L2_LINK_LATENCY = 0}}', c: '{{sim/simx/cluster.cpp:127-144}}', n: 'Built even if the L2 is disabled. Stands for the SM-to-L2 network of a large GPU.' },
        { l: '**L2 → L3**: a cluster memory port ↔ an L3 input', k: '(none)', c: '{{sim/simx/processor.cpp:179-180}}', n: 'Plain channel binds. The only hop between two cache levels with no delay setting.' },
        { l: '**L3 → DRAM**: an L3 memory port ↔ the DRAM crossbar', k: '{{VX_config.toml:107|PLATFORM_MEMORY_LATENCY = 0}}', c: '{{sim/simx/processor.cpp:220-223}}', n: 'Fixed extra read latency added by the DRAM model, on top of the Ramulator timing.' },
      ],
    }),
    VX.tabs([
      { id: 'l2', label: 'L2 link (the pattern)', render: () => VX.codeblock({ title: ex.l2link.title, ref: ex.l2link.ref, code: ex.l2link.code, lang: 'cpp' }) },
      { id: 'bind', label: 'L2 → L3 binding', render: () => VX.codeblock({ title: ex.binding.title, ref: ex.binding.ref, code: ex.binding.code, lang: 'cpp' }) },
      { id: 'dly', label: 'DelayBuffer', render: () => VX.codeblock({ title: ex.delaybuf.title, ref: ex.delaybuf.ref, code: ex.delaybuf.code, lang: 'cpp' }) },
    ]),
    VX.callout({ kind: 'note', body: 'The toml uses these links for calibration: `l1_hit_cycles` sets `L1_LINK_LATENCY`, `l2_hit_cycles` then sets `L2_LINK_LATENCY`, and a DRAM access crosses both {{docs/simulation.md:301-309}}. The link latency also enters the derived MSHR depths through Little\'s law {{VX_config.toml:113-117}}.' }),
    ), VX.section({ cls: 'chiplet-only', id: 'data-link', title: 'Planned: the data link on each cluster\'s L2 → L3 path' },
      VX.callout({ kind: 'chiplet', title: 'What exists, what is planned', body: 'The project notes say the L2-to-L3 path has no delay setting, and that a latency and a bandwidth limit on each chiplet-to-L3 path is week-2 work ({{project/docs/engineering_decisions.md:38-39}}, {{project/docs/checkin.md:46}}). The sketch is the existing L2-link pattern applied to that binding.' }),
      sketch,
      VX.richBlock([
        '**Latency only, so far.** A `DelayBuffer` moves at most one packet per cycle per channel {{sim/simx/delay_buffer.h:23-26}}, so each L2 memory port already tops out at one 64 B block per cycle ({{project/docs/engineering_decisions.md:230}}). A cap **below** that needs more than a `DelayBuffer`.',
        '**Response sinks and backpressure.** An L2 bank sizes its memory-response queue to sink every response it can solicit, because a response that back-pressures its sender can deadlock the request and response paths across cache levels {{sim/simx/mem/cache.cpp:792-798}}. A bandwidth limiter on the response direction has to keep draining into that sink.',
        '**What crosses the link.** With L3 on, D$ and L2 are write-through, so stores cross the link as full data messages {{VX_config.toml:278}} {{VX_config.toml:333}}. Fills cross it per 64 B sector.',
      ].join('\n\n')),
      VX.ui.panel('Back-of-envelope: what the link can sustain', [dlat, sPorts, sClk, sBanks, sMshr], cm.el),
      VX.callout({ kind: 'note', body: '**This is a bound, not a SimX measurement.** The ceiling is outstanding fills ÷ round trip (Little\'s law). The round trip here counts only the two link crossings and the L3\'s pipeline latency ({{VX_config.toml:364}}); the real one also includes the L3 miss path, so the true ceiling is lower. Each L2 bank holds `MSHR_SIZE` outstanding fills {{sim/simx/mem/cache.cpp:805}}; stores do not use MSHRs in a write-through cache.' }))];
  }

  // ---------------------------------------------------------------- more

  function moreSection() {
    return VX.section({
      id: 'more', title: 'AMOs, flush and the DRAM model, briefly',
      intro: 'Four things that touch the memory path but have their own documents. Each card says what the SimX code does and where to read more.',
    },
    VX.cards([
      {
        kicker: 'memory', layer: 'memory', title: 'Atomics execute at the last-level cache',
        body: 'An [[amo|AMO]] travels the load path as a load that also writes. Only the [[llc]] bank commits it; a cache above the LLC probes its own copy, writes it back if dirty, invalidates it, and forwards the request. A local-memory atomic commits in the LMEM bank. This is why every level above the LLC must be write-through when atomics are on.',
        refs: ['sim/simx/mem/cache.cpp:1533|commitAmo', 'sim/simx/mem/cache.cpp:1708|AmoProbe', 'sim/simx/processor.cpp:157-168|build-time checks', 'docs/designs/atomic_memory_operations.md'],
      },
      {
        kicker: 'memory', layer: 'memory', title: 'Flush is a token that walks the hierarchy',
        body: 'A fence is a load with `flags.flush` set. It reaches the D$ behind the stores before it; a write-back cache drains, writes back its dirty sectors and invalidates, then answers. Write-through caches have nothing to flush. `flush_caches` starts every L1 flush at once, then waits for all of them.',
        refs: ['sim/simx/lsu_unit.cpp:506-548|send_fence_token', 'sim/simx/mem/cache.h:94-99|flush API', 'sim/simx/processor.cpp:267-300|flush_caches'],
      },
      {
        kicker: 'memory', layer: 'memory', title: 'The DRAM model is timed per channel',
        body: 'One independent channel per platform memory bank, timed by Ramulator with JEDEC models (HBM2 by default). The default machine clocks the DRAM with the core: an idle open-row read takes 14 cycles, a row conflict 26, and it delivers up to one 64 B block per cycle. `Memory` applies the data at request arrival, so only the response is delayed.',
        refs: ['docs/simulation.md:311-339', 'VX_config.toml:105-108', 'sim/simx/mem/memory.cpp:85|tick', 'sim/common/dram_sim.cpp:352|platform_config'],
      },
      {
        kicker: 'memory', layer: 'memory', title: 'What the caches count',
        body: 'Each bank keeps `reads`, `writes`, `read_misses`, `write_misses`, `evictions`, `bank_stalls`, `mshr_stalls` and `mem_latency`; the `CacheCluster` sums its units. The coalescer counts its extra rounds, local memory its bank stalls. How the runtime prints them is on the [practice page](#/practice).',
        refs: ['sim/simx/mem/cache.h:61-82|PerfStats', 'sim/simx/mem/mem_coalescer.h:34-41|coalescer misses', 'sim/simx/mem/local_mem.h:44-55|LMEM stats'],
      },
    ]));
  }

  // ---------------------------------------------------------------- page

  VX.pages.register({
    id: 'memory', title: 'Memory hierarchy', group: 'execution', order: 50, layer: 'memory',
    summary: 'L1/LMEM/L2/L3/DRAM in SimX, MemReq/MemRsp, and what disabling a level really does.',
    render(root, ctx) {
      subs.length = 0;
      ctx.onCleanup(() => { subs.length = 0; });
      root.append(
        h('style', null, CSS),
        VX.pageHead({
          kicker: 'Execution',
          title: 'Memory hierarchy',
          lede: 'A load walks `LsuUnit` → switch → coalescer → L1 D$ → L2 → L3 → DRAM, and every hop is a `SimObject` with a channel. The levels are the same `Cache` class; a disabled level is a pass-through that still exists, and the L2 → L3 wire is the one cache-to-cache hop with no latency knob. This page follows one load and then opens each box.',
        }),
        mapSection(ctx),
        bypassSection(),
        journeySection(ctx),
        messagesSection(),
        lanesSection(),
        cacheSection(),
        ...linksSection(ctx),
        moreSection());
    },
  });
})();
