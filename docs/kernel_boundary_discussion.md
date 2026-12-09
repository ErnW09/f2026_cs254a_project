# Kernel boundary: what it costs to learn that a kernel has finished

Notes from adding a model of the kernel boundary (decision D1) and measuring it, 2026-12-08. Vortex at `a137de4` (branch `cs254a/d1-kernel-boundary`, one commit on top of `5c0e100`), merged into the integration branch `worktree-d1-d2-quirks` as `42ed367`, with a follow-up `df3084c` (§3.3). Paths are relative to `vortex/` unless they start with `logs/`, `docs/`, `scripts/` or `results/`; line numbers are at `a137de4`. Companion to [c2_stock_discussion.md](c2_stock_discussion.md), [c2_mode1_discussion.md](c2_mode1_discussion.md), [c2_mode2_link_discussion.md](c2_mode2_link_discussion.md) and [chiplet_memory_discussion.md](chiplet_memory_discussion.md).

**Data-link settings.** Every run with the data link on used `-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` on the build of the time. In the new meaning of those settings that is a link of 21 cycles per crossing and 64 B/cycle per chiplet, and this note writes it that way. The merged build reproduces every number below with the new settings 21 / 64.

## Summary

- **Each kernel now ends with real completion messages.** With `VX_CFG_KERNEL_BOUNDARY=1`, a core sends one message to its KMU when a CTA's last warp retires. To the central KMU (the coordinator) it crosses the control link; in local view it stays on the die. A launch then lasts until the next kernel could start dispatching (§2, §3).
- **The cost of the boundary matches its formula in every kernel measured.** The coordinator pays L cycles from the last retire, where L is `VX_CFG_KMU_LINK_LATENCY`. Local view pays 1 + 2L through the hub, 1 + L over direct chiplet-to-chiplet links, and 1 + 2000 for a host round trip; the 1 is the on-die completion message (§4.1).
- **With the data link on, the memory drain hides most of the boundary.** A launch already waits for write-through stores to reach memory, which takes 5–48 cycles after the last retire at 4×4 and 4×8. Under hub memory, at L=1 the boundary changes no run at all, and at L=16 it adds 4–78 cycles to a chain of 83,000–173,000 cycles (§4.2).
- **The host round trip is the only large cost.** At 2000 cycles per kernel it adds 3.5–3.8% at 4×4 and 6.8–7.2% at 4×8. At L=64 the hub barrier adds 0.19–0.44% (§4.2).
- **The kernel boundary does not change the ranking of the dispatch modes,** except under a host round trip. With an on-package barrier, central dispatch stays the slowest at 4×4 and 4×8. With a host round trip, contiguous dispatch falls 1.6–1.9% behind central dispatch at L=16, and interleaved dispatch stays 3.2–4.9% ahead of it (§4.3).
- **The model is biased against the coordinator by 1 cycle per kernel (2 at L=1).** The simulator cannot end a launch until the central KMU has taken the last completion message, one cycle after the cycle it could start the next kernel (§5 item 1).
- **Default builds are unchanged.** With the setting at 0 the build creates no new objects and sends no new messages, and 21 reference runs reproduce every `LAUNCH`, `DATALINK`, `MEMHOME` and `PERF` line of the earlier logs (§3.5).

## 1. Why model the kernel boundary

Each kernel launch is a separate `ProcessorImpl::run()`, and the command processor starts the next only after the previous one returns. Between launches everything except the L3 and DRAM is reset. Before this change a launch ended when every cluster was idle and the platform held no undelivered message, a fact the simulator sees for free. Nothing crossed a link to report that a kernel had finished, so the gap between kernels cost 0 cycles in every build (`c2_stock_discussion.md` §4.4 item 6, `c2_mode1_discussion.md` §5 item 2).

That gap is where D1 places the coordinator's strongest argument. To start kernel N+1 something must know that every CTA of kernel N has finished on every chiplet. A coordinator can count completions in one place. Per-chiplet KMUs need a barrier across the chiplets, or a round trip to the host.

D1 option (c) proposed running the whole chain in one `run()` with warm caches. That was not built. The private L1s and L2s are not coherent, so a warm cache would return stale data in `sgemm_chain` from the third kernel on (`c2_stock_discussion.md` §4.4 item 6). MCM-GPU flushes its private caches at every kernel boundary for the same reason (`chiplet_memory_discussion.md` §2.4). The model therefore keeps one `run()` per kernel and the reset between kernels, does not change the command processor or the runtime, and models the boundary inside each run.

