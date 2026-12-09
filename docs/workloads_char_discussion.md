# Six shipped Vortex tests across the dispatch modes

Notes from a first characterization of six tests that ship with Vortex, 2026-12-09. The workloads were picked in [workload_candidates.md](workload_candidates.md), whose predictions this note tests. Vortex at `0ae5a8b` (`cs254a/chiplet-r2`, the commit every current run set uses), run from the `rerun-vortex` worktree. No simulator, POCL or test code changed. Paths are relative to `vortex/` unless they start with `docs/`, `scripts/`, `results/` or `/opt/`. Companion to [sgemm_layers_discussion.md](sgemm_layers_discussion.md), whose layout and flag sets this follows.

**Settings.** Every run uses the new meaning of the link settings: "link on" is `-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`, 21 cycles per crossing and 64 B/cycle per chiplet in each direction. Total L2 is 1 MB (`-DVX_CFG_L2_SIZE=262144` at 4 chiplets). Mode 3 is run with the interleaved base and a 25% pool. The three control settings are those of `layers_char`:
- **L1:** control latency 1, kernel boundary off.
- **L16:** control latency 16, boundary off.
- **L16hub:** control latency 16, kernel boundary on (D1), hub barrier for the local views (`-DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_LOCAL_BARRIER=0`).

## Summary

- **All six tests pass everywhere they were run.** That is 161 runs in four sets, the first OpenCL apps run in this project. Launch and CTA counts match `workload_candidates.md` exactly: `pathfinder` 63 launches of 4 CTAs, `nw` 31 launches of 1 to 16, `lud` 46 launches with 1,376 CTAs in all, `guassian` 62 launches with 32,736 (§2).
- **On `pathfinder`, `nw`, `lud` and `guassian` the modes are within 2% of each other,** except contiguous dispatch on `guassian` (3.2–5.5% behind). Contiguous dispatch is fastest on `nw` and `lud` (mode 3 ties it on `lud` at 4×8), interleaved dispatch or mode 3 on `guassian`, interleaved dispatch on `sgemm2`, and central dispatch on `pathfinder`. Mode 3 is within 0.5% of interleaved dispatch everywhere (§3).
- **The order of the modes holds at data-link latency 20, 21 and 22** on `pathfinder`, `nw`, `lud` and `guassian`, including gaps of 0.1–0.2% (§10).
- **Stock central dispatch packs small grids onto chiplet 0, as predicted.** The CTA trace shows all 63 `pathfinder` launches on cores 0–3, and every `nw` grid on the fewest chiplets that fit it. Contiguous and interleaved dispatch put each CTA of a grid of up to 4 on its own chiplet (§6).
- **The packing shows in cycles, in both directions.** It makes `pathfinder` 1.7% faster per launch: its CTAs share chiplet 0's L2, and it reads 2.6 times fewer blocks across the links. It makes the 4-CTA launches of `nw` 2.0–2.7% slower and of `lud` 6.1% slower (§6).
- **The kernel boundary is visible only on `pathfinder`.** There the hub barrier adds 33 cycles per kernel, which is 3.3% of the run. The coordinator's boundary adds 17 cycles per kernel (1.7%). On `nw`, `lud` and `guassian` the boundary is at most 0.45% of the run (§4).
- **Control latency 16 never slows central dispatch.** With the boundary off, it gives the same cycle count as latency 1 on `pathfinder`, `nw` and `lud`. On `guassian` it is 0.2–0.3% faster (§4).
- **`guassian` does not expose the central KMU's issue rate.** Even its idlest launch takes 14.5 cycles per CTA at 4×4 and 9.5 at 4×8, so one CTA per cycle has 9–14 times headroom. Central dispatch is within 0.7% of the fastest mode. Contiguous dispatch loses 3.2–5.5%, as predicted (§5).
- **`guassian` is the worst case for claim 2.** Under central dispatch control is 19.0% / 6.3% / 4.1% of link bytes for message formats (a) / (b) / (c) at 4×4, and 49.5% / 21.9% / 15.1% with writes charged their real bytes. `pathfinder` is at 10.8–12.0% under central dispatch and 7.2–8.3% under the local views, because it moves almost no data (§5).
- **Per-chiplet memory with first touch is faster than hub memory on `nw` and `lud`,** by 3.5–5.7% and 11.1–12.2%, and cuts their link bytes by 2.9–6.9 times. Under it, central dispatch becomes the fastest mode on `nw` (by 1.1%), and contiguous dispatch stays fastest on `lud` (§7).
- **First touch puts all of B on one chiplet for the tiled `sgemm2`, exactly as for `sgemm_chain`.** Its first launch has the same page counts, the same remote reads per chiplet and the same link bytes, to the byte. Tiling through local memory changes nothing that crosses a link (§8).
- **`sgemm_tcu`'s 25–28% lead for contiguous dispatch is a timing artifact.** At data-link latency 20 and 22 the three modes are within 4% of each other (§9).

## 1. What was run

| Workload | Test | Arguments | Launches | CTAs per launch | Why (from `workload_candidates.md`) |
|---|---|---|---|---|---|
| `pathfinder` | `regression/pathfinder` | `-n64` | 63 | 4 | Many tiny dependent launches; a grid smaller than the core count |
| `nw` | `opencl/nw` | `-n 256 -p 10` | 31 | 1 → 16 → 1 | Grid size changes; grids below the chiplet count |
| `lud` | `opencl/lud` | `-s 64` | 46 | 1; 15 → 1; 225 → 1 | Shrinking grids, a one-CTA launch every step |
| `guassian` | `opencl/guassian` | `-q -s 32` | 62 | 32 and 1,024 | Most CTAs per unit of work; claim 2's worst case |
| `sgemm2` | `regression/sgemm2` | `-n 64 -t 4` | 1 | 256 | `sgemm_chain -n64`'s grid, tiled through local memory |
| `sgemm_tcu` | `regression/sgemm_tcu` | default (64×64×64) | 1 | 128 | The GEMM on the tensor unit |

`sgemm_tcu` uses tensor tiles of M = 8, N = 4 (its own print), so its grid is 16 × 8 CTAs of one warp: 8 CTAs per core at 4×4. That is not trivially small, so the default was kept.

