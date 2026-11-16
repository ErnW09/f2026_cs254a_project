# Vortex Repo Explorer — build spec

Contract for everyone who writes a page. Read all of it before writing code. The foundation (shell,
components, overview and glossary pages, core glossary) is done. Each page owner writes only their own files.

## 1. Goal and reader

The reader is a CS254A (GPU microarchitecture) grad student with an advanced-packaging/STCO background.
They are modifying **SimX** for a coordinator-chiplet study: a central die holds the KMU and launch logic,
and compute chiplets are Vortex clusters. They find it hard to abstract the repo's controls, hierarchy,
terminology and system. The site has to give them correct mental models, tied to the code, that they
can explore interactively.

- **SimX first.** Lead with SimX classes, files and behavior. The RTL is secondary. Mention where the RTL counterpart
  lives (an `rtl` ref chip or a `kind: 'rtl'` callout, which hides when the RTL toggle is off) in at most a sentence or two.
  Never explain RTL internals.
- **Grad-level, plain language.** Short paragraphs, concrete nouns, no filler, no marketing tone, no emoji.
  Define every acronym through a `[[term]]` on first use. Sentence-case headings.
- **Interactive where it builds understanding.** Each interactive element should answer a specific question.
  No decoration.

## 2. Accuracy rules (non-negotiable)

- Vortex source (read-only): `/home/ernwang/coursework/cs254a/project/vortex` at commit `532d749` (branch `chiplet`).
  CS254A project docs: `/home/ernwang/coursework/cs254a/project/docs/` (`checkin.md`, `engineering_decisions.md`,
  `CS254A Project Proposal v2.md`). Logs and results: `/home/ernwang/coursework/cs254a/project/{logs,results,scripts}`.
- **Every factual claim about the code must come from a file you actually read in this session.** Cite it with a
  code chip. Do not rely on memory of upstream Vortex: this fork has diverged (SimX v3, KMU, CP, chiplet commit).
- Line numbers must point at the line that shows the thing (the class/function/field/statement), not a nearby comment.
  Verify with `python3 tools/check_refs.py <your files> --show` and **read the printed source lines**.
- If you cannot verify something, leave it out. As a last resort, write "(unverified)" next to it.
- Do **not** run `git` against the vortex checkout (the sandbox blocks it). Read files directly (`cat`, `sed -n`, `grep -n`).
- Do not modify anything outside `visualizations/vortex_repo/` and never touch the vortex tree.
- When you describe something the CS254A study changed or plans, cite the project docs (`{{project/docs/checkin.md}}`).

## 3. Tech constraints

- Zero dependencies, no build step. Plain HTML/CSS/vanilla JS (ES2020) and hand-written inline SVG.
- The site opens from `file://`, so **no ES modules, no `fetch`, no external URLs** except GitHub links that `VX.ref` makes.
  Each file is a classic script wrapped in an IIFE: `(function () { 'use strict'; const VX = window.VX; ... })();`
- Data lives in JS files that assign to `window.VX.data.<id>`. Script order is fixed in `index.html`
  (core → glossary data → page data → pages → app). **Do not edit `index.html`, `css/style.css`, `js/core/*` or `js/app.js`.**
  If you need a style, add a scoped `<style>` element from your page's render function. Prefix every class with your
  page id (e.g. `.launch-gantt`) and use only the CSS variables in `css/style.css` (§7). If you need a helper, write it
  inside your page file.
- Use `localStorage` only through `VX.store` (it tolerates being blocked), and only for per-viewer conveniences.
- Must work in current Chrome and Firefox, light and dark theme (follow the tokens), and at phone width (390px):
  no page-level horizontal scroll. Wide diagrams use `VX.dg.svg({ minWidth })` so they scroll inside their wrap.
- Respect `prefers-reduced-motion` for autoplay (start paused). Stop all timers on navigation (use `ctx.*`, §5).

## 4. File ownership

| Owner | Page id(s) | Files you own (write only these) |
|---|---|---|
| foundation | `overview`, `glossary` | everything in `js/core`, `css`, `index.html`, `js/app.js`, `data/glossary/core.js`, `js/pages/{overview,glossary}.js`, `tools/{check_refs.py,selftest.sh,screenshot.sh}` |
| A | `atlas`, `subsystems` | `js/pages/atlas.js`, `js/pages/subsystems.js`, `data/atlas.js`, `data/subsystems.js`, `data/glossary/atlas.js` |
| B | `hierarchy` | `js/pages/hierarchy.js`, `data/hierarchy.js`, `data/glossary/hierarchy.js` |
| C | `pipeline` | `js/pages/pipeline.js`, `data/pipeline.js`, `data/glossary/pipeline.js` |
| D | `launch` | `js/pages/launch.js`, `data/launch.js`, `data/glossary/launch.js` |
| E | `memory` | `js/pages/memory.js`, `data/memory.js`, `data/glossary/memory.js` |
| F | `simx` | `js/pages/simx.js`, `data/simx.js`, `data/glossary/simx.js` |
| G | `controls` | `js/pages/controls.js`, `data/controls.js`, `data/config_knobs.js`, `tools/extract_config.py`, `data/glossary/controls.js` |
| H | `software` | `js/pages/software.js`, `data/software.js`, `data/glossary/software.js` |
| I | `practice` | `js/pages/practice.js`, `data/practice.js`, `data/glossary/practice.js` |