## 2. What it models

### 2.1 Settings

All three are in `VX_config.toml:385-400`, after `VX_CFG_KMU_LAUNCH_CREDITS`.

| Setting | Default | Meaning |
|---|---|---|
| `VX_CFG_KERNEL_BOUNDARY` | 0 | 0: a launch ends as before. 1: model the end of each kernel |
| `VX_CFG_LOCAL_BARRIER` | 0 | Local view only. 0: through the hub, each chiplet's "done" crosses the control link to the hub and a "go" comes back (2 crossings). 1: direct chiplet-to-chiplet links (1 crossing). 2: a round trip to the host |
| `VX_CFG_HOST_RTT` | 2000 | Barrier 2 only: cycles from the last chiplet finishing to the next kernel's start. 2000 cycles is 5 µs at the 400 MHz platform clock, a placeholder used as a sensitivity point |

One crossing of the control link costs `VX_CFG_KMU_LINK_LATENCY` (L) cycles in both kinds of build. In local view the launch lanes stay on-die and still ignore L; it is used only for the barrier.

### 2.2 The kernel's end

- **Completion messages.** When a CTA's last warp retires, the core sends one message to its KMU on a channel of its own, separate from the admission credit. To the coordinator it crosses the control link in L cycles, wired like the credit return. In local view it takes the stock 1-cycle on-die crossing.
- **A KMU has finished** when its share of the grid is issued and every CTA it issued has reported completion. Call t_k the cycle chiplet k's KMU took its last completion.
- **The kernel ends** at the cycle the next kernel could start dispatching:

| Build | Kernel end | Boundary from the last retire r |
|---|---|---|
| Coordinator | t, the cycle the central KMU takes the last completion | L |
| Local view, hub barrier | max_k (t_k + L) + L | 1 + 2L |
| Local view, direct links | max_k t_k + L | 1 + L |
| Local view, host round trip | max_k t_k + `VX_CFG_HOST_RTT` | 1 + `VX_CFG_HOST_RTT` |

In local view the last chiplet finishes at r + 1, so the boundary carries the 1 cycle of the on-die completion message.

- **The barrier is computed, not sent.** It is computed from the t_k: one message per chiplet with nothing to contend with, so a computed barrier gives the same cycle as a sent one. The completion messages are real channel traffic.
- **The next kernel's first CTA pays the lane latency.** At the start of the next run the coordinator's first CTA goes through the same L-cycle lane as every other CTA (read from the code: `Kmu::start()`, then the lane at `processor.cpp:198-210`). The local-view descriptor is assumed to have arrived before the barrier completes (overlapped with the previous kernel), so it adds no latency.
- **Memory still has to drain.** A launch never ends before the platform is idle, which includes write-through stores still on their way to memory. It ends at max(kernel end, drain end). The simulator is ticked through any cycles between the drain and the kernel end, so `LAUNCH` wall cycles and core-idle cycles include the boundary, and the cores are idle in it.
- **Dispatch is unchanged.** Credits still return at admission, and no dispatch decision reads the completion counts.

### 2.3 Control messages counted

Each launch counts the die-to-die control messages by type, once per die crossing. A message that stays on its die counts 0.

| Type | Coordinator | Local view |
|---|---|---|
| `cta` | every CTA issued | 0 (on-die lane) |
| `credit` | every credit received | 0 |
| `completion` | every completion received | 0 |
| `barrier` | 0 | hub: 2C (a done and a go per chiplet); direct: C(C−1); host: 2C (a done to the host interface on the hub and a start back, per chiplet) |
| `descriptor` | 0; the stock CTA message carries the whole descriptor | C, once per chiplet's KMU |

The output gives counts only. Bytes per message format (D3) are left to the scripts.

## 3. How it is built

### 3.1 Code