| Set | Runs | What it is |
|---|---|---|
| `workloads_char` | 107 | `pathfinder`, `nw`, `lud`, `guassian` at 4×4 and 4×8 under dispatch 0–3 at L1, L16 and L16hub (96); `sgemm2` at both points under dispatch 0–3 at L1 (8); `sgemm_tcu` at 4×4 under dispatch 0–2 at L1 (3) |
| `workloads_trace` | 6 | `pathfinder` and `nw` at 4×4, dispatch 0–2, L1, with `VORTEX_CTA_TRACE=1` (§6) |
| `workloads_pcft` | 10 | Per-chiplet memory, first touch, 4×4, L1: `nw` and `lud` under dispatch 0–3, `sgemm2` under 1 and 2 (§7, §8) |
| `workloads_noise` | 38 | The 4×4 L1 runs of the four main workloads (dispatch 0–3) and of `sgemm_tcu` (0–2) at data-link latency 20 and 22 (§9, §10) |

`layers_char` ran L16 for modes 0 and 3 only. Here modes 1 and 2 have it too. They repeat their L1 totals exactly in all 16 cases, as they should: the local views do not use the control link with the boundary off.

## 2. Verification

- **Every run passes its own check.** All 161 runs print `PASSED!` (`notes/tables.md` of each set, "Runs").
- **Launch counts match.** The smoke runs (`c_4x4_<workload>_d0_L1`) print 63, 31, 46 and 62 `LAUNCH: wall_cycles=` lines for `pathfinder`, `nw`, `lud` and `guassian`, as `workload_candidates.md` §3 predicts. `sgemm2` and `sgemm_tcu` print one each.
- **CTA counts match.** Mode 3's `LAUNCH: dispatch=` line gives each launch's CTAs, and the central L16hub run's `CTRLLINK: cta=` gives the total:

| Workload | CTAs per launch (mode 3, 4×4) | Total | `CTRLLINK` cta total (central, L16hub) |
|---|---|---|---|
| `pathfinder` | 4 ×63 | 252 | 252 |
| `nw` | 1, 2, …, 16, 15, …, 1 | 256 | 256 |
| `lud` | 1, 15, 225; 1, 14, 196; …; 1, 1, 1; 1 | 1,376 | 1,376 |
| `guassian` | (32, 1,024) ×31 | 32,736 | 32,736 |
| `sgemm2` | 256 | 256 | — |

- **No harness change was needed.** `scripts/run_spec.sh`, `scripts/strip_log.py` and `scripts/tabulate_runs.py` handle the OpenCL logs as they are. `tabulate_runs.py` gives every run of the four sets its app, arguments, PASSED status, launches and cycles, with no notes. POCL compiled every kernel at run time with no error.
- **How long a run takes.** On these sizes a run takes 3–29 s of wall time, plus about 40 s for the first run in a build dir after the configuration changes (SimX is rebuilt). The smoke runs, rebuild included: `pathfinder` 47 s, `nw` 64 s, `lud` 53 s, `guassian` 67 s, `sgemm2` 6 s (no rebuild), `sgemm_tcu` 52 s. Without a rebuild: `pathfinder` 9–12 s, `nw` 12–13 s at 4×4 and 22–29 s at 4×8, `lud` 7–14 s, `guassian` 13–28 s, `sgemm2` 3–6 s, `sgemm_tcu` 10–23 s (`notes/run_times.txt`). The 161 runs took 2,975 s in total. Run 4–8 at a time over 8 build dirs, they took about 12 minutes of wall time, after 4.5 minutes to build the first four build dirs (the other four built while the first runs ran).

## 3. Cycles by mode

Hub memory, L1, run totals (`workloads_char`, `c_<point>_<workload>_d<mode>_L1`). "Kernels" is the number of launches.

| Point | Workload | Kernels | Central | Contiguous | Interleaved | Mode 3 | Behind the fastest |
|---|---|---|---|---|---|---|---|
| 4×4 | `pathfinder` | 63 | 59,106 | 60,152 | 60,152 | 60,152 | contiguous, interleaved, mode 3 +1.8% |
| 4×4 | `nw` | 31 | 757,520 | 751,994 | 753,328 | 753,328 | central +0.7%, interleaved +0.2%, mode 3 +0.2% |
| 4×4 | `lud` | 46 | 408,123 | 402,931 | 403,187 | 403,131 | central +1.3%, interleaved +0.1%, mode 3 +0.0% |
| 4×4 | `guassian` | 62 | 644,435 | 662,020 | 641,304 | 643,202 | central +0.5%, contiguous +3.2%, mode 3 +0.3% |
| 4×4 | `sgemm2` | 1 | 93,041 | 91,810 | 90,262 | 90,549 | central +3.1%, contiguous +1.7%, mode 3 +0.3% |
| 4×4 | `sgemm_tcu` | 1 | 9,077 | 6,575 | 8,765 | — | central +38.1%, interleaved +33.3% (an artifact, §9) |
| 4×8 | `pathfinder` | 63 | 60,050 | 61,161 | 61,161 | 61,161 | contiguous, interleaved, mode 3 +1.9% |
| 4×8 | `nw` | 31 | 771,842 | 757,699 | 759,296 | 759,296 | central +1.9%, interleaved +0.2%, mode 3 +0.2% |
| 4×8 | `lud` | 46 | 366,804 | 364,539 | 364,987 | 364,394 | central +0.7%, contiguous +0.0%, interleaved +0.2% |
| 4×8 | `guassian` | 62 | 454,388 | 476,588 | 453,569 | 451,573 | central +0.6%, contiguous +5.5%, interleaved +0.4% |
| 4×8 | `sgemm2` | 1 | 48,086 | 47,603 | 47,097 | 47,205 | central +2.1%, contiguous +1.1%, mode 3 +0.2% |

