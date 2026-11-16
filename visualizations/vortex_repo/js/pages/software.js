/* Software stack page (owner: H): host runtime API, stub driver, backends, sgemm walkthrough,
   device-side ABI and the .vxbin format. Rule sets for the two small simulators are at the top
   of data/software.js. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  const D = VX.data.software;

  const CSS = `
.software-info { margin: 10px 0 16px; border-left: 3px solid var(--k, var(--c-runtime)); }
.software-info h3, .software-walk-panel h3 { margin: 0; font-size: 1rem; }
.software-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
.software-head .software-nav { margin-left: auto; display: flex; gap: 6px; }
.software-lines { font: .78rem var(--mono); color: var(--text-3); }
.software-row { margin: 6px 0; }
.software-row > b { display: block; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; color: var(--text-2); }
.software-trace { margin: 4px 0 8px 1.3em; padding: 0; }
.software-trace li { margin: .4em 0; }
.software-walk { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.software-walk .codeblock pre { position: relative; max-height: 620px; overflow: auto; }
.software-walk .code-line.has-note .ln { color: var(--c-compute); font-weight: 700; }
.software-walk-panel { position: sticky; top: 12px; margin: 12px 0; border-left: 3px solid var(--k, var(--c-runtime)); max-height: calc(100vh - 28px); overflow: auto; }
.software-walk-panel .refs { margin-top: 8px; }
@media (max-width: 980px) {
  .software-walk { grid-template-columns: minmax(0, 1fr); }
  .software-walk-panel { position: static; max-height: none; }
  .software-walk .codeblock pre { max-height: 46vh; }
}
.software-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
@media (max-width: 900px) { .software-two { grid-template-columns: minmax(0, 1fr); } }
.software-out { font: .86rem/1.5 var(--mono); background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 8px 10px; overflow-x: auto; }
.software-out div { white-space: pre-wrap; word-break: break-word; }
.software-ok { color: var(--ok); } .software-bad { color: var(--bad); } .software-warn { color: var(--warn); }
.software-gantt-row { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 8px; align-items: center; margin: 5px 0; }
.software-gantt-row > span { font-size: .78rem; color: var(--text-2); }
.software-track { position: relative; height: 32px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 5px; overflow: hidden; }
.software-bar { position: absolute; top: 3px; bottom: 3px; border-radius: 4px; border: 1px solid var(--k); background: color-mix(in srgb, var(--k) 30%, var(--surface)); color: var(--text); font: 600 .7rem var(--mono); display: flex; align-items: center; justify-content: center; overflow: hidden; white-space: nowrap; }
.software-bar--queued { background: color-mix(in srgb, var(--k) 12%, var(--surface)); border-style: dashed; font-weight: 400; }
.software-wait { position: absolute; top: 10px; bottom: 10px; border-radius: 3px; border: 1px dashed var(--border-strong); background: repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, var(--text-3) 30%, transparent) 4px 6px); }
.software-gate { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px solid var(--c-chiplet); }
.software-axis { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 8px; font: .7rem var(--mono); color: var(--text-3); }
.software-axis div { display: flex; justify-content: space-between; }
.software-seg { display: flex; flex-wrap: nowrap; gap: 3px; margin: 8px 0; }
.software-seg > div { border: 1px solid var(--k); background: color-mix(in srgb, var(--k) 24%, var(--surface)); border-radius: 4px; padding: 6px 4px; font: .72rem/1.25 var(--mono); text-align: center; overflow: hidden; min-width: 0; }
.software-seg small { display: block; color: var(--text-2); font-size: .66rem; }
.software-map td, .software-map th { text-align: center; font-family: var(--mono); font-size: .78rem; padding: 3px 6px; white-space: nowrap; }
.software-map td.off { color: var(--text-3); }
.software-lane0 { background: color-mix(in srgb, var(--c-compute) 10%, transparent); }
.software-steps { counter-reset: s; }
.software-flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0; }
.software-flow .arrow { color: var(--text-3); }
`;
  function ensureStyle() {
    if (document.getElementById('software-style')) return;
    document.head.appendChild(h('style', { id: 'software-style' }, CSS));
  }

  const LAYER_LABEL = { app: 'host app', runtime: 'runtime', control: 'control', simx: 'SimX', rtl: 'other targets', kernel: 'device code', config: 'config', memory: 'memory' };
  const chip = (spec) => '{{' + spec + '}}';

  // ---------------------------------------------------------------------------------------------
  // 1. The stack diagram with an in-place info panel
  // ---------------------------------------------------------------------------------------------
  function infoPanel() {
    const el = h('div', { class: 'panel software-info', 'aria-live': 'polite' });
    function show(e) {
      el.dataset.layer = e.layer;
      VX.clear(el).append(
        h('div', { class: 'software-head' }, VX.pill(LAYER_LABEL[e.layer] || e.layer, e.layer), h('h3', null, e.title)),
        h('div', null, VX.richBlock(e.body)),
        VX.refs(e.refs) || '',
        e.page ? h('div', { class: 'software-row' }, VX.rich(`[${e.page[1]} →](${e.page[0]})`)) : '');
    }
    return { el, show };
  }

  function stackDiagram(onSelect) {
    const svg = VX.dg.svg({ width: 980, height: 566, label: 'Software stack from application to device', minWidth: 760 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);
    const sel = (id) => () => onSelect(id);

    const apps = [
      ['app-regress', 'host apps', 'tests/regression', 'vortex2.h, C++'],
      ['app-ocl', 'OpenCL apps', 'PoCL', 'external repo'],
      ['app-hip', 'HIP apps', 'chipStar → PoCL', 'external repo'],
      ['app-vk', 'Vulkan apps', 'mesa vortexpipe', 'external repo'],
    ];
    apps.forEach((a, i) => N({ id: a[0], x: 20 + i * 240, y: 12, w: 220, h: 58, tag: a[1], label: a[2], sub: a[3], layer: 'app', onClick: sel(a[0]) }));
    apps.forEach((a, i) => E({ id: 'e-' + a[0], from: [130 + i * 240, 70], to: [130 + i * 240, 112], label: i === 0 ? 'vx_* calls' : null, labelAt: [138, 97], labelAnchor: 'start' }));

    N({ id: 'lib', x: 20, y: 112, w: 940, h: 190, container: true, tag: 'libvortex.so: one library, linked into every app (-lvortex)', layer: 'runtime' });
    N({ id: 'vortex2', x: 40, y: 150, w: 230, h: 60, tag: 'public C API', label: 'vortex2.h', sub: 'vx_device_* vx_enqueue_*', layer: 'runtime', onClick: sel('vortex2') });
    N({ id: 'legacy', x: 40, y: 224, w: 230, h: 60, tag: 'legacy wrapper', label: 'vortex.h', sub: 'vx_start vx_copy_to_dev', layer: 'runtime', onClick: sel('legacy') });
    N({ id: 'common', x: 320, y: 150, w: 310, h: 134, tag: 'common core (backend-agnostic)', label: 'Device · Queue · Buffer', sub: 'Module · Kernel · Event', layer: 'runtime', onClick: sel('common') });
    N({ id: 'stub', x: 700, y: 150, w: 240, h: 134, tag: 'stub driver', label: 'dispatcher_get_callbacks', sub: 'stub/vortex.cpp', layer: 'runtime', onClick: sel('stub') });
    E({ id: 'e-leg', from: [155, 224], to: [155, 210] });
    E({ id: 'e-api', from: [270, 180], to: [320, 180] });
    E({ id: 'e-cb', from: [630, 217], to: [700, 217], label: 'callbacks', labelAt: [665, 207] });

    N({ id: 'be', x: 20, y: 342, w: 940, h: 106, container: true, tag: 'backend libraries, loaded by name: libvortex-<name>.so', layer: 'runtime' });
    ['simx', 'rtlsim', 'opae', 'xrt', 'aved', 'firesim', 'foldsim', 'gem5'].forEach((b, i) =>
      N({ id: 'be-' + b, x: 34 + i * 115, y: 388, w: 105, h: 48, label: b, layer: 'runtime', onClick: sel('be-' + b) }));
    E({ id: 'e-dl', from: [820, 284], to: [820, 342], kind: 'ctrl', label: 'dlopen + vx_dev_init', labelAt: [828, 318], labelAnchor: 'start' });

    N({ id: 'dev-simx', x: 20, y: 488, w: 300, h: 62, tag: 'in this process', label: 'SimX', sub: 'CommandProcessor + Processor', layer: 'simx', onClick: sel('dev-simx'),
      chiplet: { role: 'coordinator', text: 'KMU is inside' } });
    N({ id: 'dev-other', x: 350, y: 488, w: 610, h: 62, tag: 'other targets', label: 'Verilated RTL · FPGA cards · FireSim · foldsim · gem5', layer: 'rtl', onClick: sel('dev-other') });
    E({ id: 'e-simx', from: [86, 436], to: [86, 488], label: 'ring + DCRs', labelAt: [94, 468], labelAnchor: 'start' });
    E({ id: 'e-oth', from: [655, 436], to: [655, 488] });
    return svg;
  }

  function stackSection() {
    const info = infoPanel();
    const svg = stackDiagram((id) => { VX.dg.setActive(svg, [id]); info.show(D.stack[id]); });
    VX.dg.setActive(svg, ['stub']);
    info.show(D.stack.stub);
    return VX.section({
      id: 'stack', title: 'The stack, top to bottom',
      intro: 'Click a box. Everything an application does goes through one library, `libvortex.so`. That library does not know which device it talks to; it loads a **backend** library by name the first time you open a device. With the `simx` backend the simulator itself runs inside your process.',
    },
      VX.dg.wrap(svg, 'Solid arrows are calls. The dashed arrow is the one-time `dlopen`. The same host program and the same `.vxbin` run on every backend; only the box under the stub changes.'),
      VX.legend([{ label: 'Host application', layer: 'app' }, { label: 'Runtime / driver', layer: 'runtime' }, { label: 'SimX', layer: 'simx' }, { label: 'Other targets', layer: 'rtl' }]),
      info.el,
      VX.callout({ kind: 'rtl', body: 'The `rtlsim` backend drives Verilated RTL, and `opae`, `xrt` and `aved` drive the FPGA build, where the Command Processor is RTL too ({{hw/rtl/cp/VX_cp_core.sv:77}}). Nothing above the backend changes between them.' }),
      h('h3', null, 'Front ends'),
      VX.table({
        compact: true,
        columns: [{ key: 'fe', label: 'Front end' }, { key: 'api', label: 'Reaches the runtime through' }, { key: 'cc', label: 'Kernel compiler' }, { key: 'home', label: 'Lives in' }],
        rows: [
          { fe: 'Regression tests', api: '`vortex2.h` (69 `main.cpp` files) or `vortex.h` (18), by a grep in this session', cc: 'Vortex LLVM `clang` with `+xvortex`, rules in {{tests/regression/common.mk:82|VX_CC}} and {{tests/regression/common.mk:106|VX_LDFLAGS}}', home: 'this repo' },
          { fe: 'OpenCL ([[pocl|PoCL]])', api: 'the PoCL Vortex driver, statically linked into `libpocl.so`, issues the `vx_*` calls ({{docs/designs/opencl_on_vortex.md:33-41}})', cc: 'PoCL JIT, `compile_vortex_program` ({{docs/designs/opencl_on_vortex.md:75}})', home: 'external fork; `tests/opencl` here' },
          { fe: 'HIP ([[chipstar|chipStar]])', api: 'chipStar to SPIR-V, then PoCL; no in-tree HIP runtime ({{docs/designs/hip_on_vortex_chipstar.md:41}})', cc: 'same as OpenCL', home: 'external; install scripts and `tests/hip` here' },
          { fe: 'Vulkan ([[mesa-vortex|mesa vortexpipe]])', api: 'consumes the SDK: `libvortex.so` and `vortex2.h`; does not use PoCL ({{docs/designs/opencl_on_vortex.md:19-22}})', cc: '`vp_compile.c` drives the same clang and `vxbin.py` ({{docs/designs/graphics_software_stack.md:63}})', home: 'external mesa repo; kernels built from `sw/gfx` here' },
        ],
      }),
      VX.callout({ kind: 'chiplet', body: 'The two knobs added in `532d749`, `VX_CFG_KMU_LINK_LATENCY` and `VX_CFG_KMU_LAUNCH_CREDITS`, are SimX build settings in a `[chiplet]` section ({{VX_config.toml:372-381}}). They never appear in the runtime API. The runtime only writes the KMU DCRs and pulses start; the coordinator logic is inside the SimX box ([launch page](#/launch)).' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 2. How the stub driver selects a backend
  // ---------------------------------------------------------------------------------------------
  function driverResolver() {
    const NOTSET = '__unset__';
    const out = h('div', { class: 'software-out', 'aria-live': 'polite' });
    const RUN = {
      simx: 'tests/regression/common.mk:245', rtlsim: 'tests/regression/common.mk:249', opae: 'tests/regression/common.mk:291',
      xrt: 'tests/regression/common.mk:296', aved: 'tests/regression/common.mk:306', firesim: 'tests/regression/common.mk:266', foldsim: 'tests/regression/common.mk:286',
    };
    const opts = [{ value: NOTSET, label: '(not set)' }]
      .concat(D.backends.map((b) => ({ value: b.name, label: b.name })))
      .concat([{ value: '', label: '(set, but empty)' }, { value: 'simxx', label: 'simxx (a typo)' }]);
    function update(v) {
      const unset = v === NOTSET;
      const drv = unset ? 'simx' : v;
      const lib = 'libvortex-' + drv + '.so';
      const known = D.backends.find((b) => b.lib === lib);
      const chips = h('div', { class: 'refs' });
      VX.clear(out).append(
        h('div', null, 'getenv("VORTEX_DRIVER")  ->  ' + (unset ? 'NULL' : JSON.stringify(v))),
        h('div', null, unset ? 'drv == nullptr  ->  drv = "simx"   (line 58)' : 'drv != nullptr, so the default is not applied'),
        h('div', null, 'lib = "libvortex-" + drv + ".so"  ->  ' + JSON.stringify(lib)),
        h('div', null, 'dlopen(' + JSON.stringify(lib) + ', RTLD_LAZY)'),
        known
          ? h('div', { class: 'software-ok' }, 'Resolves if ' + lib + ' is on the loader path. Then dlsym("vx_dev_init") and init(&g_backend_cb). Device: ' + known.device + '.')
          : h('div', { class: 'software-bad' }, 'dlopen fails. The stub prints:\n  vortex: cannot open backend library ' + JSON.stringify(lib).replace(/"/g, "'") + ': <dlerror text>\nand returns VX_ERR_DEVICE_LOST, so vx_device_open fails and the first CHECK aborts the test.'),
        v === '' ? h('div', { class: 'software-warn' }, 'An empty value is not NULL, so the default does not apply and the library name is "libvortex-.so".') : '',
        chips);
      if (known && RUN[known.name]) chips.append(VX.ref(RUN[known.name] + '|make run-' + known.name));
      if (known && known.name === 'gem5-x86_64') chips.append(VX.ref('sw/runtime/gem5/Makefile:53|gem5 library name'), VX.ref('docs/designs/vortex_gem5_integration.md:395|gem5 env'));
    }
    const sel = VX.ui.select({ label: 'Value of `VORTEX_DRIVER` in the environment', options: opts, value: NOTSET, onChange: update });
    update(NOTSET);
    return h('div', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Resolve a backend name'), sel.el, out);
  }

  function driverSection() {
    return VX.section({
      id: 'driver', title: 'How the stub driver picks a backend',
      intro: 'There is no link-time choice. The app links `-lvortex` ({{tests/regression/common.mk:147}}) and the choice is made at run time by an **environment variable and `dlopen`**. The stub is about 90 lines, and `stub/Makefile` builds it into `libvortex.so` together with the common core ({{sw/runtime/stub/Makefile:38-50|sources}}).',
    },
      VX.richBlock([
        '1. The first `vx_device_open` reaches `Device::open`, which calls `dispatcher_get_callbacks` ({{sw/runtime/common/device.cpp:232}}). That is the only call site; the common core never sees the library name ({{sw/runtime/stub/vortex.cpp:26-28|contract}}).',
        '2. If a backend is already loaded (`g_backend_lib` is set) the same table is returned ({{sw/runtime/stub/vortex.cpp:52-55}}). **One backend per process**; it is never `dlclose`d on success.',
        '3. Otherwise it reads `getenv("VORTEX_DRIVER")` and, if that is `NULL`, uses `"simx"` ({{sw/runtime/stub/vortex.cpp:57-58}}). The library name is `"libvortex-" + name + ".so"` ({{sw/runtime/stub/vortex.cpp:59}}).',
        '4. `dlopen(lib, RTLD_LAZY)` with a bare file name ({{sw/runtime/stub/vortex.cpp:61}}), so the normal loader search applies. The Makefiles arrange for it to find the library: `libvortex.so` is linked with `-Wl,-rpath,\'$ORIGIN\'` ({{sw/runtime/stub/Makefile:18-20|stub Makefile}}) and `make run-simx` also sets `LD_LIBRARY_PATH` ({{tests/regression/common.mk:245}}).',
        '5. `dlsym(h, "vx_dev_init")` and call it ({{sw/runtime/stub/vortex.cpp:69}}, {{sw/runtime/stub/vortex.cpp:77}}). Every backend gets that function from one shared template ({{sw/runtime/common/callbacks.inc:32}}); it fills the `callbacks_t` function table ({{sw/runtime/common/callbacks.h:39}}).',
        '6. Any failure (missing library, missing symbol, init failure) prints `vortex: ...` to stderr and returns `VX_ERR_DEVICE_LOST` ({{sw/runtime/stub/vortex.cpp:62-66}}).',
      ].join('\n')),
      VX.codeblock({ title: 'sw/runtime/stub/vortex.cpp (verbatim)', ref: 'sw/runtime/stub/vortex.cpp:49', code: D.STUB.code, start: D.STUB.start, lang: 'cpp', highlight: [52, 57, 58, 59, 61, 69, 77] }),
      driverResolver(),
      h('h3', null, 'What a backend has to provide'),
      VX.richBlock('A backend is a **transport**, not a driver in the kernel sense. The header says it provides exactly three things; the table lists the five function pairs and what the simx backend does for each. Allocation, DMA, ring management and capability decoding are all in the common core.'),
      VX.table({
        compact: true,
        columns: [{ key: 'g', label: 'Group' }, { key: 'f', label: 'Callbacks' }, { key: 'simx', label: 'simx backend' }],
        rows: [
          { g: 'Device lifecycle', f: '`dev_open`, `dev_close`', simx: '`new vx_device()` and `delete`, whose members are a `RAM`, a `Processor` and a `CommandProcessor` ({{sw/runtime/common/callbacks.inc:37-58}}, {{sw/runtime/simx/vortex.cpp:46-54}})' },
          { g: 'CP register channel', f: '`cp_reg_write`, `cp_reg_read`', simx: 'writes `CommandProcessor::mmio_write` then ticks it while busy, up to 256 times ({{sw/runtime/simx/vortex.cpp:75-92}})' },
          { g: 'CP-visible host memory', f: '`host_mem_alloc`, `host_mem_free`', simx: '`aligned_alloc`; the `cp_addr` is the pointer value itself ({{sw/runtime/simx/vortex.cpp:97-119}})' },
          { g: 'Host/CP coherence', f: '`host_mem_pull`, `host_mem_push`', simx: 'no-ops: host memory is the process\'s own ({{sw/runtime/simx/vortex.cpp:121-128}})' },
        ],
      }),
      h('h3', null, 'Environment variables the runtime reads'),
      VX.table({
        compact: true,
        columns: [{ key: 'name', label: 'Variable', render: (r) => '`' + r.name + '`' }, { key: 'what', label: 'Effect' }, { key: 'where', label: 'Read at', render: (r) => chip(r.where) }],
        rows: D.env,
      }),
      VX.callout({ kind: 'chiplet', body: 'Your link and credit knobs reach SimX through `CONFIGS`, not through any variable here. `libvortex-simx.so` is compiled with `$(CONFIGS)` and relinked when the flags change ({{sw/runtime/simx/Makefile:12}}, {{sw/runtime/simx/Makefile:40}}); `blackbox.sh` builds it first with `make -C <app> runtime-simx` ({{ci/blackbox.sh:143}}, {{tests/regression/common.mk:240-241}}). The sweep script also sets `VORTEX_CP_POLL_TIMEOUT_S=120`, so a stalled run aborts instead of spinning ({{project/scripts/sgemm_sweep.sh:39}}).' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 3. The sgemm walkthrough
  // ---------------------------------------------------------------------------------------------
  function renderEntry(el, e, nav) {
    el.dataset.layer = e.layer;
    VX.clear(el).append(
      h('div', { class: 'software-head' },
        VX.pill(e.tag, e.layer), h('h3', null, e.title),
        h('span', { class: 'software-lines' }, e.lines[0] === e.lines[1] ? 'line ' + e.lines[0] : 'lines ' + e.lines[0] + '-' + e.lines[1]),
        h('span', { class: 'software-nav' }, VX.ui.button({ label: '←', onClick: () => nav(-1), title: 'Previous explained group' }), VX.ui.button({ label: '→', onClick: () => nav(1), title: 'Next explained group' }))),
      e.creates ? h('div', { class: 'software-row' }, h('b', null, 'Creates'), VX.rich(e.creates)) : '',
      e.body ? h('div', { class: 'software-row' }, VX.richBlock(e.body)) : '',
      e.trace ? h('div', { class: 'software-row' }, h('b', null, 'What the call does'), h('ol', { class: 'software-trace' }, e.trace.map((t) => h('li', null, VX.rich(t))))) : '',
      e.device ? h('div', { class: 'software-row' }, h('b', null, 'What reaches the device'), VX.rich(e.device)) : '',
      VX.refs(e.refs) || '',
      e.link ? h('div', { class: 'software-row' }, VX.rich(`[${e.link[1]} →](${e.link[0]})`)) : '');
  }

  function walkthrough() {
    const files = [
      { key: 'main', label: 'main.cpp (host)', src: D.MAIN, entries: D.walk.main, first: 'open' },
      { key: 'kernel', label: 'kernel.cpp (device)', src: D.KERNEL, entries: D.walk.kernel, first: 'k-sig' },
    ];
    const panel = h('div', { class: 'panel software-walk-panel', 'aria-live': 'polite' });
    const blocks = {};

    function lineTable(f) {
      const m = {};
      f.entries.forEach((e) => { for (let n = e.lines[0]; n <= e.lines[1]; n++) m[n] = e; });
      return m;
    }
    files.forEach((f) => { f.map = lineTable(f); });

    function select(f, e, scroll) {
      f.last = e;
      const blk = blocks[f.key];
      renderEntry(panel, e, (d) => {
        const i = f.entries.indexOf(e);
        select(f, f.entries[(i + d + f.entries.length) % f.entries.length], true);
      });
      if (blk) {
        blk.highlight([e.lines[0] + '-' + e.lines[1]]);
        if (scroll) {
          const pre = blk.querySelector('pre');
          const ln = blk.querySelector('.code-line[data-line="' + e.lines[0] + '"]');
          if (pre && ln) pre.scrollTop = Math.max(0, ln.offsetTop - pre.clientHeight / 3);
        }
      }
    }

    function buildBlock(f) {
      const blk = VX.codeblock({
        title: f.label, ref: f.src.path + ':1', code: f.src.code, start: f.src.start, lang: 'cpp',
        onLineClick: (n) => { const e = f.map[n]; if (e) select(f, e, false); },
      });
      blk.querySelectorAll('.code-line').forEach((l) => { if (f.map[+l.dataset.line]) l.classList.add('has-note'); });
      blocks[f.key] = blk;
      return blk;
    }

    const tabs = VX.tabs(files.map((f) => ({ id: f.key, label: f.label, render: () => buildBlock(f) })), {
      onChange: (i) => { const f = files[i]; setTimeout(() => select(f, f.last || f.entries.find((x) => x.id === f.first), false), 0); },
    });
    const wrap = h('div', { class: 'software-walk' }, h('div', null, tabs), panel);
    // initial selection after the first tab has rendered
    select(files[0], files[0].entries.find((x) => x.id === files[0].first), false);
    setTimeout(() => select(files[0], files[0].last, true), 60);
    return wrap;
  }

  function sgemmSection() {
    return VX.section({
      id: 'sgemm', title: 'Walkthrough: sgemm, line by line',
      intro: 'The two blocks are copied verbatim from `tests/regression/sgemm`, with real line numbers. **Click a line** (blue numbers have an explanation), or use the arrows in the panel. The panel stays in place; for each call it says which object is created, which code runs, and what reaches the device. The SimX-specific part is the last row of each panel.',
    },
      walkthrough(),
      VX.callout({ kind: 'tip', title: 'Reading the call trace', body: 'Three layers appear in every trace. The **C entry point** (`extern "C"` function at the bottom of each `common/*.cpp`) validates handles and turns exceptions into error codes. The **class method** does the work. For device operations the method ends in a `Device::cp_submit_*` call, which is the only way the runtime talks to the device.' }),
      h('h3', null, 'What the runtime sends to the Command Processor'),
      VX.richBlock([
        'Everything that touches the device becomes a 64-byte command in one ring in CP-visible host memory ({{sw/runtime/common/device.cpp:103|CP_CL_BYTES}}, {{sw/runtime/common/device.cpp:621|cp_ring_write_}}). The ring is 64 KiB ({{sw/runtime/common/device.cpp:91}}). To submit, the runtime copies the command into the ring, writes `Q_TAIL` (the doorbell), and polls `Q_SEQNUM` until the [[cp]] has retired it ({{sw/runtime/common/device.cpp:689|cp_submit_cl_}}, {{sw/runtime/common/device.cpp:739|cp_poll_seqnum_}}). That is a [[cp-ring|command ring]].',
        'In SimX the "doorbell" is a function call: the CP model is ticked inside `cp_reg_write` and `cp_reg_read`, on the host thread that made the call. Only the kernel itself runs on a separate thread.',
      ].join('\n\n')),
      VX.table({
        compact: true,
        columns: [
          { key: 'cmd', label: 'Command', render: (r) => '`' + r.cmd + '` (' + r.op + ') ' + chip(r.ref) },
          { key: 'from', label: 'Appended by' }, { key: 'how', label: 'How' },
          { key: 'simx', label: 'In SimX' },
        ],
        rows: D.ring,
      }),
      VX.callout({ kind: 'tip', title: 'See it yourself', body: 'Run any test with `VORTEX_CP_TRACE=1` and every appended command prints as `[VXCP] seq=N <opcode> ...` ({{sw/runtime/common/device.cpp:632-645}}). That is the quickest way to confirm how many DCR writes a launch costs on your build.' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 4. Object model + queue / event timeline simulator
  // ---------------------------------------------------------------------------------------------
  const pct = (v, total) => (100 * v / total).toFixed(3) + '%';

  /** Rule set Q1-Q4 in data/software.js. */
  function queueSim(c) {
    const cmds = [
      { id: 'A', name: 'write A', q: 0, dur: c.dW, deps: [], layer: 'memory' },
      { id: 'B', name: 'write B', q: c.bq ? 1 : 0, dur: c.dW, deps: [], layer: 'memory', ext: c.gate === 'B' ? c.tg : null },
      { id: 'L', name: 'launch', q: 0, dur: c.dL, deps: c.waitB ? ['B'] : [], layer: 'control', ext: c.gate === 'L' ? c.tg : null },
      { id: 'R', name: 'read C', q: c.rq ? 1 : 0, dur: c.dR, deps: c.waitL ? ['L'] : [], layer: 'app' },
    ];
    const queues = [0, 1].map((q) => cmds.filter((x) => x.q === q));
    const idx = [0, 0], free = [0, 0];
    let ring = 0;
    const res = {};
    for (;;) {
      let best = null;
      for (let q = 0; q < 2; q++) {
        if (idx[q] >= queues[q].length) continue;
        const x = queues[q][idx[q]];
        let ready = free[q], ok = true;
        x.deps.forEach((d) => { if (res[d]) ready = Math.max(ready, res[d].end); else ok = false; });
        if (x.ext != null) ready = Math.max(ready, c.never ? Infinity : x.ext);
        if (!ok || ready === Infinity) continue;
        if (!best || ready < best.ready) best = { q, x, ready };
      }
      if (!best) break;
      const start = Math.max(best.ready, ring), end = start + best.x.dur;
      res[best.x.id] = { q: best.q, cmd: best.x, from: free[best.q], ready: best.ready, start, end };
      ring = end; free[best.q] = end; idx[best.q]++;
    }
    return { cmds, res, never: cmds.filter((x) => !res[x.id]) };
  }

  function queueSection(ctx) {
    const DEF = { bq: false, rq: false, gate: 'none', never: false, waitB: false, waitL: true, tg: 25, dW: 4, dL: 20, dR: 4 };
    const st = Object.assign({}, DEF);
    const view = h('div');
    const ctl = {};
    function render() {
      const r = queueSim(st);
      const ends = Object.values(r.res).map((x) => x.end);
      const total = Math.max(20, ...ends, st.gate !== 'none' && !st.never ? st.tg : 0) * 1.04;
      const usedQ = [0, 1].filter((q) => r.cmds.some((x) => x.q === q));
      const rows = usedQ.map((q) => {
        const track = h('div', { class: 'software-track' });
        r.cmds.filter((x) => x.q === q).forEach((x) => {
          const v = r.res[x.id];
          if (!v) { return; }
          if (v.ready > v.from) track.append(h('div', { class: 'software-wait', style: { left: pct(v.from, total), width: pct(v.ready - v.from, total) }, title: x.name + ': worker blocked on its wait list' }));
          if (v.start > v.ready) track.append(h('div', { class: 'software-bar software-bar--queued', 'data-layer': x.layer, style: { left: pct(v.ready, total), width: pct(v.start - v.ready, total) }, title: x.name + ': submitted, behind other work on the CP ring' }));
          track.append(h('div', { class: 'software-bar', 'data-layer': x.layer, style: { left: pct(v.start, total), width: pct(v.end - v.start, total) }, title: x.name + ' runs t=' + v.start + '..' + v.end }, x.id));
        });
        if (st.gate !== 'none' && !st.never) track.append(h('div', { class: 'software-gate', style: { left: pct(st.tg, total) }, title: 'host signals the gate event' }));
        return h('div', { class: 'software-gantt-row' }, h('span', null, 'Queue ' + q + ' worker'), track);
      });
      const ringTrack = h('div', { class: 'software-track' });
      Object.values(r.res).sort((a, b) => a.start - b.start).forEach((v) =>
        ringTrack.append(h('div', { class: 'software-bar', 'data-layer': v.cmd.layer, style: { left: pct(v.start, total), width: pct(v.end - v.start, total) } }, v.cmd.id)));
      rows.push(h('div', { class: 'software-gantt-row' }, h('span', null, 'CP ring (device)'), ringTrack));

      const notes = [];
      const g = r.res;
      if (r.never.length) notes.push(h('li', { class: 'software-bad' }, 'Never runs: ' + r.never.map((x) => x.id).join(', ') + '. The gate event is never signaled, so the worker stays blocked and the host would hang in `vx_event_wait_value`.'));
      if (g.L && g.B && g.L.start < g.B.end) notes.push(h('li', { class: 'software-bad' }, 'Hazard: the launch starts at t=' + g.L.start + ' but the upload of B ends at t=' + g.B.end + '. The kernel would read stale B.'));
      if (g.R && g.L && g.R.start < g.L.end) notes.push(h('li', { class: 'software-bad' }, 'Hazard: the read of C starts at t=' + g.R.start + ' but the launch ends at t=' + g.L.end + '. The read would return C before the kernel finished.'));
      if (!notes.length) notes.push(h('li', { class: 'software-ok' }, 'No ordering problem. All four commands finish by t=' + Math.max(...ends) + '.'));
      if (!st.bq && st.waitB) notes.push(h('li', null, 'The wait on B is redundant here: B and the launch share a queue, so FIFO order already guarantees it.'));
      if (!st.rq && st.waitL) notes.push(h('li', null, 'The wait on the launch is redundant here for the same reason. sgemm has it anyway.'));
      if ((st.bq || st.rq) && !r.never.length) notes.push(h('li', null, 'The two workers can wait and submit independently, but the device has one ring, so their device work never overlaps.'));
      if (st.gate === 'B' && !st.bq) notes.push(h('li', null, 'Head-of-line blocking: B is gated, and the launch and read sit behind it in the same FIFO.'));

      VX.clear(view).append(
        h('div', null, rows),
        h('div', { class: 'software-axis' }, h('span'), h('div', null, h('span', null, '0'), h('span', null, 'time units (abstract)'), h('span', null, String(Math.round(total))))),
        h('ul', null, notes));
    }
    function mk(label, key, hint) { const t = VX.ui.toggle({ label, value: st[key], hint, onChange: (v) => { st[key] = v; render(); } }); ctl[key] = t; return t; }
    function sl(label, key, min, max) { const s = VX.ui.slider({ label, min, max, step: 1, value: st[key], onInput: (v) => { st[key] = v; render(); } }); ctl[key] = s; return s; }
    const gateSel = VX.ui.select({ label: 'A host-signaled event gates', options: [{ value: 'none', label: 'nothing' }, { value: 'B', label: 'the upload of B' }, { value: 'L', label: 'the launch' }], value: 'none', onChange: (v) => { st.gate = v; render(); } });
    const reset = VX.ui.button({ label: 'Reset to sgemm as written', onClick: () => {
      Object.assign(st, DEF);
      ['bq', 'rq', 'waitB', 'waitL', 'never'].forEach((k) => ctl[k].set(st[k]));
      ['tg', 'dW', 'dL', 'dR'].forEach((k) => ctl[k].set(st[k]));
      gateSel.set('none');
      render();
    } });
    const panel = VX.ui.panel('Queue and event timeline', [
      mk('Put the upload of B on a second queue', 'bq'), mk('Put the read of C on a second queue', 'rq'),
      mk('Launch waits for the event of the B upload', 'waitB'), mk('Read waits for the launch event', 'waitL'),
      gateSel, sl('Gate event is signaled at t =', 'tg', 0, 60), mk('The host never signals the gate event', 'never'),
      sl('Upload time (A and B)', 'dW', 1, 10), sl('Launch time', 'dL', 4, 40), sl('Read time', 'dR', 1, 10),
    ], h('div', { style: { marginTop: '10px' } }, reset));
    render();
    return h('div', null, panel, view);
  }

  function objectsSection(ctx) {
    return VX.section({
      id: 'objects', title: 'Runtime objects, queues and events',
      intro: 'Six handle types, all reference-counted. Every enqueue returns an [[vx-event|event]]; a [[vx-queue|queue]] is an in-order FIFO with one worker thread, so **async means the host thread does not block, not that device work overlaps**.',
    },
      VX.table({
        compact: true,
        columns: [
          { key: 'obj', label: 'Object', render: (r) => '**' + r.obj + '** `' + r.handle + '` ' + chip(r.cls) },
          { key: 'created', label: 'Created by', render: (r) => '`' + r.created + '`' },
          { key: 'holds', label: 'Holds' }, { key: 'freed', label: 'Lifetime' },
        ],
        rows: D.objects,
      }),
      VX.richBlock([
        '**Ownership.** Queue, Buffer and Module each retain the Device ({{sw/runtime/common/queue.cpp:26}}, {{sw/runtime/common/buffer.cpp:16}}, {{sw/runtime/common/module.cpp:44}}); a Kernel retains its Module ({{sw/runtime/common/module.cpp:208}}). A queued command retains the buffers and kernel it uses, so releasing a handle right after the enqueue call is safe ({{sw/runtime/common/queue.cpp:203}}, {{sw/runtime/common/queue.cpp:297-298}}). The exception is the host pointer of a read or write, which is not copied.',
        '**Events are timeline counters.** `vx_event_wait_value(ev, n)` waits for `counter >= n`; every enqueue returns an event that the worker sets to 1 ({{sw/runtime/common/event.cpp:45}}). You can also create one yourself, signal it from the host, and have a queue wait on it or signal it ({{sw/runtime/common/queue.cpp:1247|vx_enqueue_signal}}, {{sw/runtime/common/queue.cpp:1271|vx_enqueue_wait_value}}). See {{docs/designs/vortex_runtime_api.md:34-46|the API design}}.',
        '**One ring, many queues.** Each queue has its own worker, but all of them append to the one CP ring under a device mutex ({{sw/runtime/common/vortex2_internal.h:477|cp_mu_}}), and a worker stays blocked until its command retires. So a second queue overlaps host-side waiting and enqueueing, not device work.',
      ].join('\n\n')),
      queueSection(ctx),
      VX.callout({ kind: 'simx', title: 'What the simulator models', body: 'Each command is one block of abstract time on the ring; when two workers are ready at once the lower queue index goes first. Real durations are host wall-clock and unrelated to SimX cycles. The rules (Q1-Q4) are listed with citations at the top of `data/software.js`. A "hazard" is something the runtime does not detect: it just runs commands in the order the queues and wait lists give.' }),
      h('h3', null, 'The legacy API on top'),
      VX.richBlock('`vortex.h` is a synchronous wrapper. Each call enqueues on a default queue created on first use and waits for the event ({{sw/runtime/common/legacy_runtime.cpp:29-41|enqueue_and_wait}}). `vx_start` is the odd one: it does not take a kernel handle or launch shape. It writes the KMU DCRs itself, one `vx_enqueue_dcr_write` each, and then enqueues a launch with `ndim = 0` and `kernel = NULL`, the "escape hatch" that leaves the DCRs alone ({{sw/runtime/common/legacy_runtime.cpp:158|vx_start}}, {{sw/runtime/include/vortex2.h:184-207|vx_launch_info_t}}). Its grid is one CTA per core and its block is one warp wide.'),
      VX.table({
        compact: true,
        columns: [{ key: 'old', label: 'Legacy call', render: (r) => '`' + r.old + '`' }, { key: 'new', label: 'Becomes' }],
        rows: [
          { old: 'vx_dev_open / vx_dev_close', new: '`vx_device_open(0, ...)` / release, after draining the last legacy launch ({{sw/runtime/common/legacy_runtime.cpp:49}})' },
          { old: 'vx_mem_alloc / vx_mem_free', new: '`vx_buffer_create` / `vx_buffer_release` ({{sw/runtime/common/legacy_runtime.cpp:82}})' },
          { old: 'vx_copy_to_dev', new: '`vx_enqueue_write` on the default queue, then wait ({{sw/runtime/common/legacy_runtime.cpp:115}})' },
          { old: 'vx_start / vx_ready_wait', new: 'DCR writes plus `vx_enqueue_launch`; wait on the saved event ({{sw/runtime/common/legacy_runtime.cpp:158}}, {{sw/runtime/common/legacy_runtime.cpp:236}})' },
        ],
      }));
  }

  // ---------------------------------------------------------------------------------------------
  // 5. Device side: CSRs, launch parameters, threadIdx map, warp life
  // ---------------------------------------------------------------------------------------------
  /** Rule set L1-L8 in data/software.js. */
  function launchPlan(o) {
    const T = o.T, W = o.W, nd = o.nd, n = o.n;
    const global = nd === 1 ? [n, 1, 1] : [n, n, 1];
    const block = nd === 1 ? [T * W, 1, 1] : [T, W, 1];
    const grid = [0, 1, 2].map((i) => (i < nd ? Math.ceil(global[i] / block[i]) : 1));
    const eff = [0, 1, 2].map((i) => (i < nd ? block[i] : 1));
    const bs = eff.reduce((a, b) => a * b, 1);
    const ws = [
      nd >= 1 && eff[0] ? T % eff[0] : 0,
      nd >= 2 && eff[1] ? Math.floor(T / eff[0]) % eff[1] : 0,
      nd >= 3 && eff[2] ? Math.floor(T / (eff[0] * eff[1])) % eff[2] : 0,
    ];
    const warps = Math.ceil(bs / T);
    const divisible = n % block[0] === 0 && (nd < 2 || n % block[1] === 0);
    // thread_idx per warp and the lane values, as CtaDispatcher + CsrUnit compute them
    const map = [];
    let ti = [0, 0, 0], rem = bs;
    for (let k = 0; k < warps; k++) {
      const active = Math.min(rem, T);
      const lanes = [];
      for (let t = 0; t < T; t++) {
        if (t >= active) { lanes.push(null); continue; }
        let x = ti[0] + t;
        let y = ti[1] + Math.floor(x / eff[0]);
        const z = ti[2] + Math.floor(y / eff[1]);
        x %= eff[0]; y %= eff[1];
        lanes.push([x, y, z]);
      }
      map.push({ base: ti.slice(), lanes });
      const nx = ti[0] + ws[0], wx = nx >= eff[0];
      const ny = ti[1] + ws[1] + (wx ? 1 : 0), wy = ny >= eff[1];
      ti = [wx ? nx - eff[0] : nx, wy ? ny - eff[1] : ny, ti[2] + ws[2] + (wy ? 1 : 0)];
      rem -= active;
    }
    return { global, block, grid, eff, bs, ws, warps, divisible, map, ctas: grid[0] * grid[1] * grid[2] };
  }

  function launchCalc() {
    const st = { nd: 2, T: 4, W: 4, n: 64 };
    const view = h('div');
    const metrics = VX.ui.metrics([
      { id: 'block', label: 'block' }, { id: 'grid', label: 'grid' }, { id: 'ctas', label: 'CTAs' }, { id: 'wcta', label: 'warps per CTA' }, { id: 'ws', label: 'warp_step' },
    ]);
    function render() {
      const p = launchPlan(st);
      const f = (a, nd) => a.slice(0, nd).join(' x ');
      metrics.set('block', f(p.block, st.nd)); metrics.set('grid', f(p.grid, st.nd)); metrics.set('ctas', p.ctas);
      metrics.set('wcta', p.warps); metrics.set('ws', p.ws.join(', '));
      const head = h('tr', null, h('th', null, 'warp'), p.map[0].lanes.map((_, t) => h('th', null, 'lane ' + t)));
      const rows = p.map.map((w, k) => h('tr', null, h('th', null, String(k)), w.lanes.map((l, t) =>
        h('td', { class: [!l && 'off', t === 0 && 'software-lane0'] }, l ? (st.nd === 1 ? String(l[0]) : l[0] + ',' + l[1]) : '-'))));
      const dcrs = [
        ['STARTUP_ADDR0/1', 'module base (`min_vma`), low / high word'], ['KERNEL_ENTRY0/1', 'kernel PC, low / high'], ['STARTUP_ARG0/1', 'args slot address, low / high'],
        ['BLOCK_DIM_X/Y/Z', p.eff.join(', ')], ['GRID_DIM_X/Y/Z', [p.grid[0], st.nd >= 2 ? p.grid[1] : 1, st.nd >= 3 ? p.grid[2] : 1].join(', ')],
        ['LMEM_SIZE', '0 (sgemm leaves `lmem_size` at 0)'], ['BLOCK_SIZE', String(p.bs)], ['WARP_STEP_X/Y/Z', p.ws.join(', ')], ['CLUSTER_DIM_X/Y/Z', '1, 1, 1'],
      ];
      VX.clear(view).append(
        h('div', { class: p.divisible || st.nd === 1 ? 'software-ok' : 'software-bad' }, VX.rich(st.nd === 2
          ? (p.divisible ? 'sgemm accepts this size: ' + st.n + ' is a multiple of ' + p.block[0] + ' and ' + p.block[1] + '.'
            : 'sgemm exits here: ' + st.n + ' is not a multiple of block ' + p.block[0] + ' x ' + p.block[1] + ' ({{tests/regression/sgemm/main.cpp:86-90}}). The kernel has no bounds check.')
          : 'A 1-D launch of ' + st.n + ' items has ' + p.ctas + ' CTA' + (p.ctas === 1 ? '' : 's') + (p.divisible ? '.' : '; the last one is partly past the end because ' + st.n + ' is not a multiple of ' + p.block[0] + '.'))),
        h('h4', null, 'The 20 DCR writes of this launch'),
        VX.table({ compact: true, columns: [{ key: 'a', label: 'VX_DCR_KMU_...', render: (r) => '`' + r[0] + '`' }, { key: 'b', label: 'Value', render: (r) => r[1] }], rows: dcrs }),
        h('h4', null, 'threadIdx of every lane in CTA (0, 0)'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'vx-table software-map' }, h('thead', null, head), h('tbody', null, rows))));
    }
    const ctl = [
      VX.ui.select({ label: 'Launch shape', options: [{ value: 2, label: '2-D, n x n (sgemm)' }, { value: 1, label: '1-D, n items' }], value: 2, onChange: (v) => { st.nd = +v; render(); } }),
      VX.ui.slider({ label: '`NUM_THREADS` (threads per warp)', values: [2, 4, 8, 16], value: 4, onInput: (v) => { st.T = v; render(); } }),
      VX.ui.slider({ label: '`NUM_WARPS` (warps per core)', values: [1, 2, 4, 8], value: 4, onInput: (v) => { st.W = v; render(); } }),
      VX.ui.slider({ label: 'Size `n`', values: [8, 16, 24, 32, 48, 64, 100, 128], value: 64, onInput: (v) => { st.n = v; render(); } }),
    ];
    render();
    return h('div', null, VX.ui.panel('Launch parameters for your build', ctl, metrics.el), view);
  }

  function warpLifeStepper(ctx) {
    const code = VX.codeblock({ title: 'sw/kernel/src/vx_start.S (verbatim excerpt)', ref: 'sw/kernel/src/vx_start.S:94', code: D.START_S.code, start: D.START_S.start, lang: 'sh' });
    const st = VX.stepper({
      title: 'One warp, entry to retire', ctx, autoplayMs: 4500,
      steps: D.warpLife.map((s) => ({ title: s.title, tag: s.tag, layer: s.layer, body: s.body, refs: s.refs })),
      onStep: (i) => code.highlight(D.warpLife[i].hl),
    });
    return h('div', null, st.el, code);
  }

  function deviceSection(ctx) {
    return VX.section({
      id: 'device', title: 'Device side: where kernel values come from',
      intro: 'A kernel is a RISC-V function compiled for the Vortex ISA. There is no runtime spawn loop and no argument marshalling in the kernel: everything a thread needs to know is a **CSR read** or a **pointer in `a0`**. The hardware (in SimX, the `CtaDispatcher` and `CsrUnit`) provides both.',
    },
      VX.table({
        compact: true,
        columns: [
          { key: 'expr', label: 'In the kernel' }, { key: 'csr', label: 'CSR', render: (r) => '`' + r.csr + '`' },
          { key: 'k', label: 'Kernel reads it at / SimX returns it at', render: (r) => chip(r.kernel) + ' ' + chip(r.simx) }, { key: 'set', label: 'Value comes from' },
        ],
        rows: D.csrs,
      }),
      VX.richBlock('`threadIdx`, `blockIdx`, `blockDim` and `gridDim` are objects whose members have conversion operators that execute `csrr` ({{sw/kernel/include/vx_spawn2.h:116-119|the four globals}}). The kernel build uses the same `-DVX_CFG_*` flags as the host, so the device code is compiled for the geometry you configured ({{tests/regression/common.mk:99}}). See [[vx-spawn2]] and [[cta-csrs]].'),
      h('h3', null, 'Launch parameters and the threadIdx map'),
      VX.richBlock('This is a re-implementation of three pieces of code: the occupancy helper, the descriptor the runtime writes (`block_size`, `warp_step`), and the way SimX turns `warp_step` into per-lane `threadIdx`. Use it to see why sgemm needs `n` to be a multiple of the block, and how a block is cut into warps. The rule set (L1-L8, with citations) is at the top of `data/software.js`. With the default `4 x 4` build and `n = 64` it gives 256 CTAs, which is the `N^2/16` that {{project/docs/engineering_decisions.md:42-45|the project notes}} use.'),
      launchCalc(),
      VX.callout({ kind: 'simx', title: 'What the calculator leaves out', body: 'It ignores which core a CTA lands on (that is the KMU; see the [launch page](#/launch)), cluster dimensions other than 1, local memory, and blocks that the host chooses itself instead of using the occupancy helper. The `warp_step` and `threadIdx` rules are exact copies of the code cited in the rule set.' }),
      h('h3', null, 'A warp from entry to retire'),
      VX.richBlock('Every warp of every CTA starts at the same address and runs the same prologue, then calls the kernel through a register. [[vx-cta-entry|__vx_cta_entry]] is the one shared routine; the kernel is just a function it calls.'),
      warpLifeStepper(ctx),
      VX.callout({ kind: 'warn', title: 'The design note is out of date here', body: '`docs/designs/kernel_entry_and_dispatch.md` describes `_start` as `lla s11, kernel_main; j __vx_cta_entry` ({{docs/designs/kernel_entry_and_dispatch.md:19-27}}). In this commit the prologue reads the kernel PC from `VX_CSR_CTA_ENTRY` instead ({{sw/kernel/src/vx_start.S:123}}), and the lines that would hold the per-kernel stubs are comments. Trust the code.' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 6. .vxbin
  // ---------------------------------------------------------------------------------------------
  function buildChain() {
    const svg = VX.dg.svg({ width: 980, height: 228, label: 'How kernel.cpp becomes device memory contents', minWidth: 760 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);
    N({ id: 'src', x: 15, y: 20, w: 190, h: 56, tag: 'your kernel', label: 'kernel.cpp', sub: 'sgemm/kernel.cpp', layer: 'kernel', title: 'tests/regression/sgemm/kernel.cpp' });
    N({ id: 'rt', x: 15, y: 104, w: 190, h: 56, tag: 'startup + libs', label: 'vx_start.S, libvortex2.a', sub: 'sw/kernel, -DKMU_ENABLE', layer: 'kernel', title: 'libvortex2.a is built with -DKMU_ENABLE (sw/kernel/Makefile:62)' });
    N({ id: 'cc', x: 255, y: 62, w: 190, h: 56, tag: 'clang +xvortex, link', label: 'link32.ld / link64.ld', sub: 'STARTUP_ADDR = image base', layer: 'config', title: 'tests/regression/common.mk:106' });
    N({ id: 'elf', x: 495, y: 62, w: 130, h: 56, label: 'kernel.elf', sub: 'RISC-V ELF', layer: 'kernel' });
    N({ id: 'py', x: 665, y: 62, w: 130, h: 56, tag: 'objcopy -O binary', label: 'vxbin.py', sub: 'sw/kernel/scripts', layer: 'kernel' });
    N({ id: 'bin', x: 835, y: 62, w: 130, h: 56, tag: 'the file', label: 'kernel.vxbin', sub: 'hdr, image, footer', layer: 'kernel' });
    N({ id: 'mod', x: 715, y: 156, w: 250, h: 56, tag: 'host: vx_module_load_file', label: 'Module::load_bytes', sub: 'reserve + dev_write + parse', layer: 'runtime' });
    N({ id: 'dev', x: 435, y: 156, w: 240, h: 56, tag: 'device memory', label: '[min_vma, max_vma)', sub: 'image, then zeroed BSS', layer: 'memory' });
    E({ from: [205, 48], via: [[230, 48], [230, 90]], to: [255, 90] });
    E({ from: [205, 132], via: [[230, 132], [230, 90]], to: [255, 90], arrow: false });
    E({ from: [445, 90], to: [495, 90] });
    E({ from: [625, 90], to: [665, 90] });
    E({ from: [795, 90], to: [835, 90] });
    E({ from: [900, 118], to: [900, 156] });
    E({ from: [715, 184], to: [675, 184] });
    return svg;
  }

  /** Loader view of a vxbin. See module.cpp:70-174 and vxbin.py:75-110. */
  function vxbinModel(kind, binSz, bss) {
    const sets = {
      none: [], sgemm: ['main'], one: ['add_k'], three: ['add_k', 'mul_k', 'acc_k'],
    };
    const names = sets[kind];
    const n = names.length;
    const namesLen = names.reduce((a, s) => a + s.length, 0);
    const footer = n ? namesLen + 16 * n + 12 : 0;
    const size = 16 + binSz + footer;
    const symbols = names.map((s) => ({ name: s, pc: 'ELF symbol __vx_kentry_' + (s === 'main' ? 'kernel_main' : s) }));
    let alias = null;
    if (!n) alias = 'no footer: the loader adds "main" at min_vma';
    else if (n === 1 && names[0] !== 'main') alias = 'one entry not named main: the loader also adds "main" at min_vma';
    return { names, n, namesLen, footer, size, symbols, alias, rt: binSz + bss };
  }

  function vxbinInspector() {
    const st = { kind: 'sgemm', binSz: 8192, bss: 4096 };
    const view = h('div');
    function render() {
      const m = vxbinModel(st.kind, st.binSz, st.bss);
      const seg = (label, sub, bytes, layer, grow) => h('div', { 'data-layer': layer, style: { flex: grow + ' 1 0', } }, label, h('small', null, sub + (bytes != null ? ' (' + bytes + ' B)' : '')));
      const segs = [seg('min_vma', 'u64 LE', 8, 'config', 1), seg('max_vma', 'u64 LE', 8, 'config', 1), seg('image', 'objcopy output', st.binSz, 'kernel', 5)];
      if (m.n) segs.push(seg('names', 'back to back', m.namesLen, 'runtime', 2), seg(m.n + ' x entry', 'off:4 len:2 pad:2 pc:8', 16 * m.n, 'runtime', 3), seg('count', 'u32', 4, 'runtime', 1), seg('VXSYMTAB', 'magic', 8, 'runtime', 2));
      const off = (a) => '0x' + a.toString(16);
      const rowsT = [
        ['header', 0, 16, 'two u64 values {{sw/runtime/common/module.cpp:75-76}}'],
        ['image', 16, st.binSz, 'bin_sz = size - 16 - footer {{sw/runtime/common/module.cpp:113}}'],
      ];
      if (m.n) {
        rowsT.push(['names', 16 + st.binSz, m.namesLen, 'start of footer {{sw/runtime/common/module.cpp:147}}'],
          ['entries', 16 + st.binSz + m.namesLen, 16 * m.n, 'size - 12 - 16n {{sw/runtime/common/module.cpp:94}}'],
          ['count', m.size - 12, 4, 'u32 {{sw/runtime/common/module.cpp:88}}'], ['magic', m.size - 8, 8, 'the loader checks this first {{sw/runtime/common/module.cpp:86-87}}']);
      }
      VX.clear(view).append(
        h('div', { class: 'software-seg' }, segs),
        h('p', { class: 'small muted' }, VX.rich('Not to scale. File size ' + m.size + ' B. The loader reserves [min_vma, max_vma), which is ' + m.rt + ' B: the image plus ' + st.bss + ' B of BSS that it zero-fills ({{sw/runtime/common/module.cpp:136-139}}).')),
        VX.table({ compact: true, columns: [{ key: 'a', label: 'Part', render: (r) => r[0] }, { key: 'b', label: 'Offset', render: (r) => off(r[1]) }, { key: 'c', label: 'Bytes', render: (r) => String(r[2]) }, { key: 'd', label: 'How the loader finds it', render: (r) => r[3] }], rows: rowsT }),
        h('h4', null, 'Name to PC table after loading'),
        m.symbols.length ? VX.table({ compact: true, columns: [{ key: 'name', label: 'Name', render: (r) => '`' + r.name + '`' }, { key: 'pc', label: 'PC' }], rows: m.symbols }) : h('p', { class: 'muted' }, 'No symbols in the file.'),
        m.alias ? h('p', null, VX.rich('Plus an extra entry: ' + m.alias + ' ({{sw/runtime/common/module.cpp:165-169}}).')) : '');
    }
    const ctl = [
      VX.ui.select({ label: 'Binary', options: [{ value: 'sgemm', label: 'sgemm: one kernel, exported as main' }, { value: 'none', label: 'no footer (legacy single entry)' }, { value: 'one', label: 'one kernel named add_k' }, { value: 'three', label: 'three kernels (multikernel test)' }], value: 'sgemm', onChange: (v) => { st.kind = v; render(); } }),
      VX.ui.slider({ label: 'Image size (bytes)', values: [2048, 4096, 8192, 16384, 65536], value: 8192, onInput: (v) => { st.binSz = v; render(); } }),
      VX.ui.slider({ label: 'BSS size (bytes)', values: [0, 1024, 4096, 16384], value: 4096, onInput: (v) => { st.bss = v; render(); } }),
    ];
    render();
    return h('div', null, VX.ui.panel('A .vxbin file as the loader sees it', ctl), view);
  }

  function vxbinSection() {
    return VX.section({
      id: 'vxbin', title: 'Kernel binaries: build and .vxbin',
      intro: 'A kernel is built like any RISC-V program, then **flattened** into a [[vxbin|.vxbin]] that the runtime can copy to device memory. There is no ELF loader on the device; the file is a header, a raw image and an optional symbol footer.',
    },
      VX.dg.wrap(buildChain(), 'The kernel build for a regression test. The same file runs on every backend; the image is linked for a fixed address and the host writes it there.'),
      VX.richBlock([
        '**Compile.** Tests use the Vortex LLVM `clang` with `-Xclang -target-feature -Xclang +xvortex` ({{tests/regression/common.mk:82|VX_CC}}, {{tests/regression/common.mk:71|target flag}}), `-march=rv32imaf` or `rv64imafd` ({{tests/regression/common.mk:60-66|march}}), `-nostartfiles -nostdlib` and `-O3` ({{tests/regression/common.mk:93}}). The hardware config goes in as `-DVX_CFG_*` ({{tests/regression/common.mk:98-99}}).',
        '**Link.** The linker script places `.init` first at `STARTUP_ADDR` ({{sw/kernel/scripts/link32.ld:12}}, {{sw/kernel/scripts/link32.ld:54-57}}). The defaults are `0x80000000` for 32-bit and `0x180000000` for 64-bit ({{tests/regression/common.mk:62-65}}). `.vx_entry` stubs are kept against `--gc-sections` ({{sw/kernel/scripts/link32.ld:65}}).',
        '**Startup is built twice.** `vx_start.S` is compiled once with every feature, linked, and the ELF is inspected for `.data`, `.tdata` and `.init_array` ({{sw/kernel/scripts/kernel_startup.sh:9-21}}); it is then recompiled with only the needed `NEED_*` flags ({{tests/regression/common.mk:219-223}}). The `-DKMU_ENABLE` flag selects the CTA-entry form that [the walkthrough](#/software/device) describes ({{tests/regression/common.mk:109}}).',
        '**Flatten.** `vxbin.py` takes `min_vma` and `max_vma` from the ELF load segments ({{sw/kernel/scripts/vxbin.py:23-46}}), converts to a raw binary with `objcopy`, pads it to `_edata`, writes both addresses, the image and the footer ({{sw/kernel/scripts/vxbin.py:112-147}}). The footer lists every `__vx_kentry_<name>` symbol; `kernel_main` is exported as `main` ({{sw/kernel/scripts/vxbin.py:75-92}}).',
      ].join('\n\n')),
      vxbinInspector(),
      VX.callout({ kind: 'note', body: '`vxbin.py` packs the names back to back ({{sw/kernel/scripts/vxbin.py:100-105}}) and the loader uses each entry\'s `name_len`, so it never needs a separator. The comment at the top of `module.cpp` says the names are NUL-separated ({{sw/runtime/common/module.cpp:19}}), which does not match the writer.' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 7. Boundary
  // ---------------------------------------------------------------------------------------------
  function boundaryDiagram() {
    const svg = VX.dg.svg({ width: 980, height: 286, label: 'Software and simulator boundary', minWidth: 720 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);
    N({ id: 'sdk', x: 20, y: 24, w: 290, h: 92, tag: 'install-facing SDK', label: 'sw/kernel + sw/runtime', sub: 'headers, libvortex*.so, libvortex2.a', layer: 'runtime', onClick: () => VX.router.go('atlas') });
    N({ id: 'int', x: 670, y: 24, w: 290, h: 92, tag: 'internals', label: 'sim/ + hw/', sub: 'SimX, RTL, simulators', layer: 'simx', onClick: () => VX.router.go('atlas') });
    N({ id: 'com', x: 345, y: 176, w: 290, h: 84, tag: 'shared, never installed', label: 'sw/common', sub: 'vm_types.h, mem_alloc.h, ...', layer: 'doc', onClick: () => VX.router.go('atlas') });
    E({ from: [310, 70], to: [670, 70], arrow: false, kind: 'ctrl', label: 'no #include and no -I either way (CI-checked)', labelAt: [490, 60] });
    E({ from: [165, 116], via: [[165, 218]], to: [345, 218], both: true });
    E({ from: [815, 116], via: [[815, 218]], to: [635, 218], both: true });
    return svg;
  }

  function boundarySection() {
    return VX.section({
      id: 'boundary', title: 'The boundary rule',
      intro: 'The software that ships to users and the simulator or RTL that implements the device are kept apart. That is why the runtime can run unchanged on every backend, and why `sim/simx` cannot call into the runtime.',
    },
      VX.dg.wrap(boundaryDiagram(), 'Click a box to open the atlas. The rule is enforced by `ci/check_sw_sim_boundary.sh`.'),
      VX.richBlock(D.boundary.rules.map((r, i) => (i + 1) + '. ' + r).join('\n') + '\n\nThe rule is stated in {{AGENTS.md:155}} and checked by {{ci/check_sw_sim_boundary.sh:1-20|the CI script}}. The shared directory is where host-side code and on-wire formats that both sides need go. Two concrete cases: `vm_types.h` is included by the runtime\'s `vm.h` ({{sw/runtime/common/vm.h:25}}) and by SimX\'s Command Processor ({{sim/common/cmd_processor.h:69}}); `mem_alloc.h` is used by the runtime allocator ({{sw/runtime/common/vortex2_internal.h:22}}) and by `sim/xrtsim` ({{sim/xrtsim/xrt_sim.cpp:48}}). See [[sw-common]] and the [repo atlas](#/atlas).'),
      VX.callout({ kind: 'note', title: 'How the simx backend fits', body: 'The simx backend has to use SimX, so it includes SimX headers by bare name (`<processor.h>`, `<cmd_processor.h>`, {{sw/runtime/simx/vortex.cpp:30-33}}) and gets them from `-I$(SIM_DIR)/simx -I$(SIM_COMMON_DIR)` ({{sw/runtime/simx/Makefile:10}}). The CI script\'s flag scan looks for `-I` options whose text contains `hw/` or `sim/` ({{ci/check_sw_sim_boundary.sh:121}}); flags spelled with make variables do not contain that text. That is my reading of the script, not something I ran. The practical rule for you: SimX is reached only through the backend library, never from `common/`.' }),
      VX.callout({ kind: 'rtl', body: 'The FPGA backends are the one place `sw/runtime` touches `hw/`: the CI script excludes `sw/runtime/opae` from the `-I` scan because it links the OPAE shell from `hw/syn` ({{ci/check_sw_sim_boundary.sh:104-107}}).' }));
  }

  // ---------------------------------------------------------------------------------------------
  // 8. Chiplet-only
  // ---------------------------------------------------------------------------------------------
  function chipletSection() {
    return VX.section({
      id: 'chiplet', title: 'What the host side means for your study', cls: 'chiplet-only',
      intro: 'The study is SimX-only, so the runtime is part of the **measurement harness**, not part of the design. Three facts about it matter.',
    },
      VX.richBlock([
        '- **Host time is free.** Each launch is its own `Processor::run()`, started by `vortex_start` ({{sw/runtime/simx/vortex.cpp:210-212}}). The 20 DCR writes, the args staging, the polls and the printf drain happen on the host and cost no SimX cycles. {{project/docs/engineering_decisions.md:41|The project notes}} record this: host time is zero between launches.',
        '- **A launch descriptor is 20 words.** The runtime hands the KMU 20 32-bit values per launch ({{sw/runtime/common/queue.cpp:452-477}}), which is 80 bytes. Decision D3 estimates the per-kernel descriptor at about 81 bytes ({{project/docs/engineering_decisions.md:125}}); the two counts come from different structures (DCR words here, the in-simulator `kmu_req_t` there), so treat the match as a sanity check, not an identity.',
        '- **The batch path is not the on-device queue.** `vx_enqueue_commands` does submit a list of DCR writes and launches as one ring batch, but the CP retires each launch fully before the next begins ({{sw/runtime/include/vortex2.h:358-362}}). That models the gap between kernels that D1 wants to remove; it does not give the coordinator a queue of descriptors.',
      ].join('\n')),
      VX.callout({ kind: 'chiplet', title: 'GEMM-chain harness', body: 'The planned harness is a host program built from `sgemm` that launches N GEMMs back to back and checks the final result ({{project/docs/checkin.md:49}}). On this stack that is a loop of `vx_enqueue_launch` on one queue (FIFO order makes the wait lists unnecessary, as the [timeline above](#/software/objects) shows). Keep the host pointers of any `vx_enqueue_write` alive until their events complete, and read each launch\'s `LAUNCH:` line to separate wall-clock from core-idle cycles ([SimX in practice](#/practice)).' }));
  }

  // ---------------------------------------------------------------------------------------------
  VX.pages.register({
    id: 'software', title: 'Software stack', group: 'controls', order: 90, layer: 'runtime',
    summary: 'Host runtime API, driver backends, device-side kernel API and the .vxbin format, via sgemm.',
    render(root, ctx) {
      ensureStyle();
      root.append(
        VX.pageHead({
          kicker: 'Software',
          title: 'Software stack: from sgemm to the device',
          lede: 'Every Vortex program, from a regression test to an OpenCL app, reaches the device through one C API, [[vortex2-api|vortex2.h]]. A small dispatcher loads a [[driver-backend|backend]] by name, and for `simx` the backend runs the simulator inside your process. This page follows `sgemm` from `main()` down to the SimX Command Processor, and from `kernel_main` back up to the CSRs.',
        }),
        stackSection(),
        driverSection(),
        sgemmSection(),
        objectsSection(ctx),
        deviceSection(ctx),
        vxbinSection(),
        boundarySection(),
        chipletSection());
    },
  });
})();