- **The completion message** (`sim/simx/cta_dispatcher.cpp:118-135`). When a retirement lands and the slot's count of remaining warps reaches 0, the dispatcher queues a completion and sends at most one per cycle on `done_out`. The payload is the retire cycle, used only for reporting. The retirement lands 3 cycles after the last warp exits, so that is where the boundary starts.
- **Wiring** (`processor.cpp:230-252`). The same as the credit return: a core-side 1-cycle slice, then a `DelayBuffer` of L − 1 cycles to the coordinator, or straight to the chiplet's own KMU in local view. The choice reads `processor.cpp`'s `static_dispatch` constant (kept in `boundary_.local_view`), so a later central-KMU mode outside `static_dispatch` is treated as the coordinator with no further change.
- **Counting in the KMU** (`sim/simx/kmu/kmu.cpp:153-176`). The KMU takes completions from `done_in` beside its credits and counts them in total and per core lane. It records the latest retire cycle reported, and the cycle it finished. A grid-less launch is finished at `start()`. Target selection, `owns()` and the local-view skip loop are untouched. The per-lane counts are exposed (`Kmu::completed(lane)`) for a later policy; nothing reads them yet.
- **The end of a launch** (`processor.cpp:609-614`, `:697-740`). The run loop also waits for every KMU to finish. `end_kernel()` then computes the kernel end from the finish cycles, records the drain end, and ticks the platform up to the kernel end.

### 3.2 Output

With the setting at 1 each launch prints, after the `LAUNCH` lines:

```
BOUNDARY: mode=hub, last_retire=9894, kernel_end=9927, drain_end=9897, boundary_cycles=33
CTRLLINK: cta=0, credit=0, completion=0, barrier=4, descriptor=2
```

- `mode` is `coordinator`, `hub`, `direct` or `host`.
- `last_retire`, `kernel_end` and `drain_end` count cycles from the launch's start, the same origin as `wall_cycles`. `boundary_cycles` is `kernel_end − last_retire`.
- `drain_end` is the cycle the platform went idle with every KMU finished. It includes the delivery of the completion messages, which are platform traffic.
- The launch's `wall_cycles` is max(`kernel_end`, `drain_end`).

Review fixes on the integration branch, made after these runs, change the output slightly. The preserved runs were made before them:

- With one cluster, `BOUNDARY` prints `mode=monolithic` and `CTRLLINK` counts 0 for `cta`, `credit` and `completion`.
- A launch that ends before its kernel end (a page fault) prints `boundary_cycles=0` and appends `, incomplete=1`.
- Every CS254A line prints in decimal whatever the state of the output stream. In these runs `BOUNDARY` and `CTRLLINK` already printed in decimal, but `LAUNCH` printed in hexadecimal after `fence`, `mstress`, `printf` and `demo`.

### 3.3 After the merge

`df3084c` moves the "finished at `start()`" check for a grid-less launch to the end of `Kmu::start()`, so that a dispatch mode that counts its groups in `start()` has its final count first. It changes no run in this note: every run here has a grid.

### 3.4 The arithmetic, as a timeline

Coordinator at L=16, 2×1, 16×16, link off, first kernel (`d1_arith/a_d0_L16`): the last CTA's retirement lands at cycle 9,887. Its completion reaches the central KMU 16 cycles later, at 9,903 (`kernel_end`). The platform is idle at 9,904 (`drain_end`), and the launch ends there: `wall_cycles=9904`, 17 cycles more than the same build with the setting at 0 (9,887).

### 3.5 Default builds are unchanged

With `VX_CFG_KERNEL_BOUNDARY=0` every new piece is compiled out: no object is created and no message is sent. 21 runs were compared line for line with the earlier preserved logs (`d1_regress`, `notes/compare.txt`). Every `LAUNCH`, `DATALINK`, `MEMHOME` and `PERF` line is identical.

| Run | Expected | Measured |
|---|---|---|
| `sgemm -n16`, 2 clusters | 9,884 cycles, 7,520 instructions | same |
| `sgemm_chain`, 2 clusters | 9,887 / 9,793 / 9,791 | same |
| `sgemm_chain`, 2 clusters, link | 31,499; 80 link reads per launch | same |
| 2×4, 32×32, link, dispatch 0 / 1 / 2 | 50,859 / 50,230 / 48,409 | same |
| 4×4, 64×64, link, dispatch 0 / 1 / 2 | 173,002 / 170,318 / 158,527 | same |
| 4×8, 64×64, link, dispatch 0 / 1 / 2 | 92,441 / 88,002 / 83,493 | same |
| 4×4, 64×64, link off, dispatch 0 / 1 / 2 | 153,339 / 154,016 / 149,879 | same |
| 4×4, 64×64, link, interleaved pages, dispatch 0 / 1 / 2 | 189,974 / 174,738 / 166,830 | same |
| 4×4, 64×64, link, first touch, dispatch 0 / 1 / 2 | 186,224 / 181,844 / 170,173 | same |

