# Link settings: what the data-link settings mean, real write bytes, and a slow chiplet

Notes from fixing the data-link settings, 2026-12-08. Vortex at `1e27fdd` (branch `cs254a/link-fixes`, one commit on `chiplet` at `5c0e100`). Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md), whose §2.2 describes the link as it was, and [chiplet_memory_discussion.md](chiplet_memory_discussion.md).

Every run named here is preserved in `runs/link_repro`, `runs/link_slow` or `runs/link_misc` of the shared folder (to move to `results/runs/`; see "Reproducing the runs"). "Cycles" is the sum of the three `LAUNCH` wall-clock counts of `sgemm_chain`.

## Summary

- **The two settings now mean what their comments say.** `VX_CFG_DATA_LINK_LATENCY` is the cycles one crossing adds over the stock wiring. `VX_CFG_DATA_LINK_BW` is bytes per cycle per chiplet in each direction (§2).
- **Every earlier link result is the same hardware under a new label.** Old latency L is new L + 1; old bandwidth B per lane is new 2B per chiplet. The standard link, old 20 / 32, is new 21 / 64. 34 earlier runs were repeated under the new labels and all match line for line (§4).
- **A link with a bandwidth limit and no added latency cannot be built.** A built link adds at least 1 cycle. That combination is now a compile-time error instead of a silent extra cycle (§2).
- **A bandwidth that does not split evenly over a chiplet's ports gets an exact fractional share** per port (§2, §3).
- **Every write in these runs carries 8 bytes of data, and is charged 64.** The `DATALINK` lines now report the real bytes next to the charge. At 2 chiplets × 1 core, 16×16, link traffic is 15,616 B per launch charged and 8,448 B real (§5).
- **Counting writes by their real bytes raises the control share in claim 2's estimate by about 1.7–1.8×**: 9.1% to 15.7% for the stock CTA message, 2.6% to 4.7% for the descriptor format. With control bytes measured at 4×4 the factor is 1.52–1.59× (`engineering_decisions.md` D3). The data side is measured; the control side is still the estimate in `c2_mode2_link_discussion.md` §5 (§5).
- **A slow chiplet can be configured.** `VX_CFG_SLOW_CHIPLET` gives one chiplet its own link latency and bandwidth. It models a slower link, not slower compute (§6).
- **With chiplet 3's link at twice the latency (4×4, 64×64, hub memory), central dispatch moves from slowest to middle.** It takes 178,567 cycles, against 187,688 for contiguous and 171,425 for interleaved. From the write counts, it gave chiplet 3 188 CTAs and chiplet 0 196, against 192 each without the slow link (§6.3).
- **A quarter of the bandwidth on one chiplet changes run time by under 0.3%,** although that chiplet's bandwidth stalls rise about 8-fold. The link is still far from full at this scale (§6.3).

## 1. What was wrong

`c2_mode2_link_discussion.md` §2.2 and §5 item 1 described the link at `e1f7fe9`:

- **Latency.** A built lane added `VX_CFG_DATA_LINK_LATENCY` + 1 cycles per crossing. A message waited the setting in the lane and took one more cycle to leave it. Setting 20 cost 21 cycles. A link built with latency 0 and a bandwidth limit still cost 1 cycle (`c2_mode2_bw32` and `c2_stock_bwhuge`, 29,541 cycles against 29,471 for no link).
- **Bandwidth.** `VX_CFG_DATA_LINK_BW` applied to each lane. A chiplet has one lane per direction per L2 memory port, and every build so far has 2 ports per cluster (every `DATALINK` header in `results/runs` says `ports_per_cluster=2`). So setting 32 gave a chiplet 64 B/cycle each way.
- **Comments.** `bw_link.h` and `VX_config.toml` said the latency setting was the cycles added, and that 0 kept stock timing. That held only when no link was built.

## 2. The new meanings

