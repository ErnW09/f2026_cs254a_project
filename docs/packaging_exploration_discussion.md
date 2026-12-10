# Packaging technologies: what going chiplet costs on organic, 2.5D silicon and 3D links

Results of the packaging-technology study, 2026-12-09. The plan, with every source for the technology numbers, is [packaging_exploration_plan.md](packaging_exploration_plan.md); this note does not repeat its citations. Vortex at `0ae5a8b` (`cs254a/chiplet-r2`, the commit of every current run set), run from the `rerun-vortex` worktree; no simulator or test code changed. Every number here is read from `results/all_runs.csv` or from the CSVs that `scripts/plot_packaging.py` writes to `results/figures/data/`. Paths are relative to the project root.

**Terms.** A *build* C × K has C chiplets of K cores; it is compared with a *monolithic* GPU of the same C·K cores and the same 1 MB of total L2. *Percent slower than monolithic* for one workload is its cycles over the monolithic GPU's, minus one. Over the 7 workloads of headline figure 1 (`sgemm_chain`, `sgemm_layers`, `pathfinder`, `nw`, `lud`, `guassian`, `sgemm2`; `sgemm_layers`' four presets count once, as their own geometric mean) it is the geometric mean of those ratios, minus one: exactly figure 1's quantity. The script reproduces figure 1's 40 published means to the third decimal before it computes anything new (§1.3). A *crossing* is one trip over the die-to-die data link. *Hub memory* puts one L3 and DRAM on a hub die, so every access crosses once. *Per-chiplet memory* gives each chiplet its own L3 and DRAM with pages interleaved; a page on another chiplet is two crossings away. The four dispatch policies are the *stock coordinator* (central dispatch, each CTA to whichever core has room), the *coordinator with work stealing* (interleaved base, 25% pool), and the two *fixed splits* run by each chiplet's own dispatcher: *contiguous* (one block of CTAs per chiplet) and *interleaved* (CTA g to chiplet g mod C). One cycle is 2.5 ns (400 MHz) and 1 B/cycle is 0.4 GB/s.

## Summary

