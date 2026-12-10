# Preserved run outputs

One `<set>/<label>.txt` per SimX run log, so that no run has to be repeated to
read its numbers. The raw logs are git-ignored (`logs/`, `*.log`) and were
850 MB, almost all of it build output and `--debug` traces. Each `.txt` here
is the raw log with the build noise removed by `scripts/strip_log.py`:

- kept: the wrapper's `### ...` line where there is one, the `CONFIGS=` line,
  the `Running:` lines, every line from the program's command line
  (`LD_LIBRARY_PATH=... VORTEX_DRIVER=simx ./app args`) to the end of the run,
  compiler errors, and `real/user/sys` timing lines;
- dropped: `make[N]: Entering/Leaving directory`, `Nothing to be done`, make's
  quoted `CONFIGS="..."` echo, `OBJCOPY=`/`DESTDIR=` lines and compiler or
  archiver command lines.

Each file was loss-checked: the counts of lines with `LAUNCH:`, `DATALINK:`,
`MEMHOME:`, `PERF:`, `PASSED!`, `FAILED`, and of `###`, `CONFIGS=`,
`Running:` and `real/user/sys` lines are the same as in the raw log. Since the
kernel-boundary sets, `BOUNDARY:` and `CTRLLINK:` lines are counted too, and
since the mapping-table sets `CTATRACE:` lines (`VORTEX_CTA_TRACE`; kept in
the files, not tabulated).

The tables `results/all_runs.csv`, `per_core.csv`, `per_cluster.csv`,
`memhome.csv`, `datalink.csv` and `launches.csv` (one row per kernel launch,
with its dispatch, `BOUNDARY` and `CTRLLINK` fields) are built from these
files by
`scripts/tabulate_runs.py` (no arguments). Each sub-directory is one set; the
column definitions are in the script's header.

**`--debug` runs.** A `--debug` run sends the program's output to a separate
file, which the study scripts kept as a trace (`trace_<name>.log`, up to 127 MB
each, mostly `DEBUG`/`TRACE` lines). The traces are not preserved. For each
such run, the run log is followed by a `### run output from trace_<name>.log`
marker and the trace's non-`DEBUG`/`TRACE` lines, stripped the same way, so the
run's `LAUNCH`, `MEMHOME`, `PERF` and `PASSED!` lines are kept. The trace
pairing is `<name>.log` with `trace_<name>.log`, `dbg_<x>.log` with
`trace_<x>.log`, and a run whose `Running:` line names its output file
(`b3_trace_hop2.log` with `trace_hop2.log`).

**Hexadecimal output.** Some tests (`demo`, `printf`, `io_addr`, `fence`,
`mstress`) leave `std::cout` in hex mode, so the SimX lines printed after them
(`LAUNCH`, `DATALINK`, `MEMHOME`) are hexadecimal. The files keep them as
printed; the tables leave those columns empty and say so in `notes`. Since
Vortex `e16eda7` (2026-12-08) SimX prints its launch report (`LAUNCH`,
`BOUNDARY`, `CTRLLINK`, `DATALINK`, `MEMHOME`) in decimal whatever state the
program left the stream in; the sets made before it keep their hexadecimal
lines (in the integration sets, the B and C runs of `integration_apps` and
`integration_fixes_base`).

**Link meaning.** Runs made before Vortex `1e27fdd` use the old data-link meaning (latency L adds L + 1 cycles, bandwidth per lane); runs after use the new one (latency is the cycles added, bandwidth per chiplet). A set may hold a `LINK_MEANING` file containing `old` or `new`, which `scripts/tabulate_runs.py` reads for its `link_meaning` column; without one it infers the meaning from the output (`wr_real_bytes` on `DATALINK` lines, or a slow chiplet, means new). Since the regeneration below, every regenerated set holds `LINK_MEANING` = `new` (its old-meaning runs were rerun with their link settings mapped to the same hardware); `integration_fixes_base` holds `old`, and the sets kept from earlier simulator versions have no file and are inferred as `old` where a link is built.

**Regenerated (2026-12-08).** 41 sets were regenerated on Vortex `0ae5a8b`
(`cs254a/chiplet-r2`) from the project at `2e81c96`, every run rebuilt from
its own preserved file by `scripts/rerun/` (see its README): 1,473 runs, each
file replaced under the same label. Sets: `central_sensitivity`,
`chiplet_memory`, `chiplet_memory_code_remote`, `chiplet_memory_large`,
`chiplet_memory_seeds`, `cold_start_cold`, `cold_start_warm`,
`ctrl_link_sweep`, `default_topology`, `stock_topology`, `sgemm_chain`, all
`d1_*`, `d2_*`, `link_*`, `map_*` and `layers_*` sets, and `integration_accept`,
`integration_apps`, `integration_combos`, `integration_fixes`,
`integration_refs`. The 304 runs made with the old data-link meaning were rerun
with their settings mapped to the same hardware (latency +1 when a link is
built, bandwidth x2); each set's `notes/regenerated.txt` lists, per run, the
mapping and the old and new chain totals. Compared value by value with the
files they replace (`scripts/rerun/compare.py`): 1,124 runs identical; 336 with
the same values plus only what the old run could not print (304 with
`wr_real_bytes`/`amo_real_bytes` appended to `DATALINK` lines, 26 whose old
lines were hexadecimal, 6 `stock_topology` runs from stock Vortex, which had
no `LAUNCH` line); 13 differ, as expected: the 8 `map_errors` grid probes, run
on `4008c33`, now name the table line in their error (`3375070`), and the 5
`integration_fixes` `dbg_*` runs, whose output was not kept before, now have
it (PASSED). Kept, not rerun, because the simulator has since changed on
purpose and the docs cite the old result: `sgemm_chain/c4_mode1_n12` and
`d2_split9/n12_mode1_before` (the old ceil(G/C) contiguous split, 3,3,3,0;
balanced since `320faa2`) and `integration_fixes/p2abort_dbg_4x2_m1` (the
debug-build abort fixed in `175c888`). Not regenerated (earlier simulator
versions, documented as such): `chiplet_memory_v1`, `numa`, `verify`,
`verify2`, `tiefix`, `probes`, `quick`, `smoke`, `chiplet_memory_smoke`,
`integration_fixes_base`. The tables and the figures' data were rebuilt; the
figure data are unchanged.

Producing a set (one command; `--dir` takes every `*.log` of a directory):

```bash
scripts/strip_log.py --dir <raw-log-dir> results/runs/<set> [--include GLOB] [--exclude GLOB]
scripts/strip_log.py [--run-log trace.log] <raw.log> <out.txt>     # one file
scripts/tabulate_runs.py                                           # rebuild the CSVs
```

## Sets

### sgemm_chain (47 runs)

The dispatch-mode and data-link study of `sgemm_chain`: stock, contiguous
(`CHIPLET_DISPATCH=1`) and interleaved (`=2`) dispatch at 2, 4 and 8 cores
per chiplet, link on and off, launch-credit and link-setting variants, scaling
runs, and the `--perf=1/4/5` counter runs. Described in
`docs/c2_stock_discussion.md`, `docs/c2_mode1_discussion.md` and
`docs/c2_mode2_link_discussion.md` (each has a "Run logs" table). Raw logs:
`logs/sgemm_chain/` in the main checkout. Produced with
`strip_log.py --dir logs/sgemm_chain results/runs/sgemm_chain`. The perf level
is not in these logs; the tables infer it from the PERF lines printed.

### ctrl_link_sweep (24 runs), quick (3 runs)

