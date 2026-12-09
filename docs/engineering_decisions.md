# Engineering Decisions

Arjun Ganesan, Ernest Wang. Started 2026-11-15.

This file records the design decisions for the SimX study in [the v2 proposal](CS254A%20Project%20Proposal%20v2.md). Each entry gives the question, what the stock code does, the options and a recommendation. An entry stays **Proposed** until we both agree. It then becomes **Accepted** (with the date) or **Rejected**. If a decision changes the plan, update the proposal and its milestones as well.

Numbers marked as estimates are back-of-envelope figures. Check them against measured counters once those exist.

## Summary

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Should we model the gap between kernels? | Add a minimal on-device kernel queue to the core plan. Built (2026-12-08) as a per-kernel boundary model; under a fair barrier it does not separate the builds | Proposed |
| D2 | Which dispatch policies do we compare? | Add "chunk, then rebalance the tail" as the coordinator policy. Built (2026-12-08) as mode 3; beats every fixed-rule split with one slow chiplet, which a compiled split matches (D10) | Proposed |
| D3 | What CTA message format goes over the control link? | Kernel descriptor once per chiplet, then ~16 B per CTA | Proposed |
| D4 | How does the static (local-view) baseline split the grid? | Build contiguous and interleaved; contiguous is the main baseline | Proposed |
| D5 | What stays the same across builds? | Total cores, total L2 capacity and the L3; L2 and L3 on in every build | Proposed |
| D6 | How big is each CTA? | One CTA per core as the main case; one-warp CTAs as a sensitivity point | Proposed |
| D7 | How do we test claims 1 and 2? | Analytical model first, then a few targeted runs | Proposed |
| D8 | What design space do we explore, and how do real link technologies map onto SimX? | Link technology, chiplet count, cores per chiplet and cache hierarchy, one factor at a time then a small factorial; bandwidth scaled per core | Proposed |
| D9 | Where does the memory sit: on the hub or on each compute chiplet? | Report both; hub memory stays the main configuration; state the hop count with every per-chiplet result | Proposed |
| D10 | Does the local view get a compiled (weighted or profile-guided) split? | Yes: report the fixed rules and the best compiled split; claim 3 must beat both | Proposed |

## Background: what stock SimX does

The decisions below rely on these facts from Vortex `ca18837`. Paths are relative to `vortex/`.

- **Hierarchy.** The processor contains clusters, clusters contain sockets, and sockets contain cores. `NUM_CORES` counts cores per cluster.
  - Each cluster has a private L2 (1 MB by default, `VX_config.toml:331`).
  - All clusters share the L3 (2 MB, `VX_config.toml:356`).
  - Both caches pass requests straight through unless `--l2cache` or `--l3cache` is set.
- **KMU.** There is one global KMU at processor level (`sim/simx/kmu/kmu.cpp`). It sends one CTA per cycle to the next ready core, going round-robin from a pointer (`kmu.cpp:138`). Cores are numbered cluster by cluster (`processor.cpp:85`), so the pointer walks every core in cluster 0, then every core in cluster 1, and so on.
- **Credits.**
  - Each core holds at most `LAUNCH_CREDITS = 2` CTAs that it has not yet admitted (`kmu.h:58`).
  - A credit goes back to the KMU when the core *admits* the CTA (`cta_dispatcher.cpp:193`), not when the CTA finishes.
  - The KMU never learns when a CTA finishes.
- **CTA message.** `kmu_req_t` (`kmu.h:23`) has 98 B of fields. Only `cta_id`, `block_idx` and `is_first_of_cluster` (about 17 B) change from one CTA to the next. The rest is the same for the whole kernel.
- **Links.**
  - The KMU lanes and the credit returns are 1-cycle register slices (`processor.cpp:78`).
  - The existing `L1_LINK_LATENCY` and `L2_LINK_LATENCY` settings (both 0) model links *inside* a cluster, such as socket to L2 (`cluster.cpp:124`).
  - The L2-to-L3 path, where our data link goes, has no delay setting.
- **Kernel end.** The simulator ends a launch by polling every cluster until all are idle (`processor.cpp:315`). No completion message crosses any link.
- **Separate kernels.** Each launch is a separate `run()`. Between launches, everything except the L3 and DRAM is reset, and host time is zero.
- **CTA size.**
  - `vx_device_max_occupancy_grid` (`sw/runtime/common/runtime_helpers.cpp:20`) sets the block to `NUM_THREADS × NUM_WARPS`. That is 4×4 by default and fills a core.
  - So only one CTA runs on a core at a time.
  - `sgemm -n N` therefore launches N²/16 CTAs, and each computes a 4×4 output tile.
- **Smoke test** (`logs/smoke-test.log`, 16×16 `sgemm`):
  - 1 cluster × 1 core, no L2 or L3: 18,357 cycles.
  - 2 clusters × 1 core, with L2 and L3: 9,884 cycles.
  - The two runs differ in core count *and* in cache hierarchy, so they are not a valid comparison.

