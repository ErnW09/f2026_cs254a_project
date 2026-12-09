# Workloads beyond the GEMM chains

Notes from a survey of the tests that ship with Vortex, 2026-12-08, to find workloads worth running besides `sgemm_chain`, `sgemm_layers` and `sgemm_irregular`. Audited against the source the same day; §7 lists what the audit changed. Vortex is the `vortex/` checkout at `0ae5a8b`. **When this was written, nothing here had been run in SimX.** Launch counts, grid sizes and per-chiplet shares are worked out from the source; a few come from replaying an input or generator on the host, and those are marked. **Since run (2026-12-09):** `pathfinder`, `nw`, `lud`, `guassian`, `sgemm2` and `sgemm_tcu` across the dispatch modes ([workloads_char_discussion.md](workloads_char_discussion.md)), and a grouped GEMM built for claim 3 ([grouped_gemm_discussion.md](grouped_gemm_discussion.md)). Where the runs differ from what this note predicted, the text says so under **Measured**; §8 lists the changes. Paths are relative to `vortex/` unless they start with `docs/`, `scripts/`, `results/` or `/opt/`. This note answers the "more irregular kernels" item in [TODO.md](TODO.md) §5, and follows on from [sgemm_layers_discussion.md](sgemm_layers_discussion.md).

## Summary

- **None of the shipped tests tests the open part of claim 3.** That question is whether a coordinator beats the best static or compiled split when CTAs do unequal work. The imbalance in `spmv` and `guassian` changes steadily along the grid, and interleaved dispatch already balances that, as it does on `sgemm_irregular -o row`. Both imbalances are also known before the launch. `regression/bfs` reaches at most 100 nodes because of a bug in its graph generator. `opencl/bfs` has a data-driven imbalance, but it is small: on the levels that carry most of the work, the busiest chiplet is 2–10% above the mean (§1, §3.5, §3.6). Since then `grouped_gemm` was built to test it. A table that knows only its structure still balances it (`grouped_gemm_discussion.md` §5.4).
- **`pathfinder`, `nw` and `lud` separate the modes by placement and locality more than by fixed cost** (measured). Their CTAs are uniform within each launch, so they cannot separate the modes by balance.
  - The kernel boundary shows only on `pathfinder`, at 3.3% of the run; on `nw` and `lud` it is at most 0.07% and 0.41%.
  - Stock central dispatch packs small grids onto chiplet 0, which helps `pathfinder` and hurts `nw` and `lud`.
  - Per-chiplet memory with first touch speeds up `nw` and `lud` (§1, §3.1–§3.3).
- **`guassian` is the worst case for control traffic, not for dispatch rate** (measured).
  - Each step has 1,056 one-thread CTAs, most of them idle late in the run.
  - Its idlest launch still takes 9.5–14.5 cycles per CTA, so a central KMU's one CTA per cycle has 9–14 times headroom.
  - Control is up to 19% of link bytes under central dispatch (§3.4).
- **The OpenCL apps reach the KMU with one CTA per work-group.** POCL in the project image launches through `vx_enqueue_launch` and passes the work-group size as the CTA's block (§2). Their host binaries are already built in `vortex/build/tests/opencl`. No OpenCL app has been run in this project yet.
- **Most defaults are too small.** `lud -s 16` and `nw -n 32` give 10 and 3 launches. Suggested sizes are in the table in §3.
- **Three more tests check that the GEMM results are robust** (§4). `sgemm2` tiles through local memory. `sgemm_tcu` uses the tensor unit. `sgemv` and `softmax` could be added to `sgemm_layers` as stages.
- **Several suites are not useful here** (§5): legacy-shaped launches, `jacobi` as written, the correctness probes, graphics, Vulkan, ray tracing and MPI.

## 1. What makes a workload useful here

The workload's CTAs must be dispatched by the KMU with more than one CTA per core. A launch shaped as one CTA per core (the legacy shape, §2) gives the dispatch modes nothing to decide. Beyond that, a workload should have at least one of these properties:

