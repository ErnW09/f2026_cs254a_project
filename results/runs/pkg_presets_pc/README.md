# pkg_presets_pc: the packaging presets, per-chiplet memory (stage A)

Runs made 2026-12-09 on Vortex `0ae5a8b`. This is stage A of the packaging-technology study (`docs/packaging_exploration_plan.md` §2.3 for the presets, §3.2 for the stages) with per-chiplet memory, pages interleaved. `pkg_presets` is the same stage with hub memory; its README describes the label scheme. The only difference here is that every run adds `-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0`, which gives two crossings per remote access (the default `VX_CFG_MEM_REMOTE_HOPS`; the one-crossing check is in `pkg_checks`).

## What was run

The 10 spec lines of figure 1 (`sgemm_chain -n64`, `sgemm_layers -p mlp`, `-p decode`, `-p decode -m 4`, `-p mixed`, `pathfinder -n64`, `nw -n 256 -p 10`, `lud -s 64`, `guassian -q -s 32`, `sgemm2 -n 64 -t 4`) at 2 × 4, 4 × 2, 2 × 8 and 4 × 4, total L2 of 1 MB. The presets, with K the cores per chiplet:

| Preset | `DATA_LINK_LATENCY` | `DATA_LINK_BW`, B/cycle per chiplet | `KMU_LINK_LATENCY` |
|---|---|---|---|
| `org` | 12 | 12 × K | 13 |
| `si` | 4 | 62 × K | 5 |
| `3d` | 1 | none (no limit) | 2 |

| Stage | Labels | Configurations | Runs |
|---|---|---|---|
| A1 | `<w>_<b>_<preset>_d<m>`: every preset, dispatch 0–3 | 48 | 480 |
| A2 | `<w>_<b>_<preset>_d3_lat<L>`: mode 3, data-link latency ±1 (`org` 11/13, `si` 3/5, `3d` 2) | 20 | 200 |
| A3 | `<w>_<b>_off_d<m>`: link off (no link or control-link flag), dispatch 0, 1, 3, every workload but `sgemm_chain` | 12 | 108 |
| A4 | `<w>_<b>_si_d2_bwh`: `si` at half bandwidth (31 × K), interleaved split | 4 | 40 |
| **Total** | | **84** | **828** |

`<w>` is `chain`, `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss` or `sgemm2`; `<b>` is `c2x4`, `c4x2`, `c2x8` or `c4x4`. The dispatch codes are those of `equal_cores`: `d0` stock central dispatch, `d1` contiguous, `d2` interleaved, `d3` mode 3 with an interleaved base and pool 25.

All 828 runs pass, at the first attempt.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/pkg_presets_pc/` of the worktree that ran them (git-ignored).
- `LINK_MEANING`: `new` (`VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction).
- The spec, `scripts/specs/pkg_presets_pc_spec.txt`, is written by `results/runs/pkg_presets/tools/gen_specs.py`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once. On 10 build dirs this took 1,460 s.

```bash
results/runs/pkg_presets/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
mkdir -p logs/pkg_presets_pc
python3 $T/split_spec.py scripts/specs/pkg_presets_pc_spec.txt 10 logs/pkg_presets_pc/piece \
  --cost sgemm_chain=5,sgemm_layers=7,pathfinder=11,nw=20,lud=11,guassian=20,sgemm2=5
B=.claude/worktrees/rerun-vortex/build-rerun
bash $T/run_pieces.sh logs/pkg_presets_pc logs/pkg_presets_pc/piece $B-1 $B-2 $B-3 $B-4 $B-5 $B-6 $B-7 $B-8 $B-9 $B-10
scripts/strip_log.py --dir logs/pkg_presets_pc results/runs/pkg_presets_pc
echo new > results/runs/pkg_presets_pc/LINK_MEANING
```