### 3.6 Other programs with the setting on

36 runs of 9 regression tests (`vecadd`, `sgemm`, `fence`, `mstress`, `printf`, `cta_cluster`, `multikernel`, `async_gbarrier`, `demo`) at 2 and 4 clusters × 2 cores, each as the coordinator at L=16 and as interleaved dispatch with the hub barrier at L=16 (`d1_apps`). All pass and none hangs. In every launch the completions equal the CTAs issued, and the boundary is 16 or 33 cycles as the formula gives. `cta_cluster` exercises CTA clusters, which lock several CTAs to one core; `multikernel` has three launches.

## 4. Results

All runs are `sgemm_chain` (a chain of 3 kernels) with L2 and L3 on. "Change" is against the same build with `VX_CFG_KERNEL_BOUNDARY=0`. Idle share is core-idle cycles over wall cycles × cores, summed over the three launches.

### 4.1 The arithmetic

2 chiplets × 1 core, 16×16, data link off (`d1_arith`). The boundary is the same in all three kernels of each run.

| Build | L | Boundary measured | Formula | Wall, first kernel, on / off |
|---|---|---|---|---|
| Coordinator | 1 | 1 | L | 9,890 / 9,887 |
| Coordinator | 16 | 16 | L | 9,904 / 9,887 |
| Coordinator | 64 | 64 | L | 9,952 / 9,887 |
| Contiguous, hub barrier | 1 | 3 | 1 + 2L | 9,897 / 9,894 |
| Contiguous, hub barrier | 16 | 33 | 1 + 2L | 9,927 / 9,894 |
| Contiguous, hub barrier | 64 | 129 | 1 + 2L | 10,023 / 9,894 |
| Contiguous, direct links | 1 | 2 | 1 + L | 9,897 / 9,894 |
| Contiguous, direct links | 16 | 17 | 1 + L | 9,911 / 9,894 |
| Contiguous, direct links | 64 | 65 | 1 + L | 9,959 / 9,894 |
| Contiguous, host round trip | 16 | 2,001 | 1 + 2000 | 11,895 / 9,894 |
| Interleaved, hub barrier | 16 | 33 | 1 + 2L | 9,920 / 9,887 |

- **Every boundary equals its formula.**
- **In local view the launch grows by exactly the boundary** whenever the boundary outlasts the drain, which here ends 3 cycles after the last retire. At L=1 the drain is longer than the direct-link boundary (2), so that launch grows by 3.
- **The coordinator's launch grows by the boundary plus 1 cycle, and by 3 at L=1.** That extra is the bias of §5 item 1.
- **With the feature off, the control link costs nothing at this size.** The coordinator's wall cycles are 9,887 / 9,793 / 9,791 at L = 1, 16 and 64 alike (`a_off_d0_L*`). The core-idle share rises from 0.03% to 0.18% and 0.67%, so the cores start later and finish at the same cycle. A plausible reading is that the first kernel's memory accesses queue behind the host's uploads still in flight, which take longer than L; this was not traced.

### 4.2 The study points

4×4 and 4×8, 64×64, hub memory, the data link on (21 cycles, 64 B/cycle per chiplet), total L2 1 MB (`d1_study`). Dispatch 0 is the coordinator. Totals are the three launches. "End − drain" is `kernel_end − drain_end` per kernel; when it is negative, the drain decided the launch's end and the boundary cost nothing.

