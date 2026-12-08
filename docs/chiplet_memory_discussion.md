# Chiplet memory: hub memory against per-chiplet memory

Notes from adding a per-chiplet memory model and running the first comparison against the existing hub memory, 2026-12-08. Vortex at `e1f7fe9` (branch `chiplet`) plus the per-chiplet memory change, which is not committed yet. Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [c2_stock_discussion.md](c2_stock_discussion.md), [c2_mode1_discussion.md](c2_mode1_discussion.md) and [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md).

**Status of the model.** An independent review found no functional bug, and hub memory reproduces every earlier run line for line (§3.5, §3.7). The review found one small timing difference on local accesses, and showed that the model decides where first touch puts shared pages by a tie-break (§4.3). First-touch results for shared data are provisional for that reason. The fixes the review proposed are not applied.

## Summary

- **The simulator now has two memory organizations.** Hub memory is the existing model: one shared L3 and one DRAM at the hub. Per-chiplet memory is new: each compute chiplet has its own memory-side cache and DRAM, and the hub holds only the coordinator. `VX_CFG_CHIPLET_MEMORY` selects between them (§1, §3).
- **MCM-GPU's two scheduling policies are already in the simulator.** Its centralized baseline is the stock KMU, and its distributed scheduling is contiguous dispatch. Its L1.5 cache is structurally our cluster L2. Its third method, first-touch page placement, needs per-chiplet memory, which is why the new model exists (§2).
- **Hub memory is faster when a remote access routes through the hub.** With 2 link crossings per remote access, per-chiplet memory is slower than hub memory in 17 of 18 comparisons, and by 3–12% in 16 of them. With a direct chiplet-to-chiplet link (1 crossing) it is 0.4–1.5% faster (§4.1).
- **At 2 chiplets × 4 cores, central dispatch is the fastest of the three under per-chiplet memory.** It beats the static splits by 3–9%, the reverse of the hub-memory order. It is the first configuration in the project where the stock coordinator wins. It does not hold at 4 chiplets (§4.2).
- **First touch is slower than interleaved pages in every run.** The chained matrices land where they are used, but matrix B is needed whole by every chiplet and lands on one of them. The chiplets without B are slower, and a static split waits for them (§4.3, §4.4).
- **Which chiplet takes the shared pages is decided by a tie-break in the model, not by the workload.** Every chiplet fetches the first code page in the same cycle; the winner then stays ahead and takes every later shared page. "First touch puts everything on one chiplet" is therefore not yet a finding about first touch (§4.3).
- **At 256×256 the chained matrices shard cleanly and B does not.** Each chiplet owns exactly its band of both buffers and every write is local. All of B sits on one chiplet, and for the other three about 91% of reads cross chiplets (§4.5).
- **The comparison has known biases.** Each chiplet's memory has a full copy of the DRAM model, so a 4-chiplet build has 4 times the hub's DRAM bandwidth. At 4 KB pages these workloads touch only 7 to 16 pages (§5).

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
- **Link calibration for D8.** 768 GB/s at 1 GHz for 64 SMs is 12 B/cycle per SM. Scaled per core, a chiplet of 4–8 cores gets 48–96 B/cycle. The placeholder used so far (64 B/cycle per chiplet, 21 cycles per crossing) sits in that range.
- **A regime difference.** Their link is the bottleneck: memory-intensive applications lose 40% at 768 GB/s against 6 TB/s (§3.3.2). Ours is under 2% used, so latency is the only link cost that shows.

## 3. The per-chiplet memory model

### 3.1 Settings

All four are in `VX_config.toml:404-420`.

| Setting | Default | Meaning |
|---|---|---|
| `VX_CFG_CHIPLET_MEMORY` | 0 | 0: hub memory, unchanged. 1: per-chiplet memory |
| `VX_CFG_MEM_PLACEMENT` | 0 | 0: interleaved, page p is homed at chiplet p % C. 1: first touch |
| `VX_CFG_MEM_PAGE_SIZE` | 4096 | Placement granule in bytes. A power of two, at least 64 |
| `VX_CFG_MEM_REMOTE_HOPS` | 2 | Link crossings each way for a remote access. 2 routes through the hub; 1 is a direct chiplet-to-chiplet link |