## D1. Should we model the gap between kernels?

**Question.** The proposal is motivated by launch overhead in chains of small GEMMs. Should the core study model the time between kernels, or only the time within each kernel?

**Context.**
- Stock SimX does not model the gap between kernels: host time is zero, each kernel is a separate `run()`, and caches are reset in between.
- The core plan therefore measures only start-up and tail idle time inside each kernel.
- The between-kernel gap is the largest launch cost on real hardware. In the current plan it only appears in stretch goal 1.
- That gap is also where the coordinator argument is strongest. To start kernel N+1, something must know that every CTA of kernel N has finished on every chiplet.
  - The coordinator can count completions in one place.
  - Per-chiplet KMUs need a barrier across chiplets over the links, or a round trip to the host.

**Options.**
- (a) **Keep the current scope.** The report states that only overhead within a kernel is measured.
- (b) **Fixed host delay.** Add a fixed launch delay per kernel to every build. This is easy, but it adds the same constant to every build, so it cannot tell them apart.
- (c) **Minimal on-device queue:**
  - The host enqueues several kernel descriptors before a single start. The KMU holds them.
  - When a CTA's last warp retires, it sends a completion message back over the control link. The hook is `cta_dispatcher.cpp:118`.
  - The KMU launches kernel N+1 once kernel N's completion count reaches zero.
  - The whole chain runs in one `run()`, so caches stay warm in every build. This meets the fairness condition in the proposal.
  - The local-view baseline gets the same treatment: each chiplet's KMU waits for a "kernel done" barrier across chiplets before starting its share of the next kernel.

**Recommendation.** (c), limited to straight-line chains: no branching, and no overlap between kernels. Fall back to (a) if (c) is not working by the end of week 2.

**Caution (2026-12-07, read from the code, not from a run).** Option (c) says caches stay warm across the chain. They cannot simply do so. The L1 and L2 caches are private and nothing invalidates them across cores or clusters; the reset before each launch is what clears stale lines. In `sgemm_chain`, which swaps its two buffers every kernel, a warm cache would return stale data from the third kernel on. Option (c) needs either the reset kept at each kernel boundary or an invalidation step. See [c2_stock_discussion.md](c2_stock_discussion.md) §4.4, item 6.

**Precedent (2026-12-08).** MCM-GPU does not keep its private caches warm across kernels either. It uses software coherence and flushes them at every kernel boundary, and its module-side cache is write-through for the same reason (ISCA 2017, §4 and §5.1). Keeping the reset at each kernel boundary is therefore the choice the literature makes, not only a simulator artifact. See [chiplet_memory_discussion.md](chiplet_memory_discussion.md) §2.4.

**Plan impact.**
- Moves part of stretch goal 1 into the core plan.
- Adds completion messages to the control-link byte counts (D3).
- Owner: Ernest (KMU work), weeks 2–3.

**Built and measured (2026-12-08).** A variant of (c) is built as `VX_CFG_KERNEL_BOUNDARY` (Vortex `cs254a/chiplet-d1d2`). Each kernel is still its own `run()`, and the reset between kernels is kept (see the caution and precedent above). Inside each run, a core sends a completion message when a CTA's last warp retires, and the launch lasts until the next kernel could start dispatching. The local view waits for a barrier: through the hub (`VX_CFG_LOCAL_BARRIER=0`, the default), over direct chiplet-to-chiplet links (1), or via a host round trip of `VX_CFG_HOST_RTT` cycles (2; 2000 = 5 µs is a placeholder). Details in [kernel_boundary_discussion.md](kernel_boundary_discussion.md).

