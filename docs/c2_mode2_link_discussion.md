# c2_mode2_link: interleaved dispatch with the die-to-die data link

Notes from reviewing the interleaved-dispatch and data-link runs, 2026-12-07. Vortex at `e1f7fe9` (branch `chiplet`). Paths are relative to `vortex/` unless they start with `logs/` or `docs/`. Companion to [c2_stock_discussion.md](c2_stock_discussion.md) and [c2_mode1_discussion.md](c2_mode1_discussion.md).

Revised later on 2026-12-07 after a cross-check against the code and further runs. The link's latency is one cycle more than its setting (§2.2). The +0.2% first put down to bandwidth is that extra cycle (§4.1). §4.4 adds runs with several cores per chiplet, where interleaved is faster than contiguous and stock dispatch is the slowest.

**Revised 2026-12-08: the link settings changed meaning** (Vortex `1e27fdd`; [link_settings_discussion.md](link_settings_discussion.md)). `VX_CFG_DATA_LINK_LATENCY` is now the cycles a crossing adds, and `VX_CFG_DATA_LINK_BW` is bytes per cycle per chiplet. Every setting in this note is in the old meaning: old L / B is new L + 1 / 2B, so the link here (old 20 / 32) is new 21 / 64. The hardware and every number are unchanged; the runs reproduce exactly under the new labels. §2.2's description of the latency and §5 item 1 describe the old code. The ~8 B of real data per write (§4.2, §5 item 3) is now measured: exactly 8 B per write. Since then, D1's kernel boundary is modelled ([kernel_boundary_discussion.md](kernel_boundary_discussion.md)) and D2's chunk-then-rebalance policy exists as dispatch mode 3 ([rebalance_discussion.md](rebalance_discussion.md)).

`c2_mode2_link` is `sgemm_chain` on 2 clusters (chiplets) × 1 core with L2 and L3 on, `VX_CFG_CHIPLET_DISPATCH=2`, and the data link on. It combines two things: interleaved local-view dispatch, where chiplet k takes the CTA groups g with g % C = k, and the die-to-die data link between each chiplet's L2 and the shared L3.

## Summary

- **Interleaved is the assignment that ships.** AMD documents that MI300X, in its default SPX mode, distributes workgroups round-robin across its compute dies. That confirms the fact D4 asked to check (§3).
- **Interleaved reads more data across the dies than contiguous, and the gap grows with chiplet count.** At 4 chiplets it reads 55% more blocks and moves 24% more link bytes (§4.3).
- **Interleaved is still the faster of the two once a chiplet has several cores.** At 4 or 8 cores per chiplet it finishes 4–7% sooner than contiguous with the link on, and 1–3% sooner with free links. Stock central dispatch is the slowest of the three there (§4.4).
- **At this scale the link's cost is all latency.** Latency alone explains the whole 6.9% slowdown over `c2_stock`. Bandwidth adds nothing at 32 B/cycle per port and 0.25% at 8 B/cycle, because the link is under 1% used (§4.1).
- **The link adds one cycle more than its setting, each way.** `DATA_LINK_LATENCY=20` costs 21 cycles per crossing, and a link built with latency 0 still costs 1 (§2.2, §4.1). Fixed on 2026-12-08: the setting is now the cycles added (new 21 for this link), and a bandwidth limit needs latency ≥ 1 ([link_settings_discussion.md](link_settings_discussion.md)).
- **Write-through writes dominate link traffic.** They are 59% of link bytes, and each carries about 8 B of real data while being charged 64 B. The rule for charging writes changes claim 2's control/data split by about 2× (§4.2, §5).
- At 2 chiplets × 1 core, interleaved is the same assignment stock round-robin makes, so `c2_mode2_link` and `c2_stock_link` match exactly in cycles and reads. With several cores per chiplet the two separate (§4.4).

## 1. Configuration

```bash
./container.sh exec "cd vortex/build && CONFIGS='-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=2 --l2cache --l3cache"
```

