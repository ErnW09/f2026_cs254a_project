# Rebalance: chunk-then-rebalance dispatch by the coordinator

Notes from adding D2's third dispatch policy and the balanced contiguous split, 2026-12-08. Vortex at `7f84a34` (branch `cs254a/d2-rebalance`, two commits on `chiplet` at `5c0e100`), merged into the integration branch at `f4a21a8`. Line numbers are at `7f84a34`. Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [c2_mode1_discussion.md](c2_mode1_discussion.md), [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md) and [chiplet_memory_discussion.md](chiplet_memory_discussion.md).

**Data-link settings.** "Link on" here means a link that adds 21 cycles per crossing and carries 64 B/cycle per chiplet in each direction: setting 21 / 64 in the link's new meaning. Every run in §3 and §4.1–§4.5 was made before the link fix and set the old 20 / 32, which is the same hardware. The timing checks of §4.5 move the old setting to 19 and 21, which are 20 and 22 in the new meaning. The slow-chiplet runs of §4.6 are on the integration build (`d28784c`, branch `cs254a/chiplet-d1d2`) and set the new meaning directly.

`sgemm_chain` with a chain of 3 throughout, total L2 held at 1 MB, control-link latency 1 unless stated. "Cycles" is the sum of the three `LAUNCH` wall-clock counts. "Idle" is core-idle cycles over cores × wall-clock cycles. Per-chiplet memory runs use 2 hops, code local and seed 0.

## Summary

- **A fourth dispatch mode exists.** `VX_CFG_CHIPLET_DISPATCH=3` is one central KMU that gives each chiplet a base share of the grid, contiguous or interleaved, and lets a chiplet that has run out of its own work take groups from the end of another chiplet's pool. Pool 0 is a static split dealt by the coordinator; pool 100 is full work stealing (§2).
- **The contiguous split is balanced.** Chiplet k now owns groups [⌊kG/C⌋, ⌊(k+1)G/C⌋). 9 CTAs on 4 chiplets split 2,2,2,3 instead of 3,3,3,0. Run time is unchanged (12,934 cycles against 12,944), core-idle cycles fall by 19%. Grids that divide evenly are unaffected (§3).
- **Every earlier result is reproduced line for line** with the new settings at their defaults (§2.4).
- **With pool 0, the coordinator ties the static splits.** With a contiguous base it takes the same cycles per launch as contiguous dispatch at 2×4, 4×4 and 4×8. With an interleaved base it is within 0.16% of interleaved dispatch, inside the timing noise. One KMU issuing one CTA per cycle costs nothing at these CTA lengths (§4.1).
- **Under hub memory, nothing is stolen at any pool size.** Every chiplet runs at the same speed (§4.3).
- **Under first touch, stealing does not pay.** Chiplet 0 holds all of B and runs 13.8% faster per CTA. It takes almost every stolen CTA (up to 12 per launch), becomes the last chiplet to finish, and the chain takes 0.1–1.0% longer than with pool 0. No pool size between 2% and 100% beats the best static split by more than the noise (§4.2).
- **With one slow chiplet, stealing pays.** With chiplet 3's link at 42 or 84 cycles per crossing (the others at 21), mode 3 with an interleaved base and a pool of 25% or more beats every static mode: by 2.0% and 14.1% at 4×4, and by 13.6% at 4×8 with 84. With chiplet 3's bandwidth cut to 4 B/cycle instead it is 3.4% ahead, and with first touch added 11.5%. Every one of these leads holds at global link latency 20, 21 and 22. At 4×8 with 42 nothing is stolen and mode 3 ties (§4.6).
- **A whole-wave argument says where stealing pays.** A launch ends sooner only if every core of the slowest chiplets gives up a whole CTA, and the cores that take them still finish first. One slow chiplet among fast ones sheds a CTA per core for at most one more CTA on some fast cores; one fast chiplet among slow ones must take C − 1 more per core. From the measured per-chiplet speeds, the rule predicts every case above: gains at 4×4 with 42 and 84 and at 4×8 with 84, no gain at 4×8 with 42 (where mode 3 steals nothing), and none under first touch alone (§5).
- **The pool must cover the imbalance.** 25% and 100% give identical results everywhere. 10% (6 groups per chiplet) is too small when chiplet 3's link is at 84 (§4.6).
- **A shallower launch buffer and a 16-cycle control link change nothing in the first-touch case** (§4.4).

## 1. Why

D2 in [engineering_decisions.md](engineering_decisions.md) asks whether "dynamic round-robin against static slices" is the right comparison for claim 3. Static slices keep locality and dynamic dispatch balances load; on uniform GEMMs the expected result is that static ties or wins. D2 proposes a third, coordinator-only policy: give each chiplet a contiguous chunk, hold a fraction back, and hand the held-back CTAs to whichever chiplet frees up first. It keeps locality for most of the grid and balances the tail. Only a coordinator can run it, because it needs the state of every chiplet.

Two measured facts shape the design:

- **Interleaved dispatch is the faster static split at several cores per chiplet,** by 4–7% (`c2_mode2_link_discussion.md` §4.4). The base share is therefore selectable, not fixed to contiguous chunks.
- **Per-chiplet memory with first touch makes chiplets run at different speeds** (`chiplet_memory_discussion.md` §4.2–§4.4). That is the first imbalance the model produces without extra code, and the case mode 3 is tested on.

## 2. What mode 3 does and how it is built

### 2.1 Settings

All three are in the `[chiplet]` block of `VX_config.toml:385-404`.

