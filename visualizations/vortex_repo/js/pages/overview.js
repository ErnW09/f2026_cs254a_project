/* Overview: the whole repo as one launch path through layers, with SimX as the lens.
   Owner: foundation. This file is also the reference example of the page contract. */
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;

  const go = (page, anchor) => () => VX.router.go(page, anchor);

  function layerMap() {
    const svg = VX.dg.svg({ width: 980, height: 575, label: 'Vortex layer map', minWidth: 760 });
    const N = (o) => VX.dg.node(svg, o);
    const E = (o) => VX.dg.edge(svg, o);

    // host-side lane
    N({ id: 'app', x: 20, y: 30, w: 220, h: 58, tag: 'host app', label: 'tests/regression/sgemm', sub: 'main.cpp', layer: 'app', onClick: go('software') });
    N({ id: 'api', x: 20, y: 118, w: 220, h: 58, tag: 'runtime API', label: 'vortex2.h', sub: 'sw/runtime/common', layer: 'runtime', onClick: go('software') });
    N({ id: 'drv', x: 20, y: 206, w: 220, h: 58, tag: 'driver backend', label: '--driver=simx', sub: 'sw/runtime/simx', layer: 'runtime', onClick: go('practice') });
    N({ id: 'cp', x: 20, y: 294, w: 220, h: 58, tag: 'command processor', label: 'CommandProcessor', sub: 'sim/common/cmd_processor.h', layer: 'control', onClick: go('launch') });
    N({ id: 'dev', x: 20, y: 394, w: 220, h: 58, tag: 'device code', label: '__vx_cta_entry → kernel', sub: 'sw/kernel', layer: 'kernel', onClick: go('software') });
    E({ id: 'e-app-api', from: [130, 88], to: [130, 118] });
    E({ id: 'e-api-drv', from: [130, 176], to: [130, 206] });
    E({ id: 'e-drv-cp', from: [130, 264], to: [130, 294] });

    // processor
    N({ id: 'proc', x: 270, y: 14, w: 690, h: 440, container: true, tag: 'Processor  ·  ProcessorImpl', label: '', layer: 'compute', onClick: go('hierarchy') });
    N({ id: 'kmu', x: 290, y: 150, w: 150, h: 64, tag: 'one per processor', label: 'Kmu', sub: 'sim/simx/kmu', layer: 'control', onClick: go('launch'),
      chiplet: { role: 'coordinator', text: 'coordinator chiplet' } });
    N({ id: 'cluster', x: 470, y: 50, w: 310, h: 318, container: true, tag: 'Cluster × NUM_CLUSTERS', label: '', layer: 'compute', onClick: go('hierarchy'),
      chiplet: { role: 'compute-chiplet', text: 'compute chiplet' } });
    N({ id: 'socket', x: 485, y: 96, w: 280, h: 186, container: true, tag: 'Socket × ⌈cores/SOCKET_SIZE⌉', label: '', layer: 'compute', onClick: go('hierarchy') });
    N({ id: 'l1', x: 500, y: 236, w: 250, h: 34, label: 'L1 I$ / D$ (shared by the socket)', layer: 'memory', onClick: go('memory') });
    N({ id: 'core', x: 500, y: 136, w: 120, h: 90, tag: 'Core × SOCKET_SIZE', label: 'warps · pipeline', sub: 'LMEM', layer: 'compute', onClick: go('pipeline') });
    N({ id: 'core2', x: 630, y: 136, w: 120, h: 90, tag: 'Core', label: 'CtaDispatcher', sub: 'Scheduler', layer: 'compute', onClick: go('launch', 'dispatcher') });
    N({ id: 'l2', x: 485, y: 296, w: 280, h: 52, tag: 'per cluster', label: 'L2 cache', sub: 'mem/cache_cluster', layer: 'memory', onClick: go('memory') });
    N({ id: 'gbar', x: 815, y: 66, w: 130, h: 64, tag: '>1 cluster', label: 'GbarUnit', sub: 'global barrier', layer: 'compute', onClick: go('hierarchy') });
    N({ id: 'l3', x: 815, y: 296, w: 130, h: 52, tag: 'processor', label: 'L3 cache', sub: 'shared', layer: 'memory', onClick: go('memory'),
      chiplet: { role: 'base-die', text: 'base die' } });
    N({ id: 'dram', x: 815, y: 380, w: 130, h: 52, label: 'Memory (DRAM)', sub: 'mem/memory', layer: 'memory', onClick: go('memory'),
      chiplet: { role: 'base-die' } });

    // edges inside the processor
    E({ id: 'e-cp-kmu', from: [240, 323], via: [[262, 323], [262, 182]], to: [290, 182], kind: 'ctrl', label: 'DCR writes + start', labelAt: [270, 300], labelAnchor: 'start' });
    E({ id: 'e-kmu-core', from: [440, 168], to: [500, 168], label: 'CTAs', labelAt: [470, 159],
      chiplet: { role: 'control-link', text: 'control link' }, chipletAt: [365, 232] });
    E({ id: 'e-core-kmu', from: [500, 198], to: [440, 198], kind: 'ctrl', label: 'credits', labelAt: [470, 211],
      chiplet: { role: 'control-link' } });
    E({ id: 'e-l2-l3', from: [765, 322], to: [815, 322], chiplet: { role: 'data-link', text: 'data link' }, chipletAt: [790, 308] });
    E({ id: 'e-l3-dram', from: [880, 348], to: [880, 380] });
    E({ id: 'e-dev-core', from: [240, 423], via: [[560, 423], [560, 368]], to: [560, 368], kind: 'ctrl', label: 'runs on every core', labelAt: [400, 413] });

    // bands
    N({ id: 'simx', x: 270, y: 466, w: 690, h: 36, label: 'SimX framework: every box above is a SimObject, every arrow a SimChannel or event link', layer: 'simx', onClick: go('simx') });
    N({ id: 'rtl', x: 270, y: 508, w: 690, h: 26, label: 'RTL twin in hw/rtl: Vortex.sv · VX_cluster.sv · VX_socket.sv · VX_core.sv · VX_kmu.sv', layer: 'rtl', cls: 'rtl-only', onClick: go('atlas') });
    N({ id: 'cfg', x: 20, y: 540, w: 940, h: 28, label: 'VX_config.toml → configure → VX_config.h / *.vh → compiled into SimX, RTL and the runtime  (per-build overrides: CONFIGS / blackbox.sh)', layer: 'config', onClick: go('controls') });
    N({ id: 'cfgleft', x: 20, y: 466, w: 220, h: 68, tag: 'controls', label: 'ci/blackbox.sh', sub: '--driver --app --cores …', layer: 'config', onClick: go('controls') });
    return svg;
  }

  const LAYERS = [
    { layer: 'app', title: 'Host application', page: 'software', body: 'A normal C++ program (e.g. sgemm\'s `main.cpp`) that opens a device, creates buffers, loads a `.vxbin` and enqueues a launch.', refs: ['tests/regression/sgemm/main.cpp:129|vx_enqueue_launch'] },
    { layer: 'runtime', title: 'Runtime + driver backend', page: 'software', body: 'The API in `vortex2.h` is the same for every target. `--driver=simx` selects `sw/runtime/simx`, which links SimX into the host process and owns a `Processor` and a `CommandProcessor`.', refs: ['sw/runtime/include/vortex2.h:349', 'sw/runtime/simx/vortex.cpp:223-225'] },
    { layer: 'control', title: 'Command processor + KMU', page: 'launch', body: 'The CP turns queued commands into DCR writes and a start pulse. The [[kmu]] latches the descriptor, walks the [[grid]], and sends one [[cta]] per cycle to a core that has a free launch credit.', refs: ['sim/common/cmd_processor.h:73', 'sim/simx/kmu/kmu.cpp:132|credit gate'] },
    { layer: 'compute', title: 'Hierarchy + core pipeline', page: 'hierarchy', body: '[[processor]] → [[cluster]] → [[socket]] → [[core]]. Each core\'s `CtaDispatcher` turns a CTA into warps; the `Scheduler` and pipeline run them.', refs: ['sim/simx/cluster.h:44', 'sim/simx/socket.h:35', 'sim/simx/core.h:38'] },
    { layer: 'memory', title: 'Memory hierarchy', page: 'memory', body: 'LSU → coalescer → L1 (per socket) → L2 (per cluster) → L3 → DRAM. Each core also has its own local memory. A "disabled" cache level still exists as a pass-through.', refs: ['sim/simx/processor.cpp:179-180|L2 → L3', 'sim/simx/processor.cpp:221-222|L3 → DRAM'] },
    { layer: 'simx', title: 'SimX framework', page: 'simx', body: 'Every block is a `SimObject`; every wire is a typed, backpressured `SimChannel` whose send delay is the latency. Modules never reach into each other — they only talk through their channels.', refs: ['sim/common/simobject.h', 'docs/designs/simobject.md'] },
    { layer: 'config', title: 'Configuration & build', page: 'controls', body: '[[vx-config]] is the single source of truth. `configure` generates the headers every layer includes; [[configs]] and `blackbox.sh` flags override it per build.', refs: ['VX_config.toml:3', 'ci/blackbox.sh:72'] },
    { layer: 'kernel', title: 'Device code', page: 'software', body: 'Kernels are RISC-V programs. Every warp starts at `__vx_cta_entry`, which sets up the stack and arguments and jumps to the kernel; CTA and thread ids come from CSRs.', refs: ['sw/kernel/src/vx_start.S:67', 'sw/kernel/include/vx_spawn2.h'] },
  ];

  VX.pages.register({
    id: 'overview', title: 'Overview', group: 'start', order: 0, layer: 'compute',
    summary: 'The whole repo as one launch path through layers, with SimX as the lens.',
    render(root, ctx) {
      root.append(
        VX.pageHead({
          kicker: 'Start here',
          title: 'Vortex in one picture',
          lede: 'Vortex is easiest to hold in your head as **one kernel-launch path through a few layers**, where the hardware exists twice: as a [[simx]] model in `sim/simx` and as [[rtl]] in `hw/rtl`. This site follows the SimX side and points to the RTL only where it plugs in. Click any box to open its page.',
        }),

        VX.section({ id: 'map', title: 'The layer map' },
          VX.dg.wrap(layerMap(), 'Arrows show the launch path. Dashed = control messages. Turn on **Chiplet overlay** (top right) to see how the CS254A coordinator study maps onto these boxes; turn off **RTL refs** to hide RTL pointers.'),
          VX.legend([
            { label: 'Host app', layer: 'app' }, { label: 'Runtime & driver', layer: 'runtime' }, { label: 'Launch control', layer: 'control' },
            { label: 'Compute hierarchy', layer: 'compute' }, { label: 'Memory', layer: 'memory' }, { label: 'SimX framework', layer: 'simx' },
            { label: 'Config & build', layer: 'config' }, { label: 'Device code', layer: 'kernel' }, { label: 'RTL twin', layer: 'rtl' },
          ])),

        VX.section({ id: 'mental-model', title: 'Seven sentences to hold onto' },
          VX.richBlock([
            '1. The host only talks to the device through the runtime API (`vortex2.h`). `--driver=simx` picks the backend in `sw/runtime/simx`, which links SimX straight into the host process.',
            '2. A launch becomes [[dcr]] writes plus a start pulse through the [[cp]]. The [[kmu]] latches that descriptor and walks the [[grid]].',
            '3. The KMU sends one [[cta]] per cycle to a ready core over a per-core launch lane, limited by launch credits. Each core\'s `CtaDispatcher` turns the CTA into [[warp|warps]].',
            '4. Hierarchy: [[processor]] (KMU, L3, DRAM) → [[cluster]] (L2) → [[socket]] (L1 I$/D$) → [[core]] (warps, pipeline, local memory).',
            '5. In SimX every box is a `SimObject` and every wire a `SimChannel`: latency is the send delay, backpressure is channel capacity, and modules never reach into each other.',
            '6. Everything is parameterized by [[vx-config]]. Per-build overrides go through [[configs]] or [[blackbox]] flags, and the same macros feed SimX, the RTL and the runtime.',
            '7. The RTL in `hw/rtl` is a module-by-module twin. SimX is its timing model, and CI fails when their cycle counts drift apart.',
          ].join('\n'))),

        VX.section({ id: 'layers', title: 'Layers at a glance' },
          VX.cards(LAYERS.map((L) => ({
            kicker: L.layer === 'kernel' ? 'device' : L.layer, layer: L.layer, title: L.title, body: L.body, refs: L.refs,
            foot: `[Open page →](#/${L.page})`,
          })))),

        VX.section({ id: 'reading-order', title: 'Suggested reading order' },
          VX.richBlock([
            '1. [Hardware hierarchy](#/hierarchy): the boxes and what is shared at each level. Play with the sliders.',
            '2. [Kernel launch, end to end](#/launch): the path your project changes, with a cycle-level KMU mini-simulator.',
            '3. [SimX engine](#/simx): `SimObject`, `SimChannel`, the tick loop, and why latency is just a send delay.',
            '4. [SimX in practice](#/practice): what a run does and prints, perf counters, and where to add a knob, counter or link.',
            '5. [Config, build & run](#/controls): how a TOML knob reaches the code, and the `blackbox.sh` command builder.',
            '6. [Memory hierarchy](#/memory), then [Core pipeline & SIMT](#/pipeline) for the inside of a core.',
            '7. [Software stack](#/software) and [Repo atlas](#/atlas) when you need to find something. [Glossary](#/glossary) any time.',
          ].join('\n'))),

        VX.section({ id: 'how-to-read', title: 'How to read this site' },
          VX.richBlock('**Code chips** link every claim to the source at the pinned commit. Click the path to copy `vortex/<path>:<line>`; click ↗ to open it on GitHub. The tag says which layer the file belongs to:'),
          h('div', { class: 'refs' },
            VX.ref('sim/simx/kmu/kmu.cpp:132'), VX.ref('sim/common/simobject.h'), VX.ref('hw/rtl/VX_kmu.sv:16'), VX.ref('sw/runtime/common/queue.cpp'),
            VX.ref('sw/kernel/src/vx_start.S:67'), VX.ref('VX_config.toml:372'), VX.ref('ci/blackbox.sh:72'), VX.ref('docs/designs/simobject.md'), VX.ref('project/docs/checkin.md')),
          VX.richBlock('**Dotted terms** such as [[kmu]], [[cta]] or [[socket]] show a definition, the CUDA equivalent and code locations on hover. **RTL refs** (top bar) shows or hides the RTL counterparts; it is on by default but the RTL is always secondary. **Chiplet overlay** recolors diagrams and shows notes for the CS254A coordinator study.'),
          VX.callout({ kind: 'rtl', body: 'Blocks like this one only appear while **RTL refs** is on. They say where the RTL counterpart of a SimX piece lives, without going into the RTL itself.' }),
          VX.callout({ kind: 'chiplet', body: 'Blocks like this one only appear while **Chiplet overlay** is on.' })),

        VX.section({ id: 'chiplet', title: 'Your study on this map', cls: 'chiplet-only' },
          VX.richBlock('With the overlay on, the layer map above shows the CS254A split into control and compute. Each idea in the study corresponds to an existing SimX object:'),
          VX.table({
            columns: [{ key: 'idea', label: 'Study concept' }, { key: 'simx', label: 'SimX object today' }, { key: 'where', label: 'Where' }],
            rows: [
              { idea: '[[coordinator]]', simx: 'The single processor-level `Kmu`', where: '{{sim/simx/processor.cpp:50-52|Kmu::Create}}' },
              { idea: '[[compute-chiplet]]', simx: 'One `Cluster` (cores, L1s, private L2)', where: '{{sim/simx/processor.cpp:64-68|clusters}}' },
              { idea: '[[control-link]]', simx: 'Per-core `kmu-lane` RegSlice + `kmu-credit` RegSlice, with a `DelayBuffer` in front when `VX_CFG_KMU_LINK_LATENCY > 1`', where: '{{sim/simx/processor.cpp:79-127}}' },
              { idea: 'Launch buffer depth', simx: '`Kmu::LAUNCH_CREDITS`; the dispatcher\'s `bus_in` is sized to hold every credited CTA', where: '{{sim/simx/kmu/kmu.h:59}} {{sim/simx/cta_dispatcher.cpp:25}}' },
              { idea: '[[data-link]]', simx: 'Each cluster\'s memory ports bound straight to the L3 (no delay yet)', where: '{{sim/simx/processor.cpp:179-180}}' },
              { idea: '[[base-die]]', simx: 'The `l3cache` + `Memory` objects', where: '{{sim/simx/processor.cpp:221-222}}' },
              { idea: 'Launch accounting', simx: '`LAUNCH:` line with wall-clock and core-idle cycles per run', where: '{{sim/simx/processor.cpp:388-394}}' },
            ],
          }),
          VX.callout({ kind: 'chiplet', title: 'What commit 532d749 changed', body: [
            '- `VX_config.toml` gained a `[chiplet]` section with `VX_CFG_KMU_LINK_LATENCY` and `VX_CFG_KMU_LAUNCH_CREDITS` {{VX_config.toml:372-381}}.',
            '- `processor.cpp` inserts a `DelayBuffer` on each launch lane and credit return when the latency is above 1, and prints the `LAUNCH:` line {{sim/simx/processor.cpp:89-90}}.',
            '- `kmu.h` takes its credit count from the config {{sim/simx/kmu/kmu.h:59}}, and the dispatcher\'s `bus_in` now holds every credited CTA {{sim/simx/cta_dispatcher.cpp:25}}.',
          ].join('\n') }),
          VX.richBlock('Planned work (data link, dispatch policies, completion messages, kernel queue) is listed in {{project/docs/checkin.md|checkin.md §3.3}} and {{project/docs/engineering_decisions.md}}.')),
      );
    },
  });
})();
