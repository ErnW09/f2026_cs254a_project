# Headline figures

The project asks one question: **does a central coordinator's global view of every chiplet pay for sending each CTA across a die-to-die link?** These three figures are the answer, in reading order. The 23 detailed figures behind them are in [`results/figures/`](../results/figures/README.md).

## 1. Going chiplet costs 3–15%, and the stock coordinator pays the most

![Figure 1](1_chiplet_cost.svg)

Split a GPU into chiplets at the same total core count and turn the die-to-die data link on:
- dealing CTAs out to chiplets in an interleaved pattern costs 3.2–5.6% against the monolithic GPU;
- giving each chiplet a contiguous block costs 5.6–13.2%;
- the stock coordinator, which deals CTAs round-robin to whichever core has room, costs 6.5–15.0%.

With the link off, every build is within −0.6% to +2.4% of monolithic, so the cost is the link, and how much of it a build pays depends on where its CTAs land. With chiplets that are all alike, the coordinator's view of every core buys nothing.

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

- **The scale is small:** SimX chiplets of 2–8 small cores, and `sgemm_chain` with 64×64 matrices. The data link is one placeholder design point: 21 cycles, 64 B/cycle per chiplet.
- **Central dispatch and stealing are sensitive to timing.** Their numbers move by up to about 2% when the link latency changes by one cycle. The orderings shown held at latencies 20 and 22 where they were checked; figure 1 draws that range for the coordinator.
- **The compiled split uses counts from a profile of a contiguous run;** a better profile could do better.

## Regenerating

```bash
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
```

It reads `results/all_runs.csv` (sets `equal_cores`, `d1_study`, `map_study`, `map_pcil`), and gets the control-byte shares from `scripts/claim2_control_share.py`. It writes each figure as PNG and SVG, with its numbers in `data/` as the table view. Nothing is typed in by hand.
