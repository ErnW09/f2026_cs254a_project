/* SVG diagram helpers. Diagrams are hand-laid-out in viewBox units; CSS scales them.
   Styling comes from css/style.css (.dg-*), colored by data-layer, so diagrams follow the theme.

   const svg = VX.dg.svg({ width: 900, height: 400, label: 'Launch path' });
   const kmu = VX.dg.node(svg, { id: 'kmu', x: 20, y: 20, w: 160, h: 56, label: 'Kmu', sub: 'kmu/kmu.cpp', layer: 'control',
                                 onClick: () => ..., chiplet: { role: 'coordinator', text: 'coordinator' } });
   VX.dg.edge(svg, { id: 'lane', from: [180, 48], to: [300, 48], label: 'kmu_req_t', kind: 'ctrl' });
   VX.dg.setActive(svg, ['kmu', 'lane'], { dimOthers: true }); */
(function () {
  'use strict';
  const VX = window.VX;
  const s = VX.s;
  let svgCounter = 0;

  function addMarker(defs, id, cls) {
    defs.appendChild(s('marker', { id, viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
      s('path', { d: 'M0,0 L10,5 L0,10 z', class: cls })));
  }

  VX.dg = {};

  /** Root <svg>. width/height are viewBox units (the svg scales to its container width).
      minWidth (px) keeps dense diagrams legible on phones: the wrap scrolls horizontally instead. */
  VX.dg.svg = function ({ width, height, label, cls, maxWidth, minWidth }) {
    const n = ++svgCounter;
    const svg = s('svg', {
      class: ['diagram', cls], viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label || 'diagram',
      style: { maxWidth: maxWidth ? maxWidth + 'px' : null, minWidth: minWidth ? minWidth + 'px' : null },
    });
    const defs = s('defs');
    const base = 'vxm' + n;
    addMarker(defs, base + '-a', 'dg-arrowhead');
    addMarker(defs, base + '-aa', 'dg-arrowhead dg-arrowhead--active');
    addMarker(defs, base + '-ac', 'dg-arrowhead dg-arrowhead--chiplet');
    svg.appendChild(defs);
    svg.dataset.marker = base;
    return svg;
  };

  /** Wrap an svg in the standard bordered container with an optional caption. */
  VX.dg.wrap = function (svg, caption) {
    return VX.h('figure', { class: 'diagram-wrap', style: { margin: '12px 0' } }, svg,
      caption ? VX.h('figcaption', { class: 'diagram-caption' }, VX.content(caption)) : null);
  };

  /** Multi-line text. Wraps on spaces at maxChars (approximate). Returns <text>. */
  VX.dg.text = function (parent, x, y, str, { cls = 'dg-label', anchor = 'start', maxChars = 0, lineHeight = 15 } = {}) {
    const words = String(str).split(/\s+/);
    const lines = [];
    if (maxChars > 0) {
      let cur = '';
      words.forEach((w) => {
        if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
      });
      if (cur) lines.push(cur);
    } else lines.push(String(str));
    const t = s('text', { x, y, class: cls, 'text-anchor': anchor });
    const y0 = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach((ln, i) => t.appendChild(s('tspan', { x, dy: i === 0 ? y0 : lineHeight }, ln)));
    parent.appendChild(t);
    return t;
  };

  /** Box node. container:true puts the label at the top-left (for boxes that hold other boxes).
      Options: id, x, y, w, h, label, sub (mono second line), tag (small caps above label), layer, rx,
               container, onClick, title (native hover text), chiplet:{role, text}. Returns <g>. */
  VX.dg.node = function (parent, o) {
    const g = s('g', {
      class: ['dg-node', o.container && 'is-container', o.onClick && 'is-clickable', o.cls],
      'data-id': o.id || null, 'data-layer': o.layer || null,
      'data-chiplet-role': o.chiplet && o.chiplet.role ? o.chiplet.role : null,
      tabindex: o.onClick ? '0' : null, role: o.onClick ? 'button' : null,
      'aria-label': o.onClick ? (o.label || o.id) : null,
    });
    if (o.title) g.appendChild(s('title', null, o.title));
    g.appendChild(s('rect', { x: o.x, y: o.y, width: o.w, height: o.h, rx: o.rx != null ? o.rx : 7 }));
    const cx = o.x + o.w / 2;
    if (o.container) {
      let ty = o.y + 16;
      if (o.tag) { g.appendChild(s('text', { x: o.x + 10, y: ty, class: 'dg-tag' }, o.tag)); ty += 15; }
      if (o.label) g.appendChild(s('text', { x: o.x + 10, y: ty, class: 'dg-label' }, o.label));
      if (o.sub) g.appendChild(s('text', { x: o.x + 10, y: ty + 15, class: 'dg-sub' }, o.sub));
    } else {
      const parts = [o.tag ? 'tag' : null, o.label ? 'label' : null, o.sub ? 'sub' : null].filter(Boolean);
      const lh = 15;
      let y = o.y + o.h / 2 - ((parts.length - 1) * lh) / 2;
      if (o.tag) { g.appendChild(s('text', { x: cx, y, class: 'dg-tag', 'text-anchor': 'middle' }, o.tag)); y += lh; }
      if (o.label) { g.appendChild(s('text', { x: cx, y, class: 'dg-label', 'text-anchor': 'middle' }, o.label)); y += lh; }
      if (o.sub) g.appendChild(s('text', { x: cx, y, class: 'dg-sub', 'text-anchor': 'middle' }, o.sub));
    }
    if (o.chiplet && o.chiplet.text) {
      g.appendChild(s('text', { x: o.x + o.w - 6, y: o.y - 6, class: 'dg-chiplet-badge dg-chiplet-text', 'text-anchor': 'end' }, o.chiplet.text));
    }
    if (o.onClick) {
      g.addEventListener('click', (e) => { e.stopPropagation(); o.onClick(e, o.id); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onClick(e, o.id); } });
    }
    parent.appendChild(g);
    return g;
  };

  /** Edge. from/to: [x,y]; via: [[x,y],...] for orthogonal routing; kind:'ctrl' draws dashed.
      label + labelAt:[x,y] (defaults to midpoint). arrow:false to omit, both:true for two heads.
      chiplet:{role, text} tags the edge for the overlay. Returns <g> holding the path and label. */
  VX.dg.edge = function (parent, o) {
    const svg = parent.ownerSVGElement || parent;
    const base = svg.dataset.marker;
    const pts = [o.from].concat(o.via || [], [o.to]);
    const d = 'M' + pts.map((p) => p[0] + ',' + p[1]).join(' L');
    const g = s('g', { class: 'dg-edge-g', 'data-id': o.id || null });
    const path = s('path', {
      d, class: ['dg-edge', o.kind === 'ctrl' && 'is-ctrl', o.cls], 'data-id': o.id || null,
      'data-chiplet-role': o.chiplet && o.chiplet.role ? o.chiplet.role : null,
      'marker-end': o.arrow === false ? null : `url(#${base}-a)`,
      'marker-start': o.both ? `url(#${base}-a)` : null,
    });
    path.dataset.marker = base;
    g.appendChild(path);
    if (o.label) {
      const mid = o.labelAt || [(pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2 - 9];
      g.appendChild(s('text', { x: mid[0], y: mid[1], class: 'dg-edge-label', 'text-anchor': o.labelAnchor || 'middle' }, o.label));
    }
    if (o.chiplet && o.chiplet.text) {
      const mid = o.chipletAt || [(pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2 + 13];
      g.appendChild(s('text', { x: mid[0], y: mid[1], class: 'dg-chiplet-badge dg-chiplet-text', 'text-anchor': 'middle' }, o.chiplet.text));
    }
    parent.appendChild(g);
    return g;
  };

  /** Highlight nodes/edges by data-id. dimOthers fades everything else. Pass [] to reset. */
  VX.dg.setActive = function (svg, ids, { dimOthers = false } = {}) {
    const set = new Set(ids || []);
    const base = svg.dataset.marker;
    svg.querySelectorAll('.dg-node[data-id]').forEach((n) => {
      const on = set.has(n.dataset.id);
      n.classList.toggle('is-active', on);
      n.classList.toggle('is-dim', dimOthers && set.size > 0 && !on);
    });
    svg.querySelectorAll('path.dg-edge').forEach((p) => {
      const on = p.dataset.id && set.has(p.dataset.id);
      p.classList.toggle('is-active', !!on);
      p.classList.toggle('is-dim', dimOthers && set.size > 0 && !on);
      if (p.hasAttribute('marker-end')) p.setAttribute('marker-end', `url(#${base}-${on ? 'aa' : 'a'})`);
    });
  };

  /** Animate a small token (circle) along a polyline over durMs. Returns a cancel function.
      Uses requestAnimationFrame; pass ctx so it stops on navigation. */
  VX.dg.token = function (parent, pts, { durMs = 900, r = 6, cls = 'dg-token', ctx, onDone } = {}) {
    const c = s('circle', { r, class: cls, cx: pts[0][0], cy: pts[0][1] });
    parent.appendChild(c);
    const segs = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      segs.push(L); total += L;
    }
    let start = null, raf = null, cancelled = false;
    function frame(t) {
      if (cancelled) return;
      if (start == null) start = t;
      let d = Math.min(1, (t - start) / durMs) * total;
      let i = 0;
      while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
      const f = segs[i] ? d / segs[i] : 1;
      c.setAttribute('cx', pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f);
      c.setAttribute('cy', pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f);
      if (t - start < durMs) raf = requestAnimationFrame(frame);
      else { c.remove(); if (onDone) onDone(); }
    }
    raf = requestAnimationFrame(frame);
    const cancel = () => { cancelled = true; if (raf) cancelAnimationFrame(raf); c.remove(); };
    if (ctx) ctx.onCleanup(cancel);
    return cancel;
  };
})();
