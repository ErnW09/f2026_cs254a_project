# Headline figures

The project asks one question: **does a central coordinator's global view of every chiplet pay for sending each CTA across a die-to-die link?** These three figures are the answer, in reading order. The 23 detailed figures behind them are in [`results/figures/`](../results/figures/README.md). Every hardware parameter of every run behind them (clock, cores, caches, DRAM, links, in ns and GB/s) is in [`hardware.md`](hardware.md).

## 1. Going chiplet costs 8–12% with hub memory and 6–10% with per-chiplet memory when CTAs are interleaved: the geometric mean of 7 workloads

![Figure 1](1_chiplet_cost.svg)

Split a GPU into chiplets at the same total core count and turn the die-to-die data link on. There are two panels, one per memory model, on one scale:
- **Hub memory.** One L3 and DRAM on the hub, so every access crosses the chiplet's own link.
- **Per-chiplet memory, pages interleaved.** Each chiplet owns an L3 and DRAM, page p lives on chiplet p mod C, and a page on another chiplet is two link hops away.

Both panels are measured against the same monolithic GPU: with a single chiplet, per-chiplet memory takes exactly the hub-memory cycles (`equal_cores_pc` README).

**What is averaged.** Each bar and ring is the geometric mean, over 7 workloads, of each workload's cycles divided by its monolithic cycles. The number under a bar is its mean. Each workload's own values are in the table below and in `data/1_chiplet_cost.csv`.
- **The workloads:** `sgemm_chain` (runs `equal_cores` and `equal_cores_pc`), `sgemm_layers`, `pathfinder`, `nw`, `lud`, `guassian` and `sgemm2` (runs `equal_cores_wl` and `equal_cores_wl_pc`, sizes as in `docs/workloads_char_discussion.md`).
- **Each counts once:** `sgemm_layers`' four presets enter as their own geometric mean.
- **Why these:** they are the workloads whose CTAs do equal work, which is figure 1's question. `sgemm_irregular` and `grouped_gemm` are built so that a fixed split loses; they belong with figure 3. `sgemm_tcu` is left out because its single timing point is an artifact (`docs/workloads_char_discussion.md` §9).

| Slower than the monolithic GPU (geometric mean; range over the four builds) | Hub memory | Per-chiplet memory |
|---|---|---|
| Coordinator with work stealing (as in figure 3: interleaved base, 25% pool) | 9.0–11.9% | 7.0–9.5% |
| Per-chiplet dispatch, interleaved split (CTA g to chiplet g mod C) | 8.9–11.8% | 6.9–9.5% |
| Per-chiplet dispatch, contiguous split (one consecutive block per chiplet) | 8.8–14.6% | 7.8–12.9% |
| Stock coordinator (hollow circles): each CTA to whichever core has room | 10.4–14.1% | 5.8–11.4% |

| Interleaved split, per workload (range over the four builds) | Hub memory | Per-chiplet memory |
|---|---|---|
| `sgemm_chain` | 3.2–5.6% | 4.8–10.9% |
| `sgemm_layers` (four presets) | 13.8–17.0% | 15.7–25.1% |
| `pathfinder` | 21.2–23.9% | 22.0–26.0% |
| `nw` | 6.4–8.5% | 0.0–2.9% |
| `lud` | 11.3–16.2% | 2.6–3.9% |
| `guassian` | 5.5–9.8% | 0.6–1.3% |
| `sgemm2` | 1.9–3.2% | 1.9–4.1% |

- **`sgemm_chain` alone understated the cost.** It is one of the cheapest workloads; under hub memory the mean is two to three times its cost. `pathfinder` costs most: its launches are tiny, so the link's latency is a large share of each.
- **The stealing coordinator is level with the interleaved split on the mean,** within 0.12 points at every build under both memory models.
  - Unlike with `sgemm_chain`, it does steal here: CTAs of `guassian` and `lud`, and of `sgemm_layers -p mixed` with per-chiplet memory.
  - The steals move `guassian` by at most 0.8 points either way.
- **The stock coordinator trails the interleaved split on the mean under hub memory,** by 1.0–3.4 points.
  - With per-chiplet memory it is ahead at 2 × 4 and 2 × 8 (5.8% and 6.8% against 6.9% and 7.6%), and behind at 4 × 2 and 4 × 4.
  - Its lead comes from `pathfinder`. Packing its four CTAs onto one chiplet, where they share an L2 (`docs/workloads_char_discussion.md` §6), cuts its cost from 22–26% to 4–6% at 2 × 4, 2 × 8 and 4 × 4. At 4 × 2 it does not (26.7%).
- **On the mean, per-chiplet memory costs less than hub memory, the reverse of `sgemm_chain`, but read its lead as an upper bound.** Under the interleaved split the lead is 0.2–4.2 points, and it comes from `nw`, `lud` and `guassian`: within 4% of monolithic with per-chiplet memory, against 5–16% with hub memory. `sgemm_chain` and `sgemm_layers` cost more with per-chiplet memory.
  - **Those three are bound by the link's write bandwidth.** The L2 writes through to the L3, so every store crosses the link as a full block. Under hub memory they send 8–22 writes per read across it (every other workload at most 2), and the link stalls on bandwidth about once per write. With pages interleaved, 1/C of those writes go to the chiplet's own memory and never cross.
  - **The extra memory hardware is not the reason.** Each chiplet's memory has a full copy of the DRAM model and an L3 with all the hub's banks, so a C-chiplet build has C times the hub's DRAM bandwidth (`docs/TODO.md` §4). But with the link off, per-chiplet memory is within 0.6 points of hub memory on the mean (`nw` 1.5–3.2 points, every other workload under 0.8), against a lead of up to 13.1 points with the link on (`lud` at 2 × 8). Giving each chiplet a fair share of DRAM would change little.
  - **Two shortcuts of the model favour it.** A remote write is charged to the sender's link only and never contends on its home chiplet's link (`docs/chiplet_memory_discussion.md` §5 item 5). And each write is charged a full 64 B block, though it carries 4–8 B (`docs/TODO.md` §3), which is what makes these three link-bound. Both make the writes kept local worth more. Neither is fixed or measured.
