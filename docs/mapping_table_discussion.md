# Mapping table: table-driven CTA dispatch, and a weighted split against the coordinator

Notes from adding a table-driven CTA mapping and running step 1 of its study, 2026-12-08. Vortex at `3375070` (branch `cs254a/map-table`: `4008c33` adds the feature, `3375070` improves its error messages; both on the integration branch `cs254a/chiplet-d1d2` at `d28784c`). Line numbers are at `3375070`. Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [rebalance_discussion.md](rebalance_discussion.md), whose slow-chiplet result this note tests.

**Data-link settings.** "Link on" means a link that adds 21 cycles per crossing and carries 64 B/cycle per chiplet in each direction: setting 21 / 64 in the link's new meaning, which is the old 20 / 32. "Slow 42" means chiplet 3's own link adds 42 cycles per crossing at the same 64 B/cycle; "slow 84" 84 cycles; "bandwidth 4" 21 cycles at 4 B/cycle.

`sgemm_chain` with a chain of 3 and 64×64 matrices (a 16×16 grid, 256 single-CTA groups per launch), total L2 held at 1 MB, control-link latency 1, unless stated. "Cycles" is the sum of the three `LAUNCH` wall-clock counts. "Idle" is core-idle cycles over cores × wall-clock cycles. "Mode 3" without a qualifier is the coordinator configuration the rebalance note recommends: interleaved base, pool 25.

## Summary

- **A dispatch table now decides where each CTA group runs.** It names a chiplet, and optionally a core, for every group in issue order. `VX_CFG_CHIPLET_DISPATCH=4` runs it in the local view (one KMU per chiplet, as modes 1 and 2); `VX_CFG_REBALANCE_BASE=2` makes it mode 3's base share, with stealing as before (§2).
- **Nothing else moves.** The 21 acceptance cases pass, and tables equivalent to the existing splits reproduce modes 1 and 2 and mode 3's two bases line for line, in 30 of 30 pairs (§2.5).
- **Pins hold and mistakes stop the run.** 2,040 CTAs traced from the cores in 14 pinned or mixed runs all ran where the table said; every malformed or mismatched table stops with its file and line (§2.6, §2.7).
- **With hub memory and one slow chiplet, a static weighted split beats the coordinator.** A weighted-interleaved table from the mapper, run by the local view with no coordinator, is 0.4–6.1% faster than mode 3 at every slow-chiplet point and every timing point checked, and ties at 4×8 with slow 42, where neither moves any work (§4.2, §4.4).
- **So the coordinator's slow-chiplet win is the split, not adaptivity.** The counts can come from a profile: contiguous dispatch's busy cycles through a makespan model give counts as good as the ones mode 3 arrives at (§4.2, §5).
- **The layout matters as much as the counts.** Weighted-contiguous tables are 5.6–18% slower than weighted-interleaved ones with the same counts (§4.2).
- **Under first touch the split changes its own inputs, and adaptivity pays.** Pages follow the split, so a profile measured under one layout does not fit another. There a weighted base plus a 25% pool is the fastest configuration measured: 2.2–4.0% ahead of interleaved dispatch at 4×4 first touch, and 14–15% ahead of it with slow 42, at all three timing points (§4.3, §4.4).

## 1. Why

The rebalance note found the project's first claim-3 win: with one chiplet on a slow link, mode 3 (one central KMU that hands each chiplet a base share and lets an idle chiplet steal the tail of another's) beats every static split by 2–17%, beyond the timing noise (`rebalance_discussion.md` §4.6). But a slow chiplet is a fixed property of the hardware that a compiler or runtime could know before the kernel starts. A static split weighted for it, run by the local view with no coordinator at all, is the fair next opponent. If it matches mode 3, the coordinator's win came from choosing the right split, not from reacting at run time.

Two things were needed: a way to give the simulator any split (a table), and a way to compute good splits (the mapper).

## 2. The table and the two modes that use it

### 2.1 Format

The table is a text file named by the simulator's environment variable `VORTEX_DISPATCH_TABLE` (`sim/simx/kmu/dispatch_table.h:22-39`). An environment variable keeps it simulator input, like the program itself, with no runtime or driver change: it stands for a mapping that arrives with the kernel descriptor, at no cost.