| Setting | Default | Meaning |
|---|---|---|
| `VX_CFG_CHIPLET_DISPATCH` | 0 | 0 central KMU, 1 contiguous local view, 2 interleaved local view, 3 chunk then rebalance |
| `VX_CFG_REBALANCE_BASE` | 0 | Mode 3: each chiplet's base share. 0 contiguous (the split of mode 1), 1 interleaved (g % C, as mode 2) |
| `VX_CFG_REBALANCE_POOL` | 25 | Mode 3: percentage (0–100) of each chiplet's share, taken from its end in walk order, that other chiplets may steal |

### 2.2 The policy

- **One central KMU feeds every core over the control link,** one CTA per cycle, as in mode 0. `VX_CFG_KMU_LINK_LATENCY` applies.
- **"Frees up" means admission credits,** the existing mechanism. A core is ready when its lane has room and it holds fewer than `VX_CFG_KMU_LAUNCH_CREDITS` CTAs it has not admitted. There are no completion messages.
- **Shares and pools.** Chiplet k's share is a list of CTA groups in walk order. Its pool is the last round(share × pool / 100) of them, rounded to the nearest group with halves up. With 64 groups per chiplet: 2% is 1 group, 3% is 2, 5% is 3, 10% is 6, 25% is 16.
- **Owner first.** A chiplet's cores take its own share in order, protected part first, then its pool.
- **Stealing.** When a chiplet has none of its own share left, a ready core of that chiplet takes the last unissued group of the pool with the most unissued groups (lowest chiplet id on a tie). Taking from the end lets the owner keep walking its share in order. The owner and the thieves meet in the middle of a pool.
- **Choosing a core.** The coordinator rotates over chiplets, and within a chiplet over its ready lanes from that chiplet's own pointer, as a local KMU does. A chiplet with a ready lane but nothing to take is passed over. Chiplet k's first CTA therefore leaves k cycles after chiplet 0's.
- **CTA clusters.** A CTA group (one `cluster_dim` cluster) is the unit of ownership and stealing, and all its members go to one core, as in every other mode.

### 2.3 How it is built

- **Processor.** `static_dispatch` now means modes 1 and 2 only, the modes with one KMU per chiplet and no control link (`sim/simx/processor.cpp:71`). Mode 3 builds the single central KMU and the control link exactly as mode 0 does (`processor.cpp:192`). Every KMU is told the cluster count, so the central KMU knows which lanes belong to which chiplet.
- **Shares.** `start()` computes each chiplet's share and pool size (`sim/simx/kmu/kmu.cpp:149-171`). The contiguous bounds come from one helper shared with mode 1 (`kmu.cpp:29`).
- **Issue.** `on_tick()` hands mode 3 to `tick_rebalance()` after collecting credits (`kmu.cpp:192`, `:259`). `take_group()` applies the owner-first and stealing rules (`kmu.cpp:313`).
- **Random access.** Groups issued out of walk order are located by index: `seek_group()` sets the walk's origin from the group number (`kmu.cpp:346`). The end of the grid is counted in groups issued, because the walk's own end test assumes walk order. Modes 0 to 2 keep their sequential walk; the local-view skip loop and `owns()` apply to modes 1 and 2 only (`kmu.cpp:206`, `:246`).
- **A fix made on the integration branch.** On `7f84a34` the KMU constructor asserts that a KMU's lanes split evenly over the clusters. For a local-view KMU that is wrong whenever cores per cluster is not a multiple of the cluster count (4 clusters × 2 cores, mode 1), and a debug build aborts. The integration branch limits the check to mode 3 (`175c888`). The builds used here compile assertions out, so no run was affected: the 4 × 1 runs of §3 would otherwise have stopped.

### 2.4 Existing results are unchanged

With mode 3 off and the balanced split in place, every `LAUNCH`, `DATALINK`, `MEMHOME` and `PERF` line of 24 runs equals the earlier run with the same settings (set `d2_invariant`, compared by `tools/cmp_ref.sh`):

| Run | Cycles |
|---|---|
| `sgemm -n16`, 2 clusters | 9,884 (`PERF`), 7,520 instructions |
| `sgemm_chain`, 2 clusters, link off / on | 29,471 / 31,499 (80 link reads per launch) |
| 2×4, 32×32, link on, dispatch 0 / 1 / 2 | 50,859 / 50,230 / 48,409 |
| 4×4, 64×64, link on, dispatch 0 / 1 / 2 | 173,002 / 170,318 / 158,527 |
| 4×8, 64×64, link on, dispatch 0 / 1 / 2 | 92,441 / 88,002 / 83,493 |
| 4×4, 64×64, link off, dispatch 0 / 1 / 2 | 153,339 / 154,016 / 149,879 |
| 4×4, interleaved pages, dispatch 0 / 1 / 2 | 189,974 / 174,738 / 166,830 |
| 4×4, first touch, dispatch 0 / 1 / 2 | 186,224 / 181,844 / 170,173 |
| 4×8, first touch, dispatch 0 / 1 / 2 | 101,784 / 92,764 / 91,728 |

The balanced split leaves these unchanged because every grid here divides evenly over the chiplets.

Seven regression tests (vecadd, sgemm, fence, printf, multikernel, async_gbarrier, cta_cluster) pass with mode 3 on at 2 × 2 and 4 × 2, and at 4 × 2 with an interleaved base and pool 100 (set `d2_regress`). `cta_cluster -g9` has 9 clusters of 4 CTAs: at 4 × 2 with a contiguous base chiplet 0 steals one whole cluster from chiplet 3 (CTAs 12,8,8,8), and the test checks that the cluster's members shared a core.

### 2.5 Output

