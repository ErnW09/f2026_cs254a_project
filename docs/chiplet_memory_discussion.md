# Chiplet memory: hub memory against per-chiplet memory

Notes from adding a per-chiplet memory model and comparing it with the existing hub memory, 2026-12-08. Vortex at `5c0e100` (branch `chiplet-numa`, three commits on top of `chiplet` at `e1f7fe9`). Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [c2_stock_discussion.md](c2_stock_discussion.md), [c2_mode1_discussion.md](c2_mode1_discussion.md) and [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md). The figures are in `results/figures/`, with what each shows in its README.

**Status of the model.** Two independent reviews found no functional bug, and hub memory reproduces every earlier run line for line (§3.5, §3.7). The reviews left limitations that matter for reading the results. Local code is a timing shortcut, and it decides which chiplet first touch favours (§4.3, §5 item 10). Central-dispatch numbers move by a few percent when timing changes by one cycle (§4.6). None of the fixes the reviews proposed is applied.

**The first results were redone.** The first sweep showed first touch putting every shared page on one chiplet. A review traced that to a tie-break, and fixing it exposed a second cause: instruction fetches crossed the link like data. Both are corrected (§3.8), and every number in §4 is from the corrected model. The first sweep is kept as `results/chiplet_memory_v1.csv`.

**Link settings (2026-12-08).** Every link setting in this note is in the old meaning: the runs used old 20 / 32, which is 21 cycles per crossing and 64 B/cycle per chiplet, written 21 / 64 since Vortex `1e27fdd` ([link_settings_discussion.md](link_settings_discussion.md)). The sensitivity settings 19 and 21 are new 20 and 22. The numbers are unchanged; the hub, per-chiplet and 1-hop rows at 4×4 and the 4×8 sensitivity points were rerun under the new labels and match exactly. The kernel boundary (D1) and chunk-then-rebalance dispatch (D2) are now modelled, including under per-chiplet memory ([kernel_boundary_discussion.md](kernel_boundary_discussion.md) §4.4, [rebalance_discussion.md](rebalance_discussion.md) §4.2).

## Summary

- **The simulator now has two memory organizations.** Hub memory is the existing model: one shared L3 and one DRAM at the hub. Per-chiplet memory is new: each compute chiplet has its own memory-side cache and DRAM, and the hub holds only the coordinator. `VX_CFG_CHIPLET_MEMORY` selects between them (§1, §3).
- **MCM-GPU's two scheduling policies are already in the simulator.** Its centralized baseline is the stock KMU, and its distributed scheduling is contiguous dispatch. Its L1.5 cache is structurally our cluster L2. Its third method, first-touch page placement, needs per-chiplet memory, which is why the new model exists (§2).
- **Hub memory is faster when a remote access routes through the hub.** With 2 link crossings per remote access, per-chiplet memory is slower than hub memory in 17 of 18 comparisons, by 1–10%. With a direct chiplet-to-chiplet link (1 crossing), first touch is 1–4% faster than hub memory (§4.1).
- **First touch is slower than interleaved pages in 8 of 9 comparisons, by 2–7%.** A chiplet's own data lands where it is used, but matrix B is read whole by every chiplet and all of it lands on one. The chiplets without B are slower, and a static split waits for them (§4.3, §4.4).
- **That concentration is not a tie-break accident, with one caveat.** With ties broken by a hash and code fetched locally, one chiplet still takes every shared page: a head start of a single cycle is enough, because the chiplet that holds a page reads it faster and reaches the next page sooner. The seed changes which chiplet wins only under central dispatch, and the run time by 0.2%. With the link off the pages spread. The caveat is that the chiplets start in lockstep in this model, and no run has broken that (§4.3).
- **At 2 chiplets × 4 cores under interleaved pages, central dispatch is level with interleaved dispatch and 4–7% ahead of contiguous.** Under first touch, interleaved dispatch is fastest. The first sweep had shown a 3–9% win for central dispatch over both; part of that came from the remote code fetch (§4.2).
- **Central-dispatch numbers are good to about ±2%.** Moving the link latency by one cycle moves central dispatch by up to 3.6% in either direction, while the static splits move smoothly. Under hub memory central dispatch stays the slowest at every point, but the 4×8 run the earlier notes lean on is its worst case (§4.6).
- **At 256×256 the chained matrices shard cleanly under first touch and B does not.** Each chiplet owns exactly its band of both buffers and every write is local, but all of B sits on one chiplet and the other three send 91% of their reads across. Hub memory is 8% faster than interleaved pages there and 11% faster than first touch (§4.5).
- **The comparison has known biases.** Each chiplet's memory has a full copy of the DRAM model, so a 4-chiplet build has 4 times the hub's DRAM bandwidth; measured since with the link off, that is worth at most 0.6 points on headline figure 1's mean. A remote request never contends on its home chiplet's link, which matters more for write-heavy workloads. At 4 KB pages the 32×32 and 64×64 workloads touch only 7 to 16 pages (§5).

## 1. Why two memory organizations

The proposal's model puts the L3 and DRAM on a shared base die, which these notes call the hub. Every compute chiplet reaches them over its data link, and no chiplet has memory of its own beyond its L2 cache.

- **Hub memory, read physically.** With compute chiplets on every side of the hub, the hub has no free edge for DRAM. Memory at the hub therefore means memory stacked on it. Hub memory is the 3D-stacked design point.
- **Per-chiplet memory.** Each compute chiplet keeps its outer edge for its own DRAM, as MCM-GPU's modules do. The hub then holds only the coordinator (the KMU). Data homed on another chiplet has to be fetched across the links.

Both are worth evaluating, and they answer different questions. Hub memory makes every chiplet equally far from all data. Per-chiplet memory makes distance depend on where each page lives, which is what placement policies and data-aware dispatch (stretch goal 2) need.

## 2. What MCM-GPU does, and how it maps

Arunkumar et al., "MCM-GPU: Multi-Chip-Module GPUs for Continued Performance Scalability", ISCA 2017. Section and figure numbers below are the paper's.

### 2.1 Their system