| Point | Dispatch | L | Barrier | Total on | Total off | Change | Boundary per kernel | End − drain | Idle on / off |
|---|---|---|---|---|---|---|---|---|---|
| 4×4 | 0 | 1 | — | 173,002 | 173,002 | 0 | 1 | −18 / −23 / −12 | 1.54% / 1.54% |
| 4×4 | 0 | 16 | — | 173,006 | 173,002 | +4 (+0.00%) | 16 | −3 / −8 / −1 | 1.57% / 1.56% |
| 4×4 | 0 | 64 | — | 173,035 | 172,892 | +143 (+0.08%) | 64 | −1 / −1 / −1 | 1.76% / 1.68% |
| 4×4 | 1 | 1 | hub | 170,318 | 170,318 | 0 | 3 | −10 / −10 / −27 | 0.16% / 0.16% |
| 4×4 | 1 | 16 | hub | 170,361 | 170,318 | +43 (+0.03%) | 33 | 20 / 20 / 3 | 0.19% / 0.16% |
| 4×4 | 1 | 64 | hub | 170,649 | 170,318 | +331 (+0.19%) | 129 | 116 / 116 / 99 | 0.36% / 0.16% |
| 4×4 | 1 | 16 | direct | 170,326 | 170,318 | +8 (+0.00%) | 17 | 4 / 4 / −13 | 0.17% / 0.16% |
| 4×4 | 1 | 16 | host | 176,265 | 170,318 | +5,947 (+3.49%) | 2,001 | 1,988 / 1,988 / 1,971 | 3.53% / 0.16% |
| 4×4 | 2 | 1 | hub | 158,527 | 158,527 | 0 | 3 | −20 / −2 / −10 | 0.06% / 0.06% |
| 4×4 | 2 | 16 | hub | 158,585 | 158,527 | +58 (+0.04%) | 33 | 10 / 28 / 20 | 0.10% / 0.06% |
| 4×4 | 2 | 64 | hub | 158,873 | 158,527 | +346 (+0.22%) | 129 | 106 / 124 / 116 | 0.28% / 0.06% |
| 4×4 | 2 | 16 | direct | 158,543 | 158,527 | +16 (+0.01%) | 17 | −6 / 12 / 4 | 0.07% / 0.06% |
| 4×4 | 2 | 16 | host | 164,489 | 158,527 | +5,962 (+3.76%) | 2,001 | 1,978 / 1,996 / 1,988 | 3.68% / 0.06% |
| 4×8 | 0 | 1 | — | 92,441 | 92,441 | 0 | 1 | −9 / −47 / −13 | 6.19% / 6.19% |
| 4×8 | 0 | 16 | — | 92,451 | 92,441 | +10 (+0.01%) | 16 | −1 / −32 / −1 | 6.25% / 6.24% |
| 4×8 | 0 | 64 | — | 91,468 | 91,298 | +170 (+0.19%) | 64 | −1 / −1 / −1 | 4.71% / 4.53% |
| 4×8 | 1 | 1 | hub | 88,002 | 88,002 | 0 | 3 | −33 / −15 / −2 | 0.26% / 0.26% |
| 4×8 | 1 | 16 | hub | 88,045 | 88,002 | +43 (+0.05%) | 33 | −3 / 15 / 28 | 0.31% / 0.26% |
| 4×8 | 1 | 64 | hub | 88,330 | 88,002 | +328 (+0.37%) | 129 | 93 / 111 / 124 | 0.63% / 0.26% |
| 4×8 | 1 | 16 | direct | 88,014 | 88,002 | +12 (+0.01%) | 17 | −19 / −1 / 12 | 0.27% / 0.26% |
| 4×8 | 1 | 16 | host | 93,946 | 88,002 | +5,944 (+6.75%) | 2,001 | 1,965 / 1,983 / 1,996 | 6.57% / 0.26% |
| 4×8 | 2 | 1 | hub | 83,493 | 83,493 | 0 | 3 | −5 / −2 / −5 | 0.19% / 0.19% |
| 4×8 | 2 | 16 | hub | 83,571 | 83,493 | +78 (+0.09%) | 33 | 25 / 28 / 25 | 0.29% / 0.19% |
| 4×8 | 2 | 64 | hub | 83,859 | 83,493 | +366 (+0.44%) | 129 | 121 / 124 / 121 | 0.63% / 0.19% |
| 4×8 | 2 | 16 | direct | 83,523 | 83,493 | +30 (+0.04%) | 17 | 9 / 12 / 9 | 0.23% / 0.19% |
| 4×8 | 2 | 16 | host | 89,475 | 83,493 | +5,982 (+7.16%) | 2,001 | 1,993 / 1,996 / 1,993 | 6.87% / 0.19% |

How to read the table:

- **The baselines.** The local-view baselines with the feature off are the same at L=1 and L=64 (`c4x4_d1_L64_off` and the others; identical wall cycles in every launch), because local view ignores L when the boundary is off. Their "off" column is therefore the L=1 run.
- **The coordinator's own baseline moves with L.** It is 172,892 at L=64 against 173,002 at L=1 (4×4), and 91,298 against 92,441 (4×8). That is the known timing noise of central dispatch (`chiplet_memory_discussion.md` §4.6).
- **The drain.** In the launches with the feature on, the platform goes idle 5 to 48 cycles after the last retire: 10–48 under the coordinator and 5–36 in local view. The minimum is 3, the completion message and its plumbing (`d1_study/*_on.txt`, `drain_end − last_retire`). The cost of a boundary is the part that outlasts this drain.
- **Control messages per launch.** The coordinator sends 256 CTA messages, 256 credits and 256 completions, and no barrier or descriptor messages. Local view sends none of the first three, 8 barrier messages (12 over direct links) and 4 descriptors.

### 4.3 Does the boundary change the comparison?

At L=16, the middle setting:

| Point | Barrier | Coordinator | Contiguous | Interleaved |
|---|---|---|---|---|
| 4×4 | none (feature off) | 173,002 | 170,318 | 158,527 |
| 4×4 | hub | 173,006 | 170,361 | 158,585 |
| 4×4 | direct | 173,006 | 170,326 | 158,543 |
| 4×4 | host | 173,006 | 176,265 | 164,489 |
| 4×8 | none (feature off) | 92,441 | 88,002 | 83,493 |
| 4×8 | hub | 92,451 | 88,045 | 83,571 |
| 4×8 | direct | 92,451 | 88,014 | 83,523 |
| 4×8 | host | 92,451 | 93,946 | 89,475 |

The coordinator column in the barrier rows is the coordinator with the feature on; it has no barrier. With an on-package barrier the order of the three modes is unchanged. Under a host round trip, contiguous dispatch is 1.9% (4×4) and 1.6% (4×8) slower than the coordinator, and interleaved dispatch is still 4.9% and 3.2% faster than it.

### 4.4 Per-chiplet memory

4×4, 64×64, first touch, the data link on, hub barrier in local view (`d1_pcft`; the off runs at L=1 are in `d1_regress`).

| L | Dispatch | Total on | Total off | Change | Boundary per kernel | End − drain |
|---|---|---|---|---|---|---|
| 1 | 0 | 186,224 | 186,224 | 0 | 1 | −34 / −73 / −73 |
| 1 | 1 | 181,850 | 181,844 | +6 | 3 | 0 / 0 / 0 |
| 1 | 2 | 170,173 | 170,173 | 0 | 3 | −23 / −26 / −26 |
| 16 | 0 | 186,224 | 186,224 | 0 | 16 | −19 / −58 / −58 |
| 16 | 1 | 181,940 | 181,844 | +96 (+0.05%) | 33 | 30 / 30 / 30 |
| 16 | 2 | 170,188 | 170,173 | +15 (+0.01%) | 33 | 7 / 4 / 4 |

The coordinator's drain is longer here, 35–74 cycles after the last retire, and hides even L=16. Under contiguous dispatch the last chiplet's stores are local and the drain ends 3 cycles after the last retire, so the whole barrier shows. The coordinator's off run at L=16 is 186,224, the same as at L=1.

## 5. Where the model falls short

1. **The coordinator pays 1 cycle per kernel more than its formula, 2 at L=1.** Its kernel ends at the cycle it takes the last completion, but the simulator can end a launch only after that cycle has been simulated. At L=1 the slice's credit return adds one more cycle. In local view these cycles fall inside the barrier. The bias is against the coordinator and is at most 6 cycles per 3-kernel chain (§4.1; `End − drain` = −1 in the coordinator rows at L=64).
2. **The barrier is computed, not simulated.** That is exact while each chiplet sends one message and nothing else uses the control link. A barrier that shares the link with CTA traffic would need real messages.
3. **The descriptor is free in time.** Local view counts one descriptor per chiplet per kernel, but assumes it arrives before the barrier ends. The coordinator's queued next kernel is free in the same way.
4. **`VX_CFG_HOST_RTT` is a placeholder.** 2000 cycles (5 µs at 400 MHz) is not derived from a driver or interconnect; the host rows show sensitivity only.
5. **The boundary starts at the retirement landing,** 3 cycles after the last warp exits, because that is where the dispatcher frees the CTA's slot. The stock launch could end before the landing; with the feature on it cannot. In the link-off arithmetic runs the last retire is the same cycle as the stock launch's end.
6. **A completion counts the CTA's dispatched warps only.** Warps a CTA spawns with `wspawn` are not tracked. No program in these runs does that.
7. **No cache work at the boundary.** The reset between launches still clears the private caches at no cost, as before. A real flush of a write-through cache is short, but an invalidation is not modeled.
8. **The `Processor::cycle()` path** (used by the gem5 and SST drivers) does not model the boundary.
9. **Not run:** more than 4 chiplets, a chain longer than 3 kernels, and dispatch with completion-aware policies.

