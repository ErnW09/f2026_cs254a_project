/* VX core: namespace, DOM builders, event bus, persisted UI state, utilities.
   Loaded first. Every other file attaches to window.VX. No dependencies. */
(function () {
  'use strict';

  const VX = (window.VX = window.VX || {});
  VX.data = VX.data || {};

  VX.config = {
    // Vortex commit every code reference is pinned to.
    vortexCommit: '532d749cc1d44c4ad294a20bedb789bc6088ff0a',
    vortexShort: '532d749',
    vortexRepoUrl: 'https://github.com/ErnW09/f2026_chiplet_vortex',
    // Prefix used when a chip is copied, so the path pastes straight into an editor
    // opened at the project repo root.
    copyPrefix: 'vortex/',
  };

  // ---------- diagnostics (read by the selftest) ----------
  // Registered here, in the first script, so syntax errors in any later script are recorded too.
  VX.diag = { missingTerms: new Set(), badRefs: [], warnings: [], errors: [] };
  window.addEventListener('error', (e) => VX.diag.errors.push(String(e.message) + ' @ ' + (e.filename || '').split('/').slice(-3).join('/') + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => VX.diag.errors.push('unhandled rejection: ' + (e.reason && e.reason.stack || e.reason)));
  VX.warn = function (msg) {
    VX.diag.warnings.push(String(msg));
    if (window.console) console.warn('[VX]', msg);
  };

  // ---------- DOM builders ----------
  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) { child.forEach((c) => append(el, c)); return; }
    if (child instanceof Node) { el.appendChild(child); return; }
    el.appendChild(document.createTextNode(String(child)));
  }

  function setAttrs(el, attrs, isSvg) {
    if (!attrs) return;
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class' || k === 'className') {
        el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
      } else if (k === 'style' && typeof v === 'object') {
        for (const sk of Object.keys(v)) {
          if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]);
          else el.style[sk] = v[sk];
        }
      } else if (k === 'dataset') {
        for (const dk of Object.keys(v)) el.dataset[dk] = v[dk];
      } else if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === 'html') {
        el.innerHTML = v; // only for trusted, author-written strings
      } else if (k === 'text') {
        el.textContent = v;
      } else if (!isSvg && (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected')) {
        el[k] = v;
      } else {
        el.setAttribute(k, v === true ? '' : v);
      }
    }
  }

  /** h('div', {class:'x', onClick: fn}, child, [children], 'text') -> HTMLElement */
  VX.h = function (tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs instanceof Node || Array.isArray(attrs) || typeof attrs !== 'object' || attrs === null) {
      children.unshift(attrs);
      attrs = null;
    }
    setAttrs(el, attrs, false);
    append(el, children);
    return el;
  };

  const SVGNS = 'http://www.w3.org/2000/svg';
  /** s('rect', {x, y, width, height, class}) -> SVGElement */
  VX.s = function (tag, attrs, ...children) {
    const el = document.createElementNS(SVGNS, tag);
    if (attrs instanceof Node || Array.isArray(attrs) || typeof attrs !== 'object' || attrs === null) {
      children.unshift(attrs);
      attrs = null;
    }
    setAttrs(el, attrs, true);
    append(el, children);
    return el;
  };

  VX.frag = function (...children) {
    const f = document.createDocumentFragment();
    append(f, children);
    return f;
  };

  VX.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  // ---------- event bus ----------
  const listeners = {};
  /** VX.on('overlay', fn) -> unsubscribe function. Prefer ctx.on() inside pages. */
  VX.on = function (evt, fn) {
    (listeners[evt] = listeners[evt] || new Set()).add(fn);
    return () => listeners[evt] && listeners[evt].delete(fn);
  };
  VX.emit = function (evt, payload) {
    (listeners[evt] || []).forEach((fn) => {
      try { fn(payload); } catch (e) { console.error(e); }
    });
  };

  // ---------- persisted UI state (localStorage is optional) ----------
  const store = {
    get(k, dflt) {
      try { const v = localStorage.getItem('vx.' + k); return v == null ? dflt : JSON.parse(v); } catch (e) { return dflt; }
    },
    set(k, v) { try { localStorage.setItem('vx.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };
  VX.store = store;

  VX.state = {
    overlay: store.get('overlay', false),
    rtl: store.get('rtl', true),
    theme: store.get('theme', null), // null = follow system
  };

  /** Set a global UI flag ('overlay' | 'rtl' | 'theme'); updates body classes and emits the event. */
  VX.setState = function (key, value) {
    VX.state[key] = value;
    store.set(key, value);
    VX.applyState();
    VX.emit(key, value);
  };

  VX.applyState = function () {
    document.body.classList.toggle('overlay-on', !!VX.state.overlay);
    document.body.classList.toggle('rtl-on', !!VX.state.rtl);
    if (VX.state.theme) document.documentElement.setAttribute('data-theme', VX.state.theme);
    else document.documentElement.removeAttribute('data-theme');
  };

  VX.isDark = function () {
    if (VX.state.theme) return VX.state.theme === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  };

  // ---------- utilities ----------
  VX.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  VX.range = (n) => Array.from({ length: n }, (_, i) => i);
  VX.fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n));
  VX.slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  VX.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  let toastTimer = null;
  VX.toast = function (msg) {
    const el = document.getElementById('vx-toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 1600);
  };

  VX.copy = function (text) {
    const done = () => VX.toast('Copied ' + text);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done, () => fallback());
        return;
      }
    } catch (e) { /* fall through */ }
    fallback();
    function fallback() {
      const ta = VX.h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { VX.toast(text); }
      ta.remove();
    }
  };
})();
