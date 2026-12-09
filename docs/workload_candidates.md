# Workloads beyond the GEMM chains

Notes from a survey of the tests that ship with Vortex, 2026-12-08, to find workloads worth running besides `sgemm_chain`, `sgemm_layers` and `sgemm_irregular`. Vortex is the `vortex/` checkout at `0ae5a8b`. **Nothing here has been run.** The sizes are suggestions worked out from the source, not measured run times. Paths are relative to `vortex/` unless they start with `docs/`, `scripts/` or `results/`. This note answers the "more irregular kernels" item in [TODO.md](TODO.md) §5, and follows on from [sgemm_layers_discussion.md](sgemm_layers_discussion.md).

## Summary

- **Six workloads are worth running.** Four are OpenCL apps from Rodinia and Parboil: `spmv`, `lud`, `nw` and `guassian` (the folder is spelled that way). Two are regression tests: `bfs` and `pathfinder` (§3).
- **The OpenCL apps exercise the dispatch modes.** POCL in the project image launches through `vx_enqueue_launch`, so each work-group is a KMU CTA. Their host binaries are already built in `vortex/build/tests/opencl`. No OpenCL app has been run in this project yet (§2).
- **What they add.** Imbalance set by the input data rather than by a formula (`spmv`, `bfs`). Grid sizes that change from launch to launch, often below the chiplet count (`lud`, `nw`). A fixed grid whose useful CTAs move with every launch (`guassian`). Launches that are almost pure fixed cost (`pathfinder`).
- **Most defaults are too small.** `lud -s 16` and `nw -n 32` give 10 and 3 launches. Suggested sizes are in the table in §3.
- **Three more tests check that the GEMM results are robust** (§4). `sgemm2` tiles through local memory. `sgemm_tcu` uses the tensor unit. `sgemv` and `softmax` could be added to `sgemm_layers` as stages.
- **Several suites are not useful here** (§5): the `*_v1` tests, `jacobi` as written, the correctness probes, graphics, Vulkan, ray tracing and MPI.

## 1. What makes a workload useful here

The workload's CTAs must be dispatched by the KMU; otherwise the dispatch modes have nothing to decide. Beyond that, it should have at least one of these properties:

1. **Many short, dependent launches.** Per-kernel fixed costs (dispatch, ramp-up, tail, the kernel boundary of D1) are a larger share of a short kernel. This bears on claim 1 and on [kernel_boundary_discussion.md](kernel_boundary_discussion.md).
2. **Grid sizes that change between launches**, including grids with fewer CTAs than the machine has cores or chiplets. A fixed split of a small grid can leave whole chiplets idle. `sgemm_layers` has this only in its 16-CTA layers (wave quantization, `sgemm_layers_discussion.md` §4.3).
3. **CTAs that do unequal work within one launch, decided by the input data.** This is the open part of claim 3. As TODO.md §6 records, uniform chains do not separate mode 3 from interleaved dispatch. With a known slow chiplet, a compiled table run by the local view (mode 4) matches mode 3. Adaptivity helped only where the imbalance came from run-time state. `sgemm_irregular` has unequal CTAs, but their work follows a formula, so the mapper can fit a table to it in advance. A workload whose imbalance comes from its input is a fairer test of whether a central coordinator pays for itself.
4. **Memory behaviour unlike the naive GEMM.** This tests whether the link-traffic numbers (claim 2) and the first-touch placement of B hold beyond one kernel.

## 2. Which tests reach the KMU

- **Regression tests:** every one whose host code was checked launches through `vx_enqueue_launch`, except the `*_v1` variants. (`multikernel`, `probe`, `raycast` and the `gfx_*_kernel` tests were not checked, because their host code is not in `main.cpp`.) Those call the legacy `vx_start`, which `sw/runtime/common/legacy_runtime.cpp:158` turns into one launch with a grid of `num_cores`. Each core gets exactly one CTA and the kernel loops over its work in software, so the dispatch mode makes no difference.
- **OpenCL:** POCL in the project image (`/opt/vortex-tools/pocl/lib/libpocl.so.2.14.0`) imports `vx_enqueue_launch` and not `vx_start`, and its strings mention a "per-kernel KMU entry". NDRange work-groups therefore reach the KMU as CTAs. The kernels are compiled by POCL at run time.
- **Not yet checked:** how POCL maps a work-group of one work-item (used by `guassian` and `spmv`) onto CTAs and warps. Run each app's first run with `VORTEX_CTA_TRACE=1` to see the CTAs each core admits.

## 3. Recommended workloads

