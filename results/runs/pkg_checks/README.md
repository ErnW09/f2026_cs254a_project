# pkg_checks: stage 0 checks, one crossing, stock control link (stages 0 and C)

Runs made 2026-12-09 on Vortex `0ae5a8b`. These are stages 0 and C of the packaging-technology study (`docs/packaging_exploration_plan.md` §2.3 for the presets, §2.5 for the hop count, §3.2 for the stages). Hub memory unless the label says otherwise. The presets are `org` (data-link latency 12, 12 × K B/cycle per chiplet, control link 13) and `si` (latency 4, 62 × K B/cycle, control link 5), with K the cores per chiplet.

## What was run

| Stage | Labels | Configurations | Runs |
|---|---|---|---|
| 0 | `chk_*`: the checks below | 4 | 4 |
| C1 | `<w>_<b>_<preset>_h1_d<m>`: per-chiplet memory, pages interleaved, one crossing per remote access (`-DVX_CFG_MEM_REMOTE_HOPS=1`); `org` and `si`, 4 builds, `d2` and `d3` | 16 | 160 |
| C2 | `<w>_<b>_org_ctl1_d<m>`: hub memory, `org` with the control link at its stock 1 cycle (no `VX_CFG_KMU_LINK_LATENCY`); 4 × 4 and 2 × 8, `d0` and `d3` | 4 | 40 |
| **Total** | | **24** | **204** |

`<w>` is one of the 10 spec lines of figure 1 (`chain`, `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss`, `sgemm2`, as in `pkg_presets`); `<b>` is `c2x4`, `c4x2`, `c2x8` or `c4x4`. The dispatch codes are those of `equal_cores`: `d0` stock central dispatch, `d2` interleaved, `d3` mode 3 with an interleaved base and pool 25. The C1 runs are the one-crossing counterparts of `pkg_presets_pc`'s `<w>_<b>_<preset>_d<m>` (two crossings); the C2 runs those of `pkg_presets`' `<w>_<b>_org_d<m>` (control link 13).

All 204 runs pass, at the first attempt.

## Stage 0

- **The harness reproduces earlier runs**, launch for launch: `chk_chain_c2x4_link_d2` matches `equal_cores/c2x4_link_d2` (103,871 / 103,608 / 102,908), and `chk_chain_c4x4_link_d1` matches `equal_cores_pc/c4x4_link_d1` (58,492 / 58,127 / 58,119). The second was repeated on a fresh build dir before the C runs, with the same cycles.
- **248 B/cycle is unlimited:** `nw` at 4 × 4 with a 4-cycle link, hub memory, interleaved split, took 697,383 cycles both at 248 B/cycle (`chk_nw_c4x4_L4_b248_d2`) and with no limit (`chk_nw_c4x4_L4_binf_d2`), with 0 bandwidth stalls.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/pkg_checks/` of the worktree that ran them (git-ignored).
- `LINK_MEANING`: `new` (`VX_CFG_DATA_LINK_LATENCY` is the cycles a crossing adds, `VX_CFG_DATA_LINK_BW` is B/cycle per chiplet per direction, `VX_CFG_KMU_LINK_LATENCY` is the control link's total cycles).
- The spec, `scripts/specs/pkg_checks_spec.txt`, is written by `results/runs/pkg_presets/tools/gen_specs.py`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once. Stage 0 ran one line per build dir; stages C took 306 s on 10 build dirs.

```bash
results/runs/pkg_presets/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
mkdir -p logs/pkg_checks
# stage 0: the four chk_* lines, one per build dir
python3 $T/split_spec.py scripts/specs/pkg_checks_spec.txt 4 logs/pkg_checks/stage0 --only '^chk_'
B=.claude/worktrees/rerun-vortex/build-wl
bash $T/run_pieces.sh logs/pkg_checks logs/pkg_checks/stage0 $B-1 $B-2 $B-3 $B-4
# stages C: everything else
python3 $T/split_spec.py scripts/specs/pkg_checks_spec.txt 10 logs/pkg_checks/piece --only '^(?!chk_)' \
  --cost sgemm_chain=5,sgemm_layers=7,pathfinder=11,nw=20,lud=11,guassian=20,sgemm2=5
B=.claude/worktrees/rerun-vortex/build-rerun
bash $T/run_pieces.sh logs/pkg_checks logs/pkg_checks/piece $B-1 $B-2 $B-3 $B-4 $B-5 $B-6 $B-7 $B-8 $B-9 $B-10
scripts/strip_log.py --dir logs/pkg_checks results/runs/pkg_checks
echo new > results/runs/pkg_checks/LINK_MEANING
```