`sgemm -n16/-n32` on 2 clusters x 2 cores with the control-link latency
(`KMU_LINK_LATENCY`) and launch-buffer depth (`KMU_LAUNCH_CREDITS`) swept
(claim 1 in `docs/engineering_decisions.md`). Spec:
`scripts/specs/ctrl_link.txt`; table: `results/ctrl_link_sweep.csv`. `quick`
is a 3-run trial of the same sweep. Raw logs: `logs/sweeps/ctrl_link_sweep/`
and `logs/sweeps/quick/` in the main checkout.

### default_topology, stock_topology (6 runs each)

Equal-resource topologies (1x4, 2x2, 4x1; 4 cores, 1 MB L2 in total) with
`sgemm -n16/-n32`. Spec: `scripts/specs/topology.txt`; tables:
`results/default_topology.csv` and `results/stock_topology.csv`.
`stock_topology` ran on stock Vortex, before the `LAUNCH` line existed, so it
has no launch counts. Raw logs: `logs/sweeps/{default,stock}_topology/` in the
main checkout.

### smoke (1 file, 2 runs)

The stock-Vortex smoke test (`sgemm -n16`, first 1 cluster without caches,
then 2 clusters with L2 and L3), recorded before any project change;
`docs/c2_stock_discussion.md` §4.1. Raw log: `logs/smoke-test.log` in the main
checkout. It holds two blackbox runs; the tables list them as `smoke-test#1`
and `smoke-test#2`.

### chiplet_memory (32 runs)

The per-chiplet memory sweep on the corrected model (Vortex `5c0e100`: ties
broken by a page hash, instruction fetches local): hub memory against
per-chiplet memory with interleaved and first-touch pages, at 2x4, 4x4 and
4x8, all dispatch modes. Described in `docs/chiplet_memory_discussion.md`
§4.1-4.3. Spec: `scripts/specs/chiplet_memory.txt`; table:
`results/chiplet_memory.csv`. Raw logs: `logs/sweeps/chiplet_memory/` in this
worktree. Produced with
`strip_log.py --dir logs/sweeps/chiplet_memory results/runs/chiplet_memory`.

### chiplet_memory_v1 (32 runs), chiplet_memory_smoke (1 run)

The same spec run on the model as first written (Vortex `c0e8a1c`), before the
two corrections: simultaneous first touches were ordered by cycle number, and
instruction fetches crossed the link. Kept because the docs cite it
(`docs/chiplet_memory_discussion.md` §3.8). Table:
`results/chiplet_memory_v1.csv`. `chiplet_memory_smoke` is one trial run of
the sweep script from the same time. Raw logs:
`logs/sweeps/chiplet_memory_v1/` and `logs/sweeps/chiplet_memory_smoke/`.

### chiplet_memory_code_remote (23 runs)

The per-chiplet rows of the sweep on the corrected model with
`-DVX_CFG_MEM_CODE_LOCAL=0`, so that instruction fetches cross the link as
they did at first. Same labels as `chiplet_memory`. Its interleaved-pages rows
equal `chiplet_memory_v1` exactly. Spec:
`scripts/specs/chiplet_memory_code_remote.txt`. Described in §3.8.

### chiplet_memory_seeds (15 runs)

First touch with `-DVX_CFG_MEM_TIE_SEED=` 1, 2 and 3, on the corrected model:
4x4 under all three dispatch modes, 2x4 and 4x8 under contiguous dispatch.
Seed 0 is in `chiplet_memory`. Spec: `scripts/specs/chiplet_memory_seeds.txt`.
Described in §4.3.

### cold_start_warm, cold_start_cold (6 runs each)

Hub memory, interleaved pages and first touch at 4x4, 64x64, contiguous
dispatch, link on and off, on the corrected model. The cold set was run with
`--env='VORTEX_CP_NO_ALLOC_MIN=1'`, which sends every host upload around the
caches; that is recorded in `cold_start_cold/run_env.tsv` because the logs do
not show it. Spec: `scripts/specs/cold_start.txt`. Described in §4.4.

### chiplet_memory_large (6 runs)

128x128 and 256x256 at 4x4 with contiguous dispatch and the link on: hub
memory, interleaved pages and first touch, on the corrected model. Run with
`--timeout=900`. Spec: `scripts/specs/chiplet_memory_large.txt`. Described in
§4.5.

### tiefix (148 runs)

The runs made while correcting the model: the tie-break change (Vortex
`848486e`; names without a `cl` prefix) and the code-local change (`5c0e100`;
`cl_*` are code local, `cl0_*` are `-DVX_CFG_MEM_CODE_LOCAL=0`, `clfn*` the
functional tests). Gates, functional matrix, seed sensitivity and the `--debug`
runs whose traces were read. `notes/` holds the batch summaries and the
`placement_*.txt` files, which list for each page the cycle each chiplet first
reached it (`docs/chiplet_memory_discussion.md` §4.3). `tools/` holds the
scripts. The traces themselves (about 2 GB) are not copied. Raw logs:
`logs/tiefix/` in this worktree.

### verify2 (160 runs)

The second independent review's runs, of the two corrections (Vortex
`5c0e100`): hub-mode regression and output comparison against the base logs,
`-DVX_CFG_MEM_CODE_LOCAL=0` reproduction of the first sweep (`cl0_*`),
functional stress over 16 regression tests under six configurations (`fn*`),
larger cases (`big_*`), seeds 0 to 7 (`seed_*`), link latency 19 / 20 / 21 for
interleaved pages (`il_*`), link-off runs (`nl_*`) and the `--debug` runs
whose traces it read (`t1` to `t9`). `notes/` holds the batch summaries and
`tools/` the scripts. Described in `docs/chiplet_memory_discussion.md` §3.7
and §4.6. The traces are not copied. Raw logs: `logs/verify2/` in this
worktree.

### central_sensitivity (36 runs)

