# c2_mode1: local-view contiguous dispatch on 2 chiplets

Notes from reviewing the local-view dispatch runs, 2026-12-07. Vortex at `e1f7fe9` (branch `chiplet`). Paths are relative to `vortex/` unless they start with `logs/` or `docs/`. Companion to [c2_stock_discussion.md](c2_stock_discussion.md), which covers the stock configuration this one is compared against.

Revised later on 2026-12-07 after a cross-check against the code and further runs. The results here are for 1 core per chiplet. With 4 or 8 cores per chiplet, contiguous still sends the fewest reads across the dies but is slower than interleaved, and stock dispatch is slower than both ([c2_mode2_link_discussion.md](c2_mode2_link_discussion.md) §4.4). The summary, §4.1, §4.3 and §6 now say so.

**Revised 2026-12-08:** the data-link settings changed meaning (Vortex `1e27fdd`; [link_settings_discussion.md](link_settings_discussion.md)). The link runs here used old 20 / 32, which is new 21 / 64; the numbers are unchanged. A per-chiplet link setting now exists (`VX_CFG_SLOW_CHIPLET`). The contiguous split is now balanced, 2,2,2,3 for 9 CTAs on 4 chiplets ([rebalance_discussion.md](rebalance_discussion.md) §3); §4.2 and §5 item 3 describe the split before then. The end of a kernel is no longer free when `VX_CFG_KERNEL_BOUNDARY=1` ([kernel_boundary_discussion.md](kernel_boundary_discussion.md); §5 item 2).

`c2_mode1` is `sgemm_chain` on 2 clusters (chiplets) × 1 core with L2 and L3 on, the data link off, and `VX_CFG_CHIPLET_DISPATCH=1`. It is the project's local-view baseline in its contiguous form, which D4 recommends as the main baseline.

## Summary

- Each chiplet runs its own KMU and takes a fixed, contiguous share of the grid. No CTA messages cross between dies (§2).
- With free links it ties `c2_stock` (+0.07%). With a data link it is 0.7% faster and sends 20% fewer reads across the dies, because each chiplet reads only half of matrix A (§4.1). This is D2's locality prediction, already visible at 16×16.
- That run-time advantage holds at 1 core per chiplet only. With 4 or 8 cores per chiplet contiguous still sends the fewest reads, but interleaved finishes 4–7% sooner (`c2_mode2_link_discussion.md` §4.4).
- The 7% slowdown seen in `c2_mode2_link` is entirely the data link: stock dispatch with the same link takes exactly the same cycles and reads (§4.1).
- On a grid that does not divide evenly (9 CTAs on 4 chiplets), the split is 3,3,3,0, yet the run time matches stock dispatch (§4.2).
- **With equal-length CTAs, a static split needs exactly as many waves as a perfect global scheduler** (§4.3). Together with the locality result, this means that on uniform GEMMs with identical chiplets the coordinator can at best tie the local view (§6).
- Measured with several cores per chiplet and the data link on, the stock coordinator does not tie. It is 1–5% slower than contiguous and 5–11% slower than interleaved (§6).
- The model gives this baseline two things for free that a real local-view design would pay for: the kernel descriptor broadcast and detecting the end of a kernel (§5).

## 1. Configuration

```bash
./container.sh exec "cd vortex/build && CONFIGS='-DVX_CFG_CHIPLET_DISPATCH=1' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=2 --l2cache --l3cache"
```

