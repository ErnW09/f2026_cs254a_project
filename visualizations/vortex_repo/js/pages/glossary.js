/* Glossary + CUDA translation table. Owner: foundation. Reads every VX.glossary entry. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;

  function entryCard(e) {
    const related = (e.related || []).map((r) => VX.glossary.get(r)).filter(Boolean);
    return h('article', { class: 'card', id: e.id, 'data-layer': catLayer(e.category), style: { scrollMarginTop: '80px' } },
      h('div', { class: 'card-kicker' }, VX.glossary.CATEGORIES[e.category] || e.category),
      h('h3', { class: 'card-title' }, e.term, e.expand ? h('span', { class: 'muted', style: { fontWeight: 500 } }, ' — ' + e.expand) : null),
      e.aka && e.aka.length ? h('div', { class: 'small muted' }, 'Also: ' + e.aka.join(', ')) : null,
      h('div', { class: 'card-body' }, VX.richBlock(e.short), e.long ? VX.richBlock(e.long) : null),
      e.cuda ? h('div', { class: 'small' }, h('strong', null, 'CUDA / NVIDIA: '), VX.rich(e.cuda)) : null,
      VX.refs([].concat(e.simx || [], e.refs || [])),
      e.rtl && e.rtl.length ? h('div', { class: 'refs rtl-only' }, e.rtl.map((r) => VX.ref(r))) : null,
      related.length ? h('div', { class: 'small' }, 'Related: ', related.map((r, i) => [i ? ', ' : '', h('a', { href: '#/glossary/' + r.id }, r.term)])) : null,
      e.page ? h('div', { class: 'card-foot small' }, h('a', { href: '#/' + e.page }, 'Explained on its page →')) : null);
  }

  function catLayer(c) {
    return { model: 'compute', hierarchy: 'compute', launch: 'control', pipeline: 'compute', memory: 'memory', simx: 'simx', practice: 'simx',
      config: 'config', software: 'runtime', accel: 'doc', tooling: 'test', chiplet: 'chiplet' }[c] || 'doc';
  }

  VX.pages.register({
    id: 'glossary', title: 'Glossary & CUDA map', group: 'reference', order: 110, layer: 'doc',
    summary: 'Every Vortex term used on this site, with its CUDA equivalent and where it lives in the code.',
    render(root, ctx) {
      const all = VX.glossary.all();
      const cats = Object.keys(VX.glossary.CATEGORIES).filter((c) => all.some((e) => e.category === c));
      let q = '';
      let cat = 'all';
      const list = h('div', { class: 'cards', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' } });
      const count = h('span', { class: 'small muted' });

      function apply() {
        const qq = q.trim().toLowerCase();
        const shown = all.filter((e) => (cat === 'all' || e.category === cat) &&
          (!qq || [e.id, e.term, e.expand, e.short, e.cuda].concat(e.aka || []).filter(Boolean).some((s) => s.toLowerCase().includes(qq))));
        VX.clear(list).append(...shown.map(entryCard));
        count.textContent = `${shown.length} of ${all.length} terms`;
      }

      const search = h('input', { type: 'search', placeholder: 'Filter terms…', 'aria-label': 'Filter terms',
        style: { padding: '6px 10px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--surface)', color: 'var(--text)', minWidth: '240px' },
        onInput: (e) => { q = e.target.value; apply(); } });
      const catSel = VX.ui.select({ label: 'Category', value: 'all',
        options: [{ value: 'all', label: 'All categories' }].concat(cats.map((c) => ({ value: c, label: VX.glossary.CATEGORIES[c] }))),
        onChange: (v) => { cat = v; apply(); } });

      const cudaRows = all.filter((e) => e.cuda);

      root.append(
        VX.pageHead({ kicker: 'Reference', title: 'Glossary & CUDA map', lede: 'Every term used on this site. Hover a dotted term anywhere to see its entry; this page lists them all. Entries come from each page\'s glossary file.' }),
        VX.section({ id: 'rosetta', title: 'CUDA ↔ Vortex at a glance' },
          VX.table({
            columns: [
              { key: 'v', label: 'Vortex', render: (e) => h('a', { href: '#/glossary/' + e.id }, e.term) },
              { key: 'c', label: 'CUDA / NVIDIA', render: (e) => VX.rich(e.cuda) },
              { key: 's', label: 'Meaning', render: (e) => VX.rich(e.short) },
            ],
            rows: cudaRows,
          })),
        VX.section({ id: 'terms', title: 'All terms' },
          h('div', { class: 'btn-row' }, search, catSel.el, count),
          list));
      apply();
      if (ctx.anchor) {
        const el = document.getElementById(ctx.anchor);
        if (el) setTimeout(() => { el.scrollIntoView({ block: 'start' }); el.classList.add('is-active'); el.style.outline = '2px solid var(--c-compute)'; }, 0);
      }
    },
  });
})();