| Setting | Value |
|---|---|
| Dispatch | Interleaved local view (`CHIPLET_DISPATCH=2`) |
| `DATA_LINK_LATENCY` | 20. The link adds 21 cycles each way, one more than the setting (§2.2). Old meaning; new setting 21 |
| `DATA_LINK_BW` | 32 B/cycle per lane, so 64 B/cycle per chiplet in each direction. Old meaning; new setting 64 |
| `DATA_LINK_HEADER` | 8 B (default) |
| Everything else | As `c2_stock`: 1 core per chiplet, 4 warps × 4 threads, 1 MB L2 per cluster, 2 MB L3, 16×16, chain of 3 |

The latency and bandwidth were placeholders for a smoke test, not calibrated D8 presets.

## 2. How it is implemented

### 2.1 Interleaved dispatch

Added in Vortex commit `0662e41`, alongside contiguous dispatch. It uses the same per-chiplet KMUs as mode 1 (see `c2_mode1_discussion.md` §2); only the ownership rule changes, to g % C = k (`sim/simx/kmu/kmu.cpp:198`).

- At 2 chiplets × 1 core it is exactly the assignment stock round-robin makes.
- Counts per chiplet differ by at most one (9 CTAs on 4 chiplets gives 3,2,2,2), so no chiplet is left empty, unlike contiguous.
- The grid is walked x-first, so with a grid width that is a multiple of C, chiplet k gets the same column positions in every row of tiles.

### 2.2 The data link

Added in Vortex commits `86669b7` and `e1f7fe9`. The model is `sim/simx/bw_link.h`, wired in at `sim/simx/processor.cpp:198-219`.

- **Where it sits.** One request lane and one response lane per L2 memory port, between the cluster's L2 and the L3. Each cluster has 2 ports, so each chiplet has 4 lanes.
- **Latency.** At `e1f7fe9`: the link adds `DATA_LINK_LATENCY` + 1 cycles each way, one more than the setting.
  - Since `1e27fdd` the lane releases a message so that a crossing adds exactly the setting, and a link with latency 0 and a bandwidth limit does not compile.
  - A message waits `DATA_LINK_LATENCY` cycles in the lane (`bw_link.h:90`) and then takes one more cycle to leave it (`bw_link.h:93`). The stock wiring has neither step.
  - Here every crossing takes 21 cycles longer than stock, so every L2 miss pays 42 extra cycles.
  - A link built with latency 0 (any bandwidth set) still adds 1 cycle each way. §4.1 measures it.
  - The comments in `bw_link.h:49-50` and `VX_config.toml:391-392` say the setting is the cycles added, so that 0 keeps stock timing. That holds only when the bandwidth is 0 as well, because then no link is built.
- **Buffering.** Each lane holds enough messages to cover its latency at one message per cycle: a power of two at least the latency, plus 2, so 34 at latency 20 (`bw_link.h:54`, `:66-68`). When it is full, it pushes back on the L2.
- **Bandwidth.** A token bucket (`bw_link.h:83-99`):
  - Each lane earns `DATA_LINK_BW` bytes of credit per cycle, capped at one cycle's worth.
  - Since `1e27fdd` a lane earns `DATA_LINK_BW` / ports, so the setting is per chiplet (exact fractions when it does not divide).
  - A message may leave when the credit is positive. Its whole size is then deducted, possibly taking the credit negative, and the next message waits until it recovers.
  - So a 72 B message at 32 B/cycle takes 2.25 cycles of the lane on average. A lane never carries more than one message per cycle.
  - The largest message is 72 B, so a setting of 72 B/cycle or more never limits anything.
  - The bandwidth check happens after the latency, at the far end of the lane. That gives the same throughput as limiting at the sender.
- **How bytes are charged** (`processor.cpp:205`, `:213`):

  | Message | Bytes charged | Counter |
  |---|---|---|
  | Read request | 8 (header only) | `req_rd` |
  | Write request | 8 + 64 (full block) | `req_wr` |
  | Atomic request | 8 + 64 | `req_amo` |
  | Other request | 8 | `req_other` |
  | Response with data | 8 + 64 | `rsp_rd` |

  A write is charged a full 64 B block however few bytes its byte mask covers. All responses share one counter. Since `1e27fdd` each `DATALINK` line also reports `wr_real_bytes` and `amo_real_bytes` (header + enabled bytes); timing still charges the full block.
