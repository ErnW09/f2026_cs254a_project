# A grouped GEMM with unequal CTAs: does a coordinator beat the best static or compiled split?

Draft notes from adding an MoE-style grouped GEMM test, verifying it and making a first characterization of it, 2026-12-09. Vortex at `50681aa` (branch `cs254a/grouped-gemm`: one commit that adds the test, on `chiplet` at `0ae5a8b`). No simulator code changed. The branch was made in a local clone, `vortex-gg/`, inside the project worktree `.claude/worktrees/agent-a6484fac37ff57584`, because the agent could not add a worktree to the shared Vortex repository. On 2026-12-09 it was fetched into `vortex/` and merged into `chiplet`, which the project's `main` records. Paths are relative to `vortex/` for Vortex files and to the project folder for `docs/`, `scripts/`, `results/` and `logs/` (`logs/` in that worktree). Companion to [sgemm_layers_discussion.md](sgemm_layers_discussion.md), [mapping_table_discussion.md](mapping_table_discussion.md), [rebalance_discussion.md](rebalance_discussion.md) and [workload_candidates.md](workload_candidates.md) §1 item 3.

**Settings.** As in `layers_char`'s `*_L1` lines: data link 21 cycles per crossing and 64 B/cycle per chiplet (`-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`, the old 20 / 32), total L2 1 MB (`-DVX_CFG_L2_SIZE=262144` at 4 chiplets), hub memory, control latency 1, kernel boundary off. Every run sets `VORTEX_CTA_TRACE=1`, which prints each CTA a core admits and changes no timing. "Cycles" is the launch's `LAUNCH: wall_cycles`. "Work" is in row tiles, the test's unit (§2.1).

## Summary

- **A test exists whose CTAs do unequal work in a pattern neither static rule balances.** `grouped_gemm` is one launch of an MoE expert layer: 64 tokens, each routed to 2 of 16 experts with Zipf-skewed popularity placed on expert ids by a seeded shuffle. One CTA per (expert, N-tile) walks all of its expert's tokens, so its work is proportional to the expert's load. The grid order puts each expert's tiles on one chiplet under both static rules, a different chiplet under each (§2).
- **The gate passed before any timing run.** At the defaults, the busiest chiplet has 1.19–1.47 times the mean work under contiguous dispatch and 1.26–1.68 times under interleaved dispatch for seeds 1–3. Over seeds 1–200, both splits are at least 1.15 times the mean for 175 seeds (§3).
- **It passes everywhere it was run:** 75 runs at 1×1, 2×1 and 2×4 under modes 0–4, and 120 runs at 4×4 and 4×8. Every run printed the work the host replay predicts. Every mode-4 CTA ran on its table's chiplet. Eleven bad inputs are refused with their message (§4).
- **At data-link latency 21, every coordinator beats the best static split at 4×4 except one mode-3 setting.** Stock central dispatch (mode 0) is 12.2–18.1% faster than the better of modes 1 and 2 for all three seeds, and at least 10.9% faster at data-link latency 20 and 22. Mode 3 with the recommended interleaved base and pool 25 is 18.1% slower for seed 1: its pool held only the lightest expert's tiles (§5.1, §5.3).
- **At 4×8 the gap to the static splits is smaller and not universal.** Mode 0 is 12.2–15.3% faster for seeds 1 and 3 and level with interleaved dispatch for seed 2 (74,253 cycles against 74,217) (§5.1).
- **Against the stale compiled table, the coordinator wins at 4×4 and ties at 4×8.** A table built by LPT from another seed's loads is the fair compiled baseline. Mode 3 with that table as its base and pool 25 beats it by 3.7%, 10.6% and 7.9% at 4×4, at all three timing points. At 4×8 it ties for seeds 1 and 3 (−0.0%, −0.1%) and wins by 6.7% for seed 2. Mode 0 alone beats the stale table for two seeds at 4×4 and loses to it for two at 4×8 (§5.2).
- **The oracle table beats every coordinator.** LPT from the run's own loads is fastest at 5 of 6 points. The best coordinator is 1.5% ahead of it once (4×4 seed 1), and otherwise 3.8–9.5% behind at 4×4 and 6.0–15.7% behind at 4×8. Mode 0 is 4.4–12.4% and 15.9–26.0% behind (§5.2).
- **A table that knows the kernel's structure but no loads balances the chiplets exactly.** Dealing each expert's N-tiles evenly over the chiplets (chiplet = N-tile mod 4) beats mode 0 by 3.1–5.4% at 4×4. At 4×8 it is 15% slower than mode 0 for seed 2: the chiplets are balanced but the cores are not (busiest core 1.42 times the mean) (§5.4).
- **What limits mode 0 and the walk-order tables at 4×8 is per-core balance and issue order.** Each chiplet's work is within 7% of even under mode 0, but its busiest core has 1.14–1.32 times the mean work, against 1.00–1.05 for the oracle table, which issues the heaviest CTAs first (§5.3).
- **Mode 0's timing noise is large here:** it moves by 4.6–8.6% between data-link latency 20 and 22. The tables and mode 3 on an interleaved or table base move by at most 1.3% (§5.5).
- **For claim 3:** with unequal CTAs that the fixed rules misplace, a coordinator beats every fixed rule on identical chiplets, and mode 3 on a stale table beats that table at 4×4. No earlier workload showed either. It does not beat a table compiled from the right loads, and part of the oracle's lead comes from issuing the heaviest CTAs first, which no dispatcher here does without a table (§7).

## 1. Why this workload

