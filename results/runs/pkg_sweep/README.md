# pkg_sweep: latency and bandwidth sweep of the data link, hub memory

Runs made 2026-12-09 on Vortex `0ae5a8b`. Stage B of the packaging-technology study (`docs/packaging_exploration_plan.md` §3.2) with hub memory: the map around the presets of §2.3 (`pkg_presets`). The per-chiplet-memory half is `pkg_sweep_pc`.

## What was run

The workloads, sizes and total L2 of 1 MB (1 MB / clusters) are those of `pkg_presets`. Every run is at 4 × 4 or 2 × 8 under the interleaved split (`d2`), with no control-link flag (control link at its stock 1 cycle). K is the cores per chiplet.
- **B1** `<w>_c<C>x<K>_L<L>_binf_d2`: data-link latency L = 2, 4, 8, 12, 21 and 32 cycles, no bandwidth limit (120 runs).
- **B2** `<w>_c<C>x<K>_L12_b<b>_d2`: latency 12, bandwidth b·K B/cycle per chiplet with b = 1.5, 3, 6, 24 and 48 B/cycle per core, written `1p5`, `3`, `6`, `24`, `48` (100 runs).

The workload keys `<w>` are `chain`, `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss` and `sgemm2`.

The data link has its new meaning (`LINK_MEANING`): `VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction (absent: no limit).

All 220 runs (22 configurations) pass, on the first attempt. `nw_c4x4_L4_binf_d2` gives the same cycles launch for launch as the stage-0 run with the same flags, `pkg_checks/chk_nw_c4x4_L4_binf_d2` (697,383 summed over 31 launches).

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/pkg_sweep/` of the worktree that ran them (git-ignored).
- `LINK_MEANING`: `new`.
- The spec, `scripts/specs/pkg_sweep_spec.txt`, is written by `results/runs/pkg_presets/tools/gen_specs.py`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once. The batch took 8 minutes on 8 build dirs.

```bash
results/runs/pkg_presets/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
mkdir -p logs/pkg_sweep
python3 $T/split_spec.py scripts/specs/pkg_sweep_spec.txt 8 logs/pkg_sweep/piece \
  --cost sgemm_chain=5,sgemm_layers=7,pathfinder=11,nw=20,lud=11,guassian=20,sgemm2=5
bash $T/run_pieces.sh logs/pkg_sweep logs/pkg_sweep/piece \
  .claude/worktrees/rerun-vortex/build-wl-{1..8}
scripts/strip_log.py --dir logs/pkg_sweep results/runs/pkg_sweep
# then scripts/tabulate_runs.py
```
