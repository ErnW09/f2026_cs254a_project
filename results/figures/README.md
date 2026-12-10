# Figures

Twenty-eight figures, each answering one question from the dispatch, link,
memory, kernel-boundary, mapping, workload and packaging studies. Figures
1–23 are drawn by one script from the tables in `results/` (figures 13–23 by
`scripts/plot_session.py`, which `plot_results.py` calls); figures 24–28, the
packaging-technology study (27 and 28 summarise it in two figures), by
`scripts/plot_packaging.py` (see their entries):

```bash
# from the worktree root, on the host (matplotlib is in the project container)
./container.sh exec "cd /work/.claude/worktrees/numa-memory && python3 scripts/plot_results.py"
```

Inside the container, `python3 scripts/plot_results.py` from the worktree
root does the same. The container has matplotlib 3.5.1 and Python 3.10; the
script needs nothing else. It writes `<name>.png` (180 dpi) and `<name>.svg`
here, and `data/<name>.csv` with the numbers each figure plots, and prints
those numbers. `--only NAME` draws one figure; `--out DIR` writes a trial
set elsewhere.

Runs are picked by their fields in `all_runs.csv` (set, design point,
dispatch, memory, placement, hops, link settings), with an empty
`env`/`perf`, tie seed 0 and, for per-chiplet memory, code fetched locally
(`code_local` 1) unless a figure names something else; a missing or
duplicated run stops the script with the criteria it used. Runs whose SimX
output was printed in hexadecimal are dropped before any selection.

**Sources.** Figures 1–5 (the dispatch, data-link and control-link studies,
hub memory only) use the `sgemm_chain` and `ctrl_link_sweep` sets. Figures
6–12 use the sets in `PC_SETS` at the top of the script, all on the
corrected simulator (`docs/chiplet_memory_discussion.md` §3.8: first-touch
ties broken by a page hash, instruction fetches served locally):
`chiplet_memory` (the main sweep, hub rows included),
`chiplet_memory_code_remote`, `chiplet_memory_seeds`,
`chiplet_memory_large`, `cold_start_warm`, `cold_start_cold` and
`central_sensitivity` (link latency 19 and 21). The first
sweep (`chiplet_memory_v1`) and the implementer's `tiefix` runs are not
plotted.

Vocabulary is the docs': *central* (stock KMU), *contiguous* and
*interleaved* dispatch; *hub memory* and *per-chiplet memory*; *interleaved
pages* and *first touch* (placement, a separate axis from dispatch).
"Cycles" is the sum of a run's launch wall cycles. "Design point" is
chiplets × cores per chiplet, matrix size. The data link is at setting 20
(21 cycles per crossing) and 32 B/cycle per lane wherever it is "on".
"2 hops" means a remote access crosses the link twice each way (through the
hub), "1 hop" once (a direct chiplet-to-chiplet link).

