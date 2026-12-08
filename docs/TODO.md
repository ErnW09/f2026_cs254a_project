# To do

Written 2026-12-08 from the state of the repository, after the per-chiplet memory work. It lists what is waiting, in the order things depend on each other. It sets no schedule.

Paths are relative to the project folder. `WT` is the working tree where the recent work was done: `.claude/worktrees/numa-memory`.

## 1. Land the work

Everything below is committed, but only on side branches, and nothing is pushed.

| What | Where | State |
|---|---|---|
| Simulator: the per-chiplet memory model (`c0e8a1c`), the first-touch tie-break (`848486e`) and local instruction fetch (`5c0e100`) | Vortex branch `chiplet-numa`, three commits on top of `chiplet` (`e1f7fe9`) | In the `vortex/` repository as a local branch, and in `WT/vortex`. Not pushed |
| Docs, sweep tooling, results, preserved run outputs, figures, this file | Project branch `worktree-numa-memory`, every commit after `6c707fd` | Checked out in `WT`. Not merged into `main`. Not pushed |
| Three doc edits that remove dates (`c2_stock_discussion.md`, `checkin.md`, the v2 proposal) | Uncommitted in the main checkout | Not touched by this work |

Steps:

1. **Commit or discard the three pending doc edits on `main`.** The merge below does not touch those files, but a clean tree avoids surprises.
2. **Review the branch.** `git diff main..worktree-numa-memory --stat`, and `git -C vortex log --oneline chiplet..chiplet-numa`.
3. **Move the simulator change onto `chiplet`.** The README says all simulator changes live there. `chiplet-numa` is `chiplet` plus three commits, so this is a fast-forward:
   ```bash
   git -C vortex switch chiplet && git -C vortex merge --ff-only chiplet-numa
   ```
4. **Merge the project branch.** `git merge worktree-numa-memory`. It records Vortex commit `5c0e100`.
5. **Push Vortex first, then the project,** as the README says:
   ```bash
   git -C vortex push origin chiplet
   git push origin main
   ```
6. **Rebuild after switching.** `VX_config.toml` changed, so run `./container.sh vortex` before the next simulation in `vortex/build`.
7. **Remove the working tree when you no longer need its raw logs.** `git worktree remove .claude/worktrees/numa-memory`. Its `logs/` folder holds several gigabytes of raw logs and debug traces that exist nowhere else, and three build directories. Every run's output is already in git under `results/runs/`; only the debug traces would be lost.

Two things to know before pushing:

- **The Vortex commits are authored as `cs254a <noreply@example.com>`,** like the existing commits on `chiplet`, so that no personal address goes into the public fork. Amend the author if you want it otherwise.
- **The `tools` folders under `results/runs/numa`, `verify` and `tiefix` contain absolute paths** from this machine. They are kept as a record of how the runs were made, not as portable scripts.

## 2. Choices made without you, to confirm or undo

These were made to get usable first-touch results. Each is one setting or one rename, and `chiplet_memory_discussion.md` §3.8 has the numbers behind them.

- [ ] **Instruction fetches are local on every chiplet by default** (`VX_CFG_MEM_CODE_LOCAL=1`). Before, three of four chiplets fetched code across the link at the start of every kernel. `-DVX_CFG_MEM_CODE_LOCAL=0` restores that. It changes every per-chiplet result, so the first sweep is kept as `chiplet_memory_v1` and the docs and figures use the new one.
- [ ] **First-touch ties are broken by a hash of the page,** and instruction fetches do not place pages. The fix you asked for. On its own it changed nothing at 4 chiplets; the code fetch above was the real cause.
- [ ] **First touch still puts all of matrix B on one chiplet, and the docs now say that this is likely a property of first touch on shared data, not proven.** Which chiplet wins comes from a one-cycle ordering detail of the local-code shortcut. The second review would not quote the result at all until the chiplets have been started out of lockstep; that experiment is in §5 below.
- [ ] **The claim "central dispatch wins at 2×4" got weaker.** Under interleaved pages it is level with interleaved dispatch and 4–7% ahead of contiguous; under first touch it is behind. Decide how much of it to use.
- [ ] **The earlier headline has a noise term now.** A one-cycle change in link latency moves central dispatch by up to 3.6%. Under hub memory it is still the slowest everywhere, but "1–5% behind contiguous, 5–11% behind interleaved" takes its upper ends from one run; at the neighbouring settings it is 0.9–2.1% and 5.0–9.3% (`chiplet_memory_discussion.md` §4.6, and a dated note in `c2_mode2_link_discussion.md` §4.4). Restate the headline before it goes into the report.

