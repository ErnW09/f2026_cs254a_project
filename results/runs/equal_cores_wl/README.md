# equal_cores_wl and equal_cores_wl_pc: figure 1's comparison for more workloads

Runs made 2026-12-09 on Vortex `0ae5a8b` (the build the regenerated sets use). They repeat `equal_cores` (hub memory) and `equal_cores_pc` (per-chiplet memory, pages interleaved) for the workloads beyond `sgemm_chain` whose CTAs do equal work, so headline figure 1 can show a geometric mean over workloads with each workload as a dot.

## What was run

The workloads are `sgemm_layers` (`-p mlp`, `-p decode`, `-p decode -m 4`, `-p mixed`), `pathfinder -n64`, `nw -n 256 -p 10`, `lud -s 64`, `guassian -q -s 32` and `sgemm2 -n 64 -t 4`, the sizes of `docs/workloads_char_discussion.md`. Each was run:
- **On the monolithic 1 × 8 and 1 × 16**, in `equal_cores_wl` only. With one chiplet, per-chiplet memory takes exactly the hub-memory cycles (`equal_cores_pc` README), so both panels use these.
- **At 2 × 4, 4 × 2, 2 × 8 and 4 × 4**, with the data link on (21 cycles, 64 B/cycle per chiplet) under dispatch 0–3, and with mode 3 also at data-link latency 20 and 22 for figure 1's whiskers.

Every run uses a total L2 of 1 MB (1 MB / clusters), as in `equal_cores`. The per-chiplet set adds `-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0` to every run. The link-off runs of `equal_cores` were not repeated.

The labels are `<w>_c1x<K>_mono` and `<w>_c<C>x<K>_link_d<mode>[_lat20|_lat22]`. The keys `<w>` are `mlp`, `dec8`, `dec4`, `mixed`, `pathfinder`, `nw`, `lud`, `gauss` and `sgemm2`. The dispatch codes are as in `equal_cores`: `d0` stock central dispatch, `d1` contiguous, `d2` interleaved, and `d3` mode 3 with an interleaved base and pool 25.

**The harness check.** These runs go through `scripts/run_spec.sh`, not `scripts/rerun/run.py`. One `sgemm_chain` run per set repeats an earlier one, and each gives the same cycles launch for launch:
- `chk_chain_c2x4_link_d2` matches `equal_cores/c2x4_link_d2`: 103,871 / 103,608 / 102,908.
- `chk_chain_c4x4_link_d1` matches `equal_cores_pc/c4x4_link_d1`: 58,492 / 58,127 / 58,119.

All 452 runs pass.

## Results

Figure 1 and its section of `headline_figures/README.md` give the geometric means and the per-workload ranges, and `headline_figures/data/1_chiplet_cost.csv` gives every value. In short:
- **The mean cost of going chiplet is 8.9–11.8% with hub memory** under the interleaved split. With per-chiplet memory it is 6.9–9.5%.
- **`sgemm_chain` is among the cheapest workloads.** `pathfinder` (21–26%) and `sgemm_layers` (14–25%) cost most.
- **Mode 3 does steal here,** unlike with `sgemm_chain`: CTAs of `guassian` and `lud`, and of `sgemm_layers -p mixed` with per-chiplet memory. It stays within 0.12 points of the interleaved split on the mean.
- **The stock coordinator packs `pathfinder`'s four CTAs onto one chiplet.** With per-chiplet memory that cuts `pathfinder`'s cost to 4–6% at three builds, and puts the stock coordinator's mean ahead at 2 × 4 and 2 × 8.
- **Per-chiplet memory is cheaper than hub memory on `nw`, `lud` and `guassian`.** Each chiplet's memory models a full DRAM, a known bias in its favour (`docs/TODO.md` §4).

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py`. The raw logs are in `logs/equal_cores_wl{,_pc}/` of the worktree that ran them (git-ignored).
- `tools/gen_specs.py`: writes `scripts/specs/equal_cores_wl_spec.txt` and `equal_cores_wl_pc_spec.txt`.
- `LINK_MEANING`: `new`.

## Reproducing

From the project root, with build dirs as in `scripts/rerun/README.md` step 1. Never run two `run_spec.sh` in one build dir at once.

```bash
results/runs/equal_cores_wl/tools/gen_specs.py scripts/specs
T=results/runs/workloads_char/tools
python3 $T/split_spec.py scripts/specs/equal_cores_wl_spec.txt 6 logs/equal_cores_wl/piece
bash $T/run_pieces.sh logs/equal_cores_wl logs/equal_cores_wl/piece <6 build dirs as /work paths>
scripts/strip_log.py --dir logs/equal_cores_wl results/runs/equal_cores_wl
# the same for equal_cores_wl_pc, then scripts/tabulate_runs.py and headline_figures/make_figures.py
```