1. **Many short, dependent launches.** Per-kernel fixed costs (dispatch, ramp-up, tail, the kernel boundary of D1) are a larger share of a short kernel. This bears on claim 1 and on [kernel_boundary_discussion.md](kernel_boundary_discussion.md).
2. **Grid sizes that change between launches**, including grids with fewer CTAs than the machine has cores or chiplets. `sgemm_layers` already changes its grid every launch, but its smallest grid is 16 CTAs. That is as many as a 4×4 build has cores, and more than the chiplet count (`sgemm_layers_discussion.md` §4.3).
   - **What small grids cannot show.** On uniform CTAs a balanced static split loses no waves (`sgemm_layers_discussion.md` §1). A chiplet with ⌈G/C⌉ CTAs on K cores needs ⌈⌈G/C⌉/K⌉ = ⌈G/(CK)⌉ waves, the same as a perfect global split. When G is below the chiplet count, every mode leaves chiplets idle, and no dispatcher can fill them.
   - **What they can show.** Small uniform grids separate the modes in three ways. Fixed cost per launch. Placement: which chiplets' L2s and data links the CTAs share. Locality: whether a CTA runs on the chiplet that holds what the previous launch wrote.
   - **Placement differs by mode.** Stock central dispatch (mode 0) resets its round-robin pointer at each launch (`sim/simx/kmu/kmu.cpp:113`). It gives each CTA to the next ready core in core order (`:264-287`), and cores are numbered chiplet by chiplet. So at 4×4 a grid of up to 4 CTAs runs entirely on chiplet 0, while modes 1 and 2 put each CTA on a different chiplet. **Measured:** the CTA trace confirms it, and shows contiguous dispatch filling a small grid from the last chiplet. The packing helps `pathfinder` (fewer link reads) and hurts `nw` and `lud` (`workloads_char_discussion.md` §6).
3. **CTAs that do unequal work within one launch**, in a pattern that neither static rule already balances and that a table cannot know in advance. This is the open part of claim 3. As TODO.md §6 records, uniform chains do not separate mode 3 from interleaved dispatch. With a known slow chiplet, a compiled table run by the local view (mode 4) matches or beats mode 3 (0.4–6.1% faster). Adaptivity has paid only where the imbalance came from run-time state: under first touch, mode 3 on a weighted base is fastest, by 0.4–0.7% at 4×4. Two conditions follow.
   - **The pattern must defeat both static rules.** Interleaved dispatch deals CTA groups round-robin, so it balances work that changes slowly from group to group in walk order. That is why it is within 0.1% of the fastest mode on `sgemm_irregular -o row`. Contiguous dispatch gives each chiplet whole rows of the grid, so it balances work that varies only within a row (`-o col`). Work that follows neither pattern defeats both, for example heavy CTAs scattered through the grid.
   - **The table must not already know it.** Imbalance set by the input is not, for that reason, unknown in advance. For a fixed input, a profile measures the imbalance as well as a formula predicts it. In `spmv` the host even holds every CTA's loop count before the launch. A fair test profiles one input and runs another, or takes its imbalance from run-time state. The structure alone can also be enough. When each group's work is split into CTAs of equal work, a split that spreads each group evenly over the chiplets balances any loads without knowing them (`grouped_gemm_discussion.md` §5.4). A test that defeats such a split needs CTAs whose work differs within a group, or groups with fewer CTAs than chiplets.
   - **The mapper itself.** No table has yet been built for `sgemm_irregular`. The mapper's `profile` policy assumes every CTA on a chiplet takes the same time (`scripts/map/mapper.py`, `choose_counts`), so a table for a ramp needs its counts worked out by hand (`counts`). `scripts/map/grouped_table.py` now writes tables from per-CTA work: heaviest-first (LPT) tables and load-blind N-tile tables.
4. **Memory behaviour unlike the naive GEMM.** This tests whether the link-traffic numbers (claim 2) and the first-touch placement of B hold beyond one kernel.

## 2. Which tests reach the KMU

