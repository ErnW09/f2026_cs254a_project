/* Subsystem cards: the optional and off-the-main-path parts of Vortex, one short card each, plus where each one attaches.
   Owner: A. Data in data/subsystems.js. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.subsystems;

  const STATE_LAYER = { on: 'simx', off: 'doc', auto: 'control', flag: 'control' };

  const STYLE = `
.sub-body > p, .sub-body > div:first-child { margin: 0 0 6px; }
.sub-state { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
.sub-row { display: grid; grid-template-columns: 6.2em minmax(0, 1fr); gap: 2px 10px; padding: 5px 0; border-top: 1px solid var(--border); font-size: .86rem; color: var(--text); }
.sub-row-label { font-size: .72rem; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3); font-weight: 700; padding-top: 2px; }
.sub-row .refs { margin: 2px 0; }
.sub-row p { margin: 2px 0; }
.sub-knob { font-weight: 600; }
.sub-cards.cards { grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr)); }
.card.sub-flash { outline: 3px solid var(--focus); outline-offset: 2px; }
.card[hidden] { display: none; }
.sub-count { font-size: .84rem; color: var(--text-2); margin: 4px 0 8px; min-height: 1.4em; }
.sub-launch-yes { border-left: 3px solid var(--c-control); padding-left: 8px; }
.sub-state .pill[data-layer="simx"] { --k: var(--c-simx); }
.sub-state .pill[data-layer="control"] { --k: var(--c-control); }
.sub-state .pill[data-layer="doc"] { --k: var(--c-doc); }
@media (max-width: 560px) { .sub-row { grid-template-columns: minmax(0, 1fr); } }
`;

  // 'path:line|note' becomes a chip that still shows the file name: 'file:line note'
  const relabel = (spec) => {
    if (typeof spec !== 'string' || spec.indexOf('|') < 0) return spec;
    const [path, note] = spec.split('|');
    return path + '|' + VX.refText(VX.parseRef(path)) + ' ' + note;
  };
  const row = (label, ...kids) => h('div', { class: 'sub-row' }, h('div', { class: 'sub-row-label' }, label), h('div', null, ...kids));

  function cardEl(c) {
    const enable = c.enable;
    const enableKids = [];
    if (enable.knob) {
      enableKids.push(h('div', null, h('span', { class: 'sub-knob' }, h('code', null, enable.knob)), ' = ', h('code', null, enable.def)),
        VX.refs([enable.cfg].concat(enable.make ? [enable.make] : [])));
    }
    if (enable.text) enableKids.push(h('div', null, VX.rich(enable.text)));
    const rows = [
      row('Enable', ...enableKids),
      row('SimX', c.simx.length ? VX.refs(c.simx.map(relabel)) : h('span', { class: 'muted' }, 'none: this does not use the SimX model')),
      c.rtl.length ? h('div', { class: 'rtl-only' }, row('RTL', VX.refs(c.rtl))) : null,
      row('Design doc', VX.refs([c.doc]), c.docNote ? h('div', null, VX.rich(c.docNote)) : null),
      row('Example test', VX.refs([c.test])),
      row('Launch path', h('div', { class: c.launch.touches ? 'sub-launch-yes' : null }, VX.rich(c.launch.text)), c.launch.refs ? VX.refs(c.launch.refs.map(relabel)) : null),
    ];
    const body = h('div', { class: 'sub-body' },
      h('div', { class: 'sub-state' }, VX.pill(c.stateText, STATE_LAYER[c.state]), h('span', { class: 'small muted' }, VX.rich(c.attachText))),
      h('div', null, VX.rich(c.purpose)),
      rows);
    const el = VX.card({ id: 'card-' + c.id, title: c.title, kicker: c.attach.map((a) => (D.attachLevels.find((l) => l.id === a) || { label: a }).label).join(' · '), layer: c.layer, body, foot: '[Related page: ' + (VX.pages.get(c.page) ? VX.pages.get(c.page).title : c.page) + '](#/' + c.page + ')' });
    return el;
  }

  // ------------------------------------------------------------------ diagram
  function attachDiagram(onPick) {
    const svg = VX.dg.svg({ width: 980, height: 640, label: 'Where each subsystem attaches: processor, cluster, socket, core, and outside the processor', minWidth: 780 });
    const N = (o) => VX.dg.node(svg, Object.assign({}, o, o.pick ? { onClick: () => onPick(o.pick), title: 'Show the card' } : {}));
    const go = (page) => () => VX.router.go(page);
    // outside
    N({ id: 'x-out', x: 10, y: 20, w: 210, h: 600, container: true, tag: 'outside the processor', label: '', layer: 'doc' });
    N({ id: 'cp', pick: 'cp', x: 24, y: 70, w: 182, h: 58, tag: 'host side', label: 'CommandProcessor', sub: 'sim/common', layer: 'control' });
    N({ id: 'wrap', pick: 'integ-simx', x: 24, y: 150, w: 182, h: 58, tag: 'wraps a Processor', label: 'gem5 · SST', sub: 'sim/simx/{gem5,sst}', layer: 'simx' });
    N({ id: 'fpga', pick: 'integ-rtl', x: 24, y: 230, w: 182, h: 58, tag: 'RTL, not SimX', label: 'FireSim · Foldsim', sub: 'sim/{firesim,foldsim}', layer: 'rtl' });
    N({ id: 'dtm', pick: 'debug', x: 24, y: 310, w: 182, h: 58, tag: 'simx -d', label: 'DebugModule', sub: 'drives the first core', layer: 'simx' });
    // processor
    N({ id: 'x-proc', x: 235, y: 20, w: 735, h: 600, container: true, tag: 'Processor  ·  ProcessorImpl', label: '', layer: 'compute', onClick: go('hierarchy') });
    N({ id: 'kmu', x: 255, y: 70, w: 120, h: 56, label: 'Kmu', sub: 'sim/simx/kmu', layer: 'control', onClick: go('launch'), chiplet: { role: 'coordinator', text: 'coordinator' } });
    N({ id: 'gbar', pick: 'gbar', x: 390, y: 70, w: 130, h: 56, tag: '> 1 cluster', label: 'GbarUnit', sub: 'device barrier', layer: 'compute' });
    N({ id: 'vm', pick: 'vm', x: 535, y: 70, w: 130, h: 56, tag: 'one walker', label: 'dev-ptw', sub: 'Ptw + PtwMux', layer: 'memory' });
    N({ id: 'amo', pick: 'amo', x: 680, y: 70, w: 130, h: 56, tag: 'last-level cache', label: 'AmoUnit', sub: 'in a cache bank', layer: 'memory' });
    N({ id: 'l3', x: 825, y: 70, w: 130, h: 56, label: 'L3 · DRAM', sub: 'sim/simx/mem', layer: 'memory', onClick: go('memory'), chiplet: { role: 'base-die', text: 'base die' } });
    // cluster
    N({ id: 'x-cl', x: 255, y: 145, w: 695, h: 455, container: true, tag: 'Cluster × NUM_CLUSTERS', label: '', layer: 'compute', onClick: go('hierarchy'), chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
    N({ id: 'gfx', pick: 'gfx', x: 275, y: 195, w: 120, h: 56, tag: 'per cluster', label: 'RasterCore', sub: 'sim/simx/raster', layer: 'compute' });
    N({ id: 'gfx', pick: 'gfx', x: 405, y: 195, w: 120, h: 56, tag: 'per cluster', label: 'OmCore', sub: 'sim/simx/om', layer: 'compute' });
    N({ id: 'vm', pick: 'vm', x: 535, y: 195, w: 130, h: 56, tag: 'per cluster', label: 'L2Tlb', sub: 'shared TLB', layer: 'memory' });
    // socket
    N({ id: 'x-sk', x: 275, y: 265, w: 655, h: 315, container: true, tag: 'Socket × ⌈cores / SOCKET_SIZE⌉', label: '', layer: 'compute', onClick: go('hierarchy') });
    N({ id: 'gfx', pick: 'gfx', x: 295, y: 310, w: 120, h: 56, tag: 'per socket', label: 'TexCore', sub: 'sim/simx/tex', layer: 'compute' });
    N({ id: 'rtu', pick: 'rtu', x: 425, y: 310, w: 120, h: 56, tag: 'per socket', label: 'RtuCore', sub: 'sim/simx/rtu', layer: 'compute' });
    N({ id: 'dxa', pick: 'dxa', x: 555, y: 310, w: 120, h: 56, tag: 'per socket', label: 'DxaCore', sub: 'sim/simx/dxa', layer: 'compute' });
    N({ id: 'vm', pick: 'vm', x: 685, y: 310, w: 120, h: 56, tag: 'per socket', label: 'unit Mmu', sub: 'tex/rtu/dxa', layer: 'memory' });
    // core
    N({ id: 'x-core', x: 295, y: 385, w: 615, h: 180, container: true, tag: 'Core × SOCKET_SIZE', label: '', layer: 'compute', onClick: go('pipeline') });
    N({ id: 'fpu', pick: 'fpu', x: 307, y: 430, w: 112, h: 56, tag: 'FuncUnit', label: 'FpuUnit', sub: 'fpu_unit', layer: 'compute' });
    N({ id: 'mufu', pick: 'mufu', x: 429, y: 430, w: 112, h: 56, tag: 'inside SfuUnit', label: 'MufuUnit', sub: 'mufu_unit', layer: 'compute' });
    N({ id: 'tcu', pick: 'tcu', x: 551, y: 430, w: 112, h: 56, tag: 'FuncUnit', label: 'TcuUnit', sub: 'sim/simx/tcu', layer: 'compute' });
    N({ id: 'vm', pick: 'vm', x: 673, y: 430, w: 112, h: 56, tag: 'per cache path', label: 'Mmu', sub: 'L1 TLB stage', layer: 'memory' });
    N({ id: 'amo', pick: 'amo', x: 795, y: 430, w: 105, h: 56, tag: 'local memory', label: 'AmoUnit', sub: 'in LocalMem', layer: 'memory' });
    VX.dg.text(svg, 602, 524, 'DxaUnit, RtuUnit and TexUnit are helpers inside each core\'s SfuUnit', { cls: 'dg-sub', anchor: 'middle' });
    return svg;
  }

  // ------------------------------------------------------------------ sections
  function cardsSection(ctx) {
    const cards = D.cards;
    const els = new Map();
    const count = h('div', { class: 'sub-count', 'aria-live': 'polite' });
    const onlyOn = VX.ui.toggle({ label: 'On in the default build', hint: '(no knob needed)', onChange: () => update() });
    const attach = VX.ui.select({ label: 'Attaches at', options: D.attachLevels.map((a) => ({ value: a.id, label: a.label })), value: 'any', onChange: () => update() });
    const launch = VX.ui.toggle({ label: 'Touches the launch path', onChange: () => update() });
    const grid = h('div', { class: 'cards sub-cards' });
    cards.forEach((c) => { const el = cardEl(c); els.set(c.id, el); grid.appendChild(el); });
    let svg = null;
    function update() {
      let n = 0;
      cards.forEach((c) => {
        const ok = (!onlyOn.get() || c.state === 'on') && (attach.get() === 'any' || c.attach.includes(attach.get())) && (!launch.get() || c.launch.touches);
        els.get(c.id).hidden = !ok;
        if (ok) n++;
      });
      count.textContent = n ? 'Showing ' + n + ' of ' + cards.length + ' cards.' : 'No card matches these filters.';
    }
    function pick(id) {
      onlyOn.set(false); attach.set('any'); launch.set(false); update();
      const el = els.get(id);
      if (!el) return;
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el.classList.add('sub-flash');
      ctx.timeout(() => el.classList.remove('sub-flash'), 1600);
    }
    cards.forEach((c) => {
      const el = els.get(c.id);
      const on = () => svg && VX.dg.setActive(svg, [c.node]);
      const off = () => svg && VX.dg.setActive(svg, []);
      el.addEventListener('mouseenter', on); el.addEventListener('mouseleave', off);
      el.addEventListener('focusin', on); el.addEventListener('focusout', off);
    });
    update();
    return {
      filters: h('div', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Filter the cards'), h('div', { class: 'ctrl-grid' }, onlyOn.el, attach.el, launch.el)),
      count, grid, pick, setSvg: (s) => { svg = s; },
    };
  }

  function enableTable(pick) {
    const rows = D.cards.filter((c) => c.enable.knob);
    return VX.table({
      compact: true,
      columns: [
        { key: 'title', label: 'Subsystem', render: (c) => h('a', { href: '#/subsystems/cards', onClick: (e) => { e.preventDefault(); pick(c.id); } }, c.title) },
        { key: 'knob', label: 'Knob', render: (c) => h('code', null, c.enable.knob) },
        { key: 'def', label: 'Default', render: (c) => c.enable.def },
        { key: 'toml', label: 'Where set', render: (c) => VX.refs([c.enable.cfg].concat(c.enable.make ? [c.enable.make] : [])) },
      ],
      rows,
    });
  }

  VX.pages.register({
    id: 'subsystems', title: 'Subsystem cards', group: 'reference', order: 100, layer: 'doc',
    summary: 'One card per subsystem off the main path: CP, FPU, TCU, DXA, RTU, graphics, VM, AMO, GBAR.',
    render(root, ctx) {
      const cs = cardsSection(ctx);
      const svg = attachDiagram((id) => cs.pick(id));
      cs.setSvg(svg);
      root.append(
        h('style', { id: 'subsystems-style' }, STYLE),
        VX.pageHead({
          kicker: 'Reference',
          title: 'Subsystem cards',
          lede: 'The parts of Vortex that sit beside the main launch-to-warp path: the [[cp]], the floating-point and special-function units, the tensor core, [[dxa]], the ray-tracing unit, graphics, virtual memory, atomics, the global barrier, debug, and the simulator integrations. Each card says what it is for, the exact knob that turns it on, and where to read its [[simx]] code.',
        }),

        VX.section({ id: 'where', title: 'Where each subsystem attaches',
          intro: 'The box is the SimObject that is created at that level of the hierarchy (the constructor line is on each card). Click a box to jump to its card; hover a card to light up its box. Core, socket, cluster and processor are explained on the [hierarchy page](#/hierarchy).' },
          VX.dg.wrap(svg, 'Boxes with the same name appear at several levels for virtual memory (core, socket, cluster, processor), graphics (socket and cluster) and atomics (cache bank and local memory). Turn on the chiplet overlay to see the coordinator, compute chiplet and base die.'),
          VX.legend([{ label: 'Launch control', layer: 'control' }, { label: 'Compute units', layer: 'compute' }, { label: 'Memory', layer: 'memory' }, { label: 'SimX tooling', layer: 'simx' }, { label: 'RTL only', layer: 'rtl' }])),

        VX.section({ id: 'cards', title: 'The cards',
          intro: '**On in the default build** means the feature works with no knob set. Most extensions are off: they are compiled out of SimX, not just disabled.' },
          cs.filters, cs.count, cs.grid),

        VX.section({ id: 'enable', title: 'Turning one on',
          intro: 'Every feature knob is a boolean in `VX_config.toml`, off unless listed otherwise. SimX adds the matching source files only when the knob is in the resolved flags, so there is nothing to compile for a feature that is off {{sim/simx/Makefile:32}}.' },
          enableTable(cs.pick),
          VX.richBlock('To try one, override it with `CONFIGS` and rebuild both the app and the driver with the same value. `blackbox.sh` only rebuilds the driver, so an app built with different `CONFIGS` will not match {{AGENTS.md:79}}:'),
          VX.codeblock({ title: 'From AGENTS.md', ref: D.recipe.ref, code: D.recipe.code, lang: 'sh', start: D.recipe.start }),
          VX.callout({ kind: 'tip', body: 'Several tests turn their own knob on in their Makefile, for example `sgemm_tcu` {{tests/regression/sgemm_tcu/Makefile:4}}, so running the test is enough to get a build with the feature. If you edit the toml instead, re-run `configure` first (see [source versus build](#/atlas/generated)).' })),

        VX.section({ id: 'chiplet', title: 'What matters for the coordinator study', cls: 'chiplet-only' },
          VX.callout({ kind: 'chiplet', body: [
            'Only two cards touch the launch path: the command processor, which starts it, and graphics, because a grid-less launch is a delegated draw. In SimX that second case bypasses the per-core launch lanes: the KMU walks no CTAs and the processor kicks each cluster\'s raster core directly {{sim/simx/kmu/kmu.h:75}} {{sim/simx/processor.cpp:470}}. The lanes and credits your study varies {{VX_config.toml:372-381}} therefore do not cover those launches, as the code stands.',
            'DXA multicast needs a whole group of CTAs resident on one core, and the toml sizes local memory for it {{VX_config.toml:385}}. If you shrink per-chiplet buffering, that is the first kernel pattern to check.',
            'The global barrier is the only subsystem that already crosses clusters: arrivals go through a device-level unit {{sim/simx/gbar_unit.h:26}}. It is an existing control path that already spans clusters. Planned work: {{project/docs/checkin.md|checkin.md §3.3}}.',
          ].join('\n\n') })),
      );
    },
  });
})();
