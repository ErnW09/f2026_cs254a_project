# Proposal experiments A1-A3

Run lists and tables for the sets `equal_cores` (A1: monolithic reference and
chiplet count at equal total cores), `launch_depth` (A2: launch-buffer depth)
and `chain_length` (A3: chain length and the kernel boundary). The settings
are in `gen_lists.py`'s docstring; the sets are described in
`results/runs/README.md`.

```bash
scripts/experiments/gen_lists.py                    # -> equal_cores.tsv, launch_depth.tsv, chain_length.tsv
scripts/rerun/run.py --list scripts/experiments/equal_cores.tsv --logs logs/experiments \
    --build-dirs /work/vortex/build-rerun-1,/work/vortex/build-rerun-2
scripts/strip_log.py --dir logs/experiments/equal_cores results/runs/equal_cores
scripts/tabulate_runs.py
scripts/experiments/analyze.py equal_cores          # the tables in the set's notes/tables.md
```

The `.tsv` files use `scripts/rerun/runlist.tsv`'s columns; `run.py` passes
each line's CONFIGS whole (L2 and L3 flags included) and its arguments to
`blackbox.sh`. When the project is a git worktree, give `run.py`
`--project-work /work/.claude/worktrees/<name>` and build dirs under that
mount.