- **Regression tests.**
  - Only `sgemm_v1` and `vecadd_v1` call the legacy `vx_start`; every other test calls `vx_enqueue_launch`.
  - `vx_start` becomes one launch with a grid of `num_cores` and a one-warp block (`sw/runtime/common/legacy_runtime.cpp:158`, `:181-186`). The kernel then splits its work by core id in software (`vx_spawn_threads`, `sw/kernel/src/vx_spawn.c`).
  - What matters is that shape, not the call: `sgemm2_v1`, `arith` and `basic` use `vx_enqueue_launch` with the same grid of `num_cores`. With every core idle, the KMU's round robin gives each core one CTA, so the dispatch mode has nothing to decide.
  - `probe` launches nothing. `raycast` launches from `tracer.cpp:252`. `multikernel` and the `gfx_*_kernel` tests chain launches from `main.cpp`.
- **OpenCL.**
  - POCL in the project image (`/opt/vortex-tools/pocl/lib/libpocl.so.2.14.0`) imports `vx_enqueue_launch` and not `vx_start`.
  - Its Vortex support files show how a work-group maps. The grid and block dimensions go to the dispatcher in `vx_launch_info_t` at `vx_enqueue_launch()`, and the kernel reads them back from the `VX_CSR_CTA_{GRID_DIM,BLOCK_DIM}_*` CSRs (`/opt/vortex-tools/pocl/share/pocl/vortex/kernel_args.h`). Local memory is per CTA (`kernel_main.c` there).
  - So each work-group is one CTA. A work-group of one item (`guassian`, `spmv`) is a CTA of one thread, which uses one lane of one warp. The kernels are compiled by POCL at run time.
- **Machine shape.** Every run uses 4 warps × 4 threads per core (`VX_config.toml:59-60`); the specs change only clusters and cores. For a 1-D grid, `vx_device_max_occupancy_grid` therefore gives blocks of 16 threads, and grids built with it do not depend on the core count.
- **To confirm on each app's first run,** set `VORTEX_CTA_TRACE=1` and count the CTAs each core admits.

## 3. Recommended workloads

| Workload | Launches | CTAs per launch | What varies | Main use | Suggested size |
|---|---|---|---|---|---|
| `regression/pathfinder` | n − 1 | 4 at `-n64` | Nothing; each launch is tiny | Claim 1 and D1: fixed-cost share; placement of a small grid | default `-n64` (63 launches) |
| `opencl/nw` | 2·bw − 1 | 1 → bw → 1 | Grid size | Placement and locality (measured: D1 barely shows) | `-n 256` (31 launches) |
| `opencl/lud` | 3 per step, + 1 | 1; (n − i)/4 − 1; ((n − i)/4 − 1)² | Grid size, shrinking | Placement and locality (measured: D1 barely shows) | `-s 64` (46 launches) |
| `opencl/guassian` | 2(n − 1) | n and n² | Which CTAs do work, in a fixed grid | Claim 2 (control share); measured: the dispatch rate does not bind | default `-q -s 32` (62 launches) |
| `opencl/spmv` | 1 | 1,152 | CTA work, falling along the grid | Claim 2; a real-data repeat of the row-ramp result | default `1138_bus` |
| `opencl/bfs` | 2 per level | 256 | Which CTAs do work, set by the graph | A weak claim 3 case (§3.6) | default `graph4k.txt` (16 launches) |

`regression/bfs` is left out of the table until its generator is fixed (§3.6).

### 3.1 `regression/pathfinder`

**What it does.** n − 1 dependent launches of a 3-point minimum over one row (`main.cpp:203`). `-n` sets both the rows and the columns. At `-n64` each launch is 4 CTAs of 16 threads; the grid is computed once (`:201`). Between launches the host reads the result back, then uploads the next wall row and the previous result (`:220`, `:234-246`).

**Why.** It has among the least work per launch of any test, so nearly all of its time is per-kernel fixed cost. That gives an upper bound for claim 1 and for D1's boundary costs, and it is cheaper to simulate than `sgemm_chain`. At 4×4 its 4 CTAs are fewer than the cores, so it also shows the placement difference of §1 item 2. Its CTAs are uniform, so it says nothing about imbalance.

**Measured.**
- Central dispatch is fastest, by 1.8–1.9% at 4×4 and 4×8. All four CTAs share chiplet 0's L2, and it reads 2.6 times fewer blocks across the links.
- The kernel boundary costs the local views 33 cycles per kernel (3.3% of the run) and mode 3 17 cycles (1.7%) (`workloads_char_discussion.md` §4, §6).

