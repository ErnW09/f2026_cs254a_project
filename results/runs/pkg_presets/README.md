# pkg_presets: the packaging-technology presets, hub memory

Runs made 2026-12-09 on Vortex `0ae5a8b`. Stage A of the packaging-technology study (`docs/packaging_exploration_plan.md` §3.2) with hub memory; the presets and their simulator settings are in §2.3. The per-chiplet-memory half is `pkg_presets_pc`.

## What was run

The workloads, sizes, builds (2 × 4, 4 × 2, 2 × 8, 4 × 4), total L2 of 1 MB (1 MB / clusters) and dispatch codes are figure 1's (`equal_cores_wl`), with `sgemm_chain -n64` added. K is the cores per chiplet. The presets:
- `org`, organic substrate: data-link latency 12, bandwidth 12·K B/cycle, control link 13.
- `si`, 2.5D silicon: latency 4, bandwidth 62·K B/cycle, control link 5.
- `3d`, hybrid bonding: latency 1, no bandwidth limit, control link 2.

The stages, with their labels:
- **A1** `<w>_c<C>x<K>_<preset>_d<m>`: every preset under dispatch 0–3 (480 runs).
- **A2** `<w>_c<C>x<K>_<preset>_d3_lat<L>`: mode 3 at the preset's data-link latency ±1 (org 11 and 13, si 3 and 5, 3d 2) (200 runs).
- **A3** `<w>_c<C>x<K>_off_d<m>`: link off (no link or control-link flag) under dispatch 0, 1 and 3, every workload but `sgemm_chain` (108 runs).
- **A4** `<w>_c<C>x<K>_si_d2_bwh`: `si` at half bandwidth (31·K B/cycle), interleaved split (40 runs).

The workload keys `<w>` are `chain`, `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss` and `sgemm2`. The dispatch codes: `d0` stock central dispatch, `d1` contiguous, `d2` interleaved, `d3` mode 3 with an interleaved base and pool 25.

The data link has its new meaning (`LINK_MEANING`): `VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction (absent: no limit), `VX_CFG_KMU_LINK_LATENCY` is the control link's total cycles (absent: stock 1).

All 828 runs (84 configurations) pass, on the first attempt. `nw_c4x4_si_d2` gives the same cycles launch for launch as the stage-0 run `pkg_checks/chk_nw_c4x4_L4_binf_d2` (697,383 summed over 31 launches).

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/pkg_presets/` of the worktree that ran them (git-ignored).
- `tools/gen_specs.py`: writes `scripts/specs/pkg_presets_spec.txt` and the other specs of the study (`pkg_presets_pc`, `pkg_sweep`, `pkg_sweep_pc`, `pkg_checks`).
- `LINK_MEANING`: `new`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once. The batch took 28 minutes on 8 build dirs.

```bash
results/runs/pkg_presets/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
mkdir -p logs/pkg_presets
python3 $T/split_spec.py scripts/specs/pkg_presets_spec.txt 8 logs/pkg_presets/piece \
  --cost sgemm_chain=5,sgemm_layers=7,pathfinder=11,nw=20,lud=11,guassian=20,sgemm2=5
bash $T/run_pieces.sh logs/pkg_presets logs/pkg_presets/piece \
  .claude/worktrees/rerun-vortex/build-wl-{1..8}
scripts/strip_log.py --dir logs/pkg_presets results/runs/pkg_presets
# then scripts/tabulate_runs.py
```