[workload_candidates.md](workload_candidates.md) §1 item 3 sets two conditions for a test of the open part of claim 3, whether a coordinator beats the best static or compiled split when CTAs do unequal work:

- **The pattern must defeat both static rules.** Interleaved dispatch (group g to chiplet g mod C) balances work that changes slowly along the walk, which is why it is within 0.1% of the fastest mode on `sgemm_irregular -o row`. Contiguous dispatch hands out whole grid rows, so it balances work that varies only within a row (`-o col`).
- **A table must not already know it.** A table built from the same input is an upper bound, not a baseline. The fair compiled baseline is a table built from another input.

No shipped test meets both (`workload_candidates.md` §1, §3). TODO.md §6 records what is known: on uniform chains mode 3 ties interleaved dispatch; with a known slow chiplet, a compiled table run by the local view matches or beats mode 3; on `sgemm_irregular` each static rule loses on one orientation. A grouped GEMM with unequal groups was the remaining suggestion (TODO.md §5).

## 2. The test

`tests/regression/grouped_gemm/` (`main.cpp`, `kernel.cpp`, `common.h`, `Makefile`), built like `sgemm_irregular`: the same `vortex2` calls, a CPU reference with a relative tolerance of 1e-4, `PASSED!` or `Found N errors!` and `FAILED!`.

### 2.1 What one CTA does

- **The layer.** For each expert e with T_e tokens: Y_e (T_e × N) = X_e (T_e × K) × W_e (K × N). The rows of Y are in expert order; row r reads token `tokens[r]` (a gather, as fused MoE kernels do) (`kernel.cpp:22-32`). W is packed by tile, so each (expert, N-tile) block of K × N/NT weights is contiguous (`main.cpp:249`, `kernel.cpp:18`).
- **The mapping.** CTA (x, y, z) handles expert z·G + x and N-tile y, for every token of that expert (`kernel.cpp:14-22`). Its 4 × 4 threads keep the weight tile and walk the expert's rows 4 at a time (block y = 4 warps), one output column per thread at the default tile width of 4.
- **So a CTA's work is ⌈T_e / 4⌉ row tiles,** each a 64-long dot product per thread at the defaults. A hot expert gets heavier CTAs, not more CTAs of equal work. An expert with no tokens still has its CTAs; they return at once.

### 2.2 The routing

- **Popularity.** The expert at rank r weighs ⌊2²⁰ / (r + z)⌋, a Zipf–Mandelbrot law with exponent 1 and shift z (default 2). A seeded Fisher–Yates shuffle places the ranks on expert ids, so the hot experts sit at arbitrary ids (`main.cpp:155-184`).
- **Tokens.** Each of S tokens draws A distinct experts by popularity (default top-2), redrawing repeats.
- **Seed.** `-r` seeds a splitmix64 stream (`main.cpp:140`), which `scripts/grouped_gemm_gate.py` replays exactly. The input data come from a second stream from the same seed.
- **Loads at the defaults.** Seed 1 gives 6,6,20,4,6,10,13,4,5,5,16,12,4,8,4,5 tokens to experts 0–15; seed 2 gives 5,3,7,17,3,5,13,3,24,7,17,4,10,7,0,3; seed 3 gives 9,8,3,2,6,6,7,6,17,3,4,18,23,4,6,6 (`grouped_char/notes/gate.txt`). The busiest expert holds 16–19% of the 128 assignments, 2.5–3 times the mean.

### 2.3 The grid order

The grid is G × NT × E/G (`main.cpp:217`): x is the expert within a group of G, y the N-tile, z the group. The KMU walks x first. At the defaults (E = 16, G = 4, NT = 16) that is 4 × 16 × 4 = 256 CTAs, and:

- **Contiguous dispatch** gives chiplet k CTAs 64k to 64k + 63 in walk order: grid layer z = k, experts 4k to 4k+3, all 16 tiles of each.
- **Interleaved dispatch** gives chiplet c every CTA with x = c: experts c, 4+c, 8+c and 12+c, all 16 tiles of each.

Each rule puts every expert's whole load on one chiplet, a different chiplet under each rule. A hot expert at any id therefore overloads one chiplet under both. With 4 chiplets, think of the 16 experts as a 4 × 4 array: contiguous dispatch splits it by rows and interleaved dispatch by columns.

The two plain orders are kept as controls. `-g 1` is expert-major, the usual CUDA grid (N-tile, expert); interleaved dispatch balances it exactly when NT is a multiple of C. `-g 16` is tile-major; contiguous dispatch balances it exactly (§3).

### 2.4 Output, options and checks

- **Two parseable lines** (`main.cpp:232-243`): `GGEMM_TOKENS: t0,...,t15` and `GGEMM_WORK: grid=4,16,4 rows_per_tile=4 work=w0,...,w255`, each CTA group's work in walk order.
- **Options.** `-e` experts (16), `-g` experts per group (4), `-t` N-tiles per expert (16), `-n` N (64), `-d` K (64), `-s` tokens (64), `-a` experts per token (2), `-z` Zipf shift (2), `-r` seed (1), `-k` kernel file.
- **Input checks** (`main.cpp:80-137`, `:212`). Every number is parsed as unsigned decimal digits with a range: a sign, junk, an empty value or an overflow is refused. So are a G that does not divide E, an NT that does not divide N, a tile narrower than the block, A > E, a stray argument, and buffers above 2²⁴ elements. Each prints `Error: ...` and exits before any launch. This avoids the `atoi` problems of `sgemm_layers` (TODO.md §4).
- **Size.** At the defaults a run is 116,783–193,907 cycles at 4×4 and about 5 s of simulation (about 50 s when the driver is rebuilt), 2–5 times the cycles of `sgemm_irregular -n 64` (41,013–61,210 at 4×4, `layers_char`).

