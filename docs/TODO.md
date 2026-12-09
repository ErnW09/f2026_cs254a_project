# To do

Rewritten 2026-12-08, after D1, D2 and the simulator fixes were built (the first version of this file was written the same morning, after the per-chiplet memory work). Updated the same day after round 2: a table-driven dispatch mode and the `sgemm_layers` and `sgemm_irregular` workloads. It lists what is waiting, in the order things depend on each other. It sets no schedule.

Paths are relative to the project folder. `VWT` is the Vortex working tree where this round's work was done and merged: `vortex/.claude/worktrees/d1-d2-quirks`. `SHARED` is its staging folder, `VWT/.claude/worktrees/shared`.

## 1. Land the work

The per-chiplet memory work from the first version of this list is landed: Vortex `chiplet` is at `5c0e100` and pushed, and the project's `main` records it.

Both rounds of this work are now on the working branches, committed but not pushed.

| What | Where | State |
|---|---|---|
| Simulator, round 1: link settings that mean what they say, real write bytes and a slow chiplet (`1e27fdd`); the balanced contiguous split (`320faa2`); D2 as dispatch mode 3 (`7f84a34`); D1, the kernel boundary (`a137de4`); two merges, an integration fix and four review fixes. Round 2: table-driven dispatch (`4008c33`, `3375070`); the `sgemm_layers` and `sgemm_irregular` tests (`6e19c97`); a merge | Vortex `chiplet` at `0ae5a8b`, fast-forwarded from `5c0e100`: 15 commits ahead of `origin/chiplet` | Not pushed |
| Docs (five new notes, dated notes in the older ones, this file, the decisions file), scripts (including the mapper and the acceptance harness), converted specs, preserved runs, rebuilt tables, and the submodule pointer at `0ae5a8b` | Project `main`: the landing (four commits after `213ac73`), then the regeneration of every current run set on `0ae5a8b` (`scripts/rerun/`), experiments A1–A3, figures 13–23 and this update | Not pushed |
| Raw logs of every run this round | `logs/agents/` (git-ignored) | Only on this machine. Every run's output is also in the `results/runs/` sets |

The feature branches are still in the Vortex repository: `cs254a/link-fixes`, `cs254a/d2-rebalance`, `cs254a/d1-kernel-boundary`, `cs254a/map-table`, `cs254a/sgemm-layers`, and the integration branches `cs254a/chiplet-d1d2` (round 1) and `cs254a/chiplet-r2` (`chiplet` now equals it). They can be deleted once `chiplet` is pushed.

Steps:

1. **Review what landed.** `git -C vortex log --oneline origin/chiplet..chiplet` and `git log --oneline origin/main..main`.
2. **Rebuild before the next simulation.** `VX_config.toml` changed, so run `./container.sh vortex` before using `vortex/build`. (The main checkout's build was already older than the config before this round.)
3. **Push Vortex first, then the project,** as the README says:
   ```bash
   git -C vortex push origin chiplet
   git push origin main
   ```
4. **Remove the working trees when you no longer need them.**
   - `VWT` holds six nested trees (`agent-d1`, `agent-d2`, `agent-link`, `agent-base`, `agent-map`, `agent-layers`), each with one to four build directories, and the staging folder (`SHARED`, which still holds the two landing patches this was applied from). Remove the nested ones first, then `VWT` itself, with `git -C vortex worktree remove`.
   - `.claude/worktrees/numa-memory` from the earlier round is still there, with several gigabytes of raw logs and debug traces that exist nowhere else.
   - `.claude/worktrees/rerun` (project, branch `worktree-rerun`, merged into `main`) and `.claude/worktrees/rerun-vortex` (Vortex, detached at `0ae5a8b`, with ten build directories `build-rerun-1` to `-10`) from the regeneration and A1–A3. Their raw logs are in `.claude/worktrees/rerun/logs/`.

Before pushing:

- **The Vortex commits are authored as `cs254a <noreply@example.com>`,** like the existing commits on `chiplet`.
- **The `tools/` folders of the new run sets contain absolute paths** from this machine, like the earlier sets.

## 2. Choices made without you, to confirm or undo

### Round 1

Each is one setting, one rule or one output field. The notes named give the numbers behind them.

- [ ] **D1 is modelled inside each kernel's run, not as an on-device queue spanning the chain.** The reset between kernels is kept (D1's caution, and MCM-GPU flushes at kernel boundaries too). Completion messages are real; the local view's barrier is computed from each chiplet's finish cycle. `kernel_boundary_discussion.md` §2.
- [ ] **The local view's default barrier goes through the hub** (2 crossings of the control link). Direct links (1 crossing) and a host round trip are options. **The host round trip is 2000 cycles (5 µs at 400 MHz), a placeholder,** and it is the only setting under which the boundary changes the ranking.
- [ ] **D2 reacts to admission credits, not completions.** A chiplet takes its own share first; when it has none left, it steals from the end of the pool of the chiplet with the most unissued pool groups. The base split (contiguous or interleaved) and the pool size are settings. `rebalance_discussion.md`.
- [ ] **The data-link settings changed meaning.** Latency is now exactly the cycles one crossing adds, and bandwidth is per chiplet. Old 20 / 32 is new 21 / 64; 34 earlier runs reproduce exactly under the mapping. A link with a bandwidth limit needs latency ≥ 1, and a bandwidth that does not divide over the ports gets a fractional share. `link_settings_discussion.md` §2, §4.
- [ ] **`wr_real_bytes` counts each write's header plus the bytes it carries.** Bandwidth timing still charges the full block.
- [ ] **A slow chiplet slows only its own lanes and its own remote paths.** Accesses by other chiplets to pages homed on it are not slowed. It models a slower link, not slower compute.
- [ ] **Small output changes from the review:** every project line prints in decimal whatever state the program left `std::cout` in; a one-cluster build reports its kernel boundary as `mode=monolithic` with no die crossings; a launch cut short before its kernel ended prints `incomplete=1`.