## 3. Decisions waiting

D1 to D9 in [engineering_decisions.md](engineering_decisions.md) are all still marked Proposed. The ones that block other work:

- [ ] **D9: which memory organization is the main one.** Recommendation: report both, keep hub memory as the main configuration, and state the hop count with every per-chiplet result.
- [ ] **D4: which static split is the main baseline.** Interleaved is the faster dispatch at 4 chiplets under every memory model. Contiguous sends the fewest reads across the link and is MCM-GPU's choice.
- [ ] **D1: the gap between kernels.** Build completion messages, or report the gap as a scope limit. MCM-GPU also flushes caches at kernel boundaries, which supports keeping the reset.
- [ ] **D2: the "chunk, then rebalance" policy.** Not built. Stock dispatch and contiguous dispatch already bracket it.
- [ ] **How remote memory accesses are routed:** through the hub (2 crossings) or over direct chiplet-to-chiplet links (1). It decides whether per-chiplet memory beats hub memory. Worth asking the instructor.
- [ ] **How writes are charged on the link:** real bytes or a full block. It changes claim 2's control-to-data ratio by about 2× (`c2_mode2_link_discussion.md` §5).

## 4. Simulator changes not made

None of these is started. The first four are from before the memory work; the main checkout's simulator files are unchanged since then.

- [ ] **Make the link settings mean what they say.** A built link adds the latency setting plus 1, and the bandwidth setting is per lane, not per chiplet (`sim/simx/bw_link.h`, and the link creation in `sim/simx/processor.cpp`). The comments at `bw_link.h:49-50` and `VX_config.toml:395-396` are wrong as written. Every link run needs redoing afterwards.
- [ ] **Balance the contiguous split.** `sim/simx/kmu/kmu.cpp:194` rounds the chunk up, so 9 CTAs on 4 chiplets split 3,3,3,0. D4 describes 2,2,2,3.
- [ ] **Count real bytes for writes** next to the full-block charge, so one run reports both.
- [ ] **A per-chiplet link setting,** for the slow-chiplet experiment. There is none.
- [ ] **Local accesses under per-chiplet memory are not timed exactly like hub memory** when the cache pushes back (under 0.1%, seen only in a memory stress test). The first review proposed a patch; it is untested (`chiplet_memory_discussion.md` §5 item 2).
- [ ] **First touch starts its first kernel cold.** The first review sketched a sounder scheme: a provisional home, then a counted move on first touch (§5 item 7).
- [ ] **Local code is a timing shortcut.** All chiplets' fetches are served by one partition's cache, one per cycle, which is where the one-cycle stagger comes from; and a line one chiplet fetched is already cached for the others (§5 item 10). A real copy per chiplet would remove both. The second review found no simple way to build it.
- [ ] **Each chiplet's memory has a full copy of the DRAM model.** Give each partition 1/C of the channels for a like-for-like comparison with hub memory, or keep stating the bias.
- [ ] **Remote paths are private to the requester.** There is no shared link into a home chiplet, so contention there is not modeled.
- [ ] **Fence messages are counted as link reads** under per-chiplet memory. It matters only for programs that fence often.
- [ ] **Small hardening from the first review:** assert one fence in flight per port; pass global addresses to the external memory telemetry hook.
- [ ] **A local fetch can overtake an earlier remote request** from the same port to the same partition. It matters only if a chiplet writes code. The second review gives a two-line patch, untested (§5 item 11).
- [ ] **A cache fill carries the fetch flag of the first miss only,** so a data read sharing a 64 B block with code can ride the local path for free. Among the tests only `printf` has such a block (§5 item 12).
- [ ] **Some programs leave the output in hexadecimal,** so their `LAUNCH` and `DATALINK` lines print in hex (demo, printf, io_addr, fence, mstress). This predates the memory work. The tables leave those fields empty.
- [ ] **Vortex's own docs and CI catalog do not mention the new settings.** The first review classed the change as needing them.

## 5. Experiments not run

