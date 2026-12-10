# pkg_sweep_pc: latency and bandwidth sweep, per-chiplet memory (stage B)

Runs made 2026-12-09 on Vortex `0ae5a8b`. This is stage B of the packaging-technology study (`docs/packaging_exploration_plan.md` §3.2) with per-chiplet memory, pages interleaved. `pkg_sweep` is the same stage with hub memory; its README describes the label scheme. The only difference here is that every run adds `-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0` (two crossings per remote access, the default).

## What was run

The 10 spec lines of figure 1 (as in `pkg_presets_pc`) at 4 × 4 and 2 × 8, total L2 of 1 MB, interleaved split (`d2`), no control-link flag:

| Stage | Labels | Configurations | Runs |
|---|---|---|---|
| B1 | `<w>_<b>_L<L>_binf_d2`: data-link latency L = 2, 4, 8, 12, 21, 32 cycles, no bandwidth limit | 12 | 120 |
| B2 | `<w>_<b>_L12_b<tok>_d2`: latency 12, `DATA_LINK_BW` = b × K B/cycle per chiplet, b = 1.5, 3, 6, 24, 48 per core (`<tok>` `1p5`, `3`, `6`, `24`, `48`) | 10 | 100 |
| **Total** | | **22** | **220** |

`<w>` is `chain`, `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss` or `sgemm2`; `<b>` is `c4x4` or `c2x8`; K is the cores per chiplet. The sweep points that already exist are reused from `pkg_presets_pc`, not re-run (latency 1 is `3d`, 12 × K B/cycle at latency 12 is `org`).

All 220 runs pass, at the first attempt.

**A check against `pkg_presets_pc`.** `nw_c4x4_L4_binf_d2` takes the same cycles, launch for launch (31 launches, 669,822 in all), as `pkg_presets_pc/nw_c4x4_si_d2`, which differs only by a bandwidth of 248 B/cycle and a control link of 5 cycles.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/pkg_sweep_pc/` of the worktree that ran them (git-ignored).
- `LINK_MEANING`: `new` (`VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction).
- The spec, `scripts/specs/pkg_sweep_pc_spec.txt`, is written by `results/runs/pkg_presets/tools/gen_specs.py`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once. On 10 build dirs this took 455 s.

```bash
results/runs/pkg_presets/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
mkdir -p logs/pkg_sweep_pc
python3 $T/split_spec.py scripts/specs/pkg_sweep_pc_spec.txt 10 logs/pkg_sweep_pc/piece \
  --cost sgemm_chain=5,sgemm_layers=7,pathfinder=11,nw=20,lud=11,guassian=20,sgemm2=5
B=.claude/worktrees/rerun-vortex/build-rerun
bash $T/run_pieces.sh logs/pkg_sweep_pc logs/pkg_sweep_pc/piece $B-1 $B-2 $B-3 $B-4 $B-5 $B-6 $B-7 $B-8 $B-9 $B-10
scripts/strip_log.py --dir logs/pkg_sweep_pc results/runs/pkg_sweep_pc
echo new > results/runs/pkg_sweep_pc/LINK_MEANING
```