- **Counters.** Messages and bytes by type, plus `bw_stall_cycles`: the cycles a message was ready to leave but waited only on bandwidth. They are cleared at the start of each launch (`processor.cpp:398-399`) and printed after it as `DATALINK` lines, one per lane pair with its cluster and port (`processor.cpp:452-462`).
- **Off by default.** With latency and bandwidth both 0, no link is built and the L2 connects straight to the L3 (stock wiring).
- **What does not cross it.** Control traffic (KMU lanes and credits, which have their own control link in mode 0), the host's DMA into the L3, page-table walks (virtual memory is off), and global barriers.

## 3. Role in the project

- **Interleaved is the assignment that ships.**
  - AMD's MI300X documentation says that in SPX mode (the default) "Workgroups are distributed round-robin across all XCCs. You cannot control which XCC a workgroup runs on." An XCC (or XCD) is one compute die. D4 flagged this as needing a check; it is now confirmed.
  - AMD does not say whether each die dispatches for itself or one dispatcher deals workgroups out. The text supports interleaved as the assignment, not the local-view mechanism.
  - Contiguous (mode 1) sends the least data across the dies (§4.3). It is the faster of the two only at 1 core per chiplet. With 4 or more cores per chiplet, interleaved is faster (§4.4).
  - Reporting both lets the report compare the coordinator against what ships and against the static split with the least link traffic.
- **The data link belongs in every build.** It carries the data side of claim 2 (control bytes against data bytes) and puts a real cost on the locality differences in claim 3. Its counters are also what D8's link presets will be checked against.

## 4. Results

All runs passed. "Cycles" is the sum of the three `LAUNCH` wall-clock counts. Link counters are per launch, summed over every lane.

### 4.1 Latency or bandwidth?

2 chiplets × 1 core, interleaved dispatch, 16×16:

| Run | Latency | BW per lane | Cycles | vs `c2_stock` | Bandwidth-stall cycles per launch (requests / responses) |
|---|---|---|---|---|---|
| `c2_stock` | link off | link off | 29,471 | — | — |
| `c2_mode2_bw32` | 0 | 32 | 29,541 | +0.2% | 96 / 1 |
| `c2_stock_bwhuge` (stock dispatch) | 0 | 100,000 (never limits) | 29,541 | +0.2% | 0 / 0 |
| `c2_stock_lat1` (stock dispatch) | 1 | unlimited | 29,623 | +0.5% | 0 / 0 |
| `c2_mode2_lat20` | 20 | unlimited | 31,499 | +6.9% | 0 / 0 |
| `c2_mode2_link` | 20 | 32 | 31,499 | +6.9% | 81 / 1 |
| `c2_mode2_bw8` | 20 | 8 | 31,577 | +7.1% | 688 / 100 |

"Latency" is the `DATA_LINK_LATENCY` setting; the link adds one cycle more (§2.2). The two stock-dispatch rows are comparable because stock makes the same assignment at 2 chiplets × 1 core. New-meaning settings for these rows: `c2_mode2_bw32` 1 / 64, `c2_stock_bwhuge` 1 / 200000, `c2_stock_lat1` 2 / 0, `c2_mode2_lat20` 21 / 0, `c2_mode2_link` 21 / 64, `c2_mode2_bw8` 21 / 16.

- **Latency accounts for the whole slowdown.** At 32 B/cycle, bandwidth adds nothing on top of latency; even at 8 B/cycle it adds only 0.25%.
- **The +0.2% of `c2_mode2_bw32` is not bandwidth.** It is the extra cycle the link adds each way once it is built. `c2_stock_bwhuge` has a limit that never applies and no stall cycles, and takes the same 29,541 cycles. Each further cycle of latency costs about as much: setting 1 adds another 82 cycles.
- **Why.** Each chiplet moves about 7.8 KB per launch over about 10,500 cycles. That is under 1 B/cycle against 64 B/cycle of capacity in each direction, so the link is under 1% used.
- **Where the stalls come from.** Bursts of write-through writes. Writes need no response, so a stalled write rarely holds up a core.
- **Stock dispatch with the same link** (`c2_stock_link`, from `c2_mode1_discussion.md` §4.1) also takes 31,499 cycles with the same reads. The whole 6.9% is the link, not the dispatch mode.