The last three matter only when `VX_CFG_CHIPLET_MEMORY=1`.

### 3.2 What it models

- **One memory partition per chiplet.** Each is a memory-side cache in front of its own DRAM model. The cache is the L3 model at `VX_CFG_L3_SIZE` / C, so total capacity matches hub memory. All partitions back onto one RAM: there is one global address space.
- **Every page has one home.** Interleaved placement fixes it by address. First touch homes a page at the chiplet whose core first references it during a kernel, and the home never changes afterwards. Host uploads do not place pages.
- **A local access costs no link.** A request for a page homed on the requester's own chiplet has the timing of a hub-memory build with the data link off.
- **A remote access crosses the data link** `VX_CFG_MEM_REMOTE_HOPS` times each way. Each crossing costs what one crossing costs under hub memory in the same build. With the link at setting 20, a crossing is 21 cycles (`c2_mode2_link_discussion.md` §2.2), so a remote access through the hub adds 84 cycles for the round trip.
- **With the link off, remote accesses are free,** as crossings are under hub memory.
- **Host traffic is free,** as it is under hub memory. It reaches the page's home partition without crossing a link.
- **Atomics execute at the home partition's cache,** which is the last-level cache for that address.

### 3.3 How it is built

The code is in `sim/simx/mem_home.h` (new) and `sim/simx/processor.cpp`.

- **Partitions.** C DRAM models (`processor.cpp:95-104`) and C L3 caches (`processor.cpp:257`), where hub memory builds one of each.
- **The router** (`MemHomeRouter`, `mem_home.h:78`) sits between every cluster's L2 memory ports and the partitions. It is the only owner of the page-home table. Every request from a chiplet or from the host passes through it and is sent to the page's home.
- **The return side** (`MemHomeReturn`, `mem_home.h:315`) brings each partition's responses back to the port that asked.
- **Remote paths.** Each L2 memory port has its own request path and response path of `VX_CFG_MEM_REMOTE_HOPS` link lanes. They are the same `BwLink` lanes hub memory uses, so they print the same `DATALINK` lines. Each remote message is counted once.
- **Interleaved placement uses a dense local address space per partition** (`mem_home.h:40`). Without it, the address bits that select the partition would be constant inside a partition and most of its cache sets would go unused.
- **What counts as the first touch.** It is the first request for the page to reach the router from any chiplet's L2. When several arrive in the same cycle, a priority that rotates with the cycle number picks one (`mem_home.h:162`). §4.3 shows how much rides on that.
- **First touch needs one extra rule to keep a page in exactly one cache.** The host uploads data before any chiplet has touched it. Until a page has a home, host traffic to it goes around every cache, straight to DRAM (`mem_home.h:249-261`). Each launch also waits for those writes to land before it starts (`processor.cpp:708-712`). The cost is that uploaded data starts cold in the first kernel (§4.4).
- **Launch boundaries.** Flushes, kept lines and the end-of-launch check run over every partition.

### 3.4 Output

In per-chiplet mode each launch prints, after the `DATALINK` lines:

```
MEMHOME: mode=per-chiplet, placement=first-touch, page_size=4096, remote_hops=2, partitions=4
MEMHOME: chiplet=0 pages=32 local_rd=1828 local_wr=8192 remote_rd=18971 remote_wr=0
```

The read and write counts are per launch: memory requests leaving that chiplet's L2, split by whether the page's home is the same chiplet. `pages` is cumulative: the pages referenced so far whose home is that chiplet. It includes code and argument pages.

### 3.5 Hub memory is unchanged

With `VX_CFG_CHIPLET_MEMORY=0` the build has the same objects as before. These were checked before the change, after it, and again as the 9 hub rows of the sweep:

| Run | Expected | Measured |
|---|---|---|
| `sgemm -n16`, 2 clusters | 9,884 cycles, 7,520 instructions | same |
| `sgemm_chain`, 2 clusters | 9,887 / 9,793 / 9,791 | same |
| `sgemm_chain`, 2 clusters, link | 31,499; 80 link reads per launch | same |
| 2×4, 32×32, link, dispatch 0 / 1 / 2 | 50,859 / 50,230 / 48,409 | same |
| 4×4, 64×64, link, dispatch 0 / 1 / 2 | 173,002 / 170,318 / 158,527 | same |
| 4×8, 64×64, link, dispatch 0 / 1 / 2 | 92,441 / 88,002 / 83,493 | same |
| 4×4, 64×64, link off, dispatch 0 / 1 / 2 | 153,339 / 154,016 / 149,879 | same |

The review also compared whole program output with the earlier logs, for nine runs including three with `--perf` counters. No line differs. Hub mode builds the same objects with the same names, order and connections as before.

### 3.6 What does not build

These fail at compile time with a message (`sim/simx/constants.h:146-171`): per-chiplet memory without the L3, with virtual memory on, with an L3 size that does not split evenly (3 clusters need `VX_CFG_L3_SIZE=1572864`), with a page size under 64, or with 0 hops.

### 3.7 What the independent review checked

- **Correctness.** 54 runs of 18 regression tests under three per-chiplet configurations, plus larger cases: all passed. The tests cover atomics, fences, global barriers, I/O addresses and several kernels, with 2, 3 and 4 chiplets, page sizes of 64 B to 4 KB, 1 to 3 hops and both placements. The multi-threaded simulator gives the same cycles as the serial one.
- **One home per page.** An audit of five debug traces under first touch found no request served by a partition other than the page's home, including with pages smaller than a cache line. Interleaved placement has one home by construction.
- **Remote cost.** Measured per message at link setting 20: 21 cycles on the request path at 1 hop and 42 at 2 hops, and 21 per hop on the response path. One hub-memory crossing is also 21. `DATALINK` counts each remote message once, and equals the `MEMHOME` remote counts.
- **Local cost.** At 1 cluster every access is local, so per-chiplet memory should match hub memory. It matches exactly for `sgemm`, `vecadd` and `sgemm_chain`. A memory stress test differs by under 0.1% (§5, item 2).
- **Counts.** Under the static dispatch modes, local plus remote requests equal hub memory's link counts exactly.

## 4. Results

All runs are `sgemm_chain` with a chain of 3, total L2 held at 1 MB, and the link at setting 20 and 32 B/cycle per lane unless stated. "Cycles" is the sum of the three `LAUNCH` wall-clock counts. Dispatch is central (stock KMU), contiguous or interleaved (`VX_CFG_CHIPLET_DISPATCH` 0, 1, 2). "Interleaved pages" is the placement policy, which is separate from interleaved dispatch. All 32 sweep runs passed. The table is `results/chiplet_memory.csv`.

### 4.1 Hub memory against per-chiplet memory

The bracket is the change against hub memory under the same dispatch.

| Design point | Memory | Central | Contiguous | Interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | hub | 50,859 | 50,230 | 48,409 |
| | per-chiplet, interleaved pages | 50,560 (−0.6%) | 55,030 (+9.6%) | 52,075 (+7.6%) |
| | per-chiplet, first touch | 51,132 (+0.5%) | 55,966 (+11.4%) | 53,484 (+10.5%) |
| 4×4, 64×64 | hub | 173,002 | 170,318 | 158,527 |
| | per-chiplet, interleaved pages | 183,982 (+6.3%) | 176,210 (+3.5%) | 167,462 (+5.6%) |
| | per-chiplet, first touch | 192,837 (+11.5%) | 183,437 (+7.7%) | 172,221 (+8.6%) |
| | per-chiplet, first touch, 1 hop | 170,390 (−1.5%) | 167,986 (−1.4%) | 157,820 (−0.4%) |
| 4×8, 64×64 | hub | 92,441 | 88,002 | 83,493 |
| | per-chiplet, interleaved pages | 95,837 (+3.7%) | 90,652 (+3.0%) | 89,684 (+7.4%) |
| | per-chiplet, first touch | 103,412 (+11.9%) | 94,352 (+7.2%) | 92,862 (+11.2%) |

