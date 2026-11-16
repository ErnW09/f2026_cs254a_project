/* SimX in practice: two ways SimX runs, ProcessorImpl::run() step by step, what a run prints,
   the performance counters, debugging, and recipes for where to add things.
   Owner: I (practice). Data: data/practice.js. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = () => VX.data.practice;

  // ---------- scoped styles (every class is prefixed "practice-") ----------
  function injectStyle() {
    if (document.getElementById('practice-style')) return;
    const css = `
/* .code-line is display:block, so the newline text node between lines doubles the spacing in a white-space:pre block */
.practice-root .codeblock pre { white-space: normal; }
.practice-detail { margin-top: 4px; }
.practice-detail h3 { margin: 0 0 6px; font-size: 1rem; }
.practice-detail .refs { margin-bottom: 0; }
.practice-sub { font-size: .78rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text-2); font-weight: 700; margin: 16px 0 6px; }
.practice-note { color: var(--text-2); font-size: .92em; }
.practice-log { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); overflow: hidden; margin: 10px 0; }
.practice-logrow { display: grid; grid-template-columns: 2.6em 1fr; gap: 8px; width: 100%; text-align: left; border: 0; border-left: 4px solid var(--k, var(--border-strong));
  background: transparent; color: var(--text); padding: 6px 10px; cursor: pointer; font: inherit; border-bottom: 1px solid var(--border); }
