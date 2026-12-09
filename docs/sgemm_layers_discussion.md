# GEMM chains of changing shape, and a kernel with unequal CTAs

Draft notes from adding two workloads and making a first characterization of them, 2026-12-08. Vortex at `6e19c97` (branch `cs254a/sgemm-layers`, one commit of tests on top of the integration build `d28784c`: D1, mode 3, the link fixes and the review fixes). No simulator code changed. Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`. Companion to [kernel_boundary_discussion.md](kernel_boundary_discussion.md), [c2_mode1_discussion.md](c2_mode1_discussion.md) and the D2 note on mode 3.

**Data-link settings.** All runs use the new meaning of the link settings: "link on" is `-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64`, 21 cycles per crossing and 64 B/cycle per chiplet in each direction. That is the hardware the older notes call 20 / 32. Total L2 is 1 MB (`-DVX_CFG_L2_SIZE=262144` at 4 chiplets). Mode 3 is always run with the interleaved base and a 25% pool (`-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25`).

## Summary

- **Two tests exist.** `sgemm_layers` chains GEMMs whose shapes change from layer to layer, like an MLP or a decode step. `sgemm_irregular` is one triangular GEMM whose CTAs do unequal work, by output row or by output column (§2).
- **Both pass everywhere they were run.** That covers 368 runs: 1×1, 2×1, 2×4, 4×4 and 4×8; dispatch 0 to 3; the kernel boundary on and off; per-chiplet memory with first touch; a slow chiplet. Sizes that are not a multiple of the 4×4 block are refused (§3).
- **On the uniform layered chains, interleaved dispatch and mode 3 are fastest and tie.** For M = 32 and M = 8, central dispatch is 6–15% slower (0.6% for M = 8 at 4×8) and contiguous dispatch 9.7–20.8% slower, at 4×4 and 4×8. Mode 3 gave each chiplet the same CTA count as interleaved dispatch on these grids. Unlike in `sgemm_chain`, contiguous dispatch is behind central dispatch here; the cause was not traced (§4.1).
- **At M = 4 the modes are within 2%.** With 16 to 64 CTAs per kernel every mode gives each core at most 4 CTAs. Interleaved dispatch and mode 3 lead at data-link latency 20, 21 and 22 (§4.1, §4.5).
- **The irregular kernel separates the static splits as designed.** When work grows by row, contiguous dispatch is 47–49% slower than the fastest mode (43–45% slower than central dispatch). When it grows by column, interleaved dispatch is 16.5–24% slower than contiguous (§4.2).
- **Mode 3 recovers most of the column imbalance at 4×4 and little of it at 4×8.** It is 1.5% behind contiguous at 4×4 and 19% behind at 4×8, against interleaved's 16.5% and 24% (§4.2).
- **Wave quantization appears in the narrow layers.** A layer with 16 CTAs runs one CTA per core on 4×4 and leaves half the cores idle on 4×8, so it takes the same 15,600–19,700 cycles on both. At 4×8 those layers leave the M = 4 decode chain about 33% idle and the mixed chain 10–12% idle (§4.3).
- **Per-kernel fixed costs matter only for the host round trip.** At control latency 16 the hub barrier adds at most 0.11% to any chain and the coordinator's boundary at most 0.05%. A 2000-cycle host round trip adds 1.6–11.7%, the most in the decode and mixed chains at 4×8, whose kernels are the shortest. With it, the best local view falls behind central dispatch in 8 of the 12 cases (§4.4).
- **With a slow chiplet, mode 3 beats interleaved dispatch on the uniform chains.** It is 0.4–2.4% ahead for M = 32 and M = 8 at every link latency tried. That is the one place on uniform work where rebalancing pays (§4.6).

## 1. Why these workloads

Square chains of one shape (`sgemm_chain`) leave three things out:

- **Different shapes change per-kernel fixed costs.** A kernel's boundary cost (`kernel_boundary_discussion.md`) is fixed, so it is a larger share of a short kernel.
- **Different shapes change wave quantization.** A layer can have fewer CTAs than the machine has cores.
- **Different shapes change locality.** In X(i+1) = X(i) × W(i), an output row band depends only on the same input row band. With large M a contiguous row split needs nothing from another chiplet's output. With decode-like M = 4–8 there are only 1–2 row tiles, the work splits by columns, and every layer needs every chiplet's output.

Shapes alone do not separate static from dynamic dispatch. With a barrier between kernels each kernel is uniform, and a static split loses no waves on uniform work (`c2_mode1_discussion.md` §4.3, §6). Claim 3 needs a kernel whose CTAs do unequal work within one launch, which is where MCM-GPU's static split lost. `sgemm_irregular` is that kernel.

## 2. The tests

### 2.1 `sgemm_layers`

`tests/regression/sgemm_layers/`, built like `sgemm_chain` (same Makefile structure, same `vortex2` runtime calls, same CPU check with a relative tolerance of 1e-4).

- **The chain.** X(i+1) (M × d(i+1)) = X(i) (M × d(i)) × W(i) (d(i) × d(i+1)), for i = 0 … L−1. Each layer is one launch. Launch i+1 waits on launch i through an event, as in `sgemm_chain` (`main.cpp:217-219`).
- **Buffers.** Every layer has its own read-only weight buffer (`main.cpp:162`). Two activation buffers, each sized M × the largest dim, ping-pong (`main.cpp:159`). W(i) is scaled by 2/d(i), so values stay near 0.5 down the chain.
- **The kernel** takes M, K and N. One CTA computes one output tile of the block's size, and the grid is N/4 × M/4 with the default 4×4 block (4 threads × 4 warps fill a core). M must be a multiple of the block's y size and every dim of its x size. Anything else is refused before any launch, with a message naming the layer (`main.cpp:144`).
- **The check.** The final output is compared with a CPU reference that applies the same layers (`main.cpp:236`).
- **CLI.** `-m M`, `-d d0,d1,...,dL` (layer i maps d(i) → d(i+1)) and `-p mlp|decode|mixed`. A preset sets both M and the dims; `-m` or `-d` given as well override it. The default without options is M = 16, dims 16,32,16.

| Preset | M | Dims | CTAs per layer | Chosen because |
|---|---|---|---|---|
| `mlp` | 32 | 64,256,64,256,64 | 512 / 128 / 512 / 128 | Several row tiles (8), so a row split is possible. The suggested M = 64 took 36 s per run at 4×4 (865,000 cycles); M = 32 takes 14 s |
| `decode` | 8 | 64,256,64,256,64 | 128 / 32 / 128 / 32 | Two row tiles, so the work splits by columns |
| `decode` with `-m 4` | 4 | 64,256,64,256,64 | 64 / 16 / 64 / 16 | One row tile; the narrow layers have 16 CTAs |
| `mixed` | 32 | 64,128,16,256,8,64 | 256 / 32 / 512 / 16 / 128 | 5 layers of very different sizes; the 8-wide layer has 16 CTAs, as many as a 4×4 build has cores |

The three presets share dims so that M is the only difference between `mlp` and `decode`.

### 2.2 `sgemm_irregular`

`tests/regression/sgemm_irregular/`. It is one launch of a triangular product of size n × n (64 × 64 in the runs, 256 CTAs).

- **`-o row`:** C = L × B, with L lower triangular. Output row r sums r + 1 terms, so a tile's work grows with its block row.
- **`-o col`:** C = A × U, with U upper triangular. Output column c sums c + 1 terms, so a tile's work grows with its block column.

The kernel reads only the nonzero triangle (`kernel.cpp:15`). The host zeroes the other triangle, so the full product is the CPU reference.

The grid is walked x first, which gives each split a different mix of work:
- A contiguous split hands each chiplet a band of rows.
- An interleaved split hands chiplet k every row and the block columns ≡ k (mod C).
- So row-varying work is uneven under contiguous dispatch and even under interleaved dispatch, and column-varying work is the reverse.

The expected imbalance at 4 chiplets and n = 64, computed from the term counts (not measured):

| Work varies by | Contiguous: heaviest chiplet / mean | Interleaved: heaviest chiplet / mean |
|---|---|---|
| Row | 904 / 520 = 1.74 | 1.00 |
| Column | 1.00 | 616 / 520 = 1.18 |

The optional grouped GEMM with unequal group sizes (MoE-like) is not built.

### 2.3 Not in the master list

Neither test is added to `TESTS` in `tests/regression/Makefile`. `sgemm_chain` is not in that list either, so CI does not run it; `ci/blackbox.sh --app=<name>` builds and runs each one on demand.

## 3. Verification

| Run group | Workloads | Dispatch modes | Runs | Result |
|---|---|---|---|---|
| 1×1, 2×1, link on | `-m 8 -d 16,32,8,16`; `-m 4 -d 8,64,4,16`; irregular n = 16, row and column | 0, 1, 2, 3 | 32 | all pass |
| 2×4, link on | the four presets; irregular n = 64, row and column | 0, 1, 2, 3 | 24 | all pass |
| 4×4 and 4×8, link on, control latency 1 | the same six | 0, 1, 2, 3 | 48 | all pass |
| 4×4 and 4×8, kernel boundary on, control latency 16 | the same six | hub barrier: 0–3; host round trip: 1, 2 | 72 | all pass |
| 4×4 and 4×8, kernel boundary off, control latency 16 | the same six | 0, 3 | 24 | all pass |
| 4×4, per-chiplet memory, first touch | the same six | 0, 1, 2, 3 | 24 | all pass |
| 4×4, chiplet 1 slow (link latency 42, 64 B/cycle) | the same six | 0, 1, 2, 3 | 24 | all pass |
| 4×4, slow chiplet at latency 20 / 41 and 22 / 43 | the same six | 2, 3 | 24 | all pass |
| 4×4 and 4×8, data-link latency 20 and 22 | the same six | 0, 1, 2, 3 | 96 | all pass |
| Refused inputs, 2×1 | `-m 6`, a dim of 10, irregular n = 18 | — | 3 | each refused with its message |

That is 371 runs; the 368 that ran a kernel pass its correctness check. All runs used hub memory except the first-touch group. The matrix is in `layers_verify/notes/verify_matrix.md`. The first-touch and slow-chiplet totals are in §4.6.

## 4. First characterization

4×4 and 4×8, link on, hub memory, total L2 1 MB, control latency 1 and the boundary off unless stated (`layers_char`). Every row passed. "Kernels" is the number of launches.

### 4.1 Chain cycles by mode

| Point | Workload | Kernels | Central | Contiguous | Interleaved | Mode 3 | Behind the fastest |
|---|---|---|---|---|---|---|---|
| 4×4 | mlp (M=32) | 4 | 468,474 | 485,356 | 407,789 | 407,946 | central +14.9%, contiguous +19.0%, mode 3 +0.0% |
| 4×4 | decode (M=8) | 4 | 138,290 | 150,834 | 124,831 | 124,822 | central +10.8%, contiguous +20.8%, interleaved +0.0% |
| 4×4 | decode (M=4) | 4 | 78,313 | 78,045 | 77,384 | 77,384 | central +1.2%, contiguous +0.9% |
| 4×4 | mixed (M=32) | 5 | 146,183 | 147,130 | 132,093 | 132,257 | central +10.7%, contiguous +11.4%, mode 3 +0.1% |
| 4×4 | irregular, row | 1 | 42,121 | 61,210 | 41,058 | 41,013 | central +2.7%, contiguous +49.2%, interleaved +0.1% |
| 4×4 | irregular, column | 1 | 49,987 | 48,680 | 56,693 | 49,428 | central +2.7%, interleaved +16.5%, mode 3 +1.5% |
| 4×8 | mlp (M=32) | 4 | 234,624 | 248,783 | 215,276 | 215,275 | central +9.0%, contiguous +15.6%, interleaved +0.0% |
| 4×8 | decode (M=8) | 4 | 72,427 | 79,339 | 72,001 | 72,001 | central +0.6%, contiguous +10.2% |
| 4×8 | decode (M=4) | 4 | 60,710 | 60,078 | 59,534 | 59,534 | central +2.0%, contiguous +0.9% |
| 4×8 | mixed (M=32) | 5 | 83,728 | 86,578 | 78,945 | 79,004 | central +6.1%, contiguous +9.7%, mode 3 +0.1% |
| 4×8 | irregular, row | 1 | 22,134 | 31,675 | 21,601 | 21,604 | central +2.5%, contiguous +46.6%, mode 3 +0.0% |
| 4×8 | irregular, column | 1 | 26,659 | 25,120 | 31,148 | 29,993 | central +6.1%, interleaved +24.0%, mode 3 +19.4% |

- **Mode 3 equals interleaved dispatch on every uniform grid.** On those grids each chiplet ran the same number of CTAs under both (e.g. 128-128-128-128 per wide layer of `mlp`), and the two totals differ by at most 0.2%.
- **Contiguous dispatch is the slowest mode on the M = 32 and M = 8 chains.** It reads fewer blocks across the link than interleaved dispatch (17,792 against 21,632 at 4×4 `mlp`; central reads 17,152), and at 4×4 its cores are idle 0.08–0.22% of the time on these chains, so neither link traffic nor idle cores explains its 19%. The cause was not traced. In `sgemm_chain` at 4×4, contiguous was 1.6% ahead of central dispatch (`kernel_boundary_discussion.md` §4.3); here it is behind.
- **Interleaved dispatch reads the most across the link** yet is fastest. At M = 4 it reads 3.5 times what central and contiguous read (17,152 against 4,864 at 4×4) and is still 0.9–1.2% faster.

### 4.2 The irregular kernel

| Point | Work varies by | Contiguous | Interleaved | Mode 3 | Mode 3 per chiplet | Idle: contiguous / interleaved / mode 3 |
|---|---|---|---|---|---|---|
| 4×4 | row | 61,210 | 41,058 | 41,013 | 64-64-64-64 | 31.6% / 0.1% / 0.1% |
| 4×4 | column | 48,680 | 56,693 | 49,428 | 75-59-66-56 | 5.8% / 19.1% / 7.3% |
| 4×8 | row | 31,675 | 21,601 | 21,604 | 64-64-64-64 | 31.2% / 2.1% / 2.2% |
| 4×8 | column | 25,120 | 31,148 | 29,993 | 72-61-63-60 | 6.3% / 23.6% / 20.6% |

- **The split that sees the uneven axis loses, by less than the work ratio.** Contiguous dispatch is 1.49 (4×4) and 1.47 (4×8) times interleaved dispatch for rows, where the work ratio is 1.74. Interleaved dispatch is 1.16 and 1.24 times contiguous dispatch for columns, where it is 1.18.
- **Mode 3 moves CTAs only for column-varying work.** On the column kernel the chiplet with the lightest columns (chiplet 0) took the most CTAs. At 4×4 that brings mode 3 within 1.5% of contiguous. At 4×8 it takes 72 where an even split of the work would give it about 77 (derived from the term counts), and chiplet 3, with the heaviest columns, still runs 60 CTAs where an even split would give it about 53. Mode 3 is then 3.7% faster than interleaved dispatch and 19.4% slower than contiguous. Why the 25% pool recovers less at 8 cores per chiplet was not traced.
- **Central dispatch is 2.5–6.1% behind the best mode on both kernels** at data-link latency 21, and 1.7–8.7% behind at 20 and 22 (§4.5). It is never the worst.

### 4.3 Wave quantization and the narrow layers

Per-kernel cycles, interleaved dispatch (the other modes are within a few percent on these layers):

| Workload | Layer | CTAs | CTAs per core, 4×4 / 4×8 | 4×4 cycles | 4×8 cycles | 4×8 idle share |
|---|---|---|---|---|---|---|
| decode (M=4) | 64 → 256 | 64 | 4 / 2 | 20,017 | 10,677 | 1.0% |
| decode (M=4) | 256 → 64 | 16 | 1 / 0.5 | 18,754 | 19,092 | 50.1% |
| decode (M=8) | 64 → 256 | 128 | 8 / 4 | 32,461 | 16,830 | 0.6% |
| decode (M=8) | 256 → 64 | 32 | 2 / 1 | 30,080 | 19,246 | 0.4% |
| mixed | 64 → 128 | 256 | 16 / 8 | 53,984 | 28,042 | 0.1% |
| mixed | 128 → 16 | 32 | 2 / 1 | 16,019 | 10,359 | 0.7% |
| mixed | 16 → 256 | 512 | 32 / 16 | 38,708 | 19,900 | 0.2% |
| mixed | 256 → 8 | 16 | 1 / 0.5 | 15,893 | 16,321 | 50.2% |
| mixed | 8 → 64 | 128 | 8 / 4 | 7,489 | 4,323 | 0.9% |

- **A layer with 16 CTAs does not get faster on twice the cores.** Each of its CTAs runs a 256-long dot product on one core. At 4×8 it takes 19,092 cycles (decode) and 16,321 (mixed), against 18,754 and 15,893 at 4×4.
- **Over the whole chain at 4×8,** this leaves the decode (M = 4) chain 32.6% idle and the mixed chain 10.6% idle under interleaved dispatch. The same layers at 4×4 are 0.2–0.4% idle.

### 4.4 The kernel boundary's share of the chain

Kernel boundary on at control latency 16 (`kernel_boundary_discussion.md`). "Added" is against the same build with the boundary off: at control latency 16 for central dispatch and mode 3, and at latency 1 for the local views, which ignore the setting with the boundary off. The hub barrier costs 33 cycles per kernel, the coordinator's boundary 16 and the host round trip 2001.

| Point | Workload | Kernels | Central, added | Mode 3, added | Contiguous, hub / host added | Interleaved, hub / host added | Host share, contiguous / interleaved |
|---|---|---|---|---|---|---|---|
| 4×4 | mlp (M=32) | 4 | +9 | +55 | +42 / +7,784 | +112 / +7,984 | 1.58% / 1.92% |
| 4×4 | decode (M=8) | 4 | +8 | +32 | +0 / +7,785 | +96 / +7,968 | 4.91% / 6.00% |
| 4×4 | decode (M=4) | 4 | +0 | +2 | +12 / +7,822 | +29 / +7,901 | 9.11% / 9.26% |
| 4×4 | mixed (M=32) | 5 | +13 | +40 | +23 / +9,803 | +104 / +9,913 | 6.25% / 6.98% |
| 4×4 | irregular, row | 1 | +4 | +0 | +20 / +1,988 | +15 / +1,983 | 3.15% / 4.61% |
| 4×4 | irregular, column | 1 | +14 | +14 | +24 / +1,992 | +30 / +1,998 | 3.93% / 3.40% |
| 4×8 | mlp (M=32) | 4 | +17 | +45 | +51 / +7,797 | +109 / +7,981 | 3.04% / 3.57% |
| 4×8 | decode (M=8) | 4 | +0 | +0 | +0 / +7,602 | +10 / +7,809 | 8.74% / 9.78% |
| 4×8 | decode (M=4) | 4 | +0 | +0 | +7 / +7,811 | +31 / +7,903 | 11.51% / 11.72% |
| 4×8 | mixed (M=32) | 5 | +4 | +25 | +1 / +9,456 | +57 / +9,833 | 9.85% / 11.08% |
| 4×8 | irregular, row | 1 | +12 | +0 | +21 / +1,989 | +7 / +1,975 | 5.91% / 8.38% |
| 4×8 | irregular, column | 1 | +12 | +12 | +28 / +1,996 | +28 / +1,996 | 7.36% / 6.02% |

"Host share" is the cycles added over the chain with the boundary on.

- **The on-package boundaries are hidden by the memory drain, as in `sgemm_chain`.** No chain grows by more than 112 cycles or 0.11%. The control latency of 16 by itself changes nothing: central dispatch and mode 3 have the same totals at latency 1 and 16 in all 12 cases (their cores start 15 cycles later and finish at the same cycle).
- **The host round trip is the only per-kernel fixed cost that becomes a large share.** It grows with the number of kernels and with how short they are. The largest shares are the decode chains at 4×8 (8.7–11.7%), whose kernels run 10,545–20,313 cycles, and the mixed chain at 4×8 (9.9–11.1%), whose kernels run 4,323–33,184.
- **The host round trip changes the ranking.** The faster local view with the host round trip falls behind central dispatch with its own boundary in 8 of the 12 cases: decode M = 4 and both irregular kernels at both points, and decode M = 8 and mixed at 4×8 (for example 79,810 against 72,427 for decode M = 8 at 4×8). It stays ahead in `mlp` at both points and in decode M = 8 and mixed at 4×4, where central dispatch was 9–15% behind to start with. Mode 3, also a coordinator, is faster than central dispatch in 11 of the 12 cases; the exception is the column kernel at 4×8 (30,005 against 26,671).

### 4.5 Timing noise

Central dispatch moves by up to 3.6% for a one-cycle change in timing (`chiplet_memory_discussion.md` §4.6). Mode 3 sits within 3% of interleaved dispatch on every uniform workload, and central dispatch within 3% of the fastest mode on several, so every workload and mode was rerun at data-link latency 20 and 22 (`layers_noise`).

| Point | Workload | Central 20 / 21 / 22 | Contiguous 20 / 21 / 22 | Interleaved 20 / 21 / 22 | Mode 3 20 / 21 / 22 |
|---|---|---|---|---|---|
| 4×4 | mlp | 470,492 / 468,474 / 478,715 | 483,088 / 485,356 / 487,208 | 406,470 / 407,789 / 409,119 | 406,316 / 407,946 / 409,145 |
| 4×4 | decode M=8 | 136,579 / 138,290 / 141,028 | 150,331 / 150,834 / 153,387 | 124,141 / 124,831 / 125,651 | 124,156 / 124,822 / 125,642 |
| 4×4 | decode M=4 | 77,700 / 78,313 / 79,624 | 77,568 / 78,045 / 79,373 | 76,707 / 77,384 / 78,163 | 76,707 / 77,384 / 78,163 |
| 4×4 | mixed | 141,779 / 146,183 / 144,396 | 146,641 / 147,130 / 147,589 | 131,827 / 132,093 / 132,738 | 131,822 / 132,257 / 132,785 |
| 4×4 | irregular, row | 41,726 / 42,121 / 42,202 | 60,983 / 61,210 / 61,411 | 40,900 / 41,058 / 41,145 | 40,904 / 41,013 / 41,115 |
| 4×4 | irregular, column | 49,636 / 49,987 / 50,468 | 48,360 / 48,680 / 48,739 | 56,664 / 56,693 / 56,932 | 49,401 / 49,428 / 49,267 |
| 4×8 | mlp | 232,260 / 234,624 / 236,753 | 246,320 / 248,783 / 252,209 | 214,590 / 215,276 / 216,899 | 214,557 / 215,275 / 216,909 |
| 4×8 | decode M=8 | 72,206 / 72,427 / 73,462 | 79,195 / 79,339 / 80,957 | 71,359 / 72,001 / 72,908 | 71,359 / 72,001 / 72,908 |
| 4×8 | decode M=4 | 60,026 / 60,710 / 61,413 | 60,123 / 60,078 / 60,850 | 58,819 / 59,534 / 60,451 | 58,819 / 59,534 / 60,451 |
| 4×8 | mixed | 82,417 / 83,728 / 85,205 | 85,434 / 86,578 / 87,242 | 78,416 / 78,945 / 79,604 | 78,490 / 79,004 / 79,641 |
| 4×8 | irregular, row | 21,905 / 22,134 / 22,641 | 31,638 / 31,675 / 31,843 | 21,551 / 21,601 / 21,626 | 21,544 / 21,604 / 21,631 |
| 4×8 | irregular, column | 27,009 / 26,659 / 27,379 | 25,051 / 25,120 / 25,189 | 30,978 / 31,148 / 30,488 | 29,259 / 29,993 / 29,394 |

- **Mode 3 and interleaved dispatch are tied on every workload but the column kernel.** Which one is ahead changes from one latency to the next, by at most 0.2%.
- **Every other order holds at all three latencies, with one exception:** central and contiguous dispatch swap places at 4×8 decode M = 4 (60,026 against 60,123 at latency 20).
- **Central dispatch moves most.** Its largest change between neighbouring settings is 3.1%, in the 4×4 mixed chain (141,779 at latency 20 against 146,183 at 21); from 20 to 22 it moves by up to 3.4%. The static modes move by at most 2.1%.
- **Every gap of §4.1 above 3% is larger than this noise.** The 0.6–2.7% gaps between central dispatch and the fastest mode, on decode M = 4, decode M = 8 at 4×8 and the irregular kernels, keep their sign at all three latencies.

### 4.6 Per-chiplet memory and a slow chiplet (from the verification runs)

4×4, link on, control latency 1. These were run as checks, but their totals are measured and kept.

| Workload | First touch: central / contiguous / interleaved / mode 3 | Slow chiplet: central / contiguous / interleaved / mode 3 |
|---|---|---|
| mlp | 520,975 / 550,246 / 437,395 / 436,938 | 502,323 / 556,608 / 439,046 / 433,192 |
| decode M=8 | 175,932 / 214,895 / 143,624 / 143,612 | 158,951 / 186,418 / 145,211 / 141,852 |
| decode M=4 | 110,584 / 111,276 / 94,128 / 94,128 | 99,011 / 99,396 / 95,868 / 95,868 |
| mixed | 167,587 / 164,071 / 143,142 / 143,157 | 157,214 / 168,782 / 145,053 / 143,740 |
| irregular, row | 44,276 / 62,690 / 42,926 / 42,885 | 43,386 / 61,200 / 43,229 / 43,252 |
| irregular, column | 50,594 / 48,549 / 59,184 / 51,209 | 50,839 / 49,127 / 56,025 / 48,739 |

The slow chiplet is chiplet 1, with link latency 42 and 64 B/cycle. With it, mode 3 is ahead of interleaved dispatch on the uniform chains, and the lead holds when every link latency moves by one cycle (`layers_slow_noise`):

| Workload | Mode 3 against interleaved, latency 20 / 21 / 22 (slow chiplet 41 / 42 / 43) |
|---|---|
| mlp | −1.3% / −1.3% / −1.4% |
| decode M=8 | −2.1% / −2.3% / −2.4% |
| decode M=4 | 0.0% at all three |
| mixed | −0.4% / −0.9% / −1.0% |
| irregular, row | +0.0% / +0.1% / +0.1% |
| irregular, column | −13.9% / −13.0% / −13.8% |

Under first touch, interleaved dispatch and mode 3 are again tied and fastest, except on the column kernel, where contiguous dispatch is fastest. Contiguous dispatch is slowest except in the mixed chain and on the column kernel.

## 5. Where the model falls short

1. **The causes behind two results were not traced:** why contiguous dispatch is 10–21% behind on the uniform layered chains although it reads the fewest blocks across the link (§4.1), and why mode 3 recovers less of the column imbalance at 4×8 (§4.2). Both need per-core and per-bank counters.
2. **One block shape.** Every CTA is a 4×4 tile with one thread per output, so a CTA's work is set by K alone. Real GEMM kernels use larger tiles and fewer CTAs; the narrow-layer effects of §4.3 would come sooner.
3. **The layers are small.** The largest is 32 × 256 × 64. Activations and weights fit in every L2, so the chains measure dispatch, link latency and wave effects, not capacity.
4. **Mode 3 was run at one setting** (interleaved base, 25% pool). The D2 note covers its settings; the contiguous base was not tried on these workloads.
5. **The irregular kernel is triangular only.** Its work ramps linearly across the grid. Work concentrated in a few CTAs, or a grouped GEMM with unequal groups, was not built.
6. **Same model limits as before:** the reset between kernels is free, and a 2000-cycle host round trip is a placeholder (`kernel_boundary_discussion.md` §5).

## 6. What this means for the project

- **Claim 3 now has a kernel the coordinator can win on.** On the column-varying kernel, a central KMU that rebalances (mode 3) is 13% faster than interleaved dispatch at 4×4 and 3.7% faster at 4×8. With one slow chiplet it is 13–14% faster on that kernel and 0.4–2.4% faster on the uniform chains. Contiguous dispatch is the right static split for that kernel and the wrong one for rows, and no static split is right for both.
- **Stock central dispatch is not that coordinator.** It is 0.6–15% behind the best mode on every workload here at data-link latency 21, and up to 17.0% behind at 20 and 22.
- **Changing shapes do not separate the modes by themselves**, as `c2_mode1_discussion.md` §4.3 predicts: on the uniform chains mode 3 never rebalanced. They change which layers dominate (§4.3) and how much a fixed per-kernel cost weighs.
- **Kernel boundaries matter only when the host is in the loop.** With on-package barriers (D1) the boundary is under 0.1% of every chain measured. With a host round trip per kernel it reaches 11.7% of a decode chain. A local view that needs the host at each kernel boundary pays this; a coordinator that queues kernels does not.
- **Decode-like shapes waste half the machine at 4×8 in their narrow layers.** That is a property of the grid, not of dispatch. It bounds what any dispatch policy can gain there.

## Reproducing the runs

The runs were made with small scripts, kept in each set's `tools/` folder, not with `scripts/sgemm_sweep.sh`, whose specs pass only `-n`. `tools/run.sh` runs one `ci/blackbox.sh` in the container. `tools/batch.sh <set> "" <spec> 4` runs a spec over four build directories, one group of lines with the same configuration per queue. A spec line is `<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>`, where `<args>` uses `~` for a space. Each run is

```bash
CONFIGS='<flags>' ./ci/blackbox.sh --driver=simx --app=<sgemm_layers|sgemm_irregular> --clusters=C --cores=K --l2cache --l3cache --args='<args>'
```

on a build of Vortex `6e19c97`, which needs `../configure` once so that `build/tests/regression/` has the two new directories.

| Set | Spec (in `tools/` and `scripts/specs/layers_*_spec.txt`) | What it is |
|---|---|---|
| `layers_char` | `char_spec.txt` | The characterization, 144 runs (§4.1–§4.4); `notes/tables.md` holds all its tables |
| `layers_noise` | `noise_spec.txt` | The same workloads and modes at data-link latency 20 and 22, 96 runs (§4.5) |
| `layers_verify` | `verify_spec.txt` | 1×1, 2×1 and 2×4 runs, first touch and slow chiplet at 4×4, refused inputs, 107 runs (§3, §4.6); `notes/verify_matrix.md` |
| `layers_slow_noise` | `slow_noise_spec.txt` | Modes 2 and 3 with the slow chiplet, every link latency moved by one cycle, 24 runs (§4.6) |

`tools/gen_specs.sh`, `gen_noise.sh` and `gen_slow_noise.sh` write the specs. `tools/analyze.py`, `verify_summary.py` and `slow_table.py` print the tables. Raw logs are in `logs/agents/agent-layers/{char,noise,verify}/` in the project folder (git-ignored).