```
# comment
launch <i>                  optional: the section for launch i (0-based) and later launches
grid <x> <y> <z>            optional: the CTA grid the section was made for
<group> <chiplet> <core|->  one entry per CTA group, in issue order
```

- **Groups** are numbered in the KMU's walk order: x fastest, one group per `cluster_dim` cluster.
- **Sections.** A launch with no section of its own uses the last section before it; a file with no `launch` line applies to every launch.
- **Core.** `-` means any core of the chiplet; a number pins the group to that core of the chiplet.
- **Issue order.** Each chiplet issues its own entries in file order.
- **`grid`** is an addition to the agreed format: it catches a table made for another grid with the same number of groups (8×2 against 4×4). The mapper always writes it.

### 2.2 Mode 4: the table in the local view

`VX_CFG_CHIPLET_DISPATCH=4` builds the local view exactly as modes 1 and 2 do: one KMU per chiplet with on-die lanes and no control link. `static_dispatch` includes mode 4 (`sim/simx/processor.cpp:74`), so the kernel boundary of the D1 branch treats it as local view.

- Each chiplet's KMU keeps one queue per core of the entries pinned to that core, and one queue of entries for any core, both in table order (`kmu.cpp:425-449`).
- A ready lane, found round-robin from the KMU's pointer as in modes 1 and 2, takes its own pinned entry first, else an entry for any core. A lane with neither is passed over, so a pinned entry never blocks another core's work (`kmu.cpp:496`).
- A cluster group's members all go to one core, as in every mode.

### 2.3 Mode 3 with a table base

`VX_CFG_REBALANCE_BASE=2` takes each chiplet's base share in mode 3 from the table: its entries, in table order. The pool is the last `VX_CFG_REBALANCE_POOL` percent of that list.

- Shares are now lists for every base, with an issued flag per entry (`kmu.cpp:415-494`). Bases 0 and 1 build the lists the old position arithmetic described, and reproduce it exactly (§2.5).
- The owner's ready lane takes its pinned entries first, then entries for any core. A chiplet steals only when none of its own entries are left; a stolen entry loses its pin and goes to the thief's ready core (`kmu.cpp:364`).
- With pins, a chiplet's ready lane that has nothing of its own may wait while another of its lanes still has pinned work; the coordinator tries the chiplet's next ready lane (`kmu.cpp:320-340`).

### 2.4 How it is built

- **Parsing and checks** are in `sim/simx/kmu/dispatch_table.cpp`. The processor reads the table when it is built (`processor.cpp:82-94`) and, before each launch, hands every KMU the table and the launch's index (`processor.cpp:594`). The KMU checks its section against the launch's grid when it starts.
- **Settings** (`VX_config.toml:407-430`): `VX_CFG_CHIPLET_DISPATCH` gains 4, `VX_CFG_REBALANCE_BASE` gains 2. Defaults unchanged.
- **Output.** Mode 4 prints `LAUNCH: dispatch=table, entries=<n>, pinned=<n>, ctas_per_chiplet=a,b,...`; mode 3 with base 2 prints `base=table` and appends `, entries=<n>, pinned=<n>` to its existing line.
- **Core-side trace.** With `VORTEX_CTA_TRACE` set, every core prints each CTA it admits: `CTATRACE: core=<id> ctx=<launch> block=<x>,<y>,<z>` (`sim/simx/cta_dispatcher.cpp:209-216`). It is off by default and prints nothing otherwise.

### 2.5 Existing results are unchanged

- **Defaults.** `scripts/accept/accept.sh <build> --new-link` passes 21 of 21 on both commits (sets `map_accept`).
- **Equivalence** (set `map_equiv`). Every pair below is equal line for line in every `LAUNCH`, `DATALINK`, `MEMHOME`, `PERF`, `BOUNDARY` and `CTRLLINK` line, except the dispatch line, of which the CTAs and steals per chiplet are also equal (`map_equiv/notes/equiv_cmp.txt`):

