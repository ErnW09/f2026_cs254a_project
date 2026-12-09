# c2_stock: the 2-chiplet stock configuration

Notes from reviewing the first `sgemm_chain` runs, 2026-12-07. Vortex at `e1f7fe9` (branch `chiplet`). Paths are relative to `vortex/` unless they start with `logs/` or `docs/`.

Revised later on 2026-12-07 after a cross-check against the code and further runs. Changed: §2 (how many CTAs a core holds), §4.4 items 5 and 6 (L3 ports, and why caches are reset), §5 (idle time with the data link on, time per run) and §7 (Yosys is already installed).

**Revised 2026-12-08:** the data-link settings changed meaning (Vortex `1e27fdd`; [link_settings_discussion.md](link_settings_discussion.md)). `VX_CFG_DATA_LINK_BW` is now per chiplet, so §4.4 item 5's halving no longer applies to new settings. The link here (old 20 / 32) is new 21 / 64. The gap between kernels (§4.4 item 6, §6 item 1) is now modelled as an option ([kernel_boundary_discussion.md](kernel_boundary_discussion.md)), and per-chiplet memory (§4.4 item 4) exists ([chiplet_memory_discussion.md](chiplet_memory_discussion.md)).

`c2_stock` is the label for `sgemm_chain` on 2 clusters with L2 and L3 on and every project setting at its default. "c2" means 2 clusters, and each cluster stands for one chiplet. The label is only a log-file name, not a Vortex or project convention.

## Summary

- `c2_stock` is unmodified Vortex set to 2 clusters. Its timing matches stock exactly (§4.1).
- In Vortex's own terms it is a **monolithic** 2-cluster chip. "2 chiplets" is only a label until the links have a cost. It is not D5's monolithic reference (1 cluster × N cores with one shared L2), so the two are different reference points (§3).
- Its main use is as the zero-cost starting point: the coordinator build is this configuration with a slower control link, and the local-view builds are measured against it.
- Vortex's cluster maps cleanly onto a compute chiplet at the boundaries, but six modeling gaps matter for the study (§4.4). Two affect sweeps directly:
  - The data link is built per L2 memory port, and each cluster has 2 ports, so `VX_CFG_DATA_LINK_BW` is half a chiplet's link bandwidth. (Until 2026-12-08. Since `1e27fdd` the setting is per chiplet and split over the ports.)
  - The L2 is write-through whenever an L3 exists, so every store crosses the data link separately.
- With free links, cores sit idle very little: 0.03% of core time at 1 core per chiplet and under 1% at 32 cores. The gap between kernels costs nothing in the simulator, so it adds none (§5).
- With the data link on, stock dispatch leaves cores idle 6.2% of the time at 32 cores. It is 5% slower than contiguous local-view dispatch and 11% slower than interleaved. Every core gets the same number of CTAs, but the cores finish at different times (§5).
- Suggested changes, in order of value: model the gap between kernels (D1); use 4 chiplets × 4–8 cores at equal total cores; let a core hold several CTAs (D6); apply D5 and D8 consistently (§6).
- Cores per reticle can be estimated with Vortex's Yosys flow. A lane-count comparison with GH100 gives roughly 4,600 Vortex cores per reticle, far beyond what SimX can sweep, so the reticle estimate is for justifying ratios, not for a simulated design point (§7).

## 1. Configuration

```bash
./container.sh exec "cd vortex/build && ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=2 --l2cache --l3cache"
```

| Setting | Value | Source |
|---|---|---|
| Clusters (chiplets) | 2 | `--clusters=2` |
| Cores per cluster | 1 | `VX_CFG_NUM_CORES` default; it counts cores per cluster |
| Warps × threads per core | 4 × 4 | `VX_config.toml:59-60` |
| L2 per cluster | 1 MB, write-through | `VX_config.toml:331`, `:333` |
| Shared L3 | 2 MB | `VX_config.toml:356` |
| Dispatch | One central KMU (`VX_CFG_CHIPLET_DISPATCH = 0`) | |
| Control link | `VX_CFG_KMU_LINK_LATENCY = 1` (stock) | |
| Launch credits per core | `VX_CFG_KMU_LAUNCH_CREDITS = 2` (stock) | |
| Data link | Off (`VX_CFG_DATA_LINK_LATENCY = 0`, `VX_CFG_DATA_LINK_BW = 0`) | |
| Workload | 16×16, chain of 3; 16 CTAs per kernel (4×4 grid of 4×4 blocks) | `sgemm_chain` defaults |