### 2.5 Tables

`scripts/map/grouped_table.py` turns a `GGEMM_WORK` line (from a run log, or from `grouped_gemm_gate.py --emit-work SEED`) into a mode-4 table in the format of `sim/simx/kmu/dispatch_table.h`, with the `grid` line and one entry per CTA group, any core (`-`).

- **LPT** (default): groups in decreasing work, each to the chiplet with the least work so far; each chiplet issues its groups in that order, heaviest first. Built from the run's own seed it is the **oracle**; built from another seed it is the **stale** table.
- **`--policy ntile`**: chiplet = N-tile mod C, walk order, no loads used. It was added after the first pass of the characterization, when the results showed what a structure-aware split could do (§5.4).

A table holds for any cores per chiplet, so the same 4-chiplet table serves 4×4 and 4×8.

### 2.6 How it meets the requirements

| Requirement | How |
|---|---|
| 1. Unequal CTAs within a launch | One CTA per (expert, N-tile) walks every token of its expert: work ⌈T_e/4⌉ row tiles, from 0 to 6 at the defaults |
| 2. Defeats both static rules | Skewed loads on shuffled ids, and the G × NT × E/G order, under which each rule keeps every expert on one chiplet (§2.3); the gate (§3) |
| 3. Gate first | `scripts/grouped_gemm_gate.py`, run before any simulation (§3) |
| 4. Unknown to a table | `-r` seed; `GGEMM_WORK`; `grouped_table.py`; stale = LPT from the next seed (1 ← 2, 2 ← 3, 3 ← 1); splitmix64 on both sides, checked against every run (§4) |
| 5. Correctness and hygiene | CPU reference; strict parsing and eleven refused inputs; about 5 s per 4×4 run |
| 6. Vortex's rules | One test directory, registered like `sgemm_irregular` (not in the master list; `6e19c97` touched only the test directories); out-of-tree builds, `../configure` rerun after adding it |

## 3. The gate

`python3 -I scripts/grouped_gemm_gate.py` computes, for given parameters and seeds, each CTA's work, each chiplet's share under both static rules at 4 chiplets, and a list-scheduling makespan model at 4×4 and 4×8 (each chiplet hands its CTAs in issue order to whichever of its K cores frees first; every CTA costs its work plus 0.25 row tiles). Output in `results/runs/grouped_char/notes/gate.txt` (`tools/gate_report.sh`).

Defaults (E = 16, G = 4, NT = 16, S = 64, A = 2, z = 2): 592–608 row tiles over 256 CTAs; the heaviest CTA has 5–6.

| Seed | Contiguous (mode 1): work per chiplet | Busiest / mean | Interleaved (mode 2): work per chiplet | Busiest / mean | Oracle LPT | Stale LPT (from seed) | N-tile table |
|---|---|---|---|---|---|---|---|
| 1 | 160-160-176-96 | **1.189** | 112-144-224-112 | **1.514** | 1.000 | 1.027 (2) | 1.000 |
| 2 | 160-128-224-96 | **1.474** | 192-112-176-128 | **1.263** | 1.000 | 1.158 (3) | 1.000 |
| 3 | 112-128-192-176 | **1.263** | 256-96-96-160 | **1.684** | 1.000 | 1.211 (1) | 1.000 |

- **Both splits are well above the mean for every characterized seed:** 19–47% for contiguous, 26–68% for interleaved.
- **Over seeds 1–200** both splits are at least 1.15 times the mean for 175 seeds and at least 1.20 for 140. The median is 1.368 for each.
- **The plain orders fail as designed** (200 seeds each): with `-g 1` interleaved dispatch is at 1.000 for every seed; with `-g 16` contiguous dispatch is.
- **Granularity.** The heaviest CTA is 0.14–0.16 of the mean work per core at 4×4 and 0.27–0.32 at 4×8, so no single CTA bounds the launch.
- **The model's prediction** (makespan over its lower bound, 4×4): contiguous 1.22 / 1.48 / 1.30, interleaved 1.46 / 1.24 / 1.62, an ideal walk-order coordinator 1.03 / 1.04 / 1.09, the oracle table 1.00 / 1.02 / 1.00, for seeds 1 / 2 / 3. It ranks the two static splits the same way as the simulator at all six points (§5.1).

The N-tile column was added to the gate with the N-tile table. It is 1.000 for every seed, because each chiplet gets 4 of every expert's 16 tiles.

## 4. Verification

Set `grouped_verify`. Link on, L2 1 MB in total, every run with the CTA trace.

| Run group | Workloads | Dispatch | Runs | Result |
|---|---|---|---|---|
| 1×1 | small, seeds 1 and 2 | 0, 1, 2, 3 (interleaved base), 4, 3 (table base) | 12 | all pass |
| 2×1 | small, seeds 1–3; `-g 1`; `-g 8 -t 2 -a 4` | 0, 1, 2, 3 (both bases); 4 and 3 (table base) for seeds 1–3 | 35 | all pass |
| 2×4 | defaults, seeds 1 and 2; small, seed 3; `-g 8 -t 2 -a 4` | 0, 1, 2, 3 (both bases), 4, 3 (table base) | 28 | all pass |
| Refused inputs, 2×1 | `-e -3`, `-s 1x`, `-s` with no value, `-e 16 -g 3`, `-t 5`, `-a 20`, `-n 64 -t 32`, `-d 4096 -n 4096`, `-r -1`, `-z 0`, a stray argument | — | 11 | each refused with its message, no launch |