Everything else matches `c2_stock`: 2 clusters × 1 core, 4 warps × 4 threads, 1 MB L2 per cluster (not D5's 512 KB; it makes no difference at 16×16), 2 MB shared L3, 16×16 matrices, chain of 3, 16 CTAs per kernel.

## 2. How it is implemented

Added in Vortex commit `0662e41`.

- **One KMU per chiplet.** With `CHIPLET_DISPATCH` ≠ 0 the simulator builds `NUM_CLUSTERS` KMUs, each with lanes only to its own cluster's cores (`sim/simx/processor.cpp:56`; lane and credit routing at `:103-108`).
- **No control link.** The control-link latency is forced to 0 in modes 1 and 2 (`processor.cpp:101`), because each KMU is on the same die as its cores. `VX_CFG_KMU_LINK_LATENCY` is silently ignored in these modes.
- **Kernel descriptor.** The host's KMU descriptor writes are copied to every KMU (`processor.cpp:584`), at zero cycles and zero bytes.
- **Who owns which CTAs.**
  - All KMUs start in the same cycle (`processor.cpp:379`).
  - Each walks the whole grid and skips the groups it does not own (`sim/simx/kmu/kmu.cpp:148-150`). The skipping happens inside one tick, so it costs no cycles.
  - A group is one `cluster_dim` cluster of CTAs, so a CTA cluster is never split across chiplets. `sgemm_chain` does not set `cluster_dim`, so each group is a single CTA.
  - The contiguous rule (`kmu.cpp:188-194`): chunk = ⌈G/C⌉ for G groups and C chiplets, and chiplet k owns the groups g with ⌊g / chunk⌋ = k.
- **Inside a chiplet.** Dispatch is the same as stock: round-robin over the chiplet's own cores, 2 launch credits each. The design is therefore dynamic inside each chiplet and static across chiplets. With 1 core per chiplet, the dynamic part does nothing.
- **What each chiplet computes.** The grid is walked x-first, and the kernel takes the column from `blockIdx.x` and the row from `blockIdx.y` (`tests/regression/sgemm_chain/kernel.cpp:10-11`). A contiguous share is therefore a horizontal band of C. Each chiplet reads only its band of A, plus all of B.
- **Kernel end.** Same as stock: the simulator polls every cluster and ends the launch when all are idle.
- **Output.** After each launch it prints `LAUNCH: dispatch=contiguous, ctas_per_chiplet=...` (`processor.cpp:444`).

## 3. Role in the project

- **The opponent for claim 3** ("a global view beats local views"), as the local-view row of the proposal's build table.
- **Physically, it models launch logic copied onto every compute die.** The host sends each die the kernel descriptor, each die takes a fixed share of the grid, and no CTA messages cross between dies.

## 4. Results

All runs passed. "Cycles" is the sum of the three `LAUNCH` wall-clock counts.

### 4.1 Two chiplets, with and without the data link

The link runs use `DATA_LINK_LATENCY=20` and `DATA_LINK_BW=32`. That is 21 cycles added each way, one more than the setting (`c2_mode2_link_discussion.md` §2.2), and 32 B/cycle per port, so 64 B/cycle per chiplet in each direction. In the new meaning (`1e27fdd`) the same link is `DATA_LINK_LATENCY=21`, `DATA_LINK_BW=64`.

| Run | Dispatch | Data link | Cycles | Reads across the link per launch | Writes per launch |
|---|---|---|---|---|---|
| `c2_stock` | central | off | 29,471 | — | — |
| `c2_mode1` | contiguous | off | 29,491 (+0.07%) | — | — |
| `c2_stock_link` | central | on | 31,499 | 80 | 128 |
| `c2_mode1_link` | contiguous | on | 31,288 (−0.7%) | 64 (−20%) | 128 |
| `c2_mode2_link` | interleaved | on | 31,499 | 80 | 128 |

- **Free links: a tie.** Both split the CTAs 8/8, the CTAs are identical, and nothing tells the two apart.
- **With the link, contiguous wins on locality.** It saves 16 block reads per launch, which is half of matrix A on each chiplet (8 blocks of 64 B each). Read-response bytes drop from 5,760 to 4,608 per launch.
  - Under stock dispatch each chiplet gets alternate column tiles. A row of B is 16 floats, which is one 64 B memory block, so both chiplets fetch all of B anyway, and all of A as well. That is 32 matrix blocks per chiplet.
  - Under contiguous dispatch each chiplet needs half of A and all of B: 24 matrix blocks.
  - Each chiplet also reads about 8 more blocks per launch under both policies, presumably instructions and kernel arguments.
- **Writes are the same** under every policy: 128 per launch, because the L2 is write-through (see `c2_stock_discussion.md` §4.4).
- **The `c2_mode2_link` slowdown is the link.** At 2 chiplets × 1 core, interleaved (g % 2) is the same assignment stock round-robin makes, so the two runs match exactly in cycles and reads. The whole 6.9% difference from `c2_stock` is the data link.
- **The order changes with several cores per chiplet.** At 2×4, 4×4 and 4×8 with the same link, contiguous still reads the fewest blocks, but interleaved is 4–7% faster and stock is the slowest (`c2_mode2_link_discussion.md` §4.4).

### 4.2 A grid that does not divide evenly

9 CTAs (`-n12`, a 3×3 grid) on 4 chiplets × 1 core, data link off:

| Run | CTAs per chiplet | Cycles | Core-idle cycles |
|---|---|---|---|
| `c4_stock_n12` | dynamic (one core gets 3) | 12,926 | 10,492 |
| `c4_mode1_n12` | 3,3,3,0 | 12,944 (+0.14%) | 12,976 (+24%) |

Rounding the chunk up leaves the last chiplet with nothing. D4's formula (chiplet k gets [k·G/C, (k+1)·G/C)) would give 2,2,2,3. The run time is the same either way, as §4.3 shows. Only the core-idle count differs.

### 4.3 Why static splits do not lose waves

Assume every CTA takes the same time.

- The busiest chiplet gets ⌈G/C⌉ CTAs. With dynamic dispatch inside the chiplet, its K cores finish them in ⌈⌈G/C⌉/K⌉ waves.
- For any real x and positive integer K, ⌈⌈x⌉/K⌉ = ⌈x/K⌉. So that is always ⌈G/(C·K)⌉, the number of waves an ideal global dispatcher needs over all C·K cores.
- The same holds for interleaved dispatch (g % C), since its busiest chiplet also gets ⌈G/C⌉ CTAs.

A static split can therefore lose only when CTAs take different times: a slower chiplet, memory contention, or a kernel whose CTAs do unequal work.

The stock KMU is not that ideal dispatcher. It ties each CTA to a core about 3 CTAs before it runs and never sees a CTA finish (`c2_stock_discussion.md` §2). At 4×8 with the data link on, per-core busy time differs by 6%, yet stock still gives every core exactly 8 CTAs (`c2_mode2_link_discussion.md` §4.4).

## 5. Where the model falls short

1. **The descriptor broadcast is free.** It is the only control traffic the proposal says this design sends. It is small, but it should be counted for claim 2 (D3).
2. **Detecting the end of a kernel is free.** The simulator sees every cluster at once. A real local-view design needs a barrier across chiplets, or a round trip to the host, before starting the next kernel. That is the coordinator's strongest advantage (D1), and today both builds get it for free.
3. **Rounding the chunk up has two side effects:**
   - The core-idle metric charges it 24% more than stock dispatch for an identical run time (§4.2). Report run time next to core-idle cycles.
   - In the slow-chiplet experiment, results will depend on which chiplet is slow, because the last chiplet gets fewer CTAs. Use D4's balanced split there, or test the slow chiplet both first and last.
4. **Dispatch bandwidth is not matched.** C KMUs issue up to C CTAs per cycle in total; the central KMU issues 1. That does not matter while a CTA runs for about 1,200 cycles. With many cores per chiplet and short CTAs it could, so either give the coordinator more launch beats per cycle or report it as a finding.
5. **Sweeping the control-link latency does nothing in this mode** (item 2 of §2), as intended. Sweep scripts should account for it.
6. **With 1 core per chiplet, dispatch inside a chiplet is trivial.** Several cores per chiplet are needed to model the real local-view design (see `c2_stock_discussion.md` §5).

## 6. What this means for claim 3

The wave result (§4.3) and the locality result (§4.1) point the same way: **on uniform GEMMs with identical chiplets, the coordinator can at best tie the local view, and will lose on data traffic to contiguous.**

Measured with 4 or 8 cores per chiplet and the data link on (`c2_mode2_link_discussion.md` §4.4), the stock coordinator with a free control link does not tie:

- It is 1–5% slower than contiguous and 5–11% slower than interleaved.
- It sends 22–60% more reads across the dies than contiguous, and up to 23% fewer than interleaved.
- Contiguous is not the faster static split there. Interleaved is, by 4–7%.

The proposal's imbalance cases (§4, "Experiments"):

| Case | Separates the builds? | Why |
|---|---|---|
| Grids that do not divide evenly across cores | No | §4.3: same number of waves |
| Chains that mix GEMM shapes | No | Each kernel finishes before the next starts, and each kernel on its own is uniform |
| One chiplet with a slower data link | Yes | CTAs run at different speeds on different chiplets |

The coordinator's real chances are:

- **CTAs whose run time varies,** from a slow chiplet, memory contention, or irregular kernels.
  - The stock policy responds only to large differences. A core is given 4 CTAs up front and one more each time it accepts one, so a slower core gets fewer only if it falls a whole CTA behind before the grid runs out. A 6% spread in per-core speed changed nothing in what each core was given (§4.3). To react sooner, the coordinator needs to see CTAs finish (D1's completion messages).
  - The slow-chiplet case has a setting since 2026-12-08: `VX_CFG_SLOW_CHIPLET` with its own link latency and bandwidth ([link_settings_discussion.md](link_settings_discussion.md) §6).
- **Kernel boundaries (D1).** These matter more now that the uneven-grid case no longer separates the builds.

## Run logs

All logs are in `logs/sgemm_chain/` (git-ignored, so the commands reproduce them). Each run uses the command in §1 with `--clusters`, `--args` and `CONFIGS` set as below; "—" means the option is left out.

| Log | `--clusters` | `--args` | `CONFIGS` |
|---|---|---|---|
| `c2_stock.log` | 2 | — | — |
| `c2_mode1.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=1` |
| `c2_stock_link.log` | 2 | — | `-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` |
| `c2_mode1_link.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` |
| `c2_mode2_link.log` | 2 | — | `-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` |
| `c4_stock_n12.log` | 4 | `-n12` | — |
| `c4_mode1_n12.log` | 4 | `-n12` | `-DVX_CFG_CHIPLET_DISPATCH=1` |