After each launch:

```
LAUNCH: dispatch=rebalance, base=contiguous, pool_pct=25, ctas_per_chiplet=76,60,60,60, stolen_per_chiplet=12,0,0,0
```

`ctas_per_chiplet` is the CTAs each chiplet's cores ran; `stolen_per_chiplet` how many of those came from another chiplet's share. On `7f84a34` this line, like the others, prints in hexadecimal after a test that leaves `std::cout` in hex (printf, fence); the integration branch prints every project line in decimal (`e16eda7`).

## 3. The balanced contiguous split

Contiguous dispatch used to give each chiplet ⌈G/C⌉ consecutive groups, so the last chiplet could get fewer or none (`c2_mode1_discussion.md` §4.2). It now uses D4's split: chiplet k owns groups [⌊kG/C⌋, ⌊(k+1)G/C⌋), so shares differ by at most one group (`kmu.cpp:29`, `:246`). Mode 3's contiguous base uses the same rule. When C divides G the two rules agree.

9 CTAs (`-n12`, a 3×3 grid) on 4 chiplets × 1 core, link off (set `d2_split9`):

| Run | Split | Cycles | Core-idle cycles |
|---|---|---|---|
| Mode 1, before (`5c0e100`) | 3,3,3,0 | 12,944 | 12,976 |
| Mode 1, after | 2,2,2,3 | 12,934 | 10,516 |
| Mode 3, contiguous, pool 0 | 2,2,2,3 | 12,934 | 10,534 |
| Mode 3, contiguous, pool 25 or 100 | 3,2,2,2 per launch, 1 stolen | 12,923 | 10,490 |

- **The run time barely moves.** Every split needs 3 waves of one CTA per core, as `c2_mode1_discussion.md` §4.3 predicts.
- **Core-idle cycles drop by 19%,** because no chiplet sits empty. The before/after difference in that metric was a side effect of rounding up, not of dispatch.
- **Grids smaller than the chiplet count** now give their groups to the last chiplets: 1 group on 2 chiplets goes to chiplet 1. Before, it went to chiplet 0.

## 4. Results

### 4.1 Mode 3 with pool 0 against the static splits

Hub memory, link on, control latency 1 (sets `d2_invariant`, `d2_static_vs_mode3`):

| Design point | Contiguous (mode 1) | Mode 3, contiguous base | Interleaved (mode 2) | Mode 3, interleaved base |
|---|---|---|---|---|
| 2×4, 32×32 | 50,230 | 50,230 | 48,409 | 48,409 |
| 4×4, 64×64 | 170,318 | 170,318 | 158,527 | 158,279 (−0.16%) |
| 4×8, 64×64 | 88,002 | 88,002 | 83,493 | 83,479 (−0.02%) |

- **With a contiguous base, the three launches take the same cycles as contiguous dispatch** at every design point. Link reads are identical (624, 3,936 and 3,936 over the chain). Only core idle moves, by 0.01–0.04 points: chiplet k's cores start a few cycles later.
- **With an interleaved base the difference is under 0.2%,** and its sign changes with a one-cycle change in link latency (§4.5).
- **One KMU at one CTA per cycle is enough.** The local view issues up to C CTAs per cycle (`c2_mode1_discussion.md` §5 item 4). At about 2,000 to 3,800 cycles per CTA the coordinator's single beat is not a bottleneck. Sending the first two CTAs to every core takes at least 2 × C × K cycles (64 at 4×8, against 16 for each local KMU), and after that refills rarely coincide.
- **Pool 25 at 4×8 under hub memory steals nothing** and takes the pool-0 cycles (88,002 and 83,479).

### 4.2 First touch: stealing does not pay

Per-chiplet memory, first touch, link on, 2 hops (sets `d2_first_touch`, `d2_invariant`). Under every dispatch mode chiplet 0 holds all of B (`chiplet_memory_discussion.md` §4.3), so it is the fast chiplet. CTAs and steals are summed over the three launches. "vs best static" is against mode 2, the faster static split.

4×4, 64×64:

| Dispatch | Cycles | vs best static | Idle | Link reads | CTAs per chiplet | Stolen | Pages |
|---|---|---|---|---|---|---|---|
| Central (mode 0) | 186,224 | +9.4% | 2.17% | 4,201 | — | — | 14/0/2/0 |
| Contiguous (mode 1) | 181,844 | +6.9% | 3.49% | 2,313 | 192 each | — | 8/4/2/2 |
| Interleaved (mode 2) | 170,173 | — | 2.98% | 4,617 | 192 each | — | 16/0/0/0 |
| Mode 3, contiguous, pool 0 | 181,844 | +6.9% | 3.50% | 2,313 | 192 each | 0 | 8/4/2/2 |
| pool 2 | 181,835 | +6.9% | 3.37% | 2,457 | 201,189,189,189 | 9,0,0,0 | 8/4/2/2 |
| pool 3 | 182,249 | +7.1% | 3.55% | 2,457 | 210,186,186,186 | 18,0,0,0 | 8/4/2/2 |
| pool 5 | 182,508 | +7.2% | 3.67% | 2,473 | 218,183,184,183 | 26,0,1,0 | 8/4/2/2 |
| pool 10, 25, 50, 100 | 182,537 | +7.3% | 3.65% | 2,489 | 224,180,184,180 | 32,0,3,0 | 8/4/2/2 |
| Mode 3, interleaved, pool 0 | 170,486 | +0.18% | 3.07% | 4,617 | 192 each | 0 | 16/0/0/0 |
| pool 2 | 170,463 | +0.17% | 3.17% | 4,617 | 201,189,189,189 | 9,0,0,0 | 16/0/0/0 |
| pool 3 | 170,492 | +0.19% | 3.21% | 4,617 | 205,190,187,186 | 13,4,1,0 | 16/0/0/0 |
| pool 5 | 170,498 | +0.19% | 3.21% | 4,617 | 205,190,188,185 | 13,4,2,0 | 16/0/0/0 |
| pool 10, 25, 50, 100 | 170,779 | +0.36% | 3.28% | 4,601 | 206,189,187,186 | 14,4,2,1 | 14/0/0/2 |