| Point | Mode 4, contiguous table = mode 1 | Mode 4, interleaved table = mode 2 | Mode 3 table base = base 0 / base 1, pool 0 and 25 |
|---|---|---|---|
| 2×4, 32×32, hub, link on | 50,230 | 48,409 | 50,230 / 48,409 at both pools |
| 4×4, hub, link on | 170,318 | 158,527 | 170,318 / 158,279 at both pools |
| 4×8, hub, link on | 88,002 | 83,493 | 88,002 / 83,479 at both pools |
| 4×4, first touch, link on | 181,844 | 170,173 | pool 0: 181,844 / 170,486; pool 25: 182,537 / 170,779, the same steals |
| 4×1, `-n12` (9 groups), link off | 12,934 | 12,926 | pool 0: 12,934 / 12,926; pool 25: 12,923 / 12,926 |

### 2.6 Core pins hold

Set `map_pins`: 14 runs with pinned or mixed tables (`mapper.py pinned`), on vecadd, sgemm `-n32`, multikernel (three launches), cta_cluster `-g9` (9 clusters of 4 CTAs, DXA on) and `sgemm_chain -n64`, at 4×2, 2×2 and 4×4, in mode 4 and in mode 3 with a table base and pool 0. All pass.

`check_pins.py` reads the core-side `CTATRACE` lines, maps each block to its group, and checks the chiplet and, for a pinned entry, the core. Over the 14 runs, 2,040 CTAs were traced: 1,546 ran on their pinned core, 494 unpinned ones on their chiplet, and none anywhere else (`map_pins/notes/pins_check.txt`). Checked against the wrong table, the same check reports 52 mismatches out of 64.

### 2.7 Errors

Set `map_errors`: each rule broken on purpose. Every run stops before the first CTA with a message naming the file and line:

| Case | Message |
|---|---|
| Missing group | `missing_group.txt:2: section has 8 entries, launch 0 has 9 CTA groups (group 8 is missing)` |
| Duplicate group | `duplicate_group.txt:10: group 3 listed twice (first at line 5)` |
| Group out of range | `group_out_of_range.txt:10: group 9 out of range (launch 0 has 9 groups)` |
| Chiplet out of range | `chiplet_out_of_range.txt:10: chiplet 4 out of range (the build has 4)` |
| Core out of range (modes 4 and 3) | `core_out_of_range.txt:10: core 1 out of range (a chiplet has 1 core)` |
| Grid mismatch | `grid_mismatch.txt:2: section made for grid 4x4x1, launch 0 has grid 3x3x1` |
| Malformed entry / core | `bad_entry.txt:10: expected '<group> <chiplet> <core\|->'`; `bad_core.txt:10: core must be '-' or a core number` |
| No section for launch 0 | `no_section_for_launch0.txt:2: no section for launch 0 (the first section is for launch 1)` |
| Sections out of order | `sections_out_of_order.txt:12: launch sections must be in increasing order` |
| Entries before the first `launch` | `entries_before_launch.txt:11: entries before the first 'launch' line` |
| `grid` after entries | `grid_after_entries.txt:11: 'grid' must come once, before the section's entries` |
| Empty file / no file | `empty.txt: the table has no entries`; `does_not_exist.txt: cannot open the file` |
| No table (mode 4 / mode 3 base 2) | `VX_CFG_CHIPLET_DISPATCH=4 needs a dispatch table: set VORTEX_DISPATCH_TABLE to its file` (and the mode-3 form) |

Each message begins `Error: dispatch table <path>`; the path is shortened here.

## 3. The mapper

`scripts/map/mapper.py` is project tooling, outside Vortex (`scripts/map/README.md`). Given the grid, the cluster shape, C chiplets and K cores per chiplet, it writes:

- **Equivalents of modes 1 and 2** (`contiguous`, `interleaved`).
- **Explicit counts** per chiplet (`counts`), or counts from weights (`weights`, largest remainder), in one of two layouts:
  - *weighted contiguous*: bands in chiplet order;
  - *weighted interleaved*: a weighted round-robin that walks the groups in order and gives each to the chiplet furthest behind its quota (largest n_k·(g+1)/G − assigned_k, lowest id on a tie). Equal counts give exactly g mod C, so it keeps interleaved's column pattern as far as the counts allow.