- **The contiguous split has the widest spread:** up to 30.6% (hub) and 45.0% (per-chiplet) on `sgemm_layers` at 4 × 4.
- **The cost is crossing the link, not splitting the memory.** With the link off:
  - `sgemm_chain`, under every build and dispatch: both memory models are within −0.6% to +2.4% of monolithic, and per-chiplet memory is within 0.25 points of hub memory.
  - All 7 workloads, under the interleaved split only: each is within −5.8% to +2.4% of monolithic, and the mean is −1.2% to −0.3% with hub memory and −1.8% to −0.8% with per-chiplet memory. These runs are the `*_nolink_d2` labels of sets `equal_cores_wl` and `equal_cores_wl_pc`.
- **Pages placed by first touch** make the chiplets unequal; that case is in figure 3.

## 2. Sending every CTA across a die costs almost nothing

![Figure 2](2_coordinator_overheads.svg)

The coordinator's own overheads are small:
- **A slow control link is hidden.** Two launches buffered per core cover a 64-cycle link (claim 1); the changes are inside central dispatch's ±2% timing noise.
- **Control traffic is a small share of die-to-die bytes** (claim 2), once the kernel descriptor is sent once and each CTA carries only its index: 4.3% (2.7% if writes are charged a full block).
- **Learning that a kernel has finished costs under 0.1%** through the coordinator or an on-package barrier. Only a host round trip (a 5 µs placeholder) costs real time: 3.8–7.2%.

## 3. The global view pays only when chiplets differ, and for a known slow link a compiled split does as well

![Figure 3](3_where_the_global_view_pays.svg)

The rows are grouped by memory model. With hub memory, one L3 and DRAM sit on the hub, equally far from every chiplet. With per-chiplet memory, each chiplet owns an L3 and DRAM, and a page homed on another chiplet is two link hops away; its pages are either interleaved (page p on chiplet p mod 4) or placed by first touch.

Measured against the best fixed split:
- **With chiplets all alike,** nothing beats the fixed split by more than 0.2%, under either memory model. The stock coordinator is 9.1% slower with hub memory and 13.9% slower with per-chiplet memory and pages interleaved. With per-chiplet memory, stealing moves no work, and the profile gives the four chiplets times per CTA within 0.14% of each other, so the compiled split is the interleaved split itself. Every policy but the stock coordinator takes exactly the interleaved split's cycles at data-link latency 21 and 22, and is within 0.1% of them at 20 (set `map_pcil`).
- **With one slow chiplet link,** a coordinator that lets idle chiplets steal queued work gains 2–17%. But a split computed ahead of time from a profile, and run by the per-chiplet dispatchers with no coordinator, gains as much or more: 2.9%, 19.2% and 4.2% for the three slow-link cases.
- **Where pages are placed by first touch,** the imbalance depends on where the work runs, so a profile from one split misfits another (−2.9%). There, a coordinator stealing on top of a compiled split is best: +2.6%, and +14.7% with a slow link as well. Per-chiplet memory alone does not cause this: with the same memory and pages interleaved there is nothing to gain.

So the coordinator's case rests on imbalance that only shows up at run time, not on a fixed hardware difference.

## Caveats

- **The scale is small:** SimX chiplets of 2–8 small cores, and small workloads (`sgemm_chain` with 64×64 matrices; figure 1 adds six more of similar size). The data link is one placeholder design point: 21 cycles, 64 B/cycle per chiplet. Per-chiplet memory is one design point too: a remote page is reached through the hub (two hops each way); direct die-to-die links would make it cheaper.
- **Central dispatch and stealing are sensitive to timing.** Their numbers move by up to about 2% when the link latency changes by one cycle. The orderings shown held at latencies 20 and 22 where they were checked; figure 1 draws that range for the coordinator with stealing (on the mean), and `data/1_chiplet_cost.csv` holds it per workload, and for the stock coordinator on `sgemm_chain`.
- **The compiled split uses counts from a profile of a contiguous run;** a better profile could do better.

## Regenerating

```bash
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
./container.sh exec "cd /work && python3 headline_figures/hardware_params.py"   # hardware.md
```

`hardware_params.py` replays the figures to find the runs they read, and compiles `hardware_probe.cpp` with each run's `CONFIGS` against the Vortex headers (default `vortex/` and `vortex/build`; give `--vortex` and `--build` for the tree the runs used, `0ae5a8b`).

It reads `results/all_runs.csv` (sets `equal_cores`, `equal_cores_pc`, `equal_cores_wl`, `equal_cores_wl_pc`, `d1_study`, `map_study`, `map_pcil`), and gets the control-byte shares from `scripts/claim2_control_share.py`. It writes each figure as SVG and as a PNG 3,840 px wide (4K), with its numbers in `data/` as the table view. Nothing is typed in by hand.