**Size.** The default `-n64`, which gives 63 launches.

**Caveat: the host gap.** Host work between launches takes zero simulated cycles: each launch is its own `run()` (proposal v2 §3). The run time is therefore the launches plus whatever D1's boundary model adds per kernel. As written, the test needs the host between every pair of launches under every mode. D1's default boundary chains launches on the device, which this test cannot do. Its host-round-trip option charges the round trip to the local view only, which is unfair here. Compare modes per launch (`results/launches.csv`), or state the boundary setting with the result.

### 3.2 `opencl/nw` (Rodinia, Needleman–Wunsch)

**What it does.** A wavefront over 16×16 blocks (`BLOCK_SIZE 16`), with `block_width = n/16` (`main.cc:219`); n must be a multiple of 16 (`:137`). The upper-left triangle makes launches of 1, 2, …, bw work-groups (`:242`); the lower-right makes bw − 1, …, 1 (`:250`). That is 2·bw − 1 dependent launches of uniform 16-item work-groups.

**Why.** At `-n 256` no launch has more than 16 CTAs, as many as a 4×4 build has cores. The first three and last three launches have fewer CTAs than there are chiplets. With uniform CTAs and at most one per core, every mode runs each launch in one wave, so the modes cannot differ in balance. They differ in three other ways:
- fixed cost per launch, a large share over 31 short launches;
- placement (§1 item 2);
- locality, since each diagonal of blocks reads the blocks the previous launch wrote.

That makes it a test of claim 1 and D1, and of whether placing small grids matters, most of all under per-chiplet memory.

**Measured: placement and locality matter; the boundary does not.**
- The kernel boundary is at most 0.07% of the run.
- Packing its 4-CTA launches onto chiplet 0 makes them 2.0–2.7% slower, and contiguous dispatch is fastest under hub memory.
- Under per-chiplet memory with first touch it is 3.5–5.7% faster than under hub memory, and central dispatch becomes its fastest mode, by 1.1%. Per-chiplet memory has four times the hub's DRAM bandwidth, a known bias (`workloads_char_discussion.md` §4, §6, §7).

**Size.** The default `-n 32 -p 10` gives bw = 2 and only 3 launches. `-n 256` gives bw = 16 and 31 launches, with a peak of 16 CTAs.

### 3.3 `opencl/lud` (Rodinia)

**What it does.** LU decomposition in blocks of 4 (`BLOCK_SIZE 4`, `main.cc:26`); n must be a multiple of 4. Each step `i` makes three dependent launches (loop at `main.cc:185`):
- a diagonal kernel with one work-group;
- a perimeter kernel with (n − i)/4 − 1 groups of 8;
- an internal kernel with ((n − i)/4 − 1)² groups of 4×4.

A final diagonal launch ends the run.

**Why.** It is a chain whose grids shrink, with three launches per step (a heavier fixed-cost test than `sgemm_chain`) and a one-CTA launch in every step. CTAs are uniform within each launch, so the argument of §3.2 applies. Above the core count a balanced static split loses no waves; below the chiplet count no mode can fill the idle chiplets. It adds two things to `nw`:
- **One run covers every grid size.** The internal grid starts above the core count (225 CTAs at `-s 64`) and shrinks quadratically through the core and chiplet counts.
- **A locality test.** Each step's kernels read the blocks the previous step wrote, which matters under per-chiplet memory.

**Measured: as for `nw`, placement and locality matter; the boundary does not.**
- The kernel boundary is at most 0.41% of the run.
- Packing its 4-CTA launches onto chiplet 0 makes them 6.1% slower. Contiguous dispatch is fastest, and mode 3 ties it at 4×8.
- Under per-chiplet memory with first touch it is 11.1–12.2% faster than under hub memory, and contiguous dispatch stays fastest (`workloads_char_discussion.md` §4, §6, §7).

**Size.**
- The default `-s 16` gives 3 steps: 10 launches, the largest grid 9 CTAs.
- `-s 64` gives 15 steps: 46 launches, with the internal grid going from 225 CTAs to 1.