The link-latency setting moved by one (19 and 21, against the sweeps' 20), for
hub memory and per-chiplet interleaved pages at 2x4, 4x4 and 4x8 under all
three dispatch modes, on the corrected model. It shows how much central
dispatch's cycle counts move with a one-cycle change in timing. Spec:
`scripts/specs/central_sensitivity.txt`. Described in §4.6.

### numa (89 runs)

These predate the two corrections (Vortex `c0e8a1c`). The runs of the per-chiplet memory model's implementer: hub gate runs, the
functional matrix over regression tests, static-assert checks (`sa_*`, which
must fail to build), timing tables (`tbl_*`, `shp_*`, `n128_*`), perf-counter
runs and extras. Described in `docs/chiplet_memory_discussion.md` (§3, §4.1,
§4.4). Raw logs: `logs/numa/` in this worktree. `notes/` holds the summary
files the scripts printed, `tools/` the scripts that made the runs
(`tools/run.sh` is the wrapper). `run_env.tsv` lists the 5 runs made with a
host environment variable, which `run.sh` did not write into the log.
`b3_trace_hop1` is a `--debug` run whose output file (`trace_hop1.log`) no
longer exists, so it has no output. `configure.log` (empty) was not copied.

### verify (160 runs)

These predate the two corrections (Vortex `c0e8a1c`). The first independent review's runs, by batch script in `tools/`: hub-mode
regression gate (`hub_*`, `hub_batch.sh`), functional stress A/B/C over
regression tests (`fnA_*`, `fnB_*`, `fnC_*`, `fn_batch.sh`), local-access
timing at 1 cluster (`loc_*`, `local_batch.sh`), timing at 4x4 (`t_*`,
`timing_batch.sh`), cold-start runs (`n1_*`, `noalloc_batch.sh`), output
comparison against the hub build and the multi-threaded executor (`cmp_*`,
`mt_*`, `big_*`, `cmp_batch.sh`), `perf6_*`/`perf7_*`/`x_*` extras, and the
`--debug` runs whose traces it read (`e4_*`, `p5a_*`, `sh_*`, `dbg_*`,
`trace_batch*.sh`).
`docs/chiplet_memory_discussion.md` §3.7 and §4.4. Raw logs: `logs/verify/`
in this worktree. `notes/` holds the per-batch summary files, `tools/` the
scripts (`tools/run.sh`, `tools/run2.sh` write the `###` line with ENV and the
blackbox arguments). The 14 trace files (19-127 MB each, 819 MB in all) are
not copied; their run output is attached to the matching run as described
above.

### probes (4 runs)

These predate the two corrections (Vortex `c0e8a1c`); `chiplet_memory_large`
repeats the 256x256 runs on the corrected model. Loose runs at the top of `logs/` in this worktree: `probe_n256_pc_ft_d1` and
`probe_n256_hub_d1` (256x256, 4x4, contiguous dispatch, `--perf=5`, timed with
`time`; `docs/chiplet_memory_discussion.md` §4.5), and `base_sgemm_c2`
(`sgemm`, 2 clusters) and `base_chain_c4x8_link` (`sgemm_chain` 4x8 with the
link), reference runs the docs do not describe. Produced
with `strip_log.py --dir logs results/runs/probes --include 'probe_*.log'
--include 'base_*.log'`. Build logs (`numa-build*.log`) were left out.

### link_repro (34 runs), link_slow (12 runs), link_misc (7 files)

The link fix (Vortex `1e27fdd`, branch `cs254a/link-fixes`): the data-link settings in their new meaning. Described in `docs/link_settings_discussion.md`. All three sets use the **new meaning** (`LINK_MEANING` holds `new`): `VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, and `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction. Old 20 / 32 is new 21 / 64.

- `link_repro` repeats 34 earlier runs with their link flags mapped (old L / B → new L + 1 / 2B). Every `LAUNCH`, `DATALINK`, `MEMHOME`, `PERF` and `PASSED!` line matches the reference run, apart from the two fields the fix appends to `DATALINK` lines (`link_settings_discussion.md` §4).
  - `r1`–`r8` are the hub and per-chiplet reference runs; `m_*` are other mapped runs (`c2_*` settings variants, the 1-hop runs, the 4×8 `central_sensitivity` points).
  - The reference of each label is in `tools/compare.py`.
  - Link-off runs (`r1`, `r2`, `r7_*`) build no link; their link meaning is empty in the tables.
- `link_slow`: the slow-chiplet runs (`VX_CFG_SLOW_CHIPLET`) at 4×4, 64×64 (`link_settings_discussion.md` §6). `s3_*` has chiplet 3 slow, `s0_*` chiplet 0. `x_same_*` sets the slow settings equal to the global ones (identical to the baseline). `x_nolink_*` links only the slow chiplet.
- `link_misc`: bandwidths that do not split evenly over the ports (`x_bw63_hub_d0`, `x_bw2_c2`, `x_bw1_c2`), and four builds that must fail at compile time (`sa_*`). The `sa_*` files hold the compiler error and no run output.

Run lists are `tools/list*.txt` (`label|blackbox options|CONFIGS`), run with `tools/run_list.sh <build> <list> <log dir>` from the agent-link worktree's build directories. `tools/compare.py <dir>` checks a directory of `.log` or `.txt` runs against `results/runs`; `tools/slow_summary.py` prints per-launch cycles, idle share and per-chiplet link counters. Raw logs: `logs/agents/agent-link/{repro,slow,sa}/` in the project folder (git-ignored).

**D2 sets (rebalance dispatch).** The `d2_*` sets were written with
`scripts/strip_log.py` (`--dir`, one raw directory per set); every file passed
its loss check. `tools/stage.sh` in each set but `d2_slow` is the script that
grouped the raw logs and ran the strip (`d2_slow` was stripped straight from
its log directory), and `tools/notes.sh` wrote the files in `notes/`. The raw
logs are in `logs/agents/agent-d2/` in the project folder (git-ignored).
Except in `d2_slow`, all link runs use the old link meaning (setting 20 / 32,
which is 21 / 64 in the new meaning); each of those sets with link runs has a
`LINK_MEANING` file holding `old`. Vortex: every run outside `d2_slow` is on
the tree committed as `7f84a34` (branch `cs254a/d2-rebalance`) except
`d2_split9/n12_mode1_before`, which is on `5c0e100`; `d2_slow` is on the
integration build `d28784c`.

### d2_invariant (24 runs)

The regression check for D2's settings at their defaults (Vortex `7f84a34`):
`sgemm -n16` and `sgemm_chain` at 2 clusters with and without the link
(`hub_sgemm_c2`, `hub_chain_c2`, `hub_chain_c2_link`), and `sgemm_chain` at
2x4, 4x4 and 4x8 under dispatch 0, 1 and 2 with the link on, at 4x4 with the
link off (`hub_c4x4_nolink_d*`), and at 4x4 and 4x8 with per-chiplet memory
(`c4x4_n64_pc_il_d*`, `c4x4_n64_pc_ft_d*`, `c4x8_n64_pc_ft_d*`). Every
LAUNCH, DATALINK, MEMHOME and PERF line equals the same run in
`chiplet_memory` or `verify` (`tools/cmp_ref.sh`). The first-touch rows are
also the static-mode baselines of `d2_first_touch`. Specs: `tools/inv_*.txt`
(run with `scripts/sgemm_sweep.sh`; the three 2-cluster runs by hand, with
the commands of `verify/hub_*`). Described in
`docs/rebalance_discussion.md` §2.4.

### d2_static_vs_mode3 (8 runs)

Mode 3 (`-DVX_CFG_CHIPLET_DISPATCH=3`) with pool 0 against modes 1 and 2:
hub memory, link on, control latency 1, at 2x4, 4x4 and 4x8, contiguous
(`b0`) and interleaved (`b1`) base; plus 4x8 at pool 25. The mode 1 and 2
rows are in `d2_invariant`. Specs: `tools/m3_a.txt` (first six lines),
`tools/x_b.txt` (the `_p25` lines). Described in §4.1.

### d2_sensitivity (14 runs)

Link setting 19 and 21 (old meaning; 20 and 22 in the new) for every point
where mode 3 came out ahead of the best static mode at setting 20: hub 4x4
(mode 2, mode 3 interleaved pool 0 and 25), hub 4x8 and first-touch 4x8
(mode 2, mode 3 interleaved pool 0). Specs: `tools/x_a.txt`, `tools/x_b.txt`.
Described in §4.5.

### d2_first_touch (45 runs)

The imbalance case: per-chiplet memory, first touch, 2 hops, link on, at
4x4 and 4x8. Mode 3 with base contiguous / interleaved and pool 0, 10, 25,
50, 100 (both points), and 2, 3, 5 (`y` runs); launch-buffer depth 1
(`_cr1_`, with modes 0, 1, 2); control latency 16 (`_kl16_`, with modes 0
and 1); and three `--perf=1` runs for per-core busy time (`perf1_*`; the
flag is not in the log, the PERF lines show it). Modes 0, 1, 2 at the default
settings are in `d2_invariant`. Specs: `tools/m3_b.txt`, `m3_c.txt`,
`m3_d.txt`, `x_c.txt`, `x_d.txt`, `y_*.txt`. Described in §4.2–§4.4.

### d2_hub (8 runs)

Mode 3 at 4x4 under hub memory with the link on, pool 10, 25, 50 and 100,
both bases (no imbalance; no CTA is stolen). Pool 0 is in
`d2_static_vs_mode3`. Specs: `tools/m3_a.txt` (last two lines),
`m3_b.txt` (first two), `m3_c.txt` (first four). Described in §4.3.

### d2_split9 (5 runs)

`sgemm_chain -n12` (9 CTAs) on 4 clusters x 1 core, link off: mode 1 before
(Vortex `5c0e100`, split 3,3,3,0) and after (`7f84a34`, 2,2,2,3) the
balanced contiguous split, and mode 3 contiguous at pool 0, 25 and 100.
Run by hand; commands in `notes/README.txt`. Described in §3.

### d2_regress (21 runs)

Regression tests with mode 3 on (vecadd, sgemm -n32, fence, printf,
multikernel, async_gbarrier, cta_cluster -g9 with DXA) at 2x2 and 4x2 with the
defaults, and at 4x2 with base interleaved and pool 100 (`b1p100_*`). All
pass. `printf` and `fence` print the LAUNCH lines in hexadecimal. Script:
`tools/regress.sh`; usage in `notes/README.txt`. Described in §2.4.

### d2_slow (134 runs)

The slow-chiplet sweep on the merged build (Vortex `d28784c`, branch
`cs254a/chiplet-d1d2`; new link meaning, so `LINK_MEANING` holds `new`).
Global link 21 / 64; chiplet 3's own link at latency 42 or 84 with bandwidth
64 (`_s42`, `_s84`), or at latency 21 and 4 B/cycle (`_sbw4`); hub memory at
4x4 and 4x8, and first touch at 4x4 with latency 42 (`pcft_s42`). Modes 0, 1,
2 and mode 3 with base contiguous / interleaved and pool 0, 10, 25, 100 (64
runs, spec `tools/slow.txt` from `tools/gen_specs.py`; `_s42bw0` are two
runs with chiplet 3's bandwidth unlimited, the settings of the merged build's
first checks). Timing checks at global latency 20 and 22 for every group where
a mode-3 run beat all three static modes (`_g20`, `_g22`; 64 runs, spec
`tools/noise.txt` from `tools/make_noise_spec.py`). Six `--perf=1` reruns of
mode 1 for per-core busy cycles (`perf1_*`, spec `tools/perf1.txt`; the flag
is not in the log). Runner: `tools/run_slow.sh` over four build dirs.
`notes/` holds the sweep CSVs, `summary.txt`, `noise_table.txt` (from
`tools/noise_table.py`) and `perf1_busy.txt` (from `tools/notes.sh`).
Described in `docs/rebalance_discussion.md` §4.6 and §5. Raw logs:
`logs/agents/agent-d2/slow/logs/` in the project folder.

**D1 sets (kernel boundary).** The five sets `d1_regress`, `d1_arith`,
`d1_study`, `d1_pcft` and `d1_apps` were produced by `scripts/strip_log.py`
(which also counts `BOUNDARY:` and `CTRLLINK:` lines in its loss check) with
`--dir`, and passed the loss check. The runs used
`-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` on Vortex `a137de4`,
which is 21 cycles and 64 B/cycle per chiplet in the new meaning of those
settings. `tools/` in each set holds the spec and the scripts (`run.sh` runs
one blackbox run, `batch.sh` a spec over up to four build directories,
`summarize.py` and `study_table.py` print the tables); `notes/` holds the
tables they printed. `tools/run.sh` names the raw log `<label>.log`; the raw
logs are in `logs/agents/agent-d1/<regress|arith|study|apps>/` in the project
folder.

### d1_regress (21 runs)

The kernel-boundary build (Vortex `a137de4`) with `VX_CFG_KERNEL_BOUNDARY` at
its default 0, checked against the earlier logs: `sgemm -n16` and
`sgemm_chain` at 2 clusters, 2x4 32x32, 4x4 and 4x8 64x64 with the link on,
4x4 with the link off, and 4x4 per-chiplet memory with interleaved pages and
first touch, all dispatch modes. Every `LAUNCH`, `DATALINK`, `MEMHOME` and
`PERF` line equals the reference named in the spec's second column
(`notes/compare.txt`). The first-touch rows are also the "off" side of
`d1_pcft` at control latency 1. Described in
`docs/kernel_boundary_discussion.md` §3.5. Spec: `tools/regress_spec.txt`.
Produced with `strip_log.py --dir logs/agents/agent-d1/regress
results/runs/d1_regress`.

### d1_arith (16 runs)

`sgemm_chain` 16x16 at 2 clusters x 1 core, link off, with
`VX_CFG_KERNEL_BOUNDARY=1`: the coordinator at control latency 1, 16 and 64;
contiguous dispatch with the hub barrier and direct links at each latency, and
the host round trip at 16; interleaved dispatch with the hub barrier at 16;
and the same builds with the setting at 0 (`a_off_*`). Checks the boundary
formulas. Described in `docs/kernel_boundary_discussion.md` §4.1. Spec:
`tools/arith_spec.txt` (written by `tools/gen_specs.sh`); table:
`notes/summary.txt`.

### d1_study (40 runs)

`sgemm_chain` 64x64 at 4x4 and 4x8, hub memory, link on, total L2 1 MB:
dispatch 0, 1 and 2 at control latency 1, 16 and 64 with the hub barrier, the
direct and host barriers at 16, each with `VX_CFG_KERNEL_BOUNDARY=1` (`*_on`)
and the matching builds with the setting at 0 (`*_off`; for local view at
latency 1 and 64 only, since it ignores the setting when the boundary is
off). Described in `docs/kernel_boundary_discussion.md` §4.2-4.3. Spec:
`tools/study_spec.txt` without its `pcft` lines; table:
`notes/study_table.md`.

### d1_pcft (7 runs)

4x4 64x64 per-chiplet memory with first touch, link on, with
`VX_CFG_KERNEL_BOUNDARY=1` under all three dispatch modes at control latency
1 and 16 (hub barrier in local view), and the coordinator with the setting at
0 at latency 16. The "off" runs at latency 1 are the `pc_ft_*` rows of
`d1_regress`. Described in `docs/kernel_boundary_discussion.md` §4.4. Specs:
`tools/pcft1_spec.txt` and `tools/pcft16_spec.txt`; tables:
`notes/summary_L1.txt`, `notes/summary_L16.txt`.

### d1_apps (36 runs)

Nine regression tests (`vecadd`, `sgemm`, `fence`, `mstress`, `printf`,
`cta_cluster`, `multikernel`, `async_gbarrier`, `demo`) with
`VX_CFG_KERNEL_BOUNDARY=1` at 2 and 4 clusters x 2 cores, as the coordinator
at control latency 16 (`*_coord`) and as interleaved dispatch with the hub
barrier at 16 (`*_d2hub`). All pass. `fence`, `mstress`, `printf` and `demo`
leave the output stream in hexadecimal, so their `LAUNCH` lines are
hexadecimal; their `BOUNDARY` and `CTRLLINK` lines are decimal.
`cta_cluster` prints `PASSED` without the `!`. Described in
`docs/kernel_boundary_discussion.md` §3.6. Spec: `tools/apps_spec.txt`
(written by `tools/gen_apps.sh`); table: `notes/summary.txt`.

**Integration sets.** The six `integration_*` sets are the runs made on the
integration build that merges the three branches (Vortex
`cs254a/chiplet-d1d2`, `d28784c`: link fixes `1e27fdd`, D2 rebalance
`7f84a34`, D1 kernel boundary `a137de4`, the integration fix `df3084c` and the
four review fixes `175c888`, `e16eda7`, `f7bdca8`, `d28784c`), except
`integration_fixes_base`, made on the pristine build (`5c0e100`) for
comparison. Every file was produced by `scripts/strip_log.py` (which also
counts `BOUNDARY:` and `CTRLLINK:` lines in its loss check) with `--dir`, and
passed the loss check; `tools/preserve.sh` is the script that grouped the raw
logs and ran the strip. Each set has a `LINK_MEANING` file read by
`tabulate_runs.py`: `new` (VX_CFG_DATA_LINK_LATENCY is the cycles a crossing
adds, BW is bytes/cycle per chiplet per direction, so `21`/`64` is the old
`20`/`32`), except `integration_fixes_base`, which is `old`. `tools/` holds
the run lists and scripts (`run_list.sh` runs a list of
`label|app|clusters|cores|args|configs` lines one after the other in one build
dir; `phase3_tests.sh` is the batch that made the phase-3 runs); `notes/`
holds the one-line-per-run summaries the scripts printed and, where a phase-2
run of the same list exists, `compare_phase2.txt` from `tools/cmp_prog.py`
(program output compared line by line, host `Elapsed:` timing ignored). The
raw logs are in `logs/agents/agent-base/` in the project folder (`p3_*/`,
`merged_apps/`, `p3_hex*/`, `p3_mono/`, `dbg/`, `vmfault_kb.log`,
`dbg_4x2_m1*.log`).

### integration_accept (21 runs)

`scripts/accept/accept.sh --new-link` on the final integration build: the 21 acceptance
cases (sgemm -n16 and sgemm_chain at 2 clusters, link off and on; 2x4 32x32,
4x4 and 4x8 64x64 hub memory with the link on, dispatch 0/1/2; 4x4 link off;
4x4 per-chiplet memory, interleaved and first touch, dispatch 0/1/2), link
settings 21/64. All 21 match the goldens made on the pristine build
(`scripts/accept/golden/`), with the appended `wr_real_bytes`/`amo_real_bytes`
DATALINK fields allowed (`notes/p3_accept.out`). Their program output is
line-for-line the same as the phase-2 run on the merged build before the
review fixes (`notes/compare_phase2.txt`). Five cases build no link, so their
`link_meaning` column is empty.

### integration_refs (14 runs)

The reference numbers the D1 and D2 branches measured on their own builds
(old link 20/32), re-run on the integration build with 21/64
(`tools/list_refs.txt`): D2's mode-3 runs (hub 4x4 and 4x8 interleaved pool 0
= 158,279 and 83,479; first touch 4x4 contiguous and interleaved pool 25 =
182,537 with 32,0,3,0 stolen, and 170,779; first touch 4x8 interleaved pool 0
= 91,699) and its 9-CTA contiguous split (4x1 -n12 = 12,934, 2,2,2,3); D1's
boundary at 2x1 16x16 with control latency 16 (boundary cycles 16 / 33 / 17 /
2001 for coordinator / hub / direct / host) and at 4x4 and 4x8 with the link
on (170,361, 158,585, 173,006, 83,859). Every number matches. The program
output is the same as before the review fixes (`notes/compare_phase2.txt`).

