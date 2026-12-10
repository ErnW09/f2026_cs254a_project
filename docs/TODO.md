# To do

Rewritten 2026-12-08, after D1, D2 and the simulator fixes were built (the first version of this file was written the same morning, after the per-chiplet memory work). Updated the same day after round 2: a table-driven dispatch mode and the `sgemm_layers` and `sgemm_irregular` workloads. Updated 2026-12-09 after round 3: six shipped Vortex tests run across the dispatch modes (`workloads_char_discussion.md`) and the `grouped_gemm` test (`grouped_gemm_discussion.md`). It lists what is waiting, in the order things depend on each other. It sets no schedule.

Updated 2026-12-09 after the packaging-technology study: organic substrate, 2.5D silicon and 3D links as three presets, 2,300 runs (`packaging_exploration_plan.md`, `packaging_exploration_discussion.md`). Its items are marked "packaging" below. The work is merged into `main` and pushed.

Updated 2026-12-09 after the cleanup: the work §1 lists is landed and pushed, the working trees are removed, and the merged branches are deleted.

Paths are relative to the project folder.

## 1. Land the work

The per-chiplet memory work from the first version of this list is landed: Vortex `chiplet` is at `5c0e100` and pushed, and the project's `main` records it.

All three rounds of this work and the packaging study are landed and pushed (checked 2026-12-09).

