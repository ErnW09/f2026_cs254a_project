/* Reusable UI components. Every function returns a DOM node (or {el, ...api}).
   Strings passed as `body`/`intro`/cell values are rendered with VX.rich / VX.richBlock. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;

  function content(x, block) {
    if (x == null) return null;
    if (x instanceof Node) return x;
    if (Array.isArray(x)) return x.map((c) => content(c, block));
    if (typeof x === 'function') return content(x(), block);
    return block ? VX.richBlock(x) : VX.rich(x);
  }
  VX.content = content;

  // ---------- page structure ----------
  /** Page header: kicker (small caps), title (h1), lede (one or two sentences). */
  VX.pageHead = function ({ kicker, title, lede }) {
    return h('header', { class: 'page-head' },
      kicker ? h('div', { class: 'page-kicker' }, kicker) : null,
      h('h1', null, title),
      lede ? h('div', { class: 'page-lede' }, content(lede, true)) : null);
  };

  /** A titled, anchorable section. Appears in the right-hand table of contents. */
  VX.section = function ({ id, title, intro, cls }, ...children) {
    const sid = id || VX.slug(title);
    return h('section', { class: ['vx-section', cls], id: sid, 'data-title': title },
      h('h2', null, title, h('a', { class: 'anchor', href: '#' + (VX.router ? VX.router.current() : '') + '/' + sid, 'aria-label': 'Link to section' }, '#')),
      intro ? h('div', { class: 'section-intro' }, content(intro, true)) : null,
      children);
  };

  const CALLOUT_TITLES = { note: 'Note', tip: 'Key idea', warn: 'Pitfall', rtl: 'RTL counterpart', chiplet: 'Chiplet study', simx: 'SimX' };
  /** kind: note | tip | warn | simx | rtl (hidden when RTL refs are off) | chiplet (shown only with the overlay on). */
  VX.callout = function ({ kind = 'note', title, body, always }) {
    const cls = ['callout', 'callout--' + kind];
    if (!always && kind === 'chiplet') cls.push('chiplet-only');
    if (!always && kind === 'rtl') cls.push('rtl-only');
    return h('div', { class: cls },
      h('div', { class: 'callout-title' }, content(title || CALLOUT_TITLES[kind] || 'Note')),
      h('div', null, content(body, true)));
  };

  /** Card. layer sets the accent color (app|runtime|control|compute|memory|simx|config|kernel|rtl|test|doc|chiplet). */
  VX.card = function ({ id, title, kicker, layer, body, refs, foot, onClick, href }) {
    const el = h(href ? 'a' : 'div', {
      class: ['card', (onClick || href) && 'is-clickable'], id, 'data-layer': layer, href,
      onClick, tabindex: onClick ? '0' : null,
      onKeydown: onClick ? (e) => { if (e.key === 'Enter') onClick(e); } : null,
      style: href ? { color: 'inherit', textDecoration: 'none' } : null,
    },
      kicker ? h('div', { class: 'card-kicker' }, kicker) : null,
      title ? h('h3', { class: 'card-title' }, content(title)) : null,
      body ? h('div', { class: 'card-body' }, content(body, true)) : null,
      refs && refs.length ? VX.refs(refs) : null,
      foot ? h('div', { class: 'card-foot' }, content(foot)) : null);
    return el;
  };
  VX.cards = (list) => h('div', { class: 'cards' }, list.map((c) => (c instanceof Node ? c : VX.card(c))));

  /** Table. columns: [{key, label, num, render(row) -> Node|string}]. rows: objects. */
  VX.table = function ({ columns, rows, onRowClick, rowClass, compact }) {
    const thead = h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'num' : null }, content(c.label)))));
    const tbody = h('tbody', null, rows.map((row, i) => h('tr', {
      class: [rowClass && rowClass(row, i)], style: onRowClick ? { cursor: 'pointer' } : null,
      onClick: onRowClick ? () => onRowClick(row, i) : null,
    }, columns.map((c) => {
      const v = c.render ? c.render(row, i) : row[c.key];
      return h('td', { class: c.num ? 'num' : null }, content(v));
    }))));
    const table = h('table', { class: 'vx-table', style: compact ? { fontSize: '.84rem' } : null }, thead, tbody);
    return h('div', { class: 'table-wrap' }, table);
  };

  /** Tabs. tabs: [{id, label, render: () => Node}]. Panels render lazily on first open. */
  VX.tabs = function (tabs, { initial = 0, onChange } = {}) {
    const list = h('div', { class: 'tab-list', role: 'tablist' });
    const panels = h('div');
    const rendered = {};
    const btns = tabs.map((t, i) => h('button', {
      class: 'tab-btn', role: 'tab', 'aria-selected': 'false', onClick: () => select(i),
    }, t.label));
    btns.forEach((b) => list.appendChild(b));
    const panelEls = tabs.map(() => h('div', { class: 'tab-panel', role: 'tabpanel', hidden: true }));
    panelEls.forEach((p) => panels.appendChild(p));
    function select(i) {
      btns.forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
      panelEls.forEach((p, j) => { p.hidden = i !== j; });
      if (!rendered[i]) { rendered[i] = true; panelEls[i].appendChild(content(tabs[i].render())); }
      if (onChange) onChange(i, tabs[i]);
    }
    const el = h('div', { class: 'tabs' }, list, panels);
    select(initial);
    el.select = select;
    return el;
  };

  // ---------- code blocks ----------
  const KW = {
    cpp: /\b(?:auto|bool|break|case|class|const|constexpr|continue|default|do|else|enum|false|for|if|inline|namespace|nullptr|private|protected|public|return|static|static_assert|struct|switch|template|this|true|typename|uint8_t|uint16_t|uint32_t|uint64_t|int|unsigned|void|while|using|virtual|override|std|size_t|float|double|char|__kernel)\b/,
    sh: /\b(?:cd|make|export|if|then|fi|for|do|done|echo|mkdir)\b/,
    toml: /\b(?:true|false)\b/,
    sv: /\b(?:module|endmodule|input|output|logic|wire|reg|always_ff|always_comb|assign|begin|end|if|else|localparam|parameter|interface|endinterface|generate|endgenerate)\b/,
  };

  function highlightLine(text, lang) {
    if (!lang || lang === 'none') return [document.createTextNode(text)];
    const out = [];
    const commentRe = lang === 'sh' || lang === 'toml' ? /#.*$/ : /\/\/.*$/;
    const re = new RegExp(`(${commentRe.source})|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')|(${KW[lang] ? KW[lang].source : '(?!)'})|(\\b\\d+(?:\\.\\d+)?\\b)|(^\\s*#\\s*\\w+)`, 'g');
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
      const cls = m[1] ? 'tok-c' : m[2] ? 'tok-s' : m[3] ? 'tok-k' : m[4] ? 'tok-n' : 'tok-p';
      out.push(h('span', { class: cls }, m[0]));
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < text.length) out.push(document.createTextNode(text.slice(last)));
    return out;
  }

  function expandLines(spec) {
    const set = new Set();
    (spec || []).forEach((x) => {
      if (typeof x === 'number') set.add(x);
      else if (typeof x === 'string' && /^\d+-\d+$/.test(x)) {
        const [a, b] = x.split('-').map(Number);
        for (let i = a; i <= b; i++) set.add(i);
      }
    });
    return set;
  }

  /** Code excerpt with real line numbers.
      {title, ref:'path:start', code:'...', lang:'cpp'|'sh'|'toml'|'sv'|'none', start, highlight:[12,'14-16'], onLineClick(lineNo)}
      Returns el with el.highlight([...]) to re-highlight. */
  VX.codeblock = function ({ title, ref, code, lang = 'cpp', start, highlight, onLineClick }) {
    const r = ref ? VX.parseRef(ref) : null;
    const first = start || (r && r.line) || 1;
    const lines = String(code).replace(/\n$/, '').split('\n');
    const lineEls = lines.map((t, i) => {
      const n = first + i;
      return h('span', {
        class: ['code-line', onLineClick && 'is-clickable'], 'data-line': n,
        onClick: onLineClick ? () => onLineClick(n) : null,
      }, h('span', { class: 'ln' }, String(n)), highlightLine(t, lang));
    });
    const pre = h('pre', null, lineEls.map((l) => [l, '\n']));
    const el = h('div', { class: 'codeblock' },
      (title || ref) ? h('div', { class: 'codeblock-head' }, title ? h('span', null, content(title)) : null, ref ? VX.ref(ref) : null) : null,
      pre);
    el.highlight = function (spec) {
      const set = expandLines(spec);
      lineEls.forEach((l) => l.classList.toggle('is-hl', set.has(+l.dataset.line)));
    };
    el.highlight(highlight);
    return el;
  };

  // ---------- controls ----------
  VX.ui = {};

  /** Slider. Pass `values` (array) for a non-linear scale, e.g. [1,2,4,8,16]. */
  VX.ui.slider = function ({ label, min = 0, max = 10, step = 1, value, values, format, hint, onInput }) {
    const fmt = format || ((v) => String(v));
    const useList = Array.isArray(values);
    const toIdx = (v) => Math.max(0, values.indexOf(v));
    const input = h('input', { type: 'range', min: useList ? 0 : min, max: useList ? values.length - 1 : max, step: useList ? 1 : step,
      value: useList ? toIdx(value) : value, 'aria-label': label });
    const out = h('span', { class: 'ctrl-value' });
    const get = () => (useList ? values[+input.value] : +input.value);
    const sync = () => { out.textContent = fmt(get()); };
    input.addEventListener('input', () => { sync(); if (onInput) onInput(get()); });
    sync();
    const el = h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, content(label)), out), input,
      hint ? h('span', { class: 'ctrl-hint' }, content(hint)) : null);
    return { el, get, set(v) { input.value = useList ? toIdx(v) : v; sync(); }, input };
  };

  /** Select. options: ['a','b'] or [{value, label}]. */
  VX.ui.select = function ({ label, options, value, hint, onChange }) {
    const opts = options.map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) }));
    const sel = h('select', { 'aria-label': label }, opts.map((o) => h('option', { value: String(o.value) }, o.label)));
    sel.value = String(value != null ? value : opts[0].value);
    const get = () => { const o = opts.find((x) => String(x.value) === sel.value); return o ? o.value : sel.value; };
    sel.addEventListener('change', () => onChange && onChange(get()));
    const el = h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, content(label))), sel,
      hint ? h('span', { class: 'ctrl-hint' }, content(hint)) : null);
    return { el, get, set(v) { sel.value = String(v); }, input: sel };
  };

  VX.ui.toggle = function ({ label, value, hint, onChange }) {
    const input = h('input', { type: 'checkbox' });
    input.checked = !!value;
    input.addEventListener('change', () => onChange && onChange(input.checked));
    const el = h('label', { class: 'ctrl ctrl--toggle switch' }, input, h('span', { class: 'switch-track' }),
      h('span', null, content(label), hint ? h('span', { class: 'ctrl-hint' }, ' ', content(hint)) : null));
    return { el, get: () => input.checked, set(v) { input.checked = !!v; }, input };
  };

  VX.ui.number = function ({ label, value, min, max, step = 1, hint, onChange }) {
    const input = h('input', { type: 'number', value, min, max, step, 'aria-label': label });
    const get = () => +input.value;
    input.addEventListener('change', () => onChange && onChange(get()));
    const el = h('label', { class: 'ctrl' }, h('span', { class: 'ctrl-label' }, h('span', null, content(label))), input,
      hint ? h('span', { class: 'ctrl-hint' }, content(hint)) : null);
    return { el, get, set(v) { input.value = v; }, input };
  };

  VX.ui.button = function ({ label, onClick, primary, title }) {
    return h('button', { class: ['btn', primary && 'btn--primary'], onClick, title, type: 'button' }, content(label));
  };

  /** Panel of controls: VX.ui.panel('Configuration', [slider, select, ...]) — accepts control objects or nodes. */
  VX.ui.panel = function (title, controls, extra) {
    return h('div', { class: 'panel' },
      title ? h('div', { class: 'panel-title' }, title) : null,
      h('div', { class: 'ctrl-grid' }, (controls || []).map((c) => (c && c.el ? c.el : c))),
      extra || null);
  };

  /** Metric tiles. items: [{id, label, value}]. Returns {el, set(id, value)}. */
  VX.ui.metrics = function (items) {
    const map = {};
    const el = h('div', { class: 'metrics' }, items.map((it) => {
      const v = h('span', { class: 'metric-value' }, it.value != null ? String(it.value) : '—');
      map[it.id] = v;
      return h('div', { class: 'metric', title: it.title || null }, h('span', { class: 'metric-label' }, content(it.label)), v);
    }));
    return { el, set(id, value) { if (map[id]) map[id].textContent = typeof value === 'number' ? VX.fmt(value) : String(value); } };
  };

  /** Legend. items: [{label, layer}] or [{label, color}]. */
  VX.legend = function (items) {
    return h('div', { class: 'legend' }, items.map((it) => h('span', { class: 'legend-item', 'data-layer': it.layer || null },
      h('span', { class: 'legend-swatch', style: it.color ? { background: it.color } : null }), content(it.label))));
  };

  VX.pill = (label, layer) => h('span', { class: 'pill', 'data-layer': layer || null }, content(label));

  // ---------- stepper ----------
  /** Step-through narrative.
      steps: [{title, tag, body (rich block), refs:[specs], rtl:[specs]}]
      onStep(i, step) lets the page highlight its diagram. Pass ctx so autoplay is cleaned up on navigation. */
  VX.stepper = function ({ steps, onStep, autoplayMs = 3200, ctx, title }) {
    let i = 0;
    let timer = null;
    const count = h('span', { class: 'stepper-count' });
    const dots = h('div', { class: 'stepper-dots' }, steps.map((s, j) => h('button', {
      class: 'stepper-dot', title: s.title, 'aria-label': 'Step ' + (j + 1) + ': ' + s.title, onClick: () => { stop(); go(j); },
    })));
    const body = h('div', { class: 'stepper-body' });
    const prevB = VX.ui.button({ label: '← Prev', onClick: () => { stop(); go(i - 1); } });
    const nextB = VX.ui.button({ label: 'Next →', primary: true, onClick: () => { stop(); go(i + 1); } });
    const playB = VX.ui.button({ label: '▶ Play', onClick: () => (timer ? stop() : play()) });
    const el = h('div', { class: 'stepper', tabindex: '0', onKeydown: (e) => {
      if (e.key === 'ArrowRight') { stop(); go(i + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { stop(); go(i - 1); e.preventDefault(); }
    } },
      h('div', { class: 'stepper-head' }, title ? h('strong', { style: { marginRight: '6px' } }, title) : null, count, dots, prevB, playB, nextB),
      body);

    function render() {
      const s = steps[i];
      count.textContent = `${i + 1} / ${steps.length}`;
      Array.from(dots.children).forEach((d, j) => { d.classList.toggle('is-active', j === i); d.classList.toggle('is-done', j < i); });
      VX.clear(body).append(
        h('div', { class: 'stepper-title' }, s.tag ? VX.pill(s.tag, s.layer) : null, h('span', null, content(s.title))),
        h('div', null, content(s.body, true)),
        VX.refs(s.refs) || '',
        s.rtl && s.rtl.length ? h('div', { class: 'rtl-only refs' }, h('span', { class: 'small muted', style: { alignSelf: 'center' } }, 'RTL counterpart:'), s.rtl.map((r) => VX.ref(r))) : '');
      prevB.disabled = i === 0;
      nextB.disabled = i === steps.length - 1;
      if (onStep) onStep(i, s);
    }
    function go(j) { i = VX.clamp(j, 0, steps.length - 1); render(); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } playB.textContent = '▶ Play'; }
    function play() {
      if (i >= steps.length - 1) go(0);
      playB.textContent = '❚❚ Pause';
      timer = setInterval(() => { if (i >= steps.length - 1) stop(); else go(i + 1); }, autoplayMs);
    }
    if (ctx) ctx.onCleanup(stop);
    render();
    return { el, go, next: () => go(i + 1), prev: () => go(i - 1), index: () => i, stop };
  };
})();