### integration_combos (14 runs)

Feature combinations with no earlier reference, 4x4 64x64, link 21/64
(`tools/list_combos.txt`): mode 3 with the kernel boundary at control latency
1 and 16 (prints `mode=coordinator`); mode 3 with chiplet 3 slowed to link
latency 42, hub memory and first touch, pool 0 and 25, both bases (stealing
moves CTAs off the slow chiplet); local view with the boundary and a slow
chiplet, including with only the slow chiplet linked. All pass; output
unchanged by the review fixes (`notes/compare_phase2.txt`).

### integration_apps (36 runs)

Regression apps with every feature on at 2x2 and 4x2, three feature sets
(`tools/gen_apps.py` writes `tools/list_apps.txt`): A = mode 3 + kernel
boundary + control latency 16 + slow chiplet 1 (latency 42) + link 21/64;
B = mode 1 + boundary over direct links + the same links; C = mode 2 +
boundary through the host + per-chiplet memory with first touch + the same
links. Apps: vecadd, sgemm, fence, multikernel, async_gbarrier and
cta_cluster -g9 (with DXA). Set A is the phase-3 run on the final build
(`tools/list_appsA.txt`); sets B and C are the phase-2 runs on the merged
build before the review fixes (`42ed367` + `df3084c`), as phase 3 did not
repeat them, so their fence runs still print the launch report in
hexadecimal (`hex` in `notes`). Set A's output equals its phase-2 run except
the two fence runs, whose launch report is now decimal
(`notes/compare_phase2.txt`). All 36 pass. cta_cluster prints `PASSED`
without `!` and no PERF summary, so its status reads FAILED; its logs show
it passing, and under mode 3 it steals a whole 4-CTA cluster group.