- **No mode separates from the others by balance on the uniform small grids.** `workload_candidates.md` §1 item 2 argues this: with at most one CTA per core no static split loses a wave. On `pathfinder`, `nw` and `lud` the four modes are never more than 1.9% apart.
- **Central dispatch is the slowest mode on `nw`, `lud` and `sgemm2`,** by 0.7–3.1%, and the fastest on `pathfinder`. The reason is where it puts small grids (§6).
- **Central dispatch's gap on `nw` grows from 0.7% at 4×4 to 1.9% at 4×8.** It fills cores in order, and a 4×8 chiplet has 8 cores. So every `nw` grid of up to 8 CTAs runs on chiplet 0, and the largest (16 CTAs) on 2 chiplets. That follows from the rule seen in §6; the 4×8 runs were not traced.
- **Mode 3 matches interleaved dispatch within 0.5%.** It stole CTAs only on `guassian` (163 of 32,736 at 4×4, 205 at 4×8) and `lud` (6 and 12). On `nw`, `pathfinder` and `sgemm2` it stole nothing, and its `nw` and `pathfinder` totals equal interleaved dispatch's.
- **Contiguous dispatch loses on `guassian`, as predicted** (`workload_candidates.md` §3.4): chiplet 3 gets columns 24–31 of every `Fan2` grid, and runs out of work from step 8. Its cores are idle 6.7% of the time at 4×4 against 2.0–2.1% under the other modes, and 7.9% against 3.3–3.5% at 4×8 (§5).
- **Data-link bytes hardly depend on the mode** except on `pathfinder` (0.21 MB under central dispatch against 0.32 MB) and `lud` (9.09–9.15 MB under central and contiguous against 9.45 MB under interleaved and mode 3). `notes/tables.md`, "Idle share and data-link bytes".

## 4. The kernel boundary's share

"Added" is the L16hub total minus the L16 total of the same mode, so it is the boundary alone. The formulas from `kernel_boundary_discussion.md` §4.1 are 1 + 2L = 33 cycles per kernel for the hub barrier, and L = 16 for the coordinator (17 here, with the 1-cycle bias of its §5 item 1).

| Point | Workload | Kernels | Added per kernel: central / contiguous / interleaved / mode 3 | Share of the run: central / contiguous / interleaved / mode 3 |
|---|---|---|---|---|
| 4×4 | `pathfinder` | 63 | 7.0 / 32.9 / 32.9 / 16.9 | 0.74% / 3.33% / 3.33% / 1.74% |
| 4×4 | `nw` | 31 | 1.4 / 12.0 / 15.9 / 8.0 | 0.01% / 0.05% / 0.07% / 0.03% |
| 4×4 | `lud` | 46 | 14.7 / 30.5 / 32.3 / 16.3 | 0.17% / 0.35% / 0.37% / 0.19% |
| 4×4 | `guassian` | 62 | 17.0 / 33.0 / 33.0 / 17.0 | 0.16% / 0.31% / 0.32% / 0.16% |
| 4×8 | `pathfinder` | 63 | 6.0 / 32.9 / 32.9 / 16.9 | 0.62% / 3.28% / 3.28% / 1.71% |
| 4×8 | `nw` | 31 | 2.0 / 12.7 / 12.4 / 5.8 | 0.01% / 0.05% / 0.05% / 0.02% |
| 4×8 | `lud` | 46 | 11.2 / 30.4 / 32.5 / 16.5 | 0.14% / 0.38% / 0.41% / 0.21% |
| 4×8 | `guassian` | 62 | 17.0 / 33.0 / 33.0 / 17.0 | 0.23% / 0.43% / 0.45% / 0.23% |

- **On short kernels the memory drain no longer hides the boundary.** On `pathfinder`, `lud` and `guassian` the local views pay 30–33 of the hub barrier's 33 cycles per kernel, and mode 3 16–17 of its 17. On `sgemm_layers` no chain grew by more than 0.11% (`sgemm_layers_discussion.md` §4.4). On `pathfinder`, whose kernels last about 940 cycles, the hub barrier is 3.3% of the run.
- **`nw` hides most of it.** Its kernels end with a long drain of write-through stores, so the local views pay 12–16 of the 33 cycles and mode 3 6–8 of the 17.
- **Central dispatch pays less than mode 3 for the same boundary** (`BOUNDARY: mode=coordinator, boundary_cycles=16` in both). On `pathfinder` launch 2 at L16hub, central dispatch's last CTA retires at cycle 927 and the launch ends at 944. Without the boundary that launch ends at 937, 10 cycles after the last retire, as the writes from chiplet 0 drain; the boundary overlaps that drain. Under mode 3 the last retire is at 953, the cycle the launch ends without the boundary, so all 17 cycles show (`c_4x4_pathfinder_d{0,3}_L16hub`).
- **The boundary widens `pathfinder`'s gap but changes no ranking that matters.** At L16hub the local views are 4.5–4.6% behind central dispatch (1.8–1.9% at L1), and mode 3 is 2.8–3.0% behind. On `lud` at 4×4 mode 3 moves from second to first at L16hub, by 0.1%, because it pays 17 cycles per kernel and the local views 33. On `guassian` at 4×4 it is first at L16hub by 0.3%, but it is already first at L16, so that is the control latency, not the boundary.
- **Control latency alone changes nothing on three workloads and helps on one.** With the boundary off, central dispatch and mode 3 at latency 16 give exactly their latency-1 totals on `pathfinder`, `nw` and `lud`. On `guassian` latency 16 is faster: −1,749 cycles (−0.27%) for central dispatch and −2,549 (−0.40%) for mode 3 at 4×4, −1,088 and −840 at 4×8. That is within the ±0.7% a one-cycle change of the data link moves `guassian` (§10).
- **The host round trip was not run.** By the formula (1 + 2,000 cycles per kernel) it would add about 126,000 cycles to `pathfinder` (2.1 times the run), 92,000 to `lud` (23%), 124,000 to `guassian` (19%) and 62,000 to `nw` (8%), for the local views only. `workload_candidates.md` §3.1 explains why that comparison is unfair to them here: these tests return to the host between every pair of launches under every mode.

## 5. `guassian`: the issue rate and the control share

Per-launch cycles at L1 (`c_<point>_gauss_d<mode>_L1`). Step t has a `Fan1` launch of 32 CTAs and a `Fan2` launch of 1,024; only the leading CTAs do work, down to 2 of 1,024 at t = 30.