### 4.2 Where the bytes go

Per launch, both chiplets, `c2_mode2_link`:

| Traffic | Messages | Bytes |
|---|---|---|
| Read requests | 80 | 640 |
| Write requests | 128 | 9,216 |
| Read responses | 80 | 5,760 |
| Total | | 15,616 |

- That is 15.6 KB of link traffic for 3 KB of matrices (A, B and C are 1 KB each).
- Writes are 59% of it. The L2 is write-through whenever an L3 exists (`c2_stock_discussion.md` §4.4), so every store crosses the link.
- C is 1 KB written in 128 messages, exactly 8 B of real data per message (measured since 2026-12-08: `wr_real_bytes`), each charged 64 B of data plus the header.

### 4.3 Interleaved against contiguous at 4 chiplets

4 chiplets × 1 core, 32×32 (64 CTAs, 16 per chiplet), same link:

| | Contiguous (`c4_mode1_link_n32`) | Interleaved (`c4_mode2_link_n32`) |
|---|---|---|
| Reads per launch | 352 | 544 (+55%) |
| Link bytes per launch | 65,024 | 80,384 (+24%) |
| Writes per launch | 512 | 512 |
| Cycles | 92,863 | 93,793 (+1.0%) |

The read counts match a prediction from the tile layout exactly. At 32×32, A and B are 64 blocks of 64 B each, and a row of B is 2 blocks:

- **Contiguous.** Each chiplet computes a band of 8 rows of C, so it reads its quarter of A (16 blocks) and all of B (64), plus about 8 other blocks: 88 per chiplet, 352 in total.
- **Interleaved.** Chiplet k gets tile columns k and k+4 in every row. Every block of B holds 4 tile columns, one per chiplet, and every row of A is used by every chiplet. So each chiplet reads all of A and all of B, plus about 8 other: 136 per chiplet, 544 in total.

An interleaved chiplet reads A + B, and a contiguous one reads A/C + B. That holds while the grid width is a multiple of C and one 64 B block of B covers a tile column of every chiplet, so up to 4 chiplets with these 4-wide tiles. **The gap grows with chiplet count:** 25% fewer matrix reads for contiguous at 2 chiplets, 38% at 4. The run-time difference is small here (1.0%) because the link is lightly used and latency, which both pay per miss, dominates. With several cores per chiplet the run-time order reverses (§4.4).

### 4.4 Several cores per chiplet

2 and 4 chiplets with 4 or 8 cores each, total L2 held at 1 MB, same link (old setting 20, 32 B/cycle per lane; new 21 / 64), chain of 3. "Stock" is central dispatch with a free control link.

| Chiplets × cores, matrix | Dispatch | Cycles | vs stock | Reads per launch | Cores idle |
|---|---|---|---|---|---|
| 2×4, 32×32 | stock | 50,859 | — | 272 | 0.33% |
| | contiguous | 50,230 | −1.2% | 208 | 0.14% |
| | interleaved | 48,409 | −4.8% | 272 | 0.15% |
| 4×4, 64×64 | stock | 173,002 | — | 1,888–2,016 | 1.54% |
| | contiguous | 170,318 | −1.6% | 1,312 | 0.16% |
| | interleaved | 158,527 | −8.4% | 2,080 | 0.06% |
| 4×8, 64×64 | stock | 92,441 | — | 1,600–1,792 | 6.19% |
| | contiguous | 88,002 | −4.8% | 1,312 | 0.26% |
| | interleaved | 83,493 | −9.7% | 2,080 | 0.19% |
| 4×4, 128×128 | stock | 1,189,110 | — | 8,096–8,224 | 0.30% |
| | contiguous | 1,172,715 | −1.4% | 5,152 | 0.04% |
| | interleaved | 1,125,500 | −5.3% | 8,224 | 0.04% |