## 6. What this means for the project

- **D1 is built in the form "keep the reset, model the end."** The warm-cache option (c) in [engineering_decisions.md](engineering_decisions.md) is not built and should not be: the caches cannot stay warm without coherence (§1). D1 can be marked as built with this scope. The report should state that the gap between kernels now costs the completion messages, the barrier and the memory drain, and that the reset itself is still free.
- **The kernel boundary is not the coordinator's large advantage that D1 expected, under this model.** The memory drain that every build already pays hides an on-package barrier up to L=16. At L=64 the hub barrier costs local view 0.19–0.44% and the boundary costs the coordinator 0.08–0.19%, while central dispatch is still 1.4–9.1% slower in total than the local views at the same L (173,035 against 170,649 and 158,873 at 4×4; 91,468 against 88,330 and 83,859 at 4×8). Only a host round trip makes the boundary large, and then contiguous dispatch falls behind the coordinator while interleaved dispatch does not (§4.3).
- **Claim 1 (control is cheap to send).** Control-link latency costs little at the boundary: 16 cycles per kernel is hidden, and 64 adds under 0.5% at these sizes. The completion messages add one control message per CTA on the coordinator's link, the same count as CTAs and credits (§2.3). D3's byte counts should include them.
- **Claim 3 (a global view beats local views).** The boundary does not rescue the coordinator on these uniform GEMMs with on-package barriers. The case for it now rests on kernels much shorter than these, where a fixed boundary cost is a larger share, and on a host-mediated local view. A chain of short kernels would be the next experiment.
- **The completion counts are in place for a policy.** Each KMU now knows per core lane how many of its CTAs have finished. D2's "chunk, then rebalance" policy, or any policy that reacts to CTAs finishing, can read them without new plumbing.

## Reproducing the runs

The runs were made with small scripts, kept in each set's `tools/` folder, not with `scripts/sgemm_sweep.sh`. `tools/run.sh` runs one `ci/blackbox.sh` in the container, `tools/batch.sh` runs a spec over up to four build directories in parallel, and the spec lines are `<label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>`. Each run is

```bash
CONFIGS='<flags>' ./ci/blackbox.sh --driver=simx --app=<app> --clusters=C --cores=K --l2cache --l3cache --args='<args>'
```

from a build of Vortex `a137de4`. On a build with the new data-link meaning, `-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32` becomes `21` and `64`.

| Set | Spec in `tools/` | What it is |
|---|---|---|
| `d1_regress` | `regress_spec.txt` | The 21 default-build runs compared with the earlier logs (§3.5); `notes/compare.txt` holds the comparison |
| `d1_arith` | `arith_spec.txt` | 2×1, 16×16, link off: the boundary formulas (§4.1) |
| `d1_study` | `study_spec.txt` | 4×4 and 4×8, 64×64, link on: dispatch 0/1/2, L 1/16/64, barriers (§4.2, §4.3); `notes/study_table.md` is the table |
| `d1_pcft` | `pcft1_spec.txt`, `pcft16_spec.txt` | 4×4, 64×64, first touch, feature on at L=1 and L=16, and the coordinator off at L=16 (§4.4) |
| `d1_apps` | `apps_spec.txt` | 9 regression tests with the feature on, 2 and 4 clusters (§3.6) |

Each run's output is `results/runs/<set>/<label>.txt` once the sets are copied there. Raw logs are git-ignored: `logs/agents/agent-d1/{regress,arith,study,apps}/` in the project folder.
