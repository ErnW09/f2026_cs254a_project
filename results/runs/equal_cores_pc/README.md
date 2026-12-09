# equal_cores_pc: the equal-cores comparison with per-chiplet memory, pages interleaved

Runs made 2026-12-08 on Vortex `0ae5a8b` (the build the regenerated sets use), for the second panel of headline figure 1. The set is `equal_cores` with `VX_CFG_CHIPLET_MEMORY=1 VX_CFG_MEM_PLACEMENT=0` added to every run:
- Each chiplet owns an L3 and DRAM, and page p is homed at chiplet p mod C.
- A remote page is 2 link hops away, and code is local (both defaults).
- Every other setting is `equal_cores`'. That means `sgemm_chain -n64` with a chain of 3, total L2 1 MB (L2 size 1 MB / clusters), and the data link at 21 cycles and 64 B/cycle per chiplet (new meaning) or off.

The labels are `equal_cores`' too:
- `c1x8_mono`, `c1x16_mono`: one chiplet.
- `<build>_link_<d>` and `<build>_nolink_<d>`, for builds `c2x4`, `c4x2`, `c2x8` and `c4x4`.
- `<build>_link_<d>_lat20` and `_lat22`, for `d0` and `d3`.

The dispatch codes are `d0` stock central dispatch, `d1` contiguous split, `d2` interleaved split, and `d3` mode 3 with an interleaved base and pool 25.

## Results

Percentages are against the monolithic GPU, data link at latency 21, summed over the chain's three launches.

| Build | Stealing (d3) | Contiguous (d1) | Interleaved (d2) | Stock (d0) | Stealing at 20–22 | Stock at 20–22 |
|---|---|---|---|---|---|---|
| 2 × 4 | +4.76% | +6.89% | +4.76% | +7.77% | +4.32 to +5.35% | +7.48 to +8.34% |
| 4 × 2 | +6.81% | +6.98% | +6.81% | +11.03% | +6.08 to +7.31% | +10.51 to +11.73% |
| 2 × 8 | +7.77% | +8.66% | +7.48% | +10.36% | +7.22 to +8.02% | +9.86 to +10.36% |
| 4 × 4 | +10.89% | +16.15% | +10.89% | +26.27% | +9.83 to +11.88% | +22.75 to +27.04% |

- **The monolithic GPU is the same under either memory model.** With one chiplet every page is local: `c1x8_mono` takes 299,437 cycles and `c1x16_mono` 150,445, exactly the `equal_cores` (hub-memory) values. Figure 1 measures both panels against those.
- **The 4 × 4 link-on runs reproduce the earlier per-chiplet runs launch for launch:** 189,974 / 174,738 / 166,830 / 166,830 cycles for d0 / d1 / d2 / d3, as in `chiplet_memory`, `d2_invariant` and `map_pcil`.
- **Mode 3 steals nothing.** Every stealing run, at every build and latency, issues an equal share to each chiplet with `stolen_per_chiplet` all zero. It ties the interleaved split except at 2 × 8, where it is 0.29 points behind, inside its own latency range.
- **With the link off, per-chiplet memory costs nothing extra.** Every build and dispatch is within −0.58% to +2.31% of monolithic, and within 0.25 points of the same run with hub memory (`equal_cores`). The link-on cost is the cost of reaching remote pages.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py` (raw logs in `logs/equal_cores_pc/`, git-ignored). Each starts with `### rerun equal_cores_pc/<label>: <command>`, the header `scripts/rerun/run.py` writes. These are new runs.
- `tools/make_runs.py`: writes the run list `tools/lists/runs.tsv`.
- `LINK_MEANING`: `new`.

## Reproducing

From the project root, with the Vortex build dirs of `scripts/rerun/README.md` step 1. When the project is a worktree, give its `/work/...` path to `--project-work`.

```bash
results/runs/equal_cores_pc/tools/make_runs.py
scripts/rerun/run.py --list results/runs/equal_cores_pc/tools/lists/runs.tsv --logs logs/equal_cores_pc \
    --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 10)
for f in logs/equal_cores_pc/equal_cores_pc/*.log; do python3 scripts/strip_log.py "$f" "results/runs/equal_cores_pc/$(basename "$f" .log).txt"; done
scripts/tabulate_runs.py
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
```