4×8, 64×64:

| Dispatch | Cycles | vs best static | Idle | Link reads | CTAs per chiplet | Stolen | Pages |
|---|---|---|---|---|---|---|---|
| Central (mode 0) | 101,784 | +11.0% | 9.09% | 3,577 | — | — | 14/0/1/1 |
| Contiguous (mode 1) | 92,764 | +1.1% | 3.55% | 2,313 | 192 each | — | 8/4/2/2 |
| Interleaved (mode 2) | 91,728 | — | 4.19% | 4,617 | 192 each | — | 14/0/2/0 |
| Mode 3, contiguous, pool 0 | 92,722 | +1.1% | 3.55% | 2,313 | 192 each | 0 | 8/4/2/2 |
| pool 3 | 92,712 | +1.1% | 3.40% | 2,409 | 204,188,188,188 | 12,0,0,0 | 8/4/2/2 |
| pool 5 | 93,182 | +1.6% | 3.85% | 2,425 | 208,186,187,187 | 16,0,1,0 | 8/4/2/2 |
| pool 10 | 93,597 | +2.0% | 4.22% | 2,473 | 208,183,188,189 | 16,0,3,2 | 8/4/2/2 |
| pool 25, 50, 100 | 93,600 | +2.0% | 4.22% | 2,473 | 208,183,188,189 | 16,0,3,2 | 8/4/2/2 |
| Mode 3, interleaved, pool 0 | 91,699 | −0.03% | 4.21% | 4,617 | 192 each | 0 | 15/0/1/0 |
| pool 3 | 91,772 | +0.05% | 4.41% | 4,617 | 204,188,188,188 | 12,0,0,0 | 15/0/1/0 |
| pool 10, 25, 50, 100 | 91,814 | +0.09% | 4.51% | 4,617 | 208,187,187,186 | 16,1,1,0 | 15/0/1/0 |

- **Stealing goes the right way and costs time.** Chiplet 0, the fast one, takes almost every stolen CTA. With a contiguous base at 4×4 it ends with 224 CTAs to the others' 180–184, and the chain takes 0.38% longer than with pool 0. At 4×8 it takes 0.9% longer.
- **Pool sizes from 10% up give identical results.** Stealing stops when the victims' own dispatch runs out, before a 6-group pool is empty. Only pools of 1 to 3 groups cap it.
- **Small pools do not help either.** At 4×4 with pool 2, chiplet 0 steals 3 CTAs per launch; launches 2 and 3 take 60,463 and 60,473 cycles against 60,467 and 60,474 with pool 0. Taking one CTA from a slow chiplet does not shorten it while its other cores still run the full count (§5).
- **What chiplet 0 does with more work.** `--perf=1` at 4×4 (summed over the chain): under contiguous dispatch chiplet 0's cores are busy 156,636 cycles and the others' 181,751–181,814. Under mode 3, contiguous base, pool 25 the order flips: chiplet 0 is busy 182,389 cycles and chiplets 1–3 172,555, 175,956 and 172,593. Chiplet 0 becomes the last to finish.
- **Stealing moves data.** Stolen contiguous groups read their owner's band of A and write its band of C across the link: link reads at 4×4 rise from 2,313 to 2,489, and chiplet 0 sends 64 to 96 remote writes per launch where it sent none. Under the interleaved base everything is shared already and link reads stay at 4,617.
- **Per launch,** the contiguous base at 4×4 steals 11 CTAs in the first launch (8 to chiplet 0, 3 to chiplet 2) and 12 in each later launch, all to chiplet 0.

### 4.3 Hub memory: nothing to steal

4×4, 64×64, hub memory, link on (sets `d2_static_vs_mode3`, `d2_hub`):

| Base | Pool 0 | Pool 10 | Pool 25 | Pool 50 | Pool 100 | Stolen |
|---|---|---|---|---|---|---|
| Contiguous | 170,318 | 170,318 | 170,318 | 170,318 | 170,318 | 0 at every pool |
| Interleaved | 158,279 | 158,279 | 158,279 | 158,279 | 158,279 | 0 at every pool |

Every chiplet is equally far from memory, so all reach the end of their own share within a few cycles of each other. By then no pool has a group left to take. As expected, there is no gain.

### 4.4 Launch-buffer depth and control-link latency

4×4, 64×64, first touch, link on (set `d2_first_touch`).

| Dispatch | Credits 2, latency 1 (default) | Credits 1 | Control latency 16 |
|---|---|---|---|
| Central (mode 0) | 186,224 | 186,075 | 186,224 |
| Contiguous (mode 1) | 181,844 | 181,844 | 181,844 |
| Interleaved (mode 2) | 170,173 | 171,277 | not run (no control link) |
| Mode 3, contiguous, pool 0 | 181,844 | 181,844 | 181,844 |
| Mode 3, contiguous, pool 25 | 182,537 (35 stolen) | 182,537 (35 stolen) | 182,537 (35 stolen) |
| Mode 3, interleaved, pool 0 | 170,486 | 170,889 | 170,486 |
| Mode 3, interleaved, pool 25 | 170,779 (21 stolen) | 170,844 (25 stolen) | 170,779 (21 stolen) |