| Setting | Default | Meaning |
|---|---|---|
| `VX_CFG_DATA_LINK_LATENCY` | 0 | Cycles one crossing adds each way over the stock wiring. With per-chiplet memory a remote access pays it `VX_CFG_MEM_REMOTE_HOPS` times each way, as before |
| `VX_CFG_DATA_LINK_BW` | 0 | Bytes per cycle per chiplet in each direction, split evenly over the chiplet's L2 memory ports. 0 is unlimited |
| `VX_CFG_DATA_LINK_HEADER` | 8 | Unchanged: bytes of command and address on every message |
| `VX_CFG_SLOW_CHIPLET` | -1 | The chiplet whose lanes take the two settings below; -1 is none (§6) |
| `VX_CFG_SLOW_CHIPLET_LINK_LATENCY` | 0 | As `VX_CFG_DATA_LINK_LATENCY`, for the slow chiplet's lanes only |
| `VX_CFG_SLOW_CHIPLET_LINK_BW` | 0 | As `VX_CFG_DATA_LINK_BW`, for the slow chiplet's lanes only |

- **Latency 0 and bandwidth 0 build no link.** That is stock wiring, as before.
- **A built link adds at least 1 cycle.** A lane is a simulation object, and a message leaves it at the earliest on the cycle after it arrives. A zero-cycle lane would need a same-cycle hand-off, whose result depends on the order objects tick. On the response path it would also cross into the cluster's execution domain, where same-cycle sends are not allowed. So a bandwidth limit needs latency ≥ 1, and setting bandwidth with latency 0 fails to compile (`sim/simx/constants.h:172`).
- **A bandwidth that does not divide by the port count is kept as an exact fraction.** At 2 ports, 63 B/cycle gives each port 31.5. Measured: 4×4 hub, central dispatch, 63 B/cycle takes 173,005 cycles against 173,002 at 64 (`x_bw63_hub_d0`). At 2 chiplets × 1 core, 16×16 with latency 21, 2 B/cycle takes 33,088 and 1 B/cycle (0.5 per port) 37,697 (`x_bw2_c2`, `x_bw1_c2`).
- **`VX_CFG_KMU_LINK_LATENCY` already meant the total cycles per crossing,** with 1 for stock Vortex. Its comment was right and is unchanged.

## 3. How it is built

All references are to `1e27fdd`.

- **The lane** (`sim/simx/bw_link.h`).
  - The constructor takes `latency`, `bytes_per_cycle` and `bw_share` (`:57-58`) and asserts latency ≥ 1 (`:68`).
  - A message leaves when `arrival + latency - 1 <= now` and is sent with a 1-cycle delay (`:100`). It reaches the far side exactly `latency` cycles later than it would through stock wiring. The release rule is the old one with `latency` in place of `setting + 1`. The lane's buffer is sized from the same value (`:60`), so its depth is unchanged.
  - **Bandwidth is a token bucket in units of 1 / `bw_share` bytes.** Each cycle earns `bytes_per_cycle` units, capped at one cycle's worth (`:92-97`). A message costs its bytes × `bw_share` (`:110`). The lane's rate is therefore `bytes_per_cycle / bw_share` bytes per cycle, exactly. When the setting divides evenly, every credit value is `bw_share` times the old one, so every decision is the same.
- **Building the lanes** (`sim/simx/processor.cpp`).
  - `bw_share` is `VX_CFG_L2_MEM_PORTS` (`:132`). Each lane takes the slow chiplet's settings or the global ones (`:133-138`).
  - A lane whose chiplet has no link gets empty paths (`:151`, `:162`) and is wired straight through. Under hub memory this is decided per lane (`:365-380`).
  - Lanes are created in the same order, with the same names, as before.
