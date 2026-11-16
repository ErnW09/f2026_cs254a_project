/* Core pipeline & SIMT. Owner: C. Data and every citation: data/pipeline.js (also holds the divergence demo's rule set). */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.pipeline;

  // ------------------------------------------------------------------------------------------------
  // scoped styles (tokens only)
  // ------------------------------------------------------------------------------------------------
  const CSS = `
.pipeline-opt > rect { stroke-dasharray: 5 4; }
.pipeline-detail { background: var(--surface); border: 1px solid var(--border); border-left: 4px solid var(--k, var(--c-compute)); border-radius: var(--radius); padding: 12px 16px; margin: 12px 0; }
.pipeline-detail h3 { margin: 0 0 2px; font-size: 1.12rem; }
.pipeline-detail .pipeline-cls { font-family: var(--mono); font-size: .84rem; color: var(--text-2); margin-bottom: 8px; }
.pipeline-kv { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 6px 22px; margin: 10px 0 4px; }
.pipeline-kv h4 { margin: 6px 0 2px; }
.pipeline-kv ul { margin: 0; padding-left: 1.1em; font-size: .9rem; color: var(--text-2); }
.pipeline-ticks { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0; font-size: .88rem; }
.pipeline-tick { font-family: var(--mono); font-size: .82rem; padding: 2px 8px; border: 1px solid var(--border-strong); border-radius: 999px; background: var(--surface-2); }
.pipeline-tick + .pipeline-tick::before { content: ""; }
.pipeline-arrow { color: var(--text-3); }
.pipeline-bits { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 4px 0; }
.pipeline-bits-label { min-width: 120px; font-size: .86rem; color: var(--text-2); }
.pipeline-bit { width: 34px; height: 30px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--surface); font: 600 .78rem var(--mono); color: var(--text-3); line-height: 1.05; padding: 0; }
.pipeline-bit small { font: 500 .62rem var(--mono); color: var(--text-3); }
.pipeline-bit.is-on { background: color-mix(in srgb, var(--c-compute) 24%, var(--surface)); border-color: var(--c-compute); color: var(--text); }
.pipeline-bit.is-on small { color: var(--text-2); }
button.pipeline-bit { cursor: pointer; }
button.pipeline-bit:hover { border-color: var(--text-3); }
.pipeline-sim { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 860px) { .pipeline-sim { grid-template-columns: minmax(0, 1fr); } }
.pipeline-prog { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); overflow-x: auto; }
.pipeline-pc { display: grid; grid-template-columns: 22px 46px minmax(150px, 1fr) minmax(120px, 1.1fr); gap: 0 8px; padding: 3px 10px; font: .82rem var(--mono); border-bottom: 1px solid var(--border); align-items: baseline; }
.pipeline-pc:last-child { border-bottom: 0; }
.pipeline-pc .pc-cmt { color: var(--text-3); font-style: italic; }
.pipeline-pc .pc-addr { color: var(--text-3); }
.pipeline-pc.is-cur { background: color-mix(in srgb, var(--c-compute) 14%, transparent); box-shadow: inset 3px 0 0 var(--c-compute); }
.pipeline-pc.is-off .pc-txt { text-decoration: line-through; color: var(--text-3); }
.pipeline-state { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); padding: 10px 12px; }
.pipeline-state h4 { margin: 4px 0 4px; }
.pipeline-stack { display: flex; flex-direction: column; gap: 5px; min-height: 28px; }
.pipeline-entry { border: 1px solid var(--border-strong); border-radius: 6px; padding: 5px 8px; background: var(--surface-2); font-size: .8rem; }
.pipeline-entry.is-top { border-color: var(--c-control); box-shadow: inset 3px 0 0 var(--c-control); }
.pipeline-entry .pipeline-bit { width: 20px; height: 18px; font-size: .68rem; }
.pipeline-entry .pipeline-bits { gap: 2px; margin: 3px 0; }
.pipeline-narr { border: 1px solid var(--border); border-left: 4px solid var(--c-compute); background: var(--surface); border-radius: var(--radius); padding: 8px 14px; margin: 10px 0; min-height: 70px; }
.pipeline-narr .pipeline-narr-t { font-weight: 700; margin-bottom: 2px; }
.pipeline-ok { color: var(--ok); font-weight: 700; }
.pipeline-bad { color: var(--bad); font-weight: 700; }
.pipeline-warps { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 6px; margin: 10px 0; }
.pipeline-warp { border: 1px solid var(--border); border-left: 5px solid var(--sl, var(--c-compute)); border-radius: 6px; background: var(--surface); padding: 4px 7px; font: .76rem var(--mono); color: var(--text-2); line-height: 1.35; }
.pipeline-warp b { color: var(--text); font-size: .9rem; }
.pipeline-sw { display: inline-block; width: 11px; height: 11px; border-radius: 3px; background: var(--sl); margin-right: 5px; vertical-align: -1px; }
/* the shared .code-line is display:block and pre adds a newline per line, which double-spaces; a flex column ignores those text nodes */
.pipeline-code .codeblock pre { display: flex; flex-direction: column; }
.pipeline-note { font-size: .86rem; color: var(--text-2); }
`;
  function ensureStyle() {
    if (document.getElementById('pipeline-style')) return;
    document.head.appendChild(h('style', { id: 'pipeline-style' }, CSS));
  }

  // native Element.append does not flatten arrays or skip null, so every redraw goes through VX.frag
  const put = (el, ...kids) => { while (el.firstChild) el.removeChild(el.firstChild); el.appendChild(VX.frag(...kids)); return el; };
  const rich = (s) => VX.rich(s);
  const rb = (s) => VX.richBlock(s);
  const list = (arr) => (arr && arr.length ? h('ul', null, arr.map((s) => h('li', null, rich(s)))) : null);

  // ------------------------------------------------------------------------------------------------
  // 1. pipeline diagram (built twice: the clickable one, and the one the stepper highlights)
  // ------------------------------------------------------------------------------------------------
  function buildDiagram(onSelect, label) {
    const svg = VX.dg.svg({ width: 1040, height: 560, label, minWidth: 840 });
    const N = (o) => {
      const st = D.stages[o.id];
      return VX.dg.node(svg, Object.assign({ title: st ? st.title : null }, o, { onClick: onSelect ? () => onSelect(o.id) : null }));
    };
    const E = (o) => VX.dg.edge(svg, o);

    // scheduler container with its children
    N({ id: 'sched', x: 20, y: 40, w: 170, h: 440, container: true, tag: 'per core', label: 'Scheduler', sub: 'scheduler.cpp', layer: 'compute' });
    N({ id: 'ctad', x: 32, y: 112, w: 146, h: 46, label: 'CtaDispatcher', sub: 'child · launch', layer: 'control', chiplet: { role: 'control-link', text: 'launch lane' } });
    N({ id: 'bar', x: 32, y: 168, w: 146, h: 46, label: 'BarrierUnit', sub: 'child', layer: 'compute' });
    N({ id: 'warps', x: 32, y: 224, w: 146, h: 62, label: 'warp_t[ ]', sub: 'PC · tmask · IPDOM', layer: 'compute' });
    VX.dg.text(svg, 105, 322, 'picks lowest ready wid', { cls: 'dg-sub', anchor: 'middle' });
    VX.dg.text(svg, 105, 340, 'active_warps_', { cls: 'dg-sub', anchor: 'middle' });
    VX.dg.text(svg, 105, 356, 'stalled_warps_', { cls: 'dg-sub', anchor: 'middle' });

    // frontend row
    N({ id: 'icache', x: 260, y: 8, w: 130, h: 36, label: 'L1 I$', sub: 'in the socket', layer: 'memory' });
    N({ id: 'fetch', x: 260, y: 70, w: 130, h: 64, tag: 'frontend', label: 'Fetch', sub: 'fetch_slice()', layer: 'compute' });
    N({ id: 'decomp', x: 260, y: 150, w: 130, h: 44, label: 'Decompressor', sub: 'EXT_C only', layer: 'compute', cls: 'pipeline-opt' });
    N({ id: 'decode', x: 470, y: 70, w: 130, h: 64, tag: 'frontend', label: 'Decode', sub: 'Decoder', layer: 'compute' });
    N({ id: 'ibuf', x: 680, y: 70, w: 130, h: 64, tag: 'per warp', label: 'IBuffer', sub: 'TFifo', layer: 'compute' });
    N({ id: 'seq', x: 890, y: 70, w: 130, h: 64, tag: 'per warp', label: 'Sequencer', sub: 'uop expander', layer: 'compute' });

    // issue / execute row
    N({ id: 'issue', x: 214, y: 250, w: 120, h: 64, tag: 'Core::issue', label: 'Issue', sub: 'scoreboard', layer: 'compute' });
    N({ id: 'opc', x: 384, y: 250, w: 120, h: 64, tag: 'per issue slice', label: 'Operands', sub: 'OpcUnit · regs', layer: 'compute' });
    N({ id: 'disp', x: 554, y: 250, w: 120, h: 64, tag: 'one per unit', label: 'Dispatcher', sub: 'queue · packets', layer: 'compute' });
    N({ id: 'alu', x: 734, y: 222, w: 120, h: 42, label: 'ALU', sub: 'branch · vote', layer: 'compute' });
    N({ id: 'fpu', x: 734, y: 274, w: 120, h: 42, label: 'FPU', sub: 'F extension', layer: 'compute' });
    N({ id: 'lsu', x: 734, y: 326, w: 120, h: 42, label: 'LSU', sub: 'to memory', layer: 'memory' });
    N({ id: 'sfu', x: 734, y: 378, w: 120, h: 50, label: 'SFU', sub: 'WCTL · CSR · ...', layer: 'compute' });
    N({ id: 'tcu', x: 734, y: 438, w: 120, h: 42, label: 'TCU', sub: 'EXT_TCU (off)', layer: 'compute', cls: 'pipeline-opt' });
    N({ id: 'commit', x: 904, y: 222, w: 116, h: 258, tag: 'Core::commit', label: 'Commit', sub: 'retire', layer: 'compute' });

    // frontend edges
    E({ id: 'e-sched-fetch', from: [190, 102], to: [260, 102], label: 'fetch_latch', labelAt: [225, 90] });
    E({ id: 'e-fetch-icache', from: [325, 44], to: [325, 70], both: true });
    E({ id: 'e-fetch-decomp', from: [325, 134], to: [325, 150], both: true, kind: 'ctrl' });
    E({ id: 'e-fetch-dec', from: [390, 102], to: [470, 102], label: 'decode_latch', labelAt: [430, 90] });
    E({ id: 'e-dec-ibuf', from: [600, 102], to: [680, 102], label: 'push', labelAt: [640, 90] });
    E({ id: 'e-ibuf-seq', from: [810, 102], to: [890, 102], label: 'head', labelAt: [850, 90] });
    E({ id: 'e-seq-issue', from: [955, 134], via: [[955, 206], [274, 206]], to: [274, 250], label: 'issue(): ibuffer head, uop', labelAt: [615, 197] });
    // backend edges
    E({ id: 'e-issue-opc', from: [334, 282], to: [384, 282] });
    E({ id: 'e-opc-disp', from: [504, 282], to: [554, 282] });
    const fus = [['alu', 243], ['fpu', 295], ['lsu', 347], ['sfu', 403], ['tcu', 459]];
    fus.forEach(([id, y]) => {
      E({ id: 'e-disp-' + id, from: [674, 282], via: [[704, 282], [704, y]], to: [734, y] });
      E({ id: 'e-' + id + '-commit', from: [854, y], to: [904, y] });
    });
    E({ id: 'e-wb', from: [930, 480], via: [[930, 508], [444, 508]], to: [444, 314], kind: 'ctrl', label: 'register writeback + scoreboard release', labelAt: [690, 497] });
    E({ id: 'e-resume', from: [990, 480], via: [[990, 544], [105, 544]], to: [105, 480], kind: 'ctrl', label: 'resume: branch_ctl_in, warp_ctl_in, bar_unlock_in', labelAt: [560, 533] });
    return svg;
  }

  function stagePanel(id) {
    const st = D.stages[id];
    const el = h('div', { class: 'pipeline-detail', 'data-layer': st.layer },
      h('h3', null, st.title),
      h('div', { class: 'pipeline-cls' }, st.cls),
      rb(st.summary),
      h('div', { class: 'pipeline-kv' },
        h('div', null, h('h4', null, 'Channels in'), list(st.inputs)),
        h('div', null, h('h4', null, 'Channels out'), list(st.outputs)),
        h('div', null, h('h4', null, 'Key state'), list(st.state)),
        h('div', null, h('h4', null, 'Sizing knobs'), list(st.knobs))),
      VX.refs(st.refs),
      st.rtl && st.rtl.length ? h('div', { class: 'rtl-only' }, h('span', { class: 'small muted' }, 'RTL counterpart: '), h('div', { class: 'refs' }, st.rtl.map((r) => VX.ref(r)))) : null,
      st.link ? h('p', { class: 'small' }, rich('[' + st.link.label + ' →](#/' + st.link.page + (st.link.anchor ? '/' + st.link.anchor : '') + ')')) : null);
    return el;
  }

  function diagramSection() {
    let current = null;
    const slot = h('div');
    const svg = buildDiagram((id) => select(id), 'Pipeline of one SimX core');
    function select(id) {
      current = id;
      VX.dg.setActive(svg, [id]);
      put(slot, stagePanel(id));
    }
    select('issue');
    const ticks = ['commit()', 'return_dispatch_credits()', 'issue()', 'update_queue_full()', 'decode()', 'fetch()', 'schedule()'];
    return [
      VX.dg.wrap(svg, 'Solid arrows are `SimChannel`/`TFifo` hand-offs of one `instr_trace_t`; dashed ones are control feedback. Dashed boxes exist only when their `VX_CFG_EXT_*` knob is on. The ALU, FPU, LSU, SFU and TCU each have `NUM_*_BLOCKS` blocks; the diagram shows one slice. **Click a box.**'),
      slot,
      h('h3', null, 'The order the core ticks its stages'),
      h('div', { class: 'pipeline-ticks' }, ticks.map((t, i) => [i ? h('span', { class: 'pipeline-arrow' }, '→') : null, h('span', { class: 'pipeline-tick' }, t)])),
      rb('`Core::Impl::tick()` runs the stages **back to front**: commit first, schedule last. A trace produced by one stage this cycle is therefore seen by the next stage no earlier than the next call, and the 1-cycle `fetch_latch` and `decode_latch` model the registers between them.'),
      VX.refs(['sim/simx/core.cpp:473|Core::Impl::tick', 'sim/simx/core.cpp:125|fetch_latch', 'sim/simx/core.cpp:127|decode_latch']),
      rb('The core is not a single object that does everything: the **units** (`Scheduler`, `Scoreboard`, `Operands`, `Dispatcher`, the five `FuncUnit`s) are SimObjects created in the `Core::Impl` constructor, while fetch, decode, issue and commit are plain methods of `Core::Impl` that move traces between them. A unit that needs a neighbour talks to it through a channel bound in that constructor, for example the ones below.'),
      VX.table({
        compact: true,
        columns: [{ key: 'ch', label: 'Channel' }, { key: 'from', label: 'From' }, { key: 'to', label: 'To' }, { key: 'bound', label: 'Bound at' }],
        rows: [
          { ch: '`branch_ctl_out` → `branch_ctl_in`', from: 'AluUnit (branch resolved)', to: 'Core::commit → Scheduler::resume', bound: '{{sim/simx/core.cpp:401}}' },
          { ch: '`warp_ctl_out` → `warp_ctl_in`', from: 'SfuUnit (WCTL result)', to: 'Core::commit → resume or setTmask', bound: '{{sim/simx/core.cpp:340}}' },
          { ch: '`unlock_out` → `bar_unlock_in`', from: 'BarrierUnit (barrier filled)', to: 'Core::commit → Scheduler::resume', bound: '{{sim/simx/core.cpp:341}}' },
          { ch: '`Dispatcher::Outputs[b]` → `FuncUnit::input(b)`', from: 'Dispatcher', to: 'ALU, FPU, LSU, SFU, TCU', bound: '{{sim/simx/core.cpp:406}}' },
          { ch: '`commit_queues_[iw][fu]`', from: 'unit `output(b)`, routed by `wid % ISSUE_WIDTH`', to: 'commit arbitration', bound: '{{sim/simx/core.cpp:416-431}}' },
          { ch: '`lmem_switch(b)->ReqOutLmem` ↔ `local_mem_`', from: 'LocalMemSwitch', to: 'LocalMem', bound: '{{sim/simx/core.cpp:219}}' },
        ],
      }),
    ];
  }

  // ------------------------------------------------------------------------------------------------
  // 2. an instruction's journey
  // ------------------------------------------------------------------------------------------------
  function journeySection(ctx) {
    const svg = buildDiagram(null, 'Pipeline, highlighted per journey step');
    const holder = h('div');
    let kind = 'alu';
    let stp = null;

    function stepsFor(k) {
      const J = D.journey;
      return J.common.concat(J.exec[k], [J.commit[k]], [J.resume[k]]);
    }
    function mount() {
      if (stp) stp.stop();
      const steps = stepsFor(kind);
      stp = VX.stepper({
        steps, ctx, title: D.kinds.find((x) => x.id === kind).label, autoplayMs: 4200,
        onStep: (i, s) => VX.dg.setActive(svg, (s.nodes || []).concat(s.edges || []), { dimOthers: true }),
      });
      put(holder, stp.el);
    }
    const sel = VX.ui.select({
      label: 'Follow this instruction', value: kind, options: D.kinds.map((k) => ({ value: k.id, label: k.label })),
      onChange: (v) => { kind = v; note.textContent = ''; note.append(rich(D.kinds.find((x) => x.id === v).note)); mount(); },
    });
    const note = h('div', { class: 'pipeline-note' }, rich(D.kinds[0].note));
    mount();
    return [
      VX.ui.panel('Pick an instruction', [sel], note),
      VX.dg.wrap(svg, 'The same pipeline as above. The highlighted boxes and arrows are where the instruction is at the current step.'),
      holder,
      VX.callout({ kind: 'note', title: 'Why the warp rarely waits', body: 'Because only branches, SYS and warp-control ops stall a warp (`wstall` in the decoder), the scheduler can pick the same warp again right after decode, and the **scoreboard** is what keeps dependent instructions in order. A warp that hits a branch is the exception: it leaves the frontend until the ALU resolves it. See {{sim/simx/decode.cpp:656|branch wstall}} and the "which instructions stall a warp" row of the [docs-vs-code table](#/pipeline/pipeline).' }),
    ];
  }

  // ------------------------------------------------------------------------------------------------
  // 3. SIMT and divergence demo
  // ------------------------------------------------------------------------------------------------
  const BASE = 0x100;
  const hex = (n) => '0x' + n.toString(16);
  const PROGS = {
    ifelse: {
      label: 'if / else (one level)', conds: ['c1'],
      src: 'int sp = vx_split(c1);   // c1 = a per-thread predicate\nif (c1) { A } else { B }\nvx_join(sp);\nC',
      lines: [
        { op: 'split', reg: 's1', cond: 'c1', txt: 'split  s1, c1', cmt: 's1 = stack size before push' },
        { op: 'br', cond: 'c1', target: 4, txt: 'beqz   c1, L_else', cmt: 'if (!c1) goto else' },
        { op: 'work', name: 'A', txt: 'A      (then body)', cmt: '' },
        { op: 'j', target: 5, txt: 'j      L_join', cmt: '' },
        { op: 'work', name: 'B', txt: 'B      (else body)', cmt: '' },
        { op: 'join', reg: 's1', txt: 'join   s1', cmt: '' },
        { op: 'work', name: 'C', txt: 'C      (after the if)', cmt: '' },
      ],
      expect: (t, c) => (c.c1[t] ? ['A', 'C'] : ['B', 'C']),
    },
    nested: {
      label: 'nested if / else (two levels)', conds: ['c1', 'c2'],
      src: 'int s1 = vx_split(c1);\nif (c1) {\n  int s2 = vx_split(c2);\n  if (c2) { A } else { B }\n  vx_join(s2);\n} else { C }\nvx_join(s1);\nD',
      lines: [
        { op: 'split', reg: 's1', cond: 'c1', txt: 'split  s1, c1', cmt: 'outer' },
        { op: 'br', cond: 'c1', target: 9, txt: 'beqz   c1, L_else1', cmt: '' },
        { op: 'split', reg: 's2', cond: 'c2', txt: 'split  s2, c2', cmt: 'inner' },
        { op: 'br', cond: 'c2', target: 6, txt: 'beqz   c2, L_else2', cmt: '' },
        { op: 'work', name: 'A', txt: 'A', cmt: '' },
        { op: 'j', target: 7, txt: 'j      L_join2', cmt: '' },
        { op: 'work', name: 'B', txt: 'B', cmt: '' },
        { op: 'join', reg: 's2', txt: 'join   s2', cmt: '' },
        { op: 'j', target: 10, txt: 'j      L_join1', cmt: '' },
        { op: 'work', name: 'C', txt: 'C', cmt: '' },
        { op: 'join', reg: 's1', txt: 'join   s1', cmt: '' },
        { op: 'work', name: 'D', txt: 'D      (after both)', cmt: '' },
      ],
      expect: (t, c) => (c.c1[t] ? (c.c2[t] ? ['A', 'D'] : ['B', 'D']) : ['C', 'D']),
    },
  };

  const idxs = (m) => m.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  const fmtSet = (m) => { const a = idxs(m); return a.length ? '{' + a.map((i) => 't' + i).join(', ') + '}' : '{}'; };
  const maskVal = (m) => m.reduce((acc, v, i) => acc + (v ? Math.pow(2, i) : 0), 0);

  function bitRow(label, arr, onToggle, opts) {
    const o = opts || {};
    return h('div', { class: 'pipeline-bits' },
      label ? h('span', { class: 'pipeline-bits-label' }, label) : null,
      arr.map((v, i) => {
        const cls = ['pipeline-bit', v && 'is-on'];
        const inner = [o.digits === false ? String(i) : (v ? '1' : '0'), h('small', null, 't' + i)];
        return onToggle
          ? h('button', { class: cls, type: 'button', 'aria-pressed': String(!!v), title: 'Toggle thread ' + i, onClick: () => onToggle(i) }, inner)
          : h('span', { class: cls }, inner);
      }));
  }

  function divergenceSection() {
    let NT = 4;
    let scen = 'ifelse';
    let naive = false;
    const cond = { c1: [], c2: [] };
    const preset = {
      'tid < 1': (t) => t < 1,
      'tid < N/2': (t, n) => t < n / 2,
      'tid < N-1': (t, n) => t < n - 1,
      'even tids': (t) => t % 2 === 0,
      'all true': () => true,
      'none true': () => false,
    };
    const setPreset = (name, key) => { cond[key] = Array.from({ length: NT }, (_, t) => preset[name](t, NT)); };
    const resetConds = () => { setPreset('tid < N-1', 'c1'); setPreset('tid < 1', 'c2'); };
    resetConds();

    let hist = [];
    let at = 0;
    const cap = () => NT - 1;

    function freshState() {
      return { pc: 0, tmask: Array(NT).fill(true), stack: [], regs: {}, exec: Array.from({ length: NT }, () => []), divergence: 0, done: false, err: null, evt: null, steps: 0 };
    }
    function reset() { hist = [freshState()]; at = 0; }

    function stepOnce(S) {
      const prog = PROGS[scen].lines;
      const s = JSON.parse(JSON.stringify(S));
      s.steps++;
      const ins = prog[s.pc];
      const addr = hex(BASE + 4 * s.pc);
      const act = idxs(s.tmask);
      const tl = act[act.length - 1];
      const hl = D.hl;
      if (ins.op === 'work') {
        act.forEach((t) => s.exec[t].push(ins.name));
        s.evt = { title: 'Block ' + ins.name + ' at ' + addr, text: 'Threads ' + fmtSet(s.tmask) + ' execute it. Threads outside the mask do nothing: their writes are suppressed because writeback is gated by the trace\'s thread mask.', hl: [], refs: ['sim/simx/opc_unit.cpp:156|writeback skips masked lanes'] };
        s.pc++;
      } else if (ins.op === 'j') {
        s.evt = { title: 'Jump at ' + addr, text: 'Unconditional jump to ' + hex(BASE + 4 * ins.target) + '. Handled by the ALU like any branch: it rewrites `warp.PC`.', hl: [], refs: ['sim/simx/alu_unit.cpp:402|JAL'] };
        s.pc = ins.target;
      } else if (ins.op === 'br') {
        const cv = cond[ins.cond];
        const taken = !cv[tl];
        const uniform = act.every((t) => !!cv[t] === !!cv[tl]);
        s.evt = {
          title: 'Branch at ' + addr,
          text: '`beqz ' + ins.cond + '` is evaluated on **one** thread, the last active one (t' + tl + '): ' + ins.cond + ' = ' + (cv[tl] ? 1 : 0) + ', so it is ' + (taken ? '**taken** to ' + hex(BASE + 4 * ins.target) : '**not taken**') + '.'
            + (uniform ? ' All active threads agree.' : ' **The active threads disagree**, so threads whose ' + ins.cond + ' differs from t' + tl + ' now follow the wrong path. SPLIT exists to prevent this.'),
          hl: [], refs: ['sim/simx/alu_unit.cpp:387|thread_last', 'sim/simx/alu_unit.cpp:398|PC update'],
        };
        s.pc = taken ? ins.target : s.pc + 1;
      } else if (ins.op === 'split') {
        if (naive) {
          s.evt = { title: 'SPLIT at ' + addr + ' (stripped)', text: 'Treated as a no-op because "strip SPLIT/JOIN" is on. The mask stays ' + fmtSet(s.tmask) + '.', hl: [], refs: [] };
          s.pc++;
        } else {
          const cv = cond[ins.cond];
          const then = s.tmask.map((a, t) => a && !!cv[t]);
          const els = s.tmask.map((a, t) => a && !cv[t]);
          const div = then.some(Boolean) && els.some(Boolean);
          const size = s.stack.length;
          s.regs[ins.reg] = size;
          if (div) {
            if (size === cap()) {
              s.err = 'IPDOM stack is full (size ' + size + ' = NUM_THREADS - 1). SimX prints a message and calls `std::abort()`.';
              s.evt = { title: 'SPLIT at ' + addr + ': stack full', text: s.err, hl: [125, '126-127'], refs: ['sim/simx/wctl_unit.cpp:125|full check', 'sim/simx/scheduler.cpp:66|capacity'] };
              return s;
            }
            const next = idxs(then).length <= idxs(els).length ? then : els;
            s.stack.push({ orig: s.tmask.slice(), elsePC: s.pc + 1, fall: false });
            s.divergence++;
            s.evt = {
              title: 'SPLIT at ' + addr + ': divergent',
              text: '`then` = ' + fmtSet(then) + ', `else` = ' + fmtSet(els) + '. Both are non-empty, so SimX pushes `{orig_tmask = ' + fmtSet(s.tmask) + ', else_PC = ' + hex(BASE + 4 * (s.pc + 1)) + ', fallthrough = false}` and installs the **smaller** side ' + fmtSet(next) + (idxs(then).length === idxs(els).length ? ' (a tie goes to `then`)' : '') + '. `' + ins.reg + '` receives ' + size + ', the stack size before the push, for all threads of the entering mask. `else_PC` is the instruction right after the SPLIT, not the else label.',
              hl: [].concat(hl.splitMasks, hl.splitRd, hl.splitDivergent),
              refs: ['sim/simx/wctl_unit.cpp:129|smaller side', 'sim/simx/wctl_unit.cpp:130|push', 'sim/simx/wctl_unit.cpp:131|perf divergence'],
            };
            s.tmask = next.slice();
          } else {
            s.evt = {
              title: 'SPLIT at ' + addr + ': uniform',
              text: '`then` = ' + fmtSet(then) + ', `else` = ' + fmtSet(els) + '. One side is empty, so **nothing is pushed** and the mask stays ' + fmtSet(s.tmask) + '. `' + ins.reg + '` still receives the stack size (' + size + '), which is how the matching JOIN will know to do nothing.',
              hl: [].concat(hl.splitMasks, hl.splitRd, hl.splitUniform), refs: ['sim/simx/wctl_unit.cpp:115|is_divergent', 'sim/simx/wctl_unit.cpp:133|setTmask'],
            };
          }
          s.pc++;
        }
      } else if (ins.op === 'join') {
        if (naive) {
          s.evt = { title: 'JOIN at ' + addr + ' (stripped)', text: 'Treated as a no-op because "strip SPLIT/JOIN" is on.', hl: [], refs: [] };
          s.pc++;
        } else {
          const ptr = s.regs[ins.reg];
          const size = s.stack.length;
          if (ptr === size) {
            s.evt = { title: 'JOIN at ' + addr + ': no-op', text: 'The pointer in `' + ins.reg + '` (' + ptr + ') equals the current stack size (' + size + '): the SPLIT did not push, so there is nothing to restore. The mask stays ' + fmtSet(s.tmask) + '.', hl: [].concat(hl.joinRead, hl.joinNoop), refs: ['sim/simx/wctl_unit.cpp:142|pointer compare'] };
            s.pc++;
          } else if (!size) {
            s.err = 'IPDOM stack is empty at a JOIN whose pointer does not match. SimX aborts.';
            s.evt = { title: 'JOIN at ' + addr + ': empty stack', text: s.err, hl: ['143-146'], refs: ['sim/simx/wctl_unit.cpp:143|empty check'] };
            return s;
          } else {
            const top = s.stack[size - 1];
            if (top.fall) {
              s.evt = { title: 'JOIN at ' + addr + ': second visit, reconverge', text: 'The top entry has `fallthrough = true`, so both sides have run. The mask is restored to the entry\'s `orig_tmask` = ' + fmtSet(top.orig) + ' and the entry is **popped**. The warp continues after the JOIN with the full mask.', hl: [].concat(hl.joinRead, hl.joinSecond), refs: ['sim/simx/wctl_unit.cpp:147|fallthrough check', 'sim/simx/wctl_unit.cpp:148|restore orig_tmask', 'sim/simx/wctl_unit.cpp:149|pop'] };
              s.tmask = top.orig.slice();
              s.stack.pop();
              s.pc++;
            } else {
              const other = top.orig.map((o, t) => o && !s.tmask[t]);
              s.evt = { title: 'JOIN at ' + addr + ': first visit, switch sides', text: 'The top entry has `fallthrough = false`: the first side has finished. The mask becomes `~tmask & orig_tmask` = ' + fmtSet(other) + ', the **PC is set to `else_PC`** = ' + hex(BASE + 4 * top.elsePC) + ' (the instruction after the SPLIT), and `fallthrough` is set. The entry stays on the stack. The other side now runs the same branch and body code with its own mask.', hl: [].concat(hl.joinRead, hl.joinFirst), refs: ['sim/simx/wctl_unit.cpp:151|other side mask', 'sim/simx/wctl_unit.cpp:152|PC = else_PC', 'sim/simx/wctl_unit.cpp:153|fallthrough = true'] };
              s.tmask = other;
              top.fall = true;
              s.pc = top.elsePC;
            }
          }
        }
      }
      if (s.pc >= prog.length) s.done = true;
      return s;
    }

    // ----- UI -----
    const controls = h('div');
    const progBox = h('div', { class: 'pipeline-prog' });
    const stateBox = h('div', { class: 'pipeline-state' });
    const narr = h('div', { class: 'pipeline-narr' });
    const resBox = h('div');
    const srcBox = h('div');
    const code = VX.codeblock({ title: 'WctlUnit::process, SPLIT and JOIN (verbatim)', ref: D.excerpts.splitjoin.ref, code: D.excerpts.splitjoin.code, lang: 'cpp', start: D.excerpts.splitjoin.start });
    const btnStep = VX.ui.button({ label: 'Step →', primary: true, onClick: () => advance() });
    const btnBack = VX.ui.button({ label: '← Back', onClick: () => { if (at > 0) { at--; draw(); } } });
    const btnRun = VX.ui.button({ label: 'Run to end', onClick: () => { let guard = 0; while (!cur().done && !cur().err && guard++ < 300) advance(true); draw(); } });
    const btnReset = VX.ui.button({ label: 'Reset', onClick: () => { reset(); draw(); } });
    const cur = () => hist[at];

    function advance(silent) {
      if (cur().done || cur().err) return;
      const n = stepOnce(cur());
      hist = hist.slice(0, at + 1);
      hist.push(n);
      at++;
      if (!silent) draw();
    }

    function drawControls() {
      const selScen = VX.ui.select({ label: 'Snippet', value: scen, options: Object.keys(PROGS).map((k) => ({ value: k, label: PROGS[k].label })), onChange: (v) => { scen = v; reset(); drawControls(); draw(); } });
      const selNT = VX.ui.select({ label: 'Threads per warp (NUM_THREADS)', value: NT, options: [4, 8].map((n) => ({ value: n, label: String(n) })), hint: 'The IPDOM stack holds `NUM_THREADS - 1` entries.', onChange: (v) => { NT = +v; resetConds(); reset(); drawControls(); draw(); } });
      const tgl = VX.ui.toggle({ label: 'Strip SPLIT / JOIN (naive branches)', value: naive, hint: 'shows what goes wrong without them', onChange: (v) => { naive = v; reset(); draw(); } });
      const rows = PROGS[scen].conds.map((key) => h('div', null,
        bitRow(key + ' per thread', cond[key], (i) => { cond[key][i] = !cond[key][i]; reset(); drawControls(); draw(); }),
        h('div', { class: 'btn-row' }, Object.keys(preset).map((nm) => VX.ui.button({ label: nm, onClick: () => { setPreset(nm, key); reset(); drawControls(); draw(); } })))));
      put(controls, 
        VX.ui.panel('Warp and predicates', [selScen, selNT, tgl], h('div', null, h('p', { class: 'pipeline-note' }, rich('Click a thread cell to flip its predicate. `c1` decides the outer branch; `c2` (nested snippet) is evaluated by the threads that took the outer `then` side.')), rows)));
    }

    function drawProg(s) {
      const P = PROGS[scen].lines;
      put(progBox, P.map((ins, i) => h('div', { class: ['pipeline-pc', i === s.pc && !s.done && 'is-cur', naive && (ins.op === 'split' || ins.op === 'join') && 'is-off'] },
        h('span', { class: 'pc-arrow' }, i === s.pc && !s.done ? '▶' : ''),
        h('span', { class: 'pc-addr' }, hex(BASE + 4 * i)),
        h('span', { class: 'pc-txt' }, ins.txt),
        h('span', { class: 'pc-cmt' }, ins.cmt ? '# ' + ins.cmt : ''))));
    }

    function drawState(s) {
      put(stateBox, 
        h('h4', null, 'Thread mask (tmask)'),
        bitRow('', s.tmask, null),
        h('div', { class: 'pipeline-note' }, 'value ' + hex(maskVal(s.tmask)) + ' · ' + idxs(s.tmask).length + ' of ' + NT + ' threads active · PC ' + (s.done ? 'past the end' : hex(BASE + 4 * s.pc))),
        h('h4', null, 'IPDOM stack  (' + s.stack.length + ' / ' + cap() + ', top first)'),
        h('div', { class: 'pipeline-stack' },
          s.stack.length ? s.stack.slice().reverse().map((e, k) => h('div', { class: ['pipeline-entry', k === 0 && 'is-top'] },
            h('div', null, h('b', null, k === 0 ? 'top' : 'below'), '  else_PC = ', h('code', null, hex(BASE + 4 * e.elsePC)), ', fallthrough = ', h('code', null, String(e.fall))),
            h('div', { class: 'pipeline-note' }, 'orig_tmask'),
            bitRow('', e.orig, null))) : h('div', { class: 'pipeline-note' }, 'empty')),
        h('div', { class: 'pipeline-note' }, rich('divergent SPLITs so far (perf counter `divergence`): ' + s.divergence)));
    }

    function drawNarr(s) {
      const e = s.evt;
      put(narr, e ? [h('div', { class: 'pipeline-narr-t' }, e.title), rich(e.text), e.refs && e.refs.length ? VX.refs(e.refs) : null]
        : [h('div', { class: 'pipeline-narr-t' }, 'Ready'), rich('The whole warp starts active. Press **Step** to execute one warp-instruction at a time.')]);
      code.highlight(e && e.hl ? e.hl : []);
    }

    function drawResult(s) {
      const sc = PROGS[scen];
      const rows = Array.from({ length: NT }, (_, t) => {
        const want = sc.expect(t, cond);
        const got = s.exec[t];
        const complete = s.done;
        return { t, got: got.join(' ') || '-', want: want.join(' '), ok: complete ? got.join(' ') === want.join(' ') : null };
      });
      put(resBox, VX.table({
        compact: true,
        columns: [
          { key: 't', label: 'Thread' },
          { key: 'got', label: 'Blocks it executed', render: (r) => h('code', null, r.got) },
          { key: 'want', label: 'Blocks it should execute', render: (r) => h('code', null, r.want) },
          { key: 'ok', label: '', render: (r) => (r.ok === null ? h('span', { class: 'muted' }, '...') : r.ok ? h('span', { class: 'pipeline-ok' }, 'correct') : h('span', { class: 'pipeline-bad' }, 'wrong')) },
        ],
        rows,
      }));
    }

    function draw() {
      const s = cur();
      drawProg(s); drawState(s); drawNarr(s); drawResult(s);
      btnStep.disabled = s.done || !!s.err;
      btnRun.disabled = s.done || !!s.err;
      btnBack.disabled = at === 0;
      put(srcBox, VX.codeblock({ title: 'The C it mirrors (illustrative)', code: PROGS[scen].src, lang: 'cpp', start: 1 }));
    }

    drawControls();
    reset();
    draw();

    const pred = predDemo();

    return [
      controls,
      h('div', { class: 'btn-row' }, btnReset, btnBack, btnStep, btnRun),
      h('div', { class: 'pipeline-sim' }, progBox, stateBox),
      narr,
      h('h3', null, 'Result per thread'),
      resBox,
      h('div', { class: 'pipeline-code' }, srcBox),
      h('h3', null, 'The SimX code that does this'),
      rb('This excerpt is copied from `WctlUnit::process`. The lines relevant to the current step are highlighted. Everything happens when the SFU **executes** the instruction, not at decode, and the warp is stalled the whole time (`wstall`).'),
      h('div', { class: 'pipeline-code' }, code),
      VX.callout({ kind: 'tip', title: 'What to notice', body: [
        '- **What is pushed:** the entering mask, plus the PC of the instruction right after the SPLIT (`else_PC = PC + 4`). Not the else label, not the branch target ({{sim/simx/wctl_unit.cpp:130|emplace}}).',
        '- **Which side runs first:** the smaller one, `then` on a tie ({{sim/simx/wctl_unit.cpp:129}}). The other side is whatever remains of `orig_tmask` when the first JOIN fires.',
        '- **When the mask is restored:** at the **second** JOIN that sees the same entry (`fallthrough == true`), together with the pop ({{sim/simx/wctl_unit.cpp:148-149}}). The first JOIN only flips to the other side and jumps back.',
        '- **Why a JOIN can be a no-op:** SPLIT writes the pre-push size into `rd`. If the split was uniform nothing was pushed, so the stack size still equals that pointer ({{sim/simx/wctl_unit.cpp:142}}).',
        '- **Why every thread has the pointer:** `rd` is written with the mask the SPLIT entered with ({{sim/simx/scheduler.cpp:233|trace->tmask at schedule}}), so the other side finds it too.',
        '- **Cost:** a divergent region executes both sides serially, so the warp issues roughly the sum of the two paths. `divergence` counts divergent SPLITs in the core\'s perf stats.',
      ].join('\n') }),
      VX.callout({ kind: 'warn', title: 'Docs and code differ here', body: 'The microarchitecture doc says the IPDOM stack is part of the Schedule stage. In SimX it is a member of `warp_t` but is pushed and popped by `WctlUnit` in the SFU ({{sim/simx/scheduler.h:79|ipdom_stack}}, {{sim/simx/wctl_unit.cpp:130}}). The page follows the code.' }),
      h('h3', null, 'PRED: narrowing without a stack'),
      pred,
      VX.callout({ kind: 'rtl', body: 'The RTL keeps the same state per warp in the scheduler stage: {{hw/rtl/core/VX_split_join.sv}} wraps the stack in {{hw/rtl/core/VX_ipdom_stack.sv}}. The SimX instruction semantics above are what `model_parity` compares against it.' }),
    ];
  }

  function predDemo() {
    let NT = 4;
    let act = [true, true, true, true];
    let cnd = [false, true, false, false];
    let neg = false;
    let rst = [true, false, false, false];
    const out = h('div');
    const holder = h('div');
    function draw() {
      const pr = act.map((a, t) => a && (cnd[t] !== neg));
      const any = pr.some(Boolean);
      const lastAct = idxs(act).pop();
      const res = any ? act.map((a, t) => a && pr[t]) : rst.slice();
      put(holder, 
        VX.ui.panel('PRED / PRED.N', [
          VX.ui.toggle({ label: 'Negate the predicate (PRED.N)', value: neg, onChange: (v) => { neg = v; draw(); } }),
        ], h('div', null,
          bitRow('active tmask', act, (i) => { act[i] = !act[i]; draw(); }),
          bitRow('predicate rs1[t]', cnd, (i) => { cnd[i] = !cnd[i]; draw(); }),
          bitRow('restore mask rs2', rst, (i) => { rst[i] = !rst[i]; draw(); }))));
      put(out, 
        bitRow('new tmask', res, null),
        rb(act.some(Boolean)
          ? (any
            ? 'At least one active thread satisfies the predicate, so `tmask = tmask & pred` = ' + fmtSet(res) + '.'
            : 'No active thread satisfies the predicate, so the **restore mask** is installed: ' + fmtSet(res) + ' (read from `rs2` of the last active thread, t' + lastAct + '). It is used as written: it is not ANDed with the old mask.')
          : 'Pick at least one active thread.') ,
        res.some(Boolean) ? null : rb('The result is empty, so `setTmask` deactivates the warp: it retires.'));
    }
    const nSel = VX.ui.select({ label: 'Threads', value: NT, options: [4, 8], onChange: (v) => { NT = +v; act = Array(NT).fill(true); cnd = Array.from({ length: NT }, (_, t) => t === 1); rst = Array.from({ length: NT }, (_, t) => t === 0); draw(); } });
    draw();
    return h('div', null,
      rb('`PRED` keeps only the threads whose predicate bit holds. If none does, the warp\'s mask becomes the restore mask in `rs2`. In this tree `vx_pred` is called from the conform test ({{tests/kernel/conform/tests.cpp:104}}); I did not find other callers in the sources (compiler-emitted uses would not show in a grep).'),
      nSel.el, holder, out,
      h('div', { class: 'pipeline-code' }, VX.codeblock({ title: 'WctlUnit::next_tmask (PRED part, verbatim)', ref: D.excerpts.pred.ref, code: D.excerpts.pred.code, lang: 'cpp', start: D.excerpts.pred.start })));
  }

  // ------------------------------------------------------------------------------------------------
  // 4. ISA table
  // ------------------------------------------------------------------------------------------------
  function isaTable() {
    return VX.table({
      compact: true,
      columns: [
        { key: 'op', label: 'Instruction', render: (r) => [rich(r.op), h('div', { class: 'small muted' }, rich(r.enc))] },
        { key: 'what', label: 'Behaviour in SimX', render: (r) => [rb(r.what), r.note ? h('div', { class: 'small muted' }, rich('Docs vs code: ' + r.note)) : null] },
        { key: 'code', label: 'Where', render: (r) => h('div', null,
          h('div', { class: 'small muted' }, 'vx_intrinsics.h'), VX.refs(r.intr),
          h('div', { class: 'small muted' }, 'decode'), VX.refs([r.dec]),
          h('div', { class: 'small muted' }, 'execute'), VX.refs(r.exe)) },
      ],
      rows: D.isa,
    });
  }

  // ------------------------------------------------------------------------------------------------
  // 5. partitioning widget
  // ------------------------------------------------------------------------------------------------
  const SLICE_COLORS = ['--c-compute', '--c-control', '--c-memory', '--c-app', '--c-config', '--c-kernel', '--c-test', '--c-runtime'];
  const up = (x) => Math.ceil(x);
  const clog2 = (n) => (n <= 1 ? 0 : Math.ceil(Math.log2(n)));

  function partitionSection() {
    const st = { nw: 16, iw: 0, fw: 0, opc: 0, sfuAll: false };
    const holder = h('div');
    const ctrlHolder = h('div');

    function derive() {
      const nw = st.nw;
      const iwDef = Math.pow(2, clog2(up(nw / 16)));
      let iw = st.iw || iwDef;
      if (iw > nw) iw = nw;
      const fwDef = iw & -iw;
      let fw = st.fw || fwDef;
      if (fw > iw || iw % fw !== 0) fw = fwDef;
      const per = nw / iw;
      const opcDef = up(nw / (4 * iw));
      let opc = st.opc || opcDef;
      if (opc > per) opc = per;
      const sfu = st.sfuAll ? iw : 1;
      return { nw, iw, iwDef, fw, fwDef, per, opc, opcDef, sfu };
    }

    function drawCtrls() {
      const d = derive();
      const pow2 = (max) => { const a = []; for (let v = 1; v <= max; v *= 2) a.push(v); return a; };
      const sNW = VX.ui.select({ label: 'NUM_WARPS', value: st.nw, options: [4, 8, 16, 32, 64].map((v) => ({ value: v, label: String(v) })), onChange: (v) => { st.nw = +v; st.iw = 0; st.fw = 0; st.opc = 0; drawCtrls(); draw(); } });
      const sIW = VX.ui.select({ label: 'ISSUE_WIDTH', value: st.iw, options: [{ value: 0, label: 'default (' + d.iwDef + ')' }].concat(pow2(Math.min(16, d.nw)).map((v) => ({ value: v, label: String(v) }))), onChange: (v) => { st.iw = +v; st.fw = 0; st.opc = 0; drawCtrls(); draw(); }, hint: 'a power of two' });
      const sFW = VX.ui.select({ label: 'FETCH_WIDTH', value: st.fw, options: [{ value: 0, label: 'default (' + d.fwDef + ')' }].concat(pow2(d.iw).map((v) => ({ value: v, label: String(v) }))), onChange: (v) => { st.fw = +v; draw(); }, hint: 'a power of two dividing ISSUE_WIDTH' });
      const sOPC = VX.ui.select({ label: 'NUM_OPCS', value: st.opc, options: [{ value: 0, label: 'default (' + d.opcDef + ')' }].concat(Array.from({ length: d.per }, (_, i) => i + 1).filter((v) => v <= 8).map((v) => ({ value: v, label: String(v) }))), onChange: (v) => { st.opc = +v; draw(); }, hint: 'at most warps per issue slice' });
      const tSFU = VX.ui.toggle({ label: 'NUM_SFU_BLOCKS = ISSUE_WIDTH', value: st.sfuAll, hint: '(default 1)', onChange: (v) => { st.sfuAll = v; draw(); } });
      put(ctrlHolder, VX.ui.panel('Core sizing knobs', [sNW, sIW, sFW, sOPC, tSFU]));
    }

    function draw() {
      const d = derive();
      const cells = [];
      for (let w = 0; w < d.nw; w++) {
        const isl = w % d.iw;
        const local = Math.floor(w / d.iw);
        const opcIdx = local % d.opc;
        const slot = Math.floor(local / d.opc);
        cells.push(h('div', { class: 'pipeline-warp', style: { '--sl': 'var(' + SLICE_COLORS[isl % SLICE_COLORS.length] + ')' } },
          h('b', null, 'w' + w), h('br'), 'fetch f' + (w % d.fw), h('br'), 'issue i' + isl, h('br'), 'opc ' + opcIdx + ' slot ' + slot));
      }
      const fuRows = [['ALU', d.iw], ['FPU', d.iw], ['LSU', d.iw], ['SFU', d.sfu]].map(([n, b]) => {
        const groups = Array.from({ length: b }, (_, k) => 'block ' + k + ': slices ' + Array.from({ length: d.iw / b }, (_, j) => k + j * b).join(', '));
        return { fu: n, b, groups: groups.join('  |  ') };
      });
      const mt = VX.ui.metrics([
        { id: 'a', label: 'Frontend slices', value: d.fw }, { id: 'b', label: 'Issue slices', value: d.iw },
        { id: 'c', label: 'Warps per slice', value: d.per }, { id: 'd', label: 'OpcUnits per slice', value: d.opc },
      ]);
      put(holder, 
        mt.el,
        h('div', { class: 'legend' }, Array.from({ length: Math.min(d.iw, 8) }, (_, i) => h('span', { class: 'legend-item' }, h('span', { class: 'pipeline-sw', style: { '--sl': 'var(' + SLICE_COLORS[i] + ')' } }), 'issue slice ' + i)), d.iw > 8 ? h('span', { class: 'legend-item' }, 'colors repeat above 8 slices') : null),
        h('div', { class: 'pipeline-warps' }, cells),
        VX.table({
          compact: true,
          columns: [{ key: 'fu', label: 'Unit' }, { key: 'b', label: 'Blocks', num: true }, { key: 'groups', label: 'Which issue slices each block serves (wid mod B)', render: (r) => h('span', { class: 'mono small' }, r.groups) }],
          rows: fuRows,
        }));
    }
    drawCtrls();
    draw();
    return [ctrlHolder, holder];
  }

  // ------------------------------------------------------------------------------------------------
  // 6. warp lifecycle
  // ------------------------------------------------------------------------------------------------
  function lifecycleDiagram() {
    const svg = VX.dg.svg({ width: 1040, height: 270, label: 'Warp lifecycle states', minWidth: 760 });
    VX.dg.node(svg, { id: 'inactive', x: 30, y: 60, w: 170, h: 64, tag: 'not in active_warps_', label: 'Inactive', sub: 'free warp slot', layer: 'doc' });
    VX.dg.node(svg, { id: 'ready', x: 370, y: 60, w: 170, h: 64, tag: 'active, not stalled', label: 'Ready', sub: 'schedulable', layer: 'compute' });
    VX.dg.node(svg, { id: 'stalled', x: 690, y: 30, w: 320, h: 140, container: true, tag: 'active and stalled', label: 'In flight', layer: 'control' });
    VX.dg.text(svg, 702, 84, 'picked: until decode resumes it', { cls: 'dg-sub' });
    VX.dg.text(svg, 702, 104, 'branch or SYS: until the ALU resolves it', { cls: 'dg-sub' });
    VX.dg.text(svg, 702, 124, 'warp-control op: until warp_ctl_in', { cls: 'dg-sub' });
    VX.dg.text(svg, 702, 144, 'BAR: until the barrier fills', { cls: 'dg-sub' });
    VX.dg.edge(svg, { id: 'l1', from: [200, 92], to: [370, 92], label: '1  activate_warp / wspawn', labelAt: [285, 78] });
    VX.dg.edge(svg, { id: 'l2', from: [540, 78], to: [690, 78], label: '2  pick', labelAt: [615, 64] });
    VX.dg.edge(svg, { id: 'l3', from: [690, 108], to: [540, 108], kind: 'ctrl', label: '3  resume', labelAt: [615, 122] });
    VX.dg.edge(svg, { id: 'l4', from: [850, 170], via: [[850, 232], [115, 232]], to: [115, 124], kind: 'ctrl', label: '4  TMC with an empty mask: retire', labelAt: [480, 222] });
    return svg;
  }

  function lifecycleSection() {
    return [
      VX.dg.wrap(lifecycleDiagram(), 'A warp is always in one of three states. "In flight" is the same bit (`stalled_warps_`) whatever it is waiting for.'),
      VX.table({
        compact: true,
        columns: [
          { key: 'n', label: '#', num: true },
          { key: 'title', label: 'Transition', render: (r) => [h('b', null, r.title), h('div', { class: 'small muted' }, r.from + ' → ' + r.to)] },
          { key: 'what', label: 'What happens', render: (r) => rb(r.what) },
          { key: 'refs', label: 'Code', render: (r) => VX.refs(r.refs) },
        ],
        rows: D.lifecycle,
      }),
      rb([
        '**Barriers.** A blocking `BAR` first waits until the LSU has drained, then calls `BarrierUnit::arrive`, which counts arrivals and records the waiting warps. When the count reaches the barrier\'s warp count the unit flips the barrier\'s phase bit and sends every waiting warp id on `unlock_out`; `Core::commit` turns each one into a `resume`. A barrier id with bit 31 set is global: the arrival goes, through the cluster, to the device-level global barrier unit (see the [hierarchy page](#/hierarchy)) instead, once every active warp of the core has arrived.',
        '**Retirement.** Every kernel warp ends with `wsync` then `tmc x0`, so it first waits for its own earlier instructions to retire and then disables all its threads. The CTA dispatcher sees the warp leave and, after the CTA\'s last warp, frees its warp slots and local-memory slot. What the launch path does with that, and why the KMU is never told, is on the [launch page](#/launch).',
      ].join('\n\n')),
      VX.refs(['sim/simx/sfu_unit.cpp:531|BAR drains the LSU first', 'sim/simx/barrier_unit.cpp:101|count reached', 'sim/simx/barrier_unit.cpp:112|phase flip', 'sim/simx/barrier_unit.cpp:107|release waiting warps', 'sim/simx/barrier_unit.cpp:71|global barrier bit', 'sw/kernel/src/vx_start.S:132|wsync then tmc x0']),
      VX.callout({ kind: 'chiplet', title: 'What a chiplet study can and cannot see here', body: 'The warp slot is the resource a chiplet\'s launch buffer feeds. With the default CTA of 4 warps on a core of 4 warps, one CTA fills the core, so any gap in CTA delivery idles it; one-warp CTAs are the sensitivity point of decision D6 in {{project/docs/engineering_decisions.md}}. The slot is freed three cycles after the last warp retires ({{sim/simx/cta_dispatcher.cpp:278|retiring_}}). The pipeline itself is unchanged by the study.' }),
    ];
  }

  // ------------------------------------------------------------------------------------------------
  // docs vs code
  // ------------------------------------------------------------------------------------------------
  function docDiffTable() {
    return VX.table({
      compact: true,
      columns: [
        { key: 'topic', label: 'Topic', render: (r) => h('b', null, r.topic) },
        { key: 'doc', label: 'The docs say', render: (r) => rich(r.doc) },
        { key: 'code', label: 'The code does', render: (r) => rich(r.code) },
        { key: 'refs', label: 'Evidence', render: (r) => VX.refs(r.refs) },
      ],
      rows: D.docDiffs,
    });
  }

  // ------------------------------------------------------------------------------------------------
  VX.pages.register({
    id: 'pipeline', title: 'Core pipeline & SIMT', group: 'execution', order: 40, layer: 'compute',
    summary: 'The per-core SimX pipeline stage by stage, and SIMT divergence through the IPDOM stack.',
    render(root, ctx) {
      ensureStyle();
      root.append(
        VX.pageHead({
          kicker: 'Execution',
          title: 'Core pipeline & SIMT',
          lede: 'Inside one core, a [[warp]] is picked by the [[scheduler]], fetched, decoded, held in an [[ibuffer]], issued past the [[scoreboard]], executed by a [[func-unit]] and committed. This page follows an instruction through those stages in the SimX code, then shows how [[simt]] divergence is handled with [[split]], [[join]] and the [[ipdom]] stack.',
        }),

        VX.section({ id: 'pipeline', title: 'The pipeline, stage by stage', intro: 'The stage order below comes from `Core::Impl`\'s constructor and `tick()` in `core.cpp`, and from each unit\'s own code, not from the docs. Where they disagree, the table at the end of this section says so.' },
          diagramSection(),
          VX.callout({ kind: 'rtl', body: 'The RTL has one module per stage in {{hw/rtl/core/}} (`VX_fetch`, `VX_decode`, `VX_ibuffer`, `VX_scoreboard`, `VX_operands`, `VX_dispatcher`, `VX_commit`, wired by {{hw/rtl/core/VX_core.sv}}). Click a stage to see its file.' }),
          h('h3', null, 'Where the docs and the code differ'),
          docDiffTable()),

        VX.section({ id: 'journey', title: 'An instruction\'s journey', intro: 'One `instr_trace_t` goes through the whole pipeline. Pick an instruction type, then step through it: the box and arrows it occupies light up. Each step cites the lines that do the work.' },
          journeySection(ctx)),

        VX.section({ id: 'simt', title: 'SIMT and divergence', intro: 'A [[warp]] has one PC and a [[tmask]]. When threads disagree on a branch, Vortex narrows the mask with [[split]], runs one side, then the other, and restores the mask at [[join]]. The state that makes this work is the per-warp [[ipdom]] stack. The demo below is a functional re-implementation of `WctlUnit::process` (rule set in `data/pipeline.js`); it has no timing.' },
          divergenceSection()),

        VX.section({ id: 'isa', title: 'ISA extensions', intro: 'Vortex adds a handful of instructions in the RISC-V custom-0 opcode space (`0x0B`, `Opcode::EXT1` in the decoder). Kernels reach them through the wrappers in `vx_intrinsics.h`. Most are warp-control ops executed by [[wctl]] inside the [[sfu]]; VOTE and SHFL run in the ALU.' },
          VX.refs(['sw/kernel/include/vx_intrinsics.h:34|RISCV_CUSTOM0', 'sim/simx/instr.h:46|Opcode::EXT1', 'sim/simx/decode.cpp:945|EXT1 decode']),
          isaTable(),
          rb('Every warp-control op above is marked `wstall` by the decoder (except `BAR.ARRIVE`), so its warp stays suspended from decode until the SFU resolves it and sends `WarpCtl`. See {{sim/simx/decode.cpp:954}} to {{sim/simx/decode.cpp:1000}} and {{sim/simx/sfu_unit.cpp:567-571}}.')),

        VX.section({ id: 'partitioning', title: 'Partitioning by warp id', intro: 'A core can be built as several parallel pipelines. Every parallel structure owns the warps with a given residue of `wid`: **fetch slice** `wid mod FETCH_WIDTH`, **issue slice** `wid mod ISSUE_WIDTH`, and **block** `wid mod B` of each functional unit. SimX does not instantiate one object per slice; it keeps one object and indexes it, so the widths change timing, not structure.' },
          rb('Defaults come from `VX_config.toml`: `ISSUE_WIDTH = 2^clog2(up(NUM_WARPS / 16))`, `FETCH_WIDTH = ISSUE_WIDTH & -ISSUE_WIDTH`, `NUM_OPCS = up(NUM_WARPS / (4 * ISSUE_WIDTH))`, one SFU block, and one block per issue slice for ALU, FPU, LSU and TCU. Change them below. Sizing for the whole machine is on the [hierarchy page](#/hierarchy).'),
          VX.refs(['VX_config.toml:67|ISSUE_WIDTH', 'VX_config.toml:71|FETCH_WIDTH', 'VX_config.toml:73|NUM_OPCS', 'VX_config.toml:125|NUM_SFU_BLOCKS', 'sim/simx/core.cpp:514|fetch slice owns wid mod FW', 'sim/simx/core.cpp:778|issue slice: wid = w * IW + iw', 'sim/simx/operands.cpp:23|wid to OPC', 'sim/simx/dispatcher.cpp:82|slice to block', 'sim/simx/constants.h:153|static_asserts', 'docs/designs/core_partitioning.md:27|slicing by warp id']),
          partitionSection(),
          rb('The dispatcher maps slice `i` to block `i mod B` (input `batch * B + b` feeds block `b`) and grants the batches round-robin, so a block shared by several slices (the SFU by default) serves them in turn. A narrow unit (`NUM_*_LANES` below `SIMD_WIDTH`) takes a warp as several packets and a lane gather merges them at commit.')),

        VX.section({ id: 'lifecycle', title: 'Warp lifecycle', intro: 'A warp slot is activated by the [[cta-dispatcher]] (or by `wspawn`), runs until it disables its own threads, and is then free again.' },
          lifecycleSection()),
      );
    },
  });
})();