- **A shallower launch buffer does not let stealing react sooner** here. With a contiguous base the steals and the cycles are identical at depth 1 and 2. With an interleaved base, depth 1 steals 4 more CTAs and is 0.03% faster than its own pool 0, which is inside the noise. It is 0.4% slower than mode 2 at depth 2.
- **A 16-cycle control link costs no wall-clock cycles at this point,** for central dispatch or mode 3. Every core starts 15 cycles later (under central dispatch core-idle rises by exactly 240 cycles per launch, 15 for each of 16 cores), and the launch still ends in the same cycle. The two-credit buffer hides the round trip for CTAs of about 3,800 cycles. Mode 1 has no control link and is unchanged, as built.

### 4.5 How much the numbers move with a one-cycle change

For every configuration where mode 3 came out ahead of the best static split in §4.1–§4.2, the link latency was moved by one (old setting 19 / 20 / 21, new 20 / 21 / 22; set `d2_sensitivity`):

| Configuration | Interleaved (mode 2) | Mode 3, interleaved base, pool 0 | Difference |
|---|---|---|---|
| Hub 4×4 | 157,576 / 158,527 / 159,197 | 157,988 / 158,279 / 159,130 | +0.26% / −0.16% / −0.04% |
| Hub 4×8 | 83,268 / 83,493 / 84,202 | 83,314 / 83,479 / 84,213 | +0.06% / −0.02% / +0.01% |
| First touch 4×8 | 90,454 / 91,728 / 91,794 | 90,683 / 91,699 / 91,626 | +0.25% / −0.03% / −0.18% |

At hub 4×4, pool 25 gives the pool-0 numbers at all three settings (no steals). The sign of every difference changes across the three settings. Mode 3 with an interleaved base and interleaved dispatch are level.

### 4.6 A slow chiplet

Integration build `d28784c`, new link meaning (set `d2_slow`). Every chiplet's link adds 21 cycles per crossing and carries 64 B/cycle, except chiplet 3's (`VX_CFG_SLOW_CHIPLET=3`). Chiplet 3's link adds 42 or 84 cycles with the same 64 B/cycle, or 21 cycles at 4 B/cycle ("bandwidth 4"). Hub memory unless stated; the last table adds per-chiplet memory with first touch. "vs best static" is against the fastest of modes 0, 1 and 2 at the same point. CTAs and steals are summed over the three launches. Pools with identical results share a row.

4×4, chiplet 3 at 42:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen |
|---|---|---|---|---|---|
| Central (mode 0) | 178,567 | +4.2% | 3.69% | — | — |
| Contiguous (mode 1) | 187,688 | +9.5% | 7.03% | 192 each | — |
| Interleaved (mode 2) | 171,425 | — | 5.64% | 192 each | — |
| Mode 3, contiguous, pool 0 | 187,688 | +9.5% | 7.04% | 192 each | 0 |
| pool 10, 25, 100 | 179,449 | +4.7% | 2.74% | 196,200,192,180 | 4,8,0,0 |
| Mode 3, interleaved, pool 0 | 171,658 | +0.14% | 5.72% | 192 each | 0 |
| pool 10, 25, 100 | **167,916** | **−2.0%** | 3.74% | 198,195,195,180 | 6,3,3,0 |

4×4, chiplet 3 at 84:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen |
|---|---|---|---|---|---|
| Central (mode 0) | 199,152 | — | 6.21% | — | — |
| Contiguous (mode 1) | 226,702 | +13.8% | 18.75% | 192 each | — |
| Interleaved (mode 2) | 206,006 | +3.4% | 17.33% | 192 each | — |
| Mode 3, contiguous, pool 0 | 226,702 | +13.8% | 18.76% | 192 each | 0 |
| pool 10 | 217,381 | +9.2% | 15.23% | 198,200,196,174 | 6,8,4,0 |
| pool 25, 100 | 188,749 | −5.2% | 2.72% | 208,212,204,144 | 16,20,12,0 |
| Mode 3, interleaved, pool 0 | 205,109 | +3.0% | 17.10% | 192 each | 0 |
| pool 10 | 193,979 | −2.6% | 12.72% | 200,197,197,174 | 8,5,5,0 |
| pool 25, 100 | **171,164** | **−14.1%** | 1.58% | 204,204,204,156 | 12,12,12,0 |

4×8, chiplet 3 at 42:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen |
|---|---|---|---|---|---|
| Central (mode 0) | 94,010 | +1.1% | 5.73% | — | — |
| Contiguous (mode 1) | 98,152 | +5.6% | 8.08% | 192 each | — |
| Interleaved (mode 2) | **92,981** | — | 7.56% | 192 each | — |
| Mode 3, contiguous, pool 0, 10, 25, 100 | 98,158 | +5.6% | 8.12% | 192 each | 0 |
| Mode 3, interleaved, pool 0, 10, 25, 100 | 93,040 | +0.06% | 7.60% | 192 each | 0 |