- **Per-launch sections**: several count vectors separated by `;` give one `launch` section each.
- **Profile-guided counts** (`profile t_0,…,t_{C−1}`), from each chiplet's time per CTA. The model: chiplet k runs its n_k groups on K cores in ⌈n_k/K⌉ waves of t_k each, so the launch takes max_k ⌈n_k/K⌉·t_k, and t_k does not depend on n_k or on which groups the chiplet gets. The mapper finds the smallest such makespan and, among the count vectors that reach it, the one closest to proportional to speed. Times within 1% of each other are first averaged: otherwise cycles of measurement noise decide alone which chiplet runs an extra wave (the first version gave 64,68,64,60 at slow 42 for that reason).
- **Pinned tables** (`pinned`), for correctness tests only: each chiplet's groups in K consecutive blocks, block j pinned to core j, optionally every Nth entry pinned and the rest `-`.

## 4. Results

### 4.1 What was run

Eight points (set `map_study`): the six slow-chiplet points of `d2_slow` (4×4 and 4×8 with slow 42 and 84, 4×4 with bandwidth 4, 4×4 first touch with slow 42), and first touch alone at 4×4 and 4×8. Per point:

- **Baselines:** modes 0, 1, 2, and mode 3 contiguous and interleaved at pool 25. These reproduce `d2_slow` and `d2_first_touch` exactly (for example 167,916 and 171,425 at 4×4 slow 42).
- **Four tables** from the mapper:
  - `prof_wc`, `prof_wi`: profile-guided counts, weighted contiguous and weighted interleaved. The time per CTA is each chiplet's mean busy cycles per core under contiguous dispatch (`--perf=1`; `d2_slow/notes/perf1_busy.txt`, `d2_first_touch/perf1_*`) over its CTAs per core.
  - `obs_wc`, `obs_wi`: mode 3's own per-launch counts at pool 25, from its contiguous and interleaved runs respectively, one section per launch.
- **Each table three ways:** mode 4 (local view, static), and mode 3 with the table as base at pool 0 (static, dealt by the coordinator) and pool 25 (the table plus stealing).

Counts per launch chosen by the profile (`map_study/tools/tables/study/*_prof_*.txt` headers):

| Point | Chiplets 0 / 1 / 2 / 3 | Predicted makespan per launch (even split) |
|---|---|---|
| 4×4, slow 42 | 66, 66, 65, 59 | 60,292 (62,517) |
| 4×4, slow 84 | 68, 68, 68, 52 | 61,333 (75,486) |
| 4×8, slow 42 | 64, 64, 64, 64 | 32,655 (32,655) |
| 4×8, slow 84 | 70, 69, 69, 48 | 32,956 (39,933) |
| 4×4, bandwidth 4 | 66, 65, 65, 60 | 60,289 (61,573) |
| 4×4, first touch, slow 42 | 76, 64, 64, 52 | 62,003 (71,371) |
| 4×4, first touch | 71, 62, 62, 61 | 60,605 (60,605) |
| 4×8, first touch | 71, 62, 62, 61 | 30,870 (30,870) |

At 4×8 with slow 42 the model keeps the even split, as the whole-CTA argument of the rebalance note predicts.

### 4.2 Hub memory with a slow chiplet

Cycles at global latency 21. Change against mode 3 (interleaved, pool 25) in brackets.

| Point | Best static | Mode 3 contiguous / interleaved | Mode 4 `prof_wi` | Mode 4 `obs_wi` | Mode 4 `prof_wc` / `obs_wc` | Best mode 3 with a table base |
|---|---|---|---|---|---|---|
| 4×4, slow 42 | 171,425 (mode 2) | 179,449 / **167,916** | 166,541 (−0.8%) | 166,331 (−0.9%) | 179,133 / 178,916 | 165,685 (`obs_wi`, pool 25; −1.3%) |
| 4×4, slow 84 | 199,152 (mode 0) | 188,749 / **171,164** | 166,359 (−2.8%) | 166,359 (−2.8%) | 196,666 / 188,434 | 166,466 (`prof_wi`, pool 0; −2.7%) |
| 4×8, slow 42 | 92,981 (mode 2) | 98,158 / **93,040** | 92,981 (−0.1%) | 92,981 (−0.1%) | 98,152 / 98,152 | 93,040 (pool 0 and 25; 0.0%) |
| 4×8, slow 84 | 110,970 (mode 0) | 99,424 / **95,886** | 92,350 (−3.7%) | 93,558 (−2.4%) | 99,460 / 99,458 | 92,249 (`prof_wi`, pool 0; −3.8%) |
| 4×4, bandwidth 4 | 173,566 (mode 2) | 179,687 / **167,726** | 166,214 (−0.9%) | 166,226 (−0.9%) | 178,924 / 179,132 | 166,183 (`prof_wi`, pool 0; −0.9%) |