- **Per-chiplet memory** (`sim/simx/mem_home.h`). The router and the return side took a flag saying whether remote accesses cross a link. They now take a mask of the chiplets whose remote accesses do (`:94`, `:395`). A chiplet outside the mask sends its remote requests and gets its remote responses directly, as with the link off (`:198-200`, `:216`, `:430`). With every chiplet in the mask, or none, the behaviour is the old one.
- **Rejected at compile time** (`sim/simx/constants.h:172-182`, each checked by a failing build in `link_misc`):

  | Build | Message |
  |---|---|
  | `-DVX_CFG_DATA_LINK_BW=64` alone (`sa_lat0_bw64`) | a built data link adds at least one cycle per crossing: a bandwidth limit (VX_CFG_DATA_LINK_BW) needs VX_CFG_DATA_LINK_LATENCY >= 1 |
  | `VX_CFG_SLOW_CHIPLET=2` at 2 clusters (`sa_slow_oob`) | VX_CFG_SLOW_CHIPLET is a chiplet (cluster) index, or -1 for none |
  | slow chiplet with bandwidth only (`sa_slow_nolink`) | the slow chiplet always has a link, which adds at least one cycle per crossing: set VX_CFG_SLOW_CHIPLET_LINK_LATENCY >= 1 |
  | slow settings without `VX_CFG_SLOW_CHIPLET` (`sa_slow_unnamed`) | VX_CFG_SLOW_CHIPLET_LINK_* set without VX_CFG_SLOW_CHIPLET: name the slow chiplet |

- **Output.** Each `DATALINK: link=` line gains two fields at its end, `wr_real_bytes` and `amo_real_bytes` (§5). The header's `links=` counts the lanes that have a link, and a lane without one prints no line. With every lane linked, everything before the new fields is unchanged.

## 4. Old settings to new, and the reproduction

### 4.1 The mapping

For a run whose link was built (latency or bandwidth non-zero), at 2 L2 memory ports per chiplet:

| Old setting (as run) | New setting | Example |
|---|---|---|
| latency 0, bandwidth 0 (no link) | 0, 0 | `scale_4x4`, `*_nolink_*`, `c2_stock` |
| latency L ≥ 1, bandwidth 0 | L + 1, 0 | `c2_stock_lat1`: 1 → 2; `c2_mode2_lat20`: 20 → 21 |
| latency 0, bandwidth B | 1, 2B | `c2_mode2_bw32`: → 1 / 64; `c2_stock_bwhuge`: 100000 → 1 / 200000 |
| latency L, bandwidth B | L + 1, 2B | the standard link 20 / 32 → 21 / 64; `c2_mode2_bw8` 20 / 8 → 21 / 16; `central_sensitivity` 19 / 32 → 20 / 64 and 21 / 32 → 22 / 64 |

- The factor 2 is `VX_CFG_L2_MEM_PORTS`. A build with another port count needs B × ports.
- `VX_CFG_MEM_REMOTE_HOPS`, `VX_CFG_DATA_LINK_HEADER` and `VX_CFG_KMU_LINK_LATENCY` keep their meanings.
- In hardware terms the standard link is unchanged: 21 cycles per crossing and 64 B/cycle per chiplet each way.

### 4.2 Reproduction

Each earlier run was repeated on `1e27fdd` with its link flags mapped as above and everything else as first run. The runs were compared on every `LAUNCH`, `DATALINK`, `MEMHOME`, `PERF` and `PASSED!` line, in order, after removing the two new fields. All 34 match.