Each file currently holds a stub. Replace it entirely. Keep the page's `id`, `group`, `order` and `layer` from the stub, and drop `stub: true`.

## 5. Page contract

```js
(function () {
  'use strict';
  const VX = window.VX;
  const h = VX.h;
  VX.pages.register({
    id: 'launch', title: 'Kernel launch, end to end', group: 'execution', order: 30, layer: 'control',
    summary: 'One line used in nav tooltips and search.',
    render(root, ctx) {
      root.append(
        VX.pageHead({ kicker: 'Execution', title: '…', lede: 'One or two sentences (rich text).' }),
        VX.section({ id: 'path', title: 'The launch path', intro: 'Optional rich block.' }, child1, child2),
      );
      // optional: return a cleanup function
    },
  });
})();
```

- `root` is an empty `<main>`. Build DOM with `VX.h` and the components below. Do not use `innerHTML` with
  interpolated strings (the `html:` attribute is for static, author-written markup only).
- `ctx.anchor`: the section id from `#/<page>/<anchor>` (the router scrolls to it after render).
- `ctx.onCleanup(fn)`, `ctx.interval(fn, ms)`, `ctx.timeout(fn, ms)`, `ctx.raf(fn)` (a loop until `fn` returns false), and
  `ctx.on('overlay'|'rtl'|'theme', fn)`. All of these are torn down on navigation. Never use bare `setInterval`/`addEventListener` on
  `window`/`document` without a matching `ctx.onCleanup`.
- Sections (`VX.section`) automatically feed the right-hand table of contents. Use 4–8 per page.
- Internal links: `#/<page>` or `#/<page>/<section-id>`. Link generously to other pages instead of re-explaining them.

## 6. API reference (js/core)

**DOM** — `VX.h(tag, attrs?, ...children)`. attrs: `class` (string|array), `style` (object, supports `--vars`),
`dataset`, `onClick`/`onInput`/…, `text`, other attributes. Children: Node | string | array | null.
`VX.s(tag, attrs?, ...children)` is the same for SVG. Also `VX.frag(...)`, `VX.clear(el)`.

**Rich text** — `VX.rich(str)` (inline) / `VX.richBlock(str)` (paragraphs; `- ` bullets; `1. ` numbered).
Any `body`/`intro`/`lede`/table-cell string goes through these. Markup:

| Markup | Result |
|---|---|
| `` `code` `` | inline code |
| `**bold**` | bold (may contain other markup) |
| `[[kmu]]`, `[[warp\|warps]]` | glossary term with tooltip (id, term or alias; label after `\|`) |
| `{{sim/simx/kmu/kmu.cpp:132}}` | code chip; path is relative to `vortex/` |
| `{{sim/simx/kmu/kmu.cpp:128-158\|grid walk}}` | chip with a line range and a label |
| `{{project/docs/checkin.md}}` | chip for a file in the CS254A project repo |
| `[label](#/launch/kmu)`, `[label](https://…)` | internal or external link |

**Code chips** — `VX.ref(spec, {label, full})` and `VX.refs([specs])` (a row). A spec is a string `'path:line'`, `'path:a-b'`,
`'path|label'`, or `{path, line, end, label}`. The kind (SimX/RTL/SW/KERNEL/CFG/TEST/DOC/PROJ) is inferred from the path:
`sim/simx`, `sim/common` → SimX; `hw/`, `sim/rtlsim` → RTL (hidden when the RTL toggle is off); `sw/kernel` → KERNEL; other `sw/` → SW;
the TOML files, `configure` and `profiles/` → CFG; `tests/`, `ci/` → TEST; `docs/` → DOC; `project/` → PROJ.

**Terms** — `VX.term(key, label?)` returns a term span. `VX.glossary.get(key)` returns an entry.

