# Figures

Ten figures, each answering one question from the dispatch, link and memory
studies. All are drawn by one script from the tables in `results/`:

```bash
# from the worktree root, on the host (matplotlib is in the project container)
./container.sh exec "cd /work/.claude/worktrees/numa-memory && python3 scripts/plot_results.py"
```

Inside the container, `python3 scripts/plot_results.py` from the worktree
root does the same. The container has matplotlib 3.5.1 and Python 3.10; the
script needs nothing else. It writes `<name>.png` (180 dpi) and `<name>.svg`
here, and `data/<name>.csv` with the numbers each figure plots, and prints
those numbers. Runs are picked by their fields in `all_runs.csv` (set,
design point, dispatch, memory, placement, hops, link settings, and an empty
`env`/`perf` unless named); a missing or duplicated run stops the script with
the criteria it used. Runs whose SimX output was printed in hexadecimal are
dropped before any selection.

Vocabulary is the docs': *central* (stock KMU), *contiguous* and
*interleaved* dispatch; *hub memory* and *per-chiplet memory*; *interleaved
pages* and *first touch* (placement, a separate axis from dispatch).
"Cycles" is the sum of a run's launch wall cycles. "Design point" is
chiplets × cores per chiplet, matrix size. The data link is at setting 20
(21 cycles per crossing) and 32 B/cycle per lane wherever it is "on".