| Run (preserved as) | Reference | Old link | New link | Reference cycles | Measured |
|---|---|---|---|---|---|
| `sgemm -n16`, 2 clusters (`r1_sgemm_c2`) | `tiefix/cl_hub_sgemm_c2` | off | off | 9,887 (PERF 9,884 cycles, 7,520 instructions) | same |
| chain, 2 clusters (`r2_chain_c2`) | `tiefix/cl_hub_chain_c2` | off | off | 29,471 | 29,471 |
| chain, 2 clusters (`r3_chain_c2_link`) | `tiefix/cl_hub_chain_c2_link` | 20 / 32 | 21 / 64 | 31,499 | 31,499 |
| `c2_mode2_bw8` (`m_c2_mode2_bw8`) | `sgemm_chain/c2_mode2_bw8` | 20 / 8 | 21 / 16 | 31,577 | 31,577 |
| `c2_stock_lat1` (`m_c2_stock_lat1`) | `sgemm_chain/c2_stock_lat1` | 1 / 0 | 2 / 0 | 29,623 | 29,623 |
| `c2_stock_bwhuge` (`m_c2_stock_bwhuge`) | `sgemm_chain/c2_stock_bwhuge` | 0 / 100000 | 1 / 200000 | 29,541 | 29,541 |
| `c2_mode2_bw32` (`m_c2_mode2_bw32`) | `sgemm_chain/c2_mode2_bw32` | 0 / 32 | 1 / 64 | 29,541 | 29,541 |
| 2×4, 32×32, hub, dispatch 0 / 1 / 2 (`r4_*`) | `chiplet_memory/c2x4_n32_hub_d*` | 20 / 32 | 21 / 64 | 50,859 / 50,230 / 48,409 | same |
| 4×4, 64×64, hub (`r5_*`) | `chiplet_memory/c4x4_n64_hub_d*` | 20 / 32 | 21 / 64 | 173,002 / 170,318 / 158,527 | same |
| 4×8, 64×64, hub (`r6_*`) | `chiplet_memory/c4x8_n64_hub_d*` | 20 / 32 | 21 / 64 | 92,441 / 88,002 / 83,493 | same |
| 4×4, 64×64, link off (`r7_*`) | `sgemm_chain/scale_4x4`, `c4x4_mode1`, `c4x4_mode2` | off | off | 153,339 / 154,016 / 149,879 | same |
| 4×4, interleaved pages (`r8_c4x4_pc_il_*`) | `chiplet_memory/c4x4_n64_pc_il_d*` | 20 / 32 | 21 / 64 | 189,974 / 174,738 / 166,830 | same |
| 4×4, first touch (`r8_c4x4_pc_ft_*`) | `chiplet_memory/c4x4_n64_pc_ft_d*` | 20 / 32 | 21 / 64 | 186,224 / 181,844 / 170,173 | same |
| 4×4, first touch, 1 hop (`m_c4x4_pc_ft_h1_*`) | `chiplet_memory/c4x4_n64_pc_ft_h1_d*` | 20 / 32 | 21 / 64 | 166,246 / 167,224 / 156,502 | same |
| 4×8 hub, old setting 19 (`m_c4x8_hub_l19_*`) | `central_sensitivity/c4x8_n64_hub_l19_d*` | 19 / 32 | 20 / 64 | 89,210 / 87,591 / 83,268 | same |
| 4×8 hub, old setting 21 (`m_c4x8_hub_l21_*`) | `central_sensitivity/c4x8_n64_hub_l21_d*` | 21 / 32 | 22 / 64 | 90,387 / 88,511 / 84,202 | same |

- The mapping holds for every kind of old setting: latency only, bandwidth only, both, 1 and 2 hops, hub and per-chiplet memory. It held in every case tried.
- **Not repeated:** the other `central_sensitivity` design points, the 2×4 and 4×8 per-chiplet runs, the 1-hop runs at 2×4 and 4×8, `c2_mode2_lat20`, the `--perf` runs, and the sets `chiplet_memory_seeds`, `cold_start_*`, `chiplet_memory_large` and `chiplet_memory_code_remote`. They use the same settings, so the mapping should carry over, but they were not run.

## 5. Real write bytes

### 5.1 What is counted