- **Modules.** Four GPU modules (GPMs) of 64 SMs each, at 1 GHz (§3.2, Table 3).
- **Memory.** Each GPM has its own DRAM partition with a memory-side L2 in front of it. One global address space covers all partitions. Because a line has only one location, the L2s need no coherence between them.
- **Links.** A ring between GPMs at 768 GB/s per link and 32 cycles per hop. Reaching another GPM's memory is slower than reaching your own (NUMA).
- **Coherence.** Software coherence in the private caches: they are flushed at kernel boundaries (§4, §5.1).
- **Baseline scheduling.** One centralized scheduler sends a first batch of CTAs in order, then round-robin to whichever SM has room (§3.2, §5.2).
- **Baseline placement.** Addresses are interleaved finely across all four DRAM partitions.

### 2.2 Their three optimizations

1. **L1.5 cache (§5.1).** A cache on the SM side of the link, shared by a GPM's SMs, that holds only remote data. Its capacity is taken from the L2, so total cache is constant. It is write-through and is flushed with the L1s.
2. **Distributed scheduling (§5.2).** The CTAs of a kernel are divided equally among the GPMs, and each GPM gets one contiguous group. The split is static.
3. **First-touch page placement (§5.3).** The driver maps each page into the DRAM partition of the GPM that references it first. With distributed scheduling the same CTA indices land on the same GPM on every launch, so data stays local across kernels.

Results (Fig. 16): the L1.5 cache alone gives +5.2%. Distributed scheduling alone and first touch alone "do not improve performance at all"; first touch alone gives −4.7%. All three together give +22.8% and 5× less inter-GPM traffic. The paper does not model dispatch latency or control traffic.

### 2.3 Mapping onto SimX

| MCM-GPU | Here |
|---|---|
| GPM (64 SMs and their L1s) | Cluster (1–8 cores and their L1s) |
| Centralized round-robin scheduler | Stock KMU (`VX_CFG_CHIPLET_DISPATCH=0`), same behaviour |
| Distributed scheduling | Contiguous dispatch (`VX_CFG_CHIPLET_DISPATCH=1`) |
| L1.5 cache: module-side, shared, write-through, flushed per kernel | Cluster L2: chiplet-side, shared, write-through, reset per launch |
| Memory-side L2 and DRAM partition per GPM | Per-chiplet memory: an L3 slice and a DRAM per cluster (§3) |
| Interleaved placement | `VX_CFG_MEM_PLACEMENT=0` |
| First-touch placement | `VX_CFG_MEM_PLACEMENT=1` |
| Ring, 32 cycles per hop | `VX_CFG_MEM_REMOTE_HOPS` crossings of the data link, the same for every pair |

Under hub memory the L1.5's "remote only" rule has no meaning, because everything behind the link is remote. Under per-chiplet memory the cluster L2 caches local and remote data alike.

### 2.4 What to take from the paper

- **A citation for the reset and for write-through.** MCM-GPU flushes its private caches at kernel boundaries and makes the L1.5 write-through. Vortex's reset before every launch and its write-through L2 match that. This supports keeping the reset in D1.
- **Their breakdown predicts ours.** Contiguous scheduling alone gave them nothing; the gain came with first touch. Under hub memory, our contiguous dispatch also changes run time little.
- **They name claim 3 as future work.** Two of their workloads have CTAs of unequal work and lose to the coarse static split. The paper expects "a dynamic CTA scheduler to obtain further performance gain" (§5.2, §5.4).
- **Link calibration for D8.** 768 GB/s at 1 GHz for 64 SMs is 12 B/cycle per SM. Scaled per core, a chiplet of 4–8 cores gets 48–96 B/cycle. The placeholder used so far (64 B/cycle per chiplet, 21 cycles per crossing) sits in that range (settings 21 / 64 in the new meaning).
- **A regime difference.** Their link is the bottleneck: memory-intensive applications lose 40% at 768 GB/s against 6 TB/s (§3.3.2). Ours is under 2% used, so latency is the only link cost that shows.

## 3. The per-chiplet memory model

### 3.1 Settings

All six are in `VX_config.toml:404-432`.

| Setting | Default | Meaning |
|---|---|---|
| `VX_CFG_CHIPLET_MEMORY` | 0 | 0: hub memory, unchanged. 1: per-chiplet memory |
| `VX_CFG_MEM_PLACEMENT` | 0 | 0: interleaved, page p is homed at chiplet p % C. 1: first touch |
| `VX_CFG_MEM_PAGE_SIZE` | 4096 | Placement granule in bytes. A power of two, at least 64 |
| `VX_CFG_MEM_REMOTE_HOPS` | 2 | Link crossings each way for a remote access. 2 routes through the hub; 1 is a direct chiplet-to-chiplet link |
| `VX_CFG_MEM_CODE_LOCAL` | 1 | 1: every chiplet holds the program, so instruction fetches never cross the link. 0: a fetch to code homed on another chiplet is remote, like data |
| `VX_CFG_MEM_TIE_SEED` | 0 | First touch: seed of the hash that picks among chiplets whose first requests for a page arrive in the same cycle |

The last five matter only when `VX_CFG_CHIPLET_MEMORY=1`.

### 3.2 What it models

- **One memory partition per chiplet.** Each is a memory-side cache in front of its own DRAM model. The cache is the L3 model at `VX_CFG_L3_SIZE` / C, so total capacity matches hub memory. All partitions back onto one RAM: there is one global address space.
- **Every page has one home.** Interleaved placement fixes it by address. First touch homes a page at the chiplet whose data request for it reaches memory first during a kernel, and the home never changes afterwards. Host uploads and instruction fetches do not place pages; a page first referenced by a fetch is homed by the interleave rule.
- **A local access costs no link.** A request for a page homed on the requester's own chiplet has the timing of a hub-memory build with the data link off.
- **A remote access crosses the data link** `VX_CFG_MEM_REMOTE_HOPS` times each way. Each crossing costs what one crossing costs under hub memory in the same build. With the link at old setting 20 (new 21), a crossing is 21 cycles, so a remote access through the hub adds 84 cycles for the round trip.
- **Instruction fetches stay on the chiplet.** Each chiplet is taken to hold the read-only program, so a fetch never pays the link. Only the timing of that copy is modeled: the code page still has one home, and every chiplet's fetches are served there at local cost (§5 item 10).
- **With the link off, remote accesses are free,** as crossings are under hub memory.
- **Host traffic is free,** as it is under hub memory. It reaches the page's home partition without crossing a link.
- **Atomics execute at the home partition's cache,** which is the last-level cache for that address.