### integration_fixes (13 runs)

The checks of the four review fixes (`tools/`):
- `m_*` (4): one cluster with the kernel boundary prints `mode=monolithic`
  with zero CTRLLINK counts (modes 0, 1, 3 at 1x2); 2x1 mode 0 at control
  latency 1 still prints `coordinator`.
- `h_fence`, `h_printf` (2): fence and printf leave std::cout in hex; their
  LAUNCH, BOUNDARY, CTRLLINK, DATALINK and MEMHOME lines now print in
  decimal, and both pass. Compare `integration_fixes_base`.
- `vmfault_kb` (1): vm_fault -t0 with VM, the boundary and control latency
  16 at 2 clusters: the launch ends on a page fault and prints
  `boundary_cycles=0, incomplete=1`; the test passes.
- `dbg_*` (5): `--debug=1` runs of the KMU-constructor fix (vecadd 4x2 mode
  1, 2x1 modes 0 and 2, 4x2 mode 3; sgemm_chain 2x1 mode 1). Their output
  went to trace files that were deleted after the verdicts were taken, so
  they tabulate as NO_OUTPUT; `notes/dbg_runs.out` records that all five
  printed `PASSED!`.
- `p2abort_dbg_4x2_m1` (1): the same vecadd 4x2 mode 1 debug run before the
  fix (merged build `df3084c`), with its run output attached from
  `dbg_4x2_m1_run.log`: it aborts on the assertion in `Kmu::Kmu`
  (status FAILED, make error 134).

### integration_fixes_base (2 runs)

fence and printf on the pristine build (`5c0e100`, link 20/32, old meaning),
for comparison with `h_fence` and `h_printf`: their launch report prints in
hexadecimal after the test (`hex` in `notes`).