"Small" is `-e 8 -g 4 -t 4 -n 16 -d 16 -s 16`, 32 CTAs. `-g 1` is the expert-major order; `-g 8 -t 2 -a 4` is tile-major with top-4 routing and two columns per thread. Mode 3 always uses pool 25 here. Each table run uses its own workload's LPT table. Per-run lines are in `grouped_verify/notes/verify_summary.md`.

- **The printed work matches the host replay.** `tools/check_work.py` compares every run's `GGEMM_TOKENS` and `GGEMM_WORK` lines with `grouped_gemm_gate.py --emit-work` for the parameters in the run's own header. All 195 runs that launched (75 here, 120 in `grouped_char`) match (`notes/work_and_pins.txt` in each set).
- **Tables are followed.** `scripts/map/check_pins.py` maps each traced CTA to its group and checks its chiplet. In all 47 mode-4 runs (11 here, 36 in `grouped_char`) every CTA ran on its table's chiplet. In the 23 mode-3 runs on a table base, the CTAs off their table's chiplet equal the steals on the `LAUNCH` line: for example 4 of 256 at 2×4 with 4 stolen, 14 of 256 at 4×4 seed 1 with 14 stolen.
- **The refusals** (`grouped_verify/notes/verify_summary.md`): `-e takes a whole number from 1 to 1024, got '-3'`; `-s takes a whole number from 1 to 65536, got '1x'`; `option requires an argument -- 's'`; `-g 3 must divide the expert count 16`; `-t 5 must divide N = 64`; `-a 20 is more than the 16 experts`; `the tile width N/t = 2 must be a multiple of the block's x size 4`; `the weights (experts x K x N) would hold 268435456 elements, more than 16777216`; `-r takes a whole number from 0 to 18446744073709551615, got '-1'`; `-z takes a whole number from 1 to 65536, got '0'`; `unexpected argument 'extra'`.

Not run: 4×1 or 4×2, per-chiplet memory, a slow chiplet, the kernel boundary on, `-DVX_CFG_EXT_LDST_WIDE_ENABLE`.

## 5. First characterization

Set `grouped_char`: 4×4 and 4×8, seeds 1–3, defaults. All 120 runs pass. Configurations (label suffix):

| Label | Dispatch |
|---|---|
| `d0` | mode 0, stock central KMU |
| `d1`, `d2` | modes 1 and 2, contiguous and interleaved local split |
| `d3b1`, `d3b0` | mode 3, interleaved and contiguous base, pool 25 |
| `d3b1p100` | mode 3, interleaved base, pool 100 (not in the brief; added to test whether the pool size limits mode 3) |
| `d4o`, `d4s` | mode 4 with the oracle and the stale table |
| `d3b2s` | mode 3 with the stale table as base, pool 25 |
| `d4t` | mode 4 with the N-tile table (added after the first pass, §5.4) |

### 5.1 Cycles

Data-link latency 21 (`grouped_char/notes/tables.md`):

| Point | Seed | d0 | d1 | d2 | d3b1 | d3b0 | d3b1p100 | d4o | d4s | d3b2s | d4t |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 4×4 | 1 | 123,358 | 140,574 | 181,439 | 166,040 | 124,065 | 125,955 | 118,153 | 120,823 | **116,393** | 118,713 |
| 4×4 | 2 | 127,707 | 193,907 | 145,783 | 128,547 | 141,363 | 128,547 | **116,783** | 135,636 | 121,276 | 123,787 |
| 4×4 | 3 | 131,723 | 160,795 | 187,302 | 134,620 | 129,143 | 134,620 | **117,208** | 139,428 | 128,379 | 124,568 |
| 4×8 | 1 | 71,523 | 84,450 | 93,331 | 85,637 | 77,400 | 72,274 | **60,903** | 64,546 | 64,533 | 69,496 |
| 4×8 | 2 | 74,253 | 106,537 | 74,217 | 74,217 | 96,822 | 74,217 | **64,040** | 74,137 | 69,142 | 85,580 |
| 4×8 | 3 | 80,413 | 91,622 | 96,334 | 76,817 | 86,424 | 76,817 | **63,809** | 73,905 | 73,857 | 83,348 |

- **The static split that loses changes with the seed, as the gate predicted.** Contiguous dispatch is the better static split for seeds 1 and 3, interleaved for seed 2, at both points.
- **Each static split is far behind at its bad seeds:** interleaved by 29% and 16.5% over contiguous at 4×4 seeds 1 and 3, contiguous by 33% over interleaved at seed 2.

### 5.2 Against the best static split, the stale table and the oracle

Negative is faster. "Best mode 3, no table" is the fastest of `d3b1`, `d3b0` and `d3b1p100`, named in brackets.

| Point | Seed | Best static | Mode 0 | Best mode 3, no table | Stale table | Mode 3 on stale table | N-tile table | Oracle table |
|---|---|---|---|---|---|---|---|---|
| 4×4 | 1 | 140,574 (mode 1) | −12.2% | −11.7% [`d3b0`] | −14.1% | −17.2% | −15.6% | −15.9% |
| 4×4 | 2 | 145,783 (mode 2) | −12.4% | −11.8% [`d3b1`] | −7.0% | −16.8% | −15.1% | −19.9% |
| 4×4 | 3 | 160,795 (mode 1) | −18.1% | −19.7% [`d3b0`] | −13.3% | −20.2% | −22.5% | −27.1% |
| 4×8 | 1 | 84,450 (mode 1) | −15.3% | −14.4% [`d3b1p100`] | −23.6% | −23.6% | −17.7% | −27.9% |
| 4×8 | 2 | 74,217 (mode 2) | +0.0% | +0.0% [`d3b1`] | −0.1% | −6.8% | +15.3% | −13.7% |
| 4×8 | 3 | 91,622 (mode 1) | −12.2% | −16.2% [`d3b1`] | −19.3% | −19.4% | −9.0% | −30.4% |