- A request's real size is its header plus the number of bytes its byte mask enables (`processor.cpp:49`). For reads and other requests it equals the charge; a response's real size equals its charge.
- Each `DATALINK: link=` line ends with `wr_real_bytes=` (writes) and `amo_real_bytes=` (atomics), summed per lane over the launch. Atomics carry their operand width in the byte mask, so they are counted the same way.
- The bandwidth model still charges the full block. Only the counters change.
- For example, the first lane of `r3_chain_c2_link`, first launch: `req_wr=32/2304 ... wr_real_bytes=512`. That is 32 writes, charged 72 B each and really 16 B each: 8 B of header and 8 B of data.

### 5.2 Measured

In every link run preserved here, each write enables exactly 8 bytes. No run had atomics on the link. Why the mask covers 8 bytes and not one 4-byte word was not traced.

| Run | Writes on the link | Link bytes charged | Link bytes, writes at real size | Write share, charged | Write share, real |
|---|---|---|---|---|---|
| 2×1, 16×16 (`r3_chain_c2_link`), per launch | 128 | 15,616 | 8,448 | 59.0% | 24.2% |
| 2×4, 32×32, central (`r4_c2x4_hub_d0`), chain | 1,536 | 175,872 | 89,856 | 62.9% | 27.4% |
| 4×4, 64×64, central (`r5_c4x4_hub_d0`), chain | 6,144 | 910,848 | 566,784 | 48.6% | 17.3% |
| 4×8, 64×64, central (`r6_c4x8_hub_d0`), chain | 6,144 | 849,408 | 505,344 | 52.1% | 19.5% |
| 4×4 first touch, central (`r8_c4x4_pc_ft_d0`), chain | 4,320 | 647,120 | 405,200 | 48.1% | 17.1% |

- The 2×1 row matches `c2_mode2_link_discussion.md` §4.2: 15,616 B per launch, of which writes are 9,216. At real size the writes are 2,048 B: 128 × 16, the 1 KB of C plus headers.
- 8 B per write × 2,048 writes per launch is the 16 KB of C at 64×64. The writes carry the output matrix once, with nothing duplicated.
- Under contiguous dispatch with per-chiplet memory, no write crosses the link (`r8_c4x4_pc_*_d1`: 0 writes), as before.

### 5.3 What it does to claim 2's split

`c2_mode2_link_discussion.md` §5 item 3 estimated the control bytes per launch at 2×1, 16×16, for two message formats, and gave both write rules. With the data side now measured (15,616 B charged, 8,448 B real):

| Control message format (D3) | Control bytes per launch (estimate) | Control share, writes charged a full block | Control share, writes at real size |
|---|---|---|---|
| (a) Stock `kmu_req_t`, 98 B per CTA | 1,568 | 9.1% | 15.7% |
| (b) 81 B descriptor per chiplet, then ~16 B per CTA | 418 | 2.6% | 4.7% |

- The earlier column for real bytes assumed "~8 B + header" per write. That assumption is now measured, and the shares are unchanged.
- The control bytes are still the estimate, not a measurement.
- A single run now reports both write rules. The rule itself is still a decision about which link protocol to assume.

## 6. The slow chiplet

### 6.1 What it models

- **A slower link from one chiplet.** Chiplet `VX_CFG_SLOW_CHIPLET`'s lanes use `VX_CFG_SLOW_CHIPLET_LINK_LATENCY` and `VX_CFG_SLOW_CHIPLET_LINK_BW`, with the meanings in §2. Both replace the global values; neither adds to them.
- **Its link is built even when the global link is off,** so it needs latency ≥ 1. Then it is the only chiplet whose traffic pays a link.
- **Hub memory:** the slow settings apply to the chiplet's lanes to the L3, requests and responses.
- **Per-chiplet memory:** they apply to the slow chiplet's own remote paths: the requests it sends to pages homed elsewhere, and the responses it gets back.
- **Remote paths are private to the requester** (`chiplet_memory_discussion.md` §5 item 5). So other chiplets' accesses to pages homed on the slow chiplet are not slowed; they use their own paths.
- **Not modelled:**
  - slower compute or a slower clock on that chiplet;
  - more than one slow chiplet;
  - a slow control link to that chiplet (`VX_CFG_KMU_LINK_LATENCY` is the same for every core);
  - a slower link into a chiplet's memory for others.