### 3.3 How it is built

The code is in `sim/simx/mem_home.h` and `sim/simx/processor.cpp`.

- **Partitions.** C DRAM models (`processor.cpp:95`) and C L3 caches (`processor.cpp:258`), where hub memory builds one of each.
- **The router** (`MemHomeRouter`, `mem_home.h:84`) sits between every cluster's L2 memory ports and the partitions. It is the only owner of the page-home table. Every request from a chiplet or from the host passes through it and is sent to the page's home.
- **The return side** (`MemHomeReturn`, `mem_home.h:382`) brings each partition's responses back to the port that asked.
- **Remote paths.** Each L2 memory port has its own request path and response path of `VX_CFG_MEM_REMOTE_HOPS` link lanes. They are the same `BwLink` lanes hub memory uses, so they print the same `DATALINK` lines. Each remote message is counted once.
- **Interleaved placement uses a dense local address space per partition** (`mem_home.h:40`). Without it, the address bits that select the partition would be constant inside a partition and most of its cache sets would go unused.
- **Placing a page under first touch** (`mem_home.h:255`). At the start of each cycle the router looks at the requests waiting at every chiplet port. A new page with data requests waiting goes to one of the requesting chiplets, chosen by a hash of the page number, the seed and the chiplet. Neither the cycle number nor the order of the ports enters the choice.
- **Telling code from data.** Memory requests carry a new `fetch` flag. The core sets it on instruction-cache requests (`core.cpp:664`) and the caches copy it onto the fills they send on (`mem/cache.cpp:1819`, `:1872`, `:2126`). Only the router reads it.
- **Serving a fetch locally** (`mem_home.h:291`). A fetch for a page homed on another chiplet is sent straight to that partition, skipping the link lanes. A bit in the request's tag records that, so the response returns the same way.
- **First touch needs one extra rule to keep a page in exactly one cache.** The host uploads data before any chiplet has touched it. Until a page has a home, host traffic to it goes around every cache, straight to DRAM (`mem_home.h:311`). Each launch also waits for those writes to land before it starts (`processor.cpp:715`). The cost is that uploaded data starts cold in the first kernel (§4.4).
- **Launch boundaries.** Flushes, kept lines and the end-of-launch check run over every partition.

### 3.4 Output

In per-chiplet mode each launch prints, after the `DATALINK` lines:

```
MEMHOME: mode=per-chiplet, placement=first-touch, page_size=4096, remote_hops=2, partitions=4, tie_seed=0, code_local=1
MEMHOME: chiplet=0 pages=8 local_rd=328 local_wr=512 remote_rd=0 remote_wr=0
MEMHOME: chiplet=1 pages=2 local_rd=71 local_wr=512 remote_rd=257 remote_wr=0
```

The read and write counts are per launch: memory requests leaving that chiplet's L2, split by whether they crossed the link. A fetch served locally counts as local. `pages` is cumulative: the pages referenced so far whose home is that chiplet. It includes code and argument pages. Runs made before the last two settings existed print no `tie_seed` or `code_local`; `results/all_runs.csv` records them as code local 0.

### 3.5 Hub memory is unchanged

With `VX_CFG_CHIPLET_MEMORY=0` the build has the same objects as before. These were checked before the first change, after each of the three commits, and again as the 9 hub rows of the final sweep:

| Run | Expected | Measured |
|---|---|---|
| `sgemm -n16`, 2 clusters | 9,884 cycles, 7,520 instructions | same |
| `sgemm_chain`, 2 clusters | 9,887 / 9,793 / 9,791 | same |
| `sgemm_chain`, 2 clusters, link | 31,499; 80 link reads per launch | same |
| 2×4, 32×32, link, dispatch 0 / 1 / 2 | 50,859 / 50,230 / 48,409 | same |
| 4×4, 64×64, link, dispatch 0 / 1 / 2 | 173,002 / 170,318 / 158,527 | same |
| 4×8, 64×64, link, dispatch 0 / 1 / 2 | 92,441 / 88,002 / 83,493 | same |
| 4×4, 64×64, link off, dispatch 0 / 1 / 2 | 153,339 / 154,016 / 149,879 | same |

The first review also compared whole program output with the earlier logs, for nine runs including three with `--perf` counters. No line differs. Hub mode builds the same objects with the same names, order and connections as before.

### 3.6 What does not build

These fail at compile time with a message (`sim/simx/constants.h:146-176`): per-chiplet memory without the L3, with virtual memory on, with an L3 size that does not split evenly (3 clusters need `VX_CFG_L3_SIZE=1572864`), with a page size under 64, or with 0 hops.

### 3.7 What the independent reviews checked

**The first review** covered the model as first written (`c0e8a1c`):

- **Correctness.** 54 runs of 18 regression tests under three per-chiplet configurations, plus larger cases: all passed. The tests cover atomics, fences, global barriers, I/O addresses and several kernels, with 2, 3 and 4 chiplets, page sizes of 64 B to 4 KB, 1 to 3 hops and both placements. The multi-threaded simulator gives the same cycles as the serial one.
- **One home per page.** An audit of five debug traces under first touch found no request served by a partition other than the page's home, including with pages smaller than a cache line. Interleaved placement has one home by construction.
- **Remote cost.** Measured per message at old link setting 20 (new 21): 21 cycles on the request path at 1 hop and 42 at 2 hops, and 21 per hop on the response path. One hub-memory crossing is also 21. `DATALINK` counts each remote message once, and equals the `MEMHOME` remote counts.
- **Local cost.** At 1 cluster every access is local, so per-chiplet memory should match hub memory. It matches exactly for `sgemm`, `vecadd` and `sgemm_chain` under interleaved pages. A memory stress test differs by under 0.1% (§5 item 2).
- **Counts.** Under the static dispatch modes, local plus remote requests equal hub memory's link counts exactly.

