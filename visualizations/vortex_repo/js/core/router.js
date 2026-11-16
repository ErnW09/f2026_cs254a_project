/* Page registry, hash router (#/<page>/<section>), sidebar nav, table of contents, search.
   Pages call VX.pages.register({...}) — see SPEC.md §Page contract. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;

  const GROUPS = [
    { id: 'start', label: 'Start' },
    { id: 'structure', label: 'Structure' },
    { id: 'execution', label: 'Execution' },
    { id: 'simx', label: 'SimX simulator' },
    { id: 'controls', label: 'Controls & software' },
    { id: 'reference', label: 'Reference' },
  ];
  const pages = new Map();

  VX.pages = {
    GROUPS,
    /** {id, title, group, order, layer, summary, stub, render(root, ctx) -> optional cleanup fn} */
    register(p) {
      if (!p || !p.id || typeof p.render !== 'function') { VX.warn('pages.register: bad page ' + (p && p.id)); return; }
      const existing = pages.get(p.id);
      if (existing && !existing.stub && !p.stub) VX.warn('pages.register: duplicate page id ' + p.id);
      if (existing && !existing.stub && p.stub) return; // never let a stub replace a real page
      pages.set(p.id, Object.assign({ group: 'reference', order: 100, layer: null }, p));
    },
    get: (id) => pages.get(id),
    all: () => Array.from(pages.values()).sort((a, b) => a.order - b.order),
  };

  // ---------- routing ----------
  let currentId = null;
  let cleanups = [];

  function parseHash() {
    const raw = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
    const [id, ...rest] = raw.split('/');
    return { id: id || 'overview', anchor: rest.join('/') || null };
  }

  function makeCtx(anchor) {
    const ctx = {
      anchor,
      onCleanup(fn) { cleanups.push(fn); },
      interval(fn, ms) { const t = setInterval(fn, ms); cleanups.push(() => clearInterval(t)); return t; },
      timeout(fn, ms) { const t = setTimeout(fn, ms); cleanups.push(() => clearTimeout(t)); return t; },
      /** rAF loop: fn(timestamp) is called every frame until it returns false or the page is left. */
      raf(fn) {
        let id = null, alive = true;
        const loop = (t) => { if (!alive) return; if (fn(t) === false) return; id = requestAnimationFrame(loop); };
        id = requestAnimationFrame(loop);
        cleanups.push(() => { alive = false; if (id) cancelAnimationFrame(id); });
      },
      /** Subscribe to a VX event ('overlay' | 'rtl' | 'theme'); unsubscribed on navigation. */
      on(evt, fn) { cleanups.push(VX.on(evt, fn)); },
    };
    return ctx;
  }

  function runCleanups() {
    cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    cleanups = [];
  }

  function renderPage(id, anchor) {
    const root = document.getElementById('vx-page');
    const page = pages.get(id) || pages.get('overview');
    if (!page) return;
    const sameAsBefore = currentId === page.id;
    if (!sameAsBefore) {
      runCleanups();
      VX.clear(root);
      currentId = page.id;
      const ctx = makeCtx(anchor);
      try {
        const ret = page.render(root, ctx);
        if (typeof ret === 'function') cleanups.push(ret);
      } catch (e) {
        console.error(e);
        VX.diag.warnings.push('render error in ' + page.id + ': ' + (e && e.stack || e));
        root.appendChild(h('div', { class: 'err' }, 'This page failed to render:\n' + (e && e.stack || e)));
      }
      document.title = page.title + ' · Vortex Repo Explorer';
      buildToc(root);
      updateNav();
    }
    if (anchor) {
      const target = document.getElementById(anchor);
      if (target) {
        target.scrollIntoView({ block: 'start' });
        if (target.tagName === 'DETAILS') target.open = true;
      }
    } else if (!sameAsBefore) {
      window.scrollTo(0, 0);
    }
    document.body.classList.remove('nav-open');
  }

  VX.router = {
    current: () => currentId,
    go(id, anchor) { location.hash = '#/' + id + (anchor ? '/' + anchor : ''); },
    start() {
      window.addEventListener('hashchange', () => { const r = parseHash(); renderPage(r.id, r.anchor); });
      const r = parseHash();
      renderPage(r.id, r.anchor);
    },
    /** Force a re-render of the current page (e.g. after a global toggle that a page cannot handle live). */
    refresh() { const id = currentId; currentId = null; renderPage(id, null); },
    renderPage,
  };

  // ---------- nav ----------
  const LAYER_DOT = { app: '--c-app', runtime: '--c-runtime', control: '--c-control', compute: '--c-compute', memory: '--c-memory', simx: '--c-simx', config: '--c-config', kernel: '--c-kernel', rtl: '--c-rtl', test: '--c-test', doc: '--c-doc', chiplet: '--c-chiplet' };

  VX.router.buildNav = function () {
    const nav = VX.clear(document.getElementById('vx-nav'));
    GROUPS.forEach((g) => {
      const ps = VX.pages.all().filter((p) => p.group === g.id);
      if (!ps.length) return;
      nav.appendChild(h('div', { class: 'nav-group' },
        h('div', { class: 'nav-group-title' }, g.label),
        ps.map((p) => h('a', {
          class: ['nav-link', p.stub && 'is-stub'], href: '#/' + p.id, 'data-page': p.id,
          title: p.summary || p.title,
        }, h('span', { class: 'nav-dot', style: p.layer ? { '--dot': `var(${LAYER_DOT[p.layer]})` } : null }), p.title))));
    });
    updateNav();
  };

  function updateNav() {
    document.querySelectorAll('.nav-link').forEach((a) => a.classList.toggle('is-active', a.dataset.page === currentId));
  }

  // ---------- table of contents ----------
  let tocObserver = null;
  function buildToc(root) {
    const toc = VX.clear(document.getElementById('vx-toc'));
    if (tocObserver) { tocObserver.disconnect(); tocObserver = null; }
    const secs = Array.from(root.querySelectorAll('section.vx-section[id]')).filter((s) => !s.closest('.tab-panel'));
    if (secs.length < 2) return;
    toc.appendChild(h('div', { class: 'toc-title' }, 'On this page'));
    const links = secs.map((s) => h('a', { href: '#/' + currentId + '/' + s.id, 'data-sec': s.id,
      class: s.classList.contains('chiplet-only') ? 'chiplet-only' : s.classList.contains('rtl-only') ? 'rtl-only' : null }, s.dataset.title || s.id));
    links.forEach((l) => toc.appendChild(l));
    if ('IntersectionObserver' in window) {
      tocObserver = new IntersectionObserver((ents) => {
        ents.forEach((e) => {
          if (e.isIntersecting) links.forEach((l) => l.classList.toggle('is-active', l.dataset.sec === e.target.id));
        });
      }, { rootMargin: '-80px 0px -70% 0px' });
      secs.forEach((s) => tocObserver.observe(s));
    }
  }

  // ---------- search ----------
  VX.router.initSearch = function () {
    const input = document.getElementById('vx-search');
    const box = document.getElementById('vx-search-results');
    let items = [];
    let active = -1;

    function score(hay, q) {
      hay = hay.toLowerCase();
      if (hay === q) return 100;
      if (hay.startsWith(q)) return 60;
      const i = hay.indexOf(q);
      return i < 0 ? 0 : 30 - Math.min(20, i / 4);
    }

    function search(q) {
      q = q.trim().toLowerCase();
      if (!q) return [];
      const res = [];
      VX.pages.all().forEach((p) => {
        const sc = Math.max(score(p.title, q) + 5, score(p.summary || '', q) * 0.5);
        if (sc > 0) res.push({ sc, kind: 'page', label: p.title, desc: p.summary || '', href: '#/' + p.id });
      });
      VX.glossary.all().forEach((e) => {
        const sc = Math.max(score(e.term, q) + 10, score(e.expand || '', q), ...(e.aka || []).map((a) => score(a, q)), score(e.short, q) * 0.4);
        if (sc > 0) res.push({ sc, kind: 'term', label: e.term + (e.expand ? ' — ' + e.expand : ''), desc: e.short, href: '#/glossary/' + e.id });
      });
      return res.sort((a, b) => b.sc - a.sc).slice(0, 12);
    }

    function render() {
      VX.clear(box);
      items.forEach((it, i) => box.appendChild(h('a', { class: ['search-item', i === active && 'is-active'], href: it.href, role: 'option',
        onMousedown: (e) => e.preventDefault(), onClick: close },
      h('span', { class: 'si-kind' }, it.kind), it.label,
      h('span', { class: 'si-desc' }, it.desc.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a).replace(/\{\{([^}|]+)(?:\|([^}]+))?\}\}/g, (m, a, b) => b || a).replace(/[`*]/g, '').slice(0, 140)))));
      box.classList.toggle('open', items.length > 0);
    }
    function close() { box.classList.remove('open'); active = -1; }

    input.addEventListener('input', () => { items = search(input.value); active = items.length ? 0 : -1; render(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); e.preventDefault(); }
      else if (e.key === 'Enter' && items[active]) { location.hash = items[active].href; input.blur(); close(); }
      else if (e.key === 'Escape') { input.blur(); close(); }
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('focus', () => { if (items.length) box.classList.add('open'); });
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== input && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
        e.preventDefault(); input.focus();
      }
    });
  };
})();