### 3.4 `opencl/guassian` (Rodinia, Gaussian elimination)

**What it does.** For each step t from 0 to n − 2 (`main.cc:214`), two dependent launches with grids that never change. The local sizes are fixed at 1 and 1×1 (`:206-210`):
- `Fan1`: n work-groups of 1 item;
- `Fan2`: n × n work-groups of 1×1.

Only the leading ids do work (`kernel.cl`). In `Fan1` these are ids below n − 1 − t. In `Fan2` they are rows `get_global_id(0)` below n − 1 − t and columns `get_global_id(1)` below n − t. At n = 32 the working `Fan2` CTAs fall from 992 of 1,024 at t = 0 to 2 at t = 30. The rest return at once.

**Why.**
- **More CTAs per unit of work than any other workload here.** A run is 31 steps × 1,056 one-thread CTAs = 32,736 CTAs, most of them idle late in the run.
  - A central KMU (mode 0, and mode 3) issues one CTA per cycle, so it spends at least 1,024 cycles issuing each `Fan2`. The four local KMUs of modes 1 and 2 issue one each per cycle.
  - That makes it the hardest case for claim 1's dispatch rate. It is also the worst case for claim 2's control share of link bytes: an idle CTA costs control messages and moves no data.
- **The imbalance moves, but one static rule fits every launch.**
  - The KMU walks groups x fastest, and x is the row. Interleaved dispatch (group g to chiplet g % 4) therefore gives chiplet c the rows ≡ c (mod 4) of every column. The working corner splits within one row of even in every launch.
  - Contiguous dispatch gives chiplet k columns 8k to 8k + 7. Only columns below n − t work, so chiplet 3 has nothing to do from t = 8, chiplet 2 from t = 16 and chiplet 1 from t = 24.
  - So `guassian` repeats the row-ramp result (contiguous loses, interleaved does not). It does not test a coordinator against the best static split.
- **Idle CTAs are not free.** Each is still issued and admitted, and runs the kernel's prologue. That cost is the same under every mode and dilutes the imbalance.

**Measured: the dispatch rate does not bind; the control share is the worst of any workload.**
- The idlest `Fan2` takes 14.5 cycles per CTA at 4×4 and 9.5 at 4×8, and central dispatch is within 0.7% of the fastest mode.
- Contiguous dispatch loses 3.2–5.5%, as predicted.
- The last `Fan2`, with 2 working CTAs, still takes 74% as long as the first.
- Under central dispatch at 4×4, control is 19.0% / 6.3% / 4.1% of link bytes for formats (a) / (b) / (c) (`workloads_char_discussion.md` §5).

**Size.** The default `-q -s 32` gives 62 launches, each `Fan2` with 1,024 CTAs (`-q` only hides the printed solution).

### 3.5 `opencl/spmv` (Parboil, JDS format)

**What it does.** One work-item per matrix row, in JDS order (`spmv_jds_naive` in `kernel.cl`).
- Rows are sorted longest first (`convert_dataset.c:219`). Each is padded to the longest row of its 32-row slice (`:261`).
- So every item in a slice runs the same number of iterations, `sh_zcnt_int[ix/32]`. The count falls only at slice boundaries.
- There is one launch (`main.cc:311-313`) of `nzcnt_len × 32` work-items, in work-groups of 1 (`:283-284`). For `1138_bus` that is 1,152 one-thread CTAs; the last 14 are padding and do nothing.

**Input.**
- `1138_bus.mtx` stores 2,596 entries of a symmetric matrix. The reader mirrors them (`main.cc:208`, `convert_dataset.c:144-153`), so the kernel sees 4,054 nonzeros in 1,138 rows of 2 to 18 entries (mean 3.6).
- The 36 slice bounds are 18, 8, 7, 6, 6, 5, 5, 5, then 4 (×6), 3 (×11) and 2 (×11). These were computed from the file.
- The other matrix, `Dubcova3` (146,689 rows, 3.6 M nonzeros after mirroring), is far too large for SimX.

