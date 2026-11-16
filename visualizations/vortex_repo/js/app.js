/* Boot: wire the top-bar toggles, build nav, start the router.
   index.html?selftest=1 renders every page once and writes a JSON report into <pre id="vx-selftest">
   (read by tools/selftest.sh through headless Chrome --dump-dom). */
(function () {
  'use strict';
  const VX = window.VX;

  const errors = VX.diag.errors; // listeners live in base.js so script parse errors are caught
  const origError = console.error.bind(console);
  console.error = function (...args) { errors.push(args.map((a) => (a && a.stack) || String(a)).join(' ')); origError(...args); };

  function initToggles() {
    const rtl = document.getElementById('vx-toggle-rtl');
    const ov = document.getElementById('vx-toggle-overlay');
    const theme = document.getElementById('vx-theme');
    rtl.checked = !!VX.state.rtl;
    ov.checked = !!VX.state.overlay;
    rtl.addEventListener('change', () => VX.setState('rtl', rtl.checked));
    ov.addEventListener('change', () => VX.setState('overlay', ov.checked));
    theme.addEventListener('click', () => VX.setState('theme', VX.isDark() ? 'light' : 'dark'));
    document.getElementById('vx-menu').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  }

  const EXPECTED_PAGES = ['overview', 'atlas', 'hierarchy', 'launch', 'pipeline', 'memory', 'simx', 'practice', 'controls', 'software', 'subsystems', 'glossary'];

  function selftest() {
    const report = { pages: {}, errors: [], warnings: [], missingTerms: [], badRefs: [], glossaryCount: 0,
      missingPages: EXPECTED_PAGES.filter((id) => !VX.pages.get(id)), loadErrors: errors.slice() };
    const only = new URLSearchParams(location.search).get('page');
    const list = VX.pages.all().filter((p) => !only || p.id === only);
    let i = 0;
    function next() {
      if (i >= list.length) return finish();
      const p = list[i++];
      const before = { e: errors.length, m: VX.diag.missingTerms.size, b: VX.diag.badRefs.length, w: VX.diag.warnings.length };
      const missingBefore = new Set(VX.diag.missingTerms);
      VX.router.renderPage(p.id, null);
      const root = document.getElementById('vx-page');
      // also open every tab so lazily rendered panels are exercised
      root.querySelectorAll('.tabs').forEach((t) => { const n = t.querySelectorAll('.tab-btn').length; for (let k = 0; k < n; k++) t.select(k); t.select(0); });
      // toggle the overlay on and off to exercise listeners
      VX.setState('overlay', true); VX.setState('overlay', false);
      setTimeout(() => {
        report.pages[p.id] = {
          stub: !!p.stub,
          textLength: root.textContent.length,
          sections: root.querySelectorAll('section.vx-section').length,
          svgs: root.querySelectorAll('svg.diagram').length,
          refs: root.querySelectorAll('.ref').length,
          terms: root.querySelectorAll('.term[data-term]').length,
          newErrors: errors.slice(before.e),
          newMissingTerms: Array.from(VX.diag.missingTerms).filter((t) => !missingBefore.has(t)),
          newBadRefs: VX.diag.badRefs.slice(before.b),
          newWarnings: VX.diag.warnings.slice(before.w),
        };
        next();
      }, 400);
    }
    function finish() {
      report.errors = errors.slice();
      report.warnings = VX.diag.warnings.slice();
      report.missingTerms = Array.from(VX.diag.missingTerms);
      report.badRefs = VX.diag.badRefs.slice();
      report.glossaryCount = VX.glossary.all().length;
      const pre = VX.h('pre', { id: 'vx-selftest' }, JSON.stringify(report, null, 1));
      document.body.appendChild(pre);
    }
    next();
  }

  function boot() {
    // URL overrides for screenshots/tests (not persisted): ?overlay=1&rtl=0&theme=dark
    const qp = new URLSearchParams(location.search);
    if (qp.has('overlay')) VX.state.overlay = qp.get('overlay') === '1';
    if (qp.has('rtl')) VX.state.rtl = qp.get('rtl') === '1';
    if (qp.has('theme')) VX.state.theme = qp.get('theme');
    VX.applyState();
    initToggles();
    VX.glossary.initTooltips();
    VX.router.buildNav();
    VX.router.initSearch();
    if (new URLSearchParams(location.search).get('selftest')) selftest();
    else VX.router.start();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