**The second review** covered the two corrections (`848486e`, `5c0e100`):

- **Hub memory.** Unchanged. The regression numbers hold, and whole program output matches the base logs line for line in six runs, two of them with `--perf` counters. The new fetch flag passes through the shared cache code, and nothing but the router reads it.
- **The first results reproduce with `-DVX_CFG_MEM_CODE_LOCAL=0`.** Interleaved pages and first touch at 4×4 match the first sweep's files line for line, apart from the two new keys in the header.
- **Correctness.** 96 runs (16 regression tests under six configurations) and several larger cases all passed, with 2, 3 and 4 chiplets, page sizes of 64 B to 4 KB, 1 and 2 hops, the link on, off and bandwidth-only, and seeds 0 to 3. The multi-threaded simulator matches the serial one. The one-home audit found no violation in six traces.
- **Placement.** A page cannot be placed twice. The choice depends only on the page, the seed and which chiplets are asking. When a fetch and data requests reach a new page together, the data requests decide. Data reads of a code page still pay the link when its home is another chiplet.
- **Local fetch.** No fetch crossed a link in any trace. When nothing else is waiting, a fetch served by another chiplet's partition takes the same time as one served by its own: 5 cycles on the response leg either way, against 47 to 48 for remote data.
- **Seeds 0 to 7** at 4×4, 64×64. Contiguous and interleaved dispatch give 181,844 and 170,173 cycles for every seed, with B on chiplet 0. Central dispatch gives 186,224 with B on chiplet 0 (seeds 0, 4, 7) or 186,566 with B on chiplet 1 (seeds 1, 2, 3, 5, 6).
- **Three limitations it found** are §5 items 10, 11 and 12, and one about central dispatch is §4.6.

### 3.8 Two corrections made after the first results

The first sweep (`results/chiplet_memory_v1.csv`) showed first touch putting every shared page on one chiplet. Two things in the model caused or amplified that, and both are changed.

1. **Ties were broken by cycle number.** Every chiplet asked for the first code page in the same cycle, and the router picked the winner by a priority that rotated with the cycle count. The winner then fetched code locally while the others paid the link, and stayed ahead. Now a page with several requesters in one cycle goes to one chosen by a hash (`VX_CFG_MEM_TIE_SEED`), and instruction fetches do not place pages at all.
2. **Instruction fetches crossed the link.** Fixing the ties changed nothing at 4 chiplets: the single code page was now homed by the interleave rule, on chiplet 0, and the other three chiplets still fetched it remotely at the start of every kernel. That is an artifact of treating code as data in one chiplet's memory. Now every chiplet is taken to hold the program (`VX_CFG_MEM_CODE_LOCAL=1`).

What the second correction changed, cycles for the chain with the link on (central / contiguous / interleaved dispatch). Figure: `results/figures/code_local_change.png`.

| Design point | Placement | Code over the link | Code local |
|---|---|---|---|
| 2×4, 32×32 | interleaved pages | 50,560 / 55,030 / 52,075 | 50,196 / 53,373 / 50,451 |
| | first touch | 51,199 / 56,049 / 53,485 | 53,930 / 54,523 / 51,551 |
| 4×4, 64×64 | interleaved pages | 183,982 / 176,210 / 167,462 | 189,974 / 174,738 / 166,830 |
| | first touch | 192,837 / 183,437 / 172,221 | 186,224 / 181,844 / 170,173 |
| 4×8, 64×64 | interleaved pages | 95,837 / 90,652 / 89,684 | 97,245 / 89,071 / 88,293 |
| | first touch | 103,412 / 94,352 / 92,862 | 101,784 / 92,764 / 91,728 |

- **Under the static dispatch modes, code local is faster in every case,** by 0.4–3.6%. That is the remote code fetch at the start of each kernel going away.
- **Under central dispatch it moves either way,** from 3.4% faster to 5.3% slower. Central dispatch hands out CTAs by timing, so a change in timing changes which CTAs each core gets (§4.6).
- **The "code over the link" column is the corrected tie-break with `-DVX_CFG_MEM_CODE_LOCAL=0`** (`results/all_runs.csv`, set `chiplet_memory_code_remote`). Its interleaved-pages rows equal the first sweep exactly. Its first-touch rows equal the first sweep at 4 chiplets and differ by under 0.2% at 2.

## 4. Results

All runs are `sgemm_chain` with a chain of 3, total L2 held at 1 MB, and the link at old setting 20 and 32 B/cycle per lane (new 21 / 64) unless stated. "Cycles" is the sum of the three `LAUNCH` wall-clock counts. Dispatch is central (stock KMU), contiguous or interleaved (`VX_CFG_CHIPLET_DISPATCH` 0, 1, 2). "Interleaved pages" is the placement policy, which is separate from interleaved dispatch. Per-chiplet runs use the defaults: code local, seed 0, 2 hops. All runs passed. Every run is a row of `results/all_runs.csv`; the main sweep is also `results/chiplet_memory.csv`.

### 4.1 Hub memory against per-chiplet memory

The bracket is the change against hub memory under the same dispatch. Figure: `results/figures/hub_vs_per_chiplet.png`.

| Design point | Memory | Central | Contiguous | Interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | hub | 50,859 | 50,230 | 48,409 |
| | per-chiplet, interleaved pages | 50,196 (−1.3%) | 53,373 (+6.3%) | 50,451 (+4.2%) |
| | per-chiplet, first touch | 53,930 (+6.0%) | 54,523 (+8.5%) | 51,551 (+6.5%) |
| 4×4, 64×64 | hub | 173,002 | 170,318 | 158,527 |
| | per-chiplet, interleaved pages | 189,974 (+9.8%) | 174,738 (+2.6%) | 166,830 (+5.2%) |
| | per-chiplet, first touch | 186,224 (+7.6%) | 181,844 (+6.8%) | 170,173 (+7.3%) |
| | per-chiplet, first touch, 1 hop | 166,246 (−3.9%) | 167,224 (−1.8%) | 156,502 (−1.3%) |
| 4×8, 64×64 | hub | 92,441 | 88,002 | 83,493 |
| | per-chiplet, interleaved pages | 97,245 (+5.2%) | 89,071 (+1.2%) | 88,293 (+5.7%) |
| | per-chiplet, first touch | 101,784 (+10.1%) | 92,764 (+5.4%) | 91,728 (+9.9%) |