The same runs against the stale table and the oracle table:

| Point | Seed | Mode 0 vs stale / oracle | Mode 3 on stale table vs stale / oracle | N-tile table vs stale / oracle |
|---|---|---|---|---|
| 4×4 | 1 | +2.1% / +4.4% | −3.7% / −1.5% | −1.7% / +0.5% |
| 4×4 | 2 | −5.8% / +9.4% | −10.6% / +3.8% | −8.7% / +6.0% |
| 4×4 | 3 | −5.5% / +12.4% | −7.9% / +9.5% | −10.7% / +6.3% |
| 4×8 | 1 | +10.8% / +17.4% | −0.0% / +6.0% | +7.7% / +14.1% |
| 4×8 | 2 | +0.2% / +15.9% | −6.7% / +8.0% | +15.4% / +33.6% |
| 4×8 | 3 | +8.8% / +26.0% | −0.1% / +15.7% | +12.8% / +30.6% |

- **Against the best static split,** mode 0 is 12–18% faster at 4×4 and 12–15% faster at 4×8 except seed 2, where it ties. Mode 3 on the stale table is 17–20% faster at 4×4 and 7–24% faster at 4×8.
- **The recommended mode 3 (`d3b1`) is not reliably ahead of a static split:** +18.1% at 4×4 seed 1 and +1.4% at 4×8 seed 1. Which base works depends on the seed: the contiguous base is the better one for seed 1 at both points and seed 3 at 4×4, the interleaved base for seed 2 at both points and seed 3 at 4×8.
- **Against the stale table,** mode 3 on the stale table wins at every 4×4 point (3.7–10.6%) and ties or wins at 4×8. Mode 0 wins at 4×4 for seeds 2 and 3 (5.5–5.8%) and loses for seed 1 (2.1%); at 4×8 it loses for seeds 1 and 3 by 8.8–10.8% and ties for seed 2.
- **The stale table is a good static split here, though it was built for other loads.** LPT spreads each expert's 16 equal tiles over the 4 chiplets, whatever the expert's load, so on another seed each chiplet still gets about a quarter of every expert. That is the property the static rules lack (§5.4).
- **The oracle table is fastest at 5 of 6 points,** by 3.8–6.3% over the next run at 4×4 (except seed 1, where mode 3 on the stale table is 1.5% ahead) and by 6.0–15.7% at 4×8.

### 5.3 Why: per-chiplet and per-core work, and steals