**Mapping-table sets (table-driven dispatch).** The `map_*` sets were written
with `scripts/strip_log.py` (`--dir`, one raw directory per set); every file
passed its loss check. All runs are on Vortex `4008c33` (branch
`cs254a/map-table`, on the integration branch `cs254a/chiplet-d1d2` at
`d28784c`; `3375070` on top changes only error messages) unless stated, and
use the new link meaning (`LINK_MEANING` holds `new`): "link on" is
`-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`, the old 20 / 32.
Every run made by `run_cases.sh` (in each set's `tools/`) starts with a `###
run_cases` line holding its whole command, `VORTEX_DISPATCH_TABLE` included;
the tables are in each set's `tools/tables/`, the lists (`<label> <app>
<clusters> <cores> <args> <table> <flags>`) in `tools/lists/`. Raw logs:
`logs/agents/agent-map/` in the project folder (git-ignored). Described in
`docs/mapping_table_discussion.md`.

### map_accept (21 runs)

`scripts/accept/accept.sh <build> --new-link` on the default build of `3375070`: the
21 reference cases, every LAUNCH, DATALINK, MEMHOME and PERF line equal to the
goldens. 21 PASS. The same harness on `4008c33` also passed 21 of 21; its raw
logs are in `logs/agents/agent-map/accept/`, not copied here. Described in
§2.5.

### map_equiv (60 runs)

Mode 4 (`-DVX_CFG_CHIPLET_DISPATCH=4`) with the contiguous- and
interleaved-equivalent tables against modes 1 and 2, and mode 3 with
`-DVX_CFG_REBALANCE_BASE=2` and the same tables against bases 0 and 1 at
pool 0 and 25: hub memory with the link on at 2x4 32x32, 4x4 and 4x8 64x64,
per-chiplet first touch at 4x4, and the 9-group grid (4x1, `-n12`, link off).
All 30 pairs equal line for line except the dispatch line (`notes/equiv_cmp.txt`,
from `tools/cmp_pairs.py`). List: `tools/lists/equiv.txt`. Described in §2.5.

### map_pins (14 runs)

Core-pinned and mixed tables (`tools/tables/pins/`, from `mapper.py
pinned`) on vecadd, sgemm -n32, multikernel (3 launches), cta_cluster -g9
(clusters of 4, DXA on) and sgemm_chain -n64, at 4x2, 2x2 and 4x4, in mode 4
and in mode 3 with base 2 and pool 0. Run with `VORTEX_CTA_TRACE=1`: each core
prints every CTA it admits (`CTATRACE:` lines). `tools/check_pins.py` maps
each traced block to its group and checks it ran on its chiplet and, if
pinned, on its core: 0 mismatches in all 14 (`notes/pins_check.txt`). All 14
pass. List: `tools/lists/pins.txt`. Described in §2.6.

### map_errors (25 runs)

On `3375070` (the error messages' final form); the 8 probes ran on `4008c33`.

Each validation rule broken on purpose (`tools/tables/errors/`), in mode 4 on
`sgemm_chain -n12` at 4x1, plus the missing table in modes 4 and 3: every run
stops at its first launch (or at start) with an `Error: dispatch table
<file>:<line>: ...` message. Also the 8 grid probes (`probe_*`), which use a
1x1x1 table to read each test's grid from the error message. Lists:
`tools/lists/errors.txt`, `tools/lists/probe.txt`. Described in §2.7.

### map_study (248 runs)

The step-1 study (§4): does a weighted static split match mode 3's
run-time stealing? Eight points: 4x4 and 4x8 hub memory with chiplet 3's own
link at 42 and 84 cycles per crossing (bandwidth 64), 4x4 with chiplet 3 at
21 cycles and 4 B/cycle, 4x4 first touch with chiplet 3 at 42, and first
touch alone at 4x4 and 4x8; all 64x64, link on.
- `study_a` (40 runs, `tools/lists/study_a.txt`): modes 0, 1, 2 and mode 3
  contiguous / interleaved at pool 25 per point. They equal the matching
  `d2_slow` and `d2_first_touch` runs.
- `study_b` (96 runs, `tools/lists/study_b.txt`, from
  `tools/lists/gen_study_b.py`): four tables per point from `mapper.py`
  (`tools/tables/study/`; profile-guided `prof_*` and mode 3's observed
  per-launch counts `obs_*`, each weighted-contiguous `*_wc` and
  weighted-interleaved `*_wi`), each run in mode 4 (`_d4_`) and in mode 3 with
  the table as base at pool 0 and 25 (`_d3t_..._p0`, `_p25`).
- `noise` (112 runs, labels `_g20` / `_g22`, `tools/lists/noise.txt` from
  `gen_noise.py`): per point modes 0, 1, 2, mode 3 interleaved pool 25 and
  the fastest run of each table kind, again at global link latency 20 and 22
  with chiplet 3's own link held.
All 248 pass. `notes/study_table.txt` (`tools/study_table.py`) tabulates
cycles, idle share, link reads and CTAs / steals per chiplet;
`notes/noise_table.txt` (`tools/noise_table.py`) the timing check.

**sgemm_layers sets.** The four sets `layers_verify`, `layers_char`,
`layers_noise` and `layers_slow_noise` were each written by
`scripts/strip_log.py --dir` (`tools/stage.sh` in each set), and every file
passed its loss check. All runs are on Vortex `6e19c97` (branch
`cs254a/sgemm-layers`: the integration build `d28784c` plus the two tests) and
use the new data-link meaning, as each set's `LINK_MEANING` file (`new`)
records: "link on" is `-DVX_CFG_DATA_LINK_LATENCY=21
-DVX_CFG_DATA_LINK_BW=64`, the hardware the older sets call 20 / 32. Mode 3
runs use the interleaved base and a 25% pool. `tools/` holds the specs and the
scripts (`run.sh` one blackbox run, `batch.sh` a spec over four build
directories, `gen_*.sh` the specs, `analyze.py`, `verify_summary.py` and
`slow_table.py` the tables); `notes/` holds the tables they printed. A spec
line is `<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>` with `~`
for a space in `<args>`; these specs are not in the `scripts/sgemm_sweep.sh`
format; the same specs are in `scripts/specs/layers_*_spec.txt`, run with
`scripts/run_spec.sh`. The raw logs are in
`logs/agents/agent-layers/{verify,char,noise}/` in the project folder
(git-ignored). Described in `docs/sgemm_layers_discussion.md`.

### layers_char (144 runs)

`sgemm_layers` (presets `mlp`, `decode`, `decode -m 4`, `mixed`) and
`sgemm_irregular -n 64` (`-o row`, `-o col`) at 4x4 and 4x8, link on, hub
memory, total L2 1 MB, under dispatch 0 to 3: at control latency 1 with the
kernel boundary off (`*_L1`), at latency 16 with the boundary on and the hub
barrier (`*_L16hub`), at latency 16 with the host round trip for modes 1 and 2
(`*_L16host`), and at latency 16 with the boundary off for modes 0 and 3
(`*_L16`). Labels: `c_<point>_<workload>_d<mode>_<variant>`. All pass. Spec:
`tools/char_spec.txt`; tables: `notes/tables.md`. Described in §4.1-4.4.

### layers_noise (96 runs)

The `*_L1` runs of `layers_char` at data-link latency 20 and 22 (`*_lat20`,
`*_lat22`), to check the order of the modes against central-dispatch timing
noise. All pass. Spec: `tools/noise_spec.txt`; table: the last table of
`notes/tables.md`. Described in §4.5.

### layers_verify (107 runs)

The correctness runs not in `layers_char`: 1x1 and 2x1 with small shapes
(`-m 8 -d 16,32,8,16`, `-m 4 -d 8,64,4,16`, irregular `-n 16`), 2x4 with the
presets, and at 4x4 per-chiplet memory with first touch (`f_pcft_*`) and
chiplet 1 slow at link latency 42 and 64 B/cycle (`f_slow_*`), all under
dispatch 0 to 3 with the link on; plus three inputs that must be refused
(`x_bad_*`: M = 6, a dim of 10, irregular n = 18), which exit with their
message before any launch. All 104 others pass. `notes/verify_matrix.md`
lists, per group and workload, the modes that passed, including the 4x4 and
4x8 runs of `layers_char`; `notes/slow_table.md` the slow-chiplet totals.
Spec: `tools/verify_spec.txt`. Described in §3 and §4.6.

### layers_slow_noise (24 runs)

Modes 2 and 3 at 4x4 with chiplet 1 slow and every link latency moved by one
cycle: global 20 with the slow chiplet at 41 (`*_lat20`), and 22 with 43
(`*_lat22`); the `f_slow_*` runs of `layers_verify` are 21 / 42. Mode 3 stays
0.4-2.4% ahead of interleaved dispatch on the M = 32 and M = 8 chains and
13-14% ahead on the column kernel. All pass. Spec:
`tools/slow_noise_spec.txt`; table: `notes/slow_table.md`. Described in §4.6.

**Proposal experiments (2026-12-08).** Three sets for the parts of the
proposal's design space not covered above, all on Vortex `0ae5a8b`
(`cs254a/chiplet-r2`), sgemm_chain, L2 and L3 on, hub memory, total L2 held at
1 MB (`VX_CFG_L2_SIZE` = 1 MB / chiplets), new link meaning ("link on" = 21
cycles per crossing, 64 B/cycle per chiplet per direction; `LINK_MEANING`
`new`), mode 3 with the interleaved base and a 25% pool. The run lists are
written by `scripts/experiments/gen_lists.py` (copied into each set's
`tools/` with its `.tsv`) and run by `scripts/rerun/run.py --list`; each
set's `notes/tables.md` is `scripts/experiments/analyze.py`'s output. Raw
logs: `logs/experiments/<set>/` (git-ignored). All 130 runs pass.

### equal_cores (50 runs)

Monolithic reference against chiplet builds at equal total cores, `-n64`:
8 cores (1x8, 2x4, 4x2) and 16 cores (1x16, 2x8, 4x4). The monolithic 1xN
builds run with the link off and central dispatch; the chiplet builds with
the link off and on under dispatch 0-3, and with the link on under dispatch 0
and 3 also at data-link latency 20 and 22 (`*_lat20`, `*_lat22`), to size the
central-dispatch timing noise. Labels: `c<C>x<K>_mono`,
`c<C>x<K>_{nolink,link}_d<mode>[_lat<L>]`.

### launch_depth (44 runs)

Launch-buffer depth (`VX_CFG_KMU_LAUNCH_CREDITS` 1, 2, 4, 8) at 4x4 and 4x8,
`-n64`, link on: under dispatch 0 and 3 at control-link latency 1 and 16
(`c<C>x<K>_d<mode>_L<L>_D<depth>`), under dispatch 1 and 2 at depth 1 and 8
(latency 1), and at 4x4 under mode 3 with chiplet 3 slow (link 42 cycles,
64 B/cycle) at depths 1, 2, 4 and 8 (`*_slow3_42`).

### chain_length (36 runs)

Chain length (`sgemm_chain -c` 1, 3, 6, 12) at 4x4, `-n64`, link on, dispatch
0, 2 and 3, each without the kernel boundary (`*_kb0`, control latency 1),
with it at control latency 16 and the hub barrier (`*_kb1_L16hub`), and with
the host round trip (`*_kb1_L16host`; the barrier setting applies to local
view only, so under dispatch 0 and 3 it repeats the hub point).
Labels: `c4x4_ch<chain>_d<mode>_<variant>`.

**Shipped-workload sets (2026-12-09).** Four sets characterizing six tests
that ship with Vortex (`regression/pathfinder`, `opencl/nw`, `opencl/lud`,
`opencl/guassian`, `regression/sgemm2`, `regression/sgemm_tcu`), the first
OpenCL apps run in this project. All on Vortex `0ae5a8b`
(`cs254a/chiplet-r2`, the `rerun-vortex` worktree, build dirs `build-wl-1`
to `build-wl-8`; `sgemm_tcu` in `build-wl-8` only), 4 clusters, L2 and L3
on, hub memory unless stated, total L2 1 MB, new link meaning ("link on" =
21 cycles per crossing, 64 B/cycle per chiplet per direction; `LINK_MEANING`
`new`), mode 3 with the interleaved base and a 25% pool. Flag sets as in
`layers_char`. Specs: `scripts/specs/workloads_{char,trace,pcft,noise}_spec.txt`,
written by `workloads_char/tools/gen_specs.py` and run with
`scripts/run_spec.sh` (`tools/split_spec.py` and `run_pieces.sh` split them
over build dirs, one `run_spec.sh` per dir; `run_phase3.sh` ran the last
three); `tools/stage.sh` stripped the logs and wrote `notes/`. Each set's
`notes/run_times.txt` holds every run's wall time and `notes/tables.md`
(`tools/analyze.py`) every table of `docs/workloads_char_discussion.md`. Raw
logs: `logs/workloads/{char,trace,pcft,noise}/` in the worktree that ran them
(git-ignored). All 161 runs pass.

### workloads_char (107 runs)

`pathfinder -n64`, `nw -n 256 -p 10`, `lud -s 64` and `guassian -q -s 32`
at 4x4 and 4x8 under dispatch 0-3, each at control latency 1 with the kernel
boundary off (`*_L1`), at latency 16 with it off (`*_L16`, run for modes 1
and 2 too, where it repeats `*_L1` exactly) and at latency 16 with the
boundary on and the hub barrier (`*_L16hub`); `sgemm2 -n 64 -t 4` at both
points under dispatch 0-3 (`*_L1`); `sgemm_tcu` (default 64x64x64) at 4x4
under dispatch 0-2 (`*_L1`). Labels: `c_<point>_<workload>_d<mode>_<variant>`
with workload `pathfinder`, `nw`, `lud`, `gauss`, `sgemm2` or `tcu`.

### workloads_trace (6 runs)

`pathfinder` and `nw` at 4x4, dispatch 0-2, `*_L1` flags, with
`VORTEX_CTA_TRACE=1`: one `CTATRACE: core= ctx= block=` line per admitted
CTA, to see which chiplet runs each CTA of each launch. Cycles equal the
matching `workloads_char` runs. Labels: `t_4x4_<workload>_d<mode>_L1`.

### workloads_pcft (10 runs)

Per-chiplet memory with first-touch pages (`-DVX_CFG_CHIPLET_MEMORY=1
-DVX_CFG_MEM_PLACEMENT=1`, as in `chiplet_memory`), 4x4, `*_L1` flags: `nw`
and `lud` under dispatch 0-3, `sgemm2` under dispatch 1 and 2. Labels:
`f_pcft_<workload>_d<mode>`.

### workloads_noise (38 runs)

The 4x4 `*_L1` runs of `pathfinder`, `nw`, `lud` and `guassian` (dispatch
0-3) and of `sgemm_tcu` (dispatch 0-2) at data-link latency 20 and 22 in
place of 21. Labels: `n_4x4_<workload>_d<mode>_lat<L>`.

**grouped_gemm sets (2026-12-09).** Two sets for the MoE-style grouped GEMM
test, `grouped_gemm` on Vortex `50681aa` (branch `cs254a/grouped-gemm`: one
test commit on `chiplet` at `0ae5a8b`). New data-link meaning (`LINK_MEANING`
= `new`): link on is 21 / 64, total L2 1 MB, hub memory, control latency 1.
Every run sets `VORTEX_CTA_TRACE=1`; table runs name their table in
`VORTEX_DISPATCH_TABLE` on the `###` line. Written by `scripts/strip_log.py
--dir`; every file passed its loss check. `grouped_char/tools/` holds the
spec generator (`gen_specs.py`), the table maker (`make_tables.sh`, the
replayed work lines in `work/`, the tables in `tables/`), the queue runner
(`run_queues.sh`, one `scripts/run_spec.sh` per build dir), and the analysis
(`analyze.py`, `check_work.py`, `core_alias.py`, `gate_report.sh`);
`grouped_verify/tools/` holds its spec, queue and tables. The specs are also in
`scripts/specs/grouped_*_spec.txt`. Raw logs: `logs/gg/` in the agent's
project worktree (git-ignored). Described in `docs/grouped_gemm_discussion.md`.

### grouped_char (120 runs)

`grouped_gemm` at its defaults (16 experts in groups of 4, 16 N-tiles, 64
tokens, top-2, Zipf shift 2; 256 CTAs) with seeds 1-3 at 4x4 and 4x8 under ten
configurations: modes 0, 1, 2; mode 3 on the interleaved and contiguous base
at pool 25 and the interleaved base at pool 100; mode 4 with the oracle, stale
and N-tile tables; mode 3 on the stale table at pool 25. Labels
`g_<point>_s<seed>_<cfg>` with `cfg` in `d0 d1 d2 d3b1 d3b0 d3b1p100 d4o d4s
d3b2s d4t` (60 runs), and the 4x4 runs again at data-link latency 20 and 22
(`*_lat20`, `*_lat22`, 60 runs). The `d4t` runs were added after the others,
in build dir 8. All pass. `notes/tables.md` (all tables), `notes/gate.txt`
(the host-side gate), `notes/core_alias.md`, `notes/work_and_pins.txt` (every
`GGEMM_WORK` line equals the host replay; every mode-4 CTA ran on its table's
chiplet). Described in §3 and §5.

### grouped_verify (86 runs)

Correctness at 1x1, 2x1 and 2x4 under modes 0-4 (mode 3 on the interleaved,
contiguous and table base, pool 25), on a 32-CTA workload with seeds 1-3, the
expert-major (`-g 1`) and tile-major top-4 (`-g 8 -t 2 -a 4`) orders, and the
defaults at 2x4; plus eleven inputs that must be refused (`x_bad_*`), which
exit with their message before any launch. All 75 others pass. Labels
`v_<point>_<workload>_<cfg>`. `notes/verify_summary.md` (one line per run),
`notes/work_and_pins.txt`. Described in §4.

**Figure 1 for more workloads (2026-12-09).** Two sets that repeat
`equal_cores` and `equal_cores_pc` for the uniform workloads beyond
`sgemm_chain`, so headline figure 1 can show their geometric mean. On Vortex
`0ae5a8b` (the `rerun-vortex` worktree, build dirs `build-wl-1` to `-7` and
`build-rerun-1` to `-5`), total L2 1 MB, new link meaning (`LINK_MEANING`
`new`), mode 3 with the interleaved base and a 25% pool. Specs:
`scripts/specs/equal_cores_wl{,_pc}_spec.txt`, written by
`equal_cores_wl/tools/gen_specs.py` and run with `scripts/run_spec.sh`, split
over build dirs by `workloads_char/tools/split_spec.py` and `run_pieces.sh`.
Raw logs: `logs/equal_cores_wl{,_pc}/` in the worktree that ran them
(git-ignored). All 452 runs pass. Described in `equal_cores_wl/README.md`.

### equal_cores_wl (235 runs)

Hub memory. For `sgemm_layers` (`-p mlp`, `-p decode`, `-p decode -m 4`,
`-p mixed`), `pathfinder -n64`, `nw -n 256 -p 10`, `lud -s 64`,
`guassian -q -s 32` and `sgemm2 -n 64 -t 4`: the monolithic 1x8 and 1x16
(`<w>_c1x<K>_mono`), and 2x4, 4x2, 2x8 and 4x4 with the link on under dispatch
0-3 and mode 3 at data-link latency 20 and 22 (`<w>_c<C>x<K>_link_d<mode>[_lat<L>]`).
Keys `<w>`: `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss`,
`sgemm2`. `chk_chain_c2x4_link_d2` repeats `equal_cores/c2x4_link_d2` through
this harness, launch for launch.

### equal_cores_wl_pc (217 runs)

The same chiplet builds with per-chiplet memory and pages interleaved
(`-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0`); measured against the
hub-memory monolithic runs of `equal_cores_wl`. `chk_chain_c4x4_link_d1`
repeats `equal_cores_pc/c4x4_link_d1`, launch for launch.

**Packaging technologies (2026-12-09).** Five sets that run figure 1's
workloads and builds with the data link set to each packaging technology of
`docs/packaging_exploration_plan.md` §2.3 (`org` organic substrate, 30 ns
and 4.8 GB/s per core; `si` 2.5D silicon, 10 ns and 24.8 GB/s per core; `3d`
hybrid bonding, 2.5 ns and no limit), sweep latency and bandwidth around
them, and check the plan's assumptions. On Vortex `0ae5a8b` (the
`rerun-vortex` worktree), total L2 1 MB, new link meaning (`LINK_MEANING`
`new`), mode 3 with the interleaved base and a 25% pool, `sgemm_chain -n64`
added to the nine `equal_cores_wl` spec lines. Specs:
`scripts/specs/pkg_{presets,presets_pc,sweep,sweep_pc,checks}_spec.txt`,
written by `pkg_presets/tools/gen_specs.py` and run with
`scripts/run_spec.sh`, split over build dirs by
`workloads_char/tools/split_spec.py` and `run_pieces.sh`. Raw logs:
`logs/pkg_*/` in the worktree that ran them (git-ignored). All 2,300 runs
pass. Labels `<w>_c<C>x<K>_<preset>_d<mode>` with suffixes for variants;
each set's README gives the scheme. Figures 24–26 of
`results/figures/README.md`, drawn by `scripts/plot_packaging.py`; discussed
in `docs/packaging_exploration_discussion.md`.

### pkg_presets (828 runs)

Hub memory. Stage A: the three presets under dispatch 0–3 (A1,
`<w>_<b>_<preset>_d<m>`), the stealing coordinator at each preset's latency
±1 cycle (A2, `_d3_lat<L>`), the link off under dispatch 0, 1 and 3 (A3,
`<w>_<b>_off_d<m>`, every workload but `sgemm_chain`), and `si` at half
bandwidth (A4, `_si_d2_bwh`). Described in `pkg_presets/README.md`, which
holds the spec generator in `tools/`.

### pkg_presets_pc (828 runs)

Stage A with per-chiplet memory, pages interleaved, two crossings per remote
access; the same labels. Described in `pkg_presets_pc/README.md`.

### pkg_sweep (220 runs)

Hub memory. Stage B, at 4 × 4 and 2 × 8 under the interleaved split:
latency 5–80 ns with no bandwidth limit (B1, `<w>_<b>_L<L>_binf_d2`, L = 2,
4, 8, 12, 21, 32 cycles) and bandwidth 0.6–19.2 GB/s per core at 30 ns (B2,
`<w>_<b>_L12_b<tok>_d2`, tok = 1p5, 3, 6, 24, 48 B/cycle per core).
`nw_c4x4_L4_binf_d2` equals `pkg_checks/chk_nw_c4x4_L4_binf_d2`, launch for
launch. Described in `pkg_sweep/README.md`.

### pkg_sweep_pc (220 runs)

Stage B with per-chiplet memory, pages interleaved; the same labels.
Described in `pkg_sweep_pc/README.md`.

### pkg_checks (204 runs)

Stage 0 (`chk_*`: the harness repeats `equal_cores/c2x4_link_d2` and
`equal_cores_pc/c4x4_link_d1` launch for launch, and `nw` at 4 × 4 takes
697,383 cycles both at 248 B/cycle per chiplet and with no limit) and stage
C: per-chiplet memory with one crossing per remote access (C1,
`<w>_<b>_<preset>_h1_d<m>`, `org` and `si`, dispatch 2 and 3) and `org` with
the control link at its stock 1 cycle (C2, `<w>_<b>_org_ctl1_d<m>`, hub
memory, 4 × 4 and 2 × 8, dispatch 0 and 3). Described in
`pkg_checks/README.md`.
