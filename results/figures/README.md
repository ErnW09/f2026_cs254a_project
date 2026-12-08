# Figures

Twelve figures, each answering one question from the dispatch, link and
memory studies. All are drawn by one script from the tables in `results/`:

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
Every coloured mark also has a legend or a direct label, and every number
is in `data/<name>.csv`. SVGs carry text as paths and no timestamp, so they
render the same in any viewer and a rerun on the same data gives identical
files.