- [ ] **The coordinator with a control link that costs something, at the multi-core design points.** Every run at 4 or 8 cores per chiplet uses control latency 1. The only control-link sweep is 2×2 with single-launch `sgemm` and no data link. A few runs at 4×8 with `VX_CFG_KMU_LINK_LATENCY` of 16 and 64 would make the coordinator rows real.
- [ ] **The monolithic reference at equal cores** (1×8, 1×16) on `sgemm_chain`. No table has that row. A 1×16 build has 2 ports to the L3 and a 4×4 build has 8.
- [ ] **The slow-chiplet case.** Per-chiplet memory already produces chiplets of unequal speed. A deliberate slow link is still untested.
- [ ] **More timing points for central dispatch.** Three latency settings (19, 20, 21) show it moving by up to 3.6%. A wider set, and the same check under first touch and at 128×128, would turn "about ±2%" into a measured spread. Spec to extend: `scripts/specs/central_sensitivity.txt`.
- [ ] **A start-skew check for first touch.** Start the chiplets a few cycles apart, in different orders, and see whether B always follows the chiplet that starts first. It would replace the one-cycle ordering detail with a stated cause.
- [ ] **Placement at a finer grain.** At 4 KB pages the 64×64 chain touches 16 pages. `-DVX_CFG_MEM_PAGE_SIZE=256` at 64×64 gives 64 pages per matrix without changing the cache regime.
- [ ] **The rest of 256×256.** Contiguous dispatch is run for all three memory models. Missing: central and interleaved dispatch, and 1 hop. About 5.5 minutes per run; use `--timeout=900`.
- [ ] **Claim 2 as a table.** Control bytes against data bytes per kernel, for both write-charging rules and the D3 message formats. The link byte counters are in `results/datalink.csv`; control bytes are still computed by hand.
- [ ] **More than 4 chiplets,** and the cache-size split between the chiplet-side and memory-side caches (MCM-GPU's L1.5 experiment). Both are config only.

## 6. Report

- [ ] **There is no report draft in the repository.**
- [ ] **Figures exist** in `results/figures/`, with what each shows in `results/figures/README.md`. `scripts/plot_results.py` regenerates them from the CSVs in `results/`; it runs inside the container, which has matplotlib.
- [ ] **What each claim can say today:**
  - Claim 1 (control is cheap to send): supported at 2×2 only; see the first item of §5.
  - Claim 2 (control traffic is small): depends on the write-charging decision.
  - Claim 3 (a global view beats local views): under hub memory the stock coordinator is the slowest dispatch at every point measured, about 1–2% behind contiguous and 5–9% behind interleaved, with one run at 5% and 11%. Under per-chiplet memory it draws level with the best static split only at 2×4 with interleaved pages. Nothing measured so far shows the coordinator winning at 4 chiplets.

## 7. Loose ends in the docs

- [ ] **Proposal v2 §5 still says caches must stay warm across kernels** (line 106). D1 explains why they cannot simply do so.
- [ ] **`c2_stock_discussion.md` §4.4 item 4** says memory is uniform. That is true for hub memory only; add a pointer to `chiplet_memory_discussion.md`. It was left alone because the file has pending edits on `main`.
- [ ] **The Chung et al. paper in the proposal's references** ("Making locality-aware GEMM compatible with page-granularity placement on chiplet GPUs") looks aimed at the matrix-B problem (`chiplet_memory_discussion.md` §6). Nobody has read it for this project.
- [ ] **Questions for the instructor** collected in the decisions file: which static baseline is fair, whether D1 is core scope, link figures per packaging technology, per-core bandwidth scaling, and how remote memory accesses should route.

## Where to find things

| Thing | Place |
|---|---|
| The memory study write-up | `docs/chiplet_memory_discussion.md` |
| Every run so far, one row each | `results/all_runs.csv` (columns explained in `scripts/tabulate_runs.py`) |
| Each run's own output | `results/runs/<set>/<label>.txt`, indexed in `results/runs/README.md` |
| Per-core, per-chiplet and per-link tables | `results/per_core.csv`, `results/memhome.csv`, `results/datalink.csv` |
| Running a sweep | `scripts/sgemm_sweep.sh --app=sgemm_chain <spec> <out.csv>`; specs in `scripts/specs/` |
| Turning new logs into tables | `scripts/strip_log.py --dir <log folder> results/runs/<set>`, then `scripts/tabulate_runs.py` |
| Figures | `results/figures/`, regenerated by `scripts/plot_results.py` |
