/* Glossary registry + hover tooltip for [[term]] spans.
   Data files call VX.glossary.add('<owner>', [ ...entries ]). See SPEC.md §Glossary. */
(function () {
  'use strict';
  const VX = window.VX;

  const entries = new Map(); // id -> entry
  const index = new Map();   // lowercase key (id / term / expand / aka) -> id

  const CATEGORIES = {
    model: 'Execution model',
    hierarchy: 'Hardware hierarchy',
    launch: 'Kernel launch',
    pipeline: 'Core pipeline',
    memory: 'Memory system',
    simx: 'SimX framework',
    practice: 'Running SimX',
    config: 'Config & build',
    software: 'Software stack',
    accel: 'Accelerators & extensions',
    tooling: 'Tools & CI',
    chiplet: 'Chiplet study',
  };

  function key(s) { return String(s).trim().toLowerCase(); }

  VX.glossary = {
    CATEGORIES,

    /** Register entries. owner = the data file's page id (for provenance). First id wins. */
    add(owner, list) {
      (list || []).forEach((e) => {
        if (!e || !e.id || !e.term || !e.short) {
          VX.warn(`glossary(${owner}): entry missing id/term/short: ${JSON.stringify(e && e.id)}`);
          return;
        }
        if (entries.has(e.id)) {
          VX.warn(`glossary(${owner}): duplicate id "${e.id}" (already from ${entries.get(e.id).owner}) — ignored`);
          return;
        }
        const entry = Object.assign({ owner, category: 'model', aka: [], related: [], simx: [], rtl: [], refs: [] }, e);
        entries.set(e.id, entry);
        const keys = [e.id, e.term, e.expand].concat(e.aka || []).filter(Boolean);
        keys.forEach((k) => {
          const kk = key(k);
          if (!index.has(kk)) index.set(kk, e.id);
        });
      });
    },

    /** Look up by id, term, expansion or alias (case-insensitive). */
    get(k) {
      if (!k) return null;
      const id = index.get(key(k));
      return id ? entries.get(id) : null;
    },

    all() {
      return Array.from(entries.values()).sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
    },
  };

  // ---------- tooltip ----------
  let tipEl = null;
  let hideTimer = null;
  let current = null;

  function buildTip(entry) {
    const h = VX.h;
    const refs = [].concat(entry.simx || [], entry.refs || [], entry.rtl || []).slice(0, 4);
    return h('div', null,
      h('div', null,
        h('span', { class: 'tt-term' }, entry.term),
        entry.expand ? h('span', { class: 'tt-expand' }, ' — ' + entry.expand) : null),
      h('div', null, VX.rich(entry.short)),
      entry.cuda ? h('div', { class: 'tt-cuda' }, h('strong', null, 'CUDA / NVIDIA: '), VX.rich(entry.cuda)) : null,
      refs.length ? h('div', { class: 'tt-refs' }, refs.map((r) => VX.ref(r))) : null,
      h('a', { class: 'tt-more', href: '#/glossary/' + entry.id }, 'Open in glossary →'));
  }

  function place(target) {
    const r = target.getBoundingClientRect();
    tipEl.hidden = false;
    const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    let left = r.left + r.width / 2 - tw / 2;
    left = VX.clamp(left, 8, window.innerWidth - tw - 8);
    let top = r.bottom + 8;
    if (top + th > window.innerHeight - 8) top = r.top - th - 8;
    tipEl.style.left = left + 'px';
    tipEl.style.top = Math.max(8, top) + 'px';
  }

  function show(target) {
    const entry = VX.glossary.get(target.dataset.term);
    if (!entry) return;
    clearTimeout(hideTimer);
    if (current === target && !tipEl.hidden) return;
    current = target;
    VX.clear(tipEl).appendChild(buildTip(entry));
    place(target);
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { tipEl.hidden = true; current = null; }, 180);
  }

  VX.glossary.initTooltips = function () {
    tipEl = document.getElementById('vx-tooltip');
    if (!tipEl) return;
    document.addEventListener('mouseover', (e) => {
      const t = e.target.closest && e.target.closest('.term[data-term]');
      if (t) show(t);
      else if (e.target.closest && e.target.closest('#vx-tooltip')) clearTimeout(hideTimer);
    });
    document.addEventListener('mouseout', (e) => {
      const t = e.target.closest && (e.target.closest('.term[data-term]') || e.target.closest('#vx-tooltip'));
      if (t) scheduleHide();
    });
    document.addEventListener('focusin', (e) => {
      const t = e.target.closest && e.target.closest('.term[data-term]');
      if (t) show(t);
    });
    document.addEventListener('focusout', (e) => {
      if (e.target.closest && e.target.closest('.term[data-term]')) scheduleHide();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { tipEl.hidden = true; current = null; } });
    window.addEventListener('scroll', () => { if (!tipEl.hidden) { tipEl.hidden = true; current = null; } }, { passive: true });
  };
})();