| Workload | Launches | What varies | Main use | Suggested size |
|---|---|---|---|---|
| `opencl/spmv` | 1 | CTA work, decreasing along the grid, set by the matrix | Claim 3: imbalance from data | default `1138_bus` |
| `opencl/lud` | 3 per step | Grid size; the internal kernel shrinks quadratically | Claims 1 and 3: shrinking chain | `-s 64` (46 launches) |
| `opencl/nw` | 2·bw − 1 | Grid size, 1 → bw → 1 CTAs | Claim 1, grids smaller than the chiplet count | `-n 256` (31 launches) |
| `opencl/guassian` | 2(n − 1) | Which CTAs do work, in a fixed grid | Claim 3 (imbalance that moves), claim 2 (one-item CTAs) | default `-q -s 32` (62 launches) |
| `regression/bfs` | 1 per BFS level | Grid size, set by the frontier | Claim 3: imbalance from data, across launches | default `-n1024` |
| `regression/pathfinder` | n − 1 | Nothing; each launch is tiny | Claim 1 and D1: upper bound on fixed-cost share | default `-n64` (63 launches) |

### 3.1 `opencl/spmv` (Parboil, JDS format)

**What it does.** One work-item per matrix row (`spmv_jds_naive` in `tests/opencl/spmv/kernel.cl`). Its loop runs over `sh_zcnt_int[ix/32]` entries, the length of the longest row in its 32-row slice. The JDS format sorts rows by decreasing length, so work falls along the grid. There is one launch with `nzcnt_len × 32` work-items, in work-groups of 1 (`main.cc:283`).

**Why.** This is a real-data version of `sgemm_irregular`'s row-varying ramp, on which contiguous dispatch was 47–49% slower than the fastest mode. The shape of the ramp comes from the matrix, not from a formula. It tests whether mode 3 can recover the loss, and whether a mapper table taken from a profile still matches it when the profile is the only way to know the shape.

**Size.** Keep the default `1138_bus` (1,138 rows, 2,596 stored entries). The other matrix included, `Dubcova3` (146,689 rows, 1.9 M entries), is far too large for SimX.

**Caveats.**
- It is one launch, so boundary costs play no part.
- If POCL makes each one-item work-group a CTA, the grid is about 1,152 CTAs with one active lane each.

### 3.2 `opencl/lud` (Rodinia)

**What it does.** LU decomposition in blocks of 4 (`BLOCK_SIZE 4`, `main.cc:26`). Each step `i` makes three dependent launches (`main.cc:185`):
- a diagonal kernel with one work-group;
- a perimeter kernel with (n − i)/4 − 1 groups of 8;
- an internal kernel with ((n − i)/4 − 1)² groups of 4×4.

A final diagonal launch ends the run.

**Why.** It is a chain whose grids shrink, which no current workload has. Every step includes a 1-CTA launch, and the late steps have grids smaller than the chiplet count. That is where a fixed split leaves chiplets idle and a central dispatcher has the most room to help. With three launches per step it is also a heavier test of per-kernel fixed costs than `sgemm_chain`.

**Size.**
- The default `-s 16` gives 3 steps: 10 launches, the largest grid 9 CTAs.
- `-s 64` gives 15 steps: 46 launches, with the internal grid going from 225 CTAs to 1.

### 3.3 `opencl/nw` (Rodinia, Needleman–Wunsch)

**What it does.** A wavefront over 16×16 blocks (`BLOCK_SIZE 16`), with `block_width = n/16` (`main.cc:219`). The upper-left triangle makes launches of 1, 2, …, bw work-groups; the lower-right makes bw − 1, …, 1. That is 2·bw − 1 dependent launches of uniform 16-item work-groups.

**Why.** Most launches have fewer CTAs than the machine has cores, and the first and last few have fewer CTAs than there are chiplets. How each mode places a 1-, 2- or 3-CTA grid on 4 chiplets decides the run. It combines per-kernel fixed cost with wave quantization in their worst form.

**Size.** The default `-n 32 -p 10` gives bw = 2 and only 3 launches. `-n 256` gives bw = 16 and 31 launches, with a peak of 16 CTAs.

### 3.4 `opencl/guassian` (Rodinia, Gaussian elimination)

**What it does.** For each step t from 0 to n − 2, two dependent launches with grids that never change (`main.cc:206`):
- `Fan1`: n work-groups of 1 item;
- `Fan2`: n × n work-groups of 1×1.

Only the leading ids do work: `Fan1` ids below n − 1 − t, and the (n − 1 − t) × (n − t) corner of `Fan2`. The rest return at once (`kernel.cl`).

**Why.** It has two features no current workload has:
- **The imbalance moves with every launch.** The working CTAs pull into the low-index corner as t grows, so under a contiguous split the chiplets that own the high indices fall idle earlier in each launch. A single static split cannot fit every launch. A dispatch table would need a different split in each launch's section.
- **Very small CTAs.** With one work-item per work-group it has the most CTAs per unit of work of any workload here. That makes it the worst case for the control share of link bytes (claim 2) and the highest dispatch rate the coordinator would have to sustain (claim 1).

**Size.** The default `-q -s 32` gives 62 launches, each `Fan2` with 1,024 CTAs.

**Caveat.** Check the work-group mapping (§2) before reading anything into the CTA counts.

### 3.5 `regression/bfs`

**What it does.** One launch per BFS level (`main.cpp:262`). Between levels the host reads back `nextmask`, compacts the next frontier and uploads it. The grid comes from `vx_device_max_occupancy_grid` on the frontier size. The graph is random, with each node's degree drawn uniformly from 0–5.