A core runs 8 CTAs per kernel in the first and third configurations, 16 in the second and 64 in the last.

The first two configurations with the data link off:

| Chiplets × cores, matrix | Stock | Contiguous | Interleaved |
|---|---|---|---|
| 2×4, 32×32 | 44,752 | 44,981 (+0.5%) | 44,406 (−0.8%) |
| 4×4, 64×64 | 153,339 | 154,016 (+0.4%) | 149,879 (−2.3%) |

**The read counts still match the tile layout exactly.** Per chiplet, contiguous reads A/C + B + 8 blocks and interleaved reads A + B + 8, as in §4.3. A and B are 64 blocks each at 32×32, 256 each at 64×64 and 1,024 each at 128×128.

**Fewer link reads did not mean fewer cycles.**

- Interleaved is 3.6%, 6.9%, 5.1% and 4.0% faster than contiguous in the four configurations. It reads 31% more blocks across the link at 2 chiplets and 59–60% more at 4.
- It is also faster with the link off (1.3% and 2.7%), so the cause is inside the chiplet, not the link.
- Cache counters at 4×8, summed over the chain (`--perf=4` and `--perf=5`). A read counts as a miss when it has to wait, including on a fill already in flight.

  | | Stock | Contiguous | Interleaved |
  |---|---|---|---|
  | L1 data-cache read misses | 198,765 | 201,657 | 181,321 |
  | L2 read misses | 21,362 | 18,927 | 18,156 |
  | Blocks fetched over the link | 5,088 | 3,936 | 6,240 |

- Interleaved has 10% fewer L1 read misses and 4% fewer L2 read misses than contiguous. What a core waits on most is its own L1, not the link.
- A likely reason, not verified: round-robin inside a chiplet keeps each core on fewer columns of B under interleaved (one 16-column strip per core at 4×8) than under contiguous (two), so more of B stays in the core's 16 KB L1.

**Stock central dispatch is the slowest of the three,** by 1–5% against contiguous and 5–11% against interleaved. Per-core counters at 4×8 (`--perf=1`) show why:

- Every core runs exactly 8 CTAs per launch in all three builds; the per-core instruction counts are identical. Stock does not give any core more or less work.
- Busy time per core over the chain differs by 6% under stock (85,117 to 90,549 cycles), against 0.3% under contiguous (87,657 to 87,878) and interleaved (83,237 to 83,444).
- A launch ends when the slowest core finishes. The others wait, and that waiting is the 6.2% idle time.
- The average stock core is not slow: its mean busy time (86,715) is below contiguous's. The spread is what costs.
- Stock sends each CTA to the next lane with room, so the tiles a core gets follow no regular pattern. The average load latency per core ranges from 23.5 to 27.1 cycles, against 23.6–24.5 (contiguous) and 22.5–23.6 (interleaved). That uneven assignment is the likely source of the spread; it is not isolated further.
- Launch-buffer depth 1 changes nothing (92,470 cycles, 6.1% idle). Depth 4 helps a little (89,859 cycles, 4.2% idle).
- The link amplifies the effect. With it off, the spread is 1.4% and stock idles 0.86% (`c2_stock_discussion.md` §5).
- More CTAs per core remove the waiting but not the gap. At 64 CTAs per core (4×4, 128×128) every core still runs exactly the same number, the spread falls to 0.4% and idle time to 0.3%. Contiguous is still 1.4% faster than stock and interleaved 5.3% faster, because every stock core is slower, not because some wait.

**Checked since (2026-12-08): how much the stock numbers move with timing.** The link latency setting was moved by one, to old settings 19 and 21 (new 20 and 22). The static modes move smoothly, by 0.2–1.6% per step. Stock dispatch moves by up to 3.6% in either direction: at 4×8 it takes 89,210, 92,441 and 90,387 cycles at settings 19, 20 and 21, and idles 3.7%, 6.2% and 3.3% of core time.