**Components** (strings are rich text):
- `VX.pageHead({kicker, title, lede})`, `VX.section({id, title, intro, cls}, ...children)`
- `VX.callout({kind, title?, body})`. kind: `note | tip | warn | simx | rtl` (shown only while RTL refs are on) `| chiplet` (shown only while the overlay is on).
- `VX.card({title, kicker, layer, body, refs, foot, onClick, href, id})`, `VX.cards([cardOpts])`
- `VX.table({columns:[{key,label,num,render(row,i)}], rows, onRowClick, rowClass, compact})` → wrapped table
- `VX.tabs([{id,label,render:()=>Node}], {initial, onChange})` → el with `el.select(i)`. Panels render lazily.
- `VX.codeblock({title, ref, code, lang:'cpp'|'sh'|'toml'|'sv'|'none', start, highlight:[n,'a-b'], onLineClick(n)})` → el with `el.highlight([...])`.
  **Copy code excerpts verbatim from the source** and set `start` to the real first line number.
- `VX.stepper({steps:[{title, tag, layer, body, refs, rtl}], onStep(i, step), autoplayMs, ctx, title})` → `{el, go, next, prev, index, stop}`
- Controls: `VX.ui.slider({label, min, max, step, value, values?, format, hint, onInput})`, `VX.ui.select({label, options, value, onChange})`,
  `VX.ui.toggle({label, value, onChange})`, `VX.ui.number({...})`, `VX.ui.button({label, onClick, primary})`.
  Each returns `{el, get(), set(v)}`. `VX.ui.panel(title, [controls], extra?)` lays them out. `VX.ui.metrics([{id,label,value}])` returns `{el, set(id, v)}`.
- `VX.legend([{label, layer}])`, `VX.pill(label, layer)`, `VX.content(x, block)` (node, string, array or function → node)

**Diagrams** (`js/core/diagram.js`):
- `VX.dg.svg({width, height, label, minWidth, maxWidth})`: width and height are viewBox units. Wrap the result with `VX.dg.wrap(svg, caption)`.
- `VX.dg.node(parent, {id, x, y, w, h, label, sub, tag, layer, container, onClick, title, chiplet:{role, text}, cls})`
- `VX.dg.edge(parent, {id, from:[x,y], to:[x,y], via:[[x,y]…], kind:'ctrl', label, labelAt, labelAnchor, arrow, both, chiplet:{role,text}, chipletAt})`
- `VX.dg.text(parent, x, y, str, {cls, anchor, maxChars})`, `VX.dg.setActive(svg, ids, {dimOthers})`, `VX.dg.token(parent, pts, {durMs, ctx, onDone})`
- CSS classes you can reuse in SVG: `.dg-label`, `.dg-sub`, `.dg-tag`, `.dg-edge`, `.dg-edge-label`, `.dg-token`. Color comes from
  `data-layer` on a node (it sets `--k`). For custom shapes use `fill: var(--…)` / `stroke: var(--…)`, never hex colors.
- Lay diagrams out by hand on a grid, with ≥ 12px gaps and no overlapping labels. Check with a screenshot (§10).

**Globals** — `VX.state.overlay | rtl | theme`, `VX.on/emit`, `VX.store.get/set`, `VX.toast(msg)`, `VX.copy(text)`,
`VX.fmt(n)`, `VX.clamp`, `VX.range(n)`, `VX.slug`, `VX.router.go(page, anchor)`.

## 7. Visual language

Layer colors (use them through `data-layer="<layer>"` or `var(--c-<layer>)`): `app` blue (host app), `runtime` indigo,
`control` amber (CP/KMU/launch), `compute` teal (cluster/socket/core/pipeline), `memory` purple, `simx` green (SimX framework),
`config` rose, `kernel` sky (device code), `rtl` gray (always secondary), `test` ochre, `doc` stone, `chiplet` orange (overlay only).
Surfaces: `--bg --surface --surface-2 --surface-3 --border --border-strong --text --text-2 --text-3`. Status colors: `--ok --warn --bad`.
Fonts: `--font`, `--mono`. Pick the layer by what a thing **is**, consistently across pages.

## 8. Glossary

Each owner writes `data/glossary/<page>.js`:

```js
window.VX.glossary.add('launch', [
  { id: 'launch-credit', term: 'Launch credit', aka: ['credit', 'LAUNCH_CREDITS'], category: 'launch', page: 'launch',
    short: 'One sentence, ≤ 220 chars, rich text allowed.',
    long: 'Optional longer rich block.',
    cuda: 'Optional CUDA/NVIDIA analogue.',
    simx: ['sim/simx/kmu/kmu.h:59'], rtl: ['hw/rtl/…'], refs: ['docs/…'],
    related: ['kmu', 'cta'] },
]);
```

- Categories: `model hierarchy launch pipeline memory simx practice config software accel tooling chiplet`.
- **Ids are global and the first definition wins.** Do not redefine an id from another owner. These ids already exist (`data/glossary/core.js`):
  `thread warp simt tmask cta grid kernel host device processor cluster socket core kmu cp dcr csr simx rtlsim rtl vx-config configs blackbox coordinator compute-chiplet base-die control-link data-link`.