| What | Where | State |
|---|---|---|
| Simulator, round 1: link settings that mean what they say, real write bytes and a slow chiplet (`1e27fdd`); the balanced contiguous split (`320faa2`); D2 as dispatch mode 3 (`7f84a34`); D1, the kernel boundary (`a137de4`); two merges, an integration fix and four review fixes. Round 2: table-driven dispatch (`4008c33`, `3375070`); the `sgemm_layers` and `sgemm_irregular` tests (`6e19c97`); a merge. Round 3: the `grouped_gemm` test (`50681aa`) and the merge of `cs254a/grouped-gemm` | Vortex `chiplet`, fast-forwarded from `5c0e100` to `0ae5a8b` (round 2), then the round-3 merge (`ebbde7e`) | Pushed: `origin/chiplet` is at `ebbde7e` |
| Docs (five new notes, dated notes in the older ones, this file, the decisions file), scripts (including the mapper and the acceptance harness), converted specs, preserved runs, rebuilt tables, and the submodule pointer | Project `main`: the landing (four commits after `213ac73`), then the regeneration of every current run set on `0ae5a8b` (`scripts/rerun/`), experiments A1–A3, figures 13–23 and this update. Round 3: the audit of `workload_candidates.md`, the `workloads_*` and `grouped_*` run sets with their notes and scripts, the rebuilt tables, and the submodule pointer at the round-3 merge. Then the packaging study, merged from `packaging-exploration` | Pushed: `origin/main` is at `1c06755`, the last commit of `packaging-exploration`. Later commits are on `main` only (step 1) |
| Raw logs of every run in rounds 1 and 2 | `logs/agents/` (git-ignored) | Only on this machine. Every run's output is also in the `results/runs/` sets |
| Raw logs of round 3 | `logs/workloads/` (with `_builds/` and the agent's `_tmp_strip/`), `logs/gg/`, `logs/equal_cores_wl/` and `logs/equal_cores_wl_pc/` (git-ignored) | The same |
| Raw logs kept in other worktrees until 2026-12-09 | Copied into `logs/` on 2026-12-09, at the paths the run-set READMEs give: `logs/experiments/`, `logs/figs/` and `logs/rerun/` (from `rerun`), `logs/equal_cores_pc/` and `logs/map_pcil/` (from `fig3-pc-interleaved`), and `logs/numa-memory/` (from `numa-memory`, 5.4 GB) | The same |
| Raw logs of the packaging study and of figure 1's link-off runs | Copied into `logs/` on 2026-12-09, when their worktrees were removed, at the paths the run-set READMEs give (they say "of the worktree that ran them"; the path is the same here). From `packaging-exploration`: `logs/pkg_presets/`, `logs/pkg_presets_pc/`, `logs/pkg_sweep/`, `logs/pkg_sweep_pc/` and `logs/pkg_checks/`, with the study's throwaway checks (`logs/pkg_gate/`, `logs/pkg_verify/`, `logs/pkg_analysis_trial/`, `logs/pkg_check.py`, `logs/pkg_sanity.py`, `logs/watch_set.sh`). From `fig1-pc-bias`: `logs/equal_cores_wl_nolink/` and `logs/equal_cores_wl_pc_nolink/`, the `*_nolink_*` labels of `equal_cores_wl` and `equal_cores_wl_pc`, with `logs/explore_cases.py` | The same |
| The Vortex staging folder of rounds 1 and 2 (the two landing patches, the acceptance goldens, each branch's run README) | `logs/agents/vortex-shared-staging.tar.gz` (git-ignored), archived on 2026-12-09 before its working tree was removed | Only on this machine. What it landed is in the project; the rest is mostly the pre-landing copies |

The merged branches were deleted on 2026-12-09, after `chiplet` was pushed. Every tip is in Vortex `chiplet` or the project's `main`:
- Vortex: `cs254a/link-fixes` (`1e27fdd`), `cs254a/d2-rebalance` (`7f84a34`), `cs254a/d1-kernel-boundary` (`a137de4`), `cs254a/map-table` (`3375070`), `cs254a/sgemm-layers` (`6e19c97`), `cs254a/grouped-gemm` (`50681aa`, round 3), the integration branches `cs254a/chiplet-d1d2` (`d28784c`, round 1) and `cs254a/chiplet-r2` (`0ae5a8b`), and `chiplet-numa` (`5c0e100`).
- Project: `packaging-exploration` (`1c06755`), `fig3-pc-interleaved` (`df13eaa`) and the `worktree-*` branches of the removed trees.

Steps:

1. **Push the project's later commits.** `git log --oneline origin/main..main` lists them; on 2026-12-09 they were the coordinator-stealing and dispatch-balance figures, the packaging summary figures S1 and S2, and this update. Vortex has nothing to push: `chiplet` equals `origin/chiplet`. When both have commits, push Vortex first, then the project, as the README says:
   ```bash
   git -C vortex push origin chiplet
   git push origin main
   ```
2. **Rebuild before the next simulation.** `VX_config.toml` changed, so run `./container.sh vortex` before using `vortex/build`. (The main checkout's build was already older than the config before this round.)
3. **The working trees were removed on 2026-12-09,** each after its branch was found merged and its raw logs were copied to `logs/` (table above). In Vortex: `d1-d2-quirks`, where rounds 1 and 2 were built, with its six nested trees and staging folder, and `rerun-vortex`. In the project: `numa-memory`, `rerun`, round 3's trees (`workload-candidates`, `audit-workload-candidates` and the two `agent-*` trees, one holding the `vortex-gg/` clone), `fig1-geomean`, `fig1-pc-bias`, `fig3-pc-interleaved`, `fig3-pc-slow-links`, `headline-figures`, `packaging-exploration` and `packaging-summary-figures`. About 42 GB went with them, mostly build directories and log copies. `.claude/worktrees/dispatch-balance-figure` was left because a session was still running in it. Its branch is merged, so once that session ends, remove it with `git worktree remove .claude/worktrees/dispatch-balance-figure` and `git branch -d worktree-dispatch-balance-figure`.

About the pushed work:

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

### Round 3

- [ ] **The shipped-workload sizes:** `pathfinder -n64`, `nw -n 256`, `lud -s 64`, `guassian -q -s 32`, `sgemm2 -n 64 -t 4` (the same grid as `sgemm_chain -n64`) and `sgemm_tcu` at its default. They were chosen for launch count and run time (`workload_candidates.md` §3); every run takes 3–29 s.
- [ ] **The `grouped_gemm` defaults and grid order:**
  - The defaults are 16 experts in groups of 4, 16 N-tiles, 64 tokens, top-2 routing and Zipf shift 2.
  - The grid order is G × NT × E/G. It was chosen so that both static rules misplace the hot experts; on the usual expert-major grid, interleaved dispatch balances the kernel.
  - The stale table is built from the next seed's loads (1←2, 2←3, 3←1). `grouped_gemm_discussion.md` §2.

### From the first round, still open

- [ ] **Instruction fetches are local on every chiplet by default** (`VX_CFG_MEM_CODE_LOCAL=1`). `chiplet_memory_discussion.md` §3.8.
- [ ] **First-touch ties are broken by a hash of the page,** and instruction fetches do not place pages.
- [ ] **First touch still puts all of matrix B on one chiplet;** the docs call this likely, not proven, until the chiplets are started out of lockstep (§5 below). The tiled `sgemm2` gives the same page counts, remote reads and link bytes as `sgemm_chain`'s first launch, to the byte (`workloads_char_discussion.md` §8).
- [ ] **"Central dispatch wins at 2×4" is weak:** under interleaved pages it is level with interleaved dispatch and 4–7% ahead of contiguous; under first touch it is behind.
- [ ] **The headline for central dispatch carries a noise term:** about 1–2% behind contiguous and 5–9% behind interleaved under hub memory, with one run at 5% and 11% (`chiplet_memory_discussion.md` §4.6).

## 3. Decisions waiting

D1 to D9 in [engineering_decisions.md](engineering_decisions.md) are all still marked Proposed. D1 and D2 are now built and measured, so they can be accepted or rejected on numbers. The ones that block other work:

- [ ] **D9: which memory organization is the main one.** Recommendation: report both, keep hub memory as the main configuration, and state the hop count with every per-chiplet result. Figure 1's per-chiplet lead (0.2–4.2 points on the mean) should not decide it: it comes from three write-bound workloads and is inflated by two link shortcuts (§4, `headline_figures/README.md` figure 1).
- [ ] **D4: which static split is the main baseline.** Interleaved is the faster dispatch at 4 chiplets under every memory model. Contiguous sends the fewest reads across the link and is MCM-GPU's choice.
- [ ] **D1: accept the per-kernel boundary model,** and decide whether the host round trip is a fair baseline or only a sensitivity point. It is the only setting where the boundary matters.
- [ ] **D2: accept mode 3 as the coordinator policy for claim 3,** with its base split and pool size. With one slow chiplet, mode 3 on the interleaved base with pool 25 beats every fixed-rule split and stock central dispatch at all three timing points (`rebalance_discussion.md` §4.6), but a weighted table run by the local view matches or beats it (D10). Under first touch, mode 3 with a weighted table as its base is the fastest configuration measured.
- [ ] **D10: whether the local view gets a compiled split** (a weighted or profile-guided table, mode 4). It decides whether the slow-chiplet result counts for the coordinator. Recommendation: report both.
- [ ] **How remote memory accesses are routed:** through the hub (2 crossings) or over direct chiplet-to-chiplet links (1). It decides whether per-chiplet memory beats hub memory. Worth asking the instructor.
- [ ] **Packaging: is link latency carried over in nanoseconds or in clock cycles?** The presets convert nanoseconds (organic 30 ns is 12 cycles). Carried over in cycles, MCM-GPU's organic link is 32 cycles, and organic's cost with hub memory goes from about 6% to about 18%. It moves the organic result more than anything else measured. Worth asking the instructor (`packaging_exploration_plan.md` §4 question 2).
- [ ] **Packaging: what to call the current link.** The sources put it in the organic class: MCM-GPU's organic bandwidth, and a latency (52.5 ns) above every organic figure found (20–32 ns). Figure 1 and the report either relabel it or move to a preset (plan §4 question 1).
- [ ] **Packaging: the other open questions of the plan's §4:** one preset for bridge and interposer, the hop count per technology (worth 2–3 points on organic with per-chiplet memory), what to compare link energy with, and whether the cost-by-technology figure becomes a fourth headline figure.
- [ ] **How writes are charged on the link:** full block or real bytes. Both are now measured; they change claim 2's control share by about 1.5× (§6). The timing charges the full block, and that is what makes `nw`, `lud` and `guassian` link-bound (8–22 writes per read, each carrying 4–8 B); it widens figure 1's per-chiplet lead.

## 4. Simulator changes not made

Done this round, and removed from this list: the link settings' meanings, real write bytes, a per-chiplet (slow-chiplet) link setting, the balanced contiguous split, and decimal output after programs that leave `std::cout` in hex.

- [ ] **Dispatch-table sections follow a count of every launch,** including launches with no grid, so an unexpected launch shifts every later section by one. The `grid` line turns that into an error; a hand-written table without it is accepted. Table errors end the process from inside the simulator.
- [ ] **In mode 4 a launch with nothing to issue prints the previous launch's `entries` and `pinned`.**
- [ ] **The table's bytes are not charged to the control link** (about 1 KB per kernel at 256 groups); `claim2_control_share.py --table-entry-bytes` can add them to claim 2.
- [ ] **Mode 3 steals on admission credits.** At 4×8 it recovers little of the column-varying kernel's imbalance (19.4% behind contiguous). A likely reason, not traced: each core is committed about four CTAs ahead. Stealing on D1's completion messages would test it. On `grouped_gemm` a pool of 100% gave the same cycles as 25% at 4 of 6 points, for the same reason (`grouped_gemm_discussion.md` §5.3).
- [ ] **Mode 3's pool is the last quarter of each share in walk order,** so on unequal CTAs it sheds whatever the base put last. On `grouped_gemm` seed 1 the interleaved base's pool held only the lightest expert's tiles, and mode 3 was 18.1% slower than the best static split (`grouped_gemm_discussion.md` §5.3).
- [ ] **`sgemm_layers` and `sgemm_irregular` parse their numbers with `atoi`:** a negative `-m` gives a huge buffer, and `-d 64,0` passes with an empty last layer.

- [ ] **The coordinator pays 1 cycle per kernel more than its boundary formula (2 at control latency 1),** at most 6 cycles per chain, because a run cannot end before the KMU has taken the last completion. `kernel_boundary_discussion.md` §5.
- [ ] **The kernel boundary is not modelled on the `Processor::cycle()` driver path** (gem5/SST), for warps spawned with `wspawn`, for contention between barrier messages, or for the descriptor's own latency.
- [ ] **Central dispatch does not print CTAs per chiplet.** With a slow chiplet they had to be inferred from write counts. Mode 3 prints them; mode 0 could too.
- [ ] **A slow compute chiplet is not modelled.** SimX has one clock and one core count per cluster.
- [ ] **Local accesses under per-chiplet memory are not timed exactly like hub memory** when the cache pushes back (under 0.1%; `chiplet_memory_discussion.md` §5 item 2). Untested patch from the first review.
- [ ] **First touch starts its first kernel cold.** A sounder scheme is sketched in §5 item 7 of the same note.
- [ ] **Local code is a timing shortcut** (§5 item 10).
- [ ] **Remote paths are private to the requester.** Contention into a home chiplet, including a slow one, is not modelled. This is the shortcut that matters for figure 1: per-chiplet memory's lead there comes from write-bound workloads, and a remote write never contends on its home chiplet's link. A shared path into each home, then a rerun of `equal_cores_pc` and `equal_cores_wl_pc`, would give the fair comparison.
- [ ] **Each chiplet's memory has a full copy of the DRAM model** and an L3 with all the hub's banks. Low priority: with the link off it is worth at most 0.6 points on figure 1's mean (`nw` up to 3.2, every other workload under 0.8; labels `*_nolink_d2` of `equal_cores_wl{,_pc}`), so 1/C of the channels would change little. Two channels do not split four ways in any case.
- [ ] **Fence messages are counted as link reads** under per-chiplet memory.
- [ ] **Small hardening from the first review:** one fence in flight per port; global addresses for the external memory telemetry hook.
- [ ] **A local fetch can overtake an earlier remote request** (§5 item 11); two-line patch, untested.
- [ ] **A cache fill carries the fetch flag of the first miss only** (§5 item 12).
- [ ] **Vortex's own docs and CI catalog do not mention any of the project's settings,** including this round's (`VX_CFG_KERNEL_BOUNDARY`, `VX_CFG_LOCAL_BARRIER`, `VX_CFG_HOST_RTT`, `VX_CFG_REBALANCE_BASE`, `VX_CFG_REBALANCE_POOL`, `VX_CFG_SLOW_CHIPLET*`), and there is no test case for them.

## 5. Experiments not run

Done: the coordinator with a control link that costs something at 4×4 and 4×8 (claim 1), the slow-chiplet case, a static split weighted for it (mode 4), workloads beyond uniform square chains (`sgemm_layers`, `sgemm_irregular`), the monolithic reference and chiplet count at equal total cores (A1, set `equal_cores`), launch-buffer depth 1–8 (A2, `launch_depth`) and chain length 1–12 (A3, `chain_length`). Round 3: six shipped tests across modes 0–3 (`workloads_*`) and a grouped GEMM with unequal CTAs (`grouped_*`), and figure 1's equal-cores comparison for those workloads (`equal_cores_wl*`).

- [ ] **Packaging: the bandwidth sweeps ran at 4 × 4 and 2 × 8 only.** Not run: the bandwidth sweep at 4 × 2 and 2 × 4, where the organic link is narrowest (24 B/cycle per chiplet at 4 × 2), and the current link's latency with no bandwidth limit at those two builds.
- [ ] **Packaging: two shapes nobody traced.** Why per-chiplet memory leads hub memory on `nw`, `lud` and `guassian` even with no bandwidth limit, and why per-chiplet cost bends upward with latency while hub cost is close to linear (`packaging_exploration_discussion.md` §4).
- [ ] **Packaging: stage D of the plan,** figure 3's first-touch case under each preset, to test whether the coordinator's gain from unequal chiplets shrinks as the link gets faster.
- [ ] **Packaging: two papers not read** (paywalled; the library's access would open them): Nassif et al., ISSCC 2022, for the latency of a Sapphire Rapids tile crossing, and Naffziger et al., ISCA 2021, for AMD's die-to-die link energy and latency. They would firm up the 2.5D latency, which rests on specification targets.
- [ ] **Claim 2 as a table over a proper sweep.** `scripts/claim2_control_share.py` computes it from `CTRLLINK` and `DATALINK`. It has been run on the integration runs, and on the round-3 workloads at 4×4 (`workloads_char_discussion.md` §5). `guassian` is the worst case: under central dispatch control is 19.0% / 6.3% / 4.1% of link bytes for formats (a) / (b) / (c) with full-block writes, and 49.5% / 21.9% / 15.1% with real write bytes.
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
- [ ] **A kernel whose imbalance a structure-aware table cannot predict.** The grouped GEMM is built (`grouped_gemm`), but a table that knows only its structure (chiplet = N-tile mod 4) balances its chiplets without the loads (`grouped_gemm_discussion.md` §5.4). A test that defeats such a table needs CTAs whose work differs within a group, or groups with fewer CTAs than chiplets.
- [ ] **`grouped_gemm` follow-ups:**
  - the 4×8 timing check;
  - mode 3 on the oracle and N-tile tables;
  - a heaviest-first issue order without loads;
  - stealing on completions, measured on this kernel;
  - the kernel boundary, per-chiplet memory and a slow chiplet;
  - a second launch.
- [ ] **The round-3 workloads beyond what was run:**
  - the host round trip on the many-launch workloads (only its formula estimate exists);
  - placement traced at 4×8;
  - per-chiplet memory beyond 4×4 first touch for `nw` and `lud`;
  - a larger `guassian`, or more cores per chiplet, to find where the central issue rate binds;
  - why packing small grids onto chiplet 0 slows `nw` and `lud` (per-port link counters);
  - `spmv`, `opencl/bfs`, `sgemv` and `softmax`.
- [ ] **Two causes not traced on the new workloads:** why contiguous dispatch is 9.7–21% slower than interleaved on the `sgemm_layers` chains (it is close on `sgemm_chain`), and mode 3's weak rebalance at 4×8 on the column-varying kernel.

## 6. Report

- [ ] **There is no report draft in the repository.**
- [ ] **Figures exist for every result so far:** figures 1–12 for the earlier rounds and 13–23 for this session's (`results/figures/README.md`). `scripts/plot_results.py --check` compares the plotted values with the notes. A1–A3 have no note of their own yet; their tables are in `results/runs/<set>/notes/tables.md`. The round-3 sets have notes but no figures yet.
- [ ] **What each claim can say today:**
  - **Claim 1 (control is cheap to send):** supported at 2×2, 4×4 and 4×8. With a launch buffer of 2, control latency up to 64 cycles does not slow central dispatch at 4×4 or 4×8 beyond its timing noise (`engineering_decisions.md` D7). A2: control latency 16 gives the same cycle count as latency 1 at every buffer depth from 1 to 8.
    - Round 3: on `pathfinder`, `nw`, `lud` and `guassian` (63, 31, 46 and 62 launches; 32,736 CTAs for `guassian`), latency 16 is never slower than latency 1 for central dispatch.
    - The central KMU's one CTA per cycle has 9–14 times headroom even on `guassian`'s idlest launch.
    - The kernel boundary shows only on short kernels: the hub barrier's 33 cycles per kernel are 3.3% of `pathfinder`, and at most 0.45% of `nw`, `lud` and `guassian` (`workloads_char_discussion.md` §4, §5).
  - **Claim 2 (control traffic is small):** measured. At 4×4, central dispatch, control latency 16, control is 8.8% / 2.7% / 1.8% of link bytes for message formats (a) / (b) / (c) with writes charged a full block, and 13.4% / 4.3% / 2.8% with writes charged their real bytes. Every write carries 8 B of data against 64 B charged (D3). Over the round-3 workloads at 4×4 the share ranges widely:
    - under 2% on `nw` and `lud`;
    - 7–12% on `pathfinder` under every mode, because it moves almost no data;
    - on `guassian` under central dispatch, 19.0% (format a) and 4.1% (format c), or 49.5% and 15.1% with real write bytes.
  - **Claim 3 (a global view beats local views):** under hub memory with identical chiplets the stock coordinator is the slowest dispatch at every point measured (with one slow chiplet it beats contiguous, and at 84 cycles it is the best of modes 0, 1 and 2). The kernel boundary does not change that under a fair barrier; only a 5 µs host round trip puts the coordinator ahead of contiguous, and interleaved stays ahead of it. Mode 3 (D2) never beats the best static split under first touch alone: the one fast chiplet's 14% lead is below the 16% that stealing needs. **With one slow chiplet it does.** Mode 3 on the interleaved base with pool 25 beats the best of modes 0, 1 and 2 by 1.5–3.0% with chiplet 3 at 42 cycles per crossing (4×4), by 14–16% at 84 cycles (10.9–16.7% at 4×8), by 3.1–4.1% with chiplet 3 at 4 B/cycle, and by about 11.5% with first touch plus a slow chiplet, at data-link latency 20, 21 and 22 alike. At 4×8 with chiplet 3 at 42 nothing is stolen and it ties: there the fast chiplets take 0.895 of the slow chiplet's time per CTA, and taking one CTA off each slow core pays only below 8/9 = 0.889. That beats every fixed-rule local view, **but not a compiled one:** a weighted-interleaved table run by the local view matches or beats mode 3 at every slow-chiplet point (0.4–6.1% faster; a tie at 4×8 with chiplet 3 at 42), so with a known slow chiplet the gain is the split, not run-time adaptivity. Where the imbalance depends on run-time state, adaptivity helps: under first touch, mode 3 with a weighted table as its base is the fastest configuration measured, though its lead over the next-best run is small (0.4–0.7% at 4×4). With per-chiplet memory and one slow link (`map_pc_slow`), the table still beats mode 3 alone with pages interleaved (8.5% against 7.6% at 42 cycles, 21.6% against 15.8% at 84), but mode 3 with the table as its base adds 1.5–2.9 points to it, which it does not with hub memory; with first touch and chiplet 3 at 84 cycles the table alone is fastest (29.0% against 27.9%), and at 4 B/cycle mode 3 alone beats it (5.8% against 4.0%). Headline figure 3 now has the same four link cases under all three memory models. On the new workloads, uniform-width chains do not separate mode 3 from interleaved dispatch. On the triangular kernel each fixed rule loses on one orientation (contiguous by 47–49% on row-varying work, interleaved by 16.5–24% on column-varying work), and mode 3 recovers most of the column loss at 4×4 but little at 4×8 (D2, D10). A1: with the data link off, splitting a 1×8 or 1×16 GPU into chiplets costs −0.6% to +2.4%; with it on, interleaved and mode 3 lose 3.2–5.6% and central dispatch 6.5–15%. Over 7 workloads whose CTAs do equal work (headline figure 1, sets `equal_cores_wl` and `equal_cores_wl_pc`), the geometric mean is 8.9–11.8% for the interleaved split with hub memory and 6.9–9.5% with per-chiplet memory (an upper bound on per-chiplet memory's lead: §4, remote paths); `sgemm_chain` is one of the cheapest. With the link off the mean is −1.8% to −0.3% under either memory model. A2: a launch buffer of depth 8 brings central dispatch at 4×8 within 0.8% of interleaved (84,120 cycles, against 92,441 at the default depth 2).
    - **Round 3, small uniform grids:** stock central dispatch packs grids of up to 4 CTAs onto chiplet 0, and that decides its rank. It wins `pathfinder` under hub memory (by 1.8–1.9%) and `nw` under first touch (by 1.1%), and loses `nw`, `lud` and `sgemm2` under hub memory (by 0.7–3.1%) (`workloads_char_discussion.md` §6, §7).
    - **Round 3, `grouped_gemm`,** whose unequal CTAs both static rules misplace:
      - Stock central dispatch beats the best static split by 12.2–18.1% at 4×4. At 4×8 it is level with it for one seed and up to 15.3% ahead for the others.
      - Mode 3 on a stale table beats that table by 3.7–10.6% at 4×4, at all three timing points.
      - No earlier workload showed either.
    - **But a compiled table still beats every coordinator.** A table from the right loads (the oracle) is fastest at 5 of 6 points. A table that knows only the kernel's structure balances its chiplets too. So the static rules lose there because of the grid order, not because the loads are unknown (`grouped_gemm_discussion.md` §5, §7).

## 7. Loose ends in the docs

- [ ] **Figure 1's README, and §3 and §4 above, say `nw`, `lud` and `guassian` are bound by the link's write bandwidth,** and use that to explain per-chiplet memory's lead on them. The packaging sweep does not support it at 4 × 4 and 2 × 8: with the current link's latency and no bandwidth limit they are only 0.2–1.5 points faster, and per-chiplet memory's lead is still there (`packaging_exploration_discussion.md` §4.2). The README's wording has not been changed; it belongs to the figure 1 work.
- [ ] **Proposal v2 §5 still says caches must stay warm across kernels** (line 106). D1 now keeps the reset, as MCM-GPU does.
- [ ] **The Chung et al. paper** in the proposal's references looks aimed at the matrix-B problem. Nobody has read it for this project.
- [ ] **Questions for the instructor** collected in the decisions file: which static baseline is fair, whether D1 is core scope (and whether a host round trip is a fair local-view baseline), link figures per packaging technology, per-core bandwidth scaling, and how remote memory accesses should route.

## Where to find things

| Thing | Place |
|---|---|
| This round's notes | `docs/kernel_boundary_discussion.md` (D1), `docs/rebalance_discussion.md` (D2 and the contiguous split), `docs/link_settings_discussion.md` (link meanings, real write bytes, slow chiplet), `docs/mapping_table_discussion.md` (table-driven dispatch and the weighted-split study), `docs/sgemm_layers_discussion.md` (the new workloads) |
| Dispatch tables | `scripts/map/mapper.py` writes them (format and policies in `scripts/map/README.md`); run with `VORTEX_DISPATCH_TABLE=<file>` and `-DVX_CFG_CHIPLET_DISPATCH=4`, or mode 3 with `-DVX_CFG_REBALANCE_BASE=2` |
| The new workloads | `vortex/tests/regression/sgemm_layers` (`-m`, `-d`, `-p`) and `sgemm_irregular` (`-n`, `-o`); their sweeps run with `scripts/run_spec.sh` and `scripts/specs/layers_*_spec.txt` |
| Round 3's notes | `docs/workload_candidates.md` (which shipped tests are worth running, audited), `docs/workloads_char_discussion.md` (six of them across the modes), `docs/grouped_gemm_discussion.md` (the grouped GEMM) |
| The grouped GEMM | `vortex/tests/regression/grouped_gemm` (`-r` seed, `-g` group order; the rest in its note's §2); the gate `scripts/grouped_gemm_gate.py`; tables `scripts/map/grouped_table.py`; specs `scripts/specs/grouped_*` and `workloads_*` |
| The memory study write-up | `docs/chiplet_memory_discussion.md` |
| The packaging study | `docs/packaging_exploration_plan.md` (the presets, every source, the plan), `docs/packaging_exploration_discussion.md` (results); run sets `pkg_presets`, `pkg_presets_pc`, `pkg_sweep`, `pkg_sweep_pc`, `pkg_checks`; specs from `results/runs/pkg_presets/tools/gen_specs.py`; figures and tables from `scripts/plot_packaging.py` |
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