From the CTA trace matched with `GGEMM_WORK` (the work each chiplet's cores actually ran) and the `LAUNCH` line's steals. "Busiest core" is the most-loaded core's work over the mean per core. Selected rows; all 60 are in `notes/tables.md`.

| Point | Seed | Config | Cycles | Idle | CTAs per chiplet | Work per chiplet | Busiest chiplet / mean | Busiest core / mean | Stolen |
|---|---|---|---|---|---|---|---|---|---|
| 4×4 | 1 | d0 | 123,358 | 6.5% | 62-65-66-63 | 148-148-148-148 | 1.000 | 1.08 | |
| 4×4 | 1 | d2 | 181,439 | 36.9% | 64-64-64-64 | 112-144-224-112 | 1.514 | 1.51 | |
| 4×4 | 1 | d3b1 | 166,040 | 31.0% | 80-64-48-64 | 128-144-208-112 | 1.405 | 1.41 | 16-0-0-0 |
| 4×4 | 1 | d3b0 | 124,065 | 7.1% | 59-60-55-82 | 149-152-151-140 | 1.027 | 1.08 | 0-1-0-18 |
| 4×4 | 1 | d3b1p100 | 125,955 | 9.0% | 84-68-36-68 | 144-160-160-128 | 1.081 | 1.08 | 20-4-0-4 |
| 4×4 | 1 | d4o | 118,153 | 1.6% | 64-64-64-64 | 148-148-148-148 | 1.000 | 1.00 | |
| 4×4 | 1 | d3b2s | 116,393 | 0.5% | 72-56-72-56 | 150-144-154-144 | 1.041 | 1.05 | 2-0-12-0 |
| 4×4 | 2 | d3b1 | 128,547 | 10.9% | 56-88-48-64 | 168-131-176-133 | 1.158 | 1.16 | 0-24-0-4 |
| 4×4 | 2 | d4s | 135,636 | 14.9% | 64-64-64-64 | 128-160-176-144 | 1.158 | 1.16 | |
| 4×4 | 2 | d3b2s | 121,276 | 4.5% | 68-68-48-72 | 136-168-144-160 | 1.105 | 1.11 | 4-4-0-8 |
| 4×4 | 3 | d3b1 | 134,620 | 14.9% | 52-72-76-56 | 184-124-156-144 | 1.211 | 1.21 | 0-8-12-0 |
| 4×8 | 2 | d0 | 74,253 | 20.8% | 63-66-63-64 | 158-154-146-150 | 1.039 | 1.32 | |
| 4×8 | 2 | d2 | 74,217 | 20.7% | 64-64-64-64 | 192-112-176-128 | 1.263 | 1.26 | |
| 4×8 | 2 | d3b0 | 96,822 | 39.2% | 62-69-53-72 | 153-147-188-120 | 1.237 | 1.53 | 0-5-0-8 |
| 4×8 | 2 | d4o | 64,040 | 7.9% | 76-60-60-60 | 152-152-152-152 | 1.000 | 1.05 | |
| 4×8 | 2 | d4t | 85,580 | 30.9% | 64-64-64-64 | 152-152-152-152 | 1.000 | 1.42 | |
| 4×8 | 3 | d0 | 80,413 | 26.3% | 64-62-62-68 | 161-147-147-153 | 1.059 | 1.32 | |
| 4×8 | 3 | d4o | 63,809 | 6.9% | 64-64-64-64 | 152-152-152-152 | 1.000 | 1.00 | |

- **The busiest core's work sets the cycles to within about ±8%.** Over the 60 runs at latency 21, cycles per row tile of the busiest core range from 2,875 to 3,391. The order of the large gaps follows the work; differences of a few percent between configurations also depend on something the work does not capture, which was not traced. For example mode 3 on the stale table beats the oracle at 4×4 seed 1 with a busiest core at 1.05 against 1.00.
- **Mode 3's pool holds whatever the base puts last.** At 4×4 seed 1 with the interleaved base, chiplet 2 holds experts 2, 6, 10 and 14 (20, 13, 16 and 4 tokens: 224 row tiles). Its pool is the last quarter of its share in walk order: the 16 tiles of expert 14, one row tile each. All 16 were stolen (by chiplet 0), so chiplet 2 still ran 208 row tiles, 1.41 times the mean. With the contiguous base the pools held a quarter of every group's tiles, chiplet 3 stole 18, and the chiplets came within 3% of even.
- **Pool 100 changed nothing in 4 of 6 points.** At 4×4 seeds 2 and 3 and 4×8 seeds 2 and 3, `d3b1p100` took the same cycles as `d3b1`. In three of them it made exactly the same steals, so every steal came from the last quarter of a share; at 4×8 seed 2 it stole 4 more light CTAs. A chiplet steals only once all of its own share is issued (`sim/simx/kmu/kmu.cpp:384-411`), and a core holds up to two CTAs it has not yet admitted (`VX_CFG_KMU_LAUNCH_CREDITS = 2`, `VX_config.toml:384`), so stealing starts late. At seed 1, where the pool was the obstacle, pool 100 moved 28 CTAs and brought mode 3 to 125,955 at 4×4.
- **Mode 3 on the stale table corrects the table's tail.** The table issues each chiplet's groups heaviest first by the other seed's loads, so its pool is the groups that seed thought lightest. At 4×4 it moved 14–16 CTAs. For seeds 2 and 3 it cut the busiest chiplet from 1.158 and 1.211 times the mean to 1.105. For seed 1 the work moved slightly the wrong way (1.027 to 1.041) and the cycles still fell by 3.7%.
- **Mode 0 balances the chiplets but not the cores.** Its chiplets are within 6% of even at 4×4 and 7% at 4×8, but its busiest core has 1.08–1.16 times the mean at 4×4 and 1.14–1.32 at 4×8. It deals CTAs in walk order, and each core takes up to two more than it runs (`VX_CFG_KMU_LAUNCH_CREDITS = 2`), so heavy CTAs late in the walk land on cores that are already committed to others.
- **A likely contributor, not proven: round-robin dealing in step with the expert groups.** The dealer cycles over cores, and the walk cycles over 4 experts within each group, so at 8 cores per chiplet a core tends to get the same expert again. In mode 0 at 4×8, on average 0.63–0.65 of a core's CTAs come from its most common expert position, against 0.35–0.51 for the oracle table (`notes/core_alias.md`, `tools/core_alias.py`). At 4×4 the same figure is 0.43–0.45.
- **The oracle table issues heaviest first.** Its busiest core has 1.00–1.05 times the mean at both points. The 16 heaviest CTAs of each run start in the first 16 admissions.

### 5.4 A table that knows the structure but not the loads

The stale table did well because LPT spreads every expert's tiles. A table can do that on purpose without any load: chiplet = N-tile mod 4 (`grouped_table.py --policy ntile`, `tools/tables/ntile.txt`, the same for every seed). Each chiplet then gets exactly 4 tiles of every expert, so its share is exactly a quarter of the work for any token counts. It is a static split that a compiler could derive from the kernel's CTA-to-expert mapping. On the expert-major order (`-g 1`) it is the same split as interleaved dispatch (§3).

- **At 4×4 it beats mode 0** by 3.8%, 3.1% and 5.4%, and at 8 of 9 seed and timing points (§5.5). It is 0.5–6.3% behind the oracle table.
- **At 4×8 it is worse than mode 0 for seeds 2 and 3** (85,580 against 74,253; 83,348 against 80,413) and better for seed 1 (69,496 against 71,523). Its chiplets are exactly even, but its busiest core has 1.19–1.42 times the mean (`d4t` rows of §5.3). Each chiplet's local KMU deals its 64 CTAs round-robin to 8 cores in walk order, which cycles over the 4 experts of a group, so the same in-step dealing as in mode 0 applies (0.58–0.62 of a core's CTAs at its most common expert position, `notes/core_alias.md`).
- **So the static rules lose here because of the grid order, not because the loads are unknown.** A split that keeps an expert off any single chiplet balances the chiplets with no load at all. What remains, and what separates the tables and the coordinators at 4×8, is placing CTAs on cores and ordering them.