**Provisional data.** Every figure that uses first-touch runs marks them
with ▲ and says so in a note under the plot: they are from before the
first-touch tie-break fix (`docs/chiplet_memory_discussion.md` §4.3) and will
be regenerated. Those are `hub_vs_per_chiplet`, `central_wins_2x4`,
`page_homes`, `n256_first_touch` and `cold_start`. See
[Regenerating after the first-touch reruns](#regenerating-after-the-first-touch-reruns).

| Figure | Question |
|---|---|
| [dispatch_hub](#1-dispatch-under-hub-memory) | How far is central dispatch behind the static splits? |
| [core_busy_4x8](#2-why-central-dispatch-loses) | Why does central dispatch lose at 4×8? |
| [reads_vs_cycles](#3-fewer-link-reads-did-not-mean-fewer-cycles) | Did fewer link reads mean fewer cycles? |
| [link_latency_vs_bandwidth](#4-the-links-cost-is-latency-not-bandwidth) | Is the link's cost latency or bandwidth? |
| [ctrl_link_latency](#5-control-link-latency-claim-1) | How do cycles and idle time respond to control-link latency? |
| [hub_vs_per_chiplet](#6-hub-memory-against-per-chiplet-memory) ▲ | Is per-chiplet memory faster or slower than hub memory? |
| [central_wins_2x4](#7-where-central-dispatch-wins) ▲ | Where does central dispatch win? |
| [page_homes](#8-where-pages-land) ▲ | Where do the pages land? |
| [n256_first_touch](#9-256256) ▲ | What does first touch do at 256×256? |
| [cold_start](#10-cold-start) ▲ | How much of first touch's deficit is its cold start? |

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

**Caveat.** The 128×128 runs exist only with `--perf=1`; counters do not
change cycles (`c2_mode2_link_discussion.md`, Run logs).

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
(`perf1_scale_4x8`), not shown.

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
of 18 comparisons, by 3–12% in 16; with a direct chiplet-to-chiplet link
(1 hop, 4×4 only) first touch is level with hub memory or slightly ahead
(0.4–1.5% faster).

![hub_vs_per_chiplet](hub_vs_per_chiplet.png)

**Runs.** Set `chiplet_memory`: `c{2x4_n32,4x4_n64,4x8_n64}_{hub,pc_il,pc_ft}_d{0,1,2}`
and `c4x4_n64_pc_ft_h1_d{0,1,2}`. Matches `chiplet_memory_discussion.md`
§4.1 for all 21 bars.

**Caveats.** ▲ The first-touch rows are from before the tie-break fix and
will be regenerated; until then they are provisional (where first touch
puts B, the code and the arguments is decided by a tie-break, §4.3). The
interleaved-pages rows do not depend on it. Per-chiplet builds have 4× the
DRAM bandwidth of a hub build at 4 chiplets, which favours them (§5 item 4).
4 KB pages: these chains touch only 7 or 16 pages.

## 7. Where central dispatch wins

**Question.** Is there a configuration where central dispatch beats the
static splits?

**Takeaway.** At 2×4 with per-chiplet memory central dispatch is the
fastest of the three (by 3–9%), because the static splits idle 6–9% of core
time waiting for the chiplet farther from the data; under hub memory it was
the slowest.

![central_wins_2x4](central_wins_2x4.png)

**Runs.** Set `chiplet_memory`: `c2x4_n32_{hub,pc_il,pc_ft}_d{0,1,2}`.
Matches §4.1 and §4.2.

**Caveats.** ▲ The first-touch row is provisional (tie-break fix pending).
The result does not depend on it: it holds under interleaved pages, where
placement is fixed by address (§4.2). The cycles panel uses dots on an axis
that does not start at zero; the idle panel uses bars from zero. It does
not hold at 4 chiplets (figure 6).

## 8. Where pages land

**Question.** Which chiplet do the pages end up on, under interleaved pages
and under first touch with each dispatch mode?

**Takeaway.** Interleaved pages spread them 5/4/4/3 (5/2 at 2 chiplets).
First touch puts the shared pages (B, code, arguments) on one chiplet under
every dispatch mode. Under central and interleaved dispatch that is all or
nearly all pages (16/0/0/0, 15/0/0/1); under contiguous dispatch at 4
chiplets each chiplet also keeps its own band (2 pages). At 2×4 all 7 pages
land on one chiplet under every dispatch, since a 32×32 matrix is one page.

![page_homes](page_homes.png)

**Runs.** Set `chiplet_memory`: `mem_pages` of
`c{2x4_n32,4x4_n64,4x8_n64}_pc_ft_d{0,1,2}` and `…_pc_il_d0`. The script
checks that `…_pc_il_d1` and `…_pc_il_d2` give the same split before
drawing one row for them. Matches §4.3.

**Caveats.** ▲ All first-touch rows are provisional: which chiplet takes
the shared pages, and that one chiplet takes them all, is the model's
tie-break, not a property of first touch (§4.3). Only a chiplet's own band
under contiguous dispatch is unaffected. Counts are cumulative after the
last launch and include code and argument pages.

## 9. 256×256

**Question.** At 256×256 (64 pages per matrix), what does first touch do to
local and remote reads, and to cycles against hub memory?

**Takeaway.** Each chiplet owns its band of the chained matrices and every
write is local, but all of B sits on chiplet 1, so the other three send
about 91% of their reads across chiplets; every kernel takes about 11% more
cycles than under hub memory.

![n256_first_touch](n256_first_touch.png)

**Runs.** Set `probes`: `probe_n256_pc_ft_d1` (per-chiplet, first touch,
2 hops; its `memhome.csv` rows, averaged over the 3 launches) and
`probe_n256_hub_d1` (hub memory). 4×4, contiguous dispatch, `--perf=5`.
Matches §4.5.

**Caveats.** ▲ Provisional: which chiplet holds B, and that one chiplet
holds all of it, follows from the tie-break (§4.3). Idle time is 4.9% under
first touch against 0.05% under hub memory (not plotted).

## 10. Cold start

**Question.** How much of first touch's extra cycles is its cold first
kernel (host uploads to unplaced pages skip the caches), and how much
persists?

**Takeaway.** With the link off, starting hub memory and interleaved pages
equally cold removes the difference: kernel 1 is within 0.3% for all three
and later kernels within 0.1%. With the link on, first touch stays behind
interleaved pages in every kernel, by about 2,360 cycles from kernel 2 on.

![cold_start](cold_start.png)

**Runs.** Set `verify`, 4×4, 64×64, contiguous dispatch, 2 hops: warm
`t_{hub,il}_{lk,nl}_d1`; cold `n1_{hub,il}_{lk,nl}_d1_noalloc`
(`VORTEX_CP_NO_ALLOC_MIN=1`); first touch `t_ft_{lk,nl}_d1`. Matches the
table in §4.4 to the cycle.

**Caveats.** ▲ The first-touch lines are provisional. First touch always
starts cold, so it has one line; `n1_ft_*_noalloc` give the same cycles.
The review's hub gate (`hub_*`) repeats some of these runs, so the script
names the batch (`t_` or `n1_`) to pick one. Both panels span the same
6,500 cycles but start at different values.

---

## Candidate questions

All ten candidate questions had a clear picture in the data, so none was
dropped and none added. Considered and left out: link-off points in
figure 1 (they would answer a different question; §4.4 has them), the
1-hop interleaved-pages run (`numa/shp_il_d0_hop1`, a single point), and
the remote-read share under central dispatch at 2×4 (44% against 50%,
§4.2), which needs per-chiplet `memhome` sums the figure 7 question does
not.

## Regenerating after the first-touch reruns

The first-touch source is the `FIRST_TOUCH` setting at the top of
`scripts/plot_results.py`:

- `sweep_set` (now `chiplet_memory`): figures 6, 7, 8, and the 1-hop rows
  of figure 6;
- `n256_set` (now `probes`): figure 9;
- `cold_start_set` (now `verify`): figure 10;
- `match`: extra fields every first-touch run must match, for example
  `{"tie_seed": "0"}` if the reruns sweep the tie seed;
- `provisional`: the ▲ marks and the note.

Once `scripts/tabulate_runs.py` has added the new sets to `all_runs.csv`,
point those at them (or pass `--ft-set SET` when one set holds all of
them) and pass `--final` when the data is final:

```bash
./container.sh exec "cd /work/.claude/worktrees/numa-memory && python3 scripts/plot_results.py --ft-set <set> --final"
```

Hub-memory and interleaved-pages runs keep their current sources. The
titles state today's findings (for example "first touch piles the shared
pages onto one chiplet"); reread them against the new numbers, and update
this README's takeaways, after regenerating. `--out DIR` writes a trial set
elsewhere; `--only NAME` draws one figure.

## Style

Colours follow one entity across figures: dispatch mode is blue (central),
orange (contiguous), aqua (interleaved); memory organisation is violet
(hub), green (interleaved pages), pink (first touch). Both trios pass the
colour-vision checks of the dataviz validator for any pair; neither relies
on a red/green distinction. Control-link depth is one blue from light
(depth 1) to dark (depth 4). Every coloured mark also has a legend or a
direct label, and every number is in `data/<name>.csv`. SVGs carry text as
paths, so they render the same in any viewer.
