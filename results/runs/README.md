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
`Running:` and `real/user/sys` lines are the same as in the raw log.

The tables `results/all_runs.csv`, `per_core.csv`, `per_cluster.csv`,
`memhome.csv` and `datalink.csv` are built from these files by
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
printed; the tables leave those columns empty and say so in `notes`.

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