### 5.5 Timing noise

Every 4×4 configuration was run again at data-link latency 20 and 22 (labels `_lat20`, `_lat22`).

| Seed | d0 | d1 | d2 | d3b1 | d3b0 | d3b1p100 | d4o | d4s | d3b2s | d4t |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 122,136 / 123,358 / 127,764 | 140,595 / 140,574 / 144,922 | 181,120 / 181,439 / 181,057 | 165,596 / 166,040 / 165,607 | 124,176 / 124,065 / 125,064 | 125,536 / 125,955 / 125,588 | 117,955 / 118,153 / 118,430 | 120,618 / 120,823 / 120,828 | 116,245 / 116,393 / 116,696 | 118,587 / 118,713 / 118,820 |
| 2 | 129,839 / 127,707 / 123,128 | 193,872 / 193,907 / 204,100 | 145,648 / 145,783 / 146,266 | 128,424 / 128,547 / 129,031 | 141,368 / 141,363 / 150,726 | 128,424 / 128,547 / 129,034 | 116,652 / 116,783 / 116,932 | 135,579 / 135,636 / 135,810 | 121,095 / 121,276 / 121,349 | 123,772 / 123,787 / 123,936 |
| 3 | 137,730 / 131,723 / 143,114 | 160,766 / 160,795 / 160,885 | 187,100 / 187,302 / 187,476 | 134,526 / 134,620 / 134,828 | 129,151 / 129,143 / 129,263 | 134,526 / 134,620 / 134,828 | 117,109 / 117,208 / 117,359 | 139,314 / 139,428 / 139,598 | 128,224 / 128,379 / 128,631 | 123,220 / 124,568 / 124,774 |

- **Mode 0 moves most:** 4.6%, 5.5% and 8.6% between its lowest and highest value for seeds 1–3. Contiguous dispatch moves up to 5.3% (seed 2) and mode 3 on the contiguous base 6.6% (seed 2). Every table run and mode 3 on the interleaved base move by at most 0.5%, except the N-tile table for seed 3 (1.3%).
- **What holds at all three latencies:**
  - Mode 0 and mode 3 on the stale table beat the best static split at every seed.
  - Mode 3 on the stale table beats the stale table at every seed (by 3.4–3.7%, 10.6–10.7% and 7.9–8.0%).
  - The oracle table is fastest for seeds 2 and 3; mode 3 on the stale table is fastest for seed 1, about 1.5% ahead of it at each latency.
  - The N-tile table beats mode 0 at 8 of 9 points; the exception is seed 2 at latency 22 (123,936 against 123,128).
- **What does not hold:** mode 0 against the stale table for seed 3 (ahead by 1.1% and 5.5% at 20 and 21, behind by 2.5% at 22), and mode 3 on the contiguous base against interleaved dispatch for seed 2 (2.9–3.0% ahead at 20 and 21, 3.0% behind at 22).
- **4×8 was not rerun.** Its comparisons rest on one timing point.

## 6. Where the model falls short