This run left the L2 at its default 1 MB per cluster, so total L2 was 2 MB. D5 holds the total at 1 MB (512 KB per cluster), as `scripts/sgemm_sweep.sh` does. It makes no difference at 16×16, where all the data is about 3 KB, and the L2 latency formula (`VX_config.toml:339`) gives the same value at both sizes. Real comparisons should still follow D5.

## 2. How it is implemented

- **Hardware.** Each cluster holds its core, its L1 caches and a private L2. The processor level holds the KMU, the shared L3, DRAM and a global barrier unit.
- **Dispatch: one central KMU.** With `CHIPLET_DISPATCH = 0` the simulator builds a single KMU with one lane to each core (`sim/simx/processor.cpp:56`).
  - Each cycle it sends at most one CTA, to the next ready core in round-robin order.
  - A core is ready if its lane has room and it holds fewer than 2 CTAs it has not yet accepted (`sim/simx/kmu/kmu.cpp:157`).
  - The KMU gets a credit back when a core *accepts* a CTA, not when the CTA finishes (`sim/simx/cta_dispatcher.cpp:193`). Its "global view" is therefore only which cores have buffer room. It never learns when work completes.
  - A core accepts its next CTA as soon as the running one has started all its warps. With this kernel it can therefore hold 4 at once: one running, one accepted and waiting for free warps, and 2 in the launch buffer (`sim/simx/cta_dispatcher.cpp:123-193`). A CTA is tied to a core about 3 CTAs before it runs.
  - With one core per chiplet, round-robin mostly alternates between the chiplets, so neighbouring CTAs land on different chiplets. That is the locality problem D2 raises. Free links hide its cost here.
- **Control link.** At `KMU_LINK_LATENCY = 1` no extra delay is inserted (`processor.cpp:101`). CTAs and credits cross in the stock single cycle each way.
- **Data link.** With latency and bandwidth both 0, no link object is built. Each cluster's 2 L2 memory ports connect straight to the L3 (`processor.cpp:221`).
- **Kernel boundaries.** Each launch is a separate `run()`. Before each launch everything except the L3 and DRAM is reset, so every kernel starts with a cold L2. Host time and the gap between kernels cost 0 cycles.
- **Project code that is active.** Only the per-launch `LAUNCH:` line (`processor.cpp:439`), which reports wall-clock cycles and core-idle cycles.

**Result.** 9,887, 9,793 and 9,791 cycles for the three launches, with 6 core-idle cycles per launch (0.03% of core time). `PERF` reports 29,462 cycles, IPC 0.766. Each core runs one CTA at a time, so a CTA takes about 1,200 cycles (8 per core in about 9,800 cycles).

## 3. Role in the project

1. **Baseline for the chiplet costs.** The hardware is identical to the other 2-chiplet builds, but crossing between dies is free. Any difference from it comes from link costs and the dispatch policy.
2. **The coordinator with a free link.** The coordinator build is this same configuration with `KMU_LINK_LATENCY > 1`: same KMU, same policy, same code. Claim 1 ("control is cheap to send across a link") is measured as how cycles grow from `c2_stock` as that latency rises.
3. **Regression check.** It shows that the project's changes do not alter stock timing at default settings (§4.1).

**Two monolithic reference points.** `c2_stock` is monolithic in Vortex's terms but keeps the L2 split per cluster. D5 defines the monolithic reference as 1 cluster × N cores, which here would be 1 cluster × 2 cores sharing one L2.

- `c2_stock` isolates link and dispatch costs.
- D5's monolithic build also captures the cost of splitting the L2, such as each chiplet fetching matrix B separately.

The study probably wants both.

## 4. Comparison with stock Vortex

### 4.1 Timing check

The stock-Vortex smoke test (`logs/smoke-test.log`, recorded before any project changes) ran `sgemm -n16` on 2 clusters with L2 and L3 in 9,884 cycles and 7,520 instructions. The same command on the current build gives exactly the same result (`logs/sgemm_chain/stock_check_sgemm_c2.log`):

```bash
./container.sh exec "cd vortex/build && ./ci/blackbox.sh --driver=simx --app=sgemm --clusters=2 --l2cache --l3cache --args=-n16"
```

One project change sits on the default path: the core's launch buffer (`CtaDispatcher::bus_in`, `sim/simx/cta_dispatcher.cpp:25`) now holds `LAUNCH_CREDITS` CTAs instead of 1. In stock Vortex the second credited CTA waited in the KMU-side lane slice. The number of credited CTAs is unchanged, and so are the cycles.