- Reserved ids by owner. Define yours (add more if needed). Use anyone's freely in `[[…]]`; an undefined one shows as a red dashed term
  and I fill it in at integration:
  - **A**: `dxa rtu raster tex om mufu vm mmu tlb gem5 sst firesim foldsim opae xrt afu beacon sw-common third-party`
  - **B**: `gbar global-core-id num-sockets cluster-dim-hw` (B may add hierarchy-only terms)
  - **C**: `scheduler fetch decode sequencer uop ibuffer scoreboard operand-collector opc-unit dispatch func-unit alu fpu lsu sfu tcu wctl commit ipdom split join pred wspawn tmc bar issue-width issue-slice instr-trace warp-barrier`
  - **D**: `kmu-req grid-walk launch-lane launch-credit cta-dispatcher ctx-id warp-step cta-cluster lmem-slot busy startup-pc vx-cta-entry any-running launch-dcr`
  - **E**: `memreq memrsp coalescer lmem l1-cache icache dcache l2-cache l3-cache llc mshr cache-bypass cache-cluster cache-bank cache-line sector write-back amo flush dram-sim link-latency`
  - **F**: `simobject simchannel simplatform simeventlink regslice delaybuffer tfifo cardinal-rule execution-domain timing-wheel delta-event backpressure pending-count launch-keep-scope tick sim-idle`
  - **G**: `configure build-dir gen-config xconfigs hw-profile expr-knob enabled-mirror regression ci-catalog perf-gate model-parity`
  - **H**: `vortex2-api legacy-api driver-backend stub-driver vx-queue vx-buffer vx-module vx-event vxbin vxsymtab vx-spawn2 kernel-arg mscratch uva pocl chipstar mesa-vortex`
  - **I**: `perf-class mpm mcycle launch-line perf-line debug-level dt-macro simx-main instr-trace-log`
- Every entry needs `id`, `term`, `short`. Add `page: '<your page id>'` so the glossary links back. Add `cuda` where there is a real analogue.

## 9. Chiplet overlay

When the overlay is on, `body.overlay-on` is set and `ctx.on('overlay', fn)` fires. Support it on your page where it is relevant:
- `VX.callout({kind: 'chiplet', body})` for study notes. Cite the project docs or 532d749.
- Diagram elements get `chiplet: {role, text}`. Roles: `coordinator` (the KMU and launch logic), `compute-chiplet` (a cluster), `control-link`
  (KMU lanes and credits), `data-link` (cluster L2 → L3), `base-die` (L3 + DRAM). CSS outlines them in orange and shows `text`.
- Sections that only make sense for the study: `VX.section({ cls: 'chiplet-only', … })`.
- The study's scope: SimX only. Claim 1 is that control is cheap over a link if each chiplet buffers 1–2 CTAs. Claim 2 is that control bytes are
  tiny next to data bytes. Claim 3 is that a global view beats local views. Commit `532d749` added `VX_CFG_KMU_LINK_LATENCY`,
  `VX_CFG_KMU_LAUNCH_CREDITS` and the `LAUNCH:` accounting line. Its commit message notes that a `RegSlice` with a multi-cycle delay hung
  the launch, which is why the extra latency is a `DelayBuffer` in front of the 1-cycle slice. Planned work is in `checkin.md` §3.3 and decisions D1–D8.

## 10. Verify before you report

Run from `visualizations/vortex_repo/`:

1. `bash tools/selftest.sh <page-id>`: must print `ok` with no errors, unknown terms or bad refs. (It renders in headless Chrome,
   opens every tab and toggles the overlay.)
2. `python3 tools/check_refs.py js/pages/<page>.js data/<page>.js data/glossary/<page>.js --show`: 0 problems, **and read the
   printed lines** to confirm each citation shows what you claim.
3. `bash tools/screenshot.sh <page-id> /home/ernwang/.claude/jobs/6a08d1c9/tmp/<page>-light.png "" 1440 2600`, then the same with
   `"theme=dark&overlay=1"`, and at phone width (`390 2400`). Open the PNGs with the Read tool and fix overlaps, clipping, illegible text
   and horizontal page scroll. (Screenshots are taken at load, before timers advance.)
4. Exercise every interactive control at least once in your head against the code it models. For simulators, write down the rule set
   at the top of the data file with citations.

## 11. Report back

Report concisely:
- the files you wrote;
- sections and interactive elements (one line each);
- glossary ids you added;
- `[[ids]]` you used that you did not define;
- every claim you could not verify, and any modeling simplification (especially in simulators);
- your selftest and check_refs results.

## 12. Page outlines

Each outline is a minimum, not a script. Improve on it when the code shows a better way to explain something.
"Read" lists where to start reading; follow the code from there.

### A1. Repo atlas (`atlas`)
- An interactive tree of the repo, 2–3 levels deep: `sim/` (each SimX subdir), `hw/rtl/*`, `sw/*`, `tests/*`, `ci/`, `docs/`, `profiles/`,
  `third_party/`, and the generated `build/`. Each node gets a one-line role, its layer color, 1–3 "start here" file chips and a link to the page that covers it.
  Add a layer filter and a text filter.