**Why.**
- **A real-data repeat of the row ramp, which interleaved dispatch already balances.**
  - Each slice is 32 consecutive CTAs, so interleaved dispatch gives every chiplet 8 CTAs of every slice: exactly equal loop counts.
  - Contiguous dispatch gives each chiplet 9 slices, with bound totals of 64, 32, 25 and 18, so chiplet 0 has 1.84 times the mean.
  - That is the shape of `sgemm_irregular -o row`. There contiguous dispatch was 47–49% slower than the fastest mode, and interleaved within 0.1% of it.
- **The imbalance is known before the launch.** The host computes `sh_zcnt_int` and passes it to the kernel, so a table could be built from it without a profile.
- **One-thread CTAs with little work.** Each CTA runs 2 to 18 iterations, so per-CTA fixed cost will flatten the 1.84 ratio. Like `guassian`, it is a case for claim 2's control share.

**Caveats.**
- It is one launch, so boundary costs play no part.
- Padding slots have column index −1 (`convert_dataset.c:333`). The kernel therefore reads `x_vec[-1]`, one float before the buffer, and multiplies it by 0. This is harmless unless the simulator faults on it.

### 3.6 BFS: `opencl/bfs`, and `regression/bfs` once fixed

**`opencl/bfs` (Rodinia).**
- **What it does.** BFS over `graph4k.txt` (4,096 nodes, 24,576 edges, source 0).
  - Each level makes two launches over all nodes, 256 work-groups of 16 (`main.cc:110-140`); only frontier nodes do work (`kernel.cl:24`, `:44`).
  - Each level ends with a blocking read of the "continue" flag, so it has the same host-gap caveat as §3.1.
  - Replaying the loop on the input gives 8 levels (16 launches), with frontiers of 1, 10, 60, 340, 1,456, 1,982, 245 and 2 nodes.
- **What its imbalance looks like.** The grid is fixed, and the working CTAs are wherever the frontier's node ids fall. That spread follows the graph's numbering, not a ramp, so it can defeat both static rules. In this graph it is small, from the same replay, counting each frontier node's edges plus one:
  - Levels 4 and 5 hold 85% of the work. On them the busiest chiplet has 1.04 and 1.04 times the mean under contiguous dispatch, and 1.10 and 1.02 under interleaved.
  - Level 3 (9% of the work) is at 1.05 and 1.11.
  - So a coordinator could win a few percent of those launches at most, close to the ±2% timing noise. It is a weak test of claim 3.
  - A graph whose ids cluster, or with skewed degrees, would make a stronger one. Its imbalance would still be fixed by the input, so a fair comparison against a table needs a second graph (`graph4096.txt` is the same file).
- **Caveat.** It prints `Passed!` on success (`main.cc:313`). `scripts/run_spec.sh` accepts only `PASSED` or `PASSED!` (`^PASSED!?$`), so it will mark a correct run FAILED. Check the log, or widen the pattern.

**`regression/bfs`: not usable as shipped.**
- **What it does.** One launch per BFS level (`main.cpp:262`), with one thread per frontier node in CTAs of 16 (`vx_device_max_occupancy_grid` on the frontier size). Between levels the host reads back `nextmask` and `cost`, compacts the next frontier, and uploads it along with `visit` and a cleared `nextmask`.
- **Every edge points to one of nodes 0–99.** The destination is `Comparator<int32_t>::generate() % num_nodes` (`main.cpp:148`), and `generate()` returns `rand() % 100` (`:32`).
  - The source is node 0 (`:245-248`), so whatever `-n` is, the search reaches at most 100 nodes, and no grid exceeds 7 CTAs.
  - The seed is fixed (`srand(50)`, `:188`), with no option to change it.
  - Replaying the generator on the host gives 10 levels at `-n1024`, with frontiers of 1, 4, 8, 20, 23, 20, 8, 4, 2 and 1 nodes. That is grids of 1 or 2 CTAs, 13 CTAs in all, and 91 nodes reached.
- **To use it:**
  - draw destinations with `rand() % num_nodes`;
  - for unequal CTAs, skew the degrees too, since uniform 0–5 averages out over 16 threads;
  - add a seed option, so a table can be profiled on one graph and run on another.

## 4. Robustness checks for the GEMM results