### 4.2 Hierarchy mapping

| Vortex level | What it holds in SimX | Project's reading |
|---|---|---|
| Processor | One KMU, the shared L3, DRAM, the global barrier unit | Base die + coordinator |
| Cluster | Its sockets and a private L2. `NUM_CORES` counts cores per cluster. | Compute chiplet |
| Socket | `SOCKET_SIZE` cores (default 1) sharing L1 instruction and data caches | — |
| Core | Warps × threads, local memory, CTA dispatcher | Roughly an SM |

### 4.3 Where the mapping is clean

- **A cluster only connects outward through three paths:** its L2 memory ports to the L3, its KMU lanes and credit returns, and the global barrier. Those are exactly the cuts a die boundary would make. That is why adding the links only took new wiring at existing connection points in `processor.cpp`.
- **The cache layout matches real multi-die GPUs.** A private L2 per cluster plus a shared L3 is the shape of products like MI300: an L2 on each compute die and a shared cache on the base dies.
- **No hardware coherence between cluster L2s.** Data is made consistent at kernel boundaries, as on real GPUs. Here the reset before each launch does it (§4.4, item 6).

### 4.4 Where it is not

1. **A core is much smaller than an SM.** It has 4 warps × 4 threads (16 threads), against roughly 2,000 resident threads on a modern SM. One CTA fills the core, and with 1 core per cluster a "chiplet" is one tiny SM. Real compute dies have dozens of SMs or CUs, so any gap in CTA delivery idles a whole chiplet here, which would not happen on real hardware.
2. **The stock KMU cannot be physically placed on 2 dies.** It sits at processor level, 1 cycle from every core on both. That is fine for a monolithic chip, but for chiplets it puts the dispatcher next to every core at once. The coordinator build (a slower control link) and the local-view builds (one KMU per cluster) are the two ways the project resolves this.
3. **The L2 is write-through whenever an L3 exists** (`VX_config.toml:333`, also needed for atomics). Every store crosses the data link as it happens.
   - In `c2_mode2_link` (2 chiplets with the data link on), each launch sent 128 write messages across the links for a 1 KB output matrix. The link charges a full 64 B block per write, so that is 8 KB of data plus headers. The real data is 8 B per write, 1 KB in all (measured with `wr_real_bytes`, [link_settings_discussion.md](link_settings_discussion.md) §5).
   - A write-back L2 would send that data later, when lines are evicted or flushed.
   - This is a Vortex choice, not the project's, but it shapes data-link traffic and so claim 2's comparison of control and data bytes.
4. **Memory is uniform.** One DRAM model sits behind the L3, with no memory controllers per chiplet and so no NUMA effects, unlike the MCM-GPU and NUMA-GPU papers in the references. That matches the proposal's base-die model. It also means stretch goal 2 (data-aware placement) has no "home chiplet" to place work near without new modeling. Since 2026-12-08 a per-chiplet memory model exists ([chiplet_memory_discussion.md](chiplet_memory_discussion.md)).
5. **Some cache settings are derived from the topology, not chosen:**
   - The number of L2 banks scales with the cores in a cluster (`VX_config.toml:349`), so 1 cluster × 2 cores and 2 clusters × 1 core differ in L2 banking, not only in how the L2 is split (D5 notes this).
   - Each cluster has 2 ports to the L3 because a DRAM setting caps them (`VX_CFG_PLATFORM_MEMORY_NUM_BANKS = 2`, `VX_config.toml:92`, used at `:353`). The data link is built per port, so a chiplet's total link bandwidth is 2 × `VX_CFG_DATA_LINK_BW` (old meaning). In `c2_mode2_link` that was 64 B/cycle per chiplet in each direction, not 32. Changing the DRAM setting would change how wide the link is.
   - **For the sweeps:** since `1e27fdd` `VX_CFG_DATA_LINK_BW` is the per-chiplet bandwidth and is split over the ports in the model; give it the technology's per-chiplet figure directly.
   - The total number of L2-to-L3 ports, and of L3 banks, scales with the chiplet count: 1 cluster × 16 cores has 2 ports, and 4 clusters × 4 cores have 8 (`sim/simx/constants.h:128`, `VX_config.toml:369`). Builds with equal total cores do not have equal paths to the L3.