**Why.** Each launch's grid size is set by the input graph: 1 CTA for the source level, then it grows and shrinks. It is the only native test whose imbalance cannot be known without running the input, which is the case claim 3 needs.

**Size.** The default `-n1024` (`MAX_NODES` is 100,000).

**Caveats.**
- **Within a launch, CTAs are close to uniform,** because degree is uniform 0–5. A skewed degree distribution (for example, power-law) would need a change to `generate_random_graph`.
- **The host does work between launches.** Check how `wall_cycles` and the kernel-boundary model count that gap before comparing whole runs. Per-launch numbers (`results/launches.csv`) avoid the question.
- **Alternative: Rodinia's `opencl/bfs`** (graph of 4,096 nodes). It makes two launches per level, each over all nodes, and only frontier nodes do work. Its imbalance therefore depends on where frontier nodes fall in id order. It prints `Passed` rather than `PASSED!`, so `scripts/run_spec.sh` would mark a correct run FAILED.

### 3.6 `regression/pathfinder`

**What it does.** n − 1 dependent launches of a 3-point minimum over one row (`main.cpp:203`). The host uploads the next row between launches.

**Why.** It has the least work per launch of any test, so nearly all of its time is per-kernel fixed cost. That gives an upper bound for claim 1 and for D1's boundary costs, and it is cheaper to simulate than `sgemm_chain`. Its CTAs are uniform, so it says nothing about claim 3.

**Size.** The default `-n64`, which gives 63 launches.

**Caveat.** The same host-gap question as `bfs`.

## 4. Robustness checks for the GEMM results

- **`regression/sgemm2`** stages tiles of A and B in local memory, with a barrier per tile (`-t` sets the tile; the default `-n16` is too small). Each CTA reads B once per tile rather than once per thread through the caches. The test is whether claim 2's link-byte totals, and the first-touch result that puts all of B on one chiplet (TODO.md §2, "likely, not proven"), hold for a tiled kernel.
- **`regression/sgemm_tcu`** runs the GEMM on the tensor unit. Each GEMM finishes much sooner, so per-kernel fixed costs become a larger share, which is the proposal's §1 argument in its strongest form. It needs `-DVX_CFG_EXT_TCU_ENABLE=1`, which is off in `VX_config.toml`. It has not been run under the chiplet build.
- **`regression/sgemv` and `regression/softmax`** are a decode-phase GEMV (batch 1, memory-bound) and a row-wise softmax. Each is one launch with a tiny default (`-n32`, `-n64`). Added as stages to `sgemm_layers`, they would make a chain closer to a transformer layer: GEMV for decode, softmax between GEMMs.

## 5. Left out, and why

- **`*_v1` tests:** legacy `vx_start`, one CTA per core (§2).
- **`regression/jacobi`:** `iteration = 1` is hard-coded (`main.cpp:235`), so it is one launch unless edited.
- **Correctness probes** (`fence*`, `amo`, `vm_*`, `ldst_*`, `raw_order`, `flush_coherence` and others): these are already in the acceptance runs and are not performance workloads.
- **Uniform single launches** (`vecadd`, `relu`, `dropout`, `dotproduct`, `conv3`, `stencil3d`): these add nothing that `sgemm` and `vecadd` don't already cover.
- **`graphics`, `vulkan`, `raytracing`:** these exercise the fixed-function units (raster, texture, output merger, ray tracing) and their own pipelines, not CTA dispatch.
- **`mpi`** (several devices), and **`riscv`, `unittest`, `kernel`, `runtime`** (ISA, model and API tests).
- **Other Rodinia and Parboil apps** (`hotspot`, `srad`, `kmeans`, `cfd`, `backprop`, `dwt2d`, `streamcluster`, …): not examined closely. At their default sizes most make one to a few launches of uniform work.

## 6. Running them

- **Spec lines.** `scripts/run_spec.sh` takes any app that `ci/blackbox.sh` knows, OpenCL included, in the usual format `<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>`. For example:
  ```
  nw256_4x4_d0   - nw          4 4 -n~256~-p~10 -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=0
  lud64_4x4_d3   - lud         4 4 -s~64       -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25
  spmv_4x4_d1    - spmv        4 4 -           -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64 -DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_DISPATCH=1
  ```
- **`--args` replaces the Makefile's `OPTS`.** That is where the OpenCL apps keep their input paths (`$(SRC_DIR)/1138_bus.mtx`, `$(SRC_DIR)/graph4k.txt`). Use `-` to keep the defaults, or give absolute `/work/vortex/tests/opencl/...` paths.
- **On each app's first run,** set `VORTEX_CTA_TRACE=1` (`--env=` on `run_spec.sh`). Then confirm the log has one `LAUNCH:` line per expected launch and a `PASSED!` line.
- **Suggested order:** `pathfinder`, `nw` and `lud` first (cheap, and they check that the harness works with the OpenCL apps), then `guassian`, `spmv` and `bfs`.