- Stock is still the slowest of the three at every design point and setting.
- It is 0.9–2.1% behind contiguous and 5.0–9.3% behind interleaved, except at 4×8 with setting 20, where it is 5.0% and 10.7% behind. The "1–5%" and "5–11%" above take their upper ends from that one run.
- The mechanism above stands. Its size at 4×8 is about half of what setting 20 alone shows.

The runs and the table are in [chiplet_memory_discussion.md](chiplet_memory_discussion.md) §4.6.

At this scale the stock KMU is not dynamic in any useful sense. A core holds up to 4 CTAs it has been given (`c2_stock_discussion.md` §2), the KMU sees only buffer room, and so it equalizes CTA counts, not finish times.

## 5. Where the model falls short

1. **The parameters are not calibrated, and both need converting before use.**
   - 20 cycles and 32 B/cycle were placeholders.
   - Fixed 2026-12-08 (`1e27fdd`): the bandwidth setting is per chiplet and the latency setting is the cycles added, so presets need no conversion. A built link adds at least 1 cycle; a bandwidth-only link is rejected at compile time.
   - D8 puts the interface latency of real links under one cycle, so presets may be only a few cycles. One extra cycle is a large error there.
2. **Bandwidth sweeps will show nothing at this scale.** The link is under 1% used here and about 2% used at 4×8 with 64×64 matrices. Until the ratio of compute to link bandwidth is realistic (D8's per-core scaling, more cores per chiplet, larger GEMMs), latency is the only link parameter that matters.
3. **Write charging decides claim 2.** A rough estimate per launch at 16×16, ignoring credit returns:

   | Control message format (D3) | Control bytes | Share, writes charged a full block | Share, writes charged their real bytes (8 B + header, measured) |
   |---|---|---|---|
   | (a) Stock `kmu_req_t`, 98 B per CTA | 1,568 | 9.1% | 15.7% |
   | (b) 81 B descriptor per chiplet, then ~16 B per CTA | 418 | 2.6% | 4.7% |

   Which write rule is right depends on the link protocol assumed. Decide it explicitly, or report both.
4. **It inherits mode 1's shortfalls** (`c2_mode1_discussion.md` §5): the descriptor broadcast is free, detecting the end of a kernel is free, and the KMUs together dispatch C CTAs per cycle against the coordinator's 1.
5. **More cores per chiplet separate interleaved from stock.** Stock numbers its lanes cluster by cluster (`processor.cpp`), so with K cores per chiplet it starts by sending runs of K consecutive CTAs to each chiplet. Measured in §4.4: stock reads as many blocks as interleaved at 2×4, 3–9% fewer at 4×4 and 14–23% fewer at 4×8, so its link traffic stays much closer to interleaved than to contiguous. Its run time is 5–11% worse than interleaved.
6. **Every chiplet sees the same latency to the L3.** There is no NUMA effect, as noted in `c2_stock_discussion.md` §4.4, item 4. That holds for hub memory, which every run in this note uses. A per-chiplet memory model added on 2026-12-08 gives each chiplet its own memory, so distance depends on where a page lives ([chiplet_memory_discussion.md](chiplet_memory_discussion.md)).

## 6. What this means for the project

- **The coordinator's stock round-robin has interleaved-like link traffic without interleaved's run time.** It reads up to 23% fewer blocks than interleaved and is 5–11% slower (§4.4).
- **Judge D2 on cycles as well as bytes.** D2's "chunk, then rebalance" policy would bring a coordinator's link traffic down to contiguous levels; the 55% read gap at 4 chiplets is what is at stake there. §4.4 shows that fewer link reads did not bring fewer cycles in these runs.
- **Compare the coordinator against both static modes.** Contiguous has the least link traffic. Interleaved has the best run time once a chiplet has several cores. Which is the main baseline (D4) depends on the metric.
- **Sweep latency now.** Leave bandwidth until the per-core ratios are realistic. The setting is one below the latency modeled (§2.2).
- **Settle the write-charging rule before quoting a control/data split for claim 2.**
- **D4 is updated** with AMD's confirmation (§3) and the result in §4.4.

## Run logs

All logs are in `logs/sgemm_chain/` (git-ignored, so the commands reproduce them). Each run uses the command in §1 with `--clusters`, `--args` and `CONFIGS` set as below; "—" means the option is left out. `LINK` stands for `-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` (old meaning; on `1e27fdd` and later use `-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`).

| Log | `--clusters` | `--args` | `CONFIGS` |
|---|---|---|---|
| `c2_mode2_link.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=2` + `LINK` |
| `c2_mode2_lat20.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_LATENCY=20` |
| `c2_mode2_bw32.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_BW=32` |
| `c2_mode2_bw8.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=8` |
| `c2_stock_link.log` | 2 | — | `LINK` |
| `c4_mode1_link_n32.log` | 4 | `-n32` | `-DVX_CFG_CHIPLET_DISPATCH=1` + `LINK` |
| `c4_mode2_link_n32.log` | 4 | `-n32` | `-DVX_CFG_CHIPLET_DISPATCH=2` + `LINK` |
| `c2_stock_bwhuge.log` | 2 | — | `-DVX_CFG_DATA_LINK_BW=100000` |
| `c2_stock_lat1.log` | 2 | — | `-DVX_CFG_DATA_LINK_LATENCY=1` |

The runs in §4.4 also set `--cores` and the L2 size. `L2` stands for `-DVX_CFG_L2_SIZE=` 524288 at 2 chiplets and 262144 at 4, which holds total L2 at 1 MB.

| Log | `--clusters` | `--cores` | `--args` | `CONFIGS` |
|---|---|---|---|---|
| `c2x4_stock_link.log`, `c2x4_mode1_link.log`, `c2x4_mode2_link.log` | 2 | 4 | `-n32` | `L2` + `LINK`, with `-DVX_CFG_CHIPLET_DISPATCH=` unset, 1 or 2 |
| `c4x4_stock_link.log`, `c4x4_mode1_link.log`, `c4x4_mode2_link.log` | 4 | 4 | `-n64` | as above |
| `c4x8_stock_link.log`, `c4x8_mode1_link.log`, `c4x8_mode2_link.log` | 4 | 8 | `-n64` | as above |
| `c2x4_mode1.log`, `c2x4_mode2.log` | 2 | 4 | `-n32` | `L2`, with dispatch 1 or 2 |
| `c4x4_mode1.log`, `c4x4_mode2.log` | 4 | 4 | `-n64` | `L2`, with dispatch 1 or 2 |
| `c4x8_stock_link_D1.log`, `c4x8_stock_link_D4.log` | 4 | 8 | `-n64` | `L2` + `LINK` + `-DVX_CFG_KMU_LAUNCH_CREDITS=` 1 or 4 |
| `perf1_c4x8_*_link.log`, `perf4_c4x8_*_link.log`, `perf5_c4x8_*_link.log` | 4 | 8 | `-n64` | as the three `c4x8` link runs, with `--perf=1`, `4` or `5` added to the command |
| `perf1_c4x4_stock_link_n128.log`, `perf1_c4x4_mode1_link_n128.log`, `perf1_c4x4_mode2_link_n128.log` | 4 | 4 | `-n128` | as the three `c4x4` link runs, with `--perf=1` added. About 40 s of simulation each |

The stock runs with the link off are `scale_2x4.log`, `scale_4x4.log` and `scale_4x8.log` (`c2_stock_discussion.md` §5). `--perf` adds counters only; the cycle counts are unchanged.

## Sources

- AMD, "GPU partitioning", ROCm AMD SMI documentation, section "Workgroup scheduling in SPX vs CPX": <https://rocm.docs.amd.com/projects/amdsmi/en/develop/conceptual/partition.html>
- AMD, "AMD Instinct MI300X GPU Partitioning Overview", section "SPX": <https://instinct.docs.amd.com/projects/amdgpu-docs/en/develop/gpu-partitioning/mi300x/overview.html>