- The boundary matches its formula in every kernel: L for the coordinator, 1 + 2L through the hub, 1 + L over direct links, 1 + 2000 for the host round trip, with L the control-link latency.
- With the data link on, the memory drain hides most of it. Write-through stores keep a launch busy 5–48 cycles after the last retire (the coordinator at L=64 is busy up to 65 cycles, because its own completion messages are still crossing the link). At L=16 the boundary adds 4–78 cycles to chains of 83,000–173,000 cycles; at L=64 the hub barrier adds 0.19–0.44%.
- Only the host round trip costs much: 3.5–3.8% at 4×4 and 6.8–7.2% at 4×8. Only there does the ranking of dispatch modes change: contiguous falls 1.6–1.9% behind the coordinator, and interleaved stays 3.2–4.9% ahead of it.
- So under a fair barrier (through the hub, at the same link latency as the coordinator's) the kernel boundary does not separate the builds. It does only if the local view has to go through the host.
- The boundary is a fixed cost per kernel, so its share of a chain does not fall as the chain grows: 0.03% for the coordinator and 0.06% for the hub barrier, and 3.6–3.7% for the host round trip, at chains of 1 to 12 kernels (A3, set `chain_length`).

## D2. Which dispatch policies do we compare?

**Question.** Is "dynamic round-robin vs. static slices" the right comparison for claim 3?

**Context.**
- **The proposal counts balance only.** Claim 3 says dynamic dispatch evens out load and static slices do not.
- **Locality pulls the other way.**
  - Neighbouring CTAs in `sgemm` share rows of A and columns of B.
  - Round-robin dispatch spreads them across chiplets once the pointer crosses a chiplet boundary. Each chiplet's L2 then fetches the same lines over the data link.
  - Static contiguous slices keep that reuse inside one chiplet.
- **Expected result with only the two proposed policies:**
  - On uniform GEMMs, static ties or wins: it has better locality and no link crossing per CTA.
  - Dynamic wins only under imbalance.

**Options.**
- (a) **As proposed:** stock round-robin (coordinator) vs. static slices (local view).
- (b) **Add a third coordinator policy, "chunk, then rebalance":**
  - The coordinator gives each chiplet a contiguous chunk of the grid, as the static policy does. It keeps a fraction *f* of the grid back in a shared pool.
  - It hands the pooled CTAs to whichever chiplet frees up first.
  - This keeps locality for most of the grid and balance at the tail.
  - Only a coordinator can run this policy, because it needs the state of every chiplet.

**Recommendation.** (b), with *f* as a sweep parameter (for example 0, 10%, 25%). Keep stock round-robin as a reference point. Measure L2 miss rate and data-link bytes for every policy, not only cycles.

**Plan impact.**
- One more mode in the KMU's target selection (`kmu.cpp:128`).
- Claim 3 then tests a policy that actually uses the global view, which also supports the "room for smarter logic" argument.

**Measured since (2026-12-08).** Option (b) is not built. Two things bear on it:

- MCM-GPU's distributed scheduling is our contiguous dispatch, and the paper itself names a dynamic scheduler as future work: two of its workloads have CTAs of unequal work and lose to the coarse static split (ISCA 2017, §5.2 and §5.4).
- With per-chiplet memory (D9), chiplets run at different speeds depending on where shared data lives. At 2 chiplets × 4 cores with interleaved pages the stock round-robin is then level with interleaved dispatch and 4–7% ahead of contiguous. Under first touch, and at 4 chiplets, it is behind. See [chiplet_memory_discussion.md](chiplet_memory_discussion.md) §4.2.
- Stock round-robin numbers are good to about ±2%. Moving the link latency by one cycle moves them by up to 3.6% in either direction, while the static splits move smoothly. Under hub memory with identical chiplets it stays the slowest policy at every design point and setting (§4.6 of the same note). With one slow chiplet it is not: it beats contiguous at 42 cycles per crossing and is the best static mode at 84 (D2, "Built and measured" below).

**Built and measured (2026-12-08).** Option (b) is built as dispatch mode 3 (`VX_CFG_CHIPLET_DISPATCH=3`): one central KMU over the control link. Each chiplet has a base share of the grid (`VX_CFG_REBALANCE_BASE`: 0 contiguous, 1 interleaved) and holds back the last `VX_CFG_REBALANCE_POOL` percent of it (default 25). A chiplet takes its own share first; when it has none left it steals from the end of the pool of the chiplet with the most unissued pool groups. It reacts to admission credits, not completions. Details in [rebalance_discussion.md](rebalance_discussion.md).

- With pool 0 it equals the matching static split, or is within 0.16% of it.
- Under hub memory with identical chiplets there is nothing to steal, and the result is the same at every pool size.
- Under per-chiplet first touch it never beats the best static split. The chiplet that holds matrix B is 13.8% faster at 4×4, and moving whole CTAs off the three slow chiplets would need a gap above 15.8%.
- **With one slow chiplet it beats every static mode and stock central dispatch,** at data-link latency 20, 21 and 22 alike. Interleaved base, pool 25, chiplet 3's link at 42 cycles per crossing against 21: −1.5 to −3.0% at 4×4. At 84 cycles: −14 to −16% at 4×4 and −11 to −17% at 4×8. With chiplet 3 at 4 B/cycle: −3.1 to −4.1%. First touch plus a slow chiplet: about −11.5%. At 4×8 with chiplet 3 at 42 nothing is stolen and it ties.
- When it pays follows from the CTA granularity: the slow chiplet's cores must each give up a whole CTA and still not be the last to finish. With n CTAs per core per launch, that needs the fast chiplets' time per CTA to be below n/(n+1) of the slow one's.
- Pool 25 and 100 give the same result everywhere measured; pool 10 is too small at 84 cycles.
- **Compared with a compiled split (2026-12-08).** Mode 4 runs any split from a table, and a mapper writes weighted splits from a profile ([mapping_table_discussion.md](mapping_table_discussion.md)). With hub memory and one slow chiplet, a weighted-interleaved table run by the local view matches or beats mode 3 at every point and timing setting: 0.4–6.1% faster, and a tie at 4×8 with chiplet 3 at 42. Its counts come from a profile of contiguous dispatch. So the slow-chiplet win comes from the split, which a compiler can know, not from run-time adaptivity.
- Under first touch the split moves the pages, so a profile taken under one split misfits another. There a weighted table as mode 3's base, with pool 25, is the fastest configuration measured: 1.6–4.0% ahead of plain mode 3, and ahead of every static mode at 4×4 first touch, though only 0.4–0.7% ahead of the next-best run.
- **New workloads (2026-12-08).** On the `sgemm_layers` chains of uniform width, mode 3 makes the same split as interleaved dispatch and ties it. On the triangular kernel whose work grows by column, it recovers most of interleaved dispatch's 16.5% loss at 4×4 (to 1.5% behind contiguous), but little at 4×8 (19.4% behind). See [sgemm_layers_discussion.md](sgemm_layers_discussion.md).
- **Launch-buffer depth (2026-12-08).** With a slow chiplet, mode 3 steals 12 CTAs at depth 1 and none at depth 8, where each core's share is committed early; the chain is then 2.7% slower (A2, set `launch_depth`). Stealing on completion messages instead of admissions would remove that dependence.
- **Grouped GEMM (2026-12-09).** `grouped_gemm` has unequal CTAs that both static rules misplace. See [grouped_gemm_discussion.md](grouped_gemm_discussion.md).
  - At 4×4, stock central dispatch beats the best static split by 12.2–18.1%. Mode 3 with a table built from another seed's loads as its base beats that table by 3.7–10.6%.
  - Mode 3 on the interleaved base with pool 25 is 18.1% slower than the best static split for one seed, because its pool held only the lightest expert's tiles.
  - A table built from the run's own loads beats every coordinator at 5 of 6 points. A table that knows only the kernel's structure balances the chiplets as well.
  - So the pool's position in walk order, not only its size, decides mode 3 on unequal CTAs.

## D3. What CTA message format goes over the control link?

**Question.** How many bytes does one CTA cost on the control link?

**Context.** Claim 2 says control bytes are tiny compared with data bytes. With the stock message, an estimate says they are not:

- `sgemm -n N` launches N²/16 CTAs. At 98 B each, that is about 6.1·N² bytes of control.
- The data that must cross the data links, assuming 2 chiplets, contiguous slices and everything fitting in L2, is about 16N² bytes:
  - A once: 4N².
  - B once per chiplet: 8N².
  - C written once: 4N².
- Control is then about 28% of the bytes on the links, whatever N is. At 4 chiplets it is about 20%.

Most of the stock message does not change between CTAs. A real control link would send the kernel descriptor once per chiplet per kernel, then only the fields that change per CTA.

**Options.**
- (a) Stock `kmu_req_t` on every CTA (98 B). Estimated control share: about 28% at 2 chiplets.
- (b) Descriptor once per chiplet per kernel (~81 B), then `cta_id` and `block_idx` per CTA (~16 B). Estimated share: about 6%.
- (c) As (b), but send only `cta_id` (4 B) and let the chiplet work out `block_idx`. Estimated share: about 1.5%. The chiplet needs the logic to do that.

**Recommendation.** Use (b) as the design.
- The simulator can keep passing the full `kmu_req_t` internally. The link model only charges bytes according to the chosen format.
- Count bytes by message type (descriptor, CTA, credit, completion). Then (a), (b) and (c) can all be reported from the same runs.
- If the control link later gets a bandwidth limit, the format also sets the serialization delay.

**Plan impact.**
- Arjun's counters split bytes by message type.
- Restate claim 2 in the report in terms of the chosen format.

**Measured since (2026-12-08).** With `VX_CFG_KERNEL_BOUNDARY=1` the simulator prints a `CTRLLINK` line per launch: the CTA, credit, completion, barrier and descriptor messages that cross a die boundary. The data link now also prints the bytes each write really carries (`wr_real_bytes`): every write in the sgemm and sgemm_chain link runs carries 8 B of data, against the 64 B block it is charged. `scripts/claim2_control_share.py` turns the two into the control share of link bytes for formats (a), (b) and (c) under both write-charging rules. At 4×4, 64×64, central dispatch, control latency 16, it gives (a) 8.8%, (b) 2.7%, (c) 1.8% with writes charged a full block, and 13.4%, 4.3%, 2.8% with writes charged their real bytes. Local view with the hub barrier sends 0.12–0.18% with writes charged a full block (0.19–0.33% with their real bytes). The shares come from `scripts/claim2_control_share.py` on `integration_refs` (`d1_4x4_d0_L16` and the local-view runs); see also [link_settings_discussion.md](link_settings_discussion.md) §5 and [kernel_boundary_discussion.md](kernel_boundary_discussion.md).

## D4. How does the static (local-view) baseline split the grid?

**Question.** How does the local-view baseline divide the grid among chiplets?

**Options.**
- (a) **Contiguous:** with G CTAs and C chiplets, chiplet k gets CTAs [k·G/C, (k+1)·G/C). This gives the best locality.
- (b) **Interleaved:** chiplet k gets the CTAs whose id ≡ k mod C. This balances better when work varies by row, but has worse locality.

Each option is a one-line mapping from CTA id to chiplet. One way to model the baseline:
- Give each cluster its own KMU instance, which walks only its own CTAs.
- Its lanes to its cores are on-die, so they get no link latency.
- Only the kernel descriptor crosses the control link, once per chiplet per kernel.

AMD's MI300X documentation confirms that (b) is the assignment a shipping product uses (checked 2026-12-07). In SPX mode, the default, "Workgroups are distributed round-robin across all XCCs. You cannot control which XCC a workgroup runs on." An XCC is one compute die. AMD does not say whether each die dispatches for itself. Sources are listed in [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md).

**Recommendation.** Build both.
- Use contiguous as the main baseline: it is the stronger opponent on uniform GEMMs.
- Report interleaved alongside it.
- Ask the instructor which they consider fair. This answers the first instructor question in the proposal.

**Measured since (2026-12-07).** Both are built (`VX_CFG_CHIPLET_DISPATCH` = 1 and 2). The reason given above for making contiguous the main baseline holds only at 1 core per chiplet:

- At 1 core per chiplet with a data link, contiguous is 0.7–1.0% faster than interleaved and sends 20–35% fewer reads across the dies.
- At 4 or 8 cores per chiplet, contiguous still sends the fewest reads, but interleaved is 4–7% faster. Stock central dispatch is slower than both.
- The code rounds the contiguous chunk up to ⌈G/C⌉, not the split written in (a), so the last chiplet can get fewer CTAs or none.

Details are in [c2_mode1_discussion.md](c2_mode1_discussion.md) and [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md) §4.4. Which mode is the main baseline is still open.

**Measured since (2026-12-08).** Contiguous is the split MCM-GPU proposes ("distributed scheduling", ISCA 2017, §5.2), and it pairs it with first-touch page placement. With per-chiplet memory (D9):

- Contiguous with first touch keeps each chiplet's band of the chained matrices on that chiplet. Under interleaved dispatch every page is used by every chiplet, and first touch then gives nearly all of them to one chiplet (D9).
- Interleaved is still the faster dispatch at 4 chiplets under every memory model.

See [chiplet_memory_discussion.md](chiplet_memory_discussion.md) §4.3.

**Changed (2026-12-08).** Contiguous dispatch now uses the split in (a): chiplet k owns groups [⌊k·G/C⌋, ⌊(k+1)·G/C⌋). 9 CTAs on 4 chiplets split 2,2,2,3 instead of 3,3,3,0; that run takes 12,934 cycles instead of 12,944, and its core-idle cycles fall from 12,976 to 10,516. Whenever C divides G, as in every sweep so far, the split is unchanged. See [rebalance_discussion.md](rebalance_discussion.md).

Any split can now also be given as a table (mode 4, [mapping_table_discussion.md](mapping_table_discussion.md)). Tables equal to contiguous and interleaved reproduce modes 1 and 2 exactly. With one slow chiplet, a weighted interleaved table is 5.6–18% faster than a weighted contiguous one with the same counts.

## D5. What stays the same across builds?

**Question.** What must be equal for the builds to be comparable?

**Context.**
- Each cluster gets its own 1 MB L2 by default. A 4-chiplet build therefore has 4 MB of L2, while a 1-cluster monolithic build has 1 MB.
- Differences in capacity would show up as chiplet wins or losses that have nothing to do with dispatch.
- The 1-cluster smoke test also ran without an L2 or L3.

**Recommendation.**
- **Same total cores.** Monolithic is 1 cluster × N cores, and C chiplets are C clusters × N/C cores. For example, with 8 cores: 1×8, 2×4 and 4×2.
- **Same total L2.** Set `VX_CFG_L2_SIZE` to (total L2)/C per cluster.
  - L2 bank counts are derived from the number of requesters, so they will differ between topologies. That difference is inherent to the topology; record it.
  - L2-to-L3 ports differ too: every cluster has 2, so the total scales with the chiplet count (1×16 has 2, 4×4 has 8). See [c2_stock_discussion.md](c2_stock_discussion.md) §4.4, item 5.
  - Check that the derived MSHR sizes stay sensible.
- **Same L3.** Use `--l2cache --l3cache` in every build.
- **Record settings.** Save the full `CONFIGS` string with every result.

**Measured (2026-12-08).** The monolithic reference at equal total cores (A1, set `equal_cores`; sgemm_chain 64×64, total L2 1 MB):

- With the data link off, splitting a 1×8 or 1×16 build into 2 or 4 chiplets costs −0.6% to +2.4% under any dispatch mode.
- With the link on (21 cycles, 64 B/cycle per chiplet), interleaved dispatch and mode 3 lose 3.2–5.6% against the monolithic build, contiguous 5.6–13.2% and central dispatch 6.5–15.0%.
- Going from 2 to 4 chiplets at 16 cores barely changes interleaved dispatch (+5.6% against +5.4%) but nearly doubles central dispatch's loss (+8.4% against +15.0%).

## D6. How big is each CTA?

**Question.** How big should each CTA be?

**Context.**
- The default fills a core with one CTA (4 warps × 4 threads), so only one CTA runs on a core at a time. Any gap in CTA delivery idles the whole core.
- Real GPUs usually run several CTAs per SM at once.

**Options.**
- (a) **Default: one CTA per core.**
  - This is the worst case for dispatch gaps.
  - It gives the fewest CTAs, and so the least control traffic.
- (b) **One-warp CTAs.**
  - Up to four CTAs share a core. The real limit depends on the slot logic in `cta_dispatcher.cpp`, so confirm it there.
  - There are 4× more CTAs and 4× more control traffic.
  - One late CTA idles only a quarter of the core.
  - The GEMM-chain harness needs a block-size option for this.

**Recommendation.** (a) as the main case, and (b) as one sensitivity point for claims 1 and 2.

## D7. How do we test claims 1 and 2?

**Question.** How much of the sweep budget should go to claims 1 and 2?

**Context.** Both claims can mostly be predicted on paper.

- **Claim 1.**
  - Let T be the run time of one CTA, L the one-way control-link latency, and D the launch-buffer depth.
  - The core needs one new CTA every T cycles, and D credits circulate over a round trip of about 2L. So a core stalls only if T < 2L/D.
  - Otherwise the only cost is about L of extra delay before each kernel's first CTA, plus about L for the completion message under D1.
  - The smoke test averaged about 1,150 cycles per CTA on one core. UCIe targets under 2 ns for the die-to-die interface, under 1 cycle at SimX's 400 MHz clock; end-to-end figures per packaging technology come from D8.
  - So claim 1 should hold easily, and the buffer-depth sweep should be flat above D = 1.
- **Claim 2.** See D3.

**Recommendation.**
- Write this model now.
- Use a few runs to confirm it, aimed at where it breaks: short CTAs (tiny GEMMs), long L, and D = 1.
- Spend most of the sweep budget on claim 3 and D1.

**Measured since (2026-12-08).** Claim 1 now has runs at the multi-core design points. Central dispatch, 64×64, data link on, hub memory, launch buffer 2, chain totals at control latency 1 / 16 / 64:

- 4×4: 173,002 / 173,002 / 172,892.
- 4×8: 92,441 / 92,441 / 91,298.

Latency 64 does not slow either point down; the small drops are inside the ±2% timing noise of central dispatch ([chiplet_memory_discussion.md](chiplet_memory_discussion.md) §4.6). Under per-chiplet first touch at 4×4, latency 16 also leaves central and mode-3 dispatch unchanged. With the kernel boundary modelled, latency adds the boundary cost in D1 and nothing else. Runs: sets `d1_study` and `d2_first_touch` ([kernel_boundary_discussion.md](kernel_boundary_discussion.md) §4.2, [rebalance_discussion.md](rebalance_discussion.md) §4.4).

A2 (set `launch_depth`) covers every buffer depth from 1 to 8 at 4×4 and 4×8: control latency 16 gives exactly the same cycle count as latency 1 at each depth, for central dispatch and for mode 3. Depth does matter to central dispatch itself: at 4×8 the chain takes 92,470 cycles at depth 1, 92,441 at 2, 89,859 at 4 and 84,120 at 8, where idle falls to 0.3% and central dispatch is within 0.8% of interleaved.

## D8. What design space do we explore, and how do real link technologies map onto SimX?

**Question.** The proposal compares three builds at a few link settings. Should the study also explore the chiplet design space: the link technology, how many chiplets, how big each one is, and the cache hierarchy? If so, how do real packaging figures become SimX settings?

**Context.**
- **Most axes already exist as settings.**
  - Chiplet count is `VX_CFG_NUM_CLUSTERS`, and cores per chiplet is `VX_CFG_NUM_CORES`.
  - The caches are `VX_CFG_L2_SIZE` / `VX_CFG_L2_ENABLE`, `VX_CFG_L3_SIZE` / `VX_CFG_L3_ENABLE` and `VX_CFG_DCACHE_SIZE`.
  - The control link is `VX_CFG_KMU_LINK_LATENCY` and `VX_CFG_KMU_LAUNCH_CREDITS` (Vortex `532d749`).
  - The data link (latency and bandwidth) is week-2 work.
  - So the design space costs sweep time, not new simulator code.
- **Link technology is a preset, not a new model.** Each packaging class (organic substrate; silicon bridge such as EMIB or CoWoS-L; silicon interposer such as CoWoS-S; 3D stacking such as Foveros or hybrid bonding) becomes a control-link latency, a data-link latency and a data-link bandwidth. Starting points:
  - UCIe standard-package targets: 28–224 GB/s per mm of die edge.
  - UCIe advanced-package targets: 165–1,317 GB/s per mm.
  - Both: under 2 ns for the interface.
  - These are specification targets and **need checking against the spec**. 3D stacking needs its own source.
- **Clock.** SimX's platform clock is 400 MHz (`VX_CFG_PLATFORM_CLOCK_RATE`), and its DRAM model is timed against it. 1 ns is 0.4 cycles, so interface latencies come out under a cycle. End-to-end latency also includes on-die network hops and protocol, which we have no figures for yet.
- **Bandwidth scale.** Each cluster has 2 L2-to-L3 ports, and each moves at most 64 B per cycle: 128 B per cycle per cluster, about 51 GB/s at 400 MHz. That is less than 2 mm of a standard-package UCIe link at its lowest rate. Real chiplets have tens of compute units; ours have 1 to 8 small cores. Taken directly, no technology's bandwidth would ever limit a simulated chiplet, and every technology would look the same.
- **Working sets.** An n×n GEMM touches about 12n² bytes (12 KB at n=32, 768 KB at n=256). The cache axes only matter once the working set exceeds a cache, so they need n=128 to 256 or GEMM chains.
- **Budget.** Six hardware axes with 2 to 5 values each, times three builds, is thousands of runs. At about 40 s per run, a full factorial is out of reach. (Runs on 2026-12-07 took 6–18 s each, rebuild included; see [c2_stock_discussion.md](c2_stock_discussion.md) §5. A full factorial is still thousands of runs.)

**Options.**
- (a) **No design space exploration.** Keep the proposal's link-latency and bandwidth sweeps at 2 and 4 chiplets. This is cheapest, but says nothing about which packaging the coordinator needs or how chiplet granularity matters.
- (b) **Full factorial** over every axis. This is not affordable.
- (c) **Staged.**
  - Stage 1, one factor at a time: vary each axis around a baseline design point (2 chiplets × 4 cores, 1 MB total L2, 2 MB L3, silicon-bridge link) for each build. That is about 15–20 design points × 3 builds, or 50–60 runs.
  - Stage 2, a small factorial: cross the two or three axes that moved results most in stage 1, with the three builds and the imbalance cases.

For the bandwidth mapping:
- (i) Use each technology's bandwidth unscaled. Every technology looks the same (see context).
- (ii) **Scale bandwidth per core.** A simulated chiplet gets the link bandwidth of a real chiplet built with that technology, divided by the real chiplet's core count and multiplied by the simulated core count. This keeps the ratio of compute to link bandwidth realistic.
- (iii) Raise the simulator clock to a GPU-class value instead. This changes the DRAM model's timing too, and moves us away from the stock configuration.

**Recommendation.** (c) with (ii).
- Convert latencies at SimX's 400 MHz clock, building each preset's latency in nanoseconds from its parts (interface, on-die network, protocol).
- State the per-core scaling in the report, and show results at half and double each preset's bandwidth so the conclusions don't hinge on it.
- Study chiplet count and size two ways: fixed total cores (1×8, 2×4, 4×2, 8×1), and fixed chiplet size (adding 2-core chiplets).

**Plan impact.**
- Week 2: source the link-technology figures and build one preset per technology (spec files in `scripts/specs/`); add per-worker build directories so sweeps run in parallel; time n=128 and n=256 runs.
- Week 3: stage 1. Week 4: stage 2.
- Owner: shared.
- Add two instructor questions: recommended figures per packaging technology, and whether per-core bandwidth scaling is acceptable.

**One published design point (2026-12-08).** MCM-GPU assumes 32 cycles per hop and 768 GB/s per link for a module of 64 SMs at 1 GHz (ISCA 2017, Table 3). That is 12 B/cycle per SM. Scaled per core as in (ii), a chiplet of 4–8 cores gets 48–96 B/cycle. The placeholder used so far (64 B/cycle per chiplet, 21 cycles per crossing) is in that range. It is one design, not a preset per packaging technology. D9 adds a memory axis to this design space: two memory organizations, two page placements and the hop count.

**The link settings changed meaning (2026-12-08).** `VX_CFG_DATA_LINK_LATENCY` is now exactly the cycles one crossing adds, and `VX_CFG_DATA_LINK_BW` is the bytes per cycle per chiplet in each direction, split over its L2 memory ports. The placeholder above is now written `-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`; every earlier run used the old spelling 20 / 32, which gives the same timing. A link with a bandwidth limit needs a latency of at least 1. Presets can therefore be written directly in cycles per crossing and bytes per chiplet. A slow chiplet (`VX_CFG_SLOW_CHIPLET` with its own latency and bandwidth) is also available for the imbalance case. See [link_settings_discussion.md](link_settings_discussion.md).

## D9. Where does the memory sit: on the hub or on each compute chiplet?

**Question.** The proposal puts the L3 and DRAM on a shared base die (the hub). Should the study also model memory on each compute chiplet, as MCM-GPU does, and which is the main configuration?

**Context.**
- **Hub memory** is what every result before 2026-12-08 uses. With compute chiplets on every side of the hub, the hub has no free edge for DRAM, so this is the design point with memory stacked on the hub.
- **Per-chiplet memory** gives each compute chiplet its own memory-side cache and DRAM, and leaves only the coordinator on the hub. A page homed on another chiplet is fetched across the links. It is MCM-GPU's organization.
- **Both are built.** `VX_CFG_CHIPLET_MEMORY` selects between them, and hub memory reproduces every earlier run line for line. Two independent reviews of the per-chiplet model found no functional bug.
- **Per-chiplet memory is what gives page placement a meaning** (interleaved or first touch), and data-aware dispatch (stretch goal 2) a home chiplet to place work near.

**Options.**
- (a) Hub memory only, as proposed.
- (b) Per-chiplet memory only.
- (c) Both, with hub memory as the main configuration.

**Measured (2026-12-08).** `sgemm_chain` at 2×4, 4×4 and 4×8 with the data link on; details in [chiplet_memory_discussion.md](chiplet_memory_discussion.md) §4.

- When a remote access routes through the hub (2 link crossings), per-chiplet memory is slower than hub memory in 17 of 18 comparisons, by 1–10%. With a direct chiplet-to-chiplet link (1 crossing), first touch is 1–4% faster than hub memory.
- First touch is slower than interleaved pages in 8 of 9 comparisons, by 2–7%. Matrix B is read whole by every chiplet and all of it lands on one of them.
- That concentration survived two corrections to the model: ties are now broken by a hash, and instruction fetches no longer cross the link. A head start of one cycle is enough for one chiplet to take every shared page, and the seed changes the run time by 0.2% at most.
- At 2 chiplets × 4 cores under interleaved pages the stock central dispatch is level with interleaved dispatch and 4–7% ahead of contiguous. Under first touch it is behind (D2).
- Biases to state with these numbers: a per-chiplet build has C times the hub's DRAM bandwidth (worth at most 0.6 points on headline figure 1's mean, measured with the link off), a remote write never contends on its home chiplet's link (the larger one for write-heavy workloads), and at 4 KB pages the 32×32 and 64×64 workloads touch only 7 to 16 pages.
- At 256×256 with contiguous dispatch, hub memory is 8.0% faster than interleaved pages and 10.8% faster than first touch. First touch keeps each chiplet's band and every write local, but all of B sits on one chiplet.