6. **The gap between kernels costs nothing, and the caches are reset in it.**
   - The free gap is a simulator artifact.
   - The reset is not only an artifact. Each core's L1 and each cluster's L2 are private, and nothing removes a line from one of them when another core or cluster writes it. A write miss is passed down without loading the line (`sim/simx/mem/cache.cpp:2065`), and a write hit updates only the writer's own copy. The reset before every launch is what clears stale copies.
   - What is artificial is that the reset is free and total. It also drops matrix B and the kernel code, which nothing rewrote.
   - **Consequence for D1.** A chain run in one `run()` cannot simply keep these caches warm. `sgemm_chain` swaps its two X buffers every kernel. A core that read rows of a buffer in one kernel would, two kernels later, hit its old copy of the parts of those rows that other cores rewrote in between. This is read from the code, not from a run.

## 5. Scaling runs

`sgemm_chain` (chain of 3) at larger sizes, all with stock dispatch, free links, and total L2 held at 1 MB (`VX_CFG_L2_SIZE` = 1 MB / clusters). All passed.

| Chiplets × cores | Matrix | CTAs per kernel | CTAs per core | Cycles (3 kernels) | Cores idle | Simulation time |
|---|---|---|---|---|---|---|
| 2×1 (`c2_stock`) | 16×16 | 16 | 8 | 29,471 | 0.03% | 0.1 s |
| 2×4 | 32×32 | 64 | 8 | 44,752 | 0.11% | 0.6 s |
| 4×4 | 64×64 | 256 | 16 | 153,339 | 0.48% | 4.6 s |
| 4×8 | 64×64 | 256 | 8 | 77,792 | 0.86% | 5.2 s |

"Cycles" is the sum of the `LAUNCH` wall-clock cycles. "Cores idle" is total core-idle cycles ÷ (cores × wall-clock cycles). "Simulation time" is the host program's `Elapsed` time.

```bash
# 4 chiplets × 8 cores, 64×64; the others change --clusters, --cores, L2 size and -n
./container.sh exec "cd vortex/build && CONFIGS='-DVX_CFG_L2_SIZE=262144' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=4 --cores=8 --l2cache --l3cache --args='-n64'"
```

Observations:

- **Idle time grows with core count**, from 0.03% to about 0.9%. Per-core counters at 4×8 (`--perf=1`) show what it is: every core runs exactly 8 CTAs per launch, their busy times differ by 1.4%, and the faster cores wait for the slowest.
- **With free links it stays under 1% even at 32 cores,** and the gap between kernels costs nothing. More cores alone will not give the coordinator anything to win.
- **With the data link on it does not stay small.** The same 4×8 run with the link at old setting 20 and 32 B/cycle per lane (new 21 / 64):
  - Stock dispatch idles 6.2% of core time. The spread in per-core busy time grows from 1.4% to 6%.
  - Contiguous and interleaved local-view dispatch idle 0.2–0.3%, and finish 5% and 10% sooner than stock.
  - The idle time is the stock dispatcher's own loss, not launch latency. Details are in `c2_mode2_link_discussion.md` §4.4.
- **Simulation is cheap.** Each run took 0.6–5 s of simulation. The first runs took about 45 s each end to end, mostly recompiling simx for a new config. The runs added later the same day took 6–18 s each, rebuild included. Rebuilding still costs more than simulating at these sizes, so sweeps should run several matrix sizes per config.

### Why more cores per chiplet

- **Local-view dispatch only becomes a real policy with several cores per chiplet.** With one core per chiplet, each chiplet's KMU just hands its share to that one core. With several, it balances work inside its own chiplet but not across chiplets. That is the real local-view design, and it is what the coordinator's global view competes against.
- **Sharing an L2 between cores creates the locality effect D2 is about.** With one core per chiplet, only a core's own CTAs reuse its L2.
- **It is closer to real chiplets,** which have dozens of SMs or CUs each.

## 6. Suggested changes, in order of value

1. **Model the gap between kernels (D1).** This is the biggest gap between the model and the project's motivation: launch overhead in GEMM chains. It needs code: a minimal on-device kernel queue with CTA-completion messages. The caches cannot simply stay warm across the chain (§4.4, item 6).
2. **A design point of 4 chiplets × 4–8 cores,** with total cores held equal across 1, 2 and 4 chiplets (for example 1×16, 2×8, 4×4).
   - Pick matrix sizes for a target number of CTAs per core: about N²/16 ÷ total cores, since each CTA computes a 4×4 tile.
   - Include cases under one CTA per core and grids that do not divide evenly across chiplets.
   - Config only.
   - The builds will differ in L2-to-L3 ports as well as cores per L2 (§4.4, item 5). First results at 4×4 and 4×8 are in `c2_mode2_link_discussion.md` §4.4.
