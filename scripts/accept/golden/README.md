# Acceptance goldens

Made on 2026-12-08 by `scripts/accept/accept.sh <build> --make-golden` in a
build of Vortex `5c0e100` (branch `chiplet` before the D1, D2 and link-fix
merges), old link meaning (20 / 32). One case per acceptance run (21):

- `<id>.lines`: the compared lines of the run (`LAUNCH`, `DATALINK`,
  `MEMHOME`, `PERF`, `PASSED!`), as `accept_lines.py extract` prints them.
- `<id>.cmd`: the command that made the run. `$BUILD` stands for the
  container path of that baseline build directory.
- `logs/<id>.txt`: the run log, stripped by `scripts/strip_log.py`
  (`$BUILD` likewise).
- `make_golden.out`: the run that wrote the goldens; `accept_baseline.out`:
  the verifying run on the same build (21/21 PASS).

`scripts/accept/check_goldens.py` compares every golden with the matching
runs in `results/runs/` (all agree). On a build with the link fix
(Vortex `1e27fdd` or later), run `accept.sh <build> --new-link`.