| Point | Step t | `Fan1`: central / contiguous / interleaved / mode 3 | `Fan2`: central / contiguous / interleaved / mode 3 |
|---|---|---|---|
| 4×4 | 0 | 3,998 / 4,000 / 3,996 / 3,996 | 20,071 / 19,932 / 19,744 / 19,796 |
| 4×4 | 10 | 3,762 / 3,764 / 3,696 / 3,696 | 17,692 / 18,874 / 18,060 / 18,046 |
| 4×4 | 20 | 3,640 / 3,711 / 3,641 / 3,641 | 15,832 / 16,977 / 16,175 / 16,136 |
| 4×4 | 30 | 3,633 / 3,633 / 3,633 / 3,633 | 14,808 / 14,886 / 14,879 / 14,812 |
| 4×4 | sum | 114,727 / 115,609 / 114,172 / 114,172 | 529,708 / 546,411 / 527,132 / 529,030 |
| 4×8 | 0 | 4,082 / 4,082 / 4,082 / 4,082 | 12,751 / 12,492 / 12,583 / 12,615 |
| 4×8 | 30 | 3,724 / 3,724 / 3,724 / 3,724 | 9,696 / 9,721 / 9,721 / 9,689 |
| 4×8 | sum | 118,300 / 118,300 / 116,918 / 116,918 | 336,088 / 358,288 / 336,651 / 334,655 |