- **Routed through the hub, per-chiplet memory loses** in 17 of 18 comparisons, by 1.2–10.1%. It sends fewer messages over the link than hub memory, because local accesses do not cross: at 4×4 with contiguous dispatch, 2,313 link reads over the chain against hub memory's 3,936. But each remote access crosses twice, and that outweighs the saving.
- **Its smallest deficits are with contiguous dispatch and interleaved pages:** 1.2% at 4×8 and 2.6% at 4×4.
- **With a direct link it is ahead.** One crossing per remote access puts first touch 1.3–3.9% under hub memory.
- **With the link off the two are about equal.** 4×4, contiguous dispatch: hub 154,016, interleaved pages 153,913, first touch 156,849.
- **Interleaved dispatch is the fastest dispatch at 4 chiplets** under every memory model, and central dispatch the slowest.

### 4.2 Idle time, and central dispatch at 2 chiplets

Core-idle time as a share of core time. Figure: `results/figures/central_wins_2x4.png`.

| Design point | Memory | Central | Contiguous | Interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | hub | 0.33% | 0.14% | 0.15% |
| | per-chiplet, interleaved pages | 3.76% | 7.14% | 4.93% |
| | per-chiplet, first touch | 5.18% | 8.17% | 6.61% |
| 4×4, 64×64 | hub | 1.54% | 0.16% | 0.06% |
| | per-chiplet, interleaved pages | 3.86% | 0.10% | 0.42% |
| | per-chiplet, first touch | 2.17% | 3.49% | 2.98% |
| 4×8, 64×64 | hub | 6.19% | 0.26% | 0.19% |
| | per-chiplet, interleaved pages | 4.83% | 0.22% | 0.64% |
| | per-chiplet, first touch | 9.09% | 3.55% | 4.19% |

- **Per-chiplet memory makes chiplets run at different speeds.** A chiplet that holds the data it reads is faster than one that does not. Under hub memory every chiplet is equally far from everything, and the static splits idle under 0.3%.
- **The effect is largest at 2×4,** where a 32×32 matrix is exactly one page and so lives whole on one chiplet. Every dispatch mode idles 4–8% of core time there.
- **At 2×4 under interleaved pages, central dispatch is level with interleaved dispatch and ahead of contiguous:** 50,196 cycles, against 50,451 for interleaved dispatch and 53,373 for contiguous (6.3% more). The 0.5% between the first two is inside the noise of central dispatch: the order flips when timing changes by one cycle (§4.6). The lead over contiguous holds. Central dispatch's cores pull CTAs as they free up, so the faster chiplet takes more of them: its remote-read share is 41%, against 47% for the static splits.
- **Under first touch at 2×4 it is not the fastest.** Interleaved dispatch takes 51,551 cycles, central 53,930 and contiguous 54,523.
- **It does not hold at 4 chiplets.** There central dispatch is the slowest dispatch under every memory model, as it was under hub memory.
- **This is weaker than the first sweep suggested.** That sweep had central dispatch 3–9% ahead of both static splits at 2×4 under both placements. With code fetched locally the static splits gained 3% and most of the gap closed (§3.8).
- **Per-chiplet memory is still the first setting in the project where chiplets run at different speeds** without a slow link being added. That is the condition `c2_mode1_discussion.md` §6 says the coordinator needs.

### 4.3 Where the pages land

Pages homed on each chiplet after the last launch. Figure: `results/figures/page_homes.png`.

| Design point | Interleaved pages | First touch: central | First touch: contiguous | First touch: interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | 5 / 2 | 3 / 4 | 7 / 0 | 7 / 0 |
| 4×4, 64×64 | 5 / 4 / 4 / 3 | 14 / 0 / 2 / 0 | 8 / 4 / 2 / 2 | 16 / 0 / 0 / 0 |
| 4×8, 64×64 | 5 / 4 / 4 / 3 | 14 / 0 / 1 / 1 | 8 / 4 / 2 / 2 | 14 / 0 / 2 / 0 |

- **Under contiguous dispatch each chiplet keeps its own band.** A chiplet's band of the input and of the output is touched by that chiplet only, and lands there.
- **Shared pages go to one chiplet.** Matrix B is read by every chiplet. Under contiguous dispatch all four pages of B, and the argument page, land on chiplet 0.
- **Under central and interleaved dispatch almost everything is shared,** because every chiplet works on every row of tiles. One chiplet takes 14 to 16 of the 16 pages.

**Why one chiplet takes every shared page.** Traced at 4×4, 64×64, first launch (`logs/tiefix/placement_cl_*.txt`):

1. **A one-cycle stagger at the start.** All four chiplets fetch the one code page in the same cycle. The page has a single home, whose cache serves the four fetches one per cycle, in port order. So chiplet 0 starts one cycle ahead of chiplet 1, which is one ahead of chiplet 2, and so on.
2. **The argument page.** The chiplets reach it in cycles 920, 921, 922 and 923. Chiplet 0 takes it.
3. **The first page of B.** Under contiguous dispatch they reach it in cycles 1375 to 1378, again one apart, and chiplet 0 takes it.
4. **The lead grows.** Chiplet 0 now reads B locally while the others pay 84 cycles per miss. It reaches the next three pages of B first by 393, 745 and 1,150 cycles.
5. **One real tie.** Under central dispatch chiplets 0 and 1 reach the first page of B in the same cycle, and the hash decides. Seed 0 gives it to chiplet 0; seeds 1 to 3 give it to chiplet 1. The winner takes the rest either way.