Idle, CTAs per chiplet over the chain, and steals for the main rows (all in `map_study/notes/study_table.txt`):

| Point | Mode 3 interleaved, pool 25 | Mode 4 `prof_wi` | Mode 3 `prof_wi`, pool 25 |
|---|---|---|---|
| 4×4, slow 42 | 3.74%; 198,195,195,180; stolen 6,3,3,0 | 4.34%; 198,198,195,177 | 4.19%; 198,193,192,185; stolen 3,0,0,8 |
| 4×4, slow 84 | 1.58%; 204,204,204,156; 12,12,12,0 | 1.57%; 204,204,204,156 | 3.81%; 201,202,200,165; 0,1,0,9 |
| 4×8, slow 84 | 6.03%; 210,206,200,152; 18,14,8,0 | 4.66%; 210,207,207,144 | 7.42%; 206,207,203,152; 2,3,1,8 |
| 4×4, bandwidth 4 | 3.59%; 197,196,195,180; 5,4,3,0 | 4.48%; 198,195,195,180 | 4.56%; 192,192,192,192; 0,0,0,12 |

- **A static weighted-interleaved table matches or beats mode 3 at every hub point,** by 0.8–3.7%, and ties at 4×8 with slow 42, where neither moves any work.
- **The profile is as good as mode 3's own counts.** Counts from contiguous dispatch's busy times through the makespan model give the same or better cycles as the counts mode 3 arrived at (−0.8% against −0.9% at slow 42; 92,350 against 93,558 at 4×8 slow 84).
- **Under hub memory the counts transfer between layouts.** The time per CTA was measured under contiguous dispatch and used for an interleaved table: chiplet speeds here depend on the link, not on where data lives, so the layout does not change them.
- **The layout matters as much as the counts.** Every weighted-contiguous table is slower than the weighted-interleaved one with the same counts, by 5.6–7.7% and by 18% at 4×4 slow 84, as contiguous dispatch is slower than interleaved among the static splits (`c2_mode2_link_discussion.md` §4.4). Mode 3 with a contiguous base is level with a weighted-contiguous table (188,749 against 188,434 at 4×4 slow 84).
- **Stealing on top of a good table adds little or costs a little.** Pool 25 on `prof_wi` moves 10–14 CTAs over the chain and changes cycles by −0.1% (slow 42), +0.1% (bandwidth 4), +2.3% (slow 84) and +3.0% (4×8 slow 84): with the right counts the steals that remain are tail noise that moves CTAs onto the slow chiplet (stolen 9 at chiplet 3 at slow 84).
- **Coordinator and local view deal a static table equally well.** Mode 3 with a table base at pool 0 is within 0.2% of mode 4 with the same table at every point.

### 4.3 First touch

| Point | Best static | Mode 3 contiguous / interleaved | Mode 4 `prof_wi` / `obs_wi` | Mode 4 `prof_wc` / `obs_wc` | Mode 3 `prof_wi` pool 25 | Mode 3 `obs_wi` pool 25 |
|---|---|---|---|---|---|---|
| 4×4, first touch, slow 42 | 201,693 (mode 2) | 188,773 / **178,492** | 184,656 / 172,825 (−3.2%) | 187,798 / 187,798 | 171,969 (−3.7%) | **171,352 (−4.0%)** |
| 4×4, first touch | **170,173** (mode 2) | 182,537 / 170,779 | 175,167 / 171,166 (+0.2%) | 176,569 / 183,467 | **165,784 (−2.9%)** | 165,872 (−2.9%) |
| 4×8, first touch | **91,728** (mode 2) | 93,600 / 91,814 | 91,541 / 90,118 (−1.8%) | 93,351 / 93,500 | **89,506 (−2.5%)** | 90,374 (−1.6%) |

