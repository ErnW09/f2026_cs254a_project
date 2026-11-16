/* Repo atlas: what every directory is for, generated vs. source, the sw/sim boundary, the SimX file map and the SimX/RTL twins.
   Owner: A. Data in data/atlas.js. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.atlas;

  const LAYER_LABELS = {
    config: 'Config & build', simx: 'SimX & shared sim', compute: 'Compute (SimX units)', control: 'Launch control', memory: 'Memory',
    runtime: 'Runtime & host', kernel: 'Device code', rtl: 'RTL & RTL sims', test: 'Tests & CI', doc: 'Docs & other',
  };
  const LAYER_ORDER = ['simx', 'control', 'compute', 'memory', 'runtime', 'kernel', 'config', 'test', 'rtl', 'doc'];
  const FALLBACK_TITLES = { overview: 'Overview', hierarchy: 'Hardware hierarchy', launch: 'Kernel launch', pipeline: 'Core pipeline', memory: 'Memory hierarchy',
    simx: 'SimX engine', practice: 'SimX in practice', controls: 'Config, build & run', software: 'Software stack', atlas: 'Repo atlas', subsystems: 'Subsystem cards', glossary: 'Glossary' };
  const pageTitle = (id) => (VX.pages.get(id) && VX.pages.get(id).title) || FALLBACK_TITLES[id] || id;

  const STYLE = `
.atlas-bar { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; margin: 10px 0 6px; }
.atlas-search { flex: 1 1 240px; min-width: 0; padding: 7px 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: inherit; }
.atlas-pills { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 8px; }
.atlas-pill { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px; cursor: pointer; font-size: .8rem; font-weight: 600; line-height: 1.6;
  border: 1px solid color-mix(in srgb, var(--k, var(--text-3)) 40%, var(--border)); background: var(--surface); color: var(--text-2); }
.atlas-pill::before { content: ''; width: 10px; height: 10px; border-radius: 3px; background: var(--k, var(--text-3)); }
.atlas-pill[aria-pressed="true"] { background: color-mix(in srgb, var(--k, var(--text-3)) 18%, var(--surface)); color: var(--text); border-color: var(--k, var(--text-3)); }
.atlas-count { font-size: .84rem; color: var(--text-2); min-height: 1.4em; margin: 2px 0 6px; }
.atlas-tree, .atlas-tree ul { list-style: none; margin: 0; padding: 0; }
.atlas-tree { border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); padding: 6px; }
.atlas-tree ul { margin-left: 14px; border-left: 1px solid var(--border); padding-left: 6px; }
.atlas-tree li { margin: 0; }
.atlas-row { display: grid; grid-template-columns: 18px minmax(0, auto) minmax(0, 1fr); gap: 2px 8px; align-items: baseline; padding: 4px 8px 4px 6px;
  border-radius: 6px; border-left: 3px solid var(--k, var(--text-3)); cursor: pointer; margin: 1px 0; }
.atlas-row:hover { background: var(--surface-2); }
.atlas-row[aria-selected="true"] { background: color-mix(in srgb, var(--k, var(--text-3)) 12%, var(--surface)); }
.atlas-caret { color: var(--text-3); font-size: .75rem; text-align: center; user-select: none; }
.atlas-name { font: 600 .86rem var(--mono); color: var(--text); white-space: nowrap; overflow-wrap: anywhere; }
.atlas-name .atlas-gen { font: 700 .62rem var(--font); letter-spacing: .05em; text-transform: uppercase; color: var(--c-config); border: 1px solid var(--c-config); border-radius: 4px; padding: 0 4px; margin-left: 6px; vertical-align: 1px; }
.atlas-name .atlas-study { font: 700 .62rem var(--font); letter-spacing: .05em; text-transform: uppercase; color: var(--c-chiplet); border: 1px solid var(--c-chiplet); border-radius: 4px; padding: 0 4px; margin-left: 6px; vertical-align: 1px; display: none; }
body.overlay-on .atlas-study { display: inline; }
.atlas-role { font-size: .86rem; color: var(--text-2); min-width: 0; }
.atlas-row mark, .atlas-simxmap mark { background: color-mix(in srgb, var(--c-control) 35%, transparent); color: inherit; border-radius: 2px; padding: 0 1px; }
.atlas-detail { margin: 2px 0 6px 30px; padding: 8px 12px; border: 1px solid var(--border); border-left: 3px solid var(--k, var(--border-strong)); border-radius: 6px; background: var(--surface-2); font-size: .86rem; }
.atlas-detail .refs { margin: 3px 0; }
.atlas-detail-row { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; margin: 3px 0; }
.atlas-detail-label { font-size: .72rem; text-transform: uppercase; letter-spacing: .05em; color: var(--text-3); font-weight: 700; min-width: 5.5em; }
.atlas-hint { font-size: .8rem; color: var(--text-3); margin: 4px 0 0; }
.atlas-kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin: 10px 0; }
.atlas-kind { border: 1px solid var(--border); border-top: 3px solid var(--k, var(--text-3)); border-radius: var(--radius-sm); background: var(--surface); padding: 8px 12px; font-size: .88rem; }
.atlas-kind strong { color: var(--k, var(--text-3)); }
.atlas-where-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.atlas-where-row input { flex: 1 1 260px; min-width: 0; padding: 7px 10px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: .88rem var(--mono); }
.atlas-verdict { margin-top: 10px; padding: 10px 14px; border-radius: var(--radius-sm); border: 1px solid var(--border); border-left: 4px solid var(--k, var(--border-strong)); background: var(--surface); font-size: .9rem; }
.atlas-verdict .atlas-v-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; font-weight: 700; margin-bottom: 4px; }
.atlas-v-ok { --k: var(--ok); } .atlas-v-no { --k: var(--bad); } .atlas-v-na { --k: var(--text-3); }
.atlas-forbid { stroke: var(--bad); stroke-width: 2.2; fill: none; stroke-dasharray: 7 5; }
.atlas-forbid-x { fill: var(--bad); font: 700 22px var(--font); text-anchor: middle; dominant-baseline: middle; pointer-events: none; paint-order: stroke; stroke: var(--surface); stroke-width: 7px; stroke-linejoin: round; }
.atlas-simxmap { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr)); gap: 14px; margin: 12px 0; }
.atlas-grp { background: var(--surface); border: 1px solid var(--border); border-top: 3px solid var(--k, var(--text-3)); border-radius: var(--radius); padding: 10px 14px 6px; }
.atlas-grp h3 { margin: 0 0 2px; font-size: 1rem; }
.atlas-grp-blurb { font-size: .84rem; color: var(--text-2); margin-bottom: 6px; }
.atlas-file { display: grid; grid-template-columns: minmax(0, 12.5em) minmax(0, 1fr); gap: 2px 12px; padding: 5px 0; border-top: 1px solid var(--border); font-size: .86rem; }
.atlas-file code { white-space: normal; overflow-wrap: anywhere; align-self: start; }
.atlas-file .refs { margin: 3px 0 0; }
.atlas-file[hidden], .atlas-grp[hidden] { display: none; }
@media (max-width: 560px) {
  .atlas-row { grid-template-columns: 18px minmax(0, 1fr); }
  .atlas-row .atlas-role { grid-column: 2; }
  .atlas-detail { margin-left: 8px; }
  .atlas-file { grid-template-columns: minmax(0, 1fr); }
}
`;

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** Wrap case-insensitive matches of `tokens` in <mark> inside `el`, skipping code chips. */
  function markIn(el, tokens) {
    if (!tokens.length) return;
    const re = new RegExp('(' + tokens.map(esc).join('|') + ')', 'ig');
    const test = new RegExp(tokens.map(esc).join('|'), 'i');
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentNode.closest && n.parentNode.closest('.ref') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((t) => {
      const txt = t.nodeValue;
      if (!test.test(txt)) return;
      const frag = document.createDocumentFragment();
      let last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(txt))) {
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        frag.appendChild(h('mark', null, m[0]));
        last = m.index + m[0].length;
        if (m[0].length === 0) re.lastIndex++;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      t.parentNode.replaceChild(frag, t);
    });
  }

  // ------------------------------------------------------------------ 1. the tree
  // Nodes whose files the CS254A study edits (overlay badge only).
  const STUDY = new Set(['VX_config.toml', 'sim/simx', 'sim/simx/kmu']);

  function treeSection(ctx) {
    // view-model: one object per node, with ids and parent links
    const flat = [];
    const mk = (n, parent, depth) => {
      const v = { name: n.name, layer: n.layer, role: n.role, start: n.start || [], page: n.page, basis: n.basis, gen: !!n.gen, parent, depth, id: 'a' + flat.length, kids: [] };
      flat.push(v);
      v.kids = n.kids.map((k) => mk(k, v, depth + 1));
      return v;
    };
    const roots = D.tree.map((n) => mk(n, null, 0));
    const byId = new Map(flat.map((v) => [v.id, v]));

    const labelOf = (v) => {
      let s = v.name;
      if (v.parent && s.startsWith(v.parent.name + '/')) s = s.slice(v.parent.name.length + 1);
      const last = s.split('/').pop();
      const isFile = /\.[a-z0-9]+$/i.test(last) || last === 'configure' || /[*·]/.test(s);
      return isFile ? s : s + '/';
    };

    const state = {
      q: '', layers: new Set(), genOnly: false,
      expanded: new Set(['a' + flat.findIndex((v) => v.name === 'sim'), 'a' + flat.findIndex((v) => v.name === 'sim/simx')]),
      selected: 'a' + flat.findIndex((v) => v.name === 'sim/simx'),
      closedInFilter: new Set(),
    };
    let focusId = roots[0].id;

    // ---- DOM
    const searchEl = h('input', { class: 'atlas-search', type: 'search', placeholder: 'Filter by name, role or layer, e.g. kmu, cache, boundary', 'aria-label': 'Filter the repo tree' });
    const countEl = h('div', { class: 'atlas-count', 'aria-live': 'polite' });
    const treeEl = h('ul', { class: 'atlas-tree', role: 'tree', 'aria-label': 'Vortex repository' });
    const rowEls = new Map();
    const liEls = new Map();
    const groupEls = new Map();
    const detailEls = new Map();
    const roleEls = new Map();
    const nameEls = new Map();

    const detailFor = (v) => {
      const body = [];
      if (v.start.length) body.push(h('div', { class: 'atlas-detail-row' }, h('span', { class: 'atlas-detail-label' }, 'Start here'), VX.refs(v.start)));
      if (v.page) {
        body.push(h('div', { class: 'atlas-detail-row' }, h('span', { class: 'atlas-detail-label' }, 'Covered on'),
          h('a', { href: '#/' + v.page }, pageTitle(v.page) + ' →')));
      }
      if (v.basis) body.push(h('div', { class: 'atlas-detail-row' }, h('span', { class: 'atlas-detail-label' }, 'Role from'), VX.refs([v.basis])));
      body.push(h('div', { class: 'atlas-detail-row' }, h('span', { class: 'atlas-detail-label' }, 'Layer'), h('span', null, LAYER_LABELS[v.layer] || v.layer)));
      return h('div', { class: 'atlas-detail', 'data-layer': v.layer }, body);
    };

    const build = (v) => {
      const caret = h('span', { class: 'atlas-caret', 'aria-hidden': 'true' }, v.kids.length ? '▸' : '');
      const nameEl = h('span', { class: 'atlas-name' }, labelOf(v), v.gen ? h('span', { class: 'atlas-gen' }, 'generated') : null,
        STUDY.has(v.name) ? h('span', { class: 'atlas-study' }, 'study') : null);
      const roleEl = h('span', { class: 'atlas-role' }, VX.rich(v.role));
      roleEl._orig = roleEl.cloneNode(true);
      nameEl._orig = nameEl.cloneNode(true);
      const row = h('div', {
        class: 'atlas-row', role: 'treeitem', 'data-layer': v.layer, 'data-id': v.id, 'aria-level': String(v.depth + 1),
        'aria-selected': 'false', tabindex: '-1', 'aria-label': labelOf(v) + ': ' + v.role.replace(/[`*]|\{\{[^}]*\}\}/g, ''),
      }, caret, nameEl, roleEl);
      if (v.kids.length) row.setAttribute('aria-expanded', 'false');
      row.addEventListener('click', (e) => { if (e.target.closest('a, .ref, .term')) return; focusId = v.id; activate(v); });
      row.addEventListener('keydown', (e) => onKey(e, v));
      const li = h('li', { role: 'none' });
      li.appendChild(row);
      const detail = h('div', { 'data-layer': v.layer });
      detail.hidden = true;
      li.appendChild(detail);
      let group = null;
      if (v.kids.length) {
        group = h('ul', { role: 'group' }, v.kids.map(build));
        group.hidden = true;
        li.appendChild(group);
      }
      rowEls.set(v.id, row); liEls.set(v.id, li); groupEls.set(v.id, group); detailEls.set(v.id, detail); roleEls.set(v.id, roleEl); nameEls.set(v.id, nameEl);
      return li;
    };
    roots.forEach((v) => treeEl.appendChild(build(v)));

    // ---- filtering
    const tokens = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const filtering = () => !!(state.q.trim() || state.layers.size || state.genOnly);
    const hay = (v) => (v.name + ' ' + v.role + ' ' + (LAYER_LABELS[v.layer] || '') + ' ' + pageTitle(v.page)).toLowerCase();
    const selfMatch = (v) => {
      if (state.layers.size && !state.layers.has(v.layer)) return false;
      if (state.genOnly && !v.gen) return false;
      const t = tokens();
      if (!t.length) return true;
      const s = hay(v);
      return t.every((x) => s.includes(x));
    };
    let visible = new Set(), matches = new Set();
    const computeVisible = () => {
      visible = new Set(); matches = new Set();
      const rec = (v) => {
        let any = false;
        v.kids.forEach((k) => { if (rec(k)) any = true; });
        const self = selfMatch(v);
        if (self) matches.add(v.id);
        if (self || any) visible.add(v.id);
        return self || any;
      };
      roots.forEach(rec);
    };
    const hasVisibleKid = (v) => v.kids.some((k) => visible.has(k.id));
    const childrenOpen = (v) => (filtering() ? hasVisibleKid(v) && !state.closedInFilter.has(v.id) : state.expanded.has(v.id));

    // ---- render state into DOM
    function apply() {
      computeVisible();
      const f = filtering();
      const t = tokens();
      flat.forEach((v) => {
        const li = liEls.get(v.id), row = rowEls.get(v.id);
        const show = !f || visible.has(v.id);
        li.hidden = !show;
        const open = v.kids.length ? childrenOpen(v) : false;
        if (v.kids.length) {
          row.setAttribute('aria-expanded', String(open));
          groupEls.get(v.id).hidden = !open;
          row.firstChild.textContent = open ? '▾' : '▸';
        }
        const sel = state.selected === v.id;
        row.setAttribute('aria-selected', String(sel));
        const dEl = detailEls.get(v.id);
        if (sel) ensureDetail(v);
        dEl.hidden = !sel;
        // marks
        const roleEl = roleEls.get(v.id), nameEl = nameEls.get(v.id);
        VX.clear(roleEl).append(...Array.from(roleEl._orig.cloneNode(true).childNodes));
        VX.clear(nameEl).append(...Array.from(nameEl._orig.cloneNode(true).childNodes));
        if (t.length && matches.has(v.id)) { markIn(roleEl, t); markIn(nameEl, t); }
        row.style.opacity = f && !matches.has(v.id) ? '.6' : '';
      });
      // keep the roving tabindex on a visible row
      if (!visible.has(focusId) && f) focusId = roots.find((r) => visible.has(r.id)) ? roots.find((r) => visible.has(r.id)).id : focusId;
      rowEls.forEach((row, id) => { row.tabIndex = id === focusId ? 0 : -1; });
      countEl.textContent = f
        ? (matches.size ? matches.size + ' of ' + flat.length + ' entries match. Ancestors are expanded so you can see where each one lives.' : 'No entries match. Clear the filter or pick fewer layers.')
        : flat.length + ' entries, 3 levels deep. Enter or click opens an entry; arrow keys move.';
    }

    // detail nodes are created lazily; keep one stable element per node by swapping content instead of the node
    const ensureDetail = (v) => {
      const holder = detailEls.get(v.id);
      if (!holder.dataset.built) {
        holder.dataset.built = '1';
        holder.className = 'atlas-detail';
        const d = detailFor(v);
        holder.append(...Array.from(d.childNodes));
      }
    };

    // ---- interaction
    function activate(v) {
      if (filtering() && hasVisibleKid(v)) {
        if (state.closedInFilter.has(v.id)) state.closedInFilter.delete(v.id); else state.closedInFilter.add(v.id);
        state.selected = v.id;
      } else if (v.kids.length) {
        if (state.expanded.has(v.id)) { state.expanded.delete(v.id); } else { state.expanded.add(v.id); }
        state.selected = v.id;
      } else {
        state.selected = state.selected === v.id ? null : v.id;
      }
      if (state.selected) ensureDetail(byId.get(state.selected));
      apply();
      focusRow(v.id);
    }
    const focusRow = (id) => { focusId = id; rowEls.forEach((r, k) => { r.tabIndex = k === id ? 0 : -1; }); const r = rowEls.get(id); if (r) r.focus({ preventScroll: false }); };
    const visibleRows = () => {
      const out = [];
      const rec = (v) => {
        if (filtering() && !visible.has(v.id)) return;
        out.push(v);
        if (v.kids.length && childrenOpen(v)) v.kids.forEach(rec);
      };
      roots.forEach(rec);
      return out;
    };
    function onKey(e, v) {
      const rows = visibleRows();
      const i = rows.indexOf(v);
      let handled = true;
      switch (e.key) {
        case 'Enter': case ' ': activate(v); break;
        case 'ArrowDown': if (rows[i + 1]) focusRow(rows[i + 1].id); break;
        case 'ArrowUp': if (rows[i - 1]) focusRow(rows[i - 1].id); break;
        case 'Home': focusRow(rows[0].id); break;
        case 'End': focusRow(rows[rows.length - 1].id); break;
        case 'ArrowRight':
          if (v.kids.length && !childrenOpen(v)) { if (filtering()) state.closedInFilter.delete(v.id); else state.expanded.add(v.id); apply(); focusRow(v.id); }
          else if (v.kids.length) { const k = v.kids.find((x) => !filtering() || visible.has(x.id)); if (k) focusRow(k.id); }
          break;
        case 'ArrowLeft':
          if (v.kids.length && childrenOpen(v)) { if (filtering()) state.closedInFilter.add(v.id); else state.expanded.delete(v.id); apply(); focusRow(v.id); }
          else if (v.parent) focusRow(v.parent.id);
          break;
        default: handled = false;
      }
      if (handled) e.preventDefault();
    }

    searchEl.addEventListener('input', () => { state.q = searchEl.value; state.closedInFilter.clear(); apply(); });
    searchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { searchEl.value = ''; state.q = ''; apply(); }
      if (e.key === 'ArrowDown') { const r = visibleRows()[0]; if (r) { e.preventDefault(); focusRow(r.id); } }
    });

    const pillEls = new Map();
    const usedLayers = LAYER_ORDER.filter((l) => flat.some((v) => v.layer === l));
    const pills = h('div', { class: 'atlas-pills', role: 'group', 'aria-label': 'Filter by layer' },
      usedLayers.map((l) => {
        const b = h('button', { type: 'button', class: 'atlas-pill', 'data-layer': l, 'aria-pressed': 'false', onClick: () => {
          if (state.layers.has(l)) state.layers.delete(l); else state.layers.add(l);
          b.setAttribute('aria-pressed', String(state.layers.has(l)));
          state.closedInFilter.clear(); apply();
        } }, LAYER_LABELS[l]);
        pillEls.set(l, b);
        return b;
      }),
      (() => {
        const g = h('button', { type: 'button', class: 'atlas-pill', 'data-layer': 'config', 'aria-pressed': 'false', title: 'Show only what configure generates or instantiates', onClick: () => {
          state.genOnly = !state.genOnly; g.setAttribute('aria-pressed', String(state.genOnly)); state.closedInFilter.clear(); apply();
        } }, 'Generated only');
        return g;
      })());

    const expandAll = VX.ui.button({ label: 'Expand all', onClick: () => { flat.forEach((v) => { if (v.kids.length) state.expanded.add(v.id); }); apply(); } });
    const collapseAll = VX.ui.button({ label: 'Collapse all', onClick: () => { state.expanded.clear(); state.closedInFilter.clear(); apply(); } });
    const reset = VX.ui.button({ label: 'Clear filters', onClick: () => {
      searchEl.value = ''; state.q = ''; state.layers.clear(); state.genOnly = false; state.closedInFilter.clear();
      pillEls.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      pills.lastChild.setAttribute('aria-pressed', 'false'); apply();
    } });

    ensureDetail(byId.get(state.selected));
    apply();

    return VX.frag(
      h('div', { class: 'atlas-bar' }, searchEl, expandAll, collapseAll, reset),
      pills,
      countEl,
      treeEl,
      h('p', { class: 'atlas-hint' }, 'Keyboard: ↑ ↓ move, → opens or enters a directory, ← closes or goes to the parent, Enter or Space opens an entry and its details, Home/End jump. Typing in the filter box expands the ancestors of every match; Esc clears it.'),
    );
  }

  // ------------------------------------------------------------------ 2. generated vs source
  function classify(path) {
    const p = path.trim().replace(/^\.?\//, '').replace(/^vortex\//, '');
    if (!p) return null;
    for (const r of D.generated.rules) if (r.test.test(p)) return { rule: r, path: p, where: r.where(p) };
    return null;
  }

  function generatedSection() {
    const kinds = D.generated.kinds;
    const out = h('div');
    const input = h('input', { type: 'text', list: 'atlas-where-list', placeholder: 'e.g. sim/simx/core.cpp', value: 'VX_config.toml', 'aria-label': 'A path in the vortex repo' });
    const datalist = h('datalist', { id: 'atlas-where-list' }, D.generated.examples.map((x) => h('option', { value: x })));
    const show = () => {
      const r = classify(input.value);
      VX.clear(out);
      if (!r) { out.appendChild(h('div', { class: 'atlas-verdict atlas-v-na' }, 'Type a path relative to the vortex root.')); return; }
      const k = kinds[r.rule.kind];
      out.appendChild(h('div', { class: 'atlas-verdict', 'data-layer': k.layer },
        h('div', { class: 'atlas-v-head' }, VX.pill(k.label, k.layer), h('code', null, r.path), h('span', { class: 'muted' }, '→'), r.rule.kind === 'source' ? h('span', null, VX.rich(r.where)) : h('span', null, 'in the build tree: ', h('code', null, r.where))),
        h('div', null, VX.rich(r.rule.why)),
        VX.refs([r.rule.ref])));
    };
    input.addEventListener('input', show);
    const examples = h('div', { class: 'btn-row' }, D.generated.examples.slice(0, 8).map((x) => VX.ui.button({ label: x, onClick: () => { input.value = x; show(); } })));
    show();
    return VX.frag(
      h('div', { class: 'atlas-kinds' }, ['generated', 'instantiated', 'copied', 'source'].map((id) => {
        const k = kinds[id];
        const text = {
          generated: 'Headers produced from a `.toml`: `build/sw/VX_config.h`, `build/hw/VX_config.vh` (and the `VX_types` pair).',
          instantiated: 'A `*.in` template with `@VORTEX_HOME@`, `@XLEN@`, `@TOOLDIR@`, ... substituted: `build/Makefile`, `build/config.mk`, `build/ci/regression.sh`.',
          copied: 'Copied byte for byte: all of `ci/`, and the Makefile and `*.mk` fragments of every `hw`, `sw`, `sim`, `tests` directory.',
          source: 'Not copied. Sources (`.cpp`, `.sv`, `.h`) are reached from the build tree through `$(VORTEX_HOME)`.',
        }[id];
        return h('div', { class: 'atlas-kind', 'data-layer': k.layer }, h('strong', null, k.label), h('div', null, VX.rich(text)));
      })),
      h('div', { class: 'panel' },
        h('div', { class: 'panel-title' }, 'Where does this file end up?'),
        h('div', { class: 'atlas-where-row' }, input, datalist),
        examples, out),
      VX.callout({ kind: 'tip', title: 'Why you run from build/', body: [
        '`configure` "generates a runnable tree by copying and instantiating `ci/`, `runtime/`, `sim/`, and `tests/` into `build/`", and the generated scripts and Makefiles are the ones to run {{AGENTS.md:54}}. All test commands run from `build/` because the generated `ci/` scripts assume it {{AGENTS.md:78}}. The `.in` templates carry the build path, so the source copy of `regression.sh.in` is not runnable.',
        'Separate build directories per major variant (`build32/`, `build64/`, `build_fpga64/`) avoid config contamination {{AGENTS.md:53}}.',
      ].join('\n\n') }),
      VX.callout({ kind: 'warn', title: 'The stale-header trap', body: 'The generated `VX_config.h` is rewritten only when the toml is newer. SimX includes it, so editing the toml and forgetting `../configure` makes SimX compile against old values and silently diverge from the RTL {{AGENTS.md:56}}. The guard is the mtime test in {{configure:256}}.' }),
    );
  }

  // ------------------------------------------------------------------ 3. boundary
  function boundarySection() {
    const B = D.boundary;
    const svg = VX.dg.svg({ width: 980, height: 330, label: 'Source-tree boundary: sw/kernel and sw/runtime versus sim and hw, with sw/common shared', minWidth: 700 });
    const N = (o) => VX.dg.node(svg, o);
    // left group
    N({ id: 'g-swpub', x: 20, y: 24, w: 290, h: 150, container: true, tag: 'installed SDK', label: 'sw/kernel  +  sw/runtime', layer: 'runtime' });
    N({ id: 'n-kernel', x: 36, y: 86, w: 124, h: 70, label: 'sw/kernel', sub: 'device code', layer: 'kernel', onClick: () => VX.router.go('software') });
    N({ id: 'n-runtime', x: 172, y: 86, w: 124, h: 70, label: 'sw/runtime', sub: 'host API + drivers', layer: 'runtime', onClick: () => VX.router.go('software') });
    // right group
    N({ id: 'g-simhw', x: 670, y: 24, w: 290, h: 150, container: true, tag: 'simulators and hardware', label: 'sim/  +  hw/', layer: 'simx' });
    N({ id: 'n-sim', x: 686, y: 86, w: 124, h: 70, label: 'sim/', sub: 'SimX, rtlsim, ...', layer: 'simx', onClick: () => VX.router.go('simx') });
    N({ id: 'n-hw', x: 822, y: 86, w: 124, h: 70, label: 'hw/', sub: 'RTL, synthesis', layer: 'rtl', cls: 'rtl-only', onClick: () => VX.router.go('atlas') });
    // shared
    N({ id: 'g-common', x: 340, y: 224, w: 300, h: 82, tag: 'vortex-internal, never installed', label: 'sw/common', sub: 'ABI structs, host-side models', layer: 'runtime' });
    // forbidden edges across the top
    const forbid = (id, y, label, labelAt, rightward) => {
      const g = VX.s('g', { 'data-id': id, class: 'atlas-edge-forbid' });
      g.appendChild(VX.s('path', { d: rightward ? `M310,${y} L670,${y}` : `M670,${y} L310,${y}`, class: 'atlas-forbid', 'marker-end': `url(#${svg.dataset.marker}-a)` }));
      g.appendChild(VX.s('text', { x: 490, y: y + 1, class: 'atlas-forbid-x' }, '✕'));
      g.appendChild(VX.s('text', { x: 490, y: labelAt, class: 'dg-edge-label', 'text-anchor': 'middle' }, label));
      svg.appendChild(g);
      return g;
    };
    forbid('e-sw-sim', 70, 'sw must not reference sim or hw', 50, true);
    forbid('e-sim-sw', 124, 'sim and hw must not reference sw', 146, false);
    // allowed edges to sw/common
    VX.dg.edge(svg, { id: 'e-sw-common', from: [165, 174], via: [[165, 265]], to: [340, 265], label: 'may include', labelAt: [250, 254] });
    VX.dg.edge(svg, { id: 'e-sim-common', from: [815, 174], via: [[815, 265]], to: [640, 265], label: 'may include', labelAt: [730, 254] });
    const diagram = VX.dg.wrap(svg, 'Left and right never include each other, in either direction. Anything both sides need goes in `sw/common`. The two dashed arrows are what `ci/check_sw_sim_boundary.sh` scans for.');

    // checker
    const opts = B.groups.map((g) => ({ value: g.id, label: g.label }));
    const fromSel = VX.ui.select({ label: 'A file in', options: opts, value: 'swpub', onChange: () => verdict() });
    const toSel = VX.ui.select({ label: 'includes something from', options: opts, value: 'simhw', onChange: () => verdict() });
    const out = h('div');
    const edgeId = { 'swpub>simhw': 'e-sw-sim', 'simhw>swpub': 'e-sim-sw', 'swpub>common': 'e-sw-common', 'simhw>common': 'e-sim-common' };
    function verdict() {
      const f = fromSel.get(), t = toSel.get();
      VX.clear(out);
      const clearActive = () => { svg.querySelectorAll('.atlas-edge-forbid').forEach((g) => { g.style.opacity = '.45'; }); };
      clearActive();
      VX.dg.setActive(svg, []);
      if (f === t) { out.appendChild(h('div', { class: 'atlas-verdict atlas-v-na' }, h('div', { class: 'atlas-v-head' }, 'Same layer'), 'No boundary rule applies inside one layer.')); return; }
      const r = B.rules.find((x) => x.from === f && x.to === t);
      const ok = r ? r.ok : null;
      const cls = ok === true ? 'atlas-v-ok' : ok === false ? 'atlas-v-no' : 'atlas-v-na';
      const head = ok === true ? 'Allowed' : ok === false ? 'Forbidden (CI fails)' : 'Not checked by the script';
      out.appendChild(h('div', { class: 'atlas-verdict ' + cls }, h('div', { class: 'atlas-v-head' }, head),
        h('div', null, VX.rich(r ? r.why : 'The script has no rule for this pair.')), r ? VX.refs([r.ref]) : null));
      const eid = edgeId[f + '>' + t];
      if (eid && ok === false) { const g = svg.querySelector(`.atlas-edge-forbid[data-id="${eid}"]`); if (g) g.style.opacity = '1'; }
      else if (eid) VX.dg.setActive(svg, [eid]);
    }
    verdict();

    return VX.frag(
      diagram,
      h('div', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Is this include allowed?'), h('div', { class: 'ctrl-grid' }, fromSel.el, toSel.el), out),
      VX.richBlock([
        '- **Rule 1.** Sources under `sw/kernel` and `sw/runtime` must not reference anything in `hw/*` or `sim/*`; sources under `sim/*` and `hw/*` must not reference `sw/kernel` or `sw/runtime` {{AGENTS.md:155}}. `ci/check_sw_sim_boundary.sh` enforces it with `#include` scans and `-I` scans of the Makefiles {{ci/check_sw_sim_boundary.sh:46}}.',
        '- **Rule 2.** `VX_config.h` is the hardware build configuration, private to `hw/` and `sim/`. No `sw/` or `tests/` file may include it; software uses `VX_types.h` for the ISA/ABI contract and `vx_device_query()` for device properties {{ci/check_config_boundary.sh:4}}.',
        '- **Escape hatch.** `sw/common` is vortex-internal, never installed, and reachable from all four sides {{ci/check_sw_sim_boundary.sh:15}}. SimX compiles files from it, for example `util.cpp` and `rvfloats.cpp` {{sim/simx/Makefile:35}}.',
      ].join('\n')),
      VX.callout({ kind: 'note', title: 'Where the two sides actually meet', body: 'The per-simulator runtime backends are the bridge. `sw/runtime/simx/vortex.cpp` includes SimX\'s own `processor.h` {{sw/runtime/simx/vortex.cpp:31}} and its Makefile adds the SimX source directory through a make variable {{sw/runtime/simx/Makefile:10}} and links `libsimx.so` {{sw/runtime/simx/Makefile:17}}. The CI script is a text scan: its Makefile pattern looks for literal `hw/` or `sim/` after `-I` {{ci/check_sw_sim_boundary.sh:121}}, which a path written as `$(SIM_DIR)/simx` does not contain. Treat the rule as "no source-level coupling in the SDK headers", not as "no `sw/runtime` file ever touches SimX".' }),
    );
  }

  // ------------------------------------------------------------------ 4. SimX file map
  function simxMapSection() {
    const search = h('input', { class: 'atlas-search', type: 'search', placeholder: 'Filter files, e.g. cache, scheduler, rtu', 'aria-label': 'Filter the SimX file map' });
    const count = h('div', { class: 'atlas-count', 'aria-live': 'polite' });
    const grps = D.simxMap.map((g) => {
      const rows = g.files.map(([file, desc, ref]) => {
        const code = h('code', null, file);
        const text = h('div', null, VX.rich(desc), VX.refs([ref]));
        code._orig = code.cloneNode(true); text._d = desc;
        return { el: h('div', { class: 'atlas-file' }, code, text), code, text, file, desc };
      });
      const el = h('div', { class: 'atlas-grp', 'data-layer': g.layer },
        h('h3', null, g.title, ' ', h('a', { class: 'small', href: '#/' + g.page, title: 'Open ' + pageTitle(g.page) }, '→ ' + pageTitle(g.page))),
        h('div', { class: 'atlas-grp-blurb' }, VX.rich(g.blurb)),
        rows.map((r) => r.el));
      return { g, el, rows };
    });
    const total = grps.reduce((n, g) => n + g.rows.length, 0);
    const update = () => {
      const t = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      grps.forEach((G) => {
        let any = false;
        G.rows.forEach((r) => {
          const ok = !t.length || t.every((x) => (G.g.title + ' ' + r.file + ' ' + r.desc).toLowerCase().includes(x));
          r.el.hidden = !ok;
          VX.clear(r.code).append(...Array.from(r.code._orig.cloneNode(true).childNodes));
          if (ok && t.length) markIn(r.code, t);
          if (ok) { any = true; shown++; }
        });
        G.el.hidden = !any;
      });
      count.textContent = t.length ? shown + ' of ' + total + ' entries match.' : total + ' entries in ' + grps.length + ' groups. File names are relative to sim/simx/.';
    };
    search.addEventListener('input', update);
    update();
    return VX.frag(
      h('div', { class: 'atlas-bar' }, search),
      count,
      h('div', { class: 'atlas-simxmap' }, grps.map((G) => G.el)),
      VX.callout({ kind: 'simx', title: 'Reading the map', body: 'There is **no central emulator** in SimX v3: ALU and FPU own their `execute()`, the SFU routes to its sub-units, warp and CTA state lives in `Scheduler`, register files live in `OpcUnit`, and decode lives in `Decoder` {{docs/designs/simx_simulator_architecture.md:15}}. So to change what an instruction does, find the unit that owns it. To change when, find the channel that carries it.' }),
      VX.callout({ kind: 'chiplet', body: 'Your study touches this map in four places: the launch lanes built in `ProcessorImpl` {{sim/simx/processor.cpp:79-127}}, the KMU credit count {{sim/simx/kmu/kmu.h:59}}, the dispatcher\'s `bus_in` sizing {{sim/simx/cta_dispatcher.cpp:25}}, and the two knobs under `[chiplet]` {{VX_config.toml:372-381}}. `kmu/` is the coordinator side of your split; the launch buffer sits on the core side of the link {{VX_config.toml:379|launch buffer depth}}, so `CtaDispatcher` and everything below it is compute-chiplet side. Planned changes are in {{project/docs/checkin.md|checkin.md §3.3}}.' }),
    );
  }

  // ------------------------------------------------------------------ 5. twins
  function twinsSection() {
    const levels = ['All'].concat(Array.from(new Set(D.twins.map((t) => t.level))));
    const wrap = h('div');
    const sel = VX.ui.select({ label: 'Show', options: levels.map((l) => ({ value: l, label: l === 'All' ? 'All levels' : l })), value: 'All', onChange: () => render() });
    function render() {
      const lv = sel.get();
      const rows = D.twins.filter((t) => lv === 'All' || t.level === lv);
      VX.clear(wrap).append(VX.table({
        compact: true,
        columns: [
          { key: 'simx', label: 'SimX object', render: (r) => h('div', null, h('code', null, r.simx), h('div', null, VX.ref(r.simxRef)),
            h('div', { class: 'small' }, h('a', { href: '#/' + r.page }, pageTitle(r.page) + ' →'))) },
          { key: 'rtl', label: 'RTL module', render: (r) => (r.rtl.length ? VX.refs(r.rtl) : h('span', { class: 'muted rtl-only' }, 'none')) },
          { key: 'note', label: 'Note', render: (r) => h('div', null, r.note ? VX.rich(r.note) : null,
            h('div', { class: 'small muted' }, r.by === 'doc' ? ['Pairing named in ', VX.ref(r.doc)] : 'Same role, same name')) },
        ],
        rows,
      }));
    }
    render();
    return VX.frag(
      h('div', { class: 'rtl-hide' }, VX.callout({ kind: 'note', body: 'RTL refs are off, so the RTL column is empty. Switch **RTL refs** on in the top bar to see the matching modules.' })),
      h('div', { class: 'panel' }, h('div', { class: 'ctrl-grid' }, sel.el)),
      wrap,
      VX.callout({ kind: 'rtl', body: 'SimX is the RTL\'s timing model and is kept in lockstep with it: a change that moves RTL cycles must land with the matching SimX update, and the `model_parity` gate checks retired instructions and cycles {{AGENTS.md:94}}. The pairs above are by role and name; they are not one-to-one. The RTL splits some units into slices and blocks, and SimX has helper objects (`RegSlice`, `DelayBuffer`, `TFifo`) with no module of their own.' }),
      h('p', { class: 'muted small' }, 'Where a design doc names the pairing, the Note column links the line. For the rest, the pairing is the same role and the same name, and the RTL module line is its declaration. SimX is described as a "faithful, module-by-module twin of the RTL" in ', VX.ref('docs/designs/simx_simulator_architecture.md:27'), '.'),
    );
  }

  // ------------------------------------------------------------------ page
  VX.pages.register({
    id: 'atlas', title: 'Repo atlas', group: 'structure', order: 10, layer: 'doc',
    summary: 'What every directory is for, which layer it belongs to, and what is generated vs. source.',
    render(root, ctx) {
      root.append(
        h('style', { id: 'atlas-style' }, STYLE),
        VX.pageHead({
          kicker: 'Structure',
          title: 'Repo atlas',
          lede: 'Where things live in the Vortex repo, built from the real directory listing at `532d749`. Each entry has a role, a layer color, a few places to start reading and the page that covers it. The [[simx]] side comes first; the [[rtl]] side is one chip away.',
        }),
        VX.section({ id: 'tree', title: 'The repo as a tree',
          intro: 'Open an entry to see where to start. Filter by text or layer: matches are highlighted and their ancestors expand automatically. The layer color says what a thing **is**, so `sim/simx/kmu` is launch control even though it sits under `sim/`.' },
          treeSection(ctx),
          VX.callout({ kind: 'note', title: 'Where docs/codebase.md and the tree disagree', body: [
            'The listing was taken from the checkout, not from the doc, and the two differ in a few places:\n',
            '- `sw/kernel` has `scripts/` (linker scripts, `vxbin.py`), not the `linker/` the doc lists {{docs/codebase.md:47}}.',
            '- `perf/` is listed {{docs/codebase.md:81}} but does not exist in this checkout.',
            '- `hw/rtl/vm` and `hw/rtl/mufu` exist but are not listed, and `gfx` is listed {{docs/codebase.md:30}} but is a single file, `hw/rtl/VX_graphics.sv`.',
            '- `sim/avedsim`, `sim/firesim`, `sim/foldsim`, `sw/runtime/{aved,firesim,foldsim}` and every `sim/simx` subdirectory are missing from the doc.',
          ].join('\n') })),

        VX.section({ id: 'generated', title: 'Source versus build/',
          intro: '`configure` turns the source tree into a build tree. Knowing which files are copied, which are templates and which are generated tells you where to edit and where to run.' },
          generatedSection()),

        VX.section({ id: 'boundary', title: 'The boundary rule',
          intro: 'The install-facing software (`sw/kernel`, `sw/runtime`) and the machine models (`sim/`, `hw/`) are isolated from each other. A CI script enforces it.' },
          boundarySection()),

        VX.section({ id: 'simx-map', title: 'SimX file map',
          intro: 'Everything in `sim/simx`, grouped by role. One header and source pair per hardware block; accelerators sit in their own subdirectories and are compiled only when their knob is on.' },
          simxMapSection()),

        VX.section({ id: 'twins', title: 'SimX and RTL twins',
          intro: 'Each SimX object has an RTL module that models the same block. Use this table to jump from one world to the other.' },
          twinsSection()),
      );
    },
  });
})();
