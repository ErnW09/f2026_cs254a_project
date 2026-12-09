# Headline figures

The project asks one question: **does a central coordinator's global view of every chiplet pay for sending each CTA across a die-to-die link?** These three figures are the answer, in reading order. The 23 detailed figures behind them are in [`results/figures/`](../results/figures/README.md).

## 1. Going chiplet costs 3–6% with hub memory and 4–11% with per-chiplet memory when CTAs are interleaved, with or without a coordinator

![Figure 1](1_chiplet_cost.svg)

Split a GPU into chiplets at the same total core count and turn the die-to-die data link on. There are two panels, one per memory model, on one scale:
- **Hub memory.** One L3 and DRAM on the hub, so every access crosses the chiplet's own link.
- **Per-chiplet memory, pages interleaved.** Each chiplet owns an L3 and DRAM, page p lives on chiplet p mod C, and a page on another chiplet is two link hops away.

Both panels are measured against the same monolithic GPU. With a single chiplet, per-chiplet memory takes exactly the hub-memory cycles: 299,437 at 1 × 8 and 150,445 at 1 × 16.

| Slower than the monolithic GPU | Hub memory | Per-chiplet memory |
|---|---|---|
| Per-chiplet dispatch, interleaved split (CTA g to chiplet g mod C) | 3.2–5.6% | 4.8–10.9% |
| Coordinator with work stealing (as in figure 3: interleaved base, 25% pool) | 3.2–5.3% | 4.8–10.9% |
| Per-chiplet dispatch, contiguous split (one consecutive block per chiplet) | 5.6–13.2% | 6.9–16.2% |
| Stock coordinator (hollow circles): each CTA to whichever core has room | 6.5–15.0% | 7.8–26.3% |

- **The stealing coordinator is level with the interleaved split** at every build, under both memory models. It steals nothing in any of these runs, so it is the interleaved split dealt from one place. Its largest gap is at 2 × 8 with per-chiplet memory: 0.3 points behind, inside its own latency 20–22 range (7.2–8.0%).
- **Per-chiplet memory costs more with the link on,** most at 4 × 4: 10.9% against 5.4% for the interleaved split. Each chiplet holds 1/C of the pages, and the rest are two hops away.
- **The cost is crossing the link, not splitting the memory.** With the link off, both memory models are within −0.6% to +2.4% of monolithic, and per-chiplet memory is within 0.25 points of hub memory at every build and dispatch.
- **A coordinator costs no more than per-chiplet dispatch when it uses the same split,** and with chiplets all alike its view of every core buys nothing.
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

- **The scale is small:** SimX chiplets of 2–8 small cores, and `sgemm_chain` with 64×64 matrices. The data link is one placeholder design point: 21 cycles, 64 B/cycle per chiplet. Per-chiplet memory is one design point too: a remote page is reached through the hub (two hops each way); direct die-to-die links would make it cheaper.
- **Central dispatch and stealing are sensitive to timing.** Their numbers move by up to about 2% when the link latency changes by one cycle. The orderings shown held at latencies 20 and 22 where they were checked; figure 1 draws that range for the coordinator with stealing, and `data/1_chiplet_cost.csv` holds it for the stock coordinator too.
- **The compiled split uses counts from a profile of a contiguous run;** a better profile could do better.

## Regenerating

```bash
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
```

It reads `results/all_runs.csv` (sets `equal_cores`, `equal_cores_pc`, `d1_study`, `map_study`, `map_pcil`), and gets the control-byte shares from `scripts/claim2_control_share.py`. It writes each figure as SVG and as a PNG 3,840 px wide (4K), with its numbers in `data/` as the table view. Nothing is typed in by hand.