- **A head start of one cycle is enough.** First touch feeds back on itself for data every chiplet reads in the same order: holding a page makes a chiplet faster through it, and so first to the next.
- **Without a link cost the pages spread.** With the link off a remote page costs nothing extra, so there is no feedback. First touch then leaves 8 / 5 / 0 / 1 pages under central dispatch and 7 / 4 / 3 / 2 under contiguous, where the link-on runs give 14 / 0 / 2 / 0 and 8 / 4 / 2 / 2.
- **The seed barely matters.** Seeds 0 to 3 were run at 4×4 under all three dispatch modes, and at 2×4 and 4×8 under contiguous dispatch. Contiguous and interleaved dispatch give identical cycles and pages for every seed. Only central dispatch at 4×4 changes: 186,224 cycles with pages 14/0/2/0 at seed 0, and 186,566 with 3/12/0/1 at seeds 1 to 3. That is a different winner and 0.2% in run time.
- **Which chiplet wins is arbitrary.** In this model the first cycle of lead comes from the order one cache serves four simultaneous code fetches, which is a shortcut in how local code is modeled (§5 item 10).
- **That one chiplet wins is better supported, but not proven.** Two things point to it: the one real tie, which a hash decides, ends the same way, and the pages spread once the link costs nothing. What is missing is a run where the chiplets do not start in lockstep. The second review would not quote "B on one chiplet" as a result about first touch until that is done.
- **This matches MCM-GPU's own measurement** that first touch on its own does not help: −4.7% for them (§2.2).

### 4.4 First touch against interleaved pages

First touch is slower than interleaved pages in 8 of 9 comparisons, by 2.0–7.4%. The exception is 4×4 with central dispatch, where it is 2.0% faster.

- **The cause is B, not the total traffic.** Every chiplet reads all of B. Under interleaved pages each chiplet has a quarter of B locally. Under first touch one chiplet has all of it and three have none. At 4×4 with contiguous dispatch the two send the same number of reads over the link (2,313 over the chain), but under first touch the three chiplets without B are slower than any chiplet under interleaved pages, and the static split waits for them: idle time is 3.5% against 0.1%.
- **The cold start is a small part with the link on.** Host uploads to pages without a home skip the caches (§3.3), so first touch starts its first kernel cold.

The two causes separated, at 4×4, 64×64, contiguous dispatch. "Cold" sends every host upload around the caches (`VORTEX_CP_NO_ALLOC_MIN=1`), so that hub memory and interleaved pages start their first kernel as cold as first touch does. Cycles are per kernel. Figure: `results/figures/cold_start.png`.

| Memory | Link on: kernels 1 / 2 / 3 | Link off: kernels 1 / 2 / 3 |
|---|---|---|
| Hub | 57,347 / 56,526 / 56,445 | 51,970 / 51,041 / 51,005 |
| Hub, cold | 60,461 / 56,588 / 56,445 | 54,757 / 51,022 / 51,005 |
| Interleaved pages | 58,492 / 58,127 / 58,119 | 51,924 / 51,005 / 50,984 |
| Interleaved pages, cold | 59,529 / 58,127 / 58,119 | 54,672 / 51,005 / 50,984 |
| First touch | 60,903 / 60,467 / 60,474 | 54,857 / 51,005 / 50,987 |

- **With the link off, the cold start is the whole difference.** It accounts for about 94% of first touch's excess over interleaved pages. Started equally cold, the three are within 0.4% of each other.
- **With the link on, it is about 15%.** The rest, about 2,350 cycles per kernel, persists in every kernel and comes from placement.
- **A fair comparison of the three** either starts all of them cold or uses kernels 2 and later. In steady state at this design point, interleaved pages are 2.9% behind hub memory and first touch 7.1%.

### 4.5 Larger matrices

4 chiplets × 4 cores, contiguous dispatch, link on, 2 hops. Link reads and writes are summed over the chain. Figure: `results/figures/n256_first_touch.png`.

| | Hub memory | Per-chiplet, interleaved pages | Per-chiplet, first touch |
|---|---|---|---|
| 128×128: cycles | 1,172,715 | 1,207,195 (+2.9%) | 1,222,914 (+4.3%) |
| 128×128: cores idle | 0.04% | 0.17% | 2.11% |
| 128×128: link reads / writes | 15,456 / 24,576 | 11,529 / 18,432 | 9,225 / 0 |
| 128×128: pages per chiplet | | 14 / 13 / 13 / 12 | 26 / 10 / 8 / 8 |
| 256×256: cycles | 9,740,423 | 10,515,370 (+8.0%) | 10,797,187 (+10.8%) |
| 256×256: cores idle | 0.05% | 1.56% | 4.87% |
| 256×256: link reads / writes | 249,665 / 98,304 | 187,272 / 73,728 | 171,150 / 0 |
| 256×256: pages per chiplet | | 50 / 49 / 49 / 48 | 98 / 32 / 34 / 32 |

At 256×256 each matrix is 256 KB, which is 64 pages, and one page is exactly one row of tiles. Under first touch, in the second kernel (the three kernels differ by a few percent, and the figure plots their mean):

| Chiplet | Pages homed | Local reads | Remote reads | Remote writes |
|---|---|---|---|---|
| 0 | 98 | about 20,800 | 17 | 0 |
| 1 | 32 | about 1,760 | about 18,950 | 0 |
| 2 | 34 | about 1,880 | about 18,940 | 0 |
| 3 | 32 | about 1,840 | about 18,950 | 0 |

- **The chained matrices shard cleanly under first touch.** Each chiplet owns 32 pages: its 16-page band in both buffers. Every write is local.
- **B does not shard.** All 64 pages of B sit on chiplet 0. For the other three chiplets about 91% of reads cross chiplets.
- **B is refetched.** Each of those chiplets fetches about 18,950 blocks of B per kernel, and B is 4,096 blocks. B alone is the size of a chiplet's whole L2 (256 KB), so it does not stay cached next to the other data.
- **Interleaved pages are still faster than first touch,** by 2.6% at 256×256 and 1.3% at 128×128. Under interleaved pages every chiplet sends about three quarters of its reads and writes across the link, which is more traffic in total, but no chiplet is much slower than another: cores idle 1.6% against 4.9%.
- **Hub memory's lead grows with the matrix.** Interleaved pages are 2.6% behind at 64×64, 2.9% at 128×128 and 8.0% at 256×256. At 256×256 the L2s no longer hold the working set: the reads they send to memory grow 16-fold from 128×128 for 4 times the data, and under per-chiplet memory three quarters of those cross twice.
- **The link is still about 1% used,** with a lane stalled on bandwidth in under 0.1% of cycles. Latency remains the only link cost that matters at this size.
- **Run time:** 5.2 to 5.6 minutes of simulation per 256×256 run.