- **Routed through the hub, per-chiplet memory loses.** It sends fewer messages over the link than hub memory, because local accesses do not cross. At 4×4 with contiguous dispatch it sends 2,376 link reads over the chain against hub memory's 3,936. But each remote access crosses twice, and that outweighs the saving.
- **With a direct link it is slightly ahead.** One crossing per remote access gives 0.4–1.5% under hub memory for first touch. Interleaved pages with central dispatch and 1 hop takes 161,735 cycles, 6.5% under hub memory.
- **With the link off the two are about equal.** 4×4, contiguous dispatch: hub 154,016, interleaved pages 153,913, first touch 156,849.
- **Interleaved dispatch is still the fastest dispatch at 4 chiplets** under every memory model.

### 4.2 Idle time, and where central dispatch wins

Core-idle time as a share of core time:

| Design point | Memory | Central | Contiguous | Interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | hub | 0.33% | 0.14% | 0.15% |
| | per-chiplet, interleaved pages | 0.66% | 8.40% | 6.05% |
| | per-chiplet, first touch | 1.99% | 9.28% | 8.19% |
| 4×4, 64×64 | hub | 1.54% | 0.16% | 0.06% |
| | per-chiplet, interleaved pages | 1.21% | 0.21% | 0.32% |
| | per-chiplet, first touch | 4.47% | 3.69% | 3.25% |
| 4×8, 64×64 | hub | 6.19% | 0.26% | 0.19% |
| | per-chiplet, interleaved pages | 3.16% | 0.55% | 0.93% |
| | per-chiplet, first touch | 8.66% | 3.89% | 4.50% |

- **At 2×4, central dispatch is the fastest dispatch under per-chiplet memory,** by 3–9% over the static splits. Under hub memory it was the slowest.
- **The static splits idle 6–9% of core time there.** A 32×32 matrix is exactly one page, so each matrix lives whole on one chiplet (§4.3). One chiplet is close to its data and the other is not. The static splits give both the same number of CTAs and wait for the slower one.
- **Central dispatch adapts.** Its cores pull CTAs as they free up, so the faster chiplet takes more of them. Under first touch its share of remote reads falls to 44%, against 50% for the static splits.
- **It does not hold at 4 chiplets.** There central dispatch is the slowest dispatch under every memory model, as it was under hub memory.
- **The result does not depend on the tie-break of §4.3.** It holds under interleaved pages, where placement is fixed by address.
- **Per-chiplet memory is the first setting in the project where chiplets run at different speeds.** That is the condition `c2_mode1_discussion.md` §6 says the coordinator needs. Here it arises from where the data lives, with no slow link added.

### 4.3 Where the pages land

Pages homed on each chiplet after the last launch:

| Design point | Interleaved pages | First touch: central | First touch: contiguous | First touch: interleaved |
|---|---|---|---|---|
| 2×4, 32×32 | 5 / 2 | 0 / 7 | 0 / 7 | 0 / 7 |
| 4×4, 64×64 | 5 / 4 / 4 / 3 | 16 / 0 / 0 / 0 | 10 / 2 / 2 / 2 | 16 / 0 / 0 / 0 |
| 4×8, 64×64 | 5 / 4 / 4 / 3 | 15 / 0 / 0 / 1 | 10 / 2 / 2 / 2 | 16 / 0 / 0 / 0 |

- **Under central and interleaved dispatch, first touch piles everything onto one chiplet.** Every page is used by every chiplet, so whichever chiplet gets there first takes it.
- **Under contiguous dispatch each chiplet keeps its own band.** At 4×4 the 2 pages per chiplet are its band of the two chained buffers. The chiplet with 10 also holds B and the code and argument pages.
- **Which chiplet wins varies.** B lands on chiplet 0 at 64×64, chiplet 2 at 128×128 and chiplet 1 at 256×256.

**The winner is picked by a tie-break.** The review traced it (debug traces at 4×4, 32×32):

1. **A perfect tie.** Every core issues its first instruction fetch in the same cycle, under central dispatch too. All four chiplets' requests for the first code page reach the router together.
2. **The tie-break chooses.** The router's priority rotates with the cycle number (`mem_home.h:162`), so the winner depends on which cycle the tie falls on. The order in which the KMU starts cores does not decide it.
3. **The lead grows.** With the link on, the winner fetches code and arguments locally while the others pay 84 cycles per miss. Its lead goes from 50 to 156 to 1,121 cycles, and it wins every later race for a shared page.
4. **With the link off, chiplet index decides.** Each chiplet reaches a shared page one cycle after the one before it, so chiplet 0 takes them all.