### 6.2 Checks

- **Slow settings equal to the global ones give the baseline exactly.**
  - Chiplet 3 at 21 / 64, global 21 / 64, gives 173,002 under hub memory with central dispatch (`x_same_hub_d0`). That equals `r5_c4x4_hub_d0` in every line.
  - Under first touch it gives 186,224 (`x_same_pc_ft_d0`), equal to `r8_c4x4_pc_ft_d0`.
- **Only the slow chiplet linked, global link off,** contiguous dispatch:
  - Under hub memory (`x_nolink_slow3_hub_d1`): 169,562 cycles, against 154,016 with no link (`r7_c4x4_nolink_d1`) and 170,318 with every chiplet linked (`r5_c4x4_hub_d1`). The `DATALINK` header says `links=2`, and only chiplet 3's two lanes print a line (`link=6`, `link=7`).
  - Under first touch (`x_nolink_slow3_pc_ft_d1`): 181,815, against 156,849 with no link (`chiplet_memory/c4x4_n64_pc_ft_nolink_d1`) and 181,844 with every chiplet linked (`r8_c4x4_pc_ft_d1`).
  - With every chiplet doing equal work, the launch waits for the one that pays the link.

### 6.3 Smoke results

4 chiplets × 4 cores, 64×64, hub memory, global link 21 / 64, chiplet 3 slow unless stated. Idle is the share of core time idle, over all 16 cores. The link columns are chiplet 3's, summed over its two lanes and the chain. Without a slow chiplet, chiplet 3's bandwidth stalls are 1,701 / 1,696 / 1,199 under the three dispatch modes (`r5_*`).

| Run | Dispatch | Cycles per launch | Cycles | vs no slow chiplet | Idle | Chiplet 3: reads / writes / link bytes / bandwidth stalls |
|---|---|---|---|---|---|---|
| No slow chiplet (`r5_c4x4_hub_d0`) | central | 57,809 / 57,642 / 57,551 | 173,002 | — | 1.54% | 1,432 / 1,536 / 225,152 / 1,701 |
| No slow chiplet (`r5_c4x4_hub_d1`) | contiguous | 57,347 / 56,526 / 56,445 | 170,318 | — | 0.16% | 984 / 1,536 / 189,312 / 1,696 |
| No slow chiplet (`r5_c4x4_hub_d2`) | interleaved | 53,373 / 52,904 / 52,250 | 158,527 | — | 0.06% | 1,560 / 1,536 / 235,392 / 1,199 |
| Latency 42 (`s3_lat42_d0`) | central | 60,898 / 60,143 / 57,526 | 178,567 | +3.2% | 3.69% | 1,160 / 1,504 / 201,088 / 1,654 |
| Latency 42 (`s3_lat42_d1`) | contiguous | 62,612 / 62,611 / 62,465 | 187,688 | +10.2% | 7.03% | 984 / 1,536 / 189,312 / 1,690 |
| Latency 42 (`s3_lat42_d2`) | interleaved | 57,390 / 57,059 / 56,976 | 171,425 | +8.1% | 5.64% | 1,560 / 1,536 / 235,392 / 1,257 |
| Bandwidth 16 (`s3_bw16_d0`) | central | 57,818 / 57,517 / 57,584 | 172,919 | −0.05% | 0.66% | 1,560 / 1,536 / 235,392 / 14,097 |
| Bandwidth 16 (`s3_bw16_d1`) | contiguous | 57,386 / 56,630 / 56,685 | 170,701 | +0.2% | 0.35% | 984 / 1,536 / 189,312 / 13,377 |
| Bandwidth 16 (`s3_bw16_d2`) | interleaved | 52,891 / 52,624 / 52,584 | 158,099 | −0.3% | 0.17% | 1,560 / 1,536 / 235,392 / 13,258 |
| Chiplet 0 at latency 42 (`s0_lat42_d1`) | contiguous | 62,480 / 62,585 / 62,430 | 187,495 | +10.1% | 6.95% | chiplet 0: 984 / 1,536 / 189,312 / 1,687 |