Brackets against mode 3 (interleaved, pool 25). Against the best static split, the best runs are −15.0% (first touch with slow 42), −2.6% (4×4) and −2.4% (4×8).

- **Under first touch, the split changes the speeds it was computed from.** Pages are homed by whichever chiplet touches them first, so a different split puts the data elsewhere. The profile was measured under contiguous dispatch, where each chiplet keeps its band (pages 8/4/2/2); interleaved dispatch puts all 16 pages on chiplet 0, and the weighted interleaved tables home them 8/0/4/4 (`prof_wi`) and 8/0/2/6 (`obs_wi`), so the profile's counts no longer fit. `prof_wi` is 2.9% slower than interleaved dispatch at 4×4 first touch, and 6.8% slower than `obs_wi` with slow 42.
- **The profile does fit the layout it was measured under.** `prof_wc` beats contiguous dispatch by 2.9% at 4×4 first touch (176,569 against 181,844) and by 12.3% with slow 42 (187,798 against 214,141).
- **Mode 3's own counts make the best static tables here,** because mode 3 measured them under interleaved dispatch: `obs_wi` is 3.2% ahead of mode 3 with slow 42, and within 0.2% of it with first touch alone.
- **A weighted base plus stealing is best under first touch.** Mode 3 with the `prof_wi` or `obs_wi` table and pool 25 beats mode 3 by 1.6–4.0%, and beats every static mode, including at 4×4 first touch alone, where neither mode 3 (+0.4%) nor any static table had beaten interleaved dispatch. (At 4×8 first touch the static `obs_wi` table had: 90,118 against 91,728.) Here the steals run the other way: 8–23 CTAs over the chain are stolen, most by chiplet 3 (6–21), which the table gave too few, and every chiplet steals a few (for example 1,1,1,6).

### 4.4 How much the numbers move with a one-cycle change

Every comparison was run again with the global link latency at 20 and 22, chiplet 3's own link held (`lists/noise.txt`, labels `_g20` / `_g22`). Per point: modes 0, 1, 2, mode 3, and the fastest run of each kind at latency 21. Cycles at 20 / 21 / 22 (`map_study/notes/noise_table.txt`):

| Point | Best static mode | Mode 3 (interleaved, pool 25) | Fastest static table (mode 4) | vs mode 3 | Fastest mode 3 with a table base | vs mode 3 |
|---|---|---|---|---|---|---|
| 4×4, slow 42 | 171,602 / 171,425 / 171,710 (mode 2) | 166,444 / 167,916 / 169,064 | `obs_wi`: 165,826 / 166,331 / 166,878 | −0.4 / −0.9 / −1.3% | `obs_wi` pool 25: 165,492 / 165,685 / 165,990 | −0.6 / −1.3 / −1.8% |
| 4×4, slow 84 | 203,753 / 199,152 / 201,080 (mode 0) | 171,877 / 171,164 / 172,095 | `obs_wi` = `prof_wi`: 165,684 / 166,359 / 166,737 | −3.6 / −2.8 / −3.1% | `obs_wi` pool 0: 165,789 / 166,466 / 166,968 | −3.5 / −2.7 / −3.0% |
| 4×8, slow 42 | 92,547 / 92,981 / 93,005 (mode 2) | 92,697 / 93,040 / 93,010 | `obs_wi` (the even split): 92,547 / 92,981 / 93,005 | −0.2 / −0.1 / 0.0% | `obs_wi` pool 0: 92,697 / 93,040 / 93,010 | 0.0% |
| 4×8, slow 84 | 110,961 / 110,970 / 110,752 (mode 0) | 92,473 / 95,886 / 98,671 | `prof_wi`: 91,895 / 92,350 / 92,654 | −0.6 / −3.7 / −6.1% | `prof_wi` pool 0: 92,030 / 92,249 / 92,632 | −0.5 / −3.8 / −6.1% |
| 4×4, bandwidth 4 | 173,729 / 173,566 / 173,753 (mode 2) | 166,686 / 167,726 / 168,329 | `prof_wi`: 165,818 / 166,214 / 167,060 | −0.5 / −0.9 / −0.8% | `prof_wi` pool 0: 165,986 / 166,183 / 166,943 | −0.4 / −0.9 / −0.8% |
| 4×4, first touch, slow 42 | 201,532 / 201,693 / 203,149 (mode 2) | 178,168 / 178,492 / 179,338 | `obs_wi`: 174,316 / 172,825 / 174,192 | −2.2 / −3.2 / −2.9% | `obs_wi` pool 25: 173,124 / 171,352 / 173,991 | −2.8 / −4.0 / −3.0% |
| 4×4, first touch | 169,937 / 170,173 / 173,864 (mode 2) | 169,129 / 170,779 / 173,343 | `obs_wi`: 171,118 / 171,166 / 173,854 | +1.2 / +0.2 / +0.3% | `prof_wi` pool 25: 166,166 / 165,784 / 166,887 | −1.8 / −2.9 / −3.7% |
| 4×8, first touch | 90,454 / 91,728 / 91,794 (mode 2) | 90,921 / 91,814 / 91,920 | `obs_wi`: 89,443 / 90,118 / 90,697 | −1.6 / −1.8 / −1.3% | `prof_wi` pool 25: 89,121 / 89,506 / 91,123 | −2.0 / −2.5 / −0.9% |