So "first touch puts every shared page on one chiplet" is how this model resolves ties. It is not a finding about first touch.

- **What is not affected:** a chiplet's own band under contiguous dispatch. Only one chiplet ever touches it.
- **What is affected:** where B, the code and the argument pages go under every dispatch mode, and every page under central and interleaved dispatch.
- **The review's suggestions, none applied:** home code and read-only argument pages by interleave, break ties by a hash of the page, and check sensitivity to start skew before quoting first-touch results for shared data.

### 4.4 First touch against interleaved pages

First touch is slower than interleaved pages in all 9 comparisons, by 1–8%.

- **It does what MCM-GPU describes for a chiplet's own data.** At 128×128 with contiguous dispatch every write becomes local (0 remote writes per launch, against 6,144 under interleaved pages), and remote reads fall 20% (3,096 against 3,864).
- **It is still slower there:** 1,224,517 cycles, against 1,208,693 for interleaved pages and 1,172,715 for hub memory.
- **The cause is B, not the total traffic.** Every chiplet reads all of B. Under interleaved pages each chiplet has a quarter of B locally. Under first touch one chiplet has all of it and three have none. Those three are slower than any chiplet under interleaved pages, and the static split waits for them: idle time at 128×128 is 2.1% under first touch and 0.2% under interleaved pages. This reading fits the idle times and page counts; it is not isolated further.
- **The cold start is a small part with the link on.** Host uploads to pages without a home skip the caches (§3.3), so the first kernel starts cold. With the link on, the first kernel is at most 6% slower than the later ones, and under 1% in most runs.
- **In steady state first touch is still behind.** At 4×4 with contiguous dispatch, launches 2 and 3 average 61,056 cycles against 58,697 for interleaved pages.

The review separated the two causes at 4×4, 64×64, contiguous dispatch. "Cold" forces every host upload around the caches (`VORTEX_CP_NO_ALLOC_MIN=1`), so that hub memory and interleaved pages start their first kernel as cold as first touch does. Cycles are per kernel.

| Memory | Link on: kernels 1 / 2 / 3 | Link off: kernels 1 / 2 / 3 |
|---|---|---|
| Hub | 57,347 / 56,526 / 56,445 | 51,970 / 51,041 / 51,005 |
| Hub, cold | 60,461 / 56,588 / 56,445 | 54,757 / 51,022 / 51,005 |
| Interleaved pages | 58,817 / 58,714 / 58,679 | 51,924 / 51,005 / 50,984 |
| Interleaved pages, cold | 59,863 / 58,714 / 58,679 | 54,672 / 51,005 / 50,984 |
| First touch | 61,324 / 61,055 / 61,058 | 54,857 / 51,005 / 50,987 |

- **With the link off, the cold start is the whole difference.** It accounts for about 94% of first touch's excess over interleaved pages. Started equally cold, the three are within 0.4% of each other.
- **With the link on, it is about 14%.** The rest, about 2,360 cycles per kernel, persists in every kernel and comes from placement: B, the code and the arguments all sit on one chiplet. The other three each make 264 remote reads per kernel, against about 200 under interleaved pages, and the run waits for the slowest chiplet.
- **A fair comparison of the three** either starts all of them cold or uses kernels 2 and later.

### 4.5 256×256

At 256×256 each matrix is 256 KB, which is 64 pages, and one page is exactly one row of tiles. Per-chiplet memory, first touch, contiguous dispatch, 4×4, link on, 2 hops:

| Chiplet | Pages homed | Local reads per kernel | Remote reads per kernel | Remote writes |
|---|---|---|---|---|
| 0 | 32 | about 1,830 | about 19,000 | 0 |
| 1 | 98–100 | about 20,900 | 0 | 0 |
| 2 | 32 | about 1,790 | about 19,000 | 0 |
| 3 | 32 | about 1,750 | about 19,000 | 0 |