- **`regression/sgemm2`** stages tiles of A and B in local memory, with two barriers per tile (`kernel.cpp:37`, `:49`).
  - `-t` sets the block size (4, 8, 16 or 32; default 4). The default `-n16` is then 16 CTAs of 16 threads, too small.
  - Each element of a B tile is fetched once per CTA and shared through local memory, instead of by every thread that needs it through the caches.
  - The test is whether claim 2's link-byte totals, and the first-touch result that puts all of B on one chiplet (TODO.md §2, "likely, not proven"), hold for a tiled kernel.
  - **Measured:** they do. B lands on one chiplet, and the link bytes match `sgemm_chain`'s first launch to the byte (`workloads_char_discussion.md` §8).
- **`regression/sgemm_tcu`** runs the GEMM on the tensor unit. Each GEMM finishes much sooner, so per-kernel fixed costs become a larger share, which is the proposal's §1 argument taken further.
  - The unit is off in `VX_config.toml` (`VX_CFG_EXT_TCU_ENABLE = false`). The test's Makefile adds `-DVX_CFG_EXT_TCU_ENABLE` to `CONFIGS` itself (`sgemm_tcu/Makefile:4`), so the spec line needs nothing extra.
  - **Measured:** it runs and passes under the chiplet build at 4×4 with modes 0–2: one kernel of 128 CTAs. Its mode order flips with a one-cycle change of the link latency, so a single timing point says nothing (`workloads_char_discussion.md` §9).
- **`regression/sgemv` and `regression/softmax`** are each one launch, and could be added to `sgemm_layers` as stages. That would make a chain closer to a transformer layer: GEMV for decode, softmax between GEMMs.
  - `sgemv` is a batch-1 GEMV, one output row per thread. `-n` sets only the column count; the row count stays 1,024 (`main.cpp:21-22`, `:45-46`). The default `-n32` is a 1,024 × 32 matrix in 64 CTAs.
  - `softmax -n64` is a row-wise softmax over a 64 × 64 matrix, in 4 CTAs.

## 5. Left out, and why

- **Legacy-shaped launches** (`sgemm_v1`, `vecadd_v1`, `sgemm2_v1`, `arith`, `basic`): one CTA per core (§2).
- **`regression/jacobi`:** `iteration = 1` is hard-coded (`main.cpp:235`), so it is one launch unless edited.
- **Correctness probes** (`fence*`, `amo`, `vm_*`, `ldst_*`, `raw_order`, `flush_coherence` and others): these are already in the acceptance runs and are not performance workloads.
- **Uniform single launches** (`vecadd`, `relu`, `dropout`, `dotproduct`, `conv3`, `stencil3d`): these add nothing that `sgemm` and `vecadd` don't already cover.
- **`graphics`, `vulkan`, `raytracing`:** these exercise the fixed-function units (raster, texture, output merger, ray tracing) and their own pipelines, not CTA dispatch.
- **`mpi`** (several devices), and **`riscv`, `unittest`, `kernel`, `runtime`** (ISA, model and API tests). `hip` was not examined.
- **Other Rodinia and Parboil apps:** none has data-driven imbalance. At their default sizes most make one to six launches of uniform work: `hotspot` 4, `srad` 6, `kmeans` about 3, `backprop` 2, `dwt2d` 2, `streamcluster` 3. The exception is `cfd`. It makes 7 dependent launches per iteration, 14 at its default `-i 2`, each of only 2 CTAs, so it is an alternative to `pathfinder` for many tiny launches.

## 6. Running them

- **Spec lines.** `scripts/run_spec.sh` takes any app that `ci/blackbox.sh` knows, OpenCL included, in the usual format `<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>`. For example:
  ```
  nw256_4x4_d0   - nw          4 4 -n~256~-p~10 -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=0
  lud64_4x4_d3   - lud         4 4 -s~64       -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25
  spmv_4x4_d1    - spmv        4 4 -           -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1
  ```