- **Every lead of a table over mode 3 holds at all three settings.** Two points have none to hold: 4×8 with slow 42, a tie, and 4×4 first touch, where the static table is level with mode 3 (+0.2 to +1.2%) and only the table with a pool leads.
- **The static tables move smoothly; mode 3 does not always.** At 4×8 with slow 84, mode 3 takes 92,473, 95,886 and 98,671 cycles at the three settings (6.7% apart); the `prof_wi` table takes 91,895, 92,350 and 92,654.
- **Against the best static mode,** the table-plus-pool runs under first touch are ahead at all three settings: by 2.2 / 2.6 / 4.0% at 4×4 and 1.5 / 2.4 / 0.7% at 4×8.
- **The static modes move too:** interleaved dispatch by 2.2% between settings 21 and 22 at 4×4 first touch (170,173 to 173,864), central dispatch by up to 4.7% (bandwidth 4).

## 5. Adaptivity or the split?

**With hub memory and one slow chiplet: the split.** A table that gives the slow chiplet fewer CTA groups and keeps the interleaved column pattern, run by the local view with no coordinator and no messages, matches or beats mode 3's run-time stealing at every point and every timing setting measured (§4.2, §4.4). The table needs only the chiplets' relative speed. Contiguous dispatch's busy cycles, run through the makespan model, give it; so would a datasheet that says which chiplet has the slower link. Mode 3's win in the rebalance note was a way to find these counts at run time, and it finds them a little worse: its steals happen at the tail, after every chiplet has walked its equal share in order, and it moves 12–40 CTAs over the chain (2–5% of the 768) where the table simply never gives them to the slow chiplet.

This agrees with the whole-CTA argument (`rebalance_discussion.md` §5): the best reassignment is a fixed number of CTAs off each slow core, which a table can state outright. At 4×8 with slow 42 the argument says no reassignment pays; the profile-guided mapper keeps the even split there, and nothing beats it.

**Under first touch: adaptivity helps.** Here a chiplet's speed depends on where pages land, and pages follow the split. A profile measured under contiguous dispatch gives the wrong counts for an interleaved table (§4.3). The best runs combine both: a weighted base and a 25% pool, which corrects the base at run time. At 4×4 first touch, where neither mode 3 nor any static table beat interleaved dispatch, that combination is 2.2–4.0% ahead of it at all three timing points. A static table can also come close if its counts are learnt under the layout it will run (`obs_wi`, from mode 3's own interleaved runs, is 1.1–1.8% ahead of the best static mode at 4×8 first touch), but that is learning from a run of the same kernel on the same machine.

**In one line:** for a fixed, known imbalance a compiler's weighted split is enough; the coordinator earns its keep when the imbalance depends on the dispatch itself.

## 6. Where the model falls short