- **The chained matrices shard cleanly.** Each chiplet owns 32 pages: its 16-page band in both buffers. Every write is local.
- **B does not shard.** All 64 pages of B sit on chiplet 1. For the other three chiplets about 91% of reads cross chiplets. Which chiplet holds B, and that a single chiplet holds all of it, follows from the tie-break of §4.3.
- **B is refetched.** Each chiplet fetches about 19,000 blocks of B per kernel, and B is 4,096 blocks. B alone is the size of a chiplet's whole L2 (256 KB), so it does not stay cached next to the other data.
- **Cycles:** 10,802,248 for the chain, with the three kernels within 0.2% of each other. Cores idle about 5% of the time.
- **The link is still under 1% used,** with almost no bandwidth stalls. Latency remains the only link cost that matters at this size.
- **Run time:** 5 minutes 40 seconds, rebuild included.

**Against hub memory.** The same configuration with hub memory (`logs/probe_n256_hub_d1.log`):

| | Hub memory | Per-chiplet, first touch |
|---|---|---|
| Kernel 1 | 3,254,383 | 3,603,404 (+10.7%) |
| Kernel 2 | 3,243,451 | 3,601,345 (+11.0%) |
| Kernel 3 | 3,242,589 | 3,597,499 (+10.9%) |
| Chain of 3 | 9,740,423 | 10,802,248 (+10.9%) |
| Reads leaving the L2s per kernel | about 83,100, all across the link once | about 83,400, of which 57,100 cross twice |
| Writes across the link per kernel | 32,768 | 0 |
| Cores idle | under 0.1% | about 5% |

- **Hub memory is about 11% faster here.** The L2s send the same number of reads to memory under both. Per-chiplet memory keeps a third of them and every write off the link, but the rest cross twice.
- **The idle time is the other difference.** Under hub memory every chiplet is equally far from B and the cores finish together. Under first touch the three chiplets without B set the pace.

## 5. Where the model falls short

1. **First touch's placement of shared pages rests on a tie-break** (§4.3). Every first-touch number that involves B, the code or the argument pages is provisional until the tie-break is changed or its sensitivity is measured.
2. **A local access is not timed exactly like hub memory when the cache pushes back.** The latency is equal, but the router holds one more waiting request per port than the hub's L3 input does. At 1 cluster a memory stress test took 35,030 cycles against 34,998 with 2 cores, and 35,248 against 35,273 with 4. `sgemm`, `vecadd` and `sgemm_chain` match exactly. The review proposed a fix; it is not applied or tested.
3. **Fence messages are counted as link reads.** Under per-chiplet memory a fence is copied to every partition, and the remote copies are booked in `DATALINK` as reads. `MEMHOME` does not count them. For `sgemm_chain` the two agree exactly. For tests that fence often they do not, which matters if link reads are quoted as data traffic for claim 2.
4. **A per-chiplet build has more memory hardware than a hub build.** Each partition has a full copy of the platform DRAM model and a cache with as many banks and miss buffers as the hub's L3. At 4 chiplets that is 4 times the DRAM bandwidth. Only cache capacity is held equal. This favours per-chiplet memory, and it still loses at 2 hops.
5. **Remote paths are private to the requester.** Requests from several chiplets to one home do not contend on that chiplet's link. This understates the cost when every page sits on one chiplet. The hop count is also the same for every pair of chiplets, so a ring's unequal distances are not modeled.
6. **It inherits the link's quirks.** A crossing costs the latency setting plus 1, and the bandwidth setting is per lane (`c2_mode2_link_discussion.md` §2.2). Two hops double the extra cycle.
7. **First touch starts cold, and placement is free.** The cold first kernel is a consequence of how the model keeps one cache per page, not a cost a real design must pay. Assigning a page its home costs no cycles and moves no data. The review sketched a sounder scheme, not built: give an uploaded page a provisional home where it is cached warm, and when a different chiplet touches it first, write it back, move it, and count the move.
8. **The workloads are a handful of pages.** At 4 KB the 32×32 chain touches 7 pages and the 64×64 chain 16. Placement results at this granularity say little. Either shrink `VX_CFG_MEM_PAGE_SIZE` (256 B at 64×64 gives the 64 pages per matrix that 4 KB gives at 256×256) or run 256×256, which also brings cache capacity into play (§4.5).
9. **The two placements address a partition differently.** Interleaved partitions use a dense local address space, and first-touch partitions use global addresses. That can matter once a working set outgrows a partition's cache. It is not checked at 256×256.
10. **A remote read of an uncached I/O address costs 1 cycle more than a hub crossing.** Read from the code, not measured.
11. **Not run:** more than 4 chiplets, 64-bit builds, and the graphics extensions.