- **Generated vs. source**: what `configure` copies or instantiates into `build/` (ci, runtime, sim, tests, generated `VX_config.h`/`.vh`), and why
  you run things from `build/`.
- **The boundary rule**: `sw/kernel` + `sw/runtime` vs. `sim/` + `hw/`, with `sw/common` shared, enforced by `ci/check_sw_sim_boundary.sh`. Draw it as a diagram.
- **SimX file map**: `sim/simx/*` grouped by role (orchestration, per-core pipeline, functional units, memory, accelerators, integration such as SST/gem5).
  Make it scannable.
- **SimX ⇄ RTL twin table**: the major SimX objects and their RTL counterparts (RTL column as rtl chips).
- Read: `docs/codebase.md`, `AGENTS.md` §2 and §6, `configure`, `ci/check_sw_sim_boundary.sh`, directory listings, `docs/designs/simx_simulator_architecture.md` §3.

### A2. Subsystem cards (`subsystems`)
- One card each for: command processor internals, FPU, MUFU, TCU (tensor), DXA (async copy/multicast), RTU (ray tracing), graphics (raster/tex/om),
  virtual memory (MMU/TLB/PTW), AMO, global barrier, debug (DTM/GDB), and simulator integrations (gem5, SST, FireSim, foldsim).
- Each card: purpose (2–3 sentences), how it is enabled (the actual `VX_CFG_*` knob, with default and a toml chip), SimX files, RTL dir (rtl chip),
  design doc, an example test, and whether it touches the launch path.
- Filters: "enabled by default", and the layer it plugs into. A small diagram showing where each subsystem attaches in the hierarchy (socket, core, processor).
- Read: the intro and SimX section of each design doc in `docs/designs/`, `VX_config.toml`, `sim/simx/<subsystem>/`.

### B. Hardware hierarchy (`hierarchy`)
- **Live config → object tree**. Sliders/toggles for `NUM_CLUSTERS`, `NUM_CORES` (per cluster), `SOCKET_SIZE`, `NUM_WARPS`, `NUM_THREADS`, L2/L3 enable
  (plus I$/D$ enable if useful), and a select that loads a `profiles/*.json` hardware profile. Render the processor as nested boxes:
  KMU, L3, DRAM and GBAR (only when there is more than one cluster); clusters with L2 (drawn as a pass-through when disabled); sockets with their
  L1 I$/D$ count (`NUM_ICACHES = up(SOCKET_SIZE/4)` etc., from the toml expressions); cores with a warps × threads grid. Show global core ids in the
  order the KMU sees them, and the SimX object names exactly as the constructors build them (check the `snprintf` names).
  Collapse gracefully at large counts.
- Derived numbers panel: `NUM_SOCKETS`, total cores and threads, caches per level, `ISSUE_WIDTH` and the other expressions that depend on these
  knobs. Cite the toml/constants lines.
- Click a box → detail panel: SimX class + file, what it owns (children and channels), what it shares, which knobs size it, RTL counterpart.
- **What lives at each level**: a table (level | SimX class | owns | shared resource | config knobs | RTL).
- **How the tree is built**: the constructor chain (`ProcessorImpl` → `Cluster::Create` → `Socket::Create` → `Core::Create`) and the channels bound
  between levels (KMU lanes, L1 link `DelayBuffer`s, L2 ports, L3 binding).
- Chiplet overlay: clusters labeled as chiplets, KMU as coordinator, control link to every core, a data link per cluster, base die.
  Also note the planned "same total cores and total L2" sizing (decision D5).
- Read: `sim/simx/processor.cpp`, `processor_impl.h`, `cluster.{h,cpp}`, `socket.{h,cpp}`, `core.{h,cpp}` (constructors), `constants.h`,
  `VX_config.toml` `[platform]`/`[pipeline]`/caches, `profiles/*.json`, `docs/designs/microarchitecture.md`, `core_partitioning.md`.

### C. Core pipeline & SIMT (`pipeline`)
- **Pipeline diagram** of the SimX core: Scheduler (warp select, PC) → fetch / I$ → decompressor → Decoder → Sequencer (uops) → IBuffer →
  Scoreboard → Operands/OpcUnit (register files) → Dispatcher → functional units (ALU, FPU, LSU, SFU{WCTL, CSR, …}, TCU) → commit → writeback.
  Click a stage → panel: SimX class/file, what it does, the channels in and out, key state, sizing knobs, RTL counterpart.
