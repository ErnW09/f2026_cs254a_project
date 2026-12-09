# map_pc_slow: figure 3's policies with per-chiplet memory and one slow chiplet link

Runs made 2026-12-09 on Vortex `0ae5a8b`, the build `map_pcil` used. The project's submodule is at `ebbde7e`, which adds only the `grouped_gemm` test, so the simulator is the same. They give every memory model in figure 3 of `headline_figures/` the same three link cases as hub memory (`map_study`'s `c4x4_hub_s42`, `_s84` and `_sbw4`). Before this set, per-chiplet memory had a slow link only with first-touch placement at 42 cycles (`map_study`'s `c4x4_pcft_s42`).

**The points** are `map_study`'s 4 × 4 point: `sgemm_chain -n64` with a chain of 3, and total L2 1 MB. The data link is 21 cycles and 64 B/cycle (new meaning), and memory is per-chiplet, with 2 hops to a remote page and code local. Control-link latency is 1, with 2 launch credits. Chiplet 3's own link is slowed (`VX_CFG_SLOW_CHIPLET=3`):

| Point | Page placement | Chiplet 3's link |
|---|---|---|
| `c4x4_pcil_s42` | interleaved (page p on chiplet p mod 4, `VX_CFG_MEM_PLACEMENT=0`) | 42 cycles, 64 B/cycle |
| `c4x4_pcil_s84` | interleaved | 84 cycles, 64 B/cycle |
| `c4x4_pcil_sbw4` | interleaved | 21 cycles, 4 B/cycle |
| `c4x4_pcft_s84` | first touch (`VX_CFG_MEM_PLACEMENT=1`) | 84 cycles, 64 B/cycle |
| `c4x4_pcft_sbw4` | first touch | 21 cycles, 4 B/cycle |

The points with no slow link are in `map_pcil` (`c4x4_pcil`) and `map_study` (`c4x4_pcft`), and first touch at 42 cycles is `map_study`'s `c4x4_pcft_s42`.

## Checks

- **The configuration is `map_study`'s and `map_pcil`'s.** `tools/make_runs.py check` builds the CONFIGS of `map_study/c4x4_pcft_s42` (modes 1, 0 at latency 20, and mode 3 on a table) and `map_pcil/c4x4_pcil` (modes 2 and 4) with this set's code, and they match the recorded lines exactly. It also matches the slow-link flags of `c4x4_hub_s84` and `c4x4_hub_sbw4`, and reproduces `map_study`'s recorded profile of `c4x4_pcft_s42` from its `--perf=1` run.
- **The build reproduces earlier runs exactly.** On the same build dirs, `map_study/c4x4_pcft_s42_d2` takes 201,693 cycles and `map_pcil/c4x4_pcil_d0` 189,974, as recorded. These two were run outside the set and are not in it.

## Runs and results

Cycles are the sum of the three `LAUNCH` wall-clock counts, at global data-link latency 20 / 21 / 22. Labels at 20 and 22 end in `_g20` and `_g22`. `perf1_<point>_d1` is mode 1 with `--perf=1`, for the profile, and takes the same cycles as `<point>_d1`. Mode 3 on the interleaved base at pool 0 was run at 21 only.

### Pages interleaved, chiplet 3's link at 42 cycles (`c4x4_pcil_s42`)

| Dispatch | Label | 20 | 21 | 22 | Faster than the best fixed split, at 21 | CTAs stolen at 21 (3 launches) |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcil_s42_d0` | 192,794 | 195,285 | 197,393 | −2.4% |  |
| Contiguous (mode 1) | `c4x4_pcil_s42_d1` | 198,770 | 198,767 | 198,767 | −4.3% |  |
| Interleaved (mode 2) | `c4x4_pcil_s42_d2` | 190,627 | 190,624 | 190,624 | — |  |
| Mode 3, interleaved base, pool 0 | `c4x4_pcil_s42_d3_b1_p0` |  | 190,624 |  | +0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcil_s42_d3_b1_p25` | 173,367 | 176,117 | 177,167 | +7.6% | 24 |
| Mode 4, profile table `prof_wi` | `c4x4_pcil_s42_d4_prof_wi` | 173,424 | 174,350 | 175,002 | +8.5% |  |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcil_s42_d3t_prof_wi_p25` | 169,298 | 171,575 | 171,204 | +10.0% | 15 |

### Pages interleaved, chiplet 3's link at 84 cycles (`c4x4_pcil_s84`)

| Dispatch | Label | 20 | 21 | 22 | Faster than the best fixed split, at 21 | CTAs stolen at 21 (3 launches) |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcil_s84_d0` | 213,065 | 228,868 | 212,429 | +0.8% |  |
| Contiguous (mode 1) | `c4x4_pcil_s84_d1` | 247,659 | 247,655 | 247,656 | −7.3% |  |
| Interleaved (mode 2) | `c4x4_pcil_s84_d2` | 230,764 | 230,764 | 230,764 | — |  |
| Mode 3, interleaved base, pool 0 | `c4x4_pcil_s84_d3_b1_p0` |  | 230,764 |  | +0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcil_s84_d3_b1_p25` | 194,339 | 194,339 | 194,339 | +15.8% | 48 |
| Mode 4, profile table `prof_wi` | `c4x4_pcil_s84_d4_prof_wi` | 180,389 | 180,921 | 182,867 | +21.6% |  |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcil_s84_d3t_prof_wi_p25` | 176,055 | 176,810 | 176,090 | +23.4% | 11 |

### Pages interleaved, chiplet 3's link at 4 B/cycle (`c4x4_pcil_sbw4`)

| Dispatch | Label | 20 | 21 | 22 | Faster than the best fixed split, at 21 | CTAs stolen at 21 (3 launches) |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcil_sbw4_d0` | 193,170 | 195,417 | 197,389 | −12.3% |  |
| Contiguous (mode 1) | `c4x4_pcil_sbw4_d1` | 176,600 | 176,599 | 176,602 | −1.5% |  |
| Interleaved (mode 2) | `c4x4_pcil_sbw4_d2` | 174,229 | 174,074 | 174,070 | — |  |
| Mode 3, interleaved base, pool 0 | `c4x4_pcil_sbw4_d3_b1_p0` |  | 174,071 |  | +0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcil_sbw4_d3_b1_p25` | 172,281 | 175,612 | 175,724 | −0.9% | 12 |
| Mode 4, profile table `prof_wi` | `c4x4_pcil_sbw4_d4_prof_wi` | 174,229 | 174,074 | 174,070 | +0.0% |  |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcil_sbw4_d3t_prof_wi_p25` | 172,281 | 175,612 | 175,724 | −0.9% | 12 |

### First touch, chiplet 3's link at 84 cycles (`c4x4_pcft_s84`)

| Dispatch | Label | 20 | 21 | 22 | Faster than the best fixed split, at 21 | CTAs stolen at 21 (3 launches) |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcft_s84_d0` | 230,665 | 232,245 | 224,819 | +10.7% |  |
| Contiguous (mode 1) | `c4x4_pcft_s84_d1` | 279,149 | 279,152 | 279,149 | −7.3% |  |
| Interleaved (mode 2) | `c4x4_pcft_s84_d2` | 260,687 | 260,174 | 263,562 | — |  |
| Mode 3, interleaved base, pool 0 | `c4x4_pcft_s84_d3_b1_p0` |  | 260,256 |  | −0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcft_s84_d3_b1_p25` | 205,871 | 205,673 | 205,514 | +20.9% | 48 |
| Mode 4, profile table `prof_wi` | `c4x4_pcft_s84_d4_prof_wi` | 183,639 | 184,652 | 183,959 | +29.0% |  |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcft_s84_d3t_prof_wi_p25` | 187,714 | 187,649 | 187,289 | +27.9% | 12 |

### First touch, chiplet 3's link at 4 B/cycle (`c4x4_pcft_sbw4`)

| Dispatch | Label | 20 | 21 | 22 | Faster than the best fixed split, at 21 | CTAs stolen at 21 (3 launches) |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcft_sbw4_d0` | 198,363 | 199,098 | 201,305 | −9.3% |  |
| Contiguous (mode 1) | `c4x4_pcft_sbw4_d1` | 184,743 | 184,726 | 184,736 | −1.4% |  |
| Interleaved (mode 2) | `c4x4_pcft_sbw4_d2` | 182,228 | 182,224 | 182,238 | — |  |
| Mode 3, interleaved base, pool 0 | `c4x4_pcft_sbw4_d3_b1_p0` |  | 182,223 |  | +0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcft_sbw4_d3_b1_p25` | 171,722 | 171,718 | 174,434 | +5.8% | 12 |
| Mode 4, profile table `prof_wi` | `c4x4_pcft_sbw4_d4_prof_wi` | 174,685 | 174,913 | 174,890 | +4.0% |  |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcft_sbw4_d3t_prof_wi_p25` | 166,083 | 167,559 | 168,400 | +8.0% | 9 |

## Profiles

Mean busy cycles per core over the chain under contiguous dispatch, per chiplet, divided by 48 CTAs per core (`notes/profile.txt`). The mapper (`scripts/map/mapper.py`, weighted-interleaved layout, 1% tolerance) turns them into counts per chiplet per launch (`tools/tables/<point>_prof_wi.txt`):

| Point | Time per CTA, chiplets 0–3 | Counts |
|---|---|---|
| `c4x4_pcil_s42` | 3,639.8 / 3,637.1 / 3,638.0 / 4,140.5 | 67, 67, 66, 56 |
| `c4x4_pcil_s84` | 3,639.8 / 3,637.1 / 3,638.0 / 5,159.0 | 70, 69, 69, 48 |
| `c4x4_pcil_sbw4` | 3,639.8 / 3,637.2 / 3,638.0 / 3,678.6 | 64, 64, 64, 64 |
| `c4x4_pcft_s84` | 3,263.3 / 3,787.0 / 3,786.2 / 5,815.1 | 76, 68, 68, 44 |
| `c4x4_pcft_sbw4` | 3,263.3 / 3,787.0 / 3,786.2 / 3,847.9 | 71, 63, 62, 60 |

## Findings

- **With pages interleaved, a slow link's latency is a fixed hardware difference that a compiled split mostly fixes.** Mode 4 on the profile table is 8.5% faster than the best fixed split at 42 cycles and 21.6% at 84. That beats mode 3 on the interleaved base (7.6%, 15.8%), as it does with hub memory.
- **Unlike with hub memory, stealing on top of the compiled split adds to it.** Mode 3 on the `prof_wi` base is 10.0% and 23.4% faster, 1.5 and 1.8 points ahead of mode 4 at 21. Its lead is 1.5–2.9 points over latency 20, 21 and 22. With hub memory it was level or behind: 3.0% against 2.8%, 17.4% against 19.2%, 4.2% against 4.2% (`map_study`). It steals 15 CTAs at 42 cycles and 11 at 84, over three launches. Why it helps here is not traced.
- **With pages interleaved, a 4 B/cycle link on chiplet 3 barely matters.**
  - The profile gives chiplet 3 1.1% more time per CTA, inside the mapper's tolerance, so the table is the even split and mode 4 takes mode 2's cycles at every latency.
  - Mode 3 steals 12 CTAs and is 0.9% slower than mode 2 at 21 and 22, and 1.1% faster at 20.
  - With hub memory the same link gave chiplet 3 8.5% more busy cycles (`map_study`'s profile) and mode 4 gained 4.2%.
- **With first touch and a slow link, the run-time imbalance adds to the fixed one.**
  - At 4 B/cycle, mode 3 on the `prof_wi` base is best (8.0%), ahead of mode 3 alone (5.8%) and mode 4 (4.0%), at all three latencies.
  - At 84 cycles, mode 4 is best (29.0%, against 27.9% for mode 3 on the table and 20.9% for mode 3 alone), at all three latencies.
- **The stock coordinator (mode 0) is timing-sensitive at 84 cycles.** With pages interleaved it takes 228,868 cycles at 21, but 213,065 and 212,429 at 20 and 22. That is 0.8% faster than the best fixed split at 21 and about 8% faster at 20 and 22. With first touch it is 10.7% faster at 21, and 11.5% and 14.7% at 20 and 22. Elsewhere it is 2.4–12.3% slower than the best fixed split.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py` (raw logs in `logs/map_pc_slow/`, git-ignored). Each starts with `### rerun map_pc_slow/<label>: <command>`, the header `scripts/rerun/run.py` writes. These are new runs, not reruns of earlier files.
- `tools/make_runs.py`: writes the run lists (`tools/lists/phase1.tsv`, `phase2.tsv`), the profiles (`notes/profile.txt`) and the tables (`tools/tables/<point>_prof_wi.txt`, from `scripts/map/mapper.py`). `make_runs.py check` confirms the configuration and the busy-cycle extraction against `map_study` and `map_pcil`.
- `LINK_MEANING`: `new`.

## Reproducing

From the project root, with the Vortex build dirs of `scripts/rerun/README.md` step 1 (these runs used `/work/.claude/worktrees/rerun-vortex/build-rerun-1..10`, at `0ae5a8b`). When the project is a worktree, give its `/work/...` path to `--project-work`.

```bash
python3 results/runs/map_pc_slow/tools/make_runs.py check
python3 results/runs/map_pc_slow/tools/make_runs.py phase1
python3 scripts/rerun/run.py --list results/runs/map_pc_slow/tools/lists/phase1.tsv --logs logs/map_pc_slow \
    --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 10)
for f in logs/map_pc_slow/map_pc_slow/*.log; do python3 scripts/strip_log.py "$f" "results/runs/map_pc_slow/$(basename "$f" .log).txt"; done
python3 results/runs/map_pc_slow/tools/make_runs.py phase2 results/runs/map_pc_slow
python3 scripts/rerun/run.py --list results/runs/map_pc_slow/tools/lists/phase2.tsv --logs logs/map_pc_slow \
    --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 10)
for f in logs/map_pc_slow/map_pc_slow/*prof_wi*.log; do python3 scripts/strip_log.py "$f" "results/runs/map_pc_slow/$(basename "$f" .log).txt"; done
python3 scripts/tabulate_runs.py
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
```