### Round 2

- [ ] **The dispatch table is a file named by `VORTEX_DISPATCH_TABLE`,** read once when the simulator starts and taken to arrive with the kernel descriptor at no cost. Mode 4 runs it as a local view; mode 3 with `VX_CFG_REBALANCE_BASE=2` takes its base shares from it. A stolen entry loses its core pin. An optional `grid` line, which the mapper always writes, catches a table made for another grid. `mapping_table_discussion.md`.
- [ ] **The mapper's profile model:** chiplet k finishes at ⌈n_k/K⌉·t_k; times within 1% are averaged before choosing counts. Profiles come from contiguous dispatch only.
- [ ] **`VORTEX_CTA_TRACE` prints every CTA a core admits,** for checking pins. Off by default.
- [ ] **The `sgemm_layers` presets:** `mlp` uses M = 32, not 64, to keep a run near 14 s; all presets share the same widths, so `mlp` and `decode` differ only in M. The irregular kernel is a linear triangular ramp only. `sgemm_layers_discussion.md`.

### From the first round, still open

- [ ] **Instruction fetches are local on every chiplet by default** (`VX_CFG_MEM_CODE_LOCAL=1`). `chiplet_memory_discussion.md` §3.8.
- [ ] **First-touch ties are broken by a hash of the page,** and instruction fetches do not place pages.
- [ ] **First touch still puts all of matrix B on one chiplet;** the docs call this likely, not proven, until the chiplets are started out of lockstep (§5 below).
- [ ] **"Central dispatch wins at 2×4" is weak:** under interleaved pages it is level with interleaved dispatch and 4–7% ahead of contiguous; under first touch it is behind.
- [ ] **The headline for central dispatch carries a noise term:** about 1–2% behind contiguous and 5–9% behind interleaved under hub memory, with one run at 5% and 11% (`chiplet_memory_discussion.md` §4.6).

## 3. Decisions waiting

D1 to D9 in [engineering_decisions.md](engineering_decisions.md) are all still marked Proposed. D1 and D2 are now built and measured, so they can be accepted or rejected on numbers. The ones that block other work:

- [ ] **D9: which memory organization is the main one.** Recommendation: report both, keep hub memory as the main configuration, and state the hop count with every per-chiplet result.
- [ ] **D4: which static split is the main baseline.** Interleaved is the faster dispatch at 4 chiplets under every memory model. Contiguous sends the fewest reads across the link and is MCM-GPU's choice.
- [ ] **D1: accept the per-kernel boundary model,** and decide whether the host round trip is a fair baseline or only a sensitivity point. It is the only setting where the boundary matters.
- [ ] **D2: accept mode 3 as the coordinator policy for claim 3,** with its base split and pool size. With one slow chiplet, mode 3 on the interleaved base with pool 25 beats every fixed-rule split and stock central dispatch at all three timing points (`rebalance_discussion.md` §4.6), but a weighted table run by the local view matches or beats it (D10). Under first touch, mode 3 with a weighted table as its base is the fastest configuration measured.
- [ ] **D10: whether the local view gets a compiled split** (a weighted or profile-guided table, mode 4). It decides whether the slow-chiplet result counts for the coordinator. Recommendation: report both.
- [ ] **How remote memory accesses are routed:** through the hub (2 crossings) or over direct chiplet-to-chiplet links (1). It decides whether per-chiplet memory beats hub memory. Worth asking the instructor.
- [ ] **How writes are charged on the link:** full block or real bytes. Both are now measured; they change claim 2's control share by about 1.5× (§6).

## 4. Simulator changes not made

Done this round, and removed from this list: the link settings' meanings, real write bytes, a per-chiplet (slow-chiplet) link setting, the balanced contiguous split, and decimal output after programs that leave `std::cout` in hex.

- [ ] **Dispatch-table sections follow a count of every launch,** including launches with no grid, so an unexpected launch shifts every later section by one. The `grid` line turns that into an error; a hand-written table without it is accepted. Table errors end the process from inside the simulator.
- [ ] **In mode 4 a launch with nothing to issue prints the previous launch's `entries` and `pinned`.**
- [ ] **The table's bytes are not charged to the control link** (about 1 KB per kernel at 256 groups); `claim2_control_share.py --table-entry-bytes` can add them to claim 2.
- [ ] **Mode 3 steals on admission credits.** At 4×8 it recovers little of the column-varying kernel's imbalance (19.4% behind contiguous). A likely reason, not traced: each core is committed about four CTAs ahead. Stealing on D1's completion messages would test it.
- [ ] **`sgemm_layers` and `sgemm_irregular` parse their numbers with `atoi`:** a negative `-m` gives a huge buffer, and `-d 64,0` passes with an empty last layer.

- [ ] **The coordinator pays 1 cycle per kernel more than its boundary formula (2 at control latency 1),** at most 6 cycles per chain, because a run cannot end before the KMU has taken the last completion. `kernel_boundary_discussion.md` §5.
- [ ] **The kernel boundary is not modelled on the `Processor::cycle()` driver path** (gem5/SST), for warps spawned with `wspawn`, for contention between barrier messages, or for the descriptor's own latency.
- [ ] **Central dispatch does not print CTAs per chiplet.** With a slow chiplet they had to be inferred from write counts. Mode 3 prints them; mode 0 could too.
- [ ] **A slow compute chiplet is not modelled.** SimX has one clock and one core count per cluster.
- [ ] **Local accesses under per-chiplet memory are not timed exactly like hub memory** when the cache pushes back (under 0.1%; `chiplet_memory_discussion.md` §5 item 2). Untested patch from the first review.
- [ ] **First touch starts its first kernel cold.** A sounder scheme is sketched in §5 item 7 of the same note.
- [ ] **Local code is a timing shortcut** (§5 item 10).
- [ ] **Each chiplet's memory has a full copy of the DRAM model.** Give each partition 1/C of the channels, or keep stating the bias.
- [ ] **Remote paths are private to the requester.** Contention into a home chiplet, including a slow one, is not modelled.
- [ ] **Fence messages are counted as link reads** under per-chiplet memory.
- [ ] **Small hardening from the first review:** one fence in flight per port; global addresses for the external memory telemetry hook.
- [ ] **A local fetch can overtake an earlier remote request** (§5 item 11); two-line patch, untested.
- [ ] **A cache fill carries the fetch flag of the first miss only** (§5 item 12).
- [ ] **Vortex's own docs and CI catalog do not mention any of the project's settings,** including this round's (`VX_CFG_KERNEL_BOUNDARY`, `VX_CFG_LOCAL_BARRIER`, `VX_CFG_HOST_RTT`, `VX_CFG_REBALANCE_BASE`, `VX_CFG_REBALANCE_POOL`, `VX_CFG_SLOW_CHIPLET*`), and there is no test case for them.

## 5. Experiments not run

Done: the coordinator with a control link that costs something at 4×4 and 4×8 (claim 1), the slow-chiplet case, a static split weighted for it (mode 4), workloads beyond uniform square chains (`sgemm_layers`, `sgemm_irregular`), the monolithic reference and chiplet count at equal total cores (A1, set `equal_cores`), launch-buffer depth 1–8 (A2, `launch_depth`) and chain length 1–12 (A3, `chain_length`).