- **An instruction's journey**: a stepper following one `instr_trace_t` through the stages, highlighting the diagram.
- **SIMT and divergence**: an interactive demo with a small warp (4–8 threads) and a branchy snippet, stepping SPLIT/JOIN with the IPDOM stack
  and thread masks drawn. Plus a table of the ISA extensions (TMC, WSPAWN, SPLIT, JOIN, PRED, BAR, …) with their `vx_intrinsics.h` wrappers and
  the SimX code that executes them.
- **Partitioning**: issue slices by warp id (`wid mod ISSUE_WIDTH`) and blocks per FU, briefly with a diagram. Link to the hierarchy page for sizing.
- **Warp lifecycle**: spawn (from the CTA dispatcher, link to the launch page), barriers (`BarrierUnit`), retirement.
- Read: `sim/simx/core.{h,cpp}`, `scheduler.*`, `decode.*`, `decompressor.*`, `sequencer.*`, `scoreboard.*`, `operands.*`, `opc_unit.*`, `dispatcher.*`,
  `func_unit.h`, `alu_unit.*`, `fpu_unit.*`, `lsu_unit.*`, `sfu_unit.*`, `wctl_unit.*`, `csr_unit.*`, `barrier_unit.*`, `instr_trace.h`, `instr.h`,
  `docs/designs/microarchitecture.md`, `core_partitioning.md`, `sw/kernel/include/vx_intrinsics.h`.

### D. Kernel launch, end to end (`launch`), the most important page
- **End-to-end stepper** (≈12–16 steps) with a path diagram that highlights per step. Host `vx_enqueue_launch` → runtime (`queue.cpp`: block
  checks, `warp_step`, the DCR writes) → SimX driver backend → `CommandProcessor` → `Processor::dcr_write` → `Kmu::dcr_write` → `Kmu::start`
  (from `ProcessorImpl::run`) → KMU tick: grid walk, target-core selection, credits → launch lane (RegSlice, plus a DelayBuffer when the link
  latency is above 1) → `CtaDispatcher::bus_in` → admission (LMEM slot, warps, context tables), credit back → `Scheduler` warps start at the
  startup PC → `__vx_cta_entry` → kernel reads `blockIdx` via CSRs → warp retire → CTA retire → `busy`/`any_running` → `run()` exits when idle →
  `LAUNCH:` line → completion reported back to the host. Every step gets SimX chips (and an rtl chip where one exists).
- **`kmu_req_t` anatomy**: fields with byte sizes, split into per-kernel and per-CTA, tied to decision D3's byte estimate (chiplet overlay).
- **Grid walk**: an interactive grid (dims and cluster dims) that animates the order CTAs are emitted, following the nested-counter logic
  (`group_origin`/`intra_offset`), `is_first_of_cluster` and cluster locking.
- **KMU mini-simulator (faithful)**: re-implement the KMU's per-cycle rules from `kmu.cpp` in JS: round-robin pointer and how it advances, one CTA per
  cycle, a core is ready when the lane is not full and `inflight < LAUNCH_CREDITS`, credits return on **admission** (not completion), and the link
  latency each way (DelayBuffer + RegSlice). Model the dispatcher's admission capacity from `cta_dispatcher.cpp` (how many CTAs can be resident given
  warps per CTA vs `NUM_WARPS`). Inputs: number of CTAs, clusters × cores, warps per CTA, `LAUNCH_CREDITS`, `KMU_LINK_LATENCY`, CTA run time (with an
  imbalance option). Output: a per-core Gantt chart, KMU lane activity, total cycles, core-idle cycles and comparison with latency 1.
  State clearly which parts are exact (dispatch and credit rules) and which are abstracted (CTA execution time). Write the rule set with citations
  in `data/launch.js`.
- **Done detection**: how `ProcessorImpl::run()` decides the launch is over (polling `any_running` plus `SimPlatform::idle()`), and what
  the `busy` tree means. Note that the KMU never learns when a CTA finishes.
- **RTL counterpart**: one callout. `VX_kmu.sv` plus a tree of `VX_kmu_bus_arb` routers in RTL, versus direct per-core lanes in SimX.
- Chiplet overlay: coordinator and control link on the diagram; where D1 (completion message hook), D2/D4 (dispatch policy in target selection) and
  D3 (message format) would change code. Cite `checkin.md`/`engineering_decisions.md`.
- Read: `docs/designs/cta_dispatch_architecture.md`, `kernel_entry_and_dispatch.md`, `command_processor.md` (launch parts),
  `sw/runtime/common/queue.cpp`, `runtime_helpers.cpp`, `sw/runtime/simx/vortex.cpp`, `sim/common/cmd_processor.{h,cpp}`, `sim/simx/processor.cpp`,
  `kmu/kmu.{h,cpp}`, `cta_dispatcher.{h,cpp}`, `scheduler.{h,cpp}`, `regslice.h`, `delay_buffer.h`, `sw/kernel/src/vx_start.S`,
  `sw/kernel/include/vx_spawn2.h`, project `docs/checkin.md` + `docs/engineering_decisions.md`.

