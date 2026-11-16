# Vortex Repo Explorer

An interactive, zero-dependency website that maps the Vortex GPGPU repository (`../../vortex`, pinned to
commit `532d749` on branch `chiplet`). It covers the hierarchy, the kernel-launch path, the SimX simulator,
the memory system, the configuration controls and the terminology. SimX is the main lens; the RTL is shown only
where it plugs in.

## Open it

Double-click `index.html`, or:

```bash
xdg-open visualizations/vortex_repo/index.html        # Linux
open visualizations/vortex_repo/index.html            # macOS
```

There is no server, no build step and no network dependency. Code chips copy `vortex/<path>:<line>` to the
clipboard on click. Their ↗ opens the file on GitHub at the pinned commit.

Top-bar toggles:
- **RTL refs** shows or hides RTL counterparts.
- **Chiplet overlay** maps the CS254A coordinator-chiplet study onto every diagram.
- **Theme** switches between light and dark.

Press `/` to search terms and pages.

## Pages

| Page | What it answers |
|---|---|
| Overview | The whole repo as one launch path through layers |
| Repo atlas | What each directory is, generated vs. source, the sw/sim boundary |
| Hardware hierarchy | Processor → Cluster → Socket → Core as SimX objects, driven by config sliders |
| Kernel launch, end to end | `vx_enqueue_launch` → CP → KMU → CTA dispatcher → warps, plus a KMU mini-simulator |
| Core pipeline & SIMT | The per-core SimX pipeline and divergence through the IPDOM stack |
| Memory hierarchy | LSU → L1 → L2 → L3 → DRAM, `MemReq`/`MemRsp`, pass-through caches |
| SimX engine | `SimObject`, `SimChannel`, the tick loop, `RegSlice`/`DelayBuffer` |
| SimX in practice | What a run does and prints, perf counters, debug, where to add things |
| Config, build & run | `VX_config.toml` → headers, knob browser, `blackbox.sh` command builder |
| Software stack | Runtime API, driver backends, device API, `.vxbin`, via sgemm |
| Subsystem cards | CP, FPU, TCU, DXA, RTU, graphics, VM, AMO, GBAR, integrations |
| Glossary & CUDA map | Every term, its CUDA equivalent and where it lives |

## Layout

```
index.html            shell + script order
css/style.css         design tokens (light/dark) and components
js/core/              base (DOM, state), glossary, rich text + code chips, components, diagrams, router
js/pages/<id>.js      one file per page (VX.pages.register)
data/<id>.js          page data; data/glossary/<id>.js glossary entries per page
data/config_knobs.js  generated from VX_config.toml by tools/extract_config.py
tools/                check_refs.py, selftest.sh, screenshot.sh, extract_config.py
SPEC.md               the contract for page authors (API, accuracy rules, conventions)
```

## Maintenance

From this directory:

```bash
python3 tools/check_refs.py --show        # every code chip: file exists, line in range, prints the cited line
bash tools/syntax_check.sh                # node --check on every script (a parse error silently drops a page)
bash tools/selftest.sh                    # renders every page in headless Chrome; fails on errors / unknown terms
python3 tools/extract_config.py           # regenerate the knob browser after VX_config.toml changes
bash tools/screenshot.sh launch /tmp/launch.png "theme=dark&overlay=1" 1440 2400
```

`check_refs.py` uses `VORTEX_ROOT` if set, otherwise the `vortex/` submodule next to `visualizations/`. When the Vortex commit
moves, update `vortexCommit` in `js/core/base.js` and re-run `check_refs.py --show` to find citations that drifted.