- **Twice the latency on one chiplet.** The static splits give it the same work as the others, and every launch waits for it.
  - Contiguous loses 10.2% and interleaved 8.1%, and they idle 7.0% and 5.6% of core time.
  - Central dispatch loses 3.2% and idles 3.7%.
  - It hands chiplet 3 fewer CTAs. Each CTA sends 8 writes here (1,536 writes for 192 CTAs per chiplet over the chain under the static splits), so the write counts give 188 CTAs for chiplet 3, 196 for chiplet 0 and 192 for chiplets 1 and 2. Central dispatch does not print CTAs per chiplet; these counts are inferred.
- **The order changes.** Without a slow chiplet, central dispatch is the slowest of the three. With one, it is 4.9% faster than contiguous and 4.2% slower than interleaved.
  - This is one timing point. A one-cycle change of the link latency moves central-dispatch numbers by up to 3.6% (`chiplet_memory_discussion.md` §4.6), so the margins are not settled.
- **Which chiplet is slow does not matter under contiguous dispatch:** 187,495 with chiplet 0 slow against 187,688 with chiplet 3.
- **A quarter of the bandwidth on one chiplet** (16 against 64 B/cycle) moves cycles by −0.3% to +0.2%, although chiplet 3's bandwidth stalls rise from about 1,200–1,700 to about 13,300–14,100.
  - Chiplet 3 moves at most 235,392 B over 158,000–173,000 cycles, under 1.5 B/cycle in both directions together, against 16 B/cycle each way. The stalls come from bursts of write-through writes, which no core waits on (`c2_mode2_link_discussion.md` §4.1).

**Per-chiplet memory, first touch, central dispatch, chiplet 3 at latency 42** (`s3_pc_ft_lat42_d0`):

| | Cycles per launch | Cycles | Idle | Pages homed on chiplets 0–3 | Writes from chiplets 0–3 |
|---|---|---|---|---|---|
| No slow chiplet (`r8_c4x4_pc_ft_d0`) | 62,914 / 61,652 / 61,658 | 186,224 | 2.17% | 14 / 0 / 2 / 0 | 1,824 / 1,440 / 1,376 / 1,504 |
| Chiplet 3 at latency 42 | 71,163 / 68,893 / 69,077 | 209,133 (+12.3%) | 8.08% | 16 / 0 / 0 / 0 | 1,824 / 1,504 / 1,568 / 1,248 |

- Chiplet 0 holds every page, so every access from chiplets 1–3 is remote. Chiplet 3 pays 42 cycles per hop, 168 per round trip at 2 hops, where the others pay 84.
- From the write counts (8 per CTA), central dispatch gives chiplet 3 156 CTAs, against 188 without the slow link, and still loses 12.3%.

## 7. Where the model falls short