- **The one-CTA-per-cycle issue rate does not show.** Modes 0 and 3 issue one CTA per cycle for the whole machine; modes 1 and 2 issue one per chiplet per cycle. Yet at t = 30 the four modes take 14,808–14,886 cycles at 4×4 and 9,689–9,721 at 4×8, within 0.6%. Over the run, central dispatch is 0.5% (4×4) and 0.6% (4×8) behind the fastest mode.
- **The machine consumes CTAs far more slowly than the KMU issues them.** At t = 30 a `Fan2` takes 14.5 cycles per CTA at 4×4 and 9.5 at 4×8. Issuing its 1,024 CTAs takes at least 1,024 cycles, which is 6.9% and 10.6% of the launch. The central issue rate would bind only on a machine about 9–14 times faster at consuming CTAs.
- **Idle CTAs are expensive.** A `Fan2` with 2 working CTAs takes 74% as long as one with 992 (14,808 against 20,071 cycles, central, 4×4). That is about 230 core-cycles per CTA of admission, prologue and exit. `workload_candidates.md` §3.4 predicted that idle CTAs dilute the imbalance; they are most of the run.
- **Contiguous dispatch loses 3.2% and 5.5%,** far less than its imbalance of working CTAs: summed over the `Fan2` launches, its busiest chiplet has 1.43 times the mean (computed from the kernel's bounds, not measured). Idle CTAs, the same on every chiplet, dilute it. Interleaved dispatch balances every launch to within one row, as predicted.

**Claim 2.** `scripts/claim2_control_share.py` on the L16hub runs (`notes/tables.md`, "Claim 2"). Formats as in D3: (a) the stock 98 B message per CTA, (b) an 81 B descriptor per chiplet and 16 B per CTA, (c) 81 B and 4 B. "Full" charges each write 8 + 64 B, "real" its header plus the bytes it carries.

| Point | Workload | Central: control share, full (a) / (b) / (c) | Central: real (a) / (b) / (c) | Interleaved: full (a) / (b) / (c) |
|---|---|---|---|---|
| 4×4 | `pathfinder` | 12.00% / 11.91% / 10.78% | 22.71% / 22.55% / 20.65% | 8.32% / 7.17% / 7.17% |
| 4×4 | `nw` | 0.15% / 0.09% / 0.08% | 0.52% / 0.33% / 0.27% | 0.07% / 0.06% / 0.06% |
| 4×4 | `lud` | 1.69% / 0.64% / 0.46% | 5.94% / 2.32% / 1.68% | 0.22% / 0.19% / 0.19% |
| 4×4 | `guassian` | 18.97% / 6.28% / 4.06% | 49.54% / 21.93% / 15.07% | 0.18% / 0.15% / 0.15% |
| 4×8 | `pathfinder` | 12.00% / 11.91% / 10.78% | 22.71% / 22.55% / 20.65% | 8.32% / 7.17% / 7.17% |
| 4×8 | `guassian` | 17.57% / 5.75% / 3.71% | 46.46% / 19.89% / 13.56% | 0.16% / 0.14% / 0.14% |

- **`guassian` makes control a large share under a coordinator.** Its 32,736 CTAs each send a CTA, a credit and a completion message across the link, and most of them move no data. With the stock message (a) control is 19.0% of link bytes at 4×4; with the compact formats it is 4.1–6.3%. With writes charged their real bytes, 15–50%.
- **`pathfinder` makes control a large share under every mode** because it moves only 210–317 KB of data in 63 kernels, against 24–29 KB of control.
- **The GEMM-like and write-heavy workloads stay small.** `nw` is at most 0.15% under central dispatch (full writes), and `lud` 1.7%.
- For comparison, `sgemm_chain` at 4×4 under central dispatch is 8.8% / 2.7% / 1.8% (full) and 13.4% / 4.3% / 2.8% (real) (TODO.md §6).

## 6. Where small grids land (phase 3a)

4×4, L1, `VORTEX_CTA_TRACE=1` (`workloads_trace`, `t_4x4_<workload>_d<mode>_L1`). Each admitted CTA prints its core; cores 0–3 are chiplet 0, 4–7 chiplet 1, and so on. The traced runs have the same cycle counts as the untraced ones.

| Workload | Mode | Launches of ≤4 CTAs: all on chiplet 0 / one CTA per chiplet | Most CTAs on one chiplet, by grid size G | Chiplets used, by G |
|---|---|---|---|---|
| `pathfinder` | central | 63 / 0 | G = 4: 4 | G = 4: 1 |
| `pathfinder` | contiguous | 0 / 63 | G = 4: 1 | G = 4: 4 |
| `pathfinder` | interleaved | 0 / 63 | G = 4: 1 | G = 4: 4 |
| `nw` | central | 8 / 0 | G = 1–3: G; 4–16: 4 | G = 1–4: 1; 5–8: 2; 9–12: 3; 13–16: 4 |
| `nw` | contiguous | 0 / 8 | G = 1–4: 1; 5–8: 2; 9–12: 3; 13–16: 4 | G = 1–3: G; 4–16: 4 |
| `nw` | interleaved | 2 / 6 (the two 1-CTA grids, on chiplet 0) | G = 1–4: 1; 5–8: 2; 9–12: 3; 13–16: 4 | G = 1–3: G; 4–16: 4 |

- **The prediction holds.** Stock central dispatch (`sim/simx/kmu/kmu.cpp:113`, `:264-287`) gives CTA i of a launch to core i while cores are free, so every grid of up to 4 CTAs runs on chiplet 0, and a larger grid fills chiplets in order. Contiguous and interleaved dispatch give each CTA of a grid of up to 4 its own chiplet, and at most ⌈G/4⌉ CTAs to any chiplet.
- **Contiguous dispatch fills chiplets from the last one.** A 1-CTA grid runs on chiplet 3, a 2-CTA grid on chiplets 1 and 3, a 3-CTA grid on 1, 2 and 3 (`LAUNCH: dispatch=contiguous, ctas_per_chiplet=0,0,0,1`, `0,1,0,1`, `0,1,1,1` in `c_4x4_nw_d1_L1`). Interleaved dispatch fills from chiplet 0.

Per-launch cycles of the small grids (L1, `c_4x4_<workload>_d<mode>_L1`):

| Workload | Launch | CTAs | Central | Contiguous | Interleaved | Mode 3 |
|---|---|---|---|---|---|---|
| `pathfinder` | 2 | 4 | 937 | 953 | 953 | 953 |
| `pathfinder` | all 63 | 4 | 59,106 | 60,152 | 60,152 | 60,152 |
| `nw` | 1 | 1 | 23,792 | 23,792 | 23,792 | 23,792 |
| `nw` | 2 | 2 | 23,524 | 23,488 | 23,448 | 23,448 |
| `nw` | 4 | 4 | 24,213 | 23,576 | 23,566 | 23,566 |
| `nw` | 28 | 4 | 23,778 | 23,308 | 23,308 | 23,308 |
| `nw` | the 8 launches of 1–4 CTAs | | 188,919 | 187,102 | 187,051 | 187,051 |
| `nw` | the 23 launches of 5–16 CTAs | | 568,601 | 564,892 | 566,277 | 566,277 |
| `lud` | 41 | 2 | 6,129 | 6,077 | 6,077 | 6,077 |
| `lud` | 42 | 4 | 5,238 | 4,936 | 4,936 | 4,936 |
| `lud` | the 22 launches of 1–4 CTAs | | 161,597 | 160,958 | 160,958 | 160,958 |

- **Placement shows in cycles even under hub memory,** where every chiplet is equally far from the data. A grid of one CTA takes the same time wherever it lands (`nw` launches 1 and 31, the 15 one-CTA `lud` launches).
- **Packing helps `pathfinder`.** Its 4 CTAs read the same kernel arguments and overlapping parts of the same two rows (each CTA's 16 columns plus a halo). On one chiplet they share its L2: central dispatch sends 819 read requests across the links over the run, the other modes 2,142. Each launch is 16 cycles (1.7%) shorter.
- **Packing hurts `nw` and `lud`.** Each `nw` CTA writes its own 16×16 block through to memory. With 4 CTAs on chiplet 0, all 4,032 writes of launch 4 leave through that chiplet's link, and its requests stall 4,788 cycles on link bandwidth, against 3,314 when the 4 CTAs are spread. The launch is 2.7% longer. That is the likely cause; it was not isolated. The 4-CTA launch of `lud` is 6.1% longer under central dispatch.

## 7. Locality under per-chiplet memory (phase 3b)

4×4, L1, per-chiplet memory with first-touch pages (`-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1`, 2 crossings per remote access; `workloads_pcft`, `f_pcft_<workload>_d<mode>`). "Hub" is the matching `workloads_char` L1 run. Reads and writes are memory requests leaving the L2s, summed over chiplets and launches (`MEMHOME`).

| Workload | Mode | Hub | First touch | Change | Pages per chiplet at the end | Reads local / remote | Writes local / remote | Link MB, hub / first touch |
|---|---|---|---|---|---|---|---|---|
| `nw` | central | 757,520 | 713,976 | −5.7% | 158 / 23 / 25 / 22 | 13,508 / 7,092 | 221,952 / 32,256 | 19.95 / 2.89 |
| `nw` | contiguous | 751,994 | 721,473 | −4.1% | 135 / 34 / 24 / 35 | 13,048 / 9,064 | 213,334 / 40,874 | 20.07 / 3.67 |
| `nw` | interleaved | 753,328 | 726,989 | −3.5% | 153 / 21 / 29 / 25 | 13,193 / 9,063 | 213,888 / 40,320 | 20.08 / 3.63 |
| `nw` | mode 3 | 753,328 | 726,989 | −3.5% | 153 / 21 / 29 / 25 | 13,193 / 9,063 | 213,888 / 40,320 | 20.08 / 3.63 |
| `lud` | central | 408,123 | 362,902 | −11.1% | 31 / 28 / 23 / 20 | 6,257 / 3,485 | 77,368 / 38,696 | 9.15 / 3.06 |
| `lud` | contiguous | 402,931 | 353,883 | −12.2% | 28 / 23 / 19 / 32 | 7,157 / 2,035 | 79,182 / 36,882 | 9.09 / 2.82 |
| `lud` | interleaved | 403,187 | 356,487 | −11.6% | 33 / 29 / 20 / 20 | 7,835 / 5,893 | 76,584 / 39,480 | 9.45 / 3.31 |
| `lud` | mode 3 | 403,131 | 354,209 | −12.1% | 33 / 29 / 20 / 20 | 7,835 / 5,853 | 76,904 / 39,160 | 9.45 / 3.29 |

- **Per-chiplet memory is faster than hub memory on both, the reverse of `sgemm_chain`.** There it was slower in 17 of 18 comparisons with 2 crossings per remote access (`chiplet_memory_discussion.md` §4.1). These tests write far more than they read, and most writes go to the writer's own chiplet (84–87% on `nw`, 66–68% on `lud`). Under hub memory every one of them crosses the link: link bytes fall from 19.95–20.08 MB to 2.89–3.67 MB on `nw`, and from 9.09–9.45 MB to 2.82–3.31 MB on `lud`. Each chiplet's memory is a full copy of the DRAM model, so per-chiplet memory has 4 times the hub's DRAM bandwidth (`chiplet_memory_discussion.md` §5), but that explains little of the gap: with the link off it is worth 1.5–3.2 points on `nw` and at most 0.7 on `lud` (measured with pages interleaved, `results/runs/equal_cores_wl/README.md`). The gap is the write traffic kept off the link.
- **Under first touch, central dispatch is the fastest mode on `nw`:** 713,976 cycles, with contiguous dispatch 1.1% behind and interleaved dispatch and mode 3 1.8%. Under hub memory central dispatch was the slowest. Most pages land on chiplet 0 under every mode (135–158 of about 228), and central dispatch packs small grids onto chiplet 0 (§6). It has the most local reads (66%, against 59%) and local writes (87%, against 84%).
- **On `lud`, contiguous dispatch stays fastest** (353,883), with mode 3 0.1% behind, interleaved 0.7% and central 2.5%. Contiguous dispatch has the most local reads: 78%, against 64% for central and 57% for interleaved dispatch. Its pages are the most even (28 / 23 / 19 / 32).
- **Mode 3 equals interleaved dispatch on `nw`,** cycle for cycle, and is 0.6% faster than it on `lud`.
- **Which buffer each page holds was not traced.** The page counts are cumulative and include argument pages; why chiplet 0 takes most `nw` pages under every mode is not explained. The one-cycle head start of `chiplet_memory_discussion.md` §4.3 is the likely reason.

## 8. `sgemm2` against `sgemm_chain` (phase 3c)

`sgemm2 -n 64 -t 4` is one 64×64 GEMM in 256 CTAs of 4×4, tiled through local memory with two barriers per tile. The first launch of `sgemm_chain -n64` is the same GEMM untiled. 4×4, first launch only (`f_pcft_sgemm2_d{1,2}`, `c_4x4_sgemm2_d*_L1`; `chiplet_memory/c4x4_n64_{pc_ft,hub}_d*`).

| Run | Cycles | Pages per chiplet | Remote reads per chiplet | Link bytes | Link bytes per chiplet |
|---|---|---|---|---|---|
| `sgemm2`, first touch, contiguous | 93,343 | 8 / 2 / 2 / 2 | 0 / 257 / 257 / 257 | 61,680 | 0 / 20,560 / 20,560 / 20,560 |
| `sgemm_chain`, first touch, contiguous | 60,903 | 8 / 2 / 2 / 2 | 0 / 257 / 257 / 257 | 61,680 | 0 / 20,560 / 20,560 / 20,560 |
| `sgemm2`, first touch, interleaved | 93,540 | 14 / 0 / 0 / 0 | 0 / 513 / 513 / 513 | 233,712 | 0 / 77,904 / 77,904 / 77,904 |
| `sgemm_chain`, first touch, interleaved | 56,557 | 14 / 0 / 0 / 0 | 0 / 513 / 513 / 513 | 233,712 | 0 / 77,904 / 77,904 / 77,904 |
| `sgemm2`, hub: central / contiguous / interleaved | 93,041 / 91,810 / 90,262 | — | — | 288,896 / 253,056 / 314,496 | |
| `sgemm_chain`, hub: central / contiguous / interleaved | 57,809 / 57,347 / 53,373 | — | — | 298,496 / 252,416 / 313,856 | |

- **First touch puts all of B on chiplet 0 under contiguous dispatch, as for `sgemm_chain`.** A, B and C are 4 pages each (`A_addr=0x30000`, `B_addr=0x34000`, `C_addr=0x38000`). Contiguous dispatch gives chiplet k block rows 4k–4k+3, which are page k of A and of C, so chiplets 1–3 hold exactly their own A and C pages (2 each). Each reads 257 blocks remotely: the 256 blocks of B and one more, which for `sgemm_chain` is the argument page (`chiplet_memory_discussion.md` §4.3). So all of B is on chiplet 0. Under interleaved dispatch every page goes to chiplet 0 (14 / 0 / 0 / 0).
- **Tiling through local memory changes nothing at the link.** Under first touch the link bytes, the page counts and the remote reads equal `sgemm_chain`'s first launch exactly. Under hub memory the link bytes are within 0.3% under contiguous and interleaved dispatch; under central dispatch `sgemm2` moves 3.2% fewer. Each chiplet's L2 still misses once on every block of B; local memory changes how often a core re-reads a block from its L1 and L2, not what leaves the chiplet.
- **So claim 2's link-byte totals and the B-on-one-chiplet result carry over to a tiled kernel.** The caveat of `chiplet_memory_discussion.md` §4.3 carries over too: the chiplets start in lockstep, and no run has broken that.
- **`sgemm2` is 1.6–1.7 times slower than `sgemm_chain` per GEMM** (90,262–93,041 against 53,373–57,809 cycles under hub memory). It runs 445,696 instructions against about 335,000 per `sgemm_chain` GEMM, and its barriers stall the block. Its mode gaps are smaller: central dispatch is 3.1% behind interleaved dispatch, against 8.3% for `sgemm_chain`'s first launch.
- **First touch costs `sgemm2` 1.7–3.6% against hub memory,** less than the 6.0–6.2% it costs `sgemm_chain`'s first launch, because `sgemm2` spends more of its time computing.

## 9. `sgemm_tcu`

| Data-link latency | Central | Contiguous | Interleaved | Idle share, contiguous |
|---|---|---|---|---|
| 20 | 9,051 | 8,718 | 8,713 | 22.2% |
| 21 | 9,077 | 6,575 | 8,765 | 2.5% |
| 22 | 8,931 | 8,756 | 8,793 | 22.2% |

- **Contiguous dispatch's lead at latency 21 (25% over interleaved, 28% over central dispatch) does not survive a one-cycle change.** At 20 and 22 contiguous and interleaved dispatch are within 0.4%, and central dispatch is 2.0–3.9% behind (`workloads_noise`, `n_4x4_tcu_d*_lat{20,22}`).
- **At latency 21 the contiguous run is nearly free of idle time** (2.5%, against 16–22% in the other eight runs). Some alignment of the cores' work at exactly that latency balances them. Why was not traced; it is a property of one 9,000-cycle kernel, not of the dispatch rule.
- **The tensor unit makes the GEMM short.** The same 64×64×64 product takes 8,700–9,100 cycles, against 53,000–58,000 for `sgemm_chain`'s first launch, with 47,104 instructions. A fixed per-kernel cost is therefore 6 times as large a share. The kernel boundary was not run on it.

## 10. Timing noise (phase 3d)

Every L1 run of the four main workloads at 4×4 was repeated at data-link latency 20 and 22 (`workloads_noise`):

| Workload | Central 20 / 21 / 22 | Contiguous 20 / 21 / 22 | Interleaved 20 / 21 / 22 | Mode 3 20 / 21 / 22 |
|---|---|---|---|---|
| `pathfinder` | 58,539 / 59,106 / 59,673 | 59,646 / 60,152 / 60,656 | 59,646 / 60,152 / 60,656 | 59,646 / 60,152 / 60,656 |
| `nw` | 754,194 / 757,520 / 760,524 | 748,680 / 751,994 / 755,137 | 749,780 / 753,328 / 756,082 | 749,780 / 753,328 / 756,082 |
| `lud` | 404,887 / 408,123 / 411,293 | 399,841 / 402,931 / 405,687 | 400,122 / 403,187 / 406,221 | 400,008 / 403,131 / 406,004 |
| `guassian` | 641,439 / 644,435 / 647,588 | 659,912 / 662,020 / 665,494 | 636,908 / 641,304 / 643,378 | 640,617 / 643,202 / 645,495 |

| Workload | Behind the fastest at 20 / 21 / 22 |
|---|---|
| `pathfinder` | contiguous, interleaved and mode 3: 1.9% / 1.8% / 1.6% |
| `nw` | central 0.7% / 0.7% / 0.7%; interleaved and mode 3 0.1% / 0.2% / 0.1% |
| `lud` | central 1.3% / 1.3% / 1.4%; interleaved 0.1% at all three; mode 3 0.0% / 0.0% / 0.1% |
| `guassian` | central 0.7% / 0.5% / 0.7%; contiguous 3.6% / 3.2% / 3.4%; mode 3 0.6% / 0.3% / 0.3% |

- **The fastest mode is the same at all three latencies** on every workload: central dispatch on `pathfinder`, contiguous on `nw` and `lud`, interleaved on `guassian`.
- **Each gap moves by at most 0.4 points.** Even the 0.1–0.2% leads of contiguous over interleaved dispatch on `nw` and `lud` keep their sign.
- **These many-launch workloads are much less noisy than one long GEMM.** Every total grows with the latency, by 0.3–1.0% per cycle, in the same direction for every mode. Central dispatch moved by up to 3.6% for one cycle on `sgemm_chain` (`chiplet_memory_discussion.md` §4.6). A run of 31–63 launches probably averages out the per-launch alignment that makes a single kernel jump; `sgemm_tcu`, one short kernel, shows the opposite (§9).

## 11. What was not run or not explained

1. **The host round trip** (`L16host`) was not run (§4). Its cost here is only the formula's.
2. **4×8 placement was not traced.** The 4×8 placement in §3 is the 4×4 rule applied to 8 cores per chiplet.
3. **The cause of the `nw` and `lud` slowdown under packing** is inferred from link stall counts (§6), not isolated. Per-port counters or a run with a wider link would settle it.
4. **`sgemm_tcu`'s fast run at latency 21** was not traced (§9). Neither was the 0.2–0.4% gain from control latency 16 on `guassian` (§4), which is within its timing noise.
5. **Per-chiplet memory was run at 4×4 only,** with first touch only, 2 crossings per remote access, and no kernel boundary. Interleaved pages and 4×8 were not run, nor `pathfinder` and `guassian` under it.
6. **Which buffer each page holds** comes from the page counts and remote reads, not a page-home trace (§7, §8). For `sgemm2` under contiguous dispatch the counts leave no other reading; for `nw` and `lud` they say only how the pages split.
7. **One size per workload.** `guassian` at a larger `-s`, or a machine with more cores per chiplet, is where the central issue rate would first bind (§5); neither was run.
8. **`spmv`, `opencl/bfs`, `sgemv` and `softmax`,** also listed in `workload_candidates.md`, were not run.
9. **Mode 3 was run at one setting** (interleaved base, 25% pool), and mode 4 not at all.

## 12. What each claim can now say

- **Claim 1 (control is cheap to send): supported on all four multi-launch workloads.** With the boundary off, control latency 16 gives central dispatch and mode 3 the same cycles as latency 1 on `pathfinder`, `nw` and `lud`, and 0.2–0.4% fewer on `guassian` (§4). That holds even for `guassian`'s 32,736 CTAs, and its central issue rate of one CTA per cycle has 9–14 times headroom at 4×4 and 4×8 (§5). What these workloads add is a cost that is not the link: an idle CTA costs about 230 core-cycles, the same under every mode.
- **D1, the kernel boundary: visible only on very short kernels.** On `pathfinder` (kernels of about 940 cycles) the hub barrier costs the local views 3.3% and the coordinator's boundary costs mode 3 1.7%; central dispatch hides most of its own. On every other workload here the boundary is at most 0.45% (§4). The host round trip, not run, would be 8% to 2.1 times the run by the formula.
- **Claim 2 (control traffic is small): workload-dependent, and false for `guassian` under a coordinator with the stock message.** Control is 19.0% of link bytes under format (a), 6.3% under (b) and 4.1% under (c) at 4×4 (full writes); 15–50% with real writes. It is under 2% for `nw` and `lud`, and 7–12% for `pathfinder` under every mode because it moves almost no data (§5). With format (c) a coordinator's control share stays under 5% (full writes) on every workload here except `pathfinder`.
- **Claim 3 (a global view beats local views): not tested by these workloads, as `workload_candidates.md` expected.** Mode 3 matches interleaved dispatch within 0.5% and stole CTAs only on `guassian` and `lud` (§3). The stock coordinator is slowest on `nw`, `lud` and `sgemm2` under hub memory, by 0.7–3.1%, and fastest on `pathfinder`, by 1.8–1.9%. Under first touch it is fastest on `nw`, by 1.1% (§7). Neither win is a global view at work: both come from the rule that packs small grids onto chiplet 0. A local view could pack the same way.

## 13. Suggested updates to TODO.md and workload_candidates.md

Applied to TODO.md and workload_candidates.md when this work was merged into `main` (2026-12-09); kept here as the record.

**`docs/TODO.md`:**
- §2 "First touch still puts all of matrix B on one chiplet": add that `sgemm2` (tiled through local memory) gives the same page counts, remote reads and link bytes as `sgemm_chain`'s first launch, to the byte (`workloads_pcft/f_pcft_sgemm2_d{1,2}`). Still "likely, not proven" for the lockstep reason.
- §5 "Claim 2 as a table over a proper sweep": partly done. Add the `guassian` and `pathfinder` shares of §5 here: up to 19.0% / 6.3% / 4.1% (full) and 49.5% / 21.9% / 15.1% (real) for `guassian` under central dispatch at 4×4.
- §5 "More irregular kernels": unchanged; none of these six tests it.
- §5, add: the host round trip on the many-launch workloads; per-chiplet memory beyond 4×4 first touch for `nw` and `lud`; a larger `guassian` or more cores per chiplet to find where the central issue rate binds; why packing slows `nw` (per-port link counters).
- §6 claim 1: add "also on `pathfinder`, `nw`, `lud` and `guassian` (63, 31, 46 and 62 launches; 32,736 CTAs for `guassian`): latency 16 never slower than latency 1 for central dispatch or mode 3".
- §6 claim 2: replace "measured" with the range over workloads: under 2% for `nw` and `lud`, 7–12% for `pathfinder` under every mode, and up to 19% (format a) / 4% (format c) for `guassian` under a coordinator.
- §6 claim 3: add that on uniform small grids the stock coordinator's packing of small grids onto chiplet 0 decides its rank: it wins `pathfinder` under hub memory (1.8–1.9%) and `nw` under first touch (1.1%), and loses `nw`, `lud` and `sgemm2` under hub memory (0.7–3.1%).
- A sentence on D1: the hub barrier's full 33 cycles per kernel show on short kernels (3.3% of `pathfinder`).

**`docs/workload_candidates.md`:**
- The top note "Nothing here has been run in SimX" no longer holds for `pathfinder`, `nw`, `lud`, `guassian`, `sgemm2` and `sgemm_tcu`; point to this note.
- §1 item 2, "This comes from the code and has not yet been seen in a run": now seen (§6 here). Add that contiguous dispatch fills a small grid from the last chiplet, and that the packing helps `pathfinder` and hurts `nw` and `lud`.
- §3.2 and §3.3 call `nw` and `lud` tests of claim 1 and D1. Under hub memory their boundary share is at most 0.07% (`nw`) and 0.41% (`lud`); only `pathfinder` shows it. Their value turned out to be placement and locality (§6, §7).
- §3.4 "the hardest case for claim 1's dispatch rate": the rate does not bind at 4×4 or 4×8 (9–14 times headroom). Keep `guassian` as claim 2's worst case, which it is.
- §4 `sgemm2`: the test it proposes is done; B lands on one chiplet and link bytes match `sgemm_chain`.
- §4 `sgemm_tcu`: runs and passes under the chiplet build at 4×4 with dispatch 0–2. One kernel of 128 CTAs; its mode order flips with a one-cycle change of the link.
- §6 "On each app's first run, set `VORTEX_CTA_TRACE=1`": the counts can also be read without the trace, from mode 3's `LAUNCH: dispatch=` line or from `CTRLLINK: cta=` with the boundary on.

## Reproducing the runs

The specs are written by `results/runs/workloads_char/tools/gen_specs.py` into `scripts/specs/workloads_{char,trace,pcft,noise}_spec.txt`. Each line runs as

```bash
cd /work/.claude/worktrees/rerun-vortex/build-wl-<k> && CONFIGS='<flags>' ./ci/blackbox.sh --driver=simx --app=<app> --clusters=4 --cores=<4|8> --l2cache --l3cache --args='<args>'
```

through `scripts/run_spec.sh --build-dir=<build dir> --log-dir=<log dir> <spec>`; the trace spec adds `--env='VORTEX_CTA_TRACE=1'`. The build dirs `build-wl-1` to `build-wl-8` are `../configure --xlen=32 --tooldir=/opt/vortex-tools && make -s` in the `rerun-vortex` worktree at `0ae5a8b`. Never run two `run_spec.sh` in one build dir at once: `blackbox.sh` rebuilds SimX whenever `CONFIGS` change. `sgemm_tcu` adds `-DVX_CFG_EXT_TCU_ENABLE` itself, so it ran in `build-wl-8` only.

| Set | Spec | Tools (in each set's `tools/`) | What it is |
|---|---|---|---|
| `workloads_char` | `workloads_char_spec.txt` | `split_spec.py` and `run_pieces.sh` (4 build dirs; `sgemm_tcu` in its own) | §2–§5, 107 runs |
| `workloads_trace` | `workloads_trace_spec.txt` | `run_phase3.sh` | §6, 6 runs |
| `workloads_pcft` | `workloads_pcft_spec.txt` | `run_phase3.sh` | §7, §8, 10 runs |
| `workloads_noise` | `workloads_noise_spec.txt` | `run_phase3.sh`; the `sgemm_tcu` lines in `build-wl-8` | §9, §10, 38 runs |

`tools/stage.sh` strips the raw logs (`scripts/strip_log.py --dir`) into `results/runs/<set>/`, writes `notes/run_times.txt`, and runs `tools/analyze.py results/runs`, which prints every table of this note into `notes/tables.md`. Raw logs: `logs/workloads/{char,trace,pcft,noise}/` in the worktree that ran them (git-ignored).
