/* Rich text mini-markup, code-reference chips and glossary term spans.

   VX.rich(str)      -> DocumentFragment (inline)
   VX.richBlock(str) -> DocumentFragment (paragraphs, "- " bullet lists, "1. " numbered lists)

   Markup (see SPEC.md §Rich text):
     `code`                     inline code
     **bold**                   bold (may contain other markup)
     [[kmu]]  [[kmu|the KMU]]   glossary term (id, term or alias) with hover tooltip
     {{sim/simx/kmu/kmu.cpp:138}}            code chip (path relative to vortex/)
     {{sim/simx/kmu/kmu.cpp:131-158|grid walk}}  chip with a line range and label
     {{project/docs/checkin.md}}             file in the CS254A project repo
     [label](#/launch/kmu)      internal link;  [label](https://...) external link
   All text is inserted as text nodes, never as HTML. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;

  // ---------- code reference chips ----------
  const KIND_LABEL = { simx: 'SimX', rtl: 'RTL', sw: 'SW', kernel: 'KERNEL', cfg: 'CFG', test: 'TEST', doc: 'DOC', proj: 'PROJ' };

  function kindOf(path) {
    if (path.startsWith('project/')) return 'proj';
    if (path.startsWith('sim/simx/') || path.startsWith('sim/common/') || path === 'sim/simx') return 'simx';
    if (path.startsWith('sim/')) return 'rtl';
    if (path.startsWith('hw/')) return 'rtl';
    if (path.startsWith('sw/kernel/')) return 'kernel';
    if (path.startsWith('sw/')) return 'sw';
    if (/^(VX_config\.toml|VX_types\.toml|configure|config\.mk\.in|Makefile\.in|profiles\/)/.test(path)) return 'cfg';
    if (path.startsWith('tests/') || path.startsWith('ci/')) return 'test';
    return 'doc';
  }

  /** Parse 'path', 'path:12', 'path:12-30', optionally '|label', or {path,line,end,label,kind}. */
  VX.parseRef = function (spec) {
    if (spec && typeof spec === 'object') {
      return { path: spec.path, line: spec.line || null, end: spec.end || null, label: spec.label || null, kind: spec.kind || kindOf(spec.path || '') };
    }
    let s = String(spec).trim();
    let label = null;
    const bar = s.indexOf('|');
    if (bar >= 0) { label = s.slice(bar + 1).trim(); s = s.slice(0, bar).trim(); }
    let line = null, end = null;
    const m = s.match(/^(.*?):(\d+)(?:-(\d+))?$/);
    if (m) { s = m[1]; line = +m[2]; end = m[3] ? +m[3] : null; }
    return { path: s, line, end, label, kind: kindOf(s) };
  };

  VX.refUrl = function (r) {
    if (r.kind === 'proj') return null;
    const isDir = r.path.endsWith('/');
    let url = `${VX.config.vortexRepoUrl}/${isDir ? 'tree' : 'blob'}/${VX.config.vortexCommit}/${r.path.replace(/\/$/, '')}`;
    if (r.line && !isDir) url += `#L${r.line}` + (r.end ? `-L${r.end}` : '');
    return url;
  };

  VX.refText = function (r) {
    const base = r.path.endsWith('/') ? r.path : r.path.split('/').pop();
    return base + (r.line ? ':' + r.line + (r.end ? '-' + r.end : '') : '');
  };

  /** Code chip. Click the path to copy "vortex/<path>:<line>"; click ↗ to open on GitHub at the pinned commit. */
  VX.ref = function (spec, opts) {
    const r = VX.parseRef(spec);
    opts = opts || {};
    if (!r.path || !/^[\w.\-\/+]+$/.test(r.path)) {
      VX.diag.badRefs.push(String(typeof spec === 'object' ? JSON.stringify(spec) : spec));
      return h('code', { class: 'term--missing' }, String(r.path || spec));
    }
    const full = r.kind === 'proj' ? r.path.replace(/^project\//, '') : VX.config.copyPrefix + r.path;
    const copyText = full + (r.line ? ':' + r.line : '');
    const url = VX.refUrl(r);
    const label = opts.label || r.label || (opts.full ? r.path + (r.line ? ':' + r.line + (r.end ? '-' + r.end : '') : '') : VX.refText(r));
    return h('span', { class: 'ref ref--' + r.kind, title: (r.kind === 'proj' ? 'project repo: ' : 'vortex/') + r.path.replace(/^project\//, '') + (r.line ? ':' + r.line + (r.end ? '-' + r.end : '') : '') },
      h('span', { class: 'ref-kind' }, KIND_LABEL[r.kind] || 'FILE'),
      h('span', { class: 'ref-path', role: 'button', tabindex: '0',
        onClick: () => VX.copy(copyText),
        onKeydown: (e) => { if (e.key === 'Enter') VX.copy(copyText); } }, label),
      url ? h('a', { class: 'ref-open', href: url, target: '_blank', rel: 'noopener', title: 'Open on GitHub @ ' + VX.config.vortexShort, 'aria-label': 'Open on GitHub' }, '↗') : null);
  };

  /** A row of chips from an array of specs. */
  VX.refs = function (list, opts) {
    if (!list || !list.length) return null;
    return h('div', { class: 'refs' }, list.map((r) => VX.ref(r, opts)));
  };

  // ---------- glossary term spans ----------
  VX.term = function (k, label) {
    const e = VX.glossary.get(k);
    if (!e) {
      VX.diag.missingTerms.add(String(k));
      return h('span', { class: 'term term--missing', title: 'glossary term not found: ' + k }, label || k);
    }
    return h('span', { class: 'term', 'data-term': e.id, tabindex: '0' }, label || e.term);
  };

  // ---------- inline markup ----------
  const TOKEN = /`([^`]+)`|\*\*(.+?)\*\*|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\{\{([^}|]+)(?:\|([^}]+))?\}\}|\[([^\]]+)\]\(([^)\s]+)\)/g;

  VX.rich = function (str) {
    const frag = document.createDocumentFragment();
    if (str == null) return frag;
    if (str instanceof Node) { frag.appendChild(str); return frag; }
    str = String(str);
    let last = 0;
    let m;
    const re = new RegExp(TOKEN.source, 'g'); // per call: rich() recurses for **bold**
    while ((m = re.exec(str))) {
      if (m.index > last) frag.appendChild(document.createTextNode(str.slice(last, m.index)));
      if (m[1] != null) frag.appendChild(h('code', null, m[1]));
      else if (m[2] != null) frag.appendChild(h('strong', null, VX.rich(m[2])));
      else if (m[3] != null) frag.appendChild(VX.term(m[3].trim(), m[4] && m[4].trim()));
      else if (m[5] != null) frag.appendChild(VX.ref(m[5].trim() + (m[6] ? '|' + m[6] : '')));
      else if (m[7] != null) {
        const href = m[8];
        const ext = /^https?:/.test(href);
        frag.appendChild(h('a', ext ? { href, target: '_blank', rel: 'noopener' } : { href }, VX.rich(m[7])));
      }
      last = re.lastIndex;
    }
    if (last < str.length) frag.appendChild(document.createTextNode(str.slice(last)));
    return frag;
  };

  /** Block markup: blank line = new paragraph; "- " lines = bullets; "1. " lines = numbered.
      A list may follow a paragraph line directly (no blank line needed); consecutive plain lines join into one paragraph. */
  VX.richBlock = function (str) {
    const frag = document.createDocumentFragment();
    if (str == null) return frag;
    if (str instanceof Node) { frag.appendChild(str); return frag; }
    const blocks = String(str).replace(/\r/g, '').split(/\n\s*\n/);
    blocks.forEach((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      let para = [];
      let list = null; // {tag, items}
      const flushPara = () => { if (para.length) { frag.appendChild(h('p', null, VX.rich(para.join(' ')))); para = []; } };
      const flushList = () => { if (list) { frag.appendChild(h(list.tag, null, list.items.map((t) => h('li', null, VX.rich(t))))); list = null; } };
      lines.forEach((l) => {
        const ul = /^- /.test(l), ol = /^\d+\. /.test(l);
        if (ul || ol) {
          const tag = ul ? 'ul' : 'ol';
          flushPara();
          if (list && list.tag !== tag) flushList();
          if (!list) list = { tag, items: [] };
          list.items.push(ul ? l.slice(2) : l.replace(/^\d+\. /, ''));
        } else {
          flushList();
          para.push(l);
        }
      });
      flushPara();
      flushList();
    });
    return frag;
  };
})();