- **Going chiplet costs 5.4–6.3% on an organic substrate, 0.7–1.7% on 2.5D silicon and −0.8 to +0.1% with 3D stacking, with hub memory and the interleaved split** (geometric mean of 7 workloads, range over the four builds). With per-chiplet memory it is 2.9–4.1%, −0.7 to +0.0% and −1.7 to −0.6%. The current link (52.5 ns) costs 8.9–11.8% and 6.9–9.5%, and the link off −1.2 to −0.3% and −1.8 to −0.8% (§2).
- **Two workloads carry the cost at every technology: `pathfinder` and `sgemm_layers`.** On organic, hub memory, they are 13.0–14.5% and 7.6–10.3% slower; on 2.5D, 3.8–6.4% and 0.9–3.5%, while every other workload is within −0.9 and +1.4% of monolithic (§2).
- **The technologies differ by latency, not bandwidth.** Removing the bandwidth limit at the organic preset's 30 ns changes the mean by 0.05–0.38 points (4 × 4 and 2 × 8); at the current link's 52.5 ns, by 0.12–0.47 points. Cost grows about 0.22–0.25 points per ns of latency with hub memory (§4, §6).
- **`nw`, `lud` and `guassian` are not bound by the link's write bandwidth at the current link, contrary to figure 1's README.** With the same 52.5 ns and no bandwidth limit they are 0.2–1.5 points faster than with the limit, out of 6.8–16.2%, although the current link records 119,345–273,293 bandwidth-stall cycles per run for them. The stalls overlap with time the link's latency costs anyway. Bandwidth does bind below the organic preset's 4.8 GB/s per core: at 2.4 GB/s the mean rises by 1.1–2.2 points, at 0.6 GB/s to 22.8–47.7%, with `nw` at up to +141.7% (§4).
- **The coordinator's standing does not change with the technology.** The stealing coordinator is within 0.12 points of the interleaved split at every technology, build and memory model. The stock coordinator trails it by 0.0–0.7 points on 2.5D and 3D with hub memory, against 0.7–2.4 on organic and 1.0–3.4 on the current link; only the larger of these clear the about ±2% timing noise figure 1 gives for it (§3).
- **Link energy is set by the pJ/bit and by whether writes are charged a full block.** `nw` at 4 × 4 with hub memory, the busiest link here, spends 192.8 µJ per run (106.2 mW averaged over the run) on organic, 80.3 µJ on a bridge, 64.3 µJ on an interposer and 8.0 µJ with 3D stacking. Charged at their real size, writes cut `nw`, `lud` and `guassian`'s link bytes to 22.5–29.5% of the charged figure: a larger factor than any choice between technologies short of 3D (§5).
- **Per-chiplet memory with one crossing per remote access, as a direct organic link would give, cuts organic's cost from 2.9–4.1% to 0.2–0.9%.** The hop count matters more for organic than any other sensitivity check (§6).
- **Latency carried over in clock cycles rather than nanoseconds** (MCM-GPU's 32 cycles, 80 ns here) **would make organic cost 17.5–18.1% with hub memory** instead of 5.4–6.2% (§6).
- **The plan's predictions held for hub memory and were 0.6–1.1 points too high for per-chiplet memory.** Its interpolation was linear in latency; with per-chiplet memory, cost grows more slowly below 30 ns than above it, so organic is 2.9–4.1% against a predicted 3.7–4.7% and 2.5D −0.7 to +0.0% against 0.4–0.8% (§7).
- **All 2,300 runs pass,** and every integrity check holds: the stage-0 repeats match earlier runs launch for launch, 248 B/cycle behaves as no limit, and the 2.5D preset equals the 10 ns sweep point in all 40 pairs (§1).

## 1. What was run

### 1.1 The presets

The plan turns four packaging technologies into three simulator presets, plus two points that existed before (plan §2.3; the sources and the confidence in each number are in its §2.1–§2.2). Bandwidth is scaled per core: a real chiplet's die-to-die bandwidth is divided by its cores and by a 1 GHz clock, so the simulated figure in GB/s is 0.4 times the real one (plan §1).

| Preset | Technology | Latency per crossing | Bandwidth per simulated core, each way | Control link | Energy, preset (range) |
|---|---|---|---|---|---|
| `off` | none: the lower bound for 3D | none | no limit | stock, 2.5 ns (1 cycle) | — |
| `3d` | 3D stacking, hybrid bonding | 2.5 ns (1 cycle; the model's floor, real under 1 ns) | no limit | 5 ns (2) | 0.05 pJ/bit (0.01–0.05) |
| `si` | 2.5D silicon, bridge or interposer | 10 ns (4) | 24.8 GB/s (62 B/cycle per core) | 12.5 ns (5) | bridge 0.5 (0.25–0.85), interposer 0.4 (0.25–0.56) |
| `org` | organic substrate | 30 ns (12) | 4.8 GB/s (12 B/cycle per core) | 32.5 ns (13) | 1.2 (0.5–2) |
| `ref` | the current link of figure 1 | 52.5 ns (21) | 25.6 GB/s per chiplet (64 B/cycle), so 3.2–12.8 GB/s per core | stock, 2.5 ns (1) | 1.2 (0.5–2), as organic class (plan §2.4) |

- A chiplet's link of 144 B/cycle (57.6 GB/s) or more cannot bind: each of its two memory ports passes at most one 72 B message per cycle (plan §1). So `si` behaves as no limit at 4 and 8 cores per chiplet and limits only at 4 × 2 (124 B/cycle per chiplet).
- Under the fixed splits the control link carries no delay, so its setting matters only to the two coordinators.

### 1.2 Stages

| Stage | Sets | What | Runs |
|---|---|---|---|
| 0 | `pkg_checks` (`chk_*`) | The harness repeats two earlier runs; 248 B/cycle against no limit | 4 |
| A1 | `pkg_presets`, `pkg_presets_pc` | `org`, `si`, `3d`: 10 spec lines × 4 builds × 4 policies × 2 memory models | 960 |
| A2 | same | Stealing coordinator at each preset's latency ±1 cycle (`org` 11, 13; `si` 3, 5; `3d` 2) | 400 |
| A3 | same | Link off under the stock coordinator, contiguous split and stealing coordinator (the interleaved split and `sgemm_chain` existed) | 216 |
| A4 | same | `si` at half bandwidth (31 B/cycle per core), interleaved split | 80 |
| B1 | `pkg_sweep`, `pkg_sweep_pc` | Latency 5, 10, 20, 30, 52.5, 80 ns (2–32 cycles), no bandwidth limit; interleaved split; 4 × 4 and 2 × 8 | 240 |
| B2 | same | 0.6, 1.2, 2.4, 9.6, 19.2 GB/s per core (1.5–48 B/cycle) at 30 ns | 200 |
| C1 | `pkg_checks` | Per-chiplet memory with one crossing per remote access; `org`, `si`; stealing coordinator and interleaved split | 160 |
| C2 | `pkg_checks` | `org` with the control link at its stock 1 cycle; both coordinators; hub memory; 4 × 4 and 2 × 8 | 40 |
| **Total** | | | **2,300** |

The spec lines are written by `results/runs/pkg_presets/tools/gen_specs.py`; each set's README gives its label scheme. The workloads, sizes, builds, total L2 and dispatch flags are figure 1's (`equal_cores_wl`). The monolithic references, the current link and the link off with the interleaved split are figure 1's own runs (`equal_cores{,_pc}`, `equal_cores_wl{,_pc}`), used unchanged for both memory models.

### 1.3 Checks

- **All 2,300 runs pass, at the first attempt.** The script reads 2,744 runs and checks each one's status; it stops on any run that is missing, duplicated or not `PASSED`.
- **Stage 0.** `chk_chain_c2x4_link_d2` repeats `equal_cores/c2x4_link_d2` (310,387 cycles) and `chk_chain_c4x4_link_d1` repeats `equal_cores_pc/c4x4_link_d1` (174,738), launch for launch. `nw` at 4 × 4 with a 10 ns link takes 697,383 cycles both at 248 B/cycle (`chk_nw_c4x4_L4_b248_d2`) and with no limit (`chk_nw_c4x4_L4_binf_d2`).
- **`si` equals the 10 ns sweep point with no limit** (`<w>_<b>_si_d2` against `<w>_<b>_L4_binf_d2`) in wall cycles for all 10 spec lines at 4 × 4 and 2 × 8 under both memory models: 40 of 40 pairs.
- **Figure 1 is reproduced.** The 40 geometric means of `headline_figures/data/1_chiplet_cost.csv` (four policies on the current link and the link off, four builds, two memory models) come out the same to three decimals.
- **Link bytes do not depend on the link.** For the interleaved split, `org`, `si`, `3d` and the current link move the same bytes for 78 of 80 workload, build and memory combinations; the other two (`lud` and `guassian` at 2 × 8, per-chiplet memory) differ by under 0.06%.
- **No run used here has an atomic message on the link** (`link_amo_real_bytes` is 0 or empty everywhere), so the real-size rule of §5 changes writes only.

## 2. What going chiplet costs, per technology

![Figure P1](../results/figures/packaging_cost.svg)

Interleaved split, % slower than monolithic, range over the four builds (table P4; every policy and build in `results/figures/data/packaging_cost_by_workload.csv`):

| Workload | Link off | 3D stacking | 2.5D silicon | Organic substrate | Current link |
|---|---|---|---|---|---|
| **Hub memory** | | | | | |
| sgemm_chain | −0.6 to +0.0% | −0.4 to +0.0% | −0.1 to +0.6% | +1.2 to +2.2% | +3.2 to +5.6% |
| sgemm_layers | −2.1 to +0.1% | −1.4 to +0.9% | +0.9 to +3.5% | +7.6 to +10.3% | +13.8 to +17.0% |
| pathfinder | −0.0 to +2.4% | +0.5 to +3.3% | +3.8 to +6.4% | +13.0 to +14.5% | +21.2 to +23.9% |
| nw | −2.6 to −0.8% | −2.2 to −0.5% | −0.9 to +0.6% | +3.1 to +5.5% | +6.4 to +8.5% |
| lud | −2.7 to −1.3% | −2.2 to −0.7% | −0.4 to +1.4% | +6.6 to +8.3% | +11.3 to +16.2% |
| guassian | −1.8 to −0.3% | −1.4 to +0.0% | −0.3 to +0.8% | +3.4 to +4.6% | +5.5 to +9.8% |
| sgemm2 | −1.0 to −0.2% | −0.8 to −0.1% | −0.3 to +0.3% | +1.0 to +1.7% | +1.9 to +3.2% |
| geometric mean | −1.2 to −0.3% | −0.8 to +0.1% | +0.7 to +1.7% | +5.4 to +6.3% | +8.9 to +11.8% |
| **Per-chiplet memory** | | | | | |
| sgemm_chain | −0.6 to +0.0% | −0.5 to +0.1% | +0.0 to +0.5% | +1.9 to +4.0% | +4.8 to +10.9% |
| sgemm_layers | −2.1 to −0.0% | −2.1 to +0.1% | +0.1 to +1.9% | +7.6 to +11.7% | +15.7 to +25.1% |
| pathfinder | −0.1 to +2.4% | +0.2 to +2.6% | +1.4 to +4.4% | +10.3 to +12.5% | +22.0 to +26.0% |
| nw | −5.8 to −2.3% | −5.6 to −2.3% | −4.9 to −1.8% | −2.3 to +1.2% | −0.0 to +2.9% |
| lud | −3.3 to −1.3% | −3.3 to −1.4% | −2.9 to −1.1% | −0.1 to +1.4% | +2.6 to +3.9% |
| guassian | −2.0 to −0.3% | −1.8 to −0.2% | −1.5 to −0.1% | −0.5 to +0.8% | +0.6 to +1.3% |
| sgemm2 | −1.0 to −0.2% | −1.0 to −0.2% | −0.4 to −0.0% | +0.9 to +1.7% | +1.9 to +4.1% |
| geometric mean | −1.8 to −0.8% | −1.7 to −0.6% | −0.7 to +0.0% | +2.9 to +4.1% | +6.9 to +9.5% |

- **Every workload gets cheaper as the link gets faster, up to timing noise.** Under the interleaved split, in every build and memory model, no workload costs more on a faster technology by more than 0.12 points. There are six such inversions, all with per-chiplet memory and all among link off, 3D and 2.5D (the largest: `sgemm2` at 2 × 8, 3D −0.26% against 2.5D −0.38%; see §4.1 for why). Under the other policies the largest inversion is 0.62 points, by the stock coordinator (`sgemm2` at 2 × 8, per-chiplet memory, 3D +1.27% against 2.5D +0.65%), inside its timing noise.
- **3D stacking is within 0.5 points of the link off** on the mean (0.38–0.51 points with hub memory, 0.09–0.19 with per-chiplet memory). The model's floor of 2.5 ns per crossing therefore bounds the 3D result tightly.
- **On 2.5D only `pathfinder` and `sgemm_layers` cost more than 1.4%.** Both are made of many short launches, so a fixed latency per access is a large share of each (figure 1's README). With per-chiplet memory on 2.5D the mean is at or below monolithic.
- **On organic the cost roughly halves from the current link** (5.4–6.3% against 8.9–11.8% with hub memory) and keeps the same order of workloads. `pathfinder` (13.0–14.5%) and `sgemm_layers` (7.6–10.3%) still carry most of it.
- **With per-chiplet memory, `nw`, `lud` and `guassian` stay near or below monolithic** on every link but the current one. Their lead over hub memory is discussed in §4.2.

## 3. The coordinator against the fixed splits, per technology

Geometric mean, % slower than monolithic, range over the four builds (table P4, second part):

| Dispatch | Link off | 3D stacking | 2.5D silicon | Organic substrate | Current link |
|---|---|---|---|---|---|
| **Hub memory** | | | | | |
| Coordinator, stock round robin | −1.1 to −0.4% | −0.7 to +0.2% | +0.9 to +2.0% | +6.9 to +8.2% | +10.4 to +14.1% |
| Coordinator with work stealing | −1.1 to −0.3% | −0.8 to +0.2% | +0.6 to +1.8% | +5.6 to +6.4% | +9.0 to +11.9% |
| Per-chiplet, contiguous split | −1.2 to +1.1% | −0.8 to +1.6% | +0.6 to +3.4% | +5.4 to +9.1% | +8.8 to +14.6% |
| Per-chiplet, interleaved split | −1.2 to −0.3% | −0.8 to +0.1% | +0.7 to +1.7% | +5.4 to +6.3% | +8.9 to +11.8% |
| **Per-chiplet memory** | | | | | |
| Coordinator, stock round robin | −1.4 to −0.6% | −1.1 to −0.3% | +0.1 to +0.5% | +2.8 to +6.0% | +5.8 to +11.4% |
| Coordinator with work stealing | −1.7 to −0.8% | −1.6 to −0.6% | −0.7 to +0.1% | +2.9 to +4.2% | +7.0 to +9.5% |
| Per-chiplet, contiguous split | −1.5 to +0.5% | −1.3 to +0.7% | −0.4 to +1.6% | +3.9 to +6.8% | +7.8 to +12.9% |
| Per-chiplet, interleaved split | −1.8 to −0.8% | −1.7 to −0.6% | −0.7 to +0.0% | +2.9 to +4.1% | +6.9 to +9.5% |

Build by build (`packaging_cost.csv`), each policy minus the interleaved split:

- **The stealing coordinator ties the interleaved split everywhere:** within 0.12 points at every technology, build and memory model. One cycle more or less of link latency moves it by 0.13–0.66 points (stage A2, §6 item f), so no difference between the two is measurable.
- **The stock coordinator's deficit shrinks with latency, as the plan expected.** With hub memory it trails by −0.01 to +0.62 points with the link off, +0.01 to +0.53 on 3D and +0.03 to +0.70 on 2.5D, against +0.67 to +2.44 on organic and +0.99 to +3.39 on the current link. With per-chiplet memory it is −0.37 to +1.97 points on organic and −1.11 to +1.98 on the current link: ahead at 2 × 4 and 2 × 8, behind at 4 × 2 and 4 × 4, as in figure 1. This study did not measure the stock coordinator's own timing noise; figure 1 gives about ±2% for one cycle of link latency. So only its 2.4- and 3.4-point deficits at 4 × 4, organic and current link with hub memory, clear it; on 3D and 2.5D it is level with the others.
- **The contiguous split's deficit is mostly not the link.** It trails by up to 1.65 points with the link off (hub, 4 × 4), 1.80 on 3D, 2.06 on 2.5D, 3.28 on organic and 3.83 on the current link. At 4 × 2 it ties the interleaved split at every technology (within 0.09 points with hub memory).
- **So the answer to the plan's question 2 is no:** the order is the same at every technology, and a faster link narrows every gap. Nothing here changes figure 3's conclusion that the coordinator pays only when the chiplets differ.

## 4. Latency against bandwidth

### 4.1 Latency

![Figure P2](../results/figures/packaging_latency_sweep.svg)

Interleaved split, no bandwidth limit (B1, with the link off at 0 ns and the `3d` run at 2.5 ns). Geometric mean, % slower than monolithic (`packaging_latency_sweep.csv`):

| Memory, build | 0 ns | 2.5 | 5 | 10 | 20 | 30 | 52.5 | 80 |
|---|---|---|---|---|---|---|---|---|
| Hub, 4 × 4 | −1.2 | −0.7 | −0.1 | +1.0 | +3.1 | +5.4 | +10.6 | +17.4 |
| Hub, 2 × 8 | −0.3 | +0.1 | +0.6 | +1.7 | +3.9 | +6.2 | +11.4 | +18.1 |
| Per-chiplet, 4 × 4 | −1.8 | −1.7 | −1.5 | −0.7 | +1.0 | +3.3 | +9.3 | +17.2 |
| Per-chiplet, 2 × 8 | −0.9 | −0.7 | −0.6 | −0.1 | +1.2 | +2.9 | +7.3 | +13.0 |

- **With hub memory, cost is close to linear in latency:** 0.22 points per ns from 0 to 30 ns at 4 × 4 and 0.23–0.25 beyond. Per workload at 80 ns and 4 × 4: `pathfinder` +34.6%, `sgemm_layers` +26.3%, `lud` +23.0%, `guassian` +13.6%, `nw` +11.8%, `sgemm_chain` +9.9%, `sgemm2` +5.7%.
- **With per-chiplet memory, cost grows slowly at first and faster beyond about 20 ns.** At 4 × 4 it rises 5.1 points from 0 to 30 ns, then 6.0 from 30 to 52.5 and 7.9 from 52.5 to 80. `nw`, `lud` and `guassian` stay below monolithic up to 30 ns (−2.7%, −0.7% and −0.8% at 4 × 4), and `pathfinder`, `sgemm_layers` and `sgemm_chain` rise steeply past 30 ns (at 80 ns: +45.0%, +42.4% and +20.1%). A remote access pays two crossings each way, so it gets twice the latency of a hub access; why the curve bends was not traced.
- **The one non-monotonic point is timing noise in the fixed split.** `sgemm2` at 2 × 8 with per-chiplet memory takes 87,485 cycles at 2.5 ns (`pkg_presets_pc/sgemm2_c2x8_3d_d2`) and 87,033 at 5 ns (`pkg_sweep_pc/sgemm2_c2x8_L2_binf_d2`), −0.5%. Both runs move the same link bytes and make the same remote and local accesses; only the core idle cycles differ (4,287 against 1,614). It is a single launch, and a one-cycle change reshuffles arbitration. So the interleaved split has timing noise of its own, of about 0.5% on one-launch workloads.

### 4.2 Bandwidth

![Figure P3](../results/figures/packaging_bandwidth_sweep.svg)

Interleaved split at 30 ns (B2, with `org` at 4.8 GB/s and the 30 ns no-limit run of B1). Geometric mean and the three write-heavy workloads, % slower than monolithic (`packaging_bandwidth_sweep.csv`):

| Memory, build | Series | 0.6 GB/s | 1.2 | 2.4 | 4.8 (`org`) | 9.6 | 19.2 | no limit |
|---|---|---|---|---|---|---|---|---|
| Hub, 4 × 4 | geometric mean | +47.7 | +17.7 | +8.0 | +5.8 | +5.5 | +5.4 | +5.4 |
| Hub, 4 × 4 | nw | +141.7 | +41.5 | +8.7 | +3.1 | +2.6 | +2.6 | +2.6 |
| Hub, 4 × 4 | lud | +88.9 | +32.2 | +12.8 | +7.3 | +6.4 | +6.2 | +6.2 |
| Hub, 4 × 4 | guassian | +97.8 | +18.0 | +6.8 | +4.5 | +3.6 | +3.6 | +3.6 |
| Hub, 2 × 8 | geometric mean | +37.6 | +14.8 | +7.4 | +6.3 | +6.2 | +6.2 | +6.2 |
| Per-chiplet, 4 × 4 | geometric mean | +40.6 | +13.2 | +5.5 | +3.6 | +3.3 | +3.3 | +3.3 |
| Per-chiplet, 2 × 8 | geometric mean | +22.8 | +6.9 | +3.6 | +2.9 | +2.9 | +2.9 | +2.9 |

At 4 × 4, 19.2 GB/s per core is 192 B/cycle per chiplet, and at 2 × 8 both 9.6 and 19.2 are; those points cannot bind and equal no limit (the shaded band in P3).

- **The organic preset sits at the knee.** At 4.8 GB/s per core the mean is 0.05–0.38 points above no limit (§6 item c); at 2.4 GB/s it is 1.1–2.2 points above `org` (§6 item a); below that it climbs steeply. `nw`, `lud` and `guassian` carry the climb, as figure 1 predicted, and so does `pathfinder` at 0.6 GB/s (+32.1% at 4 × 4, hub memory).
- **At the current link, bandwidth hardly binds.** With the same 52.5 ns and no limit (`pkg_sweep/<w>_<b>_L21_binf_d2`), hub memory, the three write-heavy workloads are 0.2–1.5 points faster than with 64 B/cycle per chiplet: `nw` 6.8% against 7.0% at 4 × 4 and 7.6% against 8.5% at 2 × 8; `lud` 13.7% against 14.2% and 14.7% against 16.2%; `guassian` 7.9% against 8.4% and 8.8% against 9.8%. Yet the limited runs record 119,345–273,293 bandwidth-stall cycles each (`link_bw_stall`; `nw` at 4 × 4: 268,120 stalls, 753,328 cycles with the limit, 751,694 without). **Figure 1's README reads those stalls as the cause of these workloads' cost under hub memory; this sweep says the stalls are mostly hidden behind latency, and the cost is latency.**
- **So per-chiplet memory's lead over hub memory on these three is not bandwidth either.** At 52.5 ns with no limit, `nw`, `lud` and `guassian` are 6.8%, 13.7% and 7.9% slower than monolithic with hub memory at 4 × 4, and 0.2%, 2.3% and 0.6% with per-chiplet memory (`packaging_latency_sweep.csv`). The lead survives with no limit. Its cause is open. One candidate is the model's private remote paths (each requester has its own path to each home chiplet; `docs/chiplet_memory_discussion.md` §5 item 5), but nothing here tests it.
- **Organic on small chiplets against large ones.** The organic preset scales bandwidth with cores, so a 4 × 2 chiplet gets 24 B/cycle (9.6 GB/s) and a 2 × 8 chiplet 96 B/cycle (38.4 GB/s): the same 4.8 GB/s per core. On the mean this gives about the same cost at every build (hub memory: 5.9% at 2 × 4, 5.4% at 4 × 2, 6.3% at 2 × 8, 5.8% at 4 × 4). The narrow 4 × 2 link stalls far more: 1,077,697 bandwidth-stall cycles for `nw` against 69,490 at 2 × 8 (16 times as many), and 16 and 23 times as many for `lud` and `guassian`. And organic gains less over the current link at 4 × 2 than at 2 × 8: `nw` 1.2 points against 4.9, `lud` 4.7 against 8.3, `guassian` 2.1 against 5.2. That is the direction the plan predicted, because at 4 × 2 the current link has 32 B/cycle per core against organic's 12, while at 2 × 8 it has 8. **How much of the organic cost at 4 × 2 is bandwidth was not measured:** the sweeps ran only at 4 × 4 and 2 × 8.

## 5. Link energy

Energy = link bytes × 8 × pJ/bit × crossings. A message crosses once under hub memory; under per-chiplet memory a remote message is counted once in `link_bytes` and crosses twice (once in the `_h1_` runs). Each technology's own run (interleaved split) supplies the bytes; the bridge and interposer rows both use the `si` run. "Real size" replaces each write's charged 72 B by its header plus the bytes its mask enables (`link_wr_real_bytes`). Hub memory, 4 × 4, full-block writes / writes at real size (`packaging_energy.csv` has every build, both memory models, the one-crossing runs and each technology's low and high pJ/bit):

| Workload | Organic substrate | Silicon bridge | Silicon interposer | 3D stacking | Current link (organic class) |
|---|---|---|---|---|---|
| **µJ per run** | | | | | |
| sgemm_chain | 9.0 / 5.7 | 3.8 / 2.4 | 3.0 / 1.9 | 0.4 / 0.2 | 9.0 / 5.7 |
| sgemm_layers -p mlp | 23.7 / 18.2 | 9.9 / 7.6 | 7.9 / 6.1 | 1.0 / 0.8 | 23.7 / 18.2 |
| pathfinder | 3.0 / 2.0 | 1.3 / 0.8 | 1.0 / 0.7 | 0.1 / 0.1 | 3.0 / 2.0 |
| nw | 192.8 / 54.6 | 80.3 / 22.7 | 64.3 / 18.2 | 8.0 / 2.3 | 192.8 / 54.6 |
| lud | 90.8 / 26.8 | 37.8 / 11.2 | 30.3 / 8.9 | 3.8 / 1.1 | 90.8 / 26.8 |
| guassian | 150.3 / 33.8 | 62.6 / 14.1 | 50.1 / 11.3 | 6.3 / 1.4 | 150.3 / 33.8 |
| sgemm2 | 3.0 / 1.9 | 1.3 / 0.8 | 1.0 / 0.6 | 0.1 / 0.1 | 3.0 / 1.9 |
| **mW averaged over the run** | | | | | |
| nw | 106.2 / 30.1 | 46.1 / 13.0 | 36.9 / 10.4 | 4.7 / 1.3 | 102.4 / 29.0 |
| sgemm_layers -p decode -m 4 | 80.6 / 76.7 | 37.6 / 35.7 | 30.1 / 28.6 | 4.0 / 3.8 | 72.7 / 69.1 |
| **pJ per instruction** | | | | | |
| nw | 125.77 / 35.59 | 52.40 / 14.83 | 41.92 / 11.86 | 5.24 / 1.48 | 125.77 / 35.59 |
| pathfinder | 59.99 / 38.59 | 25.00 / 16.08 | 20.00 / 12.86 | 2.50 / 1.61 | 59.99 / 38.59 |

- **The plan's worked example holds:** `nw` at 4 × 4, hub memory, current link, 20,083,456 bytes (5,683,968 with writes at real size) give 160.7 µJ and 85.3 mW at 1 pJ/bit, and 54.6 µJ at organic's 1.2 pJ/bit with real-size writes. The script checks this on every run.
- **The bytes are the same for every link (§1.3), so energy follows pJ/bit:** organic is 2.4 times a bridge and 3 times an interposer, and 24 times 3D. Only the mW differ between organic and the current link, because the current link's runs are longer.
- **The write rule matters as much as the technology.** Writes at their real size leave 22.5–29.5% of the charged bytes for `nw`, `lud` and `guassian` and 62.1–95.1% for the other workloads. For the three write-heavy workloads that is a factor of 3.4–4.4, more than the factor of 2.4 between organic and a bridge.
- **Per-chiplet memory costs more link energy than hub memory despite moving fewer bytes.** Its remote bytes are 57–75% of hub memory's at 4 × 4, but each crosses twice, so the energy is 1.13–1.50 times hub memory's. The largest figures in the table are all `nw` at 4 × 4 with per-chiplet memory on organic: 271.3 µJ, 157.6 mW and 177.0 pJ per instruction (full blocks). One crossing halves them.
- **These numbers have nothing to be compared with in the simulator,** which has no energy model for the cores or memory (plan §4 question 8). Organic's own range (0.5–2 pJ/bit) spans a factor of 4: `nw` at 4 × 4 with hub memory is 80.3–321.3 µJ on organic.

## 6. Sensitivity checks

Geometric mean, % slower than monolithic, range over the builds listed; "change" is per build against the first setting of the check (`packaging_checks.csv`, which also names the builds where a bandwidth setting cannot bind).

| Check | Memory | Setting | Builds | Slower than monolithic | Change, points |
|---|---|---|---|---|---|
| (a) organic bandwidth halved and doubled | Hub | `org`, 4.8 GB/s per core | 4 × 4, 2 × 8 | +5.8 to +6.3% | |
| | | 2.4 GB/s | | +7.4 to +8.0% | +1.11 to +2.19 |
| | | 9.6 GB/s (no limit in effect at 2 × 8) | | +5.4 to +6.2% | −0.34 to −0.05 |
| | Per-chiplet | `org`, 4.8 GB/s | 4 × 4, 2 × 8 | +2.9 to +3.6% | |
| | | 2.4 GB/s | | +3.6 to +5.5% | +0.69 to +1.88 |
| | | 9.6 GB/s (no limit in effect at 2 × 8) | | +2.9 to +3.3% | −0.34 to −0.01 |
| (a) 2.5D bandwidth halved | Hub | `si`, 24.8 GB/s | all four | +0.7 to +1.7% | |
| | | 12.4 GB/s | | +0.7 to +1.7% | −0.00 to +0.05 |
| (b) latency carried over in cycles | Hub | 30 ns, no limit | 4 × 4, 2 × 8 | +5.4 to +6.2% | |
| | | 80 ns (32 cycles), no limit | | +17.5 to +18.1% | +11.86 to +12.05 |
| | Per-chiplet | 30 ns, no limit | 4 × 4, 2 × 8 | +2.9 to +3.3% | |
| | | 80 ns (32 cycles), no limit | | +13.0 to +17.2% | +10.07 to +13.95 |
| (c) write-charging bound | Hub | `org` | 4 × 4, 2 × 8 | +5.8 to +6.3% | |
| | | 30 ns, no limit | | +5.4 to +6.2% | −0.38 to −0.05 |
| (d) one crossing per remote access | Per-chiplet | `org`, 2 crossings, interleaved | all four | +2.9 to +4.1% | |
| | | `org`, 1 crossing, interleaved | | +0.2 to +0.9% | −3.44 to −2.34 |
| | | `si`, 2 crossings, interleaved | all four | −0.7 to +0.0% | |
| | | `si`, 1 crossing, interleaved | | −1.4 to −0.5% | −0.70 to −0.53 |
| (e) control link at stock 1 cycle | Hub | `org`, stock coordinator, control 13 → 1 | 4 × 4, 2 × 8 | +6.9 to +8.2% → +7.0 to +8.2% | +0.01 to +0.02 |
| | | `org`, stealing, control 13 → 1 | | +5.8 to +6.4% → +5.8 to +6.4% | +0.01 to +0.04 |
| (f) timing whiskers, stealing | Hub | `org` latency 12 → 11 / 13 | all four | +5.6 to +6.4% | −0.58 to −0.48 / +0.49 to +0.60 |
| | | `si` latency 4 → 3 / 5 | | +0.6 to +1.8% | −0.53 to −0.44 / +0.45 to +0.57 |
| | | `3d` latency 1 → 2 | | −0.8 to +0.2% | +0.48 to +0.56 |
| (g) the current link's latency alone | Hub | current link | 4 × 4, 2 × 8 | +10.7 to +11.8% | |
| | | 52.5 ns, no limit | | +10.6 to +11.4% | −0.47 to −0.12 |
| | Per-chiplet | current link | 4 × 4, 2 × 8 | +7.6 to +9.5% | |
| | | 52.5 ns, no limit | | +7.3 to +9.3% | −0.27 to −0.17 |

**(a) Bandwidth halved and doubled.** Halving organic's bandwidth to 2.4 GB/s per core adds 1.1–2.2 points with hub memory and 0.7–1.9 with per-chiplet memory. A 2 GHz real clock, or a compute unit counted as a core, would halve the setting the same way (plan §3.4), so this is the size of that uncertainty. Doubling it is informative only at 4 × 4, where it saves 0.34 points (hub) and 0.34 (per-chiplet); at 2 × 8, 9.6 GB/s per core is 192 B/cycle per chiplet and equals no limit. Halving 2.5D changes nothing (at most 0.05 points). At 31 B/cycle per core it could bind at 4 × 2 (62 B/cycle per chiplet), 2 × 4 and 4 × 4 (124), and does not.

**(b) Latency in cycles.** Carried over in cycles, MCM-GPU's organic link is 32 cycles, 80 ns here. Organic would then cost 17.5–18.1% with hub memory, three times the 5.4–6.2% of 30 ns, and more than the current link. Which unit to carry is the plan's open question 2; the answer moves the organic result more than anything else measured here.

**(c) The write-charging bound.** Writes carry 8 bytes but the link charges a full block (64 B plus an 8 B header). With real-size writes the organic link would not stall on writes, so the true organic cost lies between `org` and the 30 ns point with no limit (plan §3.4): within 0.05–0.38 points with hub memory and 0.01–0.35 with per-chiplet memory. The shortcut barely changes the organic cost at 4 × 4 and 2 × 8.

**(d) One crossing instead of two.** With per-chiplet memory and direct links between chiplets, a remote access crosses once. On organic that cuts the cost by 2.3–3.4 points, to 0.2–0.9% (interleaved split; the stealing coordinator moves the same). On 2.5D it cuts 0.5–0.7 points, to −1.4 to −0.5%. Plan §2.5 argues one crossing is plausible for organic (25 mm reach) and two for 2.5D (about 2 mm); with that pairing, organic with per-chiplet memory costs 0.2–0.9%, not 2.9–4.1%.

**(e) The control link.** Setting organic's control link back to its stock 1 cycle (2.5 ns) instead of 13 (32.5 ns) changes both coordinators by 0.01–0.04 points. Claim 1 holds on organic: a slow control link is hidden.

**(f) Timing whiskers.** One cycle (2.5 ns) more or less on the data link moves the stealing coordinator by 0.44–0.60 points on organic and 2.5D with hub memory (0.13–0.66 over every preset and both memory models). That is about the latency slope of §4.1 (0.22–0.25 points per ns, so 0.55–0.63 per cycle), so the whiskers show no timing noise beyond the latency change itself. The stealing coordinator's standing is the same at both ends of every whisker.

**(g) The current link's latency alone.** Taking the bandwidth limit off the current link saves 0.12–0.47 points (hub) and 0.17–0.27 (per-chiplet). Figure 1's cost is almost entirely the link's latency.

## 7. Against the plan's expectations

The plan (§3.5) predicted each preset's cost by interpolating each workload's cycles linearly in latency between the link off and the current link:

| Interleaved split, geometric mean, range over builds | Predicted, hub | Measured, hub | Predicted, per-chiplet | Measured, per-chiplet |
|---|---|---|---|---|
| Current link, 52.5 ns | 8.9 to 11.8% (measured) | +8.9 to +11.8% | 6.9 to 9.5% (measured) | +6.9 to +9.5% |
| Organic, 30 ns | 4.6 to 6.7% | +5.4 to +6.3% | 3.7 to 4.7% | +2.9 to +4.1% |
| 2.5D, 10 ns | 0.8 to 2.0% | +0.7 to +1.7% | 0.4 to 0.8% | −0.7 to +0.0% |
| 3D, 2.5 ns | −0.7 to 0.2% | −0.8 to +0.1% | −1.2 to −0.4% | −1.7 to −0.6% |
| Link off | −1.2 to −0.3% (measured) | −1.2 to −0.3% | −1.8 to −0.8% (measured) | −1.8 to −0.8% |

- **Hub memory: the prediction held.** Every measured range falls within or 0.1 points of the predicted one. Hub cost is close to linear in latency (§4.1), and the current link's bandwidth adds under 0.5 points (§6 g), so linear interpolation was the right model.
- **Per-chiplet memory: the prediction was 0.6–1.1 points too high** at 2.5D and organic (0.2–0.5 at 3D). The interpolation assumed straight lines, but per-chiplet cost bends upward (§4.1): at 4 × 4 the straight line from 0 to 52.5 ns passes through 4.5% at 30 ns, where the measurement is 3.3%.
- **"Bandwidth will move the organic row" did not hold at 4 × 4 and 2 × 8:** organic's bandwidth adds 0.05–0.38 points there (§6 c). At 4 × 2 it may add more (§4.2), unmeasured.
- **"nw, lud and guassian are bound by write bandwidth today at 64 B/cycle" was wrong:** no limit at 52.5 ns saves them 0.2–1.5 points (§4.2). The plan took this from figure 1's README.
- **"On 2.5D and 3D … those three workloads should fall furthest" held in outcome, not in cause.** They fall to within −0.9 and +1.4% of monolithic on 2.5D with hub memory, but `pathfinder` and `sgemm_layers` fall further in points (§2). They fall because the latency drops, not because a bandwidth limit goes.
- **"The coordinator's rank should not change; the stock coordinator's deficit should shrink with latency"** held (§3).

## 8. Where the model falls short

1. **Writes are charged a full block** (64 B + 8 B header for 8 B of data; `docs/TODO.md` §3). §6 item c bounds the effect on timing at 0.05–0.38 points at 4 × 4 and 2 × 8. Energy is given both ways (§5).
2. **A remote access under per-chiplet memory is charged on the requester's link only** (`docs/TODO.md` §4). A narrow link into a busy home chiplet is not modelled, so organic with per-chiplet memory is optimistic.
3. **No link faster than 2.5 ns.** The 3D result is the bracket from the link off to 2.5 ns, at most 0.51 points wide (§2).
4. **A chiplet's bandwidth is split evenly over its two memory ports,** and an idle port cannot lend to a busy one.
5. **The bandwidth sweep ran at 4 × 4 and 2 × 8 only.** The share of organic's cost that is bandwidth on the smallest chiplets (4 × 2, 24 B/cycle per chiplet) is not measured (§4.2).
6. **`link_bw_stall` overstates what bandwidth costs.** Its counts are large where removing the limit changes almost nothing (§4.2). Read stall counts as pressure, not as time lost.
7. **Two shapes in the data are unexplained:** why per-chiplet cost bends upward with latency, and why per-chiplet memory leads hub memory on `nw`, `lud` and `guassian` with no bandwidth limit at all (§4).
8. **Timing noise.** The stock coordinator's was not measured here (figure 1: about ±2%). The interleaved split has some too: 0.5% on `sgemm2`'s single launch (§4.1).
9. **Energy is the link's only,** with nothing in the simulator to compare it with (plan §4 question 8).
10. **The scale is small,** as the plan settled: scaled design points of 2–8 small cores per chiplet and small workloads, compared as ratios.

## 9. What this means for the project

- **The current link is an organic-class link, and a slow one.** Its 52.5 ns is above every organic figure the plan found, and its bandwidth is within the organic range (plan §2.4). A typical organic link (30 ns) costs about half as much: 5.4–6.3% against 8.9–11.8% with hub memory.
- **Figure 1 per technology, interleaved split:** organic 5.4–6.3% (hub) and 2.9–4.1% (per-chiplet); 2.5D 0.7–1.7% and −0.7 to +0.0%; 3D −0.8 to +0.1% and −1.7 to −0.6%. On 2.5D and 3D going chiplet is nearly free at this scale; on organic it is a cost of a few percent, almost all of it link latency on short-launch workloads.
- **Figure 1's README needs one correction:** `nw`, `lud` and `guassian` are not bound by the link's write bandwidth at the current link (§4.2). Its per-chiplet "upper bound" caveat still applies, but the stated mechanism, bandwidth stalls on writes, is not what the sweep shows.
- **The coordinator question is unchanged by the technology:** stealing ties the interleaved split everywhere, and the stock coordinator's deficit shrinks as the link gets faster (§3).
- **Open, for the user** (plan §4): whether to relabel the current link (question 1); whether latency is carried in ns or in cycles, now known to move organic from 5.4–6.2% to 17.5–18.1% (question 2, §6 b); the hop count per technology, worth 2.3–3.4 points on organic (question 5, §6 d); which simulator shortcut to fix first, where this study shows the write-charging bound is tight at 4 × 4 and 2 × 8 (question 6); what to compare link energy with (question 8); and whether P1 becomes a fourth headline figure (question 10).

## Reproducing

The runs: each set's README (`results/runs/pkg_presets/README.md`, `pkg_presets_pc`, `pkg_sweep`, `pkg_sweep_pc`, `pkg_checks`) gives its commands. In short: `results/runs/pkg_presets/tools/gen_specs.py scripts/specs` writes the five specs; `results/runs/workloads_char/tools/split_spec.py` and `run_pieces.sh` run them over the `rerun-vortex` build dirs at `0ae5a8b` (never two `run_spec.sh` in one build dir at once); `scripts/strip_log.py --dir` and `scripts/tabulate_runs.py` rebuild `results/all_runs.csv`. The batches took 28 minutes (`pkg_presets`, 8 build dirs), 1,460 s (`pkg_presets_pc`, 10), 8 minutes (`pkg_sweep`, 8), 455 s (`pkg_sweep_pc`, 10) and 306 s (`pkg_checks` stages C, 10).

The figures and tables, in the project container (matplotlib 3.5.1, Python 3.10):

```bash
./container.sh exec "cd /work && python3 scripts/plot_packaging.py"
```

It writes `results/figures/packaging_{cost,latency_sweep,bandwidth_sweep}.{svg,png}` and `results/figures/data/packaging_{cost,latency_sweep,bandwidth_sweep,cost_by_workload,energy,checks}.csv`, prints tables P4, P5 and the sensitivity checks as markdown, then the integrity checks of §1.3. A missing, duplicated or failed run stops it with the set and label it wanted. `--only NAME` draws one output; `--out DIR` writes elsewhere; `--allow-missing` skips what is absent and lists it; `--selftest` fabricates missing runs in memory to test the layout and refuses to write under `results/`. The preset settings and pJ/bit values are one table, `TECHS`, at the top of the script.