## 6. What this means for the project

- **Decide which memory organization is the main one.** This is D9 in [engineering_decisions.md](engineering_decisions.md). All earlier results are for hub memory.
- **The hop count decides hub against per-chiplet.** State it with every per-chiplet result. Through the hub, hub memory wins; with direct chiplet-to-chiplet links, per-chiplet memory is level or slightly ahead.
- **Per-chiplet memory gives claim 3 an imbalance case without extra code.** Chiplets run at different speeds depending on where shared data lives, and at 2×4 the stock coordinator beats both static splits. The slow-chiplet experiment in the proposal was meant to create this condition with a slower link.
- **Under per-chiplet memory the local-view baseline should be contiguous dispatch with first touch.** That is MCM-GPU's design, and it is the one case where placement does not depend on the tie-break for a chiplet's own data.
- **Fix or bound the tie-break before using first-touch numbers for shared data** (§4.3, §5 item 1). Until then, the results that stand are the hub against interleaved-pages comparison, the hop-count effect, and the clean sharding of the chained matrices.
- **B is the open problem for placement.** It is read by every chiplet and stored by rows while each tile reads it by columns, so no page-level placement makes it local. The proposal's reference list has a paper aimed at this by its title (Chung et al., "Making locality-aware GEMM compatible with page-granularity placement on chiplet GPUs"); it has not been read for these notes.
- **Data-aware placement (stretch goal 2) now has something to place against.** `c2_stock_discussion.md` §4.4 item 4 noted that uniform memory left it no home chiplet.

## Reproducing the runs

The sweep script takes the app and the build directory as options. Run it from the project folder:

```bash
scripts/sgemm_sweep.sh --app=sgemm_chain scripts/specs/chiplet_memory.txt results/chiplet_memory.csv
```

- `--build-dir=DIR` selects a build directory other than `vortex/build`, relative to `/work` in the container.
- `--offline` rebuilds the CSV from existing logs without running anything.
- The spec's labels follow `c<chiplets>x<cores>_n<size>_{hub|pc}[_{il|ft}][_{h1|nolink}]_d<dispatch>`.
- The CSV's new columns are the link counters, the `MEMHOME` totals, pages per chiplet, idle percentage and cycles per launch.

A single run, here the 256×256 one of §4.5:

```bash
./container.sh exec "cd vortex/build && CONFIGS='-DVX_CFG_L2_SIZE=262144 -DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 -DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32' ./ci/blackbox.sh --driver=simx --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --perf=5 --args=-n256"
```

Logs are git-ignored, so they exist only in the working tree that ran them.

| Logs | Runs |
|---|---|
| `logs/sweeps/chiplet_memory/<label>.log` | The 32 sweep runs (§4.1–§4.3) |
| `logs/numa/n128_hub_d1.log`, `n128_il_d1.log`, `n128_ft_d1.log` | 128×128, 4×4, contiguous dispatch (§4.4) |
| `logs/numa/shp_il_d0_hop1.log` | Interleaved pages, central dispatch, 1 hop (§4.1) |
| `logs/probe_n256_pc_ft_d1.log`, `logs/probe_n256_hub_d1.log` | 256×256 (§4.5) |
| `logs/verify/` | The independent review's runs and traces (§3.7), with a summary file per batch. `n1_*_noalloc.log` are the cold-start runs of §4.4 |

## Sources

- Arunkumar, Akhil, et al. "MCM-GPU: Multi-Chip-Module GPUs for Continued Performance Scalability." ISCA 2017. <https://research.nvidia.com/sites/default/files/publications/ISCA_2017_MCMGPU.pdf>