### E. Memory hierarchy (`memory`)
- **Hierarchy diagram** of the SimX objects: LSU → MemCoalescer → LocalMemSwitch (LMEM vs. global) → LsuMemAdapter → L1 D$ (per socket,
  `CacheCluster`) → L1 link → L2 (per cluster) → L3 → `Memory` (DRAM model), plus the I$ path from fetch. L2/L3 enable toggles show the
  pass-through (bypass) behavior. Click → panel.
- **A load's journey**: a stepper for a load that misses everywhere, then the response coming back. Show `MemReq`/`MemRsp` fields and where tags,
  MSHRs and fills happen.
- **Message anatomy**: `MemReq`/`MemRsp` from `types.h` with field meanings.
- **The SimX `Cache`**: banks, tags, MSHR, replacement, write-through vs. write-back, line/sector/word geometry, with a config-knob table from
  the toml cache sections (defaults cited).
- **Local memory**: per-core LMEM, how an address is routed to LMEM vs. global, and its relation to CTA LMEM slots (link to the launch page).
- **Link latencies today**: `L1_LINK_LATENCY`/`L2_LINK_LATENCY` and where their DelayBuffers sit. The L2→L3 binding has none
  (chiplet overlay: the planned data link, `processor.cpp:179-180`).
- Brief: AMOs at the LLC, flush, the DRAM model configuration. Link out instead of going deep.
- Read: `sim/simx/mem/*`, `socket.cpp`, `cluster.cpp`, `processor.cpp`, `core.cpp` (LSU/LMEM wiring), `types.h`, `docs/designs/cache_subsystem.md`
  (§1, §7, §8), `lsu_pipeline_design.md` (intro), `atomic_memory_operations.md` (intro), `docs/simulation.md` (DRAM model).

### F. SimX engine (`simx`)
- **The building blocks**: `SimObject<Impl>` (CRTP, `Create`, `on_tick`/`on_reset`, auto-skip), `SimChannel<Pkt>` (`send(pkt, delay)`, capacity,
  `pending_count`, endpoint vs. forwarding, `bind`, type-converting bind, `tx_callback`), `SimEventLink`, events, `SimPlatform` (the tick loop, timing
  wheel, delta events, creation order, `idle()`), `RegSlice`, `DelayBuffer`, `TFifo`, execution domains and `SIMX_MT`, and the Cardinal Rule.
  Each one gets a short explanation, a verbatim code excerpt and chips.
- **Channel playground**: a producer and a consumer on a channel with adjustable send delay, capacity and consumer rate. Animate per cycle: occupancy,
  in-flight packets, refusals/backpressure. Semantics must match `simobject.h` exactly; explain `pending_count` vs. `queue_size`.
- **One tick, step by step**: a stepper over what `SimPlatform::tick()` does in order, with the code.
- **RegSlice vs. DelayBuffer vs. plain channel**: latency and throughput side by side, tied to how `532d749` built the control link and why a
  multi-cycle `RegSlice` hung the launch (verify the mechanism in `regslice.h` before explaining it; if you cannot, say only what the commit message says).
- **A real object graph**: the launch-bus and one cluster's objects with their real names and bindings, as an SVG.
- **Writing a SimObject**: a minimal skeleton that follows the patterns in `simobject.md` §6, plus reset semantics and `LaunchKeepScope` (what survives
  between launches).
- RTL counterpart (one callout): the same module boundaries; a channel plays the role of a valid/ready interface.
- Read: `docs/designs/simobject.md` (all), `simx_simulator_architecture.md`, `sim/common/simobject.h`, `sim/simx/regslice.h`, `delay_buffer.h`,
  `processor.cpp`, `kmu/kmu.cpp` (as an example), `ci/check_simx_mt_boundary.sh`.

### G. Config, build & run (`controls`)
- **Config pipeline diagram**: `VX_config.toml` + `VX_types.toml` → generator (`ci/gen_config.py`) → `configure` header pass (`build/sw/VX_config.h`,
  `build/hw/*.vh`) and the per-build pass (`CONFIGS`/`XCONFIGS`) → SimX/RTL/runtime/kernels. Include the mtime guard and the stale-header pitfall
  from `AGENTS.md`.
- **Knob browser** generated by `tools/extract_config.py` (stdlib only; parse the raw toml lines so you keep the comments) into `data/config_knobs.js`.
  For each knob: name, section, default (raw), kind (bool/int/string/enum/expression), the comment above it, its line number (for the chip), and where
  it is used in `sim/simx` (file:line hits found by grepping the vortex tree, capped). UI: search, section filter, "used by SimX" filter, and expandable
  rows. Re-runnable: document the command at the top of the generated file.