4×8, chiplet 3 at 84:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen |
|---|---|---|---|---|---|
| Central (mode 0) | 110,970 | — | 13.24% | — | — |
| Contiguous (mode 1) | 120,109 | +8.2% | 20.24% | 192 each | — |
| Interleaved (mode 2) | 114,338 | +3.0% | 20.24% | 192 each | — |
| Mode 3, contiguous, pool 0 | 120,109 | +8.2% | 20.26% | 192 each | 0 |
| pool 10 | 119,898 | +8.0% | 20.09% | 205,193,196,174 | 13,1,4,0 |
| pool 25, 100 | 99,424 | −10.4% | 4.07% | 213,199,212,144 | 21,7,20,0 |
| Mode 3, interleaved, pool 0 | 114,365 | +3.1% | 20.28% | 192 each | 0 |
| pool 10 | 114,137 | +2.9% | 20.57% | 204,196,194,174 | 12,4,2,0 |
| pool 25, 100 | **95,886** | **−13.6%** | 6.03% | 210,206,200,152 | 18,14,8,0 |

4×4, chiplet 3 at 21 cycles and 4 B/cycle:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen |
|---|---|---|---|---|---|
| Central (mode 0) | 190,226 | +9.6% | 6.30% | — | — |
| Contiguous (mode 1) | 187,771 | +8.2% | 7.43% | 192 each | — |
| Interleaved (mode 2) | 173,566 | — | 6.76% | 192 each | — |
| Mode 3, contiguous, pool 0 | 187,771 | +8.2% | 7.44% | 192 each | 0 |
| pool 10, 25, 100 | 179,687 | +3.5% | 3.24% | 196,196,196,180 | 4,4,4,0 |
| Mode 3, interleaved, pool 0 | 173,780 | +0.12% | 6.82% | 192 each | 0 |
| pool 10, 25, 100 | **167,726** | **−3.4%** | 3.59% | 197,196,195,180 | 5,4,3,0 |

4×4, per-chiplet memory with first touch, chiplet 3 at 42:

| Dispatch | Cycles | vs best static | Idle | CTAs per chiplet | Stolen | Pages |
|---|---|---|---|---|---|---|
| Central (mode 0) | 209,133 | +3.7% | 8.08% | — | — | 16/0/0/0 |
| Contiguous (mode 1) | 214,141 | +6.2% | 14.28% | 192 each | — | 8/4/2/2 |
| Interleaved (mode 2) | 201,693 | — | 14.08% | 192 each | — | 16/0/0/0 |
| Mode 3, contiguous, pool 0 | 214,141 | +6.2% | 14.29% | 192 each | 0 | 8/4/2/2 |
| pool 25 | 188,773 | −6.4% | 2.57% | 228,192,192,156 | 36,0,0,0 | 8/4/2/2 |
| Mode 3, interleaved, pool 0 | 201,693 | 0.0% | 14.20% | 192 each | 0 | 16/0/0/0 |
| pool 25 | **178,492** | **−11.5%** | 3.72% | 216,192,192,168 | 24,0,0,0 | 16/0/0/0 |

- **Stealing pays wherever chiplet 3 is slow enough.** At pool 25, the interleaved base is ahead of the best static mode by 2.0% (4×4, 42), 14.1% (4×4, 84), 13.6% (4×8, 84), 3.4% (bandwidth 4) and 11.5% (first touch and 42). The contiguous base is ahead in three of the six points and always behind the interleaved base.
- **The stolen CTAs come from chiplet 3.** Wherever anything is stolen, its count falls from 192 to 144–180 over the chain, and core idle falls to 1.6–6.0% at pool 25, against 5.6–20.2% for the two static splits.
- **At 4×8 with 42, nothing is stolen.** Mode 3 then equals the static splits (93,040 against 92,981 for interleaved dispatch). §5 shows that no reassignment of whole CTAs could gain there.
- **Pool 10 is too small at 84.** A 10% pool is 6 groups per chiplet. At 84, chiplet 3 needs to give up more than that: at pool 25 it gives up 12 to 16 per launch. Pool 10 recovers only part of the gain at 4×4 and 0.2% at 4×8. Pool 25 and pool 100 are identical everywhere.
- **Central dispatch (mode 0) is the best static mode at 84.** Its cores pull CTAs as they admit them, so the slow chiplet's cores, which admit later, likely receive fewer; mode 0 prints no per-chiplet counts, so this is not checked. Mode 3 with an interleaved base beats it by 14.1% at 4×4 and 13.6% at 4×8.
- **Locality is kept.** The contiguous base's link reads stay at 3,984–4,032 over the chain against contiguous dispatch's 3,936; the interleaved base's stay at 6,080–6,192 against 6,240.
- **Under first touch, all steals go to chiplet 0,** which holds all of B (16/0/0/0 or 8/4/2/2 pages). Chiplets 1 and 2 keep their 192.
- **The tie to the earlier checks.** With chiplet 3's bandwidth unlimited rather than 64 (`_s42bw0`), mode 3 at pool 25 takes 179,518 (contiguous) and 168,568 (interleaved), the numbers of the merged build's first checks. Holding the bandwidth at 64 changes them by 0.04% and 0.4%.

**Timing check.** Every point where a mode-3 run beat all three static modes was run again with the global link latency at 20 and 22, chiplet 3's own link held (`_g20`, `_g22`). Cycles at 20 / 21 / 22:

| Point | Best static mode | Mode 3 | vs best static |
|---|---|---|---|
| 4×4, 42 | 171,602 / 171,425 / 171,710 (mode 2) | interleaved, pool 10–100: 166,444 / 167,916 / 169,064 | −3.0% / −2.0% / −1.5% |
| 4×4, 84 | 203,753 / 199,152 / 201,080 (mode 0) | interleaved, pool 25, 100: 171,877 / 171,164 / 172,095 | −15.6% / −14.1% / −14.4% |
| | | interleaved, pool 10: 194,895 / 193,979 / 194,856 | −4.3% / −2.6% / −3.1% |
| | | contiguous, pool 25, 100: 187,773 / 188,749 / 189,911 | −7.8% / −5.2% / −5.6% |
| 4×8, 84 | 110,961 / 110,970 / 110,752 (mode 0) | interleaved, pool 25, 100: 92,473 / 95,886 / 98,671 | −16.7% / −13.6% / −10.9% |
| | | contiguous, pool 25, 100: 99,669 / 99,424 / 99,401 | −10.2% / −10.4% / −10.2% |
| Bandwidth 4 | 173,729 / 173,566 / 173,753 (mode 2) | interleaved, pool 10–100: 166,686 / 167,726 / 168,329 | −4.1% / −3.4% / −3.1% |
| First touch, 42 | 201,532 / 201,693 / 203,149 (mode 2) | interleaved, pool 25: 178,168 / 178,492 / 179,338 | −11.6% / −11.5% / −11.7% |
| | | contiguous, pool 25: 188,042 / 188,773 / 188,832 | −6.7% / −6.4% / −7.0% |

The best static mode is the same at all three settings in every row. **Every mode-3 run that beat all static modes at setting 21 also beats them at 20 and 22.** The smallest lead is 1.5% (4×4, 42, latency 22). Mode 0's own numbers move by up to 4.5% (bandwidth 4: 181,706 at 20 against 190,226 at 21) and mode 2's by under 0.8%.

## 5. Where stealing pays

Take C chiplets of K cores, equal CTAs, and n CTAs per core under a static split, so a launch takes about n·t for the slowest chiplet's per-CTA time t. Inside a chiplet the cores run at the same speed. Moving work can only shorten a launch by whole CTAs: every core of the slowest chiplets must run fewer, and the cores that take the extra CTAs must still finish first. The per-CTA times below are each chiplet's mean busy cycles per core under contiguous dispatch (`--perf=1`), divided by its CTAs per core over the chain.

**One fast chiplet, C − 1 slow ones (first touch).** The launch ends when the slow chiplets finish, at n·t_slow. It ends sooner only if every core of every slow chiplet runs at most n − 1 CTAs. That frees K(C − 1) CTAs, which the K fast cores must absorb: C − 1 more each. The fast chiplet then finishes at (n + C − 1)·t_fast. Stealing pays only if

  t_fast / t_slow < n / (n + C − 1).

- 4×4 (n = 16, C = 4): the threshold is 16/19 = 0.842. Measured under contiguous dispatch, 156,636 / 181,780 = 0.862 (chiplet 0's busy cycles over the mean of the others').
- 4×8 (n = 8, C = 4): the threshold is 8/11 = 0.727. Measured, 80,115 / 92,590 = 0.865.

Below one CTA per slow core, stealing changes nothing (pool 2 at 4×4, §4.2). At one per slow core, it overshoots (pool ≥ 10%: chiplet 0 becomes the slowest). No integer reassignment beats the static split at these speeds, so no pool size can. Mode 3 behaves as this predicts.

**One slow chiplet, C − 1 fast ones (a slow link).** Here only the K slow cores must drop a CTA each, and the K freed CTAs spread over K(C − 1) fast cores, at most one more each. Stealing pays if t_fast / t_slow < n / (n + 1): 0.941 at n = 16 and 0.889 at n = 8. A 6% gap is enough at 4×4. More generally, taking m CTAs from each slow core gives a launch time of max((n − m)·t_slow, (n + ⌈m / (C − 1)⌉)·t_fast), and the best m minimizes it.

The prediction against mode 3 with a contiguous base (pool 25), per launch (launches 2 and 3; set `d2_slow`, `notes/perf1_busy.txt`):

| Point | t_fast / t_slow | Threshold n/(n+1) | Static split, predicted / measured | Best reassignment (CTAs off each slow core) | Mode 3 contiguous: CTAs off each slow core, cycles |
|---|---|---|---|---|---|
| 4×4, 42 | 0.907 | 0.941 | 62,517 / 62,611 | 60,258 (1) | 1; 59,545 / 59,461 |
| 4×4, bandwidth 4 | 0.921 | 0.941 | 61,573 / 62,644 | 60,272 (1) | 1; 59,579 / 59,548 |
| 4×4, 84 | 0.751 | 0.941 | 75,486 / 75,620 | 61,333 (3) | 4; 62,608 / 62,621 |
| 4×8, 42 | 0.895 | 0.889 | 32,655 / 32,771 | no gain (0) | 0; 32,777 / 32,711 |
| 4×8, 84 | 0.733 | 0.889 | 39,933 / 40,083 | 32,926 (2) | 2; 33,210 / 33,130 |

- **The rule picks out the one point without a gain.** At 4×8 with 42 the speed ratio, 0.895, is just above the threshold of 0.889: moving one CTA off each slow core would give some fast cores a ninth CTA and end the launch later. Mode 3 steals nothing there.
- **Where it predicts a gain, mode 3 gets within about 2% of the best reassignment.** At 4×4 with 84 it takes one CTA per slow core more than the best (4 against 3), as the first-touch case overshoots. The measured cycles fall between the two predictions.
- **Three speeds at once.** With first touch and chiplet 3 at 42, chiplet 0 takes 3,263 cycles per CTA, chiplets 1 and 2 3,787 and chiplet 3 4,461 (mode 1: 156,638, 181,777 / 181,738 and 214,115 busy cycles). The static split takes 16 × 4,461 = 71.4k per launch (measured 71,296 / 71,300). Moving 3 CTAs off each of chiplet 3's cores to chiplet 0 gives max(13 × 4,461, 16 × 3,787, 19 × 3,263) = 62.0k. Mode 3 with a contiguous base does exactly that (chiplet 3 runs 52 CTAs per launch, chiplet 0 76) and takes 62,090 / 62,098.
- **The interleaved base does better than these predictions,** which use contiguous dispatch's per-CTA times: interleaved dispatch is faster per CTA at several cores per chiplet (`c2_mode2_link_discussion.md` §4.4), and its stolen CTAs spread over all fast chiplets.

