# Regenerating the run sets

These scripts rerun every preserved run of the regenerated sets on the
current simulator and write the results back into `results/runs/`, so the
whole regeneration can be repeated from the project alone.

## Steps

All host-side scripts run from the project root. The container (`./container.sh
exec`) mounts the project at `/work`; give container paths for build dirs.

1. **Build dirs.** Check out the Vortex commit to run (the project's
   `vortex/` submodule), then build extra build dirs next to `vortex/build`:

   ```bash
   scripts/rerun/build_dirs.sh /work/vortex 10 4      # build-rerun-1..10, 4 at a time
   ```

2. **Run list.** Reconstruct every run from its preserved file:

   ```bash
   scripts/rerun/gen_runlist.py                       # -> scripts/rerun/runlist.tsv
   ```

   One line per run: program, arguments, the final `CONFIGS=` line (passed
   whole; blackbox.sh only appends flags for options it is given, and none
   are given), the `--perf` class (its `-DPERF_ENABLE` is moved from CONFIGS
   to `--perf=<class>`), the `--debug` level, the host environment
   (`ENV='...'` / `run_env.tsv` / `VORTEX_*` on the `###` line), the project
   copy of a dispatch table (`results/runs/<set>/tools/tables/`), and, for a
   run made with the old data-link meaning, its mapping to the new one
   (latency +1 when a link is built, bandwidth x2). Runs in `KEPT` (in the
   script, with the reason) are not rerun.

3. **Runs.** In the background; it can be stopped and restarted (a run whose
   log is complete is skipped):

   ```bash
   scripts/rerun/run.py --build-dirs $(seq -s, -f '/work/vortex/build-rerun-%g' 1 10) \
       > logs/rerun/run.out 2>&1 &
   ```

   Runs with the same CONFIGS share a build dir (the driver is built once
   per group). Logs: `logs/rerun/<set>/<label>.log` (git-ignored).

4. **Write back.** Strip each log into `results/runs/<set>/<label>.txt`; set
   `LINK_MEANING` to `new` and write `notes/regenerated.txt` per set:

   ```bash
   scripts/rerun/writeback.py --vortex <vortex commit>
   ```

5. **Check.** Value by value against the committed files, then the tables
   and figures:

   ```bash
   scripts/rerun/compare.py --out logs/rerun/compare.txt
   scripts/tabulate_runs.py
   scripts/compare_tables.py <dir with the old CSVs> results
   ./container.sh exec "cd /work && python3 scripts/plot_results.py"
   ```

   `compare.py` allows only: hexadecimal old values (runs whose program left
   the stream in hex, before Vortex e16eda7) and keys or line kinds the old
   run did not print (fields added to the output since). Every other
   difference is listed.

When the project is a git worktree, `/work` is still the main checkout: give
the worktree's paths (`/work/.claude/worktrees/<name>/...`) to `build_dirs.sh`,
`run.py --build-dirs` and `run.py --project-work`.