- **Key kinds and naming**: booleans and their `_ENABLED` mirror, enums, expressions (`"expr: …"`), lowercase private helpers.
- **`blackbox.sh` command builder**: driver, app, args, clusters/cores/warps/threads, l2/l3, perf, debug, extra `CONFIGS` (including the chiplet
  knobs) → the exact command, the `CONFIGS` it produces (follow `ci/blackbox.sh`), and a warning that the app must be rebuilt with matching `CONFIGS`.
- **Build directory anatomy**: what `configure` generates; separate build dirs per variant; hardware profiles (`profiles/*.json`) and how they apply.
- **Rules and footguns** from `AGENTS.md` (re-configure after toml edits, ccache, CONFIGS mismatch, don't hand-edit baselines) and the study's own sweep
  script (`project/scripts/sgemm_sweep.sh`).
- Read: `VX_config.toml`, `VX_types.toml`, `docs/designs/build_configuration_system.md`, `ci/gen_config.py`, `configure`, `ci/blackbox.sh`,
  `docs/install_vortex.md`, `docs/simulation.md`, `docs/testing.md`, `AGENTS.md` §2/§4, `profiles/`, project `scripts/`.

### H. Software stack (`software`)
- **Stack diagram**: applications (regression tests; OpenCL via PoCL; HIP via chipStar; Vulkan via mesa) → runtime API `vortex2.h` (and the legacy
  `vortex.h`) → stub driver (dynamic backend dispatch) → backends (simx, rtlsim, opae, xrt, gem5, …) → device. Click → panel.
- **sgemm walkthrough**: `main.cpp` and `kernel.cpp` as code blocks with clickable lines. Each API call opens an explanation: which object it creates,
  which layer it reaches, and what reaches the device (buffer → device memory through the CP; module → `.vxbin` parse; launch → KMU DCRs, linking to
  `#/launch`).
- **Runtime object model**: device, queue, buffer, module, kernel, event, and their lifetimes. Timeline events and async queues from
  `vortex_runtime_api.md`.
- **Device side**: `vx_spawn2.h` (how `blockIdx`/`threadIdx` come from CSRs), key intrinsics, `__vx_cta_entry`, kernel args via `MSCRATCH`,
  the `.vxbin` format and `VXSYMTAB`, and the link scripts. Briefly, how kernels are compiled.
- **The boundary rule** (`sw/common` shared). Link to the atlas page.
- Read: `sw/runtime/include/vortex2.h`, `sw/runtime/common/{queue,module,device,buffer}.cpp`, `sw/runtime/stub/vortex.cpp`, `sw/runtime/simx/vortex.cpp`,
  `sw/kernel/include/*`, `sw/kernel/src/vx_start.S`, `sw/kernel/scripts/vxbin.py`, `tests/regression/sgemm/*`, `docs/designs/vortex_runtime_api.md`,
  `kernel_entry_and_dispatch.md`, intros of `opencl_on_vortex.md`/`hip_on_vortex_chipstar.md`, `docs/software.md`.

### I. SimX in practice (`practice`)
- **Two ways SimX runs**: the standalone `simx` binary (`sim/simx/main.cpp`) vs. linked into the host through the runtime's simx backend (the normal
  `blackbox.sh` path). Diagram and when each is used.
- **`ProcessorImpl::run()` lifecycle**: a stepper with verbatim code excerpts covering reset, KMU start, the tick loop, the exit condition, the `LAUNCH:`
  line, perf collection, and what is reset vs. kept between launches.
- **What a run prints**: an annotated sample of real output (use `project/logs/*` if present), the `PERF` line vs. the `LAUNCH:` line, and why MCYCLE
  undercounts launch overhead (cite `processor.cpp` and `checkin.md`).
- **Performance counters**: the `--perf=N` classes (`VX_DCR_MPM_CLASS_*`), what each reports, where SimX increments them (`PerfStats`), and how the
  runtime reads and prints them.
- **Debugging**: `--debug=<level>`, the `DT` macro and `debug.h`, trace output, what is SimX-only. Link to the controls page for flags.
- **Where to add things** (high value for the reader). Recipes with the files to touch and a minimal code sketch built from real patterns:
  add a config knob; add latency to a link (the DelayBuffer pattern from `532d749`); add a perf counter; add a new SimObject and wire it; change
  the KMU's target-selection policy. Each recipe should link to the page that explains the concept.
- RTL counterpart (one callout): `model_parity` keeps SimX and rtlsim cycles within tolerance.
- Read: `sim/simx/main.cpp`, `processor.cpp` (`run`, perf), `sw/runtime/simx/vortex.cpp`, `sw/runtime/common/perf.cpp`, `sim/simx/debug.h`,
  `docs/debugging.md`, `docs/simulation.md` (SimX parts), `docs/perfetto_analysis.md` (intro), project `logs/`, `results/`, `scripts/`.
