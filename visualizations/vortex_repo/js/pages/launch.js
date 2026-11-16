/* Kernel launch, end to end.  Owner: page D.
   Data, the KMU simulator and its rule set live in data/launch.js (VX.data.launch). */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.launch;
  const fmt = VX.fmt;

  const STYLE = `
.launch-code pre { font-size: 0; line-height: 0; }
.launch-code .code-line { font-size: .82rem; line-height: 1.55; }
.launch-stepper .stepper-head > .stepper-dots { order: 9; flex: 1 1 100%; }
.launch-bar { display: flex; height: 34px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); overflow: hidden; margin: 8px 0 4px; background: var(--surface); }
.launch-seg { display: flex; align-items: center; justify-content: center; font: 600 .7rem var(--mono); color: var(--bg); min-width: 2px; overflow: hidden; border-right: 1px solid var(--surface); white-space: nowrap; }
.launch-seg--kernel { background: var(--c-runtime); }
.launch-seg--cta { background: var(--c-control); }
.launch-barcap { display: flex; justify-content: space-between; gap: 12px; font-size: .8rem; color: var(--text-2); flex-wrap: wrap; }
.launch-kind { font: 700 .7rem var(--font); letter-spacing: .04em; text-transform: uppercase; padding: 1px 7px; border-radius: 999px; border: 1px solid; white-space: nowrap; }
.launch-kind--kernel { color: var(--c-runtime); border-color: var(--c-runtime); }
.launch-kind--cta { color: var(--c-control); border-color: var(--c-control); }
.launch-walk { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
.launch-layer { display: inline-grid; gap: 3px; padding: 8px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
.launch-layer-title { grid-column: 1 / -1; font: 600 .74rem var(--mono); color: var(--text-2); }
.launch-cell { width: 34px; height: 34px; border-radius: 4px; display: flex; align-items: center; justify-content: center; font: 600 .74rem var(--mono); border: 1px dashed var(--border-strong); color: var(--text-3); position: relative; background: var(--surface-2); }
.launch-cell.is-sent { color: #fff; border-style: solid; border-color: transparent; text-shadow: 0 1px 1px rgb(0 0 0 / .35); }
.launch-cell.is-first::after { content: ''; position: absolute; left: 2px; top: 2px; width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .4); }
.launch-cell.is-now { outline: 3px solid var(--text); outline-offset: 1px; z-index: 1; }
.launch-cell.gl { border-left: 3px solid var(--text); }
.launch-cell.gt { border-top: 3px solid var(--text); }
.launch-side { flex: 1 1 260px; min-width: 240px; }
.launch-kv { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; font-size: .86rem; margin: 6px 0; }
.launch-kv dt { color: var(--text-2); }
.launch-kv dd { margin: 0; font-family: var(--mono); }
.launch-sw { display: inline-block; width: 11px; height: 11px; border-radius: 3px; vertical-align: -1px; margin-right: 4px; }
.launch-live { width: 100%; border-collapse: collapse; font-size: .82rem; }
.launch-live th { text-align: left; font-size: .7rem; text-transform: uppercase; letter-spacing: .05em; color: var(--text-2); padding: 3px 8px; border-bottom: 1px solid var(--border); white-space: nowrap; }
.launch-live td { padding: 3px 8px; border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; white-space: nowrap; }
.launch-live td.is-full { color: var(--warn); font-weight: 700; }
.launch-axis { fill: var(--text-3); font: 500 10px var(--mono); }
.launch-axis-line { stroke: var(--border); stroke-width: 1; }
.launch-rowlabel { fill: var(--text-2); font: 600 10.5px var(--mono); dominant-baseline: middle; }
.launch-cover { fill: var(--surface); opacity: .82; }
.launch-cursor { stroke: var(--text); stroke-width: 1.4; }
.launch-linetext { font: 500 .82rem var(--mono); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 6px 10px; overflow-x: auto; white-space: nowrap; }
.launch-notes li { margin: .3em 0; }
.launch-strip { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0; }
.launch-box { min-width: 44px; padding: 4px 8px; text-align: center; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--surface-2); font: 600 .74rem var(--mono); }
.launch-box small { display: block; font: 500 .66rem var(--font); color: var(--text-2); }
.launch-box--ctl { border-color: var(--c-control); background: color-mix(in srgb, var(--c-control) 14%, var(--surface)); }
.launch-box--run { border-color: var(--c-compute); background: color-mix(in srgb, var(--c-compute) 14%, var(--surface)); }
.launch-box--off { border-style: dashed; color: var(--text-3); background: var(--surface); }
.launch-box--bad { border-color: var(--bad); }
.launch-tiles { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.launch-result { padding: 10px 14px; border-radius: var(--radius); border: 1px solid var(--border-strong); font-weight: 600; margin: 10px 0; }
.launch-result--exit { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 10%, var(--surface)); }
.launch-result--loop { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 10%, var(--surface)); }
.launch-checks { display: grid; gap: 4px; }
.launch-checks .ctrl--toggle { padding: 4px 0; }
.launch-scrub { width: 100%; accent-color: var(--c-compute); }
.launch-simbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0; }
.launch-simbar .grow { flex: 1 1 200px; min-width: 160px; }
.launch-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .78rem; color: var(--text-2); margin: 4px 0 0; }
.launch-presets { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
.launch-presetnote { font-size: .84rem; color: var(--text-2); margin: 0 0 8px; }
.launch-scroll { overflow-x: auto; }
@media (max-width: 640px) { .launch-cell { width: 28px; height: 28px; font-size: .66rem; } }
`;

  const hue = (i) => `hsl(${Math.round((i * 137.508) % 360)} 58% 46%)`;
  const go = (page, anchor) => () => VX.router.go(page, anchor);
  // clear `el` and fill it; null and false children are skipped (native append() would print "null")
  const put = (el, ...c) => { VX.clear(el); el.appendChild(VX.frag(c)); return el; };
  const code = (o) => h('div', { class: 'launch-code' }, VX.codeblock(o));

  function addStyle() {
    const old = document.getElementById('launch-style');
    if (old) old.remove();
    document.head.appendChild(h('style', { id: 'launch-style' }, STYLE));
  }

  // =========================================================================================
  // 1. The path: diagram + stepper
  // =========================================================================================
  function pathSection(ctx) {
    const svg = VX.dg.svg({ width: 990, height: 506, label: 'Kernel launch path from host call to completion', minWidth: 780 });
    const X = [20, 270, 520, 770];
    const Y = [30, 160, 290, 420];
    const stepOf = {};
    D.STEPS.forEach((st, i) => st.nodes.forEach((n) => { if (!(n in stepOf)) stepOf[n] = i; }));
    let stepper = null;
    const N = (o) => VX.dg.node(svg, Object.assign({ w: 200, h: 66, onClick: () => stepper && stepper.go(stepOf[o.id]) }, o));
    const E = (o) => VX.dg.edge(svg, o);
    const cap = (x, y, t) => VX.dg.text(svg, x, y, t, { cls: 'dg-sub' });

    cap(20, Y[0] - 10, 'HOST PROCESS  ·  sw/runtime');
    cap(20, Y[1] - 10, 'SIMX  ·  processor and KMU');
    cap(20, Y[2] - 10, 'SIMX  ·  one core');
    cap(20, Y[3] - 10, 'COMPLETION');

    N({ id: 'host', x: X[0], y: Y[0], tag: 'host app', label: 'vx_enqueue_launch', sub: 'vortex2.h', layer: 'app' });
    N({ id: 'queue', x: X[1], y: Y[0], tag: 'runtime', label: 'Queue::enqueue_launch', sub: 'queue.cpp', layer: 'runtime' });
    N({ id: 'ring', x: X[2], y: Y[0], tag: 'runtime', label: '20 DCR writes to CP ring', sub: 'queue.cpp · device.cpp', layer: 'runtime' });
    N({ id: 'cp', x: X[3], y: Y[0], tag: 'simx backend', label: 'CommandProcessor', sub: 'sim/common/cmd_processor.cpp', layer: 'control' });

    N({ id: 'dcrw', x: X[3], y: Y[1], tag: 'ProcessorImpl::dcr_write', label: 'Kmu::dcr_write', sub: 'stores the descriptor', layer: 'control' });
    N({ id: 'start', x: X[2], y: Y[1], tag: 'ProcessorImpl::run', label: 'Kmu::start', sub: 'arms the walk', layer: 'control' });
    N({ id: 'ktick', x: X[1], y: Y[1], tag: 'one per processor', label: 'Kmu::on_tick', sub: 'credits · steer · grid walk', layer: 'control',
      chiplet: { role: 'coordinator', text: 'coordinator chiplet' } });
    N({ id: 'lane', x: X[0], y: Y[1], tag: 'one per core', label: 'launch lane', sub: 'DelayBuffer + RegSlice', layer: 'control' });

    N({ id: 'disp', x: X[0], y: Y[2], tag: 'per core', label: 'CtaDispatcher::step', sub: 'cta_dispatcher.cpp', layer: 'control',
      chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
    N({ id: 'sched', x: X[1], y: Y[2], tag: 'per core', label: 'Scheduler', sub: 'activate_warp', layer: 'compute' });
    N({ id: 'kern', x: X[2], y: Y[2], tag: 'device code', label: '__vx_cta_entry → kernel', sub: 'vx_start.S · kernel.cpp', layer: 'kernel' });
    N({ id: 'exit', x: X[3], y: Y[2], tag: 'per core', label: 'warp exit: tmc x0', sub: 'setTmask → warp_done', layer: 'compute' });

    N({ id: 'loop', x: X[3], y: Y[3], tag: 'ProcessorImpl::run', label: 'poll running + idle', sub: 'processor.cpp', layer: 'control' });
    N({ id: 'ret', x: X[2], y: Y[3], tag: 'ProcessorImpl::run', label: 'LAUNCH: line, return', sub: 'processor.cpp', layer: 'control' });
    N({ id: 'cpwait', x: X[1], y: Y[3], tag: 'simx backend', label: 'CP launch FSM → Idle', sub: 'cmd_processor.cpp', layer: 'control' });
    N({ id: 'hostret', x: X[0], y: Y[3], tag: 'runtime', label: 'host poll returns', sub: 'device.cpp', layer: 'runtime' });

    const mid = (r) => Y[r] + 33;
    E({ id: 'e-host-queue', from: [220, mid(0)], to: [270, mid(0)] });
    E({ id: 'e-queue-ring', from: [470, mid(0)], to: [520, mid(0)] });
    E({ id: 'e-ring-cp', from: [720, mid(0)], to: [770, mid(0)] });
    E({ id: 'e-cp-dcrw', from: [870, Y[0] + 66], to: [870, Y[1]], kind: 'ctrl', label: 'hook', labelAt: [880, 128], labelAnchor: 'start' });
    E({ id: 'e-dcrw-start', from: [770, mid(1)], to: [720, mid(1)], kind: 'ctrl' });
    E({ id: 'e-start-ktick', from: [520, mid(1)], to: [470, mid(1)] });
    E({ id: 'e-ktick-lane', from: [270, Y[1] + 20], to: [220, Y[1] + 20], label: 'req', labelAt: [245, Y[1] + 8],
      chiplet: { role: 'control-link', text: 'control link' }, chipletAt: [245, Y[1] - 6] });
    E({ id: 'e-lane-disp', from: [160, Y[1] + 66], to: [160, Y[2]] });
    E({ id: 'e-credit', from: [220, Y[2] + 14], via: [[245, Y[2] + 14], [245, Y[1] + 52]], to: [270, Y[1] + 52], kind: 'ctrl',
      label: 'credit', labelAt: [236, 266], labelAnchor: 'end', chiplet: { role: 'control-link' } });
    E({ id: 'e-disp-sched', from: [220, Y[2] + 46], to: [270, Y[2] + 46] });
    E({ id: 'e-sched-kern', from: [470, mid(2)], to: [520, mid(2)] });
    E({ id: 'e-kern-exit', from: [720, mid(2)], to: [770, mid(2)] });
    E({ id: 'e-exit-loop', from: [870, Y[2] + 66], to: [870, Y[3]] });
    E({ id: 'e-loop-ret', from: [770, mid(3)], to: [720, mid(3)] });
    E({ id: 'e-ret-cpwait', from: [520, mid(3)], to: [470, mid(3)] });
    E({ id: 'e-cpwait-hostret', from: [270, mid(3)], to: [220, mid(3)] });

    stepper = VX.stepper({
      steps: D.STEPS, ctx, title: 'Launch', autoplayMs: 6500,
      onStep: (i, st) => VX.dg.setActive(svg, st.nodes.concat(st.edges), { dimOthers: true }),
    });

    return VX.section({
      id: 'path', title: 'The launch path, step by step',
      intro: 'One `vx_enqueue_launch` call turns into about twenty register writes, one start pulse, a per-cycle hardware-style loop in the [[kmu]], and finally a poll that notices nothing is left. Step through it with the buttons or the arrow keys; click a box in the diagram to jump to its step. Solid arrows are data or calls, dashed arrows are control. The orange outlines appear with the **Chiplet overlay**.',
    },
    VX.dg.wrap(svg, 'Rows are the three places the launch lives: the runtime in the host process, the SimX processor and its KMU, and one core. The last row is the way back.'),
    VX.legend([{ label: 'Host app', layer: 'app' }, { label: 'Runtime', layer: 'runtime' }, { label: 'Launch control (CP, KMU, dispatcher)', layer: 'control' }, { label: 'Core', layer: 'compute' }, { label: 'Device code', layer: 'kernel' }]),
    h('div', { class: 'launch-stepper' }, stepper.el),
    VX.callout({ kind: 'note', title: 'Two clocks', body: 'Steps 1 to 5 run on the host in ordinary C++ and take no simulated cycles. Step 6 starts `run()`; cycle 0 is its first tick, when the KMU sends its first CTA (step 7). `wall_cycles` and the idle-cycle count cover steps 7 to 14.' }),
    );
  }

  // =========================================================================================
  // 2. kmu_req_t anatomy
  // =========================================================================================
  function descriptorSection() {
    const total = D.FIELDS.reduce((a, f) => a + f.bytes, 0);
    const perCta = D.FIELDS.filter((f) => f.kind === 'cta').reduce((a, f) => a + f.bytes, 0);
    const perKernel = total - perCta;
    const bar = h('div', { class: 'launch-bar', role: 'img', 'aria-label': `kmu_req_t: ${total} bytes, ${perKernel} per kernel and ${perCta} per CTA` },
      D.FIELDS.map((f) => h('span', { class: ['launch-seg', 'launch-seg--' + f.kind], style: { flex: f.bytes + ' 0 0' }, title: `${f.name}: ${f.bytes} B` }, f.bytes >= 8 ? f.name : '')));
    const cap = h('div', { class: 'launch-barcap' },
      h('span', null, VX.rich(`**${total} B** of fields in total`)),
      h('span', null, h('span', { class: 'launch-sw', style: { background: 'var(--c-runtime)' } }), VX.rich(`same for the whole kernel: **${perKernel} B**`)),
      h('span', null, h('span', { class: 'launch-sw', style: { background: 'var(--c-control)' } }), VX.rich(`changes per CTA: **${perCta} B**`)));

    const table = VX.table({
      compact: true,
      columns: [
        { key: 'name', label: 'Field', render: (f) => '`' + f.name + '`' },
        { key: 'bytes', label: 'Bytes', num: true },
        { key: 'kind', label: 'Varies', render: (f) => h('span', { class: ['launch-kind', 'launch-kind--' + f.kind] }, f.kind === 'cta' ? 'per CTA' : 'per kernel') },
        { key: 'set', label: 'Comes from', render: (f) => f.set },
        { key: 'what', label: 'Meaning', render: (f) => f.what + ' {{sim/simx/kmu/kmu.h:' + f.line + '|kmu.h:' + f.line + '}}' },
      ],
      rows: D.FIELDS,
    });

    // control-byte calculator (decision D3)
    const cN = VX.ui.slider({ label: 'CTAs in the launch', values: [16, 64, 256, 1024, 4096], value: 256 });
    const cC = VX.ui.slider({ label: 'Compute chiplets', values: [1, 2, 4, 8], value: 2 });
    const cF = VX.ui.select({ label: 'Message format (D3)', options: [
      { value: 'a', label: '(a) full kmu_req_t on every CTA' },
      { value: 'b', label: '(b) descriptor once per chiplet, then cta_id + block_idx' },
      { value: 'c', label: '(c) descriptor once per chiplet, then cta_id only' }], value: 'b' });
    const out = VX.ui.metrics([{ id: 'req', label: 'CTA request bytes' }, { id: 'cred', label: 'Credit bytes' }, { id: 'tot', label: 'Control bytes' }, { id: 'per', label: 'Per CTA' }]);
    const upd = () => {
      const n = cN.get(), c = cC.get(), f = cF.get();
      const perCtaB = f === 'a' ? total : f === 'b' ? perCta - 1 : 4;     // (b): cta_id 4 + block_idx 12; (c): cta_id 4
      const desc = f === 'a' ? 0 : c * perKernel;
      const req = f === 'a' ? n * total : desc + n * perCtaB;
      const cred = n;                                                       // one uint8_t credit message per CTA
      out.set('req', req); out.set('cred', cred); out.set('tot', req + cred);
      out.set('per', ((req + cred) / n).toFixed(1) + ' B');
    };
    [cN, cC].forEach((c) => c.input.addEventListener('input', upd));
    cF.input.addEventListener('change', upd);
    upd();

    return VX.section({
      id: 'descriptor', title: 'What the KMU sends: kmu_req_t',
      intro: 'The [[kmu-req|request]] is the only thing that crosses the launch lane. SimX copies the whole struct on every CTA. Most of it never changes during a launch, and the page\'s byte counts come from adding up the field widths, as decision D3 does.',
    },
    bar, cap, table,
    VX.richBlock('The runtime writes the "per kernel" fields once as [[launch-dcr|DCRs]] ({{sw/runtime/common/queue.cpp:452-477|20 writes}}); the KMU latches them in `Kmu::dcr_write` and copies them into each request in `next_cta` ({{sim/simx/kmu/kmu.cpp:184-208|the copy}}). Only `cta_id` and `block_idx` come from the [[grid-walk|walk]]; `is_first_of_cluster` is the flag the dispatcher uses to reserve a slot window for a [[cta-cluster]].'),
    VX.callout({ kind: 'chiplet', title: 'Decision D3: what a real control link would carry', body: [
      VX.richBlock('Claim 2 says control bytes are tiny next to data bytes. {{project/docs/engineering_decisions.md|D3}} estimates that with the full 98 B message on every CTA the control share is about 28% at two chiplets. Sending the 81 B descriptor once per chiplet per kernel and about 16 B per CTA brings it to about 6%. SimX passes the full struct internally, so the link model would only charge bytes per format. Try the arithmetic here (it is not measured: SimX has no byte counters yet, see {{project/docs/checkin.md|checkin §4}}).'),
      VX.ui.panel('Control bytes for one launch', [cN, cC, cF], out.el),
      VX.richBlock('Format (b) counts `cta_id` (4 B) and `block_idx` (12 B) per CTA. D3 says "about 16 B"; the field list above gives 17 B per CTA, the extra byte being `is_first_of_cluster`. Credits are one `uint8_t` message per CTA ({{sim/simx/kmu/kmu.h:53|credit_in}}). Completion messages from decision D1 are not counted.'),
    ] }));
  }

  // =========================================================================================
  // 3. Grid walk
  // =========================================================================================
  function gridWalkSection(ctx) {
    const st = { grid: [4, 4, 1], cl: [2, 2, 1], cores: 3, i: 0, playing: false, speed: 3 };
    const gx = VX.ui.slider({ label: 'grid_dim X', min: 1, max: 8, value: 4, onInput: () => rebuild() });
    const gy = VX.ui.slider({ label: 'grid_dim Y', min: 1, max: 8, value: 4, onInput: () => rebuild() });
    const gz = VX.ui.slider({ label: 'grid_dim Z', min: 1, max: 3, value: 1, onInput: () => rebuild() });
    const cx = VX.ui.slider({ label: 'cluster_dim X', min: 1, max: 4, value: 2, onInput: () => rebuild() });
    const cy = VX.ui.slider({ label: 'cluster_dim Y', min: 1, max: 4, value: 2, onInput: () => rebuild() });
    const cz = VX.ui.slider({ label: 'cluster_dim Z', min: 1, max: 3, value: 1, onInput: () => rebuild() });
    const cores = VX.ui.slider({ label: 'Cores (all lanes ready)', min: 1, max: 8, value: 3, onInput: () => rebuild() });
    const layers = h('div', { class: 'launch-walk' });
    const side = h('div', { class: 'launch-side' });
    const note = h('div', { class: 'small muted' });
    const playB = VX.ui.button({ label: '▶ Play', primary: true, onClick: () => togglePlay() });
    const stepB = VX.ui.button({ label: 'Step', onClick: () => { pause(); setI(st.i + 1); } });
    const resetB = VX.ui.button({ label: 'Reset', onClick: () => { pause(); setI(0); } });
    const speed = VX.ui.select({ label: 'Speed', options: [{ value: 1.5, label: 'slow' }, { value: 4, label: 'medium' }, { value: 12, label: 'fast' }], value: 4, onChange: (v) => { st.speed = +v; if (timer) { clearInterval(timer); timer = ctx.interval(st.tick, 1000 / st.speed); } } });
    st.speed = 4;
    let seq = [], cells = [], eff = null, timer = null;

    // largest divisor of g not above c (the runtime rejects a non-divisor, queue.cpp:329)
    const divisorLE = (g, c) => { let d = Math.min(c, g); while (g % d) d--; return d; };

    function rebuild() {
      const grid = [gx.get(), gy.get(), gz.get()];
      const want = [cx.get(), cy.get(), cz.get()];
      const cl = grid.map((g, k) => divisorLE(g, want[k]));
      const clamped = cl.some((v, k) => v !== want[k]);
      eff = { grid, cl };
      st.cores = cores.get();
      seq = D.walkSequence(grid, cl, st.cores);
      VX.clear(layers);
      cells = [];
      for (let z = 0; z < grid[2]; z++) {
        const layer = h('div', { class: 'launch-layer', style: { gridTemplateColumns: `repeat(${grid[0]}, auto)` } },
          h('div', { class: 'launch-layer-title' }, `z = ${z}`));
        for (let y = 0; y < grid[1]; y++) for (let x = 0; x < grid[0]; x++) {
          const c = h('div', { class: ['launch-cell', x % cl[0] === 0 && 'gl', y % cl[1] === 0 && 'gt'], title: `block (${x}, ${y}, ${z})` }, '');
          cells[x + grid[0] * (y + grid[1] * z)] = c;
          layer.appendChild(c);
        }
        layers.appendChild(layer);
      }
      note.textContent = '';
      note.append(VX.rich(clamped
        ? `The runtime rejects a grid that is not a whole number of clusters (` + '{{sw/runtime/common/queue.cpp:329|queue.cpp:329}}' + `). Showing the nearest valid shape: cluster ${cl.join(' × ')}.`
        : `Thick borders mark cluster boundaries; the dot marks the first member of each cluster.`));
      setI(seq.length);
    }

    function setI(i) {
      st.i = VX.clamp(i, 0, seq.length);
      const g = eff.grid;
      seq.forEach((r, k) => {
        const idx = r.block_idx[0] + g[0] * (r.block_idx[1] + g[1] * r.block_idx[2]);
        const c = cells[idx];
        const sent = k < st.i;
        c.classList.toggle('is-sent', sent);
        c.classList.toggle('is-first', sent && r.first);
        c.classList.toggle('is-now', k === st.i - 1);
        c.style.background = sent ? hue(r.core) : '';
        c.textContent = sent ? String(r.cta_id) : '';
      });
      renderSide();
    }

    function renderSide() {
      VX.clear(side);
      const r = st.i > 0 ? seq[st.i - 1] : null;
      const nxt = seq[st.i];
      const dl = (k, v) => [h('dt', null, k), h('dd', null, v)];
      side.append(
        h('div', { class: 'small muted' }, `CTA ${st.i} of ${seq.length} sent  ·  grid ${eff.grid.join('×')}, cluster ${eff.cl.join('×')}, ${st.cores} core${st.cores > 1 ? 's' : ''}`),
        h('dl', { class: 'launch-kv' },
          r ? dl('last sent', `cta_id ${r.cta_id} → core ${r.core}`) : dl('last sent', '(none yet)'),
          r ? dl('block_idx', `(${r.block_idx.join(', ')}) = origin (${r.group_origin.join(', ')}) + offset (${r.intra_offset.join(', ')})`) : null,
          r ? dl('is_first_of_cluster', String(r.first)) : null,
          r ? dl('cluster_locked_ after', r.lockedAfter ? 'true: next CTA must go to core ' + r.core : 'false') : null,
          r ? dl('rr_ptr_', `${r.rrBefore} → ${r.rrAfter}` + (r.lockedAfter ? ' (unchanged: cluster still open)' : '')) : dl('rr_ptr_', '0'),
          nxt ? dl('next', `cta_id ${nxt.cta_id} → core ${nxt.core}` + (nxt.lockedBefore ? ' (locked)' : ' (round robin)')) : dl('next', st.i >= seq.length ? 'walk finished: running_ = false' : '')),
        h('div', { class: 'launch-legend' }, VX.range(st.cores).map((c) => h('span', null, h('span', { class: 'launch-sw', style: { background: hue(c) } }), 'core ' + c))));
    }

    function pause() { if (timer) { clearInterval(timer); timer = null; } st.playing = false; playB.textContent = '▶ Play'; }
    function togglePlay() {
      if (st.playing) { pause(); return; }
      if (st.i >= seq.length) setI(0);
      st.playing = true; playB.textContent = '❚❚ Pause';
      const tick = () => { if (st.i >= seq.length) { pause(); return; } setI(st.i + 1); };
      st.tick = tick;
      timer = ctx.interval(tick, 1000 / st.speed);
    }
    ctx.onCleanup(pause);
    rebuild();
    setI(seq.length);

    return VX.section({
      id: 'grid-walk', title: 'The grid walk',
      intro: 'The [[kmu]] never stores the grid. It keeps two counters and builds each `block_idx` from them. `intra_offset` moves through one [[cta-cluster]] in X, Y, Z order; when it wraps, `group_origin` moves to the next cluster, also in X, Y, Z order. With the default `cluster_dim` of 1×1×1 every CTA is its own cluster and the walk is plain row-major order. The picture shows the order CTAs leave the KMU when every lane is always ready.',
    },
    VX.ui.panel('Grid and cluster shape', [gx, gy, gz, cx, cy, cz, cores]),
    note,
    h('div', { class: 'btn-row' }, playB, stepB, resetB, speed.el),
    h('div', { class: 'launch-walk' }, h('div', null, layers), side),
    VX.richBlock('Two rules to notice. First, the **core** a CTA goes to is chosen by [[rr-ptr|the round-robin pointer]], and it only advances after the last member of a cluster ({{sim/simx/kmu/kmu.cpp:156-159|rr advance}}). Second, what keeps all members on one core is the [[cluster-lock|lock]]: the first member sets `cluster_locked_` and `cluster_core_`, and until the last member is sent the KMU may only target that core ({{sim/simx/kmu/kmu.cpp:171-175|lock set}}, {{sim/simx/kmu/kmu.cpp:135-139|locked steering}}). If its lane is not ready, the KMU sends nothing this cycle, even if other cores are idle.'),
    code({ title: 'Kmu::next_cta: advance the nested counter', ref: 'sim/simx/kmu/kmu.cpp:210-228', start: 210, lang: 'cpp', code:
`  // Advance the intra-cluster offset first (fills the cluster), then the
  // group_origin in (X, Y, Z) order when the inner loop wraps.
  ++cta_id_;
  bool intra_x_wrap = (intra_offset_[0] + 1 == cluster_dim_[0]);
  if (!intra_x_wrap) {
    intra_offset_[0]++;
  } else {
    intra_offset_[0] = 0;
    bool intra_y_wrap = (intra_offset_[1] + 1 == cluster_dim_[1]);
    if (!intra_y_wrap) {
      intra_offset_[1]++;
    } else {
      intra_offset_[1] = 0;
      bool intra_z_wrap = (intra_offset_[2] + 1 == cluster_dim_[2]);
      if (!intra_z_wrap) {
        intra_offset_[2]++;
      } else {
        intra_offset_[2] = 0;
        // Cluster complete — advance group_origin in (X, Y, Z) order.` }));
  }

  // =========================================================================================
  // 4. KMU per-cycle behaviour + control link
  // =========================================================================================
  function kmuSection() {
    const box = h('div');
    const readout = h('div', { class: 'small', style: { margin: '4px 0' } });
    const link = VX.ui.slider({ label: 'VX_CFG_KMU_LINK_LATENCY', values: [1, 2, 4, 8, 16, 32, 64], value: 4, format: (v) => v + ' cycles', onInput: () => draw() });
    const cred = VX.ui.slider({ label: 'VX_CFG_KMU_LAUNCH_CREDITS', values: [1, 2, 4, 8], value: 2, onInput: () => draw() });

    function draw() {
      const L = link.get(), C = cred.get();
      const svg = VX.dg.svg({ width: 990, height: 190, label: 'Control link between the KMU and a core dispatcher', minWidth: 740 });
      const N = (o) => VX.dg.node(svg, Object.assign({ h: 60 }, o));
      const E = (o) => VX.dg.edge(svg, o);
      N({ id: 'k', x: 20, y: 30, w: 150, tag: 'processor', label: 'Kmu', sub: 'bus_out[core]', layer: 'control', chiplet: { role: 'coordinator', text: 'coordinator' } });
      N({ id: 'd', x: 240, y: 30, w: 170, tag: L > 1 ? 'inserted when L > 1' : 'not inserted (L = 1)', label: 'DelayBuffer', sub: L > 1 ? `latency ${L - 1}` : '—', layer: 'simx', cls: L > 1 ? null : 'is-dim' });
      N({ id: 's', x: 480, y: 30, w: 150, tag: 'always', label: 'RegSlice', sub: 'delay 1', layer: 'simx' });
      N({ id: 'q', x: 700, y: 30, w: 270, tag: 'core', label: 'CtaDispatcher::bus_in', sub: `capacity = ${C} (the credits)`, layer: 'control', chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
      N({ id: 'cs', x: 480, y: 120, w: 150, h: 50, tag: 'credit path', label: 'RegSlice', sub: 'delay 1', layer: 'simx' });
      N({ id: 'cd', x: 240, y: 120, w: 170, h: 50, tag: L > 1 ? 'credit path' : 'not inserted', label: 'DelayBuffer', sub: L > 1 ? `latency ${L - 1}` : '—', layer: 'simx', cls: L > 1 ? null : 'is-dim' });
      E({ id: 'e1', from: [170, 60], to: [240, 60], label: 'req', labelAt: [205, 49], chiplet: { role: 'control-link', text: 'control link' }, chipletAt: [205, 86] });
      E({ id: 'e2', from: [410, 60], to: [480, 60] });
      E({ id: 'e3', from: [630, 60], to: [700, 60] });
      E({ id: 'e4', from: [835, 90], via: [[835, 145]], to: [630, 145], kind: 'ctrl', label: 'credit on admission', labelAt: [840, 118], labelAnchor: 'start', chiplet: { role: 'control-link' } });
      E({ id: 'e5', from: [480, 145], to: [410, 145], kind: 'ctrl' });
      E({ id: 'e6', from: [240, 145], via: [[95, 145]], to: [95, 90], kind: 'ctrl', chiplet: { role: 'control-link' } });
      put(box, VX.dg.wrap(svg, 'The lane (top) and the credit return (bottom) are built the same way. A request sent at cycle t is in the dispatcher at t + L; a credit sent at admission cycle a is in the KMU at a + L.'));
      put(readout, VX.rich(`Request: 1 (RegSlice) + ${L - 1} (DelayBuffer) = **${L}** cycle${L > 1 ? 's' : ''}. Credit: **${L}**. A credit is therefore out for at least **${2 * L}** cycles, and each core can be fed at most ${C} CTA${C > 1 ? 's' : ''} per ${2 * L} cycles, i.e. one per **${(2 * L / C).toFixed(1)}** cycles, however fast the dispatcher is.`));
    }
    draw();

    return VX.section({
      id: 'kmu', title: 'What the KMU does every cycle',
      intro: 'The [[kmu]] is one `SimObject` that ticks once per cycle while a launch is running. It has no queue of CTAs and no knowledge of core state: it only knows, per core, a count of CTAs it has sent and whose credit has not yet come back. (The comment at {{sim/simx/kmu/kmu.h:117|inflight_}} words it more loosely, as sent but not yet admitted.) The whole decision is a short loop.',
    },
    VX.richBlock([
      '1. **Collect credits.** Every credit message that arrived is popped and `inflight_[core]` goes down by one ({{sim/simx/kmu/kmu.cpp:109-119|credits in}}).',
      '2. **Find a ready lane.** A lane is ready when it has transport room and `inflight_[c] < LAUNCH_CREDITS` ({{sim/simx/kmu/kmu.cpp:131-133|lane_ready}}). Starting at [[rr-ptr|rr_ptr_]] the KMU takes the first ready core. If a cluster is [[cluster-lock|locked]], only that cluster\'s core is considered.',
      '3. **Send one CTA.** `next_cta` builds the [[kmu-req|request]]; `send(req, 0)` puts it on the lane; `inflight_` goes up ({{sim/simx/kmu/kmu.cpp:150-155|send}}). One CTA per cycle is the most the launch bus carries.',
      '4. **Advance the pointer.** `rr_ptr_` becomes `(target + 1) % num_cores`, but only when this CTA left no cluster open ({{sim/simx/kmu/kmu.cpp:156-159|advance}}).',
      '5. **Otherwise wait.** If no lane is ready the KMU does nothing this cycle ({{sim/simx/kmu/kmu.cpp:148-149|no ready lane}}). It never reads a core\'s state: readiness is a local count plus the lane\'s own `full()` ({{sim/simx/kmu/kmu.h:45-47|design note}}).',
    ].join('\n')),
    code({ title: 'Kmu::on_tick: steering and send', ref: 'sim/simx/kmu/kmu.cpp:131', start: 131, lang: 'cpp', highlight: [132, 141, 142, 155, 158], code:
`  auto lane_ready = [&](uint32_t c) {
    return !bus_out.at(c).full() && inflight_[c] < LAUNCH_CREDITS;
  };
  uint32_t target = num_cores;
  if (cluster_locked_) {
    if (lane_ready(cluster_core_)) {
      target = cluster_core_;
    }
  } else {
    for (uint32_t k = 0; k < num_cores; ++k) {
      uint32_t c = (rr_ptr_ + k) % num_cores;
      if (lane_ready(c)) {
        target = c;
        break;
      }
    }
  }
  if (target == num_cores)
    return; // no ready lane this cycle
  kmu_req_t req{};
  if (!this->next_cta(&req, target))
    return;
  // the lane slice ticks after the KMU and registers the CTA into the core
  bus_out.at(target).send(req, 0);
  ++inflight_[target];
  if (!cluster_locked_) {
    // Message complete: advance past the granted core.
    rr_ptr_ = (target + 1) % num_cores;
  }
}` }),
    h('h3', null, 'The control link'),
    VX.richBlock('The lane is wired in `ProcessorImpl`\'s constructor. Every core gets a `RegSlice` (one entry per tick, a 1-cycle send) in front of its dispatcher, and when `VX_CFG_KMU_LINK_LATENCY` is above 1 a `DelayBuffer` of `L − 1` cycles in front of that. Credits go back through an identical pair. The dispatcher\'s `bus_in` is sized to the credits, so every credited CTA can wait on the core side of the link ({{sim/simx/processor.cpp:92-121|wiring}}, {{sim/simx/cta_dispatcher.cpp:25|bus_in}}).'),
    VX.ui.panel('Link parameters', [link, cred]),
    box, readout,
    VX.callout({ kind: 'note', title: 'Why the extra latency is a DelayBuffer, not a longer RegSlice', body: 'A `RegSlice` forwards at most one entry per tick and keeps a credit count equal to the downstream capacity ({{sim/simx/regslice.h:58-68|on_tick}}, {{sim/simx/regslice.h:81|credits}}); a `DelayBuffer` stores each packet\'s arrival cycle and releases it `latency − 1` cycles later, one per cycle ({{sim/simx/delay_buffer.h:57-63|on_tick}}). The `532d749` commit message says: "The extra latency is a DelayBuffer on the uncore side of each 1-cycle RegSlice, the way the L2 link is built; a RegSlice with a multi-cycle delay hung the launch." (Quoted from the foundation owner\'s reading; this page did not reproduce the hang and claims no mechanism.) The code-side rationale is the comment at {{sim/simx/processor.cpp:84-88|lane and credit wiring}}.' }),
    VX.callout({ kind: 'rtl', body: 'RTL has the same KMU job in `VX_kmu.sv` ({{hw/rtl/VX_kmu.sv:16|module}}, with `start` and `busy` ports) but spreads the launch bus over a tree of `VX_kmu_bus_arb` routers: device level ({{hw/rtl/Vortex.sv:275|1 → clusters}}), cluster ({{hw/rtl/VX_cluster.sv:149|1 → sockets}}) and socket ({{hw/rtl/VX_socket.sv:78|1 → cores}}). SimX skips the tree and gives each core a direct lane.' }),
    VX.callout({ kind: 'chiplet', title: 'Where the coordinator lives', body: 'In this study the `Kmu` object is the coordinator chiplet and each per-core lane plus its credit return is the control link. `VX_CFG_KMU_LINK_LATENCY` and `VX_CFG_KMU_LAUNCH_CREDITS` ({{VX_config.toml:377-381}}) came with commit `532d749`. Decision D2 would add a dispatch policy in the target-selection loop above ({{sim/simx/kmu/kmu.cpp:134-149|steering}}).' }));
  }

  // =========================================================================================
  // 5. Dispatcher: admission and capacity
  // =========================================================================================
  function dispatcherSection() {
    const nw = VX.ui.select({ label: 'NUM_WARPS (per core)', options: [1, 2, 4, 8, 16, 32], value: 4, onChange: () => upd() });
    const wpc = VX.ui.slider({ label: 'Warps per CTA', values: [1, 2, 3, 4, 6, 8, 12, 16, 24, 32], value: 1, onInput: () => upd() });
    const lm = VX.ui.select({ label: 'LMEM per CTA (lmem_size)', options: [
      { value: 0, label: 'none' }, { value: 1024, label: '1 KB' }, { value: 2048, label: '2 KB' }, { value: 4096, label: '4 KB' },
      { value: 8192, label: '8 KB' }, { value: 16384, label: '16 KB (whole LMEM)' }, { value: 32768, label: '32 KB (too big)' }], value: 0, onChange: () => upd() });
    const out = h('div');

    function upd() {
      const NW = +nw.get();
      const w = Math.min(wpc.get(), NW);
      const cfg = { numWarps: NW, warpsPerCta: w, lmemPerCta: +lm.get(), lmemSize: D.CONST.LMEM_SIZE };
      const dv = D.derive(cfg);
      const slotBoxes = VX.range(NW).map((i) => h('div', { class: ['launch-box', i < dv.usable ? 'launch-box--ctl' : 'launch-box--off'], title: i < dv.usable ? 'usable LMEM slot' : 'cannot be used: LMEM is full' },
        'slot ' + i, h('small', null, i < dv.usable ? (dv.stride ? `+${i * dv.stride} B` : 'no LMEM') : 'unusable')));
      const warpBoxes = VX.range(NW).map((i) => {
        const cta = Math.floor(i / w);
        const used = cta < dv.resident;
        return h('div', { class: ['launch-box', used ? 'launch-box--run' : 'launch-box--off'] }, 'warp ' + i, h('small', null, used ? 'CTA ' + cta : 'idle'));
      });
      const n = dv.launchCycles;
      const tl = [h('div', { class: 'launch-box launch-box--ctl' }, 'a', h('small', null, 'admit, pop, credit' + (dv.fetch > 1 ? '*' : '')))];
      for (let k = 0; k < Math.min(n, 8); k++) tl.push(h('div', { class: 'launch-box launch-box--run' }, 'a+' + (k + 1), h('small', null, dv.fetch > 1 ? `warps ${k * dv.fetch}-${Math.min(w, (k + 1) * dv.fetch) - 1}` : 'warp ' + k)));
      if (n > 8) tl.push(h('div', { class: 'launch-box launch-box--off' }, '…', h('small', null, `${n - 8} more`)));
      tl.push(h('div', { class: 'launch-box launch-box--ctl' }, 'a+' + (n + 1), h('small', null, 'cleanup')));
      tl.push(h('div', { class: 'launch-box' }, 'a+' + (n + 2), h('small', null, 'next admit')));
      put(out, 
        h('dl', { class: 'launch-kv' },
          h('dt', null, 'FETCH_WIDTH (launch lanes)'), h('dd', null, `${dv.fetch}  (ISSUE_WIDTH = ${dv.issue})`),
          h('dt', null, 'LMEM slot stride'), h('dd', null, dv.stride ? `${dv.stride} B (lmem_size rounded up to 64)` : '0 (no LMEM: every warp slot is a slot)'),
          h('dt', null, 'usable LMEM slots'), h('dd', null, `${dv.usable} = min(NUM_WARPS, ${dv.stride ? 'floor(' + D.CONST.LMEM_SIZE + ' / ' + dv.stride + ')' : 'no LMEM limit'})`),
          h('dt', null, 'CTAs by warp count'), h('dd', null, `${dv.warpLimit} = floor(${NW} / ${w})`),
          h('dt', null, 'CTAs running at once'), h('dd', null, `about ${dv.resident}`),
          h('dt', null, 'admissions at least'), h('dd', null, `${dv.spacing} cycles apart (${n} launch cycle${n > 1 ? 's' : ''} + accept + cleanup)`)),
        dv.overrun ? VX.callout({ kind: 'warn', body: 'The CTA needs more LMEM than the core has. The dispatcher still grants one slot so the launch makes progress, prints a warning once, and the kernel will overrun its slot ({{sim/simx/cta_dispatcher.cpp:90-101|fit == 0}}). The runtime rejects such a launch earlier ({{sw/runtime/common/queue.cpp:364|lmem check}}).' }) : null,
        h('div', { class: 'small muted' }, 'LMEM slots, claimed round-robin from the tail pointer'),
        h('div', { class: 'launch-strip' }, slotBoxes),
        h('div', { class: 'small muted' }, 'Warp slots in steady state, packed by CTA'),
        h('div', { class: 'launch-strip' }, warpBoxes),
        h('div', { class: 'small muted' }, 'One CTA through the dispatcher, relative to its admission cycle a'),
        h('div', { class: 'launch-strip' }, tl),
        dv.fetch > 1 ? h('div', { class: 'small muted' }, '* A CTA whose warp_step or block_dim differ from the shape the dispatcher last cached waits FETCH_WIDTH extra cycles while the per-lane thread-index window is rebuilt. The cache is zeroed at construction, not at reset, so this is the first CTA of the first launch with a new shape.') : null);
    }
    upd();

    return VX.section({
      id: 'dispatcher', title: 'Admission at the core: the CTA dispatcher',
      intro: 'Each core\'s [[cta-dispatcher]] is a small state machine, not a queue. It looks at the oldest CTA in its launch buffer (`bus_in`) and decides whether to take it, then spends several cycles turning it into warps. Two separate limits matter: LMEM slots decide **admission**, and free warp slots decide **how fast warps start**.',
    },
    VX.richBlock([
      '- **Admit** only if the next slot in the ring is empty. Slots are claimed round-robin from `tail_slot_`; a busy tail slot blocks admission even when a later slot is free ({{sim/simx/cta_dispatcher.cpp:149-176|slot test}}). The first CTA of a [[cta-cluster]] needs K consecutive free slots.',
      '- **Pop and credit.** Admission pops `bus_in` and sends one credit in the same step ({{sim/simx/cta_dispatcher.cpp:190-193|pop + credit}}). The CTA may still wait for warp slots after that.',
      '- **No admission** on a cycle when a warp retirement lands, because the slot table is being written ({{sim/simx/cta_dispatcher.cpp:133|retire_write}}).',
      '- **Launch warps.** From the cycle after admission it starts up to one warp per lane per cycle into free warp slots ({{sim/simx/cta_dispatcher.cpp:234-267|launch loop}}). `step()` reads the active set as it was at the end of the previous cycle ({{sim/simx/scheduler.cpp:253|active view}}), and `Core::tick` runs commit and issue before `schedule()` ({{sim/simx/core.cpp:473|tick order}}), so a warp that exits on cycle f is free from f + 1 (derived from that order).',
      '- **Free the slot** when every warp of the CTA has retired; each retirement lands 3 cycles after the warp exits ({{sim/simx/cta_dispatcher.cpp:272-279|warp_done}}). Only the LMEM slot count and the warp count limit how many CTAs are resident. The dispatcher admits one CTA at a time, so a CTA that is waiting for warp slots also blocks the next admission.',
    ].join('\n')),
    code({ title: 'Admission: pop the launch buffer, return the credit', ref: 'sim/simx/cta_dispatcher.cpp:188', start: 188, lang: 'cpp', highlight: [191, 193], code:
`    // Accept the CTA into its slot; the pop returns the lane's credit and
    // the admission is reported back to the KMU's launch accounting.
    cta_ = next;
    bus_in.pop();
    // the lane's buffer offers the freed entry to the KMU next cycle
    credit_out.send(1, 0);` }),
    VX.ui.panel('Admission capacity calculator', [nw, wpc, lm], out),
    VX.callout({ kind: 'note', title: 'The CTA id a kernel sees is a slot number', body: 'The dispatcher hands each warp `cta_id = cur_slot_`, the LMEM slot, not the KMU\'s running `cta_id` ({{sim/simx/cta_dispatcher.cpp:306|cta_id = slot}}). `get_local_group_id()` in `vx_spawn2.h` reads it back and uses it as the barrier id; `blockIdx` comes from the separate `block_idx` fields ({{sw/kernel/include/vx_spawn2.h:121-124|CTA_ID read}}).' }),
    VX.callout({ kind: 'note', title: 'A stale comment in the dispatcher', body: 'The comment at {{sim/simx/cta_dispatcher.cpp:129-131|step() comment}} still says the launch-lane endpoint "holds the one CTA committed to this core". Since `532d749` `bus_in` is sized to `Kmu::LAUNCH_CREDITS` ({{sim/simx/cta_dispatcher.cpp:25|bus_in(this, LAUNCH_CREDITS)}}) and the header comment says so ({{sim/simx/cta_dispatcher.h:48-52|header}}), so it can hold that many CTAs, and both credited CTAs wait on the core side.' }),
    VX.callout({ kind: 'chiplet', body: 'Decision D6 asks whether a CTA should fill a core. With whole-core CTAs only one runs per core, so any gap in delivery idles the core. With one-warp CTAs up to four share a core. The slot logic above is what bounds that number, which is why the calculator and the simulator below both expose warps per CTA.' }));
  }

  // =========================================================================================
  // 6. The KMU mini-simulator
  // =========================================================================================
  function simulatorSection(ctx) {
    const preset0 = D.PRESETS.find((p) => p.id === 'slow');
    const S = { res: null, base: null, cursor: 0, cursorF: 0, playing: false, speed: 200, gantt: null };
    const C = {};
    const keep = [];
    const mk = (k, c) => { C[k] = c; keep.push(c); return c; };

    mk('n', VX.ui.slider({ label: 'CTAs in the grid', values: [4, 8, 16, 32, 64, 128, 256], value: 32, onInput: () => rerun() }));
    mk('cl', VX.ui.slider({ label: 'Clusters (chiplets)', values: [1, 2, 4, 8], value: 2, onInput: () => rerun() }));
    mk('co', VX.ui.slider({ label: 'Cores per cluster', values: [1, 2, 4, 8], value: 2, onInput: () => rerun() }));
    mk('nw', VX.ui.slider({ label: 'NUM_WARPS per core', values: [1, 2, 4, 8, 16], value: 4, onInput: () => rerun() }));
    mk('wpc', VX.ui.slider({ label: 'Warps per CTA', values: [1, 2, 3, 4, 6, 8, 12, 16], value: 4, onInput: () => rerun() }));
    mk('lm', VX.ui.select({ label: 'LMEM per CTA (core LMEM is 16 KB)', options: [
      { value: 0, label: 'none' }, { value: 1024, label: '1 KB' }, { value: 2048, label: '2 KB' }, { value: 4096, label: '4 KB' },
      { value: 8192, label: '8 KB' }, { value: 16384, label: '16 KB' }], value: 0, onChange: () => rerun() }));
    mk('cr', VX.ui.slider({ label: 'VX_CFG_KMU_LAUNCH_CREDITS', values: [1, 2, 3, 4, 6, 8, 16], value: 2, onInput: () => rerun() }));
    mk('lat', VX.ui.slider({ label: 'VX_CFG_KMU_LINK_LATENCY', values: [1, 2, 4, 8, 16, 24, 40, 64, 128], value: 40, format: (v) => v + ' cycles', onInput: () => rerun() }));
    mk('rt', VX.ui.slider({ label: 'CTA run time R (abstracted)', values: [5, 10, 20, 40, 60, 100, 160, 320, 640, 1280], value: 20, format: (v) => v + ' cycles', onInput: () => rerun() }));
    mk('imb', VX.ui.select({ label: 'Run-time imbalance (abstracted)', options: [
      { value: 'none', label: 'none: every CTA takes R' }, { value: 'alternate', label: 'every 4th CTA takes 4R' },
      { value: 'ramp', label: 'ramp: R up to 3R by CTA id' }, { value: 'random', label: 'random 0.5R to 2R' }], value: 'none', onChange: () => rerun() }));
    mk('k', VX.ui.slider({ label: 'CTAs per CTA cluster (cluster_dim X)', values: [1, 2, 4], value: 1, onInput: () => rerun() }));

    const presetNote = h('p', { class: 'launch-presetnote' });
    const presetRow = h('div', { class: 'launch-presets' }, D.PRESETS.map((p) => VX.ui.button({ label: p.label, onClick: () => applyPreset(p) })));
    const effective = h('div', { class: 'small muted' });
    const warn = h('div');

    const metrics = VX.ui.metrics([
      { id: 'wall', label: 'wall cycles', title: 'cycles from start() to the quiet tick' },
      { id: 'idle', label: 'core idle cycles', title: 'sum over cores of wall minus busy' },
      { id: 'dwall', label: 'vs L = 1 (wall)' },
      { id: 'didle', label: 'vs L = 1 (idle)' },
      { id: 'blocked', label: 'KMU blocked cycles', title: 'cycles with CTAs left but no ready lane' },
      { id: 'slots', label: 'CTAs per core at once' },
    ]);
    const launchLine = h('div', { class: 'launch-linetext' });
    const notes = h('ul', { class: 'launch-notes' });
    const ganttHost = h('div', { class: 'diagram-wrap', style: { margin: '8px 0' } });
    const legend = h('div', { class: 'launch-legend' },
      [['--c-control', 'dispatching warps'], ['--c-compute', 'warps running (abstracted)'], ['--text-3', 'waiting for the slot to free'], ['--c-runtime', 'credits in use'], ['--bad', 'credits at the limit / KMU blocked'], ['--surface-3', 'core counted as busy']]
        .map(([v, t]) => h('span', null, h('span', { class: 'launch-sw', style: { background: `var(${v})` } }), t)));
    const liveHost = h('div', { class: 'launch-scroll' });
    const idleHost = h('div');
    const cycleLabel = h('span', { class: 'mono small' });
    const scrub = h('input', { type: 'range', class: 'launch-scrub', min: 0, max: 100, step: 1, value: 0, 'aria-label': 'Simulation cycle' });
    const playB = VX.ui.button({ label: '▶ Play', primary: true, onClick: () => togglePlay() });
    const stepB = VX.ui.button({ label: '+1 cycle', onClick: () => { pause(); setCursor(S.cursor + 1); } });
    const step10B = VX.ui.button({ label: '+10', onClick: () => { pause(); setCursor(S.cursor + 10); } });
    const resetB = VX.ui.button({ label: 'Reset', onClick: () => { pause(); setCursor(0); } });
    const speedSel = VX.ui.select({ label: 'Speed (cycles per second)', options: [10, 50, 200, 1000, 5000].map((v) => ({ value: v, label: String(v) })), value: 200, onChange: (v) => { S.speed = v; } });
    scrub.addEventListener('input', () => { pause(); setCursor(+scrub.value); });

    function numCoresOK() {
      // keep the Gantt readable: at most 16 cores
      let cl = C.cl.get(), co = C.co.get();
      while (cl * co > 16) { co = Math.max(1, co / 2); C.co.set(co); }
    }
    function readCfg() {
      numCoresOK();
      return { nCtas: C.n.get(), clusters: C.cl.get(), coresPerCluster: C.co.get(), numWarps: C.nw.get(), warpsPerCta: C.wpc.get(), lmemPerCta: +C.lm.get(),
        credits: C.cr.get(), linkLatency: C.lat.get(), runTime: C.rt.get(), imbalance: C.imb.get(), clusterSize: C.k.get(), lmemSize: D.CONST.LMEM_SIZE };
    }
    function applyPreset(p) {
      const c = p.cfg;
      if ('linkLatency' in c) C.lat.set(c.linkLatency);
      if ('credits' in c) C.cr.set(c.credits);
      if ('runTime' in c) C.rt.set(c.runTime);
      if ('warpsPerCta' in c) C.wpc.set(c.warpsPerCta);
      if ('clusterSize' in c) C.k.set(c.clusterSize);
      if ('imbalance' in c) C.imb.set(c.imbalance);
      if ('lmemPerCta' in c) C.lm.set(c.lmemPerCta);
      presetNote.textContent = p.note;
      rerun();
    }

    // ------------------------------------------------------------------ Gantt
    function niceStep(range, target) {
      const raw = range / target;
      const p = Math.pow(10, Math.floor(Math.log10(raw)));
      const f = raw / p;
      return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
    }
    function buildGantt(res) {
      const NC = res.NC, wall = Math.max(1, res.wall);
      const lanes = Math.min(6, Math.max(1, res.dv.usable));
      const x0 = 78, W = 1000 - x0 - 12, laneH = 6, gaugeH = 12, pad = 10;
      const rowH = gaugeH + 3 + lanes * (laneH + 1) + pad;
      const top = 62;
      const H = top + NC * rowH + 30;
      const svg = VX.dg.svg({ width: 1000, height: H, label: 'Per-core Gantt chart of the launch', minWidth: 720 });
      const px = (c) => x0 + (c / wall) * W;
      const rect = (parent, x, y, w, hh, fill, extra) => parent.appendChild(VX.s('rect', Object.assign({ x, y, width: Math.max(0.7, w), height: hh, style: { fill } }, extra || {})));

      // axis
      const step = niceStep(wall, 9);
      const axis = VX.s('g');
      svg.appendChild(axis);
      for (let t = 0; t <= wall; t += step) {
        axis.appendChild(VX.s('line', { x1: px(t), x2: px(t), y1: top - 6, y2: top + NC * rowH, class: 'launch-axis-line' }));
        axis.appendChild(VX.s('text', { x: px(t), y: top + NC * rowH + 14, class: 'launch-axis', 'text-anchor': 'middle' }, fmt(t)));
      }
      axis.appendChild(VX.s('text', { x: x0 + W, y: top + NC * rowH + 27, class: 'launch-axis', 'text-anchor': 'end' }, 'cycle'));

      // KMU strip
      svg.appendChild(VX.s('text', { x: 4, y: 24, class: 'launch-rowlabel' }, 'KMU'));
      svg.appendChild(VX.s('text', { x: 4, y: 43, class: 'launch-rowlabel', style: { fill: 'var(--text-3)', fontWeight: 500 } }, 'blocked'));
      res.ctas.forEach((r) => rect(svg, px(r.sendT), 14, W / wall, 20, hue(r.core)));
      const act = res.kmu.act;
      let run = -1;
      for (let c = 0; c <= act.length; c++) {
        const blocked = c < act.length && act[c] === -1;
        if (blocked && run < 0) run = c;
        if (!blocked && run >= 0) { rect(svg, px(run), 38, px(c) - px(run), 8, 'var(--bad)', { opacity: 0.8 }); run = -1; }
      }

      // core rows
      res.cores.forEach((core, i) => {
        const y0 = top + i * rowH;
        const cl = Math.floor(i / res.cfg.coresPerCluster);
        svg.appendChild(VX.s('text', { x: 4, y: y0 + gaugeH + 3 + (lanes * (laneH + 1)) / 2, class: 'launch-rowlabel' }, `cl${cl}.c${i % res.cfg.coresPerCluster}`));
        if (i % res.cfg.coresPerCluster === 0 && i > 0) svg.appendChild(VX.s('line', { x1: 0, x2: x0 + W, y1: y0 - 4, y2: y0 - 4, class: 'launch-axis-line', style: { stroke: 'var(--border-strong)' } }));
        const ly = y0 + gaugeH + 3;
        core.busySegs.forEach(([a, b]) => rect(svg, px(a), ly, px(b) - px(a), lanes * (laneH + 1) - 1, 'var(--surface-3)', { opacity: 0.8 }));
        // credit gauge: step area of inflight/credits
        const ev = [];
        core.ctas.forEach((r) => { ev.push([r.sendT, 1]); ev.push([r.creditT, -1]); });
        ev.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        let n = 0, last = 0;
        const C0 = res.cfg.credits;
        const flush = (t) => { if (n > 0 && t > last) rect(svg, px(last), y0 + gaugeH - (gaugeH * n) / C0, px(t) - px(last), (gaugeH * n) / C0, n >= C0 ? 'var(--bad)' : 'var(--c-runtime)', { opacity: n >= C0 ? 0.85 : 0.45 }); };
        ev.forEach(([t, d]) => { flush(t); last = t; n += d; });
        svg.appendChild(VX.s('line', { x1: x0, x2: x0 + W, y1: y0 + gaugeH + 0.5, y2: y0 + gaugeH + 0.5, class: 'launch-axis-line' }));
        // CTA bars
        core.ctas.forEach((r) => {
          const y = ly + (r.slot % lanes) * (laneH + 1);
          rect(svg, px(r.firstLaunch + 1), y, px(r.exitT) - px(r.firstLaunch + 1), laneH, 'var(--c-compute)');
          rect(svg, px(r.admitT), y, px(r.lastLaunch + 1) - px(r.admitT), laneH, 'var(--c-control)');
          rect(svg, px(r.exitT), y, px(r.freeT) - px(r.exitT), laneH, 'var(--text-3)', { opacity: 0.6 });
          const tip = VX.s('rect', { x: px(r.admitT), y, width: Math.max(2, px(r.freeT) - px(r.admitT)), height: laneH, style: { fill: 'transparent' } },
            VX.s('title', null, `CTA ${r.id} on core ${r.core}, slot ${r.slot}\nsent ${r.sendT}, in buffer ${r.arriveT}, admitted ${r.admitT} (credit back at ${r.creditT})\nwarps launched ${r.firstLaunch}-${r.lastLaunch}, last warp exits ${r.exitT}, slot free ${r.freeT}`));
          svg.appendChild(tip);
        });
      });

      // cursor
      const cover = VX.s('rect', { class: 'launch-cover', x: x0, y: 4, width: W, height: H - 4 });
      const line = VX.s('line', { class: 'launch-cursor', x1: x0, x2: x0, y1: 4, y2: top + NC * rowH });
      svg.appendChild(cover); svg.appendChild(line);
      return {
        svg,
        setCursor(c) {
          const x = px(Math.min(wall, c + 1));
          cover.setAttribute('x', x); cover.setAttribute('width', Math.max(0, x0 + W - x));
          line.setAttribute('x1', x); line.setAttribute('x2', x);
        },
      };
    }

    // ------------------------------------------------------------------ live table
    let liveCells = [];
    let kmuLine = null;
    function buildLive(res) {
      VX.clear(liveHost);
      liveCells = [];
      kmuLine = h('div', { class: 'launch-linetext', style: { marginBottom: '8px' } });
      const head = h('tr', null, ['core', 'credits in use', 'on link', 'in buffer', 'dispatcher', 'LMEM slots held', 'CTAs executing'].map((t) => h('th', null, t)));
      const body = h('tbody', null, res.cores.map((core, i) => {
        const cells = VX.range(6).map(() => h('td'));
        liveCells.push(cells);
        return h('tr', null, h('td', null, h('span', { class: 'launch-sw', style: { background: hue(i) } }), `core ${i}`), cells);
      }));
      liveHost.append(kmuLine, h('table', { class: 'launch-live' }, h('thead', null, head), body));
    }
    function updateLive(c) {
      const res = S.res;
      const st = D.stateAt(res, c);
      const cr = res.cfg.credits;
      st.rows.forEach((r, i) => {
        const cs = liveCells[i];
        cs[0].textContent = `${r.inflight} / ${cr}`; cs[0].className = r.inflight >= cr ? 'is-full' : '';
        cs[1].textContent = r.onLink; cs[2].textContent = r.buffered; cs[3].textContent = r.disp; cs[4].textContent = r.resident; cs[5].textContent = r.executing;
      });
      const k = st.kmu;
      let text;
      if (k.kind === 'send') text = `KMU, cycle ${c}: sent CTA ${k.cta} to core ${k.target}.  rr_ptr_ ${k.rrPrev} → ${k.rrNow}`;
      else if (k.kind === 'blocked') text = `KMU, cycle ${c}: no ready lane (every lane is at its credit limit or the locked core is). rr_ptr_ = ${k.rrNow}`;
      else text = `KMU, cycle ${c}: no CTAs left to send. Waiting for the cores to drain.`;
      kmuLine.textContent = text;
    }

    // ------------------------------------------------------------------ results
    function renderResults() {
      const r = S.res, b = S.base, cfg = r.cfg;
      metrics.set('wall', r.wall); metrics.set('idle', r.idle);
      const dw = r.wall - b.wall, di = r.idle - b.idle;
      const pct = b.wall ? ` (${dw >= 0 ? '+' : ''}${(100 * dw / b.wall).toFixed(0)}%)` : '';
      metrics.set('dwall', cfg.linkLatency === 1 ? 'same run' : `${dw >= 0 ? '+' : ''}${fmt(dw)}${pct}`);
      metrics.set('didle', cfg.linkLatency === 1 ? 'same run' : `${di >= 0 ? '+' : ''}${fmt(di)}`);
      metrics.set('blocked', r.blockedCycles);
      metrics.set('slots', `${r.dv.resident} (${r.dv.usable} LMEM slots)`);
      launchLine.textContent = `LAUNCH: wall_cycles=${r.wall}, core_idle_cycles=${r.idle}, cores=${r.NC}`;

      // notes
      const L = cfg.linkLatency, Cr = cfg.credits;
      const gaps = [];
      b.cores.forEach((c) => { const a = c.ctas.map((x) => x.admitT).sort((p, q) => p - q); for (let i = 1; i < a.length; i++) gaps.push(a[i] - a[i - 1]); });
      gaps.sort((p, q) => p - q);
      const service = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
      const feed = (2 * L) / Cr;
      const items = [];
      items.push(`A credit is out for at least 2L = ${2 * L} cycles, so with ${Cr} credit${Cr > 1 ? 's' : ''} a core can be fed at most one CTA per **${feed.toFixed(1)}** cycles. With L = 1 the same cores take a CTA about every **${service}** cycles (median gap between admissions on a core). ${feed > service && L > 1 ? 'The link, not the cores, sets the pace: expect idle cores.' : 'The feed interval is shorter than the service interval, so the link is hidden behind the cores\' own work.'}`);
      if (r.blockedCycles > 0) items.push(`The KMU had CTAs left but no ready lane on **${fmt(r.blockedCycles)}** cycles. A lane is not ready only when ${Cr} CTAs sent to that core have not had their credit come back${cfg.clusterSize > 1 ? ' (for a locked cluster, only the locked core\'s lane counts)' : ''}. A credit stays out until ${L} cycle${L > 1 ? 's' : ''} after the core admits the CTA, so ${L > 1 ? 'the core can hold fewer than that many unadmitted CTAs, even none, while its lane is blocked' : 'the lane unblocks one cycle after admission'}.`);
      else items.push('The KMU found a ready lane on every cycle until the grid ran out: the credits never ran out.');
      if (r.slotBlocked > 0) items.push(`Dispatchers held a CTA back for a busy LMEM slot on ${fmt(r.slotBlocked)} core-cycles${r.dv.usable < cfg.numWarps ? ` (only ${r.dv.usable} usable LMEM slots)` : ''}.`);
      const startIdle = r.cores.reduce((a, c) => a + c.startIdle, 0), tailIdle = r.cores.reduce((a, c) => a + c.tailIdle, 0);
      items.push(`Idle core-cycles split as **${fmt(startIdle)}** before a core\'s first CTA, **${fmt(r.idle - startIdle - tailIdle)}** between CTAs, **${fmt(tailIdle)}** after its last warp. Splitting idle cycles this way is a planned counter change ({{project/docs/checkin.md|checkin §4}}).`);
      if (r.laneFullEvents) items.push(`Model check failed: the lane-full test fired ${r.laneFullEvents} times.`);
      if (!r.finished) items.push('The simulation hit its cycle cap without finishing.');
      put(notes, items.map((t) => h('li', null, VX.rich(t))));

      // effective configuration line + warnings
      put(effective, VX.rich(`${r.cfg.nCtas} CTAs × ${r.dv.ctaSize} warp${r.dv.ctaSize > 1 ? 's' : ''} on ${r.NC} cores (${cfg.clusters} × ${cfg.coresPerCluster}). Dispatcher: FETCH_WIDTH ${r.dv.fetch}, admissions ≥ ${r.dv.spacing} cycles apart, ${r.dv.usable} LMEM slots.`));
      const warns = [];
      if (+C.wpc.get() > cfg.numWarps) warns.push(`Warps per CTA is capped at NUM_WARPS (${cfg.numWarps}); the runtime rejects a larger block ({{sw/runtime/common/queue.cpp:360|block size}}).`);
      if (C.k.get() > 1 && cfg.clusterSize * r.dv.ctaSize > cfg.numWarps) warns.push(`A cluster of ${cfg.clusterSize} CTAs × ${r.dv.ctaSize} warps does not fit on one core at once. A real kernel that rendezvous across the cluster would hang; this model has no rendezvous, so the members simply run one after another.`);
      if (r.dv.overrun) warns.push('The CTA needs more LMEM than a core has: one slot is still granted and the real simulator prints a warning ({{sim/simx/cta_dispatcher.cpp:90-101|fit == 0}}).');
      put(warn, warns.map((t) => VX.callout({ kind: 'warn', body: t })));

      // idle table
      put(idleHost, VX.table({
        compact: true,
        columns: [
          { key: 'id', label: 'Core', render: (c) => `cl${Math.floor(c.id / cfg.coresPerCluster)}.c${c.id % cfg.coresPerCluster}` },
          { key: 'n', label: 'CTAs', num: true, render: (c) => String(c.ctas.length) },
          { key: 'busy', label: 'Busy', num: true, render: (c) => fmt(c.busy) },
          { key: 'startIdle', label: 'Idle before first CTA', num: true, render: (c) => fmt(c.startIdle) },
          { key: 'gapIdle', label: 'Idle between CTAs', num: true, render: (c) => fmt(c.gapIdle) },
          { key: 'tailIdle', label: 'Idle after last warp', num: true, render: (c) => fmt(c.tailIdle) },
        ],
        rows: r.cores,
      }));
    }

    // ------------------------------------------------------------------ run + playback
    function rerun() {
      pause();
      const cfg = readCfg();
      S.res = D.simulate(cfg);
      S.base = cfg.linkLatency === 1 ? S.res : D.simulate(Object.assign({}, cfg, { linkLatency: 1 }));
      S.gantt = buildGantt(S.res);
      put(ganttHost, S.gantt.svg);
      buildLive(S.res);
      renderResults();
      scrub.max = Math.max(1, S.res.wall - 1);
      // pick a speed that plays the whole run in about ten seconds
      const opts = [10, 50, 200, 1000, 5000];
      const want = S.res.wall / 10;
      S.speed = opts.find((v) => v >= want) || 5000;
      speedSel.set(S.speed);
      setCursor(S.res.wall - 1);
    }
    function setCursor(c) {
      const last = Math.max(0, S.res.wall - 1);
      S.cursor = VX.clamp(Math.round(c), 0, last);
      S.cursorF = S.cursor;
      scrub.value = S.cursor;
      cycleLabel.textContent = `cycle ${fmt(S.cursor)} of ${fmt(last)}`;
      S.gantt.setCursor(S.cursor);
      updateLive(S.cursor);
    }
    function pause() { S.playing = false; playB.textContent = '▶ Play'; }
    function togglePlay() {
      if (S.playing) { pause(); return; }
      if (S.cursor >= S.res.wall - 1) setCursor(0);
      S.playing = true; playB.textContent = '❚❚ Pause';
      let prev = null;
      ctx.raf((t) => {
        if (!S.playing) return false;
        if (prev == null) prev = t;
        const dt = Math.min(0.1, (t - prev) / 1000); prev = t;
        S.cursorF += dt * S.speed;
        const c = Math.floor(S.cursorF);
        if (c !== S.cursor) {
          const keepF = S.cursorF;
          setCursor(c);
          S.cursorF = keepF;
        }
        if (S.cursor >= S.res.wall - 1) { pause(); return false; }
        return true;
      });
    }
    ctx.onCleanup(pause);

    presetNote.textContent = preset0.note;
    applyPreset(preset0);

    return VX.section({
      id: 'simulator', title: 'KMU mini-simulator',
      intro: 'This is a cycle-by-cycle port of the KMU and dispatcher rules above, written in JavaScript. It reproduces the dispatch and credit mechanics of `kmu.cpp` and `cta_dispatcher.cpp` and replaces only what a CTA does with a single number, its run time. Use it to see when a longer control link starves cores, how credits hide it, and what LMEM slots and warp counts do to admission.',
    },
    VX.callout({ kind: 'warn', title: 'What is exact and what is abstracted', body: [
      '**Ported rule by rule from the source:** the KMU tick (credit drain, readiness test, round-robin scan, one CTA per cycle, `rr_ptr_` advance, cluster locking, the grid walk); the link delay each way (RegSlice 1 + DelayBuffer L − 1); the dispatcher\'s admission test, slot ring, retirement delay, warp launch lanes and cleanup cycle; the `run()` exit test and the `LAUNCH:` accounting. The link timing is derived by reading the tick order, not by running SimX.',
      '**Abstracted:** CTA execution. A warp stays active for exactly R cycles after activation and then exits. There is no memory system, pipeline or barrier, so R stands in for the kernel. Nothing after the last warp exit (draining the LSU, cache write-back) is counted.',
      'The full rule list with source lines is at the top of {{data/launch.js}}.',
    ].join('\n\n') }),
    h('p', { class: 'small muted', style: { margin: '10px 0 2px' } }, 'Presets'),
    presetRow, presetNote,
    VX.ui.panel('Configuration', keep, h('div', null, effective, warn)),
    h('div', { class: 'launch-simbar' },
      playB, stepB, step10B, resetB, h('div', { class: 'grow' }, scrub), cycleLabel, speedSel.el),
    ganttHost, legend,
    VX.richBlock('Reading the chart: the top strip is the KMU, one tick per CTA sent, colored by target core; the red band under it marks cycles where the KMU had work but no ready lane. Each core row has a small **credit gauge** on top (red when it equals the credit limit) and below it one lane per LMEM slot with each resident CTA. The grey background marks cycles the core counted as busy.'),
    h('p', { class: 'small muted', style: { margin: '10px 0 2px' } }, 'State at the cursor'),
    liveHost,
    h('p', { class: 'small muted', style: { margin: '14px 0 2px' } }, 'Result'),
    metrics.el, launchLine, notes,
    h('details', null, h('summary', { class: 'small muted', style: { cursor: 'pointer', margin: '10px 0' } }, 'Idle cycles per core'), idleHost),
    VX.callout({ kind: 'chiplet', title: 'Reading the sweep the way the study does', body: 'Claim 1 says control is cheap over a link if each chiplet buffers 1 to 2 CTAs. Decision D7 reduces it to a rule of thumb: a core stalls only if the CTA run time T is below about 2L / D, with L the one-way latency and D the launch-buffer depth (the credits). The note under the chart evaluates exactly that comparison for the current inputs, using the L = 1 run to estimate how long a core takes per CTA. The simulator adds what the rule leaves out: the dispatcher\'s own admission spacing, the L cycles at the start of the launch before any core has work, and the L cycles of credit return after the last admission. Compare the "slow link" and "deeper buffer" presets.' }));
  }

  // =========================================================================================
  // 7. Done detection
  // =========================================================================================
  function doneSection() {
    const state = {};
    const boxes = D.BUSY_CONDITIONS.map((cnd) => {
      state[cnd.id] = false;
      const t = VX.ui.toggle({ label: cnd.label, value: false, onChange: (v) => { state[cnd.id] = v; upd(); } });
      return Object.assign({}, cnd, { t });
    });
    const result = h('div');
    const why = h('div', { class: 'small' });
    function upd() {
      const clusterBusy = state.warp || state.fire || state.disp || state.lsu;
      const notIdle = state.pkt || state.cross;
      const exit = !clusterBusy && !notIdle;
      put(result, h('div', { class: ['launch-result', exit ? 'launch-result--exit' : 'launch-result--loop'] },
        exit ? 'done = (!any_running) && idle()  →  true: run() leaves the loop and prints the LAUNCH line.'
          : `done = false: run() ticks again. Held by: ${[clusterBusy ? 'cluster->running()' : null, notIdle ? 'SimPlatform::idle() == false' : null].filter(Boolean).join(' and ')}.`));
      put(why, state.kmu ? VX.rich('The KMU toggle changes nothing: `run()` never reads `Kmu::running()` ({{sim/simx/processor.cpp:358-367|the poll}}). That is safe because of an invariant the code relies on without checking: while the KMU has a CTA left, either it sends this cycle, which puts a packet in flight, or every lane the KMU may use is at its credit limit (with a cluster lock held, only the locked core\'s lane), which means some CTA is in a lane, in a dispatcher or has its credit still on the link. (Derived from reading the code.)') : '');
    }
    upd();
    const preset = (label, on) => VX.ui.button({ label, onClick: () => { boxes.forEach((b) => { b.t.set(on.includes(b.id)); state[b.id] = on.includes(b.id); }); upd(); } });

    return VX.section({
      id: 'done', title: 'How run() decides the launch is over',
      intro: 'Nothing tells the [[kmu]] when a CTA finishes, and nothing tells the processor "the kernel is done". `ProcessorImpl::run()` ticks the whole simulator and, after every tick, asks two questions: does any part of the hierarchy report [[busy|busy]], and does the platform hold any undelivered packet? The first tick on which both answers are "no" ends the launch ([[any-running]]).',
    },
    code({ title: 'ProcessorImpl::run: the poll', ref: 'sim/simx/processor.cpp:358', start: 358, lang: 'cpp', highlight: [362], code:
`    SimPlatform::instance().tick();
    bool any_running = false;
    for (auto cluster : clusters_) {
      if (cluster->running()) {
        any_running = true;
      } else {
        exitcode |= cluster->get_exitcode();
      }
    }` }),
    code({ title: 'ProcessorImpl::run: the exit test', ref: 'sim/simx/processor.cpp:384', start: 384, lang: 'cpp', highlight: [384], code:
`    done = (!any_running || faulted) && SimPlatform::instance().idle();
    perf_mem_latency_ += perf_mem_pending_reads_;
  } while (!done);` }),
    VX.richBlock([
      '**The busy tree.** `Cluster::running` asks each socket ({{sim/simx/cluster.cpp:402|cluster}}), `Socket::running` asks each core ({{sim/simx/socket.cpp:430|socket}}), and `Core::running` is true while its scheduler is running or instructions are in flight ({{sim/simx/core.cpp:1192-1195|core}}). The scheduler is running while a warp is active, a warp was launched last cycle, or the dispatcher holds a CTA or has one waiting in `bus_in` ({{sim/simx/scheduler.cpp:259-265|scheduler}}).',
      '**The second test.** `SimPlatform::idle()` is true only when no channel holds a packet and no cross-domain call is pending ({{sim/common/simobject.h:260-262|idle}}). A launch request still crossing the link, or a credit on its way back, keeps the launch alive even if every core looks idle. State that holds no packet, such as an MMU walk, has to be asked about directly, which is why the VM build adds its own checks.',
      '**What the KMU does not do.** It is never asked. `Kmu::running()` exists ({{sim/simx/kmu/kmu.h:71|running()}}) but `run()` does not call it, and credits mean "admitted", not "finished". Completion of a CTA is visible only as the warps going inactive, inside the core.',
    ].join('\n\n')),
    VX.ui.panel('What keeps the loop going? Toggle the conditions', boxes.map((b) => b.t),
      h('div', null, h('div', { class: 'btn-row' },
        preset('Mid-run', ['warp']), preset('Last warp exited, credit still on the link', ['pkt']), preset('CTA waiting in a core\'s buffer', ['disp', 'pkt']), preset('Quiet tick', []),
      ), result, why)),
    VX.richBlock('After the loop, `run()` prints the `LAUNCH:` line ({{sim/simx/processor.cpp:394-396|print}}) and returns. In the SimX driver backend `run()` was started on a background thread, so the command processor\'s launch state machine sees `vortex_busy` fall, retires the `CMD_LAUNCH`, and the host\'s sequence-number poll returns ({{sim/common/cmd_processor.cpp:416-419|WaitDrain}}, {{sw/runtime/common/device.cpp:739|cp_poll_seqnum_}}).'),
    VX.callout({ kind: 'chiplet', title: 'Decision D1: completion messages', body: 'Because nothing reports a CTA\'s end today, the only place a completion message could start is where a warp retires: `Scheduler::setTmask` calls `CtaDispatcher::warp_done` ({{sim/simx/scheduler.cpp:305|call}}, {{sim/simx/cta_dispatcher.cpp:272-279|warp_done}}). The decision document quotes {{sim/simx/cta_dispatcher.cpp:118|cta_dispatcher.cpp:118}}, which is where each scheduled retirement lands in `step()` (`--slot_rem_warps_`); a CTA is complete when the count for its slot reaches 0 there, three cycles after the last `warp_done`. Either point works as the hook: `warp_done` is earliest, line 118 is where the slot actually frees. A completion message would need a channel back to the KMU like the credit path, plus a counter in the KMU so it can tell when the last CTA of kernel N has finished ({{project/docs/engineering_decisions.md|D1}}).' }));
  }

  // =========================================================================================
  // 8. Chiplet overlay
  // =========================================================================================
  function chipletSection() {
    return VX.section({
      id: 'chiplet', title: 'Where the coordinator study touches this path', cls: 'chiplet-only',
      intro: 'The study keeps the launch logic on one coordinator chiplet and puts each Vortex cluster on a compute chiplet. Almost every change lands on this page\'s path. The table lists the places, with what exists in commit `532d749` and what the project documents plan.',
    },
    VX.table({
      compact: true,
      columns: [
        { key: 'what', label: 'Piece' },
        { key: 'state', label: 'Status' },
        { key: 'where', label: 'Where in the code' },
        { key: 'doc', label: 'Source' },
      ],
      rows: [
        { what: 'Control-link latency, each way', state: 'Done in `532d749`', where: '{{sim/simx/processor.cpp:89-121|DelayBuffer on lane and credit}} {{VX_config.toml:377|knob}}', doc: '{{project/docs/checkin.md|checkin §2}}' },
        { what: 'Launch-buffer depth (credits)', state: 'Done in `532d749`', where: '{{sim/simx/kmu/kmu.h:59|LAUNCH_CREDITS}} {{sim/simx/cta_dispatcher.cpp:25|bus_in size}}', doc: '{{project/docs/checkin.md|checkin §2}}' },
        { what: '`LAUNCH:` wall and idle-cycle accounting', state: 'Done in `532d749`', where: '{{sim/simx/processor.cpp:388-396}}', doc: '{{project/docs/checkin.md|checkin §2}}' },
        { what: 'Idle cycles split into start and tail; per chiplet', state: 'Planned, week 2', where: '{{sim/simx/processor.cpp:389-393|idle sum}}', doc: '{{project/docs/checkin.md|checkin §4}}' },
        { what: 'D1: completion messages and an on-device kernel queue', state: 'Proposed', where: '{{sim/simx/scheduler.cpp:305|warp retire}} {{sim/simx/cta_dispatcher.cpp:272-279|warp_done}}; a KMU-side counter and a second descriptor slot', doc: '{{project/docs/engineering_decisions.md|D1}}' },
        { what: 'D2: "chunk, then rebalance" policy', state: 'Proposed', where: '{{sim/simx/kmu/kmu.cpp:134-149|target selection}}', doc: '{{project/docs/engineering_decisions.md|D2}}' },
        { what: 'D3: CTA message format and byte counters', state: 'Proposed', where: '{{sim/simx/kmu/kmu.h:23|kmu_req_t}}, counted where the lane is sent {{sim/simx/kmu/kmu.cpp:154|send}}', doc: '{{project/docs/engineering_decisions.md|D3}}' },
        { what: 'D4: static per-chiplet baseline (contiguous or interleaved)', state: 'Proposed', where: 'One `Kmu` per cluster walking its own CTAs; lanes on-die, only the descriptor crosses the link ({{sim/simx/processor.cpp:52|single Kmu today}})', doc: '{{project/docs/engineering_decisions.md|D4}}' },
        { what: 'D6: CTA size (whole core vs one warp)', state: 'Proposed', where: '{{sw/runtime/common/runtime_helpers.cpp:20|block sizing}} and the slot logic ({{sim/simx/cta_dispatcher.cpp:143-176|admission}})', doc: '{{project/docs/engineering_decisions.md|D6}}' },
      ],
    }),
    VX.richBlock('Two code facts the study depends on, both visible above. A KMU tick can send only **one** CTA per cycle to **one** lane, so the coordinator bandwidth is one request per cycle however many chiplets there are. And the KMU **never learns when a CTA finishes**; its only feedback is the admission credit. That is why a global view in the coordinator means "which core has a free launch slot", not "which core is idle".'),
    VX.callout({ kind: 'chiplet', title: 'What to try in the simulator', body: 'With the default 32 CTAs on 2 × 2 cores:\n1. Preset **Stock Vortex**, then raise L to 8 and 40: wall time goes 824, 831, 863 cycles, because each core is busy for about 100 cycles per CTA.\n2. Preset **Slow link, short CTAs**: R = 20, so two credits cannot cover the 80-cycle credit loop and wall time grows from 184 (L = 1) to 331.\n3. Preset **Deeper buffer**: 8 credits remove the mid-run stalls (223 cycles) but not the L cycles before the first CTA arrives and after the last credit returns.\n4. Preset **One-warp CTAs**, then L = 24 and 40: four CTAs now share a core, so two credits no longer cover the loop (225, 288, 390 cycles at L = 1, 24, 40); 8 credits bring L = 40 back to 264.' }));
  }

  // =========================================================================================
  VX.pages.register({
    id: 'launch', title: 'Kernel launch, end to end', group: 'execution', order: 30, layer: 'control',
    summary: 'From vx_enqueue_launch to warps running kernel_main, plus a cycle-level KMU mini-simulator.',
    render(root, ctx) {
      addStyle();
      ctx.onCleanup(() => { const s = document.getElementById('launch-style'); if (s) s.remove(); });
      root.append(
        VX.pageHead({
          kicker: 'Execution',
          title: 'Kernel launch, end to end',
          lede: 'A launch is a runtime call that becomes register writes, one start pulse, and then a per-cycle loop in the [[kmu]] that hands one [[cta]] at a time to a core with a free credit. This page follows it from `vx_enqueue_launch` to the poll that notices nothing is left, then lets you run the KMU\'s rules yourself.',
        }),
        pathSection(ctx),
        descriptorSection(),
        gridWalkSection(ctx),
        kmuSection(),
        dispatcherSection(),
        simulatorSection(ctx),
        doneSection(),
        chipletSection(),
      );
    },
  });
})();
