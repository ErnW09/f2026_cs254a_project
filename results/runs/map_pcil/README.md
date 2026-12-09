# map_pcil: figure 3's policies with per-chiplet memory and pages interleaved

Runs made 2026-12-08 on Vortex `0ae5a8b` (the build the regenerated sets use), to give figure 3 of `headline_figures/` a "chiplets all alike" row under per-chiplet memory. Before this set, that case had only modes 0, 1 and 2 (set `chiplet_memory` and its copies); mode 3 and mode 4 had been run under per-chiplet memory only with first-touch placement.

**The point** is `map_study`'s `c4x4_pcft` with `VX_CFG_MEM_PLACEMENT=0` in place of 1. That gives 4 chiplets × 4 cores, `sgemm_chain -n64` with a chain of 3, and total L2 1 MB. The data link is 21 cycles and 64 B/cycle (new meaning), and every chiplet has the same link. Memory is per-chiplet, with 2 hops to a remote page and code local. Page p is homed at chiplet p mod 4, so the chiplets are alike and the data is spread evenly. Control-link latency is 1, with 2 launch credits.

## Runs and results

Cycles are the sum of the three `LAUNCH` wall-clock counts, at global data-link latency 20 / 21 / 22. The last column is the change against interleaved dispatch at 21.

| Dispatch | Labels | 20 | 21 | 22 | vs interleaved | Stolen |
|---|---|---|---|---|---|---|
| Central (mode 0) | `c4x4_pcil_d0` | 184,671 | 189,974 | 191,120 | +13.9% | — |
| Contiguous (mode 1) | `c4x4_pcil_d1` | 173,613 | 174,738 | 175,896 | +4.7% | — |
| Interleaved (mode 2) | `c4x4_pcil_d2` | 165,365 | 166,830 | 168,323 | — | — |
| Mode 3, interleaved base, pool 0 | `c4x4_pcil_d3_b1_p0` | | 166,830 | | 0.0% | 0 |
| Mode 3, interleaved base, pool 25 | `c4x4_pcil_d3_b1_p25` | 165,227 | 166,830 | 168,323 | 0.0% | 0 |
| Mode 4, profile table `prof_wi` | `c4x4_pcil_d4_prof_wi` | 165,365 | 166,830 | 168,323 | 0.0% | — |
| Mode 3, `prof_wi` base, pool 25 | `c4x4_pcil_d3t_prof_wi_p25` | 165,227 | 166,830 | 168,323 | 0.0% | 0 |

Labels at 20 and 22 end in `_g20` and `_g22`. `perf1_c4x4_pcil_d1` is mode 1 with `--perf=1`, for the profile, and takes the same 174,738 cycles.

- **Modes 0, 1 and 2 reproduce the earlier runs exactly** (189,974 / 174,738 / 166,830 in `chiplet_memory`, `d2_invariant`, `map_accept`).
- **Nothing is stolen.** Mode 3 issues 64 CTAs to each chiplet in every launch at both pools and all three latencies. At 21 and 22 it takes the same cycles as interleaved dispatch in every launch (55,745 / 55,530 / 55,555 at 21). At 20 it is 0.08% faster (165,227 against 165,365). Under hub memory, by contrast, mode 3 on the interleaved base was 0.16% faster than mode 2 at 21 (`equal_cores`, `d2_invariant`).
- **The profile keeps the even split.** Mean busy cycles per core under contiguous dispatch are 174,692 / 174,538 / 174,554 / 174,454. That is 3,639.4 / 3,636.2 / 3,636.5 / 3,634.5 cycles per CTA, within 0.14% of each other (`notes/profile.txt`). The mapper averages times within 1%, so it writes counts 64, 64, 64, 64 in the interleaved layout, which is mode 2's split g mod 4. Mode 4 with that table equals mode 2, and mode 3 on it equals mode 3 on the interleaved base, at all three latencies. This is the same result `map_equiv` showed for equivalent tables.
- **So per-chiplet memory alone gives the coordinator nothing to fix.** The imbalance that stealing corrects in the first-touch rows comes from first touch, which homes pages wherever the work runs first.

## Files

- `<label>.txt`: the run logs, stripped by `scripts/strip_log.py` (raw logs in `logs/map_pcil/`, git-ignored). Each starts with `### rerun map_pcil/<label>: <command>`, the header `scripts/rerun/run.py` writes. These are new runs, not reruns of earlier files.
- `tools/make_runs.py`: writes the run lists (`tools/lists/phase1.tsv`, `phase2.tsv`), the profile (`notes/profile.txt`) and the table (`tools/tables/c4x4_pcil_prof_wi.txt`, from `scripts/map/mapper.py`). `make_runs.py check` confirms that its busy-cycle extraction reproduces the profiles `map_study` recorded.
- `LINK_MEANING`: `new`.

## Reproducing

From the project root, with the Vortex build dirs of `scripts/rerun/README.md` step 1. When the project is a worktree, give its `/work/...` path to `--project-work`.

```bash
results/runs/map_pcil/tools/make_runs.py phase1
scripts/rerun/run.py --list results/runs/map_pcil/tools/lists/phase1.tsv --logs logs/map_pcil \
    --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 10)
for f in logs/map_pcil/map_pcil/*.log; do python3 scripts/strip_log.py "$f" "results/runs/map_pcil/$(basename "$f" .log).txt"; done
results/runs/map_pcil/tools/make_runs.py phase2 results/runs/map_pcil/perf1_c4x4_pcil_d1.txt
scripts/rerun/run.py --list results/runs/map_pcil/tools/lists/phase2.tsv --logs logs/map_pcil \
    --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 6)
for f in logs/map_pcil/map_pcil/*prof_wi*.log; do python3 scripts/strip_log.py "$f" "results/runs/map_pcil/$(basename "$f" .log).txt"; done
scripts/tabulate_runs.py
./container.sh exec "cd /work && python3 headline_figures/make_figures.py"
```