The asymmetry between the two cases is a property of whole CTAs and the wave count, not of the policy. It holds for any dispatcher that moves whole CTAs, including one that sees CTAs finish (D1's completion messages).

## 6. Where the model falls short

1. **The coordinator sees buffer room, not progress.** A core admits a CTA 2 to 3 CTAs before running it, and the coordinator learns nothing when a CTA finishes. Stealing therefore decides on dispatch progress. A depth-1 buffer did not change that here (§4.4). Completion messages from the D1 branch could drive it instead; that is not built.
2. **The steal rule is greedy and blind to locality.** It takes from the fullest pool until pools run out, with no rule to stop once the remaining imbalance is smaller than a CTA, and no preference for a victim whose data the thief already holds.
3. **Only uniform CTAs are tested.** Irregular kernels, where CTAs do unequal work, are the other case the proposal names; none is in the tree.
4. **Mode 3 sends every CTA over the control link,** as central dispatch does: 256 CTA messages per kernel at 64×64, against one descriptor per chiplet in the local view. That counts against it in claim 2 (D3).
5. **The core rotation is a choice.** The coordinator rotates over chiplets, then lanes; a single rotation over all lanes (mode 0's) was not tried.
6. **First-touch results inherit that model's caveats** (`chiplet_memory_discussion.md` §5): all of B lands on one chiplet because the chiplets start in lockstep, and which chiplet that is is an ordering detail.
7. **The integration branch fixed an assertion** that would stop debug builds of modes 1 and 2 at some shapes (§2.3).
8. **The slow chiplet is a link setting only.** It slows chiplet 3's memory accesses, not its cores, and one chiplet at a time. Two slow chiplets, or a slow chiplet that is also the one holding shared pages, are not run.
9. **Not run:** 1 hop, matrices other than 32×32 and 64×64, more than 4 chiplets.

## 7. What this means for the project

- **Claim 3.** The coordinator no longer has to lose to the local view on uniform GEMMs. Mode 3 with pool 0 reproduces either static split, so a global view can at least tie, where the stock round-robin was 1–11% slower (`c2_mode2_link_discussion.md` §4.4). Whether the global view wins depends on the shape of the imbalance (§5). One fast chiplet among slow ones (first touch) gives it nothing to do at these sizes. One slow chiplet among fast ones does: with chiplet 3's link at 42 or 84 cycles, mode 3 with an interleaved base and pool 25 beats every static mode, the stock coordinator included, at five of the six points, by 1.5–16.7% at each of the three timing points checked; at the sixth (4×8 with 42) it ties (§4.6). That is the first configuration in the project where a coordinator policy wins beyond the noise.
- **D2.** Option (b) is built, with both bases. Use pool 25 with the interleaved base as the D2 configuration: it is the fastest mode-3 setting at every slow-chiplet point, pool 10 is too small at 84, and pools above 25 change nothing. Report the contiguous base next to it: it keeps link reads at contiguous levels and wins in half the slow-chiplet points.
- **D4.** The contiguous split is D4's formula (a). The "rounds the chunk up" caveat in D4 and the TODO item "Balance the contiguous split" are done. Results for grids that divide evenly do not change.
- **Quote mode-3 numbers with their noise.** Differences under about 0.3% between mode 3 and a static split change sign with a one-cycle change in link latency (§4.5).

## Reproducing the runs

The sweeps use `scripts/sgemm_sweep.sh --app=sgemm_chain --build-dir=<build> --log-dir=<logs> <spec> <csv>` with the specs in each set's `tools/`; the hand-run sets record their commands in `notes/README.txt`. Each run's output is `results/runs/<set>/<label>.txt`. Labels follow `c<chiplets>x<cores>_n<size>_{hub|pc_ft}[_cr1|_kl16]_d<dispatch>[_b<base>_p<pool>][_l<old link setting>]`.

| Set | What it is |
|---|---|
| `d2_invariant` | The defaults against earlier runs, and the static-mode baselines (§2.4, §4.1, §4.2) |
| `d2_static_vs_mode3` | Mode 3 pool 0 against modes 1 and 2, hub memory (§4.1) |
| `d2_first_touch` | First touch at 4×4 and 4×8: pool grid, small pools, depth 1, control latency 16, `--perf=1` (§4.2, §4.4, §5) |
| `d2_hub` | Pool grid at 4×4 under hub memory (§4.3) |
| `d2_sensitivity` | Link setting 19 and 21 (old meaning) (§4.5) |
| `d2_split9` | The 9-CTA grid before and after the balanced split (§3) |
| `d2_regress` | Regression tests with mode 3 on (§2.4) |
| `d2_slow` | Slow chiplet on the integration build `d28784c`, new link meaning: the sweep (`tools/slow.txt`), the timing checks at global latency 20 and 22 (`tools/noise.txt`) and six `--perf=1` runs (`tools/perf1.txt`), run by `tools/run_slow.sh` (§4.6, §5). Labels `c<chiplets>x<cores>_n64_{hub\|pcft}_s{42\|84\|bw4\|42bw0}_d<dispatch>[_b<base>_p<pool>][_g<global latency>]` |

Raw logs are in `logs/agents/agent-d2/` (git-ignored).