### 4.6 How much the numbers move with a one-cycle change

Central dispatch hands out CTAs as cores free up, so which core gets which CTA depends on timing. To see how much that matters, the link latency setting was moved by one, to old 19 and 21 (new 20 and 22), for hub memory and for per-chiplet interleaved pages. Cycles for the chain at old settings 19 / 20 / 21. Figure: `results/figures/central_sensitivity.png`.

| Design point | Memory | Central | Contiguous | Interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | hub | 50,621 / 50,859 / 50,975 | 50,088 / 50,230 / 50,541 | 48,207 / 48,409 / 48,560 |
| | interleaved pages | 50,721 / 50,196 / 50,297 | 52,919 / 53,373 / 53,839 | 50,333 / 50,451 / 51,275 |
| 4×4, 64×64 | hub | 171,717 / 173,002 / 173,930 | 169,419 / 170,318 / 171,836 | 157,576 / 158,527 / 159,197 |
| | interleaved pages | 184,671 / 189,974 / 191,120 | 173,613 / 174,738 / 175,896 | 165,365 / 166,830 / 168,323 |
| 4×8, 64×64 | hub | 89,210 / 92,441 / 90,387 | 87,591 / 88,002 / 88,511 | 83,268 / 83,493 / 84,202 |
| | interleaved pages | 94,785 / 97,245 / 96,438 | 88,549 / 89,071 / 89,671 | 87,652 / 88,293 / 89,029 |

- **The static splits move smoothly.** Each step of one in the setting adds 0.2–1.6% and never subtracts.
- **Central dispatch jumps.** A step of one moves it by up to 3.6%, in either direction. At 4×8 under hub memory it takes 89,210, then 92,441, then 90,387 cycles.
- **Read a single central-dispatch number as good to about ±2%.** The static numbers are stable.

What this does to the claims so far:

- **Under hub memory, central dispatch is still the slowest dispatch** at every design point and every setting. It is 0.9–2.1% behind contiguous and 5.0–9.3% behind interleaved, except at 4×8 with setting 20, where it is 5.0% and 10.7% behind.
- **That exception is the run the earlier notes lean on.** The 6.2% idle time at 4×8 (`c2_mode2_link_discussion.md` §4.4) is 3.7% at setting 19 and 3.3% at setting 21. The mechanism described there stands; its size at 4×8 is about half of what setting 20 shows.
- **At 2×4 under interleaved pages, central and interleaved dispatch are level.** Central is 0.8% slower at setting 19, 0.5% faster at 20 and 1.9% faster at 21. It is 4.2–6.6% ahead of contiguous at all three.
- **At 4 chiplets under interleaved pages, central dispatch is the slowest at every setting,** by 6–9% against contiguous and 8–14% against interleaved.

## 5. Where the model falls short

1. **First touch gives shared data to whichever chiplet is first, and what makes one first here is an ordering detail** (§4.3). The simulator is deterministic and its chiplets start identical, so the first cycle of lead comes from the order one cache serves four simultaneous requests. Read "which chiplet holds B" as arbitrary. The concentration itself held across seeds.
2. **A local access is not timed exactly like hub memory when the cache pushes back.** The latency is equal, but the router holds one more waiting request per port than the hub's L3 input does. At 1 cluster a memory stress test took 35,030 cycles against 34,998 with 2 cores, and 35,248 against 35,273 with 4. `sgemm`, `vecadd` and `sgemm_chain` match exactly. The first review proposed a fix; it is not applied or tested.
3. **Fence messages are counted as link reads.** Under per-chiplet memory a fence is copied to every partition, and the remote copies are booked in `DATALINK` as reads. `MEMHOME` does not count them. For `sgemm_chain` the two agree exactly. For tests that fence often they do not, which matters if link reads are quoted as data traffic for claim 2.
4. **A per-chiplet build has more memory hardware than a hub build.** Each partition has a full copy of the platform DRAM model and a cache with as many banks and miss buffers as the hub's L3. At 4 chiplets that is 4 times the DRAM bandwidth. Only cache capacity is held equal. This favours per-chiplet memory, and it still loses at 2 hops. Measured later on headline figure 1's seven workloads with the link off, where nothing else differs: under the interleaved split per-chiplet memory is 0.2–0.6 points faster on the mean, up to 3.2 on `nw` and at most 0.7 on every other workload (`results/runs/equal_cores_wl/README.md`).
5. **Remote paths are private to the requester.** Requests from several chiplets to one home do not contend on that chiplet's link. This understates the cost when every shared page sits on one chiplet, and for write-heavy workloads: on `nw`, `lud` and `guassian`, which send 8–22 writes per read, it inflates per-chiplet memory's lead in headline figure 1. The hop count is also the same for every pair of chiplets, so a ring's unequal distances are not modeled.
6. **It inherited the link's quirks** until 2026-12-08: a crossing cost the latency setting plus 1, and the bandwidth setting was per lane. Both are fixed in `1e27fdd` ([link_settings_discussion.md](link_settings_discussion.md)); the runs here keep the old labels.
7. **First touch starts cold, and placement is free.** The cold first kernel is a consequence of how the model keeps one cache per page, not a cost a real design must pay. Assigning a page its home costs no cycles and moves no data. The first review sketched a sounder scheme, not built: give an uploaded page a provisional home where it is cached warm, and when a different chiplet touches it first, write it back, move it, and count the move.
8. **The 32×32 and 64×64 workloads are a handful of pages.** At 4 KB the 32×32 chain touches 7 pages and the 64×64 chain 16. Placement results at this granularity are coarse. Either shrink `VX_CFG_MEM_PAGE_SIZE` (256 B at 64×64 gives the 64 pages per matrix that 4 KB gives at 256×256) or run 256×256, which also brings cache capacity into play (§4.5).
9. **The two placements address a partition differently.** Interleaved partitions use a dense local address space, and first-touch partitions use global addresses. That can matter once a working set outgrows a partition's cache.
10. **Local code is a timing shortcut, not a copy.** The code page keeps one home, and all chiplets' fetches are served by that partition's cache at local cost. Two things differ from a real copy on each chiplet. Four chiplets fetching at once are served one per cycle, which is the one-cycle stagger of §4.3. And a line one chiplet has fetched is already cached for the others: in one trace 9 of 21 such fetches took 6 cycles where a local miss took 34 to 46. The second review found no simple fix.
11. **A local fetch can overtake an earlier remote request** from the same port to the same partition. It could return stale data only if a chiplet writes code. No program in the tree does. The second review gives a two-line patch; it is not applied or tested.
12. **A cache fill carries the fetch flag of the first miss only.** A data read that joins a pending fetch of the same 64 B block rides the local path for free, and a fetch that joins a data fill pays the link. It needs code and data in one block, which among the tests only `printf` has.
13. **A remote read of an uncached I/O address costs 1 cycle more than a hub crossing.** Read from the code, not measured.
14. **Not run:** more than 4 chiplets, 64-bit builds, and the graphics extensions.