1. **No link below one cycle.** A built link adds at least 1 cycle per crossing. D8 puts real interface latencies under 1 cycle at SimX's 400 MHz, so a preset's latency rounds up to 1 at least. A bandwidth-only link, with no added latency, cannot be configured.
2. **Bandwidth timing charges full blocks.** The real bytes are counted, not used for timing. A link that sends only enabled bytes would be lighter loaded than the model.
3. **Why each write carries 8 bytes was not traced.** Every write in these runs enables 8 bytes. A kernel with other store widths may differ.
4. **One slow chiplet, and a slow link only.** Its compute and its control link run at the same speed as the others'. Under per-chiplet memory, other chiplets reach pages homed on it at full speed, because remote paths are private to the requester.
5. **The port split is fixed.** A chiplet's bandwidth is split evenly over its L2 memory ports, so one busy port cannot borrow from an idle one.
6. **Bandwidth still does not bind at this scale.** Even a quarter of the standard bandwidth on one chiplet changes run time by under 0.3%. The bandwidth axis needs D8's per-core scaling or larger problems before it shows.
7. **Not run:** a slow chiplet under interleaved pages, at 2×4 or 4×8, at 128×128, with 1 hop, or with chiplet 0 slow under first touch. In `s3_pc_ft_lat42_d0`, chiplet 0 sends no remote traffic, so making it slow may change nothing there.
8. **Inherited:** fence messages are counted as link reads under per-chiplet memory (`chiplet_memory_discussion.md` §5 item 3). The `DATALINK` lines print in whatever number base the program left the output in; this commit does not change that.

## 8. What this means for the project

- **Every link result so far stands.** Only its label changes. Relabel with §4.1: the standard link is new 21 / 64, and the sensitivity points are 20 and 22.
- **Presets can be written in the units D8 uses:** cycles added per crossing, and bytes per cycle per chiplet. Divide by nothing and subtract nothing. The minimum built latency is 1.
- **Quote claim 2 with real write bytes, or with both rules.** Real bytes nearly halve the data side at 16×16, and the control share rises by about 1.7–1.8× there and 1.5–1.6× at 4×4 (§5.3). Measure the control side on the same runs once the control-link counters exist.
- **The slow chiplet is the imbalance case claim 3 needs, and it needed no workload change.** The first point favours the central coordinator over contiguous dispatch, but not over interleaved. The next step is a sweep of the slow latency (for example 21, 32, 42, 63) at 4×4 and 4×8, with more than one timing point per setting because of the central-dispatch noise.
- **Use latency, not bandwidth, for the slow chiplet at this scale** (§6.3).

## Reproducing the runs

The runs were made by hand with a small list runner, not with `scripts/sgemm_sweep.sh`. The 2×1 runs need the exact blackbox options of the runs they repeat, and the sweep script always passes `--args` and sets the L2 size. Each list line is `label|blackbox options|CONFIGS`. From the project folder:

```bash
T=<set>/tools
bash $T/run_list.sh build $T/listA.txt logs/link/repro      # runs each line in <agent-link worktree>/build
python3 $T/compare.py logs/link/repro                       # line-by-line check against results/runs
python3 $T/slow_summary.py logs/link/slow/*.log             # per-launch cycles, idle, per-chiplet link counters
```

`run_list.sh` runs in the build directory of the worktree that made these runs (`vortex/.claude/worktrees/d1-d2-quirks/.claude/worktrees/agent-link/<build>`); edit its first line for another. It must not run twice at once in one build directory. Commands for a single run: `CONFIGS='<flags>' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64` from the build directory.

| Set | Lists in `tools/` | What it is |
|---|---|---|
| `link_repro` | `listA.txt`, `listB.txt`, `listC.txt` | The 34 earlier runs repeated under the new labels (§4.2). Label prefixes: `r1`–`r8` are the reference runs, `m_` the other mapped runs |
| `link_slow` | `listS.txt` | The slow-chiplet runs and checks (§6): `s3_*` chiplet 3 slow, `s0_*` chiplet 0 slow, `x_same_*` slow settings equal to the global ones, `x_nolink_*` only the slow chiplet linked |
| `link_misc` | `listS.txt` (the `x_bw*` lines), `listX.txt` | Uneven bandwidth splits (`x_bw63_hub_d0`, `x_bw2_c2`, `x_bw1_c2`) and the four builds that must fail (`sa_*`; §3) |

All three sets use the new meaning (`LINK_MEANING` holds `new`). Raw logs are in `logs/agents/agent-link/{repro,slow,sa}/` of the project folder.