- [ ] **Claim 2 as a table over a proper sweep.** `scripts/claim2_control_share.py` computes it from `CTRLLINK` and `DATALINK`; so far it has been run on the integration runs only.
- [ ] **A start/tail split of core-idle time** (the proposal's launch-overhead metric): an `IDLE` line per launch giving the idle cycles before each core's first CTA, between CTAs and after its last. Planned as A4 (two files in `sim/simx`, about 40 runs); not built.
- [ ] **Stealing on completions instead of admissions.** A2 shows that a deeper launch buffer stops mode 3 from rebalancing a slow chiplet: stolen CTAs fall from 12 at depth 1 to 0 at depth 8, and the chain gets 2.7% slower.
- [ ] **More timing points for central dispatch and mode 3.** Comparisons against them need more than one link-latency setting (±2% noise).
- [ ] **A start-skew check for first touch.**
- [ ] **Placement at a finer grain** (`-DVX_CFG_MEM_PAGE_SIZE=256` at 64×64).
- [ ] **The rest of 256×256.**
- [ ] **More than 4 chiplets,** and the L2 / memory-side cache split (MCM-GPU's L1.5 experiment).
- [ ] **The kernel boundary under per-chiplet memory beyond one point,** and with the slow chiplet.
- [ ] **Core-pinned tables** (step 2 of the mapping plan): test whether giving each core tiles that share B's cache lines beats interleaved dispatch, and build a profile-guided upper bound for any static mapping. The format and the per-core queues exist; only correctness runs use pins so far.
- [ ] **Tables chosen together with page homes** under per-chiplet memory (step 3), and a profile taken under interleaved dispatch.
- [ ] **More irregular kernels:** a grouped GEMM with unequal group sizes (MoE-like).
- [ ] **Two causes not traced on the new workloads:** why contiguous dispatch is 9.7–21% slower than interleaved on the `sgemm_layers` chains (it is close on `sgemm_chain`), and mode 3's weak rebalance at 4×8 on the column-varying kernel.

## 6. Report

- [ ] **There is no report draft in the repository.**
- [ ] **Figures exist for every result so far:** figures 1–12 for the earlier rounds and 13–23 for this session's (`results/figures/README.md`). `scripts/plot_results.py --check` compares the plotted values with the notes. A1–A3 have no note of their own yet; their tables are in `results/runs/<set>/notes/tables.md`.
- [ ] **What each claim can say today:**
  - **Claim 1 (control is cheap to send):** supported at 2×2, 4×4 and 4×8. With a launch buffer of 2, control latency up to 64 cycles does not slow central dispatch at 4×4 or 4×8 beyond its timing noise (`engineering_decisions.md` D7). A2: control latency 16 gives the same cycle count as latency 1 at every buffer depth from 1 to 8.
  - **Claim 2 (control traffic is small):** measured. At 4×4, central dispatch, control latency 16, control is 8.8% / 2.7% / 1.8% of link bytes for message formats (a) / (b) / (c) with writes charged a full block, and 13.4% / 4.3% / 2.8% with writes charged their real bytes. Every write carries 8 B of data against 64 B charged (D3).
  - **Claim 3 (a global view beats local views):** under hub memory with identical chiplets the stock coordinator is the slowest dispatch at every point measured (with one slow chiplet it beats contiguous, and at 84 cycles it is the best of modes 0, 1 and 2). The kernel boundary does not change that under a fair barrier; only a 5 µs host round trip puts the coordinator ahead of contiguous, and interleaved stays ahead of it. Mode 3 (D2) never beats the best static split under first touch alone: the one fast chiplet's 14% lead is below the 16% that stealing needs. **With one slow chiplet it does.** Mode 3 on the interleaved base with pool 25 beats the best of modes 0, 1 and 2 by 1.5–3.0% with chiplet 3 at 42 cycles per crossing (4×4), by 14–16% at 84 cycles (10.9–16.7% at 4×8), by 3.1–4.1% with chiplet 3 at 4 B/cycle, and by about 11.5% with first touch plus a slow chiplet, at data-link latency 20, 21 and 22 alike. At 4×8 with chiplet 3 at 42 nothing is stolen and it ties: there the fast chiplets take 0.895 of the slow chiplet's time per CTA, and taking one CTA off each slow core pays only below 8/9 = 0.889. That beats every fixed-rule local view, **but not a compiled one:** a weighted-interleaved table run by the local view matches or beats mode 3 at every slow-chiplet point (0.4–6.1% faster; a tie at 4×8 with chiplet 3 at 42), so with a known slow chiplet the gain is the split, not run-time adaptivity. Where the imbalance depends on run-time state, adaptivity helps: under first touch, mode 3 with a weighted table as its base is the fastest configuration measured, though its lead over the next-best run is small (0.4–0.7% at 4×4). On the new workloads, uniform-width chains do not separate mode 3 from interleaved dispatch. On the triangular kernel each fixed rule loses on one orientation (contiguous by 47–49% on row-varying work, interleaved by 16.5–24% on column-varying work), and mode 3 recovers most of the column loss at 4×4 but little at 4×8 (D2, D10). A1: with the data link off, splitting a 1×8 or 1×16 GPU into chiplets costs −0.6% to +2.4%; with it on, interleaved and mode 3 lose 3.2–5.6% and central dispatch 6.5–15%. A2: a launch buffer of depth 8 brings central dispatch at 4×8 within 0.8% of interleaved (84,120 cycles, against 92,441 at the default depth 2).

## 7. Loose ends in the docs

- [ ] **Proposal v2 §5 still says caches must stay warm across kernels** (line 106). D1 now keeps the reset, as MCM-GPU does.
- [ ] **The Chung et al. paper** in the proposal's references looks aimed at the matrix-B problem. Nobody has read it for this project.
- [ ] **Questions for the instructor** collected in the decisions file: which static baseline is fair, whether D1 is core scope (and whether a host round trip is a fair local-view baseline), link figures per packaging technology, per-core bandwidth scaling, and how remote memory accesses should route.

## Where to find things

| Thing | Place |
|---|---|
| This round's notes | `docs/kernel_boundary_discussion.md` (D1), `docs/rebalance_discussion.md` (D2 and the contiguous split), `docs/link_settings_discussion.md` (link meanings, real write bytes, slow chiplet), `docs/mapping_table_discussion.md` (table-driven dispatch and the weighted-split study), `docs/sgemm_layers_discussion.md` (the new workloads) |
| Dispatch tables | `scripts/map/mapper.py` writes them (format and policies in `scripts/map/README.md`); run with `VORTEX_DISPATCH_TABLE=<file>` and `-DVX_CFG_CHIPLET_DISPATCH=4`, or mode 3 with `-DVX_CFG_REBALANCE_BASE=2` |
| The new workloads | `vortex/tests/regression/sgemm_layers` (`-m`, `-d`, `-p`) and `sgemm_irregular` (`-n`, `-o`); their sweeps run with `scripts/run_spec.sh` and `scripts/specs/layers_*_spec.txt` |
| The memory study write-up | `docs/chiplet_memory_discussion.md` |
| Every run so far, one row each | `results/all_runs.csv` (columns explained in `scripts/tabulate_runs.py`); per launch: `results/launches.csv` |
| Each run's own output | `results/runs/<set>/<label>.txt`, indexed in `results/runs/README.md`; which link meaning a set used is in its `LINK_MEANING` file |
| Per-core, per-chiplet and per-link tables | `results/per_core.csv`, `results/memhome.csv`, `results/datalink.csv` |
| Claim 2 | `scripts/claim2_control_share.py <logs or sets>` |
| Running a sweep | `scripts/sgemm_sweep.sh --app=sgemm_chain <spec> <out.csv>`; specs in `scripts/specs/`. Use the `*_newlink.txt` specs on the current simulator; the others are kept as the record of earlier runs |
| Checking a build against the reference runs | `scripts/accept/accept.sh <build dir as a /work path> --new-link` |
| Turning new logs into tables | `scripts/strip_log.py --dir <log folder> results/runs/<set>`, then `scripts/tabulate_runs.py` |
| Figures | `results/figures/` (23 figures, described in its README), regenerated by `scripts/plot_results.py` (`--check` compares the plotted values with the notes) |
| Regenerating every run set | `scripts/rerun/` (README); how the regenerated outputs compare with the earlier ones: `scripts/rerun/compare_report.txt` |
| Experiments A1–A3 | `scripts/experiments/` (run lists and `analyze.py`); sets `equal_cores`, `launch_depth`, `chain_length` |