## 6. What this means for the project

- **Decide which memory organization is the main one.** This is D9 in [engineering_decisions.md](engineering_decisions.md). All results before this note are for hub memory.
- **The hop count decides hub against per-chiplet.** State it with every per-chiplet result. Through the hub, hub memory wins by 1–10%; with direct chiplet-to-chiplet links, per-chiplet memory is 1–4% ahead.
- **First touch needs data that each chiplet touches alone.** It works for a chiplet's own band under contiguous dispatch, and it hurts for B. The local-view baseline under per-chiplet memory should be contiguous dispatch, with interleaved pages as the placement that is hard to beat on these GEMMs.
- **B is the open problem for placement.** It is read by every chiplet and stored by rows while each tile reads it by columns, so no page-level placement makes it local. The proposal's reference list has a paper aimed at this by its title (Chung et al., "Making locality-aware GEMM compatible with page-granularity placement on chiplet GPUs"); it has not been read for these notes.
- **Per-chiplet memory gives claim 3 an imbalance case without extra code,** but a modest one so far. Chiplets run at different speeds depending on where shared data lives. At 2×4 under interleaved pages the stock coordinator then draws level with the best static split and beats contiguous by 4–7%. It does not win anywhere else measured.
- **Quote central-dispatch numbers with their noise.** A one-cycle change in link latency moves them by up to 3.6% (§4.6). Comparisons against central dispatch need more than one timing point, here and in the earlier notes.
- **Data-aware placement (stretch goal 2) now has something to place against.** `c2_stock_discussion.md` §4.4 item 4 noted that uniform memory left it no home chiplet.

## Reproducing the runs

The sweep script takes the app and the build directory as options. Run it from the project folder:

```bash
scripts/sgemm_sweep.sh --app=sgemm_chain scripts/specs/chiplet_memory.txt results/chiplet_memory.csv
```

- `--build-dir=DIR` selects a build directory other than `vortex/build`, relative to `/work` in the container.
- `--timeout=SEC` raises the no-progress limit; 256×256 needs it. `--env='K=V'` sets the environment for every run.
- `--offline` rebuilds the CSV from existing logs without running anything.
- Afterwards, `scripts/strip_log.py --dir logs/sweeps/<set> results/runs/<set>` keeps each run's output in git, and `scripts/tabulate_runs.py` rebuilds `results/all_runs.csv` and the per-core, per-chiplet and per-link tables.

| Set in `results/all_runs.csv` | Spec in `scripts/specs/` | What it is |
|---|---|---|
| `chiplet_memory` | `chiplet_memory.txt` | The main sweep, 32 runs (§4.1–§4.3). Labels follow `c<chiplets>x<cores>_n<size>_{hub\|pc}[_{il\|ft}][_{h1\|nolink}]_d<dispatch>` |
| `chiplet_memory_code_remote` | `chiplet_memory_code_remote.txt` | The 23 per-chiplet runs with `-DVX_CFG_MEM_CODE_LOCAL=0` (§3.8) |
| `chiplet_memory_v1` | `chiplet_memory.txt` at Vortex `c0e8a1c` | The first sweep, before the two corrections |
| `chiplet_memory_seeds` | `chiplet_memory_seeds.txt` | First touch with seeds 1 to 3 (§4.3) |
| `cold_start_warm`, `cold_start_cold` | `cold_start.txt`, the second with `--env='VORTEX_CP_NO_ALLOC_MIN=1'` | The cold-start table (§4.4) |
| `chiplet_memory_large` | `chiplet_memory_large.txt`, with `--timeout=900` | 128×128 and 256×256 (§4.5) |
| `central_sensitivity` | `central_sensitivity.txt` | Link latency old 19 and 21 (new 20 and 22), hub memory and interleaved pages (§4.6) |
| `tiefix`, `verify2` | none; run by hand, commands in their `tools/` folders | The runs made while correcting the model, and the second review's runs |
| `numa`, `verify`, `probes` | none; run by hand, commands in their `tools/` folders | The implementer's and the first review's runs, and the first 256×256 runs, all before the corrections |

The specs in `scripts/specs/` are in the old meaning. On Vortex `1e27fdd` or later run their `_newlink` copies (`scripts/convert_link_specs.py`).

Each run's own output is `results/runs/<set>/<label>.txt`. Raw logs and debug traces are git-ignored, so they exist only in the working tree that ran them (`logs/`, including `logs/tiefix/` and `logs/verify2/` for the corrections and their review).

## Sources

- Arunkumar, Akhil, et al. "MCM-GPU: Multi-Chip-Module GPUs for Continued Performance Scalability." ISCA 2017. <https://research.nvidia.com/sites/default/files/publications/ISCA_2017_MCMGPU.pdf>