**Recommendation.** (c).
- Keep hub memory as the main configuration. It is the proposal's model and every earlier result uses it.
- Report per-chiplet memory as a second design point, and state the hop count with every result.
- Under per-chiplet memory, use contiguous dispatch with first touch as the local-view baseline (D4).
- For placement results, use a smaller `VX_CFG_MEM_PAGE_SIZE` or 256×256 matrices, so a matrix spans tens of pages.
- Treat interleaved pages as the placement to beat on these GEMMs. First touch helps only data that one chiplet touches alone.

**Plan impact.**
- The model, the sweep spec (`scripts/specs/chiplet_memory.txt`) and the first results (`results/chiplet_memory.csv`) exist. The simulator change is not committed yet.
- Add a question for the instructor: whether remote memory accesses should be modeled as routing through the hub or over direct chiplet-to-chiplet links.

## D10. Does the local view get a compiled split?

**Question.** The local-view baseline has used fixed rules: contiguous or interleaved. A compiler that knows the hardware, or a profile of an earlier run, can give it any split through a table (mode 4). Which local view is claim 3's opponent?

**Context.**
- With one slow chiplet, a weighted table run by the local view matches or beats the coordinator's best policy (D2). Against the fixed rules alone, the coordinator wins by 1.5–17%, and ties at 4×8 with chiplet 3 at 42.
- Under first touch a compiled split is not enough: the pages follow the split, and stealing on top of a weighted base is fastest (D2).
- A table travels with the kernel descriptor, about 1 KB per kernel at 256 CTA groups; it is not charged on the control link yet (`claim2_control_share.py --table-entry-bytes` can add it).

**Options.**
- (a) Fixed rules only, as shipping products expose them (AMD's MI300X distributes workgroups round-robin across its dies by default; D4).
- (b) Fixed rules and the best compiled split: the coordinator must beat the best split a compiler could choose.

**Recommendation.** (b), reporting both. Claim 3 then rests on imbalance that depends on run-time state (first touch, CTAs of unequal work), not on fixed hardware properties such as a slow link.

## Next steps

- Discuss D1–D9 together, and mark each one Accepted or Rejected with the date.
- Update the proposal's builds table and milestones for whatever is accepted. D1 and D2 change the week-2 KMU work, and D8 adds design-space sweeps to weeks 3 and 4.
- Add two questions for the instructor: which static baseline is fair (D4), and whether D1 counts as core scope.