.practice-logrow:last-child { border-bottom: 0; }
.practice-logrow:hover { background: var(--surface-2); }
.practice-logrow.is-selected { background: var(--surface-3); }
.practice-ln { font: .82em var(--mono); color: var(--text-3); text-align: right; padding-top: .15em; }
.practice-logtext { font: .84em/1.45 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.practice-lognote { border: 1px solid var(--border); border-left: 4px solid var(--k, var(--border-strong)); border-radius: var(--radius); background: var(--surface); padding: 10px 14px; margin: 10px 0; }
.practice-lognote .refs { margin: 4px 0 8px; }
.practice-chart { margin: 8px 0; }
.practice-line { fill: none; stroke-width: 2; }
.practice-line--perf { stroke: var(--c-compute); }
.practice-line--wall { stroke: var(--c-control); }
.practice-dot--perf { fill: var(--c-compute); }
.practice-dot--wall { fill: var(--c-control); }
.practice-axis { stroke: var(--border-strong); }
.practice-grid { stroke: var(--border); stroke-dasharray: 3 3; }
.practice-sel { stroke: var(--text-3); stroke-dasharray: 4 3; }
.practice-t { font: 11px var(--mono); fill: var(--text-2); }
.practice-tl { font: 600 12px var(--font); }
.practice-tl--perf { fill: var(--c-compute); }
.practice-tl--wall { fill: var(--c-control); }
.practice-empty { padding: 28px 12px; text-align: center; color: var(--text-2); border: 1px dashed var(--border-strong); border-radius: var(--radius); }
.practice-sketch .ln, .practice-noln .ln { display: none; }
.practice-sketch pre, .practice-noln pre { padding-left: 14px; }
.practice-state { font-weight: 700; white-space: nowrap; }
.practice-state--reset { color: var(--warn); }
.practice-state--kept { color: var(--ok); }
.practice-concept { margin: 4px 0 10px; }
`;
    const el = document.createElement('style');
    el.id = 'practice-style';
    el.textContent = css;
    document.head.appendChild(el);
  }

  const codeLang = (ref) => (/\.(h|cpp)(:|$)/.test(ref) ? 'cpp' : /VX_config\.toml/.test(ref) ? 'toml' : 'none');
  const ex = (key, opts) => {
    const e = D().excerpts[key];
    return VX.codeblock(Object.assign({ ref: e.ref, code: e.code, lang: codeLang(e.ref) }, opts || {}));
  };
  const sub = (text) => h('div', { class: 'practice-sub' }, text);
  const bullets = (list) => VX.richBlock(list.map((p) => '- ' + p).join('\n'));

  /** A sketch is illustrative code, never a quote of the repo: tag it and hide its line numbers. */
  function sketch(s) {
    const el = VX.codeblock({ title: [VX.pill('illustrative', 'doc'), ' ' + s.title], code: s.code, lang: s.lang, start: 1 });
    return h('div', { class: 'practice-sketch' }, el);
  }

  // ---------- 1. two ways SimX runs ----------
  function entryDiagram() {
    const svg = VX.dg.svg({ width: 980, height: 404, label: 'Two ways SimX runs: host-linked and standalone', minWidth: 760 });
    const detail = h('div', { class: 'panel practice-detail' });
    function show(id) {
      const d = D().details[id];
      VX.dg.setActive(svg, [id]);
      VX.clear(detail).append(
        h('h3', null, d.title),
        VX.richBlock(d.body),
        VX.refs(d.refs) || '');
    }
    const N = (o) => VX.dg.node(svg, Object.assign({ onClick: (e, id) => show(id) }, o));
    const E = (o) => VX.dg.edge(svg, o);
    VX.dg.text(svg, 10, 16, 'A. HOST-LINKED: THE NORMAL PATH (blackbox.sh --driver=simx)', { cls: 'dg-tag' });
    N({ id: 'a1', x: 10, y: 30, w: 150, h: 70, label: 'ci/blackbox.sh', sub: '--driver=simx', layer: 'config' });
    N({ id: 'a2', x: 185, y: 30, w: 150, h: 70, label: 'sgemm (host app)', sub: 'vortex2.h API', layer: 'app' });
    N({ id: 'a3', x: 360, y: 30, w: 160, h: 70, label: 'libvortex.so', sub: 'stub, dlopen backend', layer: 'runtime' });
    N({ id: 'a4', x: 545, y: 30, w: 200, h: 70, label: 'libvortex-simx.so', sub: 'vx_device = CP + Processor', layer: 'runtime' });
    N({ id: 'a5', x: 770, y: 30, w: 190, h: 70, label: 'libsimx.so', sub: 'SimX objects, no main()', layer: 'simx' });
    N({ id: 'async', x: 545, y: 128, w: 415, h: 46, label: 'vortex_start hook: std::async runs Processor::run()', sub: 'sw/runtime/simx/vortex.cpp:210', layer: 'simx' });
    E({ id: 'e-a12', from: [160, 65], to: [185, 65] });
    E({ id: 'e-a23', from: [335, 65], to: [360, 65] });
    E({ id: 'e-a34', from: [520, 65], to: [545, 65] });
    E({ id: 'e-a45', from: [745, 65], to: [770, 65] });
    E({ id: 'e-a4x', from: [645, 100], to: [645, 128], kind: 'ctrl' });
    E({ id: 'e-ax', from: [860, 174], to: [860, 330], kind: 'ctrl', label: 'run()', labelAt: [868, 252], labelAnchor: 'start' });

    VX.dg.text(svg, 10, 214, 'B. STANDALONE simx BINARY (sim/simx/main.cpp)', { cls: 'dg-tag' });
    N({ id: 'b1', x: 10, y: 228, w: 185, h: 66, label: 'simx program', sub: 'ELF · vxbin · bin · hex', layer: 'simx' });
    N({ id: 'b2', x: 220, y: 228, w: 185, h: 66, label: 'main(): DCRs + image', sub: 'one hard-coded CTA', layer: 'simx' });
    N({ id: 'b3', x: 430, y: 228, w: 185, h: 66, label: 'processor.cycle()', sub: 'lazy start, no run()', layer: 'simx' });
    N({ id: 'b4', x: 640, y: 228, w: 190, h: 66, label: 'per-tick helpers', sub: 'COUT · HTIF · DTM', layer: 'simx' });
    E({ id: 'e-b12', from: [195, 261], to: [220, 261] });
    E({ id: 'e-b23', from: [405, 261], to: [430, 261] });
    E({ id: 'e-b34', from: [615, 261], to: [640, 261] });
    E({ id: 'e-b2p', from: [312, 294], to: [312, 330], kind: 'ctrl', label: 'dcr_write', labelAt: [320, 316], labelAnchor: 'start' });
    E({ id: 'e-b3p', from: [522, 294], to: [522, 330], kind: 'ctrl', label: 'cycle()', labelAt: [530, 316], labelAnchor: 'start' });

    N({ id: 'band', x: 10, y: 330, w: 950, h: 62, label: 'Processor → ProcessorImpl', sub: 'Kmu · Cluster × N · L3 · DRAM   (sim/simx/processor.cpp)', layer: 'compute' });
    show('a4');
    return { wrap: VX.dg.wrap(svg, 'Both paths drive the same `ProcessorImpl`. Click a box for what it does and where. The host-linked path calls `run()`; the standalone binary calls `cycle()`.'), detail };
  }

  function compareTable() {
    return VX.table({
      columns: [
        { key: 'aspect', label: '' },
        { key: 'host', label: 'Host-linked (blackbox.sh)' },
        { key: 'alone', label: 'Standalone simx' },
      ],
      rows: D().compare,
      compact: true,
    });
  }

  // ---------- 2. run() lifecycle ----------
  function phaseDiagram() {
    const svg = VX.dg.svg({ width: 980, height: 92, label: 'Phases of ProcessorImpl::run()', minWidth: 760 });
    const items = [
      ['n-reset', 'launch_reset()', 'reset the machine'],
      ['n-start', 'Kmu::start()', 'arm grid walk'],
      ['n-snap', 'snapshot', 'record busy cycles'],
      ['n-loop', 'tick loop', 'tick, running()'],
      ['n-exit', 'exit test', 'idle() and stopped'],
      ['n-line', 'LAUNCH line', 'wall, idle, return'],
    ];
    items.forEach((it, i) => {
      VX.dg.node(svg, { id: it[0], x: 10 + i * 160, y: 20, w: 140, h: 52, label: it[1], sub: it[2], layer: i === 1 ? 'control' : 'simx' });
      if (i) VX.dg.edge(svg, { id: 'e-' + it[0], from: [10 + i * 160 - 20, 46], to: [10 + i * 160, 46] });
    });
    return svg;
  }

  function lifecycleStepper(ctx) {
    const svg = phaseDiagram();
    const E = (k) => D().excerpts[k];
    const steps = [
      { title: 'The descriptor is already in the KMU', tag: 'before run()', layer: 'control', phase: [],
        body: () => [
          VX.richBlock('`run()` does not start a launch; it finishes one. By the time it is called, the [[cp|command processor]] has already written the kernel descriptor with `dcr_write`. Addresses in the [[kmu|KMU]] range go to `Kmu::dcr_write` and are **not** broadcast to the cores. The constructor also ended with `this->reset()`, so the platform starts from a known state. See the [launch page](#/launch) for who writes these [[dcr|DCRs]].'),
          ex('dcr_route')],
        refs: ['sim/simx/processor.cpp:252'] },
      { title: 'launch_reset(): clear the machine, keep what the DMA wrote', tag: 'reset', layer: 'simx', phase: ['n-reset'],
        body: () => [
          VX.richBlock('`run()` opens with `launch_reset()`. When the command-processor DMA is a client of the last-level cache (the default whenever the LLC is a single L2 or the L3), it waits for pending DMA writes and calls `reset_launch()`. That resets every object except those built under a `LaunchKeepScope`, which are the L3 and the DRAM model, so a host transfer\'s line fills are still there when the kernel starts. Otherwise it falls back to a full `reset()`. The `perf_mem_*` counters survive both ways.'),
          ex('run_head'), ex('launch_reset')],
        refs: ['sim/simx/processor.cpp:59', 'VX_config.toml:252-253'] },
      { title: 'Kmu::start(): arm the grid walk', tag: 'start', layer: 'control', phase: ['n-start'],
        body: () => [
          VX.richBlock('`start()` decides whether anything will run: the block size and every grid and cluster dimension must be non-zero. It bumps `ctx_id_` so this launch is distinct from the last, clears the cluster lock, and wakes the KMU\'s tick, which sleeps while `running_` is false. From the next cycle `Kmu::on_tick` issues one [[cta]] per cycle. The grid walk and the credit rules are on the [launch page](#/launch). `forward_delegated_launch()` on the next line only matters for raster draws, where the grid is empty.'),
          ex('kmu_start')],
        refs: ['sim/simx/processor.cpp:337', 'sim/simx/kmu/kmu.h:75-77'] },
      { title: 'Snapshot for launch accounting', tag: 'accounting', layer: 'chiplet', phase: ['n-snap'],
        body: () => [
          VX.richBlock('Before the first tick, `run()` records the platform cycle and each core\'s current `perf_stats().cycles`. A core\'s [[mcycle|cycle counter]] only advances while the core has work, so "busy" is whatever it advanced by during this launch, and idle is wall-clock minus busy. The comment in the code states the purpose: measure the launch overhead that the per-core counter leaves out. Added in 532d749 ({{project/docs/checkin.md|checkin.md §2}}).'),
          ex('snapshot'), ex('core_cycles')],
        refs: [] },
      { title: 'The tick loop', tag: 'loop', layer: 'simx', phase: ['n-loop'],
        body: () => [
          VX.richBlock('Each iteration ticks the whole platform one cycle, then asks every cluster whether it is still running. A cluster that has stopped contributes its exit code, OR-ed into the result. With virtual memory on, a page-table walk in flight also counts as running, because a walk waiting on memory holds no channel packet. The tick itself, with its timing wheel and domains, is explained on the [SimX page](#/simx).'),
          ex('loop')],
        refs: ['sim/simx/processor.cpp:368-374'] },
      { title: 'The exit condition', tag: 'exit', layer: 'simx', phase: ['n-exit', 'n-loop'],
        body: () => [
          VX.richBlock('The launch is over when no cluster is running **and** `SimPlatform::idle()` holds: no packet sent but not yet delivered, no deferred cross-domain call. That is how CTAs still in a launch lane, credits still in flight, cache pipelines and barrier hops keep the loop alive. A latched page fault ends the launch early. The same iteration accumulates memory latency: each cycle adds the reads currently in flight.'),
          VX.richBlock('`run()` never calls `Kmu::running()`. The KMU also never learns when a CTA finishes; it only sees admission credits. So the exit test rests on cores and channel traffic alone (my reading of the code, not a comment in it).'),
          ex('exit')],
        refs: ['sim/common/simobject.h:260-262'] },
      { title: 'The LAUNCH line and the return value', tag: 'print', layer: 'chiplet', phase: ['n-line'],
        body: () => [
          VX.richBlock('With the loop done, `run()` computes wall-clock cycles and, per core, `wall - busy`, sums them, and prints one `LAUNCH:` line. The return value is the OR of the cluster exit codes. On the host-linked path the async lambda drops this value ({{sw/runtime/simx/vortex.cpp:211}}), so the app learns pass or fail from its own checks, not from here.'),
          ex('launch_line'), ex('vortex_start')],
        refs: [] },
      { title: 'Processor::run(): exceptions become -1', tag: 'wrapper', layer: 'simx', phase: [],
        body: () => [
          VX.richBlock('The public `Processor::run()` wraps `ProcessorImpl::run()` in a try/catch. A C++ exception prints `Error: exception: ...` and returns -1. Set `SIMX_BACKTRACE` in the environment to also print a backtrace from the catch site.'),
          ex('wrap')],
        refs: [] },
      { title: 'Perf collection is passive', tag: 'counters', layer: 'memory', phase: ['n-loop'],
        body: () => [
          VX.richBlock('Nothing in `run()` gathers the per-core counters. Each object increments its own `PerfStats` as it ticks, and they are read later, on demand ([counters section](#/practice/counters)). The processor adds three of its own: DRAM reads and writes counted in `tx_callback`s on each memory port, a pending-read gauge that goes up and down in the same callbacks, and the per-cycle sum of that gauge in the loop above. `perf_stats()` assembles the L3 and memory-model statistics when asked.'),
          ex('perf_cb'), ex('perf_agg')],
        refs: [] },
    ];
    const st = VX.stepper({
      steps, ctx, title: 'run() step by step', autoplayMs: 6500,
      onStep: (i, s) => VX.dg.setActive(svg, s.phase || [], { dimOthers: (s.phase || []).length > 0 }),
    });
    return h('div', null,
      VX.dg.wrap(svg, 'The phases of `ProcessorImpl::run()`. The step highlights its phase.'),
      st.el);
  }

  function resetTable() {
    return VX.table({
      columns: [
        { key: 'what', label: 'State' },
        { key: 'state', label: 'Between launches', render: (r) => h('span', { class: ['practice-state', /^Reset/.test(r.state) ? 'practice-state--reset' : 'practice-state--kept'] }, r.state) },
        { key: 'why', label: 'Why, and where' },
      ],
      rows: D().resetKept,
      compact: true,
    });
  }

  // ---------- 3. what a run prints ----------
  const TAG_LAYER = { blackbox: 'config', make: 'test', app: 'app', simx: 'simx', runtime: 'runtime' };

  function logExplorer() {
    const note = h('div', { class: 'practice-lognote' });
    const list = h('div', { class: 'practice-log', role: 'list' });
    const rows = new Map();
    function select(L) {
      rows.forEach((el, line) => el.classList.toggle('is-selected', line === L));
      const k = 'var(--c-' + TAG_LAYER[L.tag] + ')';
      note.style.setProperty('--k', k);
      VX.clear(note).append(
        h('div', null, VX.pill(L.tag === 'simx' ? 'SimX' : L.tag === 'runtime' ? 'runtime' : L.tag, TAG_LAYER[L.tag]), ' ', h('span', { class: 'practice-note' }, 'log line ' + L.n + ', printed by')),
        VX.refs([L.by]),
        VX.richBlock(L.note),
        L.elided ? h('p', { class: 'practice-note' }, 'Shown shortened: ' + L.elided + '.') : '');
    }
    D().logLines.forEach((L) => {
      const btn = h('button', {
        type: 'button', class: 'practice-logrow', role: 'listitem', style: { '--k': 'var(--c-' + TAG_LAYER[L.tag] + ')' },
        onClick: () => select(L), 'aria-label': 'Log line ' + L.n,
      }, h('span', { class: 'practice-ln' }, String(L.n)), h('span', { class: 'practice-logtext' }, L.text));
      rows.set(L, btn);
      list.appendChild(btn);
    });
    select(D().logLines.find((L) => L.key === 'launch'));
    return h('div', null, list, note);
  }

  function sweepExplorer() {
    const S = D().sweep;
    const LAT = [1, 16, 64, 256, 1024, 2048];
    const find = (lat, cr, n) => S.rows.find((r) => r[0] === lat && r[1] === cr && r[2] === n) || null;
    const state = { lat: 1024, cr: 1, n: 32 };
    const latC = VX.ui.slider({ label: 'Control-link latency L, cycles each way', hint: '`VX_CFG_KMU_LINK_LATENCY`', values: LAT, value: state.lat, onInput: (v) => { state.lat = v; draw(); } });
    const crC = VX.ui.select({ label: 'Launch credits D', hint: '`VX_CFG_KMU_LAUNCH_CREDITS`', options: [1, 2, 4], value: state.cr, onChange: (v) => { state.cr = +v; draw(); } });
    const nC = VX.ui.select({ label: '`sgemm -n`', options: [16, 32], value: state.n, hint: 'n=16 was measured only at D=2', onChange: (v) => { state.n = +v; draw(); } });
    const m = VX.ui.metrics([
      { id: 'perf', label: 'PERF cycles', title: 'largest per-core MCYCLE' },
      { id: 'wall', label: 'wall_cycles', title: 'LAUNCH line' },
      { id: 'gap', label: 'wall minus PERF' },
      { id: 'idle', label: 'core_idle_cycles', title: 'LAUNCH line, summed over 4 cores' },
      { id: 'vs', label: 'wall vs L=1' },
    ]);
    const chartHost = h('div', { class: 'practice-chart' });
    const msg = h('div', { class: 'practice-note' });

    function chart() {
      const W = 560, H = 244, L0 = 60, R0 = 100, T0 = 14, B0 = 40;
      const pts = LAT.map((l) => find(l, state.cr, state.n));
      if (!pts.some(Boolean)) return h('div', { class: 'practice-empty' }, 'Not measured: the sweep ran sgemm -n' + state.n + ' only at D=2.');
      const maxWall = Math.max(...S.rows.filter((r) => r[2] === state.n).map((r) => r[4]));
      const mag = Math.pow(10, Math.floor(Math.log10(maxWall)));
      const ymax = Math.ceil(maxWall / (mag / 2)) * (mag / 2);
      const px = (i) => L0 + (i * (W - L0 - R0)) / (LAT.length - 1);
      const py = (v) => H - B0 - (v / ymax) * (H - B0 - T0);
      const svg = VX.dg.svg({ width: W, height: H, label: 'PERF cycles and wall_cycles against control-link latency', minWidth: 340 });
      [0, ymax / 2, ymax].forEach((v) => {
        svg.appendChild(VX.s('line', { x1: L0, x2: W - R0, y1: py(v), y2: py(v), class: v === 0 ? 'practice-axis' : 'practice-grid' }));
        svg.appendChild(VX.s('text', { x: L0 - 6, y: py(v) + 4, class: 'practice-t', 'text-anchor': 'end' }, VX.fmt(v)));
      });
      LAT.forEach((l, i) => svg.appendChild(VX.s('text', { x: px(i), y: H - B0 + 16, class: 'practice-t', 'text-anchor': 'middle' }, String(l))));
      svg.appendChild(VX.s('text', { x: (L0 + W - R0) / 2, y: H - 6, class: 'practice-t', 'text-anchor': 'middle' }, 'link latency L, cycles each way'));
      const si = LAT.indexOf(state.lat);
      svg.appendChild(VX.s('line', { x1: px(si), x2: px(si), y1: T0, y2: H - B0, class: 'practice-sel' }));
      [['perf', 3], ['wall', 4]].forEach(([k, idx]) => {
        const have = LAT.map((l, i) => (pts[i] ? [px(i), py(pts[i][idx]), i] : null)).filter(Boolean);
        svg.appendChild(VX.s('polyline', { points: have.map((p) => p[0] + ',' + p[1]).join(' '), class: 'practice-line practice-line--' + k }));
        have.forEach((p) => svg.appendChild(VX.s('circle', { cx: p[0], cy: p[1], r: p[2] === si ? 6 : 3.5, class: 'practice-dot--' + k })));
      });
      const last = pts[LAT.length - 1];
      if (last) {
        const close = Math.abs(py(last[3]) - py(last[4])) < 15;
        svg.appendChild(VX.s('text', { x: px(LAT.length - 1) + 10, y: py(last[4]) + (close ? -6 : 4), class: 'practice-tl practice-tl--wall' }, 'wall_cycles'));
        svg.appendChild(VX.s('text', { x: px(LAT.length - 1) + 10, y: py(last[3]) + (close ? 14 : 4), class: 'practice-tl practice-tl--perf' }, 'PERF cycles'));
      }
      return VX.dg.wrap(svg, 'Measured points from `' + S.source + '`: ' + S.clusters + ' clusters x ' + S.coresPerCluster + ' cores, L2 and L3 on, `sgemm -n' + state.n + '`, D=' + state.cr + '. The dashed line marks the slider.');
    }

    function draw() {
      const r = find(state.lat, state.cr, state.n);
      const base = find(1, state.cr, state.n);
      if (r) {
        m.set('perf', r[3]); m.set('wall', r[4]); m.set('gap', r[4] - r[3]); m.set('idle', r[5]);
        m.set('vs', base ? (r[4] >= base[4] ? '+' : '') + ((100 * (r[4] - base[4])) / base[4]).toFixed(1) + '%' : 'n/a');
        msg.textContent = '';
      } else {
        ['perf', 'wall', 'gap', 'idle', 'vs'].forEach((k) => m.set(k, '—'));
        msg.textContent = 'Not measured: the sweep did not run L=' + state.lat + ', D=' + state.cr + ', n=' + state.n + '.';
      }
      VX.clear(chartHost).append(chart());
    }
    draw();
    return h('div', null,
      VX.ui.panel('Replay a measured sweep', [latC, crC, nC], h('div', null, m.el, msg)),
      chartHost);
  }

  // ---------- 4. performance counters ----------
  function readPathTable() {
    return VX.table({
      columns: [
        { key: 'step', label: 'Where' },
        { key: 'what', label: 'What happens' },
        { key: 'refs', label: 'Code', render: (r) => VX.refs(r.refs) },
      ],
      rows: D().readPath,
      compact: true,
    });
  }

  function perfPicker() {
    const classes = D().perfClasses;
    const panel = h('div', { class: 'panel' });
    function show(id) {
      const c = classes.find((x) => x.id === id);
      VX.clear(panel).append(
        h('h3', { style: { margin: '0 0 6px', fontSize: '1rem' } }, 'Class ' + c.name),
        VX.richBlock('**`--perf=' + c.flag + '`**, `' + c.konst + '`. ' + c.reports),
        h('div', { class: 'practice-noln' }, VX.codeblock({ title: 'Print format, from the printf strings (placeholders, not captured output)', code: c.printed.join('\n'), lang: 'none', start: 1 })),
        h('div', { class: 'practice-sub' }, 'Counted in: ' + c.owner),
        VX.refs(c.sources),
        h('div', { class: 'practice-sub' }, 'Printed by'),
        VX.refs(c.printRefs),
        c.note ? VX.richBlock(c.note) : '');
    }
    const sel = VX.ui.select({
      label: 'Profiling class (`--perf=N`)',
      options: classes.map((c) => ({ value: c.id, label: c.flag + '  ' + c.name })),
      value: 1,
      onChange: (v) => show(+v),
    });
    show(1);
    return h('div', null, VX.ui.panel('Pick a class', [sel]), panel);
  }

  // ---------- 5. debugging ----------
  function debugSection() {
    return [
      sub('Turning it on'),
      VX.richBlock([
        '1. `--debug=N` on `blackbox.sh` sets `DEBUG=1` and `DEBUG_LEVEL=N` ({{ci/blackbox.sh:83}}) and passes `DEBUG=N` to the driver and app builds ({{ci/blackbox.sh:133}}, {{ci/blackbox.sh:155}}).',
        '2. SimX\'s Makefile then builds with `-g -O0 -DVX_DBG_DEBUG_LEVEL=N`. Without `DEBUG` it builds `-O2 -DNDEBUG` ({{sim/simx/Makefile:130-134}}).',
        '3. The macros in `debug.h` print when their level is at most N. Everything goes to stdout, which `blackbox.sh` redirects to `run.log` in the current directory ({{ci/blackbox.sh:170}}).',
      ].join('\n')),
      ex('mk_debug'),
      ex('dt_macro'),
      ex('ndebug'),
      VX.richBlock('That last block is why a normal run prints no trace and also disables `assert`: **`NDEBUG` turns the macros into empty statements.** The same switch hides two lines you may expect: the `CONFIGS:` dump in the `ProcessorImpl` constructor ({{sim/simx/processor.cpp:239-250}}) and `[VXDRV] START` in the standalone binary ({{sim/simx/main.cpp:150-152}}). Neither is in the sweep logs for that reason.'),
      sub('The macros'),
      VX.table({
        columns: [
          { key: 'macro', label: 'Macro' }, { key: 'header', label: 'Line starts with' },
          { key: 'cycle', label: 'Cycle stamp' }, { key: 'use', label: 'Use' },
        ],
        rows: D().debugMacros, compact: true,
      }),
      sub('What each level shows'),
      VX.table({
        columns: [{ key: 'level', label: '`--debug=`' }, { key: 'shows', label: 'You get' }],
        rows: D().debugLevels, compact: true,
      }),
      VX.richBlock('The counts are `grep` results over `sim/simx` for the literal call forms `DT(3,`, `DT(4,`, `DP(1,` and `DP(3,`. Treat them as a guide to where the trace lives, not a contract. A trace line is `TRACE `, the cycle right-aligned in 10 columns, `": "`, then your message ({{sim/simx/debug.h:51}}). A real pipeline statement is {{sim/simx/core.cpp:532|the schedule trace}}.'),
      VX.callout({ kind: 'warn', title: 'The launch path has no trace statements', body: 'There are no `DT` or `DP` calls in `kmu.cpp` or `cta_dispatcher.cpp` (checked with `grep`), so `--debug=3` shows the pipeline but not which lane a CTA went to. `kmu.h` includes `types.h`, which includes `debug.h`, so the macros are already available there. Add a line at the send site before you debug a policy change:' }),
      sketch({ title: 'a trace line at the KMU send site (sim/simx/kmu/kmu.cpp, near line 154)', lang: 'cpp', code:
`bus_out.at(target).send(req, 0);
++inflight_[target];
DT(3, "kmu: cta " << req.cta_id << " -> lane " << target << ", inflight=" << inflight_[target]);` }),
      sub('Reading the log'),
      h('div', { class: 'practice-noln' }, VX.codeblock({ title: 'Commands from docs/debugging.md and docs/perfetto_analysis.md', lang: 'sh', start: 1, code:
`./ci/blackbox.sh --driver=simx --app=demo --debug=3 --log=run_simx.log
./ci/trace_csv.py -tsimx run_simx.log -otrace_simx.csv
python3 ci/perfetto.py run_simx.log -t simx -c -o vortex.perfetto.json.gz` })),
      VX.richBlock('`trace_csv.py` makes a per-instruction CSV sorted by instruction UUID ({{docs/debugging.md:89-104}}). `perfetto.py` converts the log into a timeline you can open in Perfetto ({{docs/perfetto_analysis.md:36}}).'),
      sub('Things that change what you can debug'),
      bullets([
        '**Tracing needs a serial build.** Leave `SIMX_MT` unset or 0/1 when tracing ({{docs/debugging.md:32}}).',
        '**`SIMX_FUNCTIONAL` is not for cycles.** It collapses latencies and backpressure; its cycle counts are non-physical ({{docs/debugging.md:39-52}}). Never use it for a link-latency study.',
        '**Exceptions.** `SIMX_BACKTRACE=1` prints a backtrace when `Processor::run()` catches one ({{sim/simx/processor.cpp:661}}).',
        '**Source-level debugging of a kernel** uses the standalone binary: `simx -d prog.bin` serves OpenOCD over remote bitbang ({{sim/simx/main.cpp:154-213}}, {{docs/kernel_debugging.md:76}}). The host-linked path has no such mode.',
        '**Stale docs.** `docs/kernel_debugging.md` lists `-c`, `-w` and `-t` options ({{docs/kernel_debugging.md:135}}), but the `getopt` string accepts only `s`, `h`, `d`, `p` and `V` ({{sim/simx/main.cpp:51}}).',
      ]),
      VX.richBlock('For the flags that map to `CONFIGS`, and a command builder, see the [controls page](#/controls).'),
    ];
  }

  // ---------- 6. recipes ----------
  function recipePanel(R) {
    return h('div', null,
      h('div', { class: 'practice-concept' }, h('strong', null, 'Concept: '), h('a', { href: R.concept.href }, R.concept.text)),
      VX.richBlock(R.intro),
      sub('Files to touch'),
      VX.table({
        columns: [
          { key: 'chip', label: 'Where', render: (r) => VX.ref(r.chip) },
          { key: 'what', label: 'What' },
        ],
        rows: R.files, compact: true,
      }),
      sub('Real code to model it on'),
      VX.refs(R.model),
      (R.excerpts || []).map((k) => ex(k)),
      sub('Sketch'),
      R.sketches.map(sketch),
      sub('Watch out for'),
      bullets(R.pitfalls));
  }

  function recipes() {
    const tabs = D().recipes.map((R) => ({ id: R.id, label: R.label, render: () => recipePanel(R) }));
    return VX.tabs(tabs, { initial: 0 });
  }

  function plannedTable() {
    return VX.table({
      columns: [
        { key: 'plan', label: 'Planned work' },
        { key: 'where', label: 'Where it lands' },
        { key: 'how', label: 'Recipe' },
        { key: 'doc', label: 'Source' },
      ],
      rows: D().planned, compact: true,
    });
  }

  VX.pages.register({
    id: 'practice', title: 'SimX in practice', group: 'simx', order: 70, layer: 'simx',
    summary: 'What a SimX run does and prints: run() lifecycle, perf counters, debug traces, and where to add things.',
    render(root, ctx) {
      injectStyle();
      root.classList.add('practice-root');
      const entry = entryDiagram();
      root.append(
        VX.pageHead({
          kicker: 'SimX',
          title: 'SimX in practice',
          lede: 'How a [[simx]] run starts, what `ProcessorImpl::run()` does, what the run prints and why one of its numbers misses launch overhead, how the performance counters work, and where in the code to add a knob, a latency, a counter, a component or a launch policy.',
        }),

        VX.section({ id: 'entry-points', title: 'Two ways SimX runs',
          intro: 'The same `ProcessorImpl` is driven two ways. Almost everything you do, including every [[blackbox]] run and the study\'s sweeps, uses the **host-linked** path: the application, the runtime and SimX share one process, and the runtime starts the simulation on a worker thread. The **standalone** `simx` binary is a separate, simpler front end for single programs.' },
          entry.wrap, entry.detail,
          sub('The two paths side by side'),
          compareTable(),
          VX.callout({ kind: 'warn', title: 'Only the host-linked path prints LAUNCH and PERF', body: 'Both lines come from code that the standalone binary never calls: `LAUNCH:` is printed at the end of `run()`, and `main.cpp` drives the processor with `cycle()` instead. If a number you expect is missing, check which path you are on.' }),
          VX.callout({ kind: 'chiplet', body: 'The study uses the host-linked path throughout. Its sweep script runs `blackbox.sh` and reads the `PERF:` and `LAUNCH:` lines from the log ({{project/scripts/sgemm_sweep.sh:24-27}}).' })),

        VX.section({ id: 'run-lifecycle', title: 'ProcessorImpl::run() step by step',
          intro: 'On the host-linked path one launch is one call to `ProcessorImpl::run()`. It is short, and it is where launch accounting was added. Step through it with the real code.' },
          lifecycleStepper(ctx),
          sub('What is reset and what is kept between launches'),
          VX.richBlock('Each launch is a separate `run()`. Knowing what survives matters for any study that chains kernels: the caches and counters that carry over decide whether launch 2 looks like launch 1.'),
          resetTable(),
          VX.callout({ kind: 'chiplet', body: 'The project doc says the same in one sentence: between launches everything except the L3 and DRAM is reset, and host time is zero ({{project/docs/engineering_decisions.md:41}}). That is why a chain of small GEMMs sees no gap between kernels today, which is the motivation for decision D1.' })),

        VX.section({ id: 'output', title: 'What a run prints',
          intro: 'This is a real run from the project\'s control-link sweep: `sgemm -n32` on 2 clusters x 2 cores with a 2048-cycle control link and one launch credit. The lines are copied from `logs/sweeps/ctrl_link_sweep/L2048_D1_n32.log`; click one to see which code printed it.' },
          logExplorer(),
          sub('Why PERF cycles undercounts launch overhead'),
          bullets([
            'A core\'s MCYCLE ticks only while the scheduler is running or an instruction is in flight ({{sim/simx/core.cpp:486-488}}). Cycles waiting for the first CTA, for the next CTA over the link, or after the last warp are not counted.',
            'The `cycles` in the `PERF:` line is the **largest** of those per-core counts ({{sw/runtime/common/perf.cpp:361}}), so it measures the busiest core\'s work, not elapsed time.',
            '`wall_cycles` is the platform clock between start and done, so it includes launch-lane latency, waiting for credits, and the tail. `core_idle_cycles` is the sum of wall minus busy over cores ({{sim/simx/processor.cpp:389-393}}).',
            '`LAUNCH:` is per launch; the [[mpm|MPM counters]] behind `PERF:` accumulate from device reset ({{sim/simx/core.cpp:466-470}}). With several launches, `PERF` is a running total and the sweep script sums the `LAUNCH:` lines ({{project/scripts/sgemm_sweep.sh:46-47}}).',
          ]),
          VX.richBlock('In the annotated run the kernel did 29,232 cycles of work on the busiest core, yet the launch took 65,540 cycles of wall-clock: 36,308 cycles of overhead that `PERF` cannot show (derived). Replay the rest of the sweep below.'),
          sweepExplorer(),
          VX.richBlock('Reading it: at D=1 the wall time is flat up to L=256, then rises. At L=1024 it is 33,527 against 29,244 at L=1 (+14.6%), and at L=2048 it is 65,540 (2.2x); at D=4 the same L=2048 costs 31,176 (+6.6%). Those are derived from the table and are one workload on one topology, one run per point: measured points, not a conclusion. `PERF cycles` stays within 29,125 to 29,240 across all of them.'),
          VX.callout({ kind: 'chiplet', body: 'Use `wall_cycles` and `core_idle_cycles` for the control-link study, never `PERF cycles`. The check-in says it directly: the stock per-core cycle counter skips idle cycles, so it cannot measure launch overhead ({{project/docs/checkin.md:30}}). The data is in {{project/results/ctrl_link_sweep.csv}}; the logs are under `logs/sweeps/ctrl_link_sweep/` in the project repo (git-ignored; the sweep script writes them).' })),

        VX.section({ id: 'counters', title: 'Performance counters',
          intro: 'Counters are passive. Each SimX object increments a `PerfStats` struct as it ticks, and a counter is printed only if the app asks for it. The runtime reads them back over the same DCR path that carries everything else, one 32-bit half at a time.' },
          VX.callout({ kind: 'warn', title: '--perf=N picks what is printed, not what is counted', body: '`--perf=N` adds `-DPERF_ENABLE` to [[configs|CONFIGS]] and exports `VORTEX_PROFILING=N` ({{ci/blackbox.sh:82}}, {{ci/blackbox.sh:210}}). In SimX nothing reads `PERF_ENABLE`: the only SimX mention is the Makefile that defines it ({{sim/simx/Makefile:136-139}}). Every counter is always collected, and `VORTEX_PROFILING` only chooses which [[perf-class]] the runtime reads and prints ({{sw/runtime/common/perf.cpp:44-46}}).' }),
          sub('How a counter gets from SimX to the PERF line'),
          readPathTable(),
          VX.codeblock({ title: 'The tag the runtime builds', ref: D().excerpts.mpm_query.ref, code: D().excerpts.mpm_query.code, lang: 'cpp' }),
          VX.codeblock({ title: 'What the core does with it', ref: D().excerpts.core_dcr.ref, code: D().excerpts.core_dcr.code, lang: 'cpp' }),
          sub('The classes'),
          VX.richBlock('Choose a class to see the lines it prints, which SimX structs hold its counters, and where they are incremented. The class values are `VX_DCR_MPM_CLASS_*` in {{VX_types.toml:591-608}}; the `--perf` help text lists the same numbers ({{ci/blackbox.sh:36-37}}).'),
          perfPicker(),
          VX.callout({ kind: 'rtl', body: 'SimX is the RTL\'s timing model. `model_parity` runs the same app and configuration on SimX and rtlsim and requires identical retired instructions and cycles within a tolerance (default 5%), and a change that moves cycles on one side must change the other ({{AGENTS.md:94}}). The chiplet knobs default to stock values for that reason: with defaults the modified simulator matches stock Vortex ({{project/docs/checkin.md:31}}), and no source under `hw/` reads the new knobs (checked with `grep`), so a non-default link setting has no RTL twin. Keep parity cases at the defaults.' })),

        VX.section({ id: 'debugging', title: 'Debugging and traces',
          intro: 'SimX is C++ that runs in your process, so the usual tools work: a debugger, `printf`-style tracing, and sanitizers. The built-in trace is controlled by `--debug=N` and the `DT` and `DP` macros in `sim/simx/debug.h`. Everything here is SimX-only; the standalone binary also has a debug-module mode for GDB.' },
          debugSection()),

        VX.section({ id: 'recipes', title: 'Where to add things',
          intro: 'Five changes cover most of the study\'s planned SimX work. Each tab lists the files and lines to touch, an illustrative sketch built from a real pattern in the repo, and the traps. **Sketches are illustrative: they are not in the repository and have not been compiled.** The "real code to model it on" chips point at the actual patterns they copy.' },
          VX.richBlock('The edit-run loop is the same for all of them. Re-run `../configure` from `build/` after any toml or Makefile edit ({{AGENTS.md:55-56}}), then run one configuration and read the `CONFIGS`, `LAUNCH:` and `PERF:` lines. The sweep script runs this exact command, one configuration at a time ({{project/scripts/sgemm_sweep.sh:38-40}}):'),
          h('div', { class: 'practice-noln' }, VX.codeblock({ title: 'A single run, as the sweep script issues it (inside the container, from vortex/build)', lang: 'sh', start: 1,
            code: 'CONFIGS="-DVX_CFG_KMU_LINK_LATENCY=64 -DVX_CFG_KMU_LAUNCH_CREDITS=1" ./ci/blackbox.sh --driver=simx --app=sgemm \\\n  --clusters=2 --cores=2 --l2cache --l3cache --args=-n32' })),
          recipes(),
          sub('The study\'s planned work and the code it touches'),
          VX.richBlock('From the check-in\'s remaining-task list ({{project/docs/checkin.md:44-56}}) and decisions D1 to D4 ({{project/docs/engineering_decisions.md}}). The decision doc was written against upstream `ca18837`, so its line numbers can be stale; the lines below were checked against `532d749`.'),
          plannedTable()),
      );
    },
  });
})();