1. **The profile is one measurement of one layout.** Times per CTA come from contiguous dispatch's `--perf=1` busy cycles. That transfers to an interleaved table under hub memory, where speed depends on the link (§4.2), and not under first touch, where speed depends on where pages land and pages follow the split (§4.3). A profile per layout (interleaved dispatch's busy cycles) is not measured.
2. **The makespan model ignores what a chiplet's extra CTAs do to the others.** A fast chiplet that takes more CTAs reads more shared data and contends more at the L3; t_k is held fixed.
3. **Mode 3's observed counts come from mode 3 itself** at the same point. They show what a split learnt at run time is worth when replayed, not what a compiler could know.
4. **The slow chiplet is a link setting,** one chiplet at a time, as in the rebalance note. Two slow chiplets, or a slow chiplet whose speed changes during the kernel, are not run; a static table cannot follow the second.
5. **Uniform CTAs only.** A kernel whose CTAs do unequal work needs per-group weights the table format allows (any order, any counts) but the mapper does not compute.
6. **Core pins are tested for correctness only.** No study run uses them.
7. **The table arrives free.** A real local view would send each chiplet its part of the table with the descriptor: about 4 bytes per group (group and core), 1 KB for 256 groups. It is not charged to the control link (D3).
8. **Not run:** first touch at 1 hop, 128×128 and larger grids, more than 4 chiplets, and a profile measured under interleaved dispatch.

## 7. What this means for the project

- **Claim 3 needs restating.** The slow-chiplet win of the rebalance note does not show that the global view beats the local view: a local view with a weighted table, which needs no coordinator and no CTA messages, does as well or better. What it shows is that equal splits lose when chiplets are unequal. A fair comparison of the two views gives both the right split.
- **Where the global view still wins:** first touch, where the imbalance depends on the dispatch. There mode 3 with a weighted base and pool is 1.6–4.0% ahead of plain mode 3 and ahead of every static mode at 4×4, but its lead over the next-best run is small (0.4–0.7%), and at 4×8 with data-link latency 22 it is behind (91,123 against 90,697). That is the case to develop for claim 3, together with kernels whose CTAs do unequal work (`sgemm_irregular`, now in the tree; see `sgemm_layers_discussion.md`).
- **D2.** Mode 3's recommended configuration (interleaved base, pool 25) stands as the best adaptive policy without prior knowledge. With a profile, a table base and a small pool is better than either alone under first touch, and no worse than the static table under hub memory except at slow 84 (+2.3% at 4×4, +3.0% at 4×8, from tail steals onto the slow chiplet).
- **D4.** The local view is no longer limited to the two fixed rules. Its main baseline for any study with known unequal chiplets should be the weighted-interleaved table.
- **Claim 2 (D3).** A table costs control bytes that the local-view baseline does not pay today (§6 item 7): about 1 KB per kernel at 256 groups, against the coordinator's 256 CTA messages.
- **Next steps.** A profile under interleaved dispatch, to test whether a pure compile-time table can also match the combination under first touch; per-core pinned tables for locality (step 2 of the mapping study); and grids larger than 64×64, where a CTA wave is a smaller share of the launch.

## Reproducing the runs

The runs use `run_cases.sh LIST LOGDIR BUILD [BUILD ...]` (in each set's `tools/`) (one case at a time per build dir; each list line is `<label> <app> <clusters> <cores> <args> <table> <flags>`, and the table is passed as `VORTEX_DISPATCH_TABLE`). The lists and the scripts that write them are in each set's `tools/lists/`, the tables in `tools/tables/`. Each run's output is `results/runs/<set>/<label>.txt`, and its first line holds the whole command.

| Set | What it is |
|---|---|
| `map_accept` | The 21 acceptance cases on `3375070` (§2.5) |
| `map_equiv` | Equivalent tables against modes 1 and 2, and table bases against mode 3's bases 0 and 1 (§2.5) |
| `map_pins` | Pinned and mixed tables with the core-side trace (§2.6) |
| `map_errors` | One broken table per rule, and the grid probes (§2.7) |
| `map_study` | The step-1 study: baselines (`study_a`), the four tables three ways (`study_b`), and the timing checks at global latency 20 and 22 (`noise`, labels `_g20` / `_g22`) (§4) |

Tables come from `scripts/map/mapper.py`; `lists/gen_study_b.py` shows the exact calls. Raw logs are in `logs/agents/agent-map/` (git-ignored).