- **`--args` replaces the Makefile's `OPTS`.** That is where the OpenCL apps keep their input paths (`$(SRC_DIR)/1138_bus.mtx`, `$(SRC_DIR)/graph4k.txt`). Use `-` to keep the defaults, or give absolute `/work/vortex/tests/opencl/...` paths.
- **On each app's first run,** set `VORTEX_CTA_TRACE=1` (`--env=` on `run_spec.sh`). Then confirm three things:
  - the log has one `LAUNCH: wall_cycles=` line per expected launch (modes 3 and 4 add a `LAUNCH: dispatch=` line per launch);
  - it has a `PASSED!` line (`Passed!` for `opencl/bfs`);
  - the CTA counts match §3.

  `guassian` at `-s 32` prints about 33,000 trace lines, so trace a smaller `-s` first. The counts can also be read without the trace, from mode 3's `LAUNCH: dispatch=` line.
- **Suggested order:**
  1. Done (2026-12-09): `pathfinder`, `nw`, `lud`, `guassian`, `sgemm2` and `sgemm_tcu`, in the `workloads_*` sets. All 161 runs pass.
  2. Next: `spmv`.
  3. Run `opencl/bfs` only after deciding whether a few percent of imbalance is worth measuring.
  4. Fix `regression/bfs` before running it.

## 7. Audit, 2026-12-08

The first version was checked claim by claim against the Vortex source, the POCL install in the project image, the project's scripts and the notes it cites. What changed:

- **Facts corrected.**
  - Only `sgemm_v1` and `vecadd_v1` call `vx_start`. `sgemm2_v1`, `arith` and `basic` reach the same one-CTA-per-core shape through `vx_enqueue_launch`. `multikernel`, `probe`, `raycast` and `gfx_*` do have a `main.cpp`.
  - POCL's work-group mapping is settled from its support files.
  - `1138_bus` is mirrored to 4,054 nonzeros, and the `spmv` launch is at `main.cc:312`.
  - `regression/bfs` reaches at most 100 nodes.
  - `opencl/bfs` prints `Passed!`.
  - `sgemv -n` sets only the columns.
  - `sgemm2` has two barriers per tile.
  - `sgemm_tcu` turns the tensor unit on itself.
  - `cfd` makes 14 launches.
  - Modes 3 and 4 print two `LAUNCH:` lines per launch.
- **Reasoning corrected.**
  - **An imbalance set by the input is not unknown in advance** (§1 item 3). The first version used that to argue that `spmv` and `bfs` were fairer tests of claim 3 than `sgemm_irregular`. The claim that "the mapper can fit a table to it in advance" was also untested; it is now stated as such.
  - **A static split of a small uniform grid leaves no chiplet idle that a dispatcher could fill** (§1 item 2). The first version said a central dispatcher had "the most room to help" on `lud` and that placement "decides the run" on `nw`. Stock central dispatch in fact packs a small grid onto chiplet 0. `lud` and `nw` are now claim 1 and D1 tests, not claim 3.
  - **Interleaved dispatch balances `spmv` exactly and `guassian` to within one row in every launch.** The first version said no single static split could fit every `guassian` launch.
  - **`opencl/bfs`'s imbalance is now computed** (§3.6) instead of left open; it is small.
- **Open question answered.** The host gap between launches costs zero simulated cycles (§3.1).

## 8. Results since, 2026-12-09

Six of the workloads were run ([workloads_char_discussion.md](workloads_char_discussion.md)), and a grouped GEMM was built for claim 3 ([grouped_gemm_discussion.md](grouped_gemm_discussion.md)). The **Measured** notes above give the numbers. Where the runs changed this note's reading:

- **Placement confirmed** (§1 item 2). Stock central dispatch packs small grids onto chiplet 0. It helps `pathfinder` and hurts `nw` and `lud`.
- **`nw` and `lud` turned out to be placement and locality tests, not D1 tests** (§3.2, §3.3). Only `pathfinder` shows the kernel boundary.
- **`guassian` is claim 2's worst case, not a dispatch-rate test** (§3.4). The central issue rate has 9–14 times headroom.
- **`sgemm2` and `sgemm_tcu` were run** (§4). B's placement and the link bytes do not change with tiling. `sgemm_tcu`'s single-point result is a timing artifact.
- **Claim 3 now has a test** (§1 item 3, Summary). On `grouped_gemm` the coordinators beat both static splits and a stale table at 4×4. A table from the right loads beats them, and a table that knows only the structure balances the chiplets as well.
