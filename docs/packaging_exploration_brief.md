# Brief: packaging-technology exploration (research and plan)

Written 2026-12-09 as the hand-off to the session that researches and plans this work. The user talks to that session directly.

## The job

Plan an exploration of die-to-die packaging technologies for the project's chiplet GPU, and source the numbers it needs. **Research and plan only: run no simulations until the user approves the plan.**

The technologies, unless the user changes the list:

| Class | Examples |
|---|---|
| Organic substrate | AMD EPYC chiplets (Infinity Fabric on package), UCIe standard package |
| Silicon bridge | Intel EMIB, TSMC CoWoS-L |
| Silicon interposer | TSMC CoWoS-S |
| 3D stacking | Intel Foveros / Foveros Direct, TSMC SoIC, hybrid bonding |

Deliverables, in `docs/packaging_exploration_plan.md`:
1. **A preset table, one row per technology, every number cited.** Bandwidth (density in GB/s per mm of die edge, or a real product's die-to-die figure), latency (interface, protocol and on-die network, in ns, kept apart), and energy (pJ/bit). Then the three simulator settings each becomes, with the arithmetic shown. Say how sure each number is; prefer figures anchored on a shipped product to specification targets.
2. **An experiment plan.** The runs (specs), their count and estimated wall time, the figures and tables they produce, and the sensitivity checks.
3. **Open questions** for the user or the instructor.

Then present the plan to the user and wait for approval.

## The project in one paragraph

CS254A project on a fork of the Vortex GPGPU simulator (SimX, cycle-level). Question: does a central coordinator's global view of every chiplet pay for sending each CTA across a die-to-die link? A GPU is split into chiplets (clusters) joined by a data link (L2 to memory) and a control link (CTA dispatch). The three headline figures are in `headline_figures/` (README explains each); every hardware parameter of every run behind them is in `headline_figures/hardware.md`.

## Where to read

All on branch `worktree-fig1-pc-bias` (pushed; not yet merged into `main`):

- `docs/engineering_decisions.md` **D8**: the design-space plan this work comes from. Packaging class to presets, UCIe starting points (to verify), the per-core bandwidth scaling chosen, budget, and MCM-GPU as one published design point. D9 is the memory organization.
- `docs/chiplet_memory_discussion.md`: hub vs per-chiplet memory; around line 73 the MCM-GPU calibration of the current link; §5 the model's limits.
- `docs/link_settings_discussion.md` §2: exact meaning of each link setting.
- `headline_figures/README.md` and `headline_figures/hardware.md`: results and parameters.
- `docs/TODO.md`: §3 decisions waiting (link write charging), §4 simulator limits (remote paths).
- `results/runs/equal_cores_wl/README.md`: the link-off runs.

## Settled with the user (do not reopen without a reason)

- **Keep the simulator at its current scale.** No scaling up to H100/GB300 size: simulation runs at 150,000–220,000 warp instructions per second, so an H100-sized run would take about half a day, and Vortex cores are not SMs. The report treats the setup as a scaled design point and compares ratios.
- **Bandwidth scales per core** (D8 option ii): a simulated chiplet gets a real chiplet's die-to-die bandwidth divided by its core count, times the simulated core count. The current link came out this way from MCM-GPU (768 GB/s per link for 64 SMs at 1 GHz, so 12 B/cycle per SM, so 48–96 B/cycle for a 4–8-core chiplet). Per-lane scaling would give a link about 20 times narrower; note it as the alternative, do not adopt it.
- **The user wants GB/s and ns,** not bytes per cycle, and plain explanations.

## Facts established in this session

- **Clock 400 MHz:** 1 cycle = 2.5 ns, 1 B/cycle = 0.4 GB/s. Interface latencies of a few ns come out under 2 cycles.
- **Current link:** 21 cycles (52.5 ns) per crossing, 64 B/cycle (25.6 GB/s) per chiplet in each direction, split over the chiplet's 2 L2 memory ports (12.8 GB/s each). Every message has an 8 B header; a read is 8 B out and 72 B back; a write is 72 B.
- **Memory:** hub DRAM 2 HBM2 channels, 25.6 GB/s; per-chiplet memory gives each chiplet the same. Hub memory physically means DRAM stacked on the hub, a 3D design; per-chiplet memory is MCM-GPU-like 2.5D. So the packaging class and the memory organization are tied, worth a sentence in the plan.
- **The existing results already bracket the range.** Link off is roughly the 3D-stacking limit: Figure 1's mean is −1.8% to −0.3% against monolithic. The current link is roughly the bridge case: 8.9–11.8% (hub memory), 6.9–9.5% (per-chiplet).
- **Three workloads are bound by link write bandwidth:** `nw`, `lud`, `guassian` send 8–22 writes per read across the link. A narrow link (organic substrate) should hurt them most; latency matters most for `pathfinder`, whose launches are tiny.
- **Two model shortcuts that distort narrow links** (keep them in the plan):
  - Each write is charged a full 64 B block though it carries 4–8 B. The real bytes are counted (`wr_real_bytes`) but not timed; timing them would need a simulator change (TODO §3).
  - Remote accesses under per-chiplet memory are charged on the requester's link only, never on the home chiplet's (TODO §4).
- **Link energy needs no simulation change:** every run counts its link bytes (`link_bytes` in `results/all_runs.csv`), so energy is bytes × 8 × pJ/bit.

## Settings and running

- Settings per preset: `VX_CFG_DATA_LINK_LATENCY` (cycles one crossing adds, ≥ 1 when a link is built), `VX_CFG_DATA_LINK_BW` (B/cycle per chiplet each way, split over the 2 ports), `VX_CFG_KMU_LINK_LATENCY` (control link, total cycles per crossing; 1 is stock). A slow single chiplet: `VX_CFG_SLOW_CHIPLET*`.
- Runs go through the container (`./container.sh exec ...`). Build dirs at Vortex `0ae5a8b`: `.claude/worktrees/rerun-vortex/build-wl-1` to `-8`. Pattern: write a spec (see `results/runs/equal_cores_wl/tools/gen_specs.py`), split with `results/runs/workloads_char/tools/split_spec.py`, run with `results/runs/workloads_char/tools/run_pieces.sh`, strip with `scripts/strip_log.py`, tabulate with `scripts/tabulate_runs.py`. Never two `run_spec.sh` in one build dir; other sessions may be using them.
- Measured cost: 72 runs of Figure 1's workloads took 110 s on 8 build dirs; single runs take 5–60 s.

## Research notes

- Cite primary sources where possible: the UCIe specification or its white paper, ISSCC / Hot Chips / IEDM papers, vendor disclosures (Intel EMIB and Foveros, TSMC CoWoS and SoIC, AMD MI250X and MI300, NVIDIA B200/GB300 die-to-die link), MCM-GPU (ISCA 2017).
- Die-to-die bandwidth per chiplet = shoreline density × edge length used, or a product's figure; state the edge length and the real chiplet's core count used in the per-core scaling.
- End-to-end latency is the hardest number to find; give a range per technology and say what it includes.

## Git

Work on your own branch based on `worktree-fig1-pc-bias`, not on `main`. Commit and push the plan. Do not touch the `fig1-pc-bias` worktree, which belongs to another session.