| Figure | Question |
|---|---|
| [dispatch_hub](#1-dispatch-under-hub-memory) | How far is central dispatch behind the static splits? |
| [core_busy_4x8](#2-why-central-dispatch-loses) | Why does central dispatch lose at 4×8? |
| [reads_vs_cycles](#3-fewer-link-reads-did-not-mean-fewer-cycles) | Did fewer link reads mean fewer cycles? |
| [link_latency_vs_bandwidth](#4-the-links-cost-is-latency-not-bandwidth) | Is the link's cost latency or bandwidth? |
| [ctrl_link_latency](#5-control-link-latency-claim-1) | How do cycles and idle time respond to control-link latency? |
| [hub_vs_per_chiplet](#6-hub-memory-against-per-chiplet-memory) | Is per-chiplet memory faster or slower than hub memory? |
| [code_local_change](#7-what-the-code-local-correction-changed) | What did serving instruction fetches locally change? |
| [central_wins_2x4](#8-dispatch-at-2-chiplets-under-per-chiplet-memory) | Which dispatch mode wins at 2×4 under per-chiplet memory, and how much do cores idle? |
| [page_homes](#9-where-pages-land) | Where do the pages land, and does the tie-break seed matter? |
| [n256_first_touch](#10-larger-matrices) | How do the memory models compare as the matrix grows, and where do first touch's reads go at 256×256? |
| [cold_start](#11-cold-start) | How much of first touch's deficit is its cold start? |
| [central_sensitivity](#12-sensitivity-of-central-dispatch-to-one-cycle-of-timing) | How much do cycles move when timing changes by one cycle? |
| [boundary_cost](#13-the-kernel-boundarys-cost) | Does the kernel boundary cost its formula, and how much does it add to a chain? |
| [claim2_share](#14-claim-2-the-control-share-of-link-bytes) | What share of link bytes is control, by message format and write rule? |
| [slow_chiplet](#15-the-slow-chiplet) | With one slow chiplet, how do the dispatch modes compare? |
| [split_or_adaptivity](#16-split-or-adaptivity) | Is mode 3's win adaptivity, or a split a static table can give? |
| [steal_threshold](#17-why-stealing-pays-where-it-does) | Does the whole-CTA threshold predict where stealing pays? |
| [layers_modes](#18-the-layered-and-irregular-workloads-by-mode) | How far is each mode from the fastest on the new workloads? |
| [irregular_idle](#19-idle-cores-on-the-triangular-kernel) | Why does the split along the uneven axis lose on the triangular kernel? |
| [decode_layer_idle](#20-the-narrow-layers-at-48) | What do the decode chain's 16-CTA layers do at 4×8? |
| [equal_cores](#21-chiplet-builds-against-a-monolithic-die) | With equal cores and L2, how much does splitting into chiplets cost? |
| [launch_depth](#22-launch-buffer-depth) | What does a deeper launch buffer do to central dispatch and to mode 3? |
| [chain_length](#23-chain-length-and-the-boundary) | Does a longer chain dilute the kernel boundary? |

---

## 1. Dispatch under hub memory

**Question.** With the data link on and hub memory, how far is stock central
dispatch behind the two static splits at each design point?

**Takeaway.** Central dispatch is the slowest at all four design points:
contiguous is 1.2–4.8% faster and interleaved 4.8–9.7% faster.

![dispatch_hub](dispatch_hub.png)

**Runs.** Set `sgemm_chain`: `c2x4_{stock,mode1,mode2}_link`,
`c4x4_…_link`, `c4x8_…_link`, `perf1_c4x4_{stock,mode1,mode2}_link_n128`.
Matches `c2_mode2_link_discussion.md` §4.4 to the cycle.

**Caveats.** The 128×128 runs exist only with `--perf=1`; counters do not
change cycles (`c2_mode2_link_discussion.md`, Run logs). The 4×8 point is
central dispatch's worst of three link-latency settings: it trails
contiguous by 5.0% and interleaved by 10.7% at setting 20, but by about 2%
and 7% at settings 19 and 21. Central dispatch is still the slowest at every
design point and setting tested ([central_sensitivity](#12-sensitivity-of-central-dispatch-to-one-cycle-of-timing),
`chiplet_memory_discussion.md` §4.6).

## 2. Why central dispatch loses

**Question.** At 4×8 every core runs the same 8 CTAs per launch; why is
central dispatch slower?

**Takeaway.** Under central dispatch per-core busy time spreads 6.4% (85,117
to 90,549 cycles), against 0.25% under either static split; a launch waits
for its slowest core, and that wait is the 6.2% idle time.

![core_busy_4x8](core_busy_4x8.png)

**Runs.** Set `sgemm_chain`: `perf1_c4x8_{stock,mode1,mode2}_link`, with
their 32 rows each in `per_core.csv` (busy cycles summed over the chain).
Every core has 31,440 instructions in all three.

**Caveats.** Spread here is (slowest − fastest) / fastest. The doc rounds
the same numbers to "6%" and "0.3%"; the figure prints two decimals. The
bar is the chain's wall cycles, so the gap from a dot to the bar is that
core's idle time. With the link off the stock spread is 1.4%
(`perf1_scale_4x8`), not shown. This is the same 4×8 setting-20 run as in
figure 1, central dispatch's worst of three link-latency settings: its idle
share is 6.2% at setting 20 but 3.7% and 3.3% at settings 19 and 21
([central_sensitivity](#12-sensitivity-of-central-dispatch-to-one-cycle-of-timing),
§4.6). The spread under central dispatch is real; its size at this one
setting is not representative.

## 3. Fewer link reads did not mean fewer cycles

**Question.** Does the dispatch mode that sends the fewest reads across the
link finish first?

**Takeaway.** No. Contiguous sends the fewest reads at every design point,
yet interleaved, with 31–60% more reads, is 3.6–6.9% faster; central sits
between them in reads and is the slowest.

![reads_vs_cycles](reads_vs_cycles.png)

**Runs.** The twelve runs of figure 1. Link reads are `link_rd` (read
requests on the data links over the chain); per launch they are 208 to
8,224, as in `c2_mode2_link_discussion.md` §4.4.

**Caveat.** Both axes are relative to contiguous dispatch at the same
design point, so contiguous is one point at the origin. Central dispatch's
reads vary by launch at 4 chiplets (for example 1,888–2,016 at 4×4); the
chain total is used. The doc attributes the gap to L1 misses inside the
chiplet, not to the link (§4.4).

## 4. The link's cost is latency, not bandwidth

**Question.** Of the data link's latency and bandwidth, which one costs
cycles?

**Takeaway.** Latency: a latency setting of 20 adds 6.9% whatever the
bandwidth, while bandwidth on top of it adds nothing at 32 B/cycle and 0.25%
at 8 B/cycle. A link with no added latency still costs 0.24%, its one built-in
extra cycle each way.

![link_latency_vs_bandwidth](link_latency_vs_bandwidth.png)

**Runs.** Set `sgemm_chain`: `c2_stock` (link off, the reference),
`c2_mode2_bw32`, `c2_stock_bwhuge`, `c2_stock_lat1`, `c2_mode2_lat20`,
`c2_mode2_link`, `c2_mode2_bw8`. 2 chiplets × 1 core, 16×16.

**Caveats.** The rows mix central and interleaved dispatch, which make the
same assignment at 2 chiplets × 1 core (`c2_stock_link` and `c2_mode2_link`
both take 31,499 cycles). "Unlimited" is a bandwidth setting of 0 with a
latency set. A smoke-test scale: the link is under 1% used here
(`c2_mode2_link_discussion.md` §4.1, §5).

## 5. Control-link latency (claim 1)

**Question.** How do wall cycles and idle time respond to the control-link
latency (`KMU_LINK_LATENCY`), for launch-buffer depths 1, 2 and 4?

**Takeaway.** Up to latency 256 the cost is under 0.5% at every depth.
Depth 1 breaks first (+15% at 1,024, +124% and 55% idle at 2,048); depth 2
holds to 1,024 (+3.1%) and depth 4 to 2,048 (+6.6%), where what remains is
about one latency of delay per launch.

![ctrl_link_latency](ctrl_link_latency.png)

**Runs.** Set `ctrl_link_sweep`: `L{0001,0016,0064,0256,1024,2048}_D{1,2,4}_n32`.
`sgemm` 32×32, one launch, 2 chiplets × 2 cores, central dispatch, data link
off. Wall cycles agree with `results/ctrl_link_sweep.csv`; idle =
core-idle cycles / (4 × wall).

**Caveats.** No doc has a result table for this sweep, so the numbers were
checked against `ctrl_link_sweep.csv` only. The breakpoints fit the model in
`docs/engineering_decisions.md` D7 (a core stalls when a round trip 2L
exceeds depth × the CTA time T; here T ≈ 29,244 / 16 ≈ 1,830 cycles, so
L ≈ 915, 1,830 and 3,660 for depths 1, 2, 4), but the model is not fitted
in the figure. The sweep is `sgemm`, not `sgemm_chain`, at 1 CTA per core
at a time. The `_n16` runs (depth 2 only) are not plotted.

## 6. Hub memory against per-chiplet memory

**Question.** How do cycles change when hub memory is replaced by
per-chiplet memory, with interleaved pages, first touch, and first touch
with a direct link (1 hop), by dispatch mode and design point?

**Takeaway.** Through the hub (2 hops) per-chiplet memory is slower in 17
of 18 comparisons, by 1.2–10.1%; the exception is central dispatch with
interleaved pages at 2×4 (1.3% faster). With a direct link (1 hop, run at
4×4 only) first touch is 1.3–3.9% faster than hub memory.

![hub_vs_per_chiplet](hub_vs_per_chiplet.png)

**Runs.** Set `chiplet_memory`: `c{2x4_n32,4x4_n64,4x8_n64}_{hub,pc_il,pc_ft}_d{0,1,2}`
and `c4x4_n64_pc_ft_h1_d{0,1,2}`. Matches `chiplet_memory_discussion.md`
§4.1 for all 21 bars.

**Caveats.** Per-chiplet builds have 4× the DRAM bandwidth of a hub build
at 4 chiplets, which favours them (§5). At 4 KB pages these chains touch
only 7 or 16 pages. The 1-hop rows exist for first touch at 4×4 only.

## 7. What the code-local correction changed

**Question.** The corrected model serves instruction fetches on every
chiplet (`VX_CFG_MEM_CODE_LOCAL=1`) instead of from one chiplet's memory
over the link. How much did that change each per-chiplet result?

**Takeaway.** Under the static dispatch modes code local is faster in all
12 cases, by 0.4–3.6%; under central dispatch it moves cycles either way,
from 3.4% faster to 5.3% slower, because central dispatch hands out CTAs by
timing.

![code_local_change](code_local_change.png)

**Runs.** Code over the link: set `chiplet_memory_code_remote`,
`c{2x4_n32,4x4_n64,4x8_n64}_pc_{il,ft}_d{0,1,2}` (`code_local` 0). Code
local: the same labels in set `chiplet_memory`. Matches the table in §3.8.

**Caveats.** Both columns use the corrected tie-break; this isolates the
code-fetch change only. The interleaved-pages runs with code over the link
equal the first sweep exactly (§3.8). The 1-hop and link-off rows of
`chiplet_memory_code_remote` are not plotted (they are not in the §3.8
table).

## 8. Dispatch at 2 chiplets under per-chiplet memory

**Question.** At 2×4, where each 32×32 matrix is one page and lives whole
on one chiplet, which dispatch mode is fastest under each memory model, and
how much of the core time is idle?

**Takeaway.** Per-chiplet memory makes every dispatch mode idle 4–8% of
core time (under 0.4% with hub memory). Under interleaved pages central
dispatch is level with interleaved dispatch (50,196 against 50,451 cycles
at setting 20, but the order flips with a one-step change of the link
latency) and 4–7% ahead of contiguous (53,373); under first touch
interleaved dispatch is fastest (51,551, against 53,930 central and 54,523
contiguous).

![central_wins_2x4](central_wins_2x4.png)

**Runs.** Set `chiplet_memory`: `c2x4_n32_{hub,pc_il,pc_ft}_d{0,1,2}`.
Matches §4.1 and §4.2.

**Caveats.** The file keeps its old name, `central_wins_2x4`, because
`chiplet_memory_discussion.md` §4.2 links to it; the title now states the
narrower finding. The first sweep's 3–9% win for central dispatch under both
placements does not hold on the corrected model (§4.2, §3.8). The cycles
panel uses dots on an axis that does not start at zero; the idle panel uses
bars from zero. At 4 chiplets central dispatch is the slowest under every
memory model (figure 6). The lowest idle share, 3.76% (central dispatch,
interleaved pages), is what "4–8%" rounds from. Central against interleaved
dispatch under interleaved pages is +0.8%, −0.5% and −1.9% at link-latency
settings 19, 20 and 21, so "level" is the honest reading; central is 4.2%,
6.0% and 6.6% ahead of contiguous at the three settings
([central_sensitivity](#12-sensitivity-of-central-dispatch-to-one-cycle-of-timing),
§4.6). The plotted values are the setting-20 runs.

## 9. Where pages land

**Question.** Which chiplet do the pages end up on, under interleaved pages
and under first touch with each dispatch mode, and does the tie-break seed
change that?

**Takeaway.** Interleaved pages spread them 5/4/4/3 (5/2 at 2 chiplets).
At 4 chiplets, first touch gives the shared pages to one chiplet: 14–16 of
16 pages under central and interleaved dispatch, and B plus the argument
page under contiguous dispatch, where each chiplet also keeps its own band.
At 2×4 all 7 pages land on one chiplet under the static splits, and split
3/4 under central dispatch. Seeds 0–3
give the same split everywhere they were run except central dispatch at
4×4, where the winner moves from chiplet 0 (14/0/2/0) to chiplet 1
(3/12/0/1).

![page_homes](page_homes.png)

**Runs.** Set `chiplet_memory`: `mem_pages` of
`c{2x4_n32,4x4_n64,4x8_n64}_pc_ft_d{0,1,2}` (seed 0) and `…_pc_il_d0` (the
script checks that `_d1` and `_d2` give the same split). Set
`chiplet_memory_seeds`: `c4x4_n64_pc_ft_s{1,2,3}_d{0,1,2}`,
`c2x4_n32_pc_ft_s{1,2,3}_d1`, `c4x8_n64_pc_ft_s{1,2,3}_d1`. The script
groups seeds with equal splits into one row. Matches §4.3.

**Caveats.** Seeds 1–3 were run only where the right-hand column says so;
rows marked "seed 0" were not tested with other seeds. Counts are
cumulative after the last launch and include the argument page. Which
chiplet wins is arbitrary in this model; that one chiplet takes the shared
pages held for every seed tried (§4.3, §5). Run time moves only with the
4×4 central-dispatch winner: 186,224 cycles at seed 0, 186,566 at seeds 1–3
(in `data/page_homes.csv`).

## 10. Larger matrices

**Question.** As the matrix grows from 64×64 to 256×256 (4×4, contiguous
dispatch), how do interleaved pages and first touch compare with hub
memory, and where do first touch's reads go at 256×256?

**Takeaway.** Hub memory's lead grows with the matrix: interleaved pages
are 2.6%, 2.9% and 8.0% behind at 64×64, 128×128 and 256×256, first touch
6.8%, 4.3% and 10.8%. At 256×256 first touch puts all of B on chiplet 0,
and the other three chiplets send about 91% of their reads across the
link; every write is local.

![n256_first_touch](n256_first_touch.png)

**Runs.** Set `chiplet_memory_large`: `c4x4_n{128,256}_{hub,pc_il,pc_ft}_d1`;
set `chiplet_memory`: `c4x4_n64_{hub,pc_il,pc_ft}_d1`. Reads per chiplet:
the `memhome.csv` rows of `chiplet_memory_large/c4x4_n256_pc_ft_d1`, mean
of the 3 kernels. The file keeps its old name because §4.5 links to it.

**Caveats.** The read counts are means over the three kernels. The
per-kernel table in §4.5 matches kernel 2's counts instead (local reads
about 1,760 / 1,880 / 1,840 on chiplets 1–3 against means of 1,837 / 1,812
/ 1,758; remote about 18,950 against 19,032–19,043); the remote shares
(91–92%) are the same either way. Which chiplet holds B is arbitrary; that
one holds all of it is not (§4.3). Cores idle: 0.05% hub, 1.56%
interleaved pages, 4.87% first touch at 256×256 (in `data/`).

## 11. Cold start

**Question.** How much of first touch's extra cycles is its cold first
kernel (host uploads to pages without a home skip the caches), and how
much persists?

**Takeaway.** With the link off, starting hub memory and interleaved pages
equally cold removes the difference: kernel 1 is within 0.3% for all three
and later kernels within 0.1%. With the link on, first touch stays behind
interleaved pages in every kernel, by about 2,350 cycles from kernel 2 on.

![cold_start](cold_start.png)

**Runs.** 4×4, 64×64, contiguous dispatch, 2 hops. Set `cold_start_warm`:
`{hub,pc_il,pc_ft}_{lk,nl}_d1`; set `cold_start_cold`
(`VORTEX_CP_NO_ALLOC_MIN=1`): `{hub,pc_il}_{lk,nl}_d1`. First touch always
starts cold, so it has one line; the script checks that
`cold_start_cold/pc_ft_*` give the same cycles. Matches the table in §4.4
to the cycle.

**Caveats.** Both panels span the same 6,500 cycles but start at different
values. The doc's "within 0.4%" for the cold starts with the link off is
kernel 1's 0.34%.

## 12. Sensitivity of central dispatch to one cycle of timing

**Question.** How much do cycles move when timing changes by one cycle (the
data-link latency setting at 19 and 21 next to the sweeps' 20)?

**Takeaway.** The static splits move smoothly: each step of one adds
0.2–1.6% and never subtracts. Central dispatch jumps by up to 3.6% in
either direction (4×8 hub memory: +3.6% from 19 to 20, then −2.2% from 20
to 21). Read a single central-dispatch number as good to about ±2%; the
static splits are stable.

![central_sensitivity](central_sensitivity.png)

**Runs.** Set `central_sensitivity`: `c{2x4_n32,4x4_n64,4x8_n64}_{hub,pc_il}_l{19,21}_d{0,1,2}`
(per-chiplet runs: interleaved pages, code local, seed 0, 2 hops). Setting
20: the matching `hub` and `pc_il` rows of set `chiplet_memory`. Data:
`data/central_sensitivity.csv` (cycles at each setting and the two step
changes). The script also prints central dispatch's gap to each static
split at each setting.

**Caveats.** Each line is relative to that mode's own setting-20 value, so
the lines meet at zero by construction and the figure shows movement, not
which mode is faster. The orderings that hold across all three settings:
under hub memory central dispatch is the slowest at every design point and
setting, 0.9–2.1% behind contiguous (5.0% at 4×8, setting 20) and 5.0–9.3%
behind interleaved (10.7% at that point). At 2×4 with interleaved pages,
central against interleaved dispatch flips sign (+0.8%, −0.5%, −1.9%). At
4×8 hub memory the three central values span 3.6%, so "about ±2%" is a
band around the middle of the range, not around the setting-20 value. Only
interleaved pages were rerun among the per-chiplet placements.

## 13. The kernel boundary's cost

**Question.** Does the kernel boundary cost what its formula says, and how
much does it add to a chain?

**Takeaway.** Every measured boundary equals its formula: the coordinator
pays L cycles per kernel (1, 16, 64), the local view 1 + 2L through the hub
(3, 33, 129), 1 + L over direct links (2, 17, 65) and 1 + 2000 for a host
round trip. Added to a 4×4 or 4×8 chain, the on-package boundaries cost at
most 0.44%; the host round trip costs 3.5–3.8% at 4×4 and 6.8–7.2% at 4×8.

![boundary_cost](boundary_cost.png)

**Runs.** Left: set `d1_arith` (2×1, 16×16, link off), `boundary_cycles` /
launches. Right: set `d1_study`, each `*_on` run against its `*_off`
baseline (the coordinator's at the same L; the local view's at L = 1, since
it ignores L with the boundary off). Data: `data/boundary_cost.csv`.
`kernel_boundary_discussion.md` §4.1, §4.2.

**Caveats.** Log scales on both panels. The coordinator's L = 64 baseline
moves with L (172,892 against 173,002 at 4×4), the known timing noise of
central dispatch. The on-package costs are small because the write-through
drain after the last retire hides most of the boundary.

## 14. Claim 2: the control share of link bytes

**Question.** What share of the die-to-die bytes is control, for the three
CTA-message formats of D3, under both write-charging rules?

**Takeaway.** For the coordinator at 4×4, control is 8.8%, 2.7% and 1.8% of
link bytes for formats (a), (b) and (c) with writes charged a full block,
and 13.4%, 4.3% and 2.8% with writes charged their real bytes; at 4×8 it is
9.3/2.9/1.9% and 14.8/4.8/3.1%. The local view sends 0.12–0.18% (full) and
0.19–0.33% (real).

![claim2_share](claim2_share.png)

**Runs.** Computed by `scripts/claim2_control_share.py --runs-only` over
`d1_study`: `c4x4_d0_L16_on`, `c4x8_d0_L16_on`, `c4x4_d1_L16_b0_on`,
`c4x4_d2_L16_b0_on`. Data: `data/claim2_share.csv` (control and data bytes
as well as the shares). `engineering_decisions.md` D3.

**Caveats.** Credits, completions and barrier messages are charged 8 B
each. The local view sends no CTA messages, so formats (b) and (c) are
equal there, and (a) charges each descriptor as a full 98 B `kmu_req_t`.
The 4×8 shares are not quoted in any note.

## 15. The slow chiplet

**Question.** With one chiplet on a slower data link, how do the dispatch
modes compare?

**Takeaway.** Mode 3 (interleaved base, 25% pool) beats every static mode
at four of the five points: by 2.0% (4×4, slow 42), 14.1% (4×4, slow 84),
13.6% (4×8, slow 84) and 3.4% (4×4, 4 B/cycle). At 4×8 with slow 42 it
moves no work and ties interleaved dispatch (+0.1%). Every lead holds at
global link latency 20 and 22.

![slow_chiplet](slow_chiplet.png)

**Runs.** Set `d2_slow`: `c{4x4,4x8}_n64_hub_s{42,84,bw4}_d{0,1,2}` and
`_d3_b1_p25`, with the `_g20` / `_g22` reruns where they exist. Data:
`data/slow_chiplet.csv`. `rebalance_discussion.md` §4.6.

**Caveats.** Each panel has its own scale. 4×8 with slow 42 has no runs at
latency 20 and 22 (no mode-3 lead to check). Central dispatch's range at
the 4 B/cycle point spans 4.5%.

## 16. Split or adaptivity?

**Question.** Is mode 3's slow-chiplet win adaptivity, or the right split
that a static, compiled table could also give?

**Takeaway.** Under hub memory with a slow chiplet, the weighted-interleaved
table run by the local view (mode 4) matches or beats mode 3 at every point
and every latency (0.4–6.1% ahead; a tie at 4×8 slow 42). Under first touch
the table plus stealing (mode 3 with the table as base) is fastest: 2.2–4.0%
ahead of the best static mode at 4×4 and 0.7–2.4% at 4×8.

![split_or_adaptivity](split_or_adaptivity.png)

**Runs.** Set `map_study`: per point `_d0`, `_d1`, `_d2`, `_d3_b1_p25` and
the fastest table runs (see `data/split_or_adaptivity.csv`), each at latency
21 and its `_g20` / `_g22` reruns. `mapping_table_discussion.md` §4.4.

**Caveats.** The table picks are the fastest at latency 21, as in the note;
at four points their counts are replayed from mode 3's own runs (`obs`),
which is learning from a run of the same kernel, not a compile-time
profile (`prof`). "Mode 3 + table" uses each point's fastest pool (0 or 25).

## 17. Why stealing pays where it does

**Question.** Does the whole-CTA threshold predict where stealing pays?

**Takeaway.** Yes, at every point. With one slow chiplet the ratio of fast
to slow time per CTA is 0.907, 0.921 and 0.751 at 4×4 and 0.733 at 4×8 slow
84, below the n/(n+1) threshold (0.941, 0.889), and mode 3's 25% pool gains
4.3–17.2%. At 4×8 slow 42 the ratio (0.895) is just above 0.889 and nothing
is gained. Under first touch (one fast chiplet) the ratios 0.862 and 0.865
are above n/(n+C−1) (0.842, 0.727) and the pool costs 0.4% and 0.9%.

![steal_threshold](steal_threshold.png)

**Runs.** Ratios from per-core busy cycles of the `--perf=1` mode-1 runs:
`d2_slow/perf1_*`, `d2_first_touch/perf1_c{4x4,4x8}_ft_d1` (`per_core.csv`).
Gains: mode 3 contiguous pool 25 against pool 0 in the same sets. Data:
`data/steal_threshold.csv`. `rebalance_discussion.md` §5.

**Caveats.** Time per CTA is measured under contiguous dispatch; the
first-touch threshold assumes chiplets 1–3 run at one speed.

## 18. The layered and irregular workloads by mode

**Question.** On chains of changing shape and on a kernel with unequal
CTAs, how far is each mode from the fastest?

**Takeaway.** Interleaved dispatch and mode 3 are fastest, and tied, on the
uniform chains; central dispatch is 0.6–14.9% and contiguous 0.9–20.8%
behind. On the triangular kernel the split along the uneven axis loses:
contiguous is 46.6–49.2% behind when work grows by row, interleaved
16.5–24.0% when it grows by column.

![layers_modes](layers_modes.png)

**Runs.** Sets `layers_char` (latency 21, control latency 1, boundary off)
and `layers_noise` (20, 22). Data: `data/layers_modes.csv`.
`sgemm_layers_discussion.md` §4.1, §4.5.

**Caveats.** The gap at each latency is against the fastest mode at that
latency. The decode chain with M = 4 is the `decode+` workload (dims
64,256,64,256,64).

## 19. Idle cores on the triangular kernel

**Question.** Why does the split along the uneven axis lose on the
triangular kernel?

**Takeaway.** Its cores sit idle: contiguous dispatch idles 31.2–31.6% of
core time when work grows by row, interleaved 19.1–23.6% when it grows by
column. Mode 3 recovers most of the column imbalance at 4×4 (7.3% idle) and
little at 4×8 (20.6%).

![irregular_idle](irregular_idle.png)

**Runs.** Set `layers_char`, `c_{4x4,4x8}_{irow,icol}_d{0,1,2,3}_L1`. Data:
`data/irregular_idle.csv`. `sgemm_layers_discussion.md` §4.2.

**Caveats.** Central dispatch's idle shares are not quoted in the note.

## 20. The narrow layers at 4×8

**Question.** What do the 16-CTA layers of the decode chain do at 4×8?

**Takeaway.** They leave half the cores idle (50.1%) and take as long as at
4×4 (19,092 against 18,754 cycles); the 64-CTA layers halve.

![decode_layer_idle](decode_layer_idle.png)

**Runs.** Set `layers_char`, `c_4x4_dec4_d2_L1` and `c_4x8_dec4_d2_L1`,
per launch from `launches.csv`. Data: `data/decode_layer_idle.csv`.
`sgemm_layers_discussion.md` §4.3.

**Caveats.** Interleaved dispatch only; the note quotes layers 1 and 2,
layers 3 and 4 repeat them within 1%.

## 21. Chiplet builds against a monolithic die

**Question.** With the same cores and the same total L2, how much does
splitting into chiplets cost?

**Takeaway.** With the data link off, every build is within −0.6% and +2.4%
of the monolithic die. With the link on, the cost is 3.2–5.6% for
interleaved dispatch and mode 3, and 6.5–15.0% for central dispatch; 4×4 is
the most expensive build of 16 cores.

![equal_cores](equal_cores.png)

**Runs.** Set `equal_cores`: monolithic `c1x8_mono`, `c1x16_mono` (central
dispatch, link off) and every build at link off / on, dispatch 0–3, with
latency 20 / 22 reruns for central dispatch and mode 3. Data:
`data/equal_cores.csv`. Tables: `results/runs/equal_cores/notes/tables.md`.

**Caveats.** The monolithic reference has no link at all, so the link-on
rows include the link's whole cost.

## 22. Launch-buffer depth

**Question.** Does a deeper launch buffer help central dispatch, and what
does it do to mode 3's stealing?

**Takeaway.** At 4×8, central dispatch falls from 92,441 cycles at the
stock depth 2 to 84,120 at depth 8 (−9.0%, idle 6.19% to 0.30%), within
0.5% of interleaved dispatch. At 4×4 it gains 1.8% and stays 7.3% behind.
Mode 3 does not move. With a slow chiplet, mode 3 steals 12, 12, 8 and 0
CTAs at depths 1, 2, 4 and 8 and gets 2.7% slower: a deeper buffer commits
the tail to the slow chiplet before anyone can steal it.

![launch_depth](launch_depth.png)

**Runs.** Set `launch_depth`, control latency 1. Data:
`data/launch_depth.csv`. Tables: `results/runs/launch_depth/notes/tables.md`.

**Caveats.** Control latency 16 gives the same cycles at every depth (only
idle moves, by under 0.1 points). Interleaved dispatch was run at depths 1
and 8 only.

## 23. Chain length and the boundary

**Question.** Does a longer chain dilute the kernel boundary?

**Takeaway.** No: the boundary is a fixed cost per kernel, so its share is
flat with chain length: 0.03% for the coordinator, 0.06% for the hub
barrier and 3.6–3.7% for a host round trip. Kernels after the first run
slightly faster (interleaved: 53,373 cycles for one kernel, 52,446 per
kernel over 12).

![chain_length](chain_length.png)

**Runs.** Set `chain_length` (4×4, 64×64, chains of 1, 3, 6, 12). Data:
`data/chain_length.csv`. Tables: `results/runs/chain_length/notes/tables.md`.

**Caveats.** The coordinator has no barrier; its "hub" and "host" runs are
the same build and agree.

## 24. What going chiplet costs, by packaging technology

**Question.** What is headline figure 1's cost (the geometric mean over its 7
workloads of cycles against the monolithic GPU) when the data link is a 3D,
2.5D silicon or organic-substrate link instead of the current one?

**Takeaway.** Interleaved split, range over the four builds: organic (30 ns,
4.8 GB/s per core) 5.4–6.3% with hub memory and 2.9–4.1% with per-chiplet
memory; 2.5D silicon (10 ns) 0.7–1.7% and −0.7 to +0.0%; 3D (2.5 ns)
−0.8 to +0.1% and −1.7 to −0.6%; the current link (52.5 ns) 8.9–11.8% and
6.9–9.5%. The stealing coordinator is within 0.15 points of the interleaved
split at every technology, build and memory model. No policy's standing
moves by more than timing noise; the stock coordinator trails by more on
organic and the current link than on 3D and 2.5D with hub memory.

![packaging_cost](packaging_cost.png)

**Runs.** Sets `pkg_presets` and `pkg_presets_pc` (the `org`, `si`, `3d`
presets under dispatch 0–3, and the link off under 0, 1 and 3), with
figure 1's own `equal_cores{,_pc}` and `equal_cores_wl{,_pc}` for the
monolithic references, the current link and the link off under the
interleaved split. Data: `data/packaging_cost.csv` (every build's value);
per workload, `data/packaging_cost_by_workload.csv` (table P4). Discussed in
`docs/packaging_exploration_discussion.md` §2–§3.

**Caveats.** The mark is the mean of the four builds' values and the line
their minimum to maximum, not figure 1's per-build bars. Bandwidth is per
simulated core, 0.4 times the real figure.

## 25. Cost against the link's latency

**Question.** How does the cost grow with latency per crossing, per workload,
with no bandwidth limit?

**Takeaway.** With hub memory, close to linearly: 0.22–0.25 points per ns
on the mean, from −1.2% (link off) to +17.5% at 80 ns at 4 × 4. With
per-chiplet memory it bends upward: 5.1 points from 0 to 30 ns, 7.9 from
52.5 to 80 ns. `pathfinder` and `sgemm_layers` rise fastest.

![packaging_latency_sweep](packaging_latency_sweep.png)

**Runs.** Sets `pkg_sweep` and `pkg_sweep_pc` (`<w>_<b>_L<L>_binf_d2`,
5–80 ns), with `pkg_presets{,_pc}` for the 2.5 ns `3d` point and
`equal_cores_wl{,_pc}` for the link off; 4 × 4 and 2 × 8, interleaved split.
Data: `data/packaging_latency_sweep.csv`. Discussed in
`docs/packaging_exploration_discussion.md` §4.1.

**Caveats.** The bars above the panels are each technology's plausible
latency from `docs/packaging_exploration_plan.md` §2.2, not measurements.

## 26. Cost against the link's bandwidth

**Question.** At organic's 30 ns, where does bandwidth per core start to
cost, and for which workloads?

**Takeaway.** Below the organic preset's 4.8 GB/s per core. There the mean
is 0.05–0.38 points above no limit; at 2.4 GB/s it is 1.1–2.2 points above
`org`, and at 0.6 GB/s 22.8–47.7% slower than monolithic, with `nw` at up to
+141.7%. `nw`, `lud` and `guassian` carry most of the climb, and
`pathfinder` rises to +32.1% at 0.6 GB/s (4 × 4, hub memory).

![packaging_bandwidth_sweep](packaging_bandwidth_sweep.png)

**Runs.** Sets `pkg_sweep` and `pkg_sweep_pc` (`<w>_<b>_L12_b<tok>_d2` and
`<w>_<b>_L12_binf_d2`), with `pkg_presets{,_pc}` for the 4.8 GB/s `org`
point; 4 × 4 and 2 × 8, interleaved split. Data:
`data/packaging_bandwidth_sweep.csv`. Discussed in
`docs/packaging_exploration_discussion.md` §4.2.

**Caveats.** Shaded points are at 144 B/cycle per chiplet or more, where the
link cannot bind (19.2 GB/s at 4 × 4; 9.6 and 19.2 at 2 × 8), so they equal
no limit. The 2.5D marker is that preset's bandwidth only; its latency is
10 ns, not this sweep's 30. Small chiplets (4 × 2, 2 × 4) were not swept.

## 27. The packaging study in two figures: each technology on the latency curve

**Question.** Where does each packaging technology land on the curve of
cost against latency per crossing, and does its bandwidth limit take it off
that curve?

**Takeaway.** The technologies differ by latency. Interleaved split, mean of
the four builds: with hub memory, 3D −0.3%, 2.5D +1.2%, organic +5.9% and
the current link +10.3%; with per-chiplet memory −1.1%, −0.3%, +3.5% and
+8.2%. Where both were run (4 × 4 and 2 × 8), each preset is within 0.5
points of the sweep with no bandwidth limit at its latency (sensitivity
checks c and g). Carried over in cycles instead of ns, organic's latency is
80 ns, where the cost is +17.8% (hub) and +15.1% (per-chiplet).

![packaging_summary_latency](packaging_summary_latency.png)

**Runs.** The latency sweep of figure 25 (`pkg_sweep{,_pc}`
`<w>_<b>_L<L>_binf_d2`, the `3d` preset at 2.5 ns, the link off at 0 ns)
and the interleaved split of figure 24 (`pkg_presets{,_pc}` and figure 1's
`equal_cores{,_pc}`, `equal_cores_wl{,_pc}`). Data:
`data/packaging_summary_latency.csv` (every build's value behind each line
point and dot). Discussed in `docs/packaging_exploration_discussion.md`,
"In two figures".

**Caveats.** A line point is the mean of 4 × 4 and 2 × 8 only; a dot is the
mean of all four builds, so a dot can sit off the line by the build mix
alone: the current link's hub-memory dot is 0.7 points below the line
because 2 × 4 and 4 × 2 cost less. The two memory models' dots are drawn
0.9 ns either side of their latency. 80 ns is a sweep point, not a preset.

## 28. The packaging study in two figures: what moves the cost

**Question.** How far does the choice of packaging technology move figure
1's cost, against the other things the study varied: the hop count, the unit
a real latency is carried over in, bandwidth and dispatch?

**Takeaway.** In points of the geometric mean, mean over builds: 3D to
organic adds 6.20 (hub) and 4.58 (per-chiplet). Carrying organic's latency
over in cycles instead of ns (30 to 80 ns) adds 11.95 and 12.01, 1.9 and
2.6 times as much; one crossing per remote access instead of two takes 2.85
off organic with per-chiplet memory. Halving organic's bandwidth adds 1.65 and
1.28, and removing its limit takes off 0.22 and 0.18. The stock coordinator
costs 1.48 and 0.82 more than the interleaved split on organic (up to 2.44);
the stealing coordinator is within 0.15 of it at every technology and build.

![packaging_summary_effects](packaging_summary_effects.png)

**Runs.** The same runs as figures 24–26, with `pkg_checks`
(`<w>_<b>_org_h1_d2`) for one crossing per remote access. Data:
`data/packaging_summary_effects.csv` (one row per change, memory model and
technology, with every build's value and the plotted mean and range); the
script also prints the rows as markdown. Discussed in
`docs/packaging_exploration_discussion.md`, "In two figures", §3 and §6.

**Caveats.** Rows from the sweeps (cycles against ns, bandwidth) cover 4 × 4
and 2 × 8 only; the others cover all four builds, and the stealing row also
pools the five technologies. One crossing exists only for per-chiplet
memory. The dispatch rows sit inside the stock coordinator's timing noise of
about ±2% (figure 1) except its 2.44-point deficit at 4 × 4 with hub memory.
"Bandwidth limit removed" also bounds the full-block write charging
(sensitivity check c).

**Drawing figures 24–28.** In the project container:

```bash
./container.sh exec "cd /work && python3 scripts/plot_packaging.py"
```

It writes the five figures as SVG and a 3,840 px PNG in the headline
figures' style, `data/packaging_*.csv` (the five figures, tables P4 and P5,
the sensitivity checks and the plan comparison), prints the tables as
markdown, and runs the
integrity checks (it reproduces headline figure 1's data to three decimals).
A missing, duplicated or failed run stops it; `--only NAME`, `--out DIR`
and `--allow-missing` are as in its header.

---

## Candidate questions

Phase 1 kept all ten candidate questions. On the corrected data, figure 7
(what the code-local correction changed) was added, and figures 8 and 10
were reframed: figure 8 no longer claims that central dispatch wins at
2×4, and figure 10 compares three memory models across three matrix sizes
instead of first touch against hub memory at 256×256 only. Figure 12
(sensitivity of central dispatch to one cycle of timing) was added after a
review. Left out: the
remote-read share under central dispatch at 2×4 (41% against 47%, §4.2),
the 1-hop interleaved-pages run, and link-off points in figure 1.

## Style

Colours follow one entity across figures: dispatch mode is blue (central),
orange (contiguous), aqua (interleaved); memory organisation is violet
(hub), green (interleaved pages), pink (first touch). Both trios pass the
colour-vision checks of the dataviz validator for any pair; neither relies
on a red/green distinction. Control-link depth is one blue from light
(depth 1) to dark (depth 4); page counts are one blue from light to dark.
Figures 13–23 add three policy colours, validated together for any pair:
mode 3 is violet, a dispatch table run by the local view (mode 4) green, and
mode 3 with a table as its base magenta. Violet, green and magenta mean hub
memory, interleaved pages and first touch in figures 6–12; no figure uses
both meanings. No four hues of the palette pass the any-pair checks, so
where the three static modes and mode 3 appear together, the mode is the row
or column and colour is only a second cue; static modes that are only the
background are grey. Two-step blues are ordinal (4×4 light, 4×8 dark; writes
charged a full block light, real bytes dark); heat tables use one blue ramp.
Every coloured mark also has a legend or a direct label, and every number
is in `data/<name>.csv`. `python3 scripts/plot_results.py --check` compares
the numbers of figures 13–23 with the notes' tables and lists every value
that differs or that no note quotes. SVGs carry text as paths and no timestamp, so they
render the same in any viewer and a rerun on the same data gives identical
files.
