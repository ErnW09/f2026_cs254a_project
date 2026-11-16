# CS254A Project Check-in

Project number: 26   Project title: Central Coordinator for Chiplet-based GP-GPU Systems

Team members: Arjun Ganesan, Ernest Wang

Date: Nov 15, 2026 (end of week 1)

## 1. Project summary

We split a chiplet GPU into control and compute. A coordinator chiplet holds the launch logic (KMU and CTA scheduling), and compute chiplets keep only cores and caches. We test in SimX whether the coordinator's global view is worth sending every CTA over a die-to-die link, compared with per-chiplet dispatch that has only a local view. The workload is chains of small GEMMs. Around this comparison, we explore the chiplet design space: link technology, chiplet count and size, and cache hierarchy.

## 2. Completed

**Planning**
- Proposal v2: three testable claims, three builds (monolithic, local view, coordinator), metrics, sweeps and milestones.
- Code study of the SimX launch path: KMU, launch credits, CTA message format, link points and kernel end.
- Design decisions D1–D8 drafted in [engineering_decisions.md](engineering_decisions.md) (pending team agreement).
- Design space and link-technology classes defined (§5).

**Environment**
- Project repo and Vortex fork (`vortex/` submodule, branch `chiplet`, pinned to upstream `ca18837`).
- Docker image with the pinned Vortex toolchain, and `container.sh` to build, enter and run commands in it.
- Vortex builds, and `sgemm` passes in SimX on 1, 2 and 4 clusters with L2 and L3 enabled.
- Sweep script (`scripts/sgemm_sweep.sh`) that runs a list of configurations and writes a CSV.

**Simulator (Vortex commit `532d749`)**
- Control-link latency setting (`VX_CFG_KMU_LINK_LATENCY`) on the KMU-to-core lanes and credit returns.
- Launch-buffer depth setting (`VX_CFG_KMU_LAUNCH_CREDITS`), with the buffer on the core side of the link.
- Per-launch accounting of wall-clock and core-idle cycles. The stock per-core cycle counter skips idle cycles, so it cannot measure launch overhead.
- With default settings, the modified simulator matches stock Vortex.

## 3. Milestones

| Week | Dates | Goal | Status |
|---|---|---|---|
| 1 | Nov 11–17 | Vortex built; `sgemm` on 2 and 4 clusters; GEMM-chain harness; link latency settings | Done except the harness and the data link, moved to week 2 |
| 2 | Nov 18–24 | Data link, both dispatch modes, counters, harness. **Checkpoint 1:** multi-chiplet build at 2 and 4 chiplets | Control link, buffer depth and launch accounting done |
| 3 | Nov 25–Dec 1 | Sweeps for claims 1–3; design space stage 1 | Not started |
| 4 | Dec 2–8 | Design space stage 2; plots and report | Not started |

## 4. Remaining tasks

| Task | Week |
|---|---|
| Data link: latency and bandwidth limit on each chiplet-to-L3 path | 2 |
| Byte and message counters per link, by message type | 2 |
| Static per-chiplet dispatch (local-view baseline), contiguous and interleaved (D4) | 2 |
| GEMM-chain harness built from `sgemm` | 2 |
| Split idle cycles into kernel start and tail; per-chiplet idle | 2 |
| Link-technology presets from sourced figures; parallel sweeps | 2 |
| CTA completion messages and on-device kernel queue (D1) | 2–3 |
| "Chunk, then rebalance" coordinator policy (D2) | 3 |
| Sweeps for claims 1–3, including imbalance cases | 3 |
| Design space exploration, stages 1 and 2 (§5) | 3–4 |
| Plots and final report | 4 |

## 5. Design space exploration

| Axis | Values |
|---|---|
| Link technology | Organic substrate; silicon bridge (EMIB, CoWoS-L); silicon interposer (CoWoS-S); 3D stacking (Foveros, hybrid bonding) |
| Number of chiplets | 1, 2, 4, 8 |
| Cores per chiplet | 1, 2, 4, 8 (at fixed total cores, and at fixed chiplet size) |
| L2 per chiplet | 128 KB to 1 MB, or off |
| L3 on the base die | Off, 2 MB, 8 MB |
| Control path | Link latency; launch-buffer depth 1, 2, 4, 8 |

- Each link technology becomes a preset of control-link latency, data-link latency and data-link bandwidth, taken from published figures (UCIe specification, vendor disclosures).
- Bandwidth is scaled per core, so small simulated chiplets keep a realistic ratio of compute to link bandwidth (D8).
- Stage 1 varies one axis at a time around a baseline design point. Stage 2 crosses the two or three axes that matter most.

## 6. Proposed changes to the plan

Pending team agreement (details in [engineering_decisions.md](engineering_decisions.md)):
- D1: move a minimal on-device kernel queue from stretch goal into the core plan, so the gap between kernels is modeled.
- D2: add a third dispatch policy that keeps locality and rebalances only the tail.
- D8: add the design space exploration in §5.

## 7. Risks and questions

**Risks**
- Week 2 carries most of the remaining simulator work. *Mitigation:* the link work and the dispatch work touch separate code, so they proceed in parallel.
- Static dispatch may match the coordinator on uniform GEMMs. *Mitigation:* imbalance cases and the D2 policy.
- Public link figures are approximate, and per-core bandwidth scaling is our modeling choice. *Mitigation:* source every figure and report sensitivity to the scaling.

**Questions for the instructor**
- Is a static per-chiplet partition a fair local-view baseline, and should it be contiguous or interleaved?
- Should the on-device kernel queue (D1) count as core scope?
- Are there recommended latency and bandwidth values for organic substrates, EMIB, CoWoS and 3D stacking?
- Is per-core bandwidth scaling an acceptable way to map real packaging figures onto small Vortex chiplets?