1. **One load distribution and three seeds.** Popularity 1/(r + 2) over 16 experts, top-2 of 64 tokens. Milder skew, more experts or more tokens per expert were checked only in the gate (§3).
2. **The workload is small.** 256 CTAs of 1–6 row tiles, 16 KB of tokens and 256 KB of weights, all within the L2. It measures dispatch and balance, not memory capacity.
3. **The grid order was chosen to defeat both static rules** (§2.3). On the usual expert-major grid, interleaved dispatch balances this kernel exactly. A real kernel's tile scheduler might produce either order.
4. **Mode 3 was run at pool 25 (and 100 on one base), with launch credits 2.** Stealing on completions (TODO.md §4, §5) was not built. The likely effect of committing cores ahead is visible here (§5.3) but not isolated.
5. **Three things were not traced:** what sets the ±8% spread of cycles per row tile of the busiest core; whether the in-step dealing of §5.3 is the cause of mode 0's and the N-tile table's core imbalance at 4×8; and why mode 3 on the stale table beats the oracle at 4×4 seed 1.
6. **Tables are free and exact.** A table arrives with the kernel at no cost (`mapping_table_discussion.md` §6 item 7). The oracle needs the token counts before the launch; a real router produces them in the same step.
7. **Not run:** the kernel boundary on or a second launch (up- and down-projection with the same loads); per-chiplet memory and first touch; a slow chiplet; the 4×8 timing check; mode 3 with the oracle or the N-tile table as its base; a heaviest-first order without loads (for example the N-tile table with each expert's tiles spread over the walk).

## 7. What this means for claim 3

- **A workload now exists where the global view beats every fixed local rule with identical chiplets.** With unequal CTAs that both static rules misplace, stock central dispatch is 11–18% faster than the better static split at 4×4 for every seed and timing point, and mode 3 on a stale table 17–20% at latency 21. Before, a coordinator beat every fixed rule only with a slow chiplet, and a compiled table then matched it (TODO.md §6).
- **A coordinator also beats the fair compiled baseline at 4×4.** Mode 3 with the stale table as its base beats the stale table run by the local view at every 4×4 seed and timing point (3.4–10.7%). Adaptivity pays on top of a compiled split, as under first touch (`mapping_table_discussion.md` §5), where a table plus a pool was the fastest configuration measured.
- **It does not beat a table compiled from the right loads.** The oracle table is fastest at 5 of 6 points, 4–16% ahead of the best coordinator except once. Its lead is largest at 4×8, where it also gets the per-core order right.
- **Nor, at 4×4, a table that knows only the kernel's structure.** The N-tile table, which needs no loads, beats mode 0 at 4×4. It is 2.0–2.1% behind mode 3 on the stale table there for seeds 1 and 2 and 3.0% ahead of it for seed 3. So the static rules lose this test because of the grid order, not because the imbalance is unknown. The case for the coordinator is strongest at 4×8, where the N-tile table's per-core order fails and the coordinator's does less badly.
- **The recommended mode 3 setting is fragile on unequal CTAs.** Its pool takes the last quarter of each share in walk order, so it can only shed what the base happened to put last (seed 1: the 16 lightest CTAs). Which base works depends on where the hot experts land.
- **Order matters as much as the split.** Every walk-order dispatcher, whether the coordinator or a load-oblivious table, leaves heavy CTAs late and commits cores ahead of them. The oracle's heaviest-first order is a large part of its lead at 4×8.

## Reproducing the runs

The test is on Vortex branch `cs254a/grouped-gemm`, commit `50681aa`, merged into `chiplet`. It was made in the clone `vortex-gg/` of the agent worktree. The clone's `third_party/` was copied from the main checkout's. Builds: `build-gg-1` to `build-gg-8` inside the clone, each `../configure --xlen=32 --tooldir=/opt/vortex-tools && make -s` in the container, `../configure` rerun after adding the test.

A run is

```bash
VORTEX_CTA_TRACE=1 [VORTEX_DISPATCH_TABLE=<table>] CONFIGS='<flags>' ./ci/blackbox.sh --driver=simx --app=grouped_gemm --clusters=4 --cores=4 --l2cache --l3cache --args='-r 1'
```

From the project folder:

1. `results/runs/grouped_char/tools/make_tables.sh` writes every table from the host replay (`tools/work/` keeps the replayed `GGEMM_WORK` lines).
2. `python3 -I results/runs/grouped_char/tools/gen_specs.py <project> <project in the container> 7` writes `scripts/specs/grouped_{char,noise,verify}_spec.txt`, a copy of each in its set's `tools/`, and the queue files.
3. `results/runs/grouped_char/tools/run_queues.sh <queue.tsv>` runs one `scripts/run_spec.sh` per build directory, giving each table run its `VORTEX_DISPATCH_TABLE`.
4. `scripts/strip_log.py --dir logs/gg/{verify,char,noise} results/runs/<set>`; then `tools/analyze.py`, `tools/check_work.py` and `tools/core_alias.py` print the tables in `notes/`.

| Set | Spec | What it is |
|---|---|---|
| `grouped_verify` | `grouped_verify_spec.txt` | 1×1, 2×1, 2×4 under modes 0–4 and refused inputs, 86 runs (§4); `notes/verify_summary.md`, `notes/work_and_pins.txt` |
| `grouped_char` | `grouped_char_spec.txt`, `grouped_noise_spec.txt` | 4×4 and 4×8, seeds 1–3, ten configurations (60 runs, §5.1–§5.4), and the 4×4 runs at latency 20 and 22 (60 runs, §5.5); `notes/tables.md`, `notes/gate.txt`, `notes/core_alias.md`, `notes/work_and_pins.txt` |

`scripts/tabulate_runs.py` reads both sets; its regenerated top-level CSVs are not committed with this note. Raw logs are in `logs/gg/` of this worktree (git-ignored). The `tools/` folders and queue files contain absolute paths from this machine.

## Suggested updates to other notes

Applied to TODO.md and workload_candidates.md when this work was merged into `main` (2026-12-09); kept here as the record.

**[TODO.md](TODO.md)**
- §1: add the branch `cs254a/grouped-gemm` (`50681aa`, one test commit on `chiplet`), in `vortex-gg/` of the agent worktree, not yet in the Vortex repository.
- §2, round 2: add "The `grouped_gemm` defaults (16 experts, groups of 4, 16 N-tiles, 64 tokens, top-2, Zipf shift 2) and its G × NT × E/G grid order were chosen so that both static rules misplace the hot experts; on the usual expert-major grid interleaved dispatch balances it."
- §4: add "Mode 3's pool is the last quarter of each share in walk order, so on unequal CTAs it sheds whatever the base put last (`grouped_gemm_discussion.md` §5.3)." The `sgemm_layers` `atoi` item stays; `grouped_gemm` does not share it.
- §5: mark "a grouped GEMM with unequal group sizes" done. Add: a heaviest-first order without loads; mode 3 on the oracle and N-tile tables; the 4×8 timing check; stealing on completions measured on `grouped_gemm`.
- §6, claim 3: add "On `grouped_gemm`, whose unequal CTAs both static rules misplace, stock central dispatch beats the best static split by 12–18% at 4×4 and mode 3 on a stale table beats the stale table by 3.4–10.7%, at all three timing points. The oracle table beats both, and a load-oblivious N-tile table beats mode 0 at 4×4."

**[workload_candidates.md](workload_candidates.md)**
- Summary and §1 item 3: "None of the shipped tests tests the open part of claim 3" stays true of the shipped tests; add that `grouped_gemm` now does, with the caveat of §5.4 (a structure-aware table balances it).
- §1 item 3, "The table must not already know it": add that the structure can be enough. When each group's work is split into CTAs of equal work, a load-oblivious split that spreads each group evenly over the chiplets balances any loads. A test that defeats it needs CTAs whose work differs within a group, or groups with fewer CTAs than chiplets.
- §1 item 3, "The mapper itself": `scripts/map/grouped_table.py` now writes LPT and N-tile tables from per-CTA work.
