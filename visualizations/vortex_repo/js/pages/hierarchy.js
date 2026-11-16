/* Hardware hierarchy: processor -> cluster -> socket -> core as SimX objects, driven by live config knobs.
   Owner: page B. Data, formulas and citations live in data/hierarchy.js (read its header for the rule set). */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const s = VX.s;
  const H = VX.data.hierarchy;
  const N = H.names;

  const CSS = `
.hier-checks { display: flex; flex-direction: column; gap: 6px; margin: 8px 0; }
.hier-check { display: flex; gap: 8px; align-items: flex-start; font-size: .88rem; padding: 6px 10px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface); }
.hier-check--bad { border-color: color-mix(in srgb, var(--bad) 45%, var(--border)); background: color-mix(in srgb, var(--bad) 7%, var(--surface)); }
.hier-check--warn { border-color: color-mix(in srgb, var(--warn) 45%, var(--border)); background: color-mix(in srgb, var(--warn) 7%, var(--surface)); }
.hier-check .pill { flex: none; margin-top: 2px; }
.hier-pinfo { font-size: .86rem; color: var(--text-2); margin: 6px 0 0; }
.hier-pinfo details { margin-top: 4px; }
.hier-pinfo summary { cursor: pointer; color: var(--text); }
.hier-ign { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 6px; }
.hier-ign code { white-space: nowrap; }
.hier-more { margin-top: 10px; border-top: 1px dashed var(--border); padding-top: 8px; }
.hier-more summary { cursor: pointer; font-weight: 600; font-size: .88rem; color: var(--text-2); }
.hier-more .ctrl-grid { margin-top: 10px; }
.hier-diagram .dg-node.hier-bypass > rect { stroke-dasharray: 5 3; fill: transparent; }
.hier-diagram .dg-node.hier-ghost > rect { stroke-dasharray: 3 4; fill: transparent; opacity: .75; }
.hier-diagram .dg-node.hier-ghost text { opacity: .8; }
.hier-diagram .dg-node.hier-more-tile > rect { stroke-dasharray: 4 3; fill: color-mix(in srgb, var(--k, var(--text-3)) 5%, var(--surface)); }
.hier-diagram .hier-stack { fill: var(--surface); stroke: var(--border-strong); stroke-dasharray: 3 3; }
.hier-diagram .dg-node rect.hier-cell { fill: var(--k, var(--text-3)); stroke: none; opacity: .6; pointer-events: none; }
.hier-diagram .hier-big { fill: var(--text); font: 700 15px var(--font); dominant-baseline: middle; pointer-events: none; }
.hier-detail { background: var(--surface); border: 1px solid var(--border); border-left: 4px solid var(--k, var(--c-compute)); border-radius: var(--radius); padding: 12px 16px; margin: 12px 0; }
.hier-detail-head { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.hier-detail-head h3 { margin: 0; font: 700 1.05rem var(--mono); overflow-wrap: anywhere; }
.hier-inst { display: inline-flex; gap: 6px; align-items: center; font-size: .8rem; color: var(--text-2); margin-left: auto; }
.hier-inst input { width: 4.2em; padding: 2px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--surface); color: var(--text); font: inherit; font-size: .82rem; }
.hier-cls { margin: 6px 0 2px; font-size: .9rem; }
.hier-dl { display: grid; grid-template-columns: 8.5em 1fr; gap: 8px 14px; margin: 10px 0 4px; font-size: .9rem; }
.hier-dl dt { color: var(--text-2); font-weight: 600; font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; padding-top: 2px; }
.hier-dl dd { margin: 0; min-width: 0; }
.hier-dl ul { margin: 0; padding-left: 1.1em; }
.hier-dl li { margin: 3px 0; }
.hier-see { margin-top: 8px; font-size: .88rem; display: flex; flex-wrap: wrap; gap: 4px 14px; }
@media (max-width: 640px) { .hier-dl { grid-template-columns: 1fr; gap: 2px; } .hier-dl dd { margin-bottom: 8px; } }
.hier-expr code { white-space: normal; }
.hier-val { font: 700 .95rem var(--mono); white-space: nowrap; }
.hier-note { color: var(--text-2); font-size: .82rem; margin-top: 2px; }
.hier-idrow { margin: 6px 0; }
.hier-idrow > .hier-idlabel { font-size: .8rem; color: var(--text-2); margin-bottom: 3px; }
.hier-idcells { display: flex; flex-wrap: wrap; gap: 3px; }
.hier-idsock { display: inline-flex; gap: 2px; padding: 2px; border-radius: 4px; background: var(--surface-2); }
.hier-idcell { width: 18px; height: 18px; padding: 0; border: 1px solid var(--border-strong); border-radius: 3px; background: color-mix(in srgb, var(--c-compute) 25%, var(--surface)); cursor: pointer; }
.hier-idcell:hover { border-color: var(--text-2); }
.hier-idcell.is-active { background: var(--c-compute); border-color: var(--c-compute); }
.hier-dec { display: grid; grid-template-columns: 11em 1fr; gap: 4px 12px; font-size: .9rem; margin-top: 10px; }
.hier-dec dt { color: var(--text-2); }
.hier-dec dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
@media (max-width: 640px) { .hier-dec { grid-template-columns: 1fr; gap: 0; } .hier-dec dd { margin-bottom: 6px; } }
.hier-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 900px) { .hier-two { grid-template-columns: minmax(0, 1fr); } }
.hier-badge-bad { color: var(--bad); font-weight: 600; }
`;

  // ---------------------------------------------------------------------------------------------
  // Tree drawing. Layout is computed from the knobs; repeated boxes collapse to a "x N more" tile.
  // ---------------------------------------------------------------------------------------------
  const TW = 62, TG = 6, TILE_H = 88, SOCK_H = 174, HDR = 56, CL_H = 304, MORE_W = 110, Y0 = 140;

  const socketWidth = (ss) => Math.max(150, Math.min(ss, 5) * (TW + TG) + 14);

  function text(parent, x, y, str, cls, anchor) {
    const t = s('text', { x, y, class: cls || 'dg-sub', 'text-anchor': anchor || 'start' }, str);
    parent.appendChild(t);
    return t;
  }

  function drawTree(m, onSelect) {
    const cfg = m.cfg, d = m.d, sel = m.sel;
    const nCl = cfg.clusters;
    const y3 = Y0 + CL_H + 56;
    const heightU = y3 + 52 + 18;
    const svg = VX.dg.svg({ width: 1000, height: heightU, label: 'Object tree for the current configuration', minWidth: 760 });
    const drawn = new Set();
    const moreTiles = []; // {id, kind, c, s, from, to}
    const pick = (o) => () => onSelect(o);
    const N_ = (o) => { drawn.add(o.id); return VX.dg.node(svg, o); };

    N_({ id: 'processor', x: 1, y: 1, w: 998, h: heightU - 2, container: true, tag: 'Processor · ProcessorImpl', layer: 'compute', onClick: pick({ kind: 'processor' }),
      title: 'ProcessorImpl: the top of the tree' });

    // processor-level boxes
    N_({ id: 'kmu', x: 20, y: 34, w: 200, h: 56, tag: 'one per processor', label: 'kmu', sub: d.total + ' launch lanes', layer: 'control',
      chiplet: { role: 'coordinator', text: 'coordinator' }, onClick: pick({ kind: 'kmu' }), title: 'Kmu::Create("kmu", total_cores)' });
    if (d.hasGbar) {
      N_({ id: 'gbar', x: 240, y: 34, w: 200, h: 56, tag: 'clusters > 1', label: 'gbar', sub: 'GbarUnit', layer: 'compute', onClick: pick({ kind: 'gbar' }) });
    } else {
      N_({ id: 'gbar', x: 240, y: 34, w: 200, h: 56, label: 'no gbar', sub: 'created only if clusters > 1', layer: 'compute', cls: 'hier-ghost', onClick: pick({ kind: 'gbar' }) });
    }

    // cluster slots
    let slots;
    if (nCl === 1) slots = [{ x: 20, w: 960, c: 0 }];
    else if (nCl === 2) slots = [{ x: 20, w: 470, c: 0 }, { x: 510, w: 470, c: 1 }];
    else slots = [{ x: 20, w: 580, c: 0 }, { x: 620, w: 340, stack: true }];

    const l2Y = Y0 + HDR + SOCK_H + 22;
    const edges = [];

    function drawCore(x, y, c, si, k) {
      const gid = N.gid(cfg, d, c, si, k);
      const name = N.core(c, si, k);
      const g = N_({ id: name, x, y, w: TW, h: TILE_H, layer: 'compute', onClick: pick({ kind: 'core', c, s: si, k }), title: name + '  (global id ' + gid + ')' });
      text(g, x + TW / 2, y + 14, 'id ' + gid, 'dg-label', 'middle');
      text(g, x + TW / 2, y + 28, 'core' + k, 'dg-sub', 'middle');
      const rows = Math.min(cfg.warps, 6), cols = Math.min(cfg.threads, 8);
      const gw = cols * 7 - 1;
      const gx = x + (TW - gw) / 2;
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) g.appendChild(s('rect', { x: gx + q * 7, y: y + 37 + r * 6, width: 6, height: 5, rx: 1, class: 'hier-cell' }));
      }
      text(g, x + TW / 2, y + 80, cfg.warps + 'w×' + cfg.threads + 't', 'dg-sub', 'middle');
    }

    function drawMoreCores(x, y, c, si, from) {
      const to = cfg.socket - 1;
      const id = 'more-cores-' + c + '-' + si;
      moreTiles.push({ id, kind: 'core', c, s: si, from, to });
      const g = N_({ id, x, y, w: TW, h: TILE_H, layer: 'compute', cls: 'hier-more-tile', onClick: pick({ kind: 'core', c, s: si, k: from }),
        title: (to - from + 1) + ' more cores in ' + N.socket(c, si) });
      text(g, x + TW / 2, y + 22, '×' + (to - from + 1), 'dg-label', 'middle');
      text(g, x + TW / 2, y + 40, 'more', 'dg-sub', 'middle');
      text(g, x + TW / 2, y + 56, 'ids', 'dg-sub', 'middle');
      text(g, x + TW / 2, y + 70, N.gid(cfg, d, c, si, from) + '–' + N.gid(cfg, d, c, si, to), 'dg-sub', 'middle');
    }

    function drawSocket(x, y, w, c, si) {
      const sn = N.socket(c, si);
      const g = N_({ id: sn, x, y, w, h: SOCK_H, container: true, tag: 'Socket', layer: 'compute', onClick: pick({ kind: 'socket', c, s: si }), title: sn + '  (Socket::id ' + N.socketId(d, c, si) + ')' });
      text(g, x + 10, y + 31, sn, 'dg-sub');
      const slotsN = Math.min(cfg.socket, 5);
      const shown = cfg.socket <= 5 ? cfg.socket : 4;
      const tilesW = slotsN * (TW + TG) - TG;
      const tx0 = x + (w - tilesW) / 2;
      for (let k = 0; k < shown; k++) drawCore(tx0 + k * (TW + TG), y + 40, c, si, k);
      if (cfg.socket > 5) drawMoreCores(tx0 + 4 * (TW + TG), y + 40, c, si, 4);
      const bw = (w - 26) / 2;
      N_({ id: N.icache(c, si), x: x + 10, y: y + 136, w: bw, h: 30, label: d.nI ? 'I$ ×' + d.nI : 'I$ off', layer: 'memory', cls: d.nI ? null : 'hier-bypass',
        onClick: pick({ kind: 'l1i', c, s: si }), title: N.icache(c, si) + (d.nI ? ': ' + d.nI + ' cache unit(s)' : ': disabled, one bypass cache') });
      N_({ id: N.dcache(c, si), x: x + 16 + bw, y: y + 136, w: bw, h: 30, label: d.nD ? 'D$ ×' + d.nD : 'D$ off', layer: 'memory', cls: d.nD ? null : 'hier-bypass',
        onClick: pick({ kind: 'l1d', c, s: si }), title: N.dcache(c, si) + (d.nD ? ': ' + d.nD + ' cache unit(s)' : ': disabled, one bypass cache') });
    }

    function drawMoreSockets(x, y, w, c, from) {
      const to = d.NS - 1;
      const id = 'more-sockets-' + c;
      moreTiles.push({ id, kind: 'socket', c, from, to });
      const g = N_({ id, x, y, w, h: SOCK_H, layer: 'compute', cls: 'hier-more-tile', onClick: pick({ kind: 'socket', c, s: from }), title: (to - from + 1) + ' more sockets in ' + N.cluster(c) });
      text(g, x + w / 2, y + 62, '×' + (to - from + 1), 'hier-big', 'middle');
      text(g, x + w / 2, y + 84, 'more sockets', 'dg-sub', 'middle');
      text(g, x + w / 2, y + 102, 'socket' + from + '–' + to, 'dg-sub', 'middle');
      text(g, x + w / 2, y + 120, 'ids ' + N.gid(cfg, d, c, from, 0) + '–' + N.gid(cfg, d, c, to, cfg.socket - 1), 'dg-sub', 'middle');
    }

    function drawCluster(x, w, c) {
      const cn = N.cluster(c);
      N_({ id: cn, x, y: Y0, w, h: CL_H, container: true, tag: 'Cluster', label: cn, sub: 'core ids ' + (c * d.cpc) + '–' + ((c + 1) * d.cpc - 1), layer: 'compute',
        chiplet: { role: 'compute-chiplet', text: 'compute chiplet ' + c }, onClick: pick({ kind: 'cluster', c }), title: cn });
      const sw = socketWidth(cfg.socket);
      const innerX = x + 10, innerW = w - 20;
      let kshow = d.NS;
      if (d.NS * (sw + 10) - 10 > innerW) kshow = Math.max(1, Math.floor((innerW - 10 - MORE_W) / (sw + 10)));
      let px = innerX;
      for (let i = 0; i < Math.min(kshow, d.NS); i++) {
        drawSocket(px, Y0 + HDR, sw, c, i);
        const cx = px + sw / 2;
        edges.push({ from: [cx, Y0 + HDR + SOCK_H], to: [cx, l2Y], label: (i === 0 && cfg.l2link > 0) ? 'l2link +' + cfg.l2link : null, labelAt: [cx + 6, l2Y - 11], labelAnchor: 'start' });
        px += sw + 10;
      }
      if (d.NS > kshow) {
        drawMoreSockets(px, Y0 + HDR, MORE_W, c, kshow);
        edges.push({ from: [px + MORE_W / 2, Y0 + HDR + SOCK_H], to: [px + MORE_W / 2, l2Y] });
      }
      N_({ id: N.l2(c), x: x + 10, y: l2Y, w: w - 20, h: 40, tag: cfg.l2 ? 'L2 · per cluster · ' + d.l2Banks + ' banks' : 'L2 pass-through', label: N.l2(c), layer: 'memory',
        cls: cfg.l2 ? null : 'hier-bypass', onClick: pick({ kind: 'l2', c }), title: N.l2(c) + (cfg.l2 ? '' : ' (disabled: bypass)') });
    }

    function drawStack(x, w) {
      for (const off of [16, 8]) svg.appendChild(s('rect', { x: x + off, y: Y0 + off, width: w, height: CL_H, rx: 7, class: 'hier-stack' }));
      const first = 1, last = nCl - 1;
      const g = N_({ id: 'cluster-stack', x, y: Y0, w, h: CL_H, container: true, tag: 'Cluster × ' + (nCl - 1), label: N.cluster(first) + ' … ' + N.cluster(last),
        sub: 'core ids ' + d.cpc + '–' + (d.total - 1), layer: 'compute', chiplet: { role: 'compute-chiplet', text: 'compute chiplets 1–' + last },
        onClick: pick({ kind: 'cluster', c: 1 }), title: (nCl - 1) + ' more clusters, same structure as cluster0' });
      moreTiles.push({ id: 'cluster-stack', kind: 'cluster', from: 1, to: last });
      const lines = ['Same structure as ' + N.cluster(0) + ':', d.NS + ' socket' + (d.NS > 1 ? 's' : '') + ' × ' + cfg.socket + ' core' + (cfg.socket > 1 ? 's' : ''),
        'L2: ' + (cfg.l2 ? 'enabled' : 'pass-through') + ', one per cluster', d.cpc + ' launch lanes each', 'Click to inspect ' + N.cluster(1)];
      lines.forEach((t, i) => text(g, x + 14, Y0 + 90 + i * 24, t, 'dg-sub'));
    }

    slots.forEach((sl) => (sl.stack ? drawStack(sl.x, sl.w) : drawCluster(sl.x, sl.w, sl.c)));

    // L3 and DRAM
    N_({ id: 'l3', x: 300, y: y3, w: 300, h: 52, tag: cfg.l3 ? 'L3 · shared · ' + d.l3Banks + ' banks' : 'L3 pass-through', label: 'l3cache', sub: d.l3Inputs + ' inputs → ' + d.l3Ports + ' mem ports',
      layer: 'memory', cls: cfg.l3 ? null : 'hier-bypass', chiplet: { role: 'base-die', text: 'base die' }, onClick: pick({ kind: 'l3' }) });
    N_({ id: 'dram', x: 680, y: y3, w: 300, h: 52, tag: 'memory model', label: 'dram', sub: d.l3Ports + ' port' + (d.l3Ports > 1 ? 's' : '') + ' (Memory)', layer: 'memory',
      chiplet: { role: 'base-die' }, onClick: pick({ kind: 'dram' }) });

    // edges (after the boxes, so heads stay visible)
    slots.forEach((sl, idx) => {
      const tx = sl.x + 70;
      const E = { id: 'e-kmu-' + idx, from: [120, 90], via: [[120, 112], [tx, 112]], to: [tx, Y0], kind: 'ctrl' };
      if (idx === 0) {
        E.label = 'kmu-lane ×' + d.cpc + ' per cluster';
        E.labelAt = [150, 102]; E.labelAnchor = 'start';
        E.chiplet = { role: 'control-link', text: 'control link' }; E.chipletAt = [tx + 86, 131];
      } else E.chiplet = { role: 'control-link' };
      VX.dg.edge(svg, E);
      if (d.hasGbar) VX.dg.edge(svg, { id: 'e-gbar-' + idx, from: [340, 90], via: [[340, 124], [sl.x + 190, 124]], to: [sl.x + 190, Y0], kind: 'ctrl' });
      const xc = sl.stack ? sl.x + sl.w / 2 : sl.x + sl.w / 2;
      const busY = Y0 + CL_H + 26;
      const t3 = slots.length === 1 ? 450 : (idx === 0 ? 370 : 530);
      const startY = sl.stack ? Y0 + CL_H : l2Y + 40;
      const e = { id: 'e-data-' + idx, from: [xc, startY], via: [[xc, busY], [t3, busY]], to: [t3, y3], chiplet: { role: 'data-link' } };
      if (idx === 0) { e.label = 'L2 → L3 · ' + d.l2Ports + ' port' + (d.l2Ports > 1 ? 's' : '') + ' per cluster'; e.labelAt = [xc + 8, Y0 + CL_H + 14]; e.labelAnchor = 'start'; e.chiplet = { role: 'data-link', text: 'data link' }; e.chipletAt = [xc + 8, busY + 13]; }
      VX.dg.edge(svg, e);
    });
    edges.forEach((e, i) => VX.dg.edge(svg, Object.assign({ id: 'e-sock-' + i }, e)));
    VX.dg.edge(svg, { id: 'e-l3-dram', from: [600, y3 + 26], to: [680, y3 + 26] });

    // selection highlight
    const ids = [];
    const nid = nodeIdOf(sel, cfg, d);
    if (nid && drawn.has(nid)) ids.push(nid);
    else {
      const cov = moreTiles.find((t) => covers(t, sel, cfg));
      if (cov) ids.push(cov.id);
    }
    VX.dg.setActive(svg, ids);
    return svg;
  }

  function nodeIdOf(sel, cfg, d) {
    switch (sel.kind) {
      case 'processor': return 'processor';
      case 'kmu': case 'gbar': case 'l3': case 'dram': return sel.kind;
      case 'cluster': return N.cluster(sel.c);
      case 'l2': return N.l2(sel.c);
      case 'socket': return N.socket(sel.c, sel.s);
      case 'l1i': return N.icache(sel.c, sel.s);
      case 'l1d': return N.dcache(sel.c, sel.s);
      case 'core': return N.core(sel.c, sel.s, sel.k);
      default: return null;
    }
  }

  // Does a collapsed "more" tile stand in for the selected (undrawn) object?
  function covers(t, sel, cfg) {
    if (t.kind === 'cluster') return sel.c >= t.from && sel.c <= t.to;
    if (sel.c !== t.c) return false;
    if (t.kind === 'socket') return ['socket', 'l1i', 'l1d', 'core'].includes(sel.kind) && sel.s >= t.from && sel.s <= t.to;
    if (t.kind === 'core') return sel.kind === 'core' && sel.s === t.s && sel.k >= t.from && sel.k <= t.to;
    return false;
  }

  // ---------------------------------------------------------------------------------------------
  // Page
  // ---------------------------------------------------------------------------------------------
  VX.pages.register({
    id: 'hierarchy', title: 'Hardware hierarchy', group: 'structure', order: 20, layer: 'compute',
    summary: 'Processor → Cluster → Socket → Core as SimX objects, driven by live config sliders.',
    render(root, ctx) {
      root.append(h('style', null, CSS));

      // ---- state ----
      const clone = (o) => Object.assign({}, o);
      const state = {
        cfg: clone(H.baseline), pins: {}, honor: true, base: 'baseline', loaded: clone(H.baseline), profile: null,
        sel: { kind: 'core', c: 0, s: 0, k: 0 },
      };
      const view = { cfg: null, d: null };
      const effCfg = () => Object.assign({}, state.cfg, { pins: state.honor ? state.pins : {} });
      const KNOBS = ['clusters', 'cores', 'socket', 'warps', 'threads', 'l2', 'l3', 'icache', 'dcache', 'l1link', 'l2link', 'kmulink', 'credits', 'xlen', 'membanks'];
      const KNOB_NAME = { clusters: 'NUM_CLUSTERS', cores: 'NUM_CORES', socket: 'SOCKET_SIZE', warps: 'NUM_WARPS', threads: 'NUM_THREADS', l2: 'L2_ENABLE', l3: 'L3_ENABLE',
        icache: 'ICACHE_ENABLE', dcache: 'DCACHE_ENABLE', l1link: 'L1_LINK_LATENCY', l2link: 'L2_LINK_LATENCY', kmulink: 'KMU_LINK_LATENCY', credits: 'KMU_LAUNCH_CREDITS',
        xlen: 'XLEN', membanks: 'PLATFORM_MEMORY_NUM_BANKS' };

      // ---- controls ----
      const knob = (key) => (v) => { state.cfg[key] = v; update(); };
      const numKnob = (key, min) => (v) => { if (Number.isInteger(v) && v >= min) { state.cfg[key] = v; update(); } };
      const fill = (el, ...children) => { VX.clear(el); el.appendChild(VX.frag(...children)); return el; };
      const profileOptions = [
        { value: 'custom', label: 'Custom (edited)' },
        { value: 'baseline', label: 'Study baseline: 2 clusters × 4 cores, L2 + L3' },
        { value: 'defaults', label: 'VX_config.toml defaults (1 core, no L2/L3)' },
      ].concat(Object.keys(H.profiles).map((id) => {
        const p = H.profiles[id];
        return { value: id, label: id + ': ' + (p.k.clusters || 1) + ' × ' + (p.k.cores || 1) + ' cores, ' + p.k.warps + 'w × ' + p.k.threads + 't' };
      }));
      const ctl = {
        profile: VX.ui.select({ label: 'Hardware profile', options: profileOptions, value: 'baseline', onChange: (v) => loadPreset(v),
          hint: 'Loads `profiles/*.json` the way `configure` does: its values over the toml defaults.' }),
        clusters: VX.ui.slider({ label: '`NUM_CLUSTERS`', min: 1, max: 8, value: state.cfg.clusters, hint: 'clusters (chiplets in the study)', onInput: knob('clusters') }),
        cores: VX.ui.slider({ label: '`NUM_CORES` per cluster', min: 1, max: 132, value: state.cfg.cores, hint: 'cores in each cluster, not in total', onInput: knob('cores') }),
        socket: VX.ui.slider({ label: '`SOCKET_SIZE`', values: [1, 2, 4, 8, 16, 32], value: state.cfg.socket, hint: 'cores that share the L1s', onInput: knob('socket') }),
        warps: VX.ui.slider({ label: '`NUM_WARPS`', min: 1, max: 64, value: state.cfg.warps, hint: 'warps per core (SimX limit 64)', onInput: knob('warps') }),
        threads: VX.ui.slider({ label: '`NUM_THREADS`', min: 1, max: 64, value: state.cfg.threads, hint: 'threads per warp', onInput: knob('threads') }),
        l2: VX.ui.toggle({ label: '`L2_ENABLE`', value: state.cfg.l2, onChange: knob('l2') }),
        l3: VX.ui.toggle({ label: '`L3_ENABLE`', value: state.cfg.l3, onChange: knob('l3') }),
        icache: VX.ui.toggle({ label: '`ICACHE_ENABLE`', value: state.cfg.icache, onChange: knob('icache') }),
        dcache: VX.ui.toggle({ label: '`DCACHE_ENABLE`', value: state.cfg.dcache, onChange: knob('dcache') }),
        l1link: VX.ui.number({ label: '`L1_LINK_LATENCY`', value: state.cfg.l1link, min: 0, hint: 'cycles each way, core to D$', onChange: numKnob('l1link', 0) }),
        l2link: VX.ui.number({ label: '`L2_LINK_LATENCY`', value: state.cfg.l2link, min: 0, hint: 'cycles each way, socket to L2', onChange: numKnob('l2link', 0) }),
        kmulink: VX.ui.number({ label: '`KMU_LINK_LATENCY`', value: state.cfg.kmulink, min: 1, hint: 'cycles each way, KMU to core (1 = stock)', onChange: numKnob('kmulink', 1) }),
        credits: VX.ui.number({ label: '`KMU_LAUNCH_CREDITS`', value: state.cfg.credits, min: 1, hint: 'launch buffer depth per core', onChange: numKnob('credits', 1) }),
        xlen: VX.ui.select({ label: '`XLEN`', options: ['32', '64'], value: String(state.cfg.xlen), hint: 'a build axis; sizes the D$ word', onChange: (v) => { state.cfg.xlen = +v; update(); } }),
        membanks: VX.ui.number({ label: '`PLATFORM_MEMORY_NUM_BANKS`', value: state.cfg.membanks, min: 1, hint: 'caps every level\'s memory ports', onChange: numKnob('membanks', 1) }),
        honor: VX.ui.toggle({ label: 'Honor the profile\'s pins', value: true, hint: '(literal overrides of ISSUE_WIDTH, cache banks, lanes, LMEM)', onChange: (v) => { state.honor = v; update(); } }),
      };
      // number boxes also apply while typing, ignoring values below their minimum
      [['l1link', 0], ['l2link', 0], ['kmulink', 1], ['credits', 1], ['membanks', 1]].forEach(([k, min]) => ctl[k].input.addEventListener('input', () => {
        const v = ctl[k].get(); if (Number.isInteger(v) && v >= min) { state.cfg[k] = v; update(); }
      }));

      function syncControls() {
        ['clusters', 'cores', 'socket', 'warps', 'threads', 'l2', 'l3', 'icache', 'dcache', 'l1link', 'l2link', 'kmulink', 'credits', 'membanks'].forEach((k) => ctl[k].set(state.cfg[k]));
        ctl.xlen.set(String(state.cfg.xlen));
      }

      function loadPreset(id) {
        if (id === 'custom') return;
        state.pins = {}; state.profile = null;
        if (id === 'defaults') state.cfg = clone(H.defaults);
        else if (id === 'baseline') state.cfg = clone(H.baseline);
        else {
          const p = H.profiles[id];
          state.cfg = Object.assign(clone(H.defaults), p.k);
          if (p.xlen) state.cfg.xlen = p.xlen;
          state.pins = clone(p.pins);
          state.profile = p;
        }
        state.base = id; state.loaded = clone(state.cfg);
        syncControls();
        update();
      }

      const profileInfo = h('div', { class: 'hier-pinfo' });
      const checksEl = h('div', { class: 'hier-checks' });
      const metrics = VX.ui.metrics([
        { id: 'cores', label: 'Total cores' }, { id: 'ns', label: 'Sockets / cluster' }, { id: 'thr', label: 'HW threads' },
        { id: 'l1', label: 'L1 I$ / D$ per socket' }, { id: 'iw', label: 'ISSUE_WIDTH' }, { id: 'lanes', label: 'KMU lanes' },
      ]);

      const panel = VX.ui.panel('Configuration', [ctl.profile, ctl.clusters, ctl.cores, ctl.socket, ctl.warps, ctl.threads, ctl.l2, ctl.l3, ctl.icache, ctl.dcache],
        h('div', null, profileInfo,
          h('details', { class: 'hier-more' }, h('summary', null, 'More knobs: link latencies, launch credits, XLEN, memory banks, profile pins'),
            h('div', { class: 'ctrl-grid' }, [ctl.l1link, ctl.l2link, ctl.kmulink, ctl.credits, ctl.xlen, ctl.membanks, ctl.honor].map((c) => c.el)),
            h('div', { class: 'btn-row' }, VX.ui.button({ label: 'Reset to study baseline', onClick: () => { ctl.profile.set('baseline'); loadPreset('baseline'); } })))));

      // ---- diagram + detail ----
      const detailEl = h('div', { class: 'hier-detail', id: 'hier-detail', 'aria-live': 'polite' });
      const figure = VX.dg.wrap(VX.dg.svg({ width: 1000, height: 100, label: 'loading' }),
        'Every box is a SimObject. Numbers in core tiles are **global core ids**, which are also the KMU lane indices. Dashed arrows carry launch and credit messages, solid arrows carry memory requests. A dashed box is a level that is disabled but still created as a pass-through. Click any box.');
      figure.classList.add('hier-diagram');

      function onSelect(o) {
        state.sel = Object.assign({ c: 0, s: 0, k: 0 }, o);
        refreshTree();
        renderDetail();
        if (detailEl.getBoundingClientRect().top > window.innerHeight - 60) detailEl.scrollIntoView({ block: 'nearest' });
      }

      function clampSel() {
        const sel = state.sel, d = view.d, cfg = view.cfg;
        sel.c = VX.clamp(sel.c || 0, 0, cfg.clusters - 1);
        sel.s = VX.clamp(sel.s || 0, 0, d.NS - 1);
        sel.k = VX.clamp(sel.k || 0, 0, cfg.socket - 1);
      }

      function refreshTree() {
        const svg = drawTree({ cfg: view.cfg, d: view.d, sel: state.sel }, onSelect);
        const old = figure.querySelector('svg.diagram');
        figure.replaceChild(svg, old);
      }

      function instanceBox(kind) {
        const cfg = view.cfg, d = view.d, sel = state.sel;
        const fields = [];
        const mk = (label, key, max) => {
          const inp = h('input', { type: 'number', min: 0, max, value: sel[key], 'aria-label': label });
          inp.addEventListener('input', () => {
            const v = Math.floor(+inp.value);
            if (!(v >= 0 && v <= max)) return;
            sel[key] = v; refreshTree(); renderDetail(inp);
          });
          return h('label', null, label + ' ', inp);
        };
        if (['cluster', 'l2', 'socket', 'l1i', 'l1d', 'core'].includes(kind) && cfg.clusters > 1) fields.push(mk('cluster', 'c', cfg.clusters - 1));
        if (['socket', 'l1i', 'l1d', 'core'].includes(kind) && d.NS > 1) fields.push(mk('socket', 's', d.NS - 1));
        if (kind === 'core' && cfg.socket > 1) fields.push(mk('core', 'k', cfg.socket - 1));
        return fields.length ? h('span', { class: 'hier-inst' }, 'instance', fields) : null;
      }

      function renderDetail(keepFocus) {
        clampSel();
        const sel = state.sel;
        const info = H.detail(sel.kind, { cfg: view.cfg, d: view.d, c: sel.c, s: sel.s, k: sel.k });
        if (!info) return;
        const focusKey = keepFocus && keepFocus.getAttribute('aria-label');
        detailEl.setAttribute('data-layer', info.layer);
        fill(detailEl,
          h('div', { class: 'hier-detail-head' }, VX.pill(info.title, info.layer), h('h3', null, info.name), instanceBox(sel.kind)),
          h('div', { class: 'hier-cls' }, VX.rich('**SimX:** ' + info.cls)),
          info.blurb ? h('div', null, VX.richBlock(info.blurb)) : null,
          h('dl', { class: 'hier-dl' }, info.fields.map((f) => [h('dt', null, f.k),
            h('dd', null, Array.isArray(f.v) ? h('ul', null, f.v.map((x) => h('li', null, VX.rich(x)))) : VX.richBlock(f.v))])),
          info.rtl && info.rtl.length ? h('div', { class: 'rtl-only refs' }, h('span', { class: 'small muted', style: { alignSelf: 'center' } }, 'RTL counterpart:'), info.rtl.map((r) => VX.ref(r))) : null,
          info.see && info.see.length ? h('div', { class: 'hier-see' }, info.see.map((x) => h('a', { href: x.href }, x.label + ' →'))) : null);
        if (focusKey) { const again = detailEl.querySelector('input[aria-label="' + focusKey + '"]'); if (again) { again.focus(); } }
      }

      // ---- derived numbers ----
      const valNodes = {};
      const rowTable = (group) => VX.table({
        compact: true,
        rows: H.rows.filter((r) => r.g === group),
        columns: [
          { key: 'label', label: 'Quantity', render: (r) => h('div', null, h('strong', null, r.label), r.note ? h('div', { class: 'hier-note' }, VX.rich(r.note)) : null) },
          { key: 'val', label: 'Now', num: true, render: (r) => { const n = h('span', { class: 'hier-val' }); valNodes[r.id] = n; return n; } },
          { key: 'expr', label: 'Expression', render: (r) => h('span', { class: 'hier-expr' }, h('code', null, r.expr)) },
          { key: 'refs', label: 'Source', render: (r) => VX.refs(r.refs) },
        ],
      });
      function updateDerived() {
        H.rows.forEach((r) => {
          const n = valNodes[r.id];
          if (!n) return;
          VX.clear(n).append(String(typeof r.val(view.d, view.cfg) === 'number' ? VX.fmt(r.val(view.d, view.cfg)) : r.val(view.d, view.cfg)));
          if (r.pin && view.d.pinned[r.pin]) n.append(' ', VX.pill('pinned', 'config'));
        });
      }

      // ---- levels table (live counts) ----
      const countNodes = [];
      const levelsTable = VX.table({
        compact: true,
        rows: H.levels,
        columns: [
          { key: 'level', label: 'Level', render: (r) => VX.pill(r.level, r.layer) },
          { key: 'cls', label: 'SimX class' },
          { key: 'owns', label: 'Owns' },
          { key: 'shared', label: 'Shared resource' },
          { key: 'knobs', label: 'Config knobs' },
          { key: 'rtl', label: 'RTL', render: (r) => h('span', { class: 'rtl-only' }, VX.ref(r.rtl)) },
          { key: 'now', label: 'At this configuration', render: (r) => { const n = h('span', { class: 'small' }); countNodes.push([n, r]); return n; } },
        ],
      });
      function updateCounts() { countNodes.forEach(([n, r]) => { n.textContent = r.count(view.cfg, view.d); }); }

      // ---- ids section: lane strip + decoder ----
      const idState = { gid: 5 };
      const idStrip = h('div');
      const decOut = h('dl', { class: 'hier-dec' });
      const decIn = VX.ui.number({ label: 'Global core id (= KMU lane index)', value: idState.gid, min: 0, hint: 'type an id or click a cell above', onChange: (v) => { idState.gid = v; renderDecoder(); } });
      decIn.input.addEventListener('input', () => { idState.gid = decIn.get(); renderDecoder(); });
      function renderStrip() {
        const cfg = view.cfg, d = view.d;
        VX.clear(idStrip);
        for (let c = 0; c < cfg.clusters; c++) {
          const row = h('div', { class: 'hier-idrow' }, h('div', { class: 'hier-idlabel' }, VX.rich('`' + N.cluster(c) + '`: ids ' + (c * d.cpc) + '–' + ((c + 1) * d.cpc - 1) + (d.cpc > 96 ? ' (' + d.cpc + ' cores, too many to draw)' : ''))));
          if (d.cpc <= 96) {
            const cells = h('div', { class: 'hier-idcells' });
            for (let si = 0; si < d.NS; si++) {
              const grp = h('span', { class: 'hier-idsock' });
              for (let k = 0; k < cfg.socket; k++) {
                const gid = N.gid(cfg, d, c, si, k);
                grp.appendChild(h('button', { type: 'button', class: ['hier-idcell', gid === idState.gid && 'is-active'], title: N.core(c, si, k) + ' · id ' + gid, 'aria-label': 'core id ' + gid,
                  onClick: () => { idState.gid = gid; decIn.set(gid); renderStrip(); renderDecoder(); } }));
              }
              cells.appendChild(grp);
            }
            row.appendChild(cells);
          }
          idStrip.appendChild(row);
        }
      }
      function renderDecoder() {
        const cfg = view.cfg, d = view.d;
        const r = H.decode(cfg, d, idState.gid);
        VX.clear(decOut);
        if (!r) {
          decOut.append(h('dt', null, 'Result'), h('dd', null, VX.rich('Out of range: this configuration has ' + d.total + ' cores, so ids run 0–' + (d.total - 1) + '.')));
          return;
        }
        const row = (k, v) => decOut.append(h('dt', null, k), h('dd', null, VX.rich(v)));
        row('Cluster', '`' + N.cluster(r.c) + '` = floor(' + idState.gid + ' / ' + d.cpc + ') {{sim/simx/processor.cpp:95}}');
        row('Index in the cluster', idState.gid + ' mod ' + d.cpc + ' = ' + r.local + ' {{sim/simx/processor.cpp:95}}');
        row('Socket', '`' + N.socket(r.c, r.s) + '` = floor(' + r.local + ' / ' + cfg.socket + '); its `Socket::id()` is ' + r.socketId + ' = ' + r.c + ' × ' + d.NS + ' + ' + r.s + ' {{sim/simx/cluster.cpp:705}} {{sim/simx/cluster.cpp:61}}');
        row('Core', '`' + r.name + '` = ' + r.local + ' mod ' + cfg.socket + ' = ' + r.k + ' {{sim/simx/cluster.cpp:706}} {{sim/simx/socket.cpp:328}}');
        row('KMU lane', '`kmu-lane' + idState.gid + '` and `kmu-credit' + idState.gid + '` {{sim/simx/processor.cpp:93}} {{sim/simx/processor.cpp:105}}');
        decOut.append(h('dt', null, 'Show it'), h('dd', null, VX.ui.button({ label: 'Select in the explorer', onClick: () => {
          onSelect({ kind: 'core', c: r.c, s: r.s, k: r.k });
          const f = document.getElementById('explorer'); if (f) f.scrollIntoView({ block: 'start' });
        } })));
        // keep the strip highlight in sync when typing
        idStrip.querySelectorAll('.hier-idcell').forEach((b) => b.classList.toggle('is-active', b.getAttribute('aria-label') === 'core id ' + idState.gid));
      }

      // ---- chiplet sizing (D5) ----
      const sizing = { total: 8, l2kb: 1024 };
      const sizingBody = h('div');
      const sizeCtl = [
        VX.ui.slider({ label: 'Total cores (all builds)', values: [4, 8, 16, 32, 64, 128], value: sizing.total, onInput: (v) => { sizing.total = v; renderSizing(); } }),
        VX.ui.slider({ label: 'Total L2 capacity (KB)', values: [128, 256, 512, 1024, 2048, 4096], value: sizing.l2kb, onInput: (v) => { sizing.l2kb = v; renderSizing(); } }),
      ];
      function renderSizing() {
        const rows = [];
        [1, 2, 4, 8, 16].forEach((C) => {
          if (C > sizing.total) return;
          const per = sizing.total / C;
          const cfg = Object.assign({}, state.cfg, { clusters: C, cores: per, l2: true, l3: true, pins: {} });
          const ok = per % state.cfg.socket === 0;
          const d = H.derive(cfg);
          rows.push({ C, per, ok, d, l2: sizing.l2kb / C });
        });
        VX.clear(sizingBody).append(VX.table({
          compact: true, rows,
          columns: [
            { key: 'b', label: 'Build', render: (r) => h('strong', null, r.C + ' × ' + r.per) },
            { key: 'l2', label: 'L2 per cluster', num: true, render: (r) => (r.l2 >= 1024 ? (r.l2 / 1024) + ' MB' : r.l2 + ' KB') },
            { key: 'l2r', label: 'L2 inputs', num: true, render: (r) => r.ok ? r.d.l2Inputs : 'n/a' },
            { key: 'l2b', label: 'L2 banks', num: true, render: (r) => r.ok ? r.d.l2Banks : 'n/a' },
            { key: 'l3b', label: 'L3 banks', num: true, render: (r) => r.ok ? r.d.l3Banks : 'n/a' },
            { key: 'lanes', label: 'KMU lanes', num: true, render: (r) => r.ok ? r.d.total : 'n/a' },
            { key: 'dl', label: 'Data-link ports', num: true, render: (r) => r.ok ? r.C * r.d.l2Ports : 'n/a' },
            { key: 'go', label: '', render: (r) => (r.ok ? VX.ui.button({ label: 'Load', onClick: () => {
              state.cfg.clusters = r.C; state.cfg.cores = r.per; state.cfg.l2 = true; state.cfg.l3 = true;
              syncControls(); update();
              const f = document.getElementById('explorer'); if (f) f.scrollIntoView({ block: 'start' });
            } }) : h('span', { class: 'hier-badge-bad small' }, 'cores per cluster not a multiple of SOCKET_SIZE')) },
          ],
        }));
      }

      // ---- the single update path ----
      function update() {
        const cfg = effCfg();
        const d = H.derive(cfg);
        view.cfg = cfg; view.d = d;
        clampSel();
        // status line under the profile select
        const edited = KNOBS.filter((k) => state.cfg[k] !== state.loaded[k]);
        ctl.profile.set(edited.length ? 'custom' : state.base);
        renderProfileInfo(edited);
        // checks
        fill(checksEl, H.checks(cfg, d).map((c) => h('div', { class: 'hier-check hier-check--' + c.lvl }, VX.pill(c.lvl === 'bad' ? 'build fails' : 'check', 'config'), h('div', null, VX.rich(c.text)))));
        // metrics
        metrics.set('cores', d.total); metrics.set('ns', d.NS); metrics.set('thr', d.threadsTotal);
        metrics.set('l1', d.nI + ' / ' + d.nD); metrics.set('iw', d.IW); metrics.set('lanes', d.total);
        refreshTree();
        renderDetail();
        updateDerived(); updateCounts(); renderStrip(); renderDecoder(); renderSizing();
      }

      function renderProfileInfo(edited) {
        const p = state.profile;
        const bits = [];
        if (state.base === 'baseline') bits.push(VX.rich('Study baseline: 2 chiplets × 4 cores with L2 and L3 on, the design point of the first sweep ({{project/docs/engineering_decisions.md:238}}). `SOCKET_SIZE` 2 is this page\'s choice, to show a shared L1.'));
        else if (state.base === 'defaults') bits.push(VX.rich('The `VX_config.toml` defaults: 1 cluster, 1 core, no L2 or L3 ({{VX_config.toml:4-6}}, {{VX_config.toml:16-17}}).'));
        else if (p) {
          bits.push(h('span', null, p.desc + ' '), VX.ref('profiles/' + p.chain[p.chain.length - 1] + '.json'));
          if (p.chain.length > 1) bits.push(h('div', null, 'Extends: ' + p.chain.slice(0, -1).reverse().join(' → ') + '.'));
          const pinKeys = Object.keys(p.pins);
          bits.push(h('div', null, VX.rich('Loaded: ' + Object.keys(p.k).length + ' modelled knob values' + (p.xlen ? ' and `XLEN` ' + p.xlen : '') + '. Pins on derived knobs: '
            + (pinKeys.length ? pinKeys.map((k) => '`' + k + '`=' + p.pins[k]).join(', ') : 'none') + (state.honor ? '' : ' (not applied: the pin toggle is off)') + '.')));
          bits.push(h('details', null, h('summary', null, 'Ignored: ' + p.ignored.length + ' other value' + (p.ignored.length === 1 ? '' : 's') + ' in this profile (not modelled here)'),
            h('div', { class: 'hier-ign' }, p.ignored.length ? p.ignored.map((k) => h('code', null, k)) : h('span', null, 'none'))));
        }
        if (edited && edited.length) bits.push(h('div', null, 'Edited since load: ' + edited.map((k) => KNOB_NAME[k]).join(', ') + '.'));
        fill(profileInfo, bits);
      }

      // ---- assemble the page ----
      root.append(
        VX.pageHead({
          kicker: 'Structure',
          title: 'Hardware hierarchy',
          lede: 'Vortex is a tree of [[processor]], [[cluster]], [[socket]] and [[core]] objects, and a handful of `VX_CFG_` knobs decide how many of each exist. Change the knobs and watch the SimX object tree, the global core ids and the derived numbers follow. In the CS254A study, one cluster is one compute chiplet.',
        }),

        VX.section({ id: 'explorer', title: 'Config to object tree',
          intro: 'The tree below is what `ProcessorImpl`\'s constructor builds for the knobs you set. **`NUM_CORES` counts cores per cluster**, so total cores = clusters × cores. Repeated boxes collapse into a "× N more" tile once they stop fitting.' },
          panel, checksEl, metrics.el, figure, detailEl,
          VX.legend([{ label: 'Launch control', layer: 'control' }, { label: 'Compute hierarchy', layer: 'compute' }, { label: 'Caches and memory', layer: 'memory' }]),
          VX.callout({ kind: 'simx', body: 'Every number on this page except the profile data comes from the formulas in {{VX_config.toml}} and {{sim/simx/constants.h}}, re-implemented in JavaScript and checked against the generated C++ headers for several configurations. Vendor profiles pin some expression knobs to literals; the pin toggle in "More knobs" applies or ignores them.' })),

        VX.section({ id: 'derived', title: 'Derived numbers',
          intro: 'These are not knobs. Each one is computed from the knobs by a toml expression or a `constexpr` in SimX, and they update with the sliders above. A **pinned** value comes from the loaded profile instead of its expression.' },
          h('h3', null, 'Structure'), rowTable('structure'),
          h('h3', null, 'Core slicing'), rowTable('core'),
          h('h3', null, 'Caches and memory ports'), rowTable('cache'),
          h('h3', null, 'Link buffers (objects created)'), rowTable('links'),
          VX.callout({ kind: 'note', body: 'Not modelled: virtual memory (`VM_ENABLE` is false by default) adds a page-walker client slot to the L2 or L3, and the graphics, texture and ray-tracing units add more slots and cache objects. The command processor\'s DMA slot is counted, because `CP_LLC_CLIENT` is 1 by default. Only the knobs on this page are loaded from a profile; the rest are listed as ignored.' })),

        VX.section({ id: 'ids', title: 'Global ids and object names',
          intro: 'The id inside an object is **global**; the number in its name is **local to its parent**. `cluster1-socket0-core0` can be core id 12 and `Socket::id()` 4. The KMU lanes follow the global core ids, so lane `i` drives the core whose id is `i`.' },
          h('div', { class: 'hier-two' },
            h('div', null,
              VX.richBlock('Each cell is one core, grouped by socket and cluster, in KMU lane order. Click one to decode it.'),
              idStrip),
            h('div', null, VX.ui.panel('Decode a core id', [decIn], decOut))),
          VX.richBlock('The mapping is built from four statements. The processor loops over lanes and finds the core with `get_core`; the cluster and socket constructors assign the ids.'),
          h('div', { class: 'hier-two' },
            VX.codeblock({ title: 'Lane i → core', ref: H.idCode.lane.ref, code: H.idCode.lane.code, start: H.idCode.lane.start, lang: 'cpp' }),
            VX.codeblock({ title: 'Cluster::get_core', ref: H.idCode.getcore.ref, code: H.idCode.getcore.code, start: H.idCode.getcore.start, lang: 'cpp' })),
          h('div', { class: 'hier-two' },
            VX.codeblock({ title: 'Socket id and name', ref: H.idCode.socket.ref, code: H.idCode.socket.code, start: H.idCode.socket.start, lang: 'cpp' }),
            VX.codeblock({ title: 'Core id and name', ref: H.idCode.core.ref, code: H.idCode.core.code, start: H.idCode.core.start, lang: 'cpp' }))),

        VX.section({ id: 'levels', title: 'What lives at each level',
          intro: 'One row per level. "Shared resource" is the thing that every object below the level contends for.' },
          levelsTable,
          VX.callout({ kind: 'rtl', body: 'The RTL has one module per level with the same shape ({{hw/rtl/Vortex.sv:16}}, {{hw/rtl/VX_cluster.sv:16}}, {{hw/rtl/VX_socket.sv:16}}, {{hw/rtl/core/VX_core.sv:20}}), and its instance names use the same strings, such as `kmu`, `l3cache` and `…-l2cache` ({{hw/rtl/Vortex.sv:106}}, {{hw/rtl/VX_cluster.sv:225}}).' })),

        VX.section({ id: 'build', title: 'How the tree is built',
          intro: 'Everything is created inside constructors, parent first only in the sense that a parent\'s constructor calls its children\'s `Create`. By the time `ProcessorImpl`\'s constructor loop returns from `Cluster::Create`, that cluster\'s whole subtree exists. The channels between levels are bound afterwards, by the level that owns both ends.' },
          VX.stepper({ title: 'Constructor chain', ctx, steps: H.buildSteps.map((st) => ({
            tag: st.tag, layer: st.layer, title: st.title, refs: st.refs,
            body: () => h('div', null, VX.richBlock(st.body), VX.codeblock({ ref: st.ref, code: st.code, start: st.start, lang: 'cpp' })),
          })) }).el,
          h('h3', null, 'Channels bound between levels'),
          VX.table({ compact: true, rows: H.channels, columns: [
            { key: 'from', label: 'From' }, { key: 'to', label: 'To' }, { key: 'how', label: 'Objects and ports' }, { key: 'when', label: 'When it exists' }, { key: 'at', label: 'Built at' },
          ] }),
          VX.richBlock('The `RegSlice` and `DelayBuffer` building blocks, and how a channel\'s send delay turns into latency, are explained on the [SimX engine](#/simx) page. The launch lanes are walked through on the [launch](#/launch) page.')),

        VX.section({ id: 'chiplet', title: 'Chiplet mapping and build sizing', cls: 'chiplet-only',
          intro: 'With the overlay on, the explorer\'s orange outlines mark where the coordinator-chiplet study cuts the tree. The cuts follow existing SimX objects; nothing in the hierarchy changes.' },
          VX.table({ compact: true, rows: H.chipletRows, columns: [
            { key: 'idea', label: 'Study concept' }, { key: 'box', label: 'In the diagram' }, { key: 'simx', label: 'SimX object today' }, { key: 'where', label: 'Where' },
          ] }),
          VX.callout({ kind: 'chiplet', title: 'Control link: per core, not per chiplet', body: 'Stock SimX gives every core its own lane and credit return, so a chiplet with 16 cores has 16 control lanes into it ({{sim/simx/processor.cpp:92-122}}). Latency and a bandwidth limit on each chiplet-to-L3 data link are planned work ({{project/docs/checkin.md:46}}).' }),
          h('h3', null, 'Same total cores and total L2 (decision D5)'),
          VX.richBlock('Decision D5 proposes that every build has the same total cores and the same total L2, with L2 and L3 on: C chiplets are C clusters of N/C cores, and each L2 is total/C ({{project/docs/engineering_decisions.md:157-172}}). It is marked "Proposed" ({{project/docs/engineering_decisions.md:17}}). L2 bank counts are derived from the number of requesters, so they differ between topologies; the table shows by how much. It uses the current `SOCKET_SIZE`, warps, threads and link settings above.'),
          VX.ui.panel('Build family', sizeCtl, sizingBody)),

        VX.section({ id: 'pitfalls', title: 'Things that trip people up' },
          VX.callout({ kind: 'warn', title: 'NUM_CORES is per cluster', body: '`ProcessorImpl` multiplies it by the cluster count ({{sim/simx/processor.cpp:51}}) and the RTL package says so in a comment ({{hw/rtl/VX_gpu_pkg.sv:1246}}). The `mi300x` profile is 8 clusters × 38 cores, one cluster per die ({{profiles/mi300x.json}}). Load it above.' }),
          VX.callout({ kind: 'warn', title: 'A disabled cache level still exists', body: 'With L2 or L3 off, SimX still creates the `Cache` and marks it bypass ({{sim/simx/cluster.cpp:87}}, {{sim/simx/processor.cpp:129}}). A `CacheCluster` with zero units builds one bypass cache ({{sim/simx/mem/cache_cluster.cpp:31-34}}). The design doc describes the same for the RTL ({{docs/designs/cache_subsystem.md:71-74}}). Dashed boxes above are these.' }),
          VX.callout({ kind: 'warn', title: 'Names are local, ids are global', body: '`cluster1-socket0` has `Socket::id()` = `NUM_SOCKETS`, not 0 ({{sim/simx/cluster.cpp:61}}). Grepping a log for `core0` finds the first core of every socket. Search for the full name, or for the global id.' }),
          VX.callout({ kind: 'note', title: 'Vendor profiles use SOCKET_SIZE 1', body: 'The profiles model "one Vortex core per SM" ({{profiles/a100.json}}) and leave `SOCKET_SIZE` at 1, so `a100` is 108 sockets of one core and 108 private L1 pairs. Raise `SOCKET_SIZE` to see cores sharing an L1.' }),
          VX.callout({ kind: 'note', title: 'A socket is an execution domain', body: 'The socket\'s cores, L1s and engines interact with same-cycle visibility, and everything below the socket\'s memory-port slices is the uncore ({{sim/simx/socket.cpp:49-52}}). That is why those slices exist. See the [SimX engine](#/simx) page.' }),
          VX.callout({ kind: 'warn', title: 'Multi-core needs a shared level', body: 'The design doc says two cores only see each other\'s stores at the first level they share, so more than one socket needs an L2 and more than one cluster needs an L3 ({{docs/designs/cache_subsystem.md:95-99}}). The explorer warns when you turn them off. The study keeps both on ({{project/docs/engineering_decisions.md:171}}).' })),
      );

      update();
    },
  });
})();