3. **Several CTAs per core (D6).** `sgemm_chain` takes its block size from `vx_device_max_occupancy_grid`, so one CTA fills a core. A block-size option would let a core hold several, as real SMs do.
4. **Apply D5 and D8 consistently.** Hold total L2 fixed, scale link bandwidth per core, and split each chiplet's link bandwidth across its 2 L3 ports (§4.4, item 5). Set the link latency one below the value wanted, because the link adds one cycle of its own (`c2_mode2_link_discussion.md` §2.2). Config only.
5. **Wider warps (optional).** `NUM_THREADS` of 8–32 would make a core more like an SM, but it changes CTA size and costs simulation time. Lowest priority.

Items 2 and 4 are config only, so they can go into the sweeps right away.

## 7. Estimating cores per reticle

The reticle limit is 26 × 33 mm ≈ 858 mm².

### Method

Vortex includes a Yosys synthesis flow (`hw/syn/yosys/`) with a `core` target and the open ASAP7 7 nm-class library as the default.

1. **Synthesize the core at the simulated config.** The catalog (`hw/syn/yosys/dut/catalog.mk`) defaults to 16 threads × 16 warps, so override it to 4 × 4. Synthesize the `cache` target at the per-chiplet L2 size too. Its top is sized from the L1 data-cache settings (`hw/unittest/cache/VX_cache_top.sv`), so the L2's size, ways and line size go in through `VX_CFG_DCACHE_*`.
2. **Choose the SRAM area.** The flow treats SRAMs as black boxes priced per bit (`hw/syn/yosys/sram_cost.py`; `SRAM_BIT_AREA` default 0.1 µm²/bit, plus `SRAM_OVERHEAD`). Set them from a published bitcell area plus array overhead. The standard-cell areas need no 4× correction: the flow's Makefile quotes an ASAP7 flop at 0.2916 µm² (`hw/syn/yosys/Makefile:46-47`), which is 20 gate pitches of 54 nm by the 270 nm cell height, at true scale.
3. **Convert to placed area.** Divide cell area by a placement utilization of about 60–70%.
4. **Budget the die.** Subtract the L2, the die-to-die interface along the edge, the on-chip network, and the memory interfaces (for a monolithic die), then divide what is left by core area.

Yosys 0.69 and OpenSTA are already in the project container, under `/opt/vortex-tools`, which is where the flow looks for them (`hw/syn/common.mk:32-45`). They are not on the shell's `PATH`. Only the ASAP7 libraries are missing. Vortex's install script (`hw/syn/libs/asap7/install.sh.in`) downloads them; `make -C hw/syn/yosys asap7` in the build directory runs it. That step was not run here.

### Sanity check by lane count

A full GH100 is 814 mm² with 144 SMs and 18,432 FP32 lanes. At 4 lanes per Vortex core, that is roughly 4,600 Vortex cores per reticle. This ignores everything except lane count, so treat it as an order of magnitude.

### Recommendation

Do not simulate at reticle scale. Simulate at the scale in §5 and keep the ratios that matter for the question realistic:

- CTAs per core per kernel
- Link bandwidth per core (D8)
- Control-link latency relative to how long a CTA runs (about 1,200 cycles at the default config)

Use the reticle estimate to justify those ratios and the chiplet split. The proposal left the area argument out of scope, so this would be a back-of-envelope addition, not a new deliverable.

## Run logs

All logs are in `logs/sgemm_chain/` (git-ignored, so they exist only on the machine that ran them; the commands above reproduce them).

| Log | Run |
|---|---|
| `default.log` | 1 cluster × 1 core, no L2/L3, 16×16 |
| `c2_stock.log` | This configuration |
| `c2_mode1.log` | 2 chiplets, `CHIPLET_DISPATCH=1` |
| `c2_mode2_link.log` | 2 chiplets, `CHIPLET_DISPATCH=2`, `DATA_LINK_LATENCY=20`, `DATA_LINK_BW=32` |
| `stock_check_sgemm_c2.log` | Stock timing check (§4.1) |
| `scale_2x4.log`, `scale_4x4.log`, `scale_4x8.log` | Scaling runs (§5) |
| `perf1_scale_4x8.log` | The 4×8 scaling run with `--perf=1` added, for per-core counters (§5) |

The 4×8 runs with the data link on are listed in `c2_mode2_link_discussion.md`.
