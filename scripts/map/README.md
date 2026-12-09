# Dispatch tables: mapper.py and check_pins.py

Table-driven CTA dispatch (Vortex `cs254a/chiplet-r2`): with
`-DVX_CFG_CHIPLET_DISPATCH=4` each chiplet's local KMU issues the CTA groups a
table gives it; with `-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=2`
the central KMU takes each chiplet's base share from the table and rebalances
the tail as usual. SimX reads the table from the file named by the
environment variable `VORTEX_DISPATCH_TABLE` (a path inside the container),
once, when the processor is built. Described in
`docs/mapping_table_discussion.md`; the format is specified in Vortex
`sim/simx/kmu/dispatch_table.h`.

## Format

```
# comment
launch <i>                 optional: the section for launch i (0-based, in the
                           program's launch order) and later launches
grid <x> <y> <z>           optional: the CTA grid the section was made for
<group> <chiplet> <core|-> one entry per CTA group, in issue order
```

CTA groups are numbered in the KMU's walk order (x fastest, one group per
`cluster_dim` cluster). `-` lets any core of the chiplet take the group; a
number pins it to that core. Every mistake (a missing, duplicate or
out-of-range group, a chiplet or core out of range, a grid mismatch, a
malformed line, no section for a launch, no table when the build needs one)
stops the simulator with the file and line.

## mapper.py

```bash
scripts/map/mapper.py --grid X Y Z -C CHIPLETS -K CORES [--cluster X Y Z] POLICY [VALUES] [-o FILE]
```

Policies: `contiguous` and `interleaved` (mode 1's and mode 2's splits),
`counts N0,N1,...`, `weights W0,W1,...`, `profile T0,T1,...` (counts from each
chiplet's time per CTA), and `pinned` (each chiplet's groups in K blocks
pinned to its cores; `--pin-every N` leaves the rest as `-`). `--layout
contiguous|interleaved` places a count vector; `counts` and `weights` take
several vectors separated by `;` to write one `launch <i>` section each. The
mapper always writes the `grid` line. `mapper.py -h` and its docstring give
the details, including the profile model.

The mapper takes one grid. For a program whose launches have different grids
(`sgemm_layers`), write one section per launch: run the mapper once per
launch's grid and join the outputs under `launch 0`, `launch 1`, ... lines
(the comment lines may be dropped).

Example, 4 chiplets x 4 cores, `sgemm_chain -n64` (16 x 16 CTAs):

```bash
scripts/map/mapper.py --grid 16 16 1 -C 4 -K 4 weights 1,1,1,0.9 -o logs/t.txt
./container.sh exec "cd vortex/build && VORTEX_DISPATCH_TABLE=/work/logs/t.txt \
  CONFIGS='-DVX_CFG_CHIPLET_DISPATCH=4' ./ci/blackbox.sh --driver=simx \
  --app=sgemm_chain --clusters=4 --cores=4 --l2cache --l3cache --args=-n64"
```

The `LAUNCH: dispatch=table, entries=<n>, pinned=<n>, ctas_per_chiplet=...`
line reports what each chiplet ran.

## check_pins.py

With `VORTEX_CTA_TRACE=1` in the environment, every core prints
`CTATRACE: core=<id> ctx=<launch> block=<x>,<y>,<z>` for each CTA it admits.
`check_pins.py LOG TABLE -K CORES_PER_CHIPLET [--cluster X Y Z]` checks a run
against its table: every CTA on a core of its entry's chiplet, a pinned entry
on its core, and every group run exactly once. Exit status 1 on a mismatch.
`CTATRACE` lines are kept by `scripts/strip_log.py` and ignored by
`scripts/tabulate_runs.py`.

## grouped_table.py

Tables for the `grouped_gemm` test (Vortex `cs254a/grouped-gemm`), from the
`GGEMM_WORK: grid=x,y,z rows_per_tile=b work=...` line the test prints (or that
`scripts/grouped_gemm_gate.py --emit-work SEED` prints without a run):

```bash
scripts/map/grouped_table.py WORKFILE -C CHIPLETS [-o OUT] [--policy lpt|ntile]
```

`lpt` (default) assigns groups to chiplets by longest processing time first and
issues each chiplet's groups heaviest first; from the run's own seed it is an
oracle table, from another seed a stale one. `ntile` ignores the work and
deals each expert's N-tiles evenly (chiplet = N-tile mod C, walk order).
Described in `docs/grouped_gemm_discussion.md` §2.5.
