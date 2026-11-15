# CS254A Project Proposal (v2)

Project number: 26   Project title: Central Coordinator for Chiplet-based GP-GPU Systems

Team members: Arjun Ganesan, Ernest Wang

## 1. Why this project

Monolithic dies are capped by the reticle limit (~858 mm²), and yield drops as dies grow. Large GPUs are therefore moving to chiplets (AMD MI300, NVIDIA Blackwell), at the cost of slower die-to-die links. LLM inference adds a second pressure. In small-batch and decode-phase inference, each GEMM is small and finishes quickly, so fixed per-kernel costs become a significant share of runtime. These costs are dispatching CTAs, the ramp-up before every core is busy, and the tail while the last CTAs finish. Chiplets make them worse: dispatch and completion signals now cross links, and work has to be balanced across dies.

**Our idea is to split the GPU into control and compute.** Compute chiplets keep only cores and caches. A coordinator chiplet holds all of the launch logic: hardware queues, the kernel management unit (KMU) and CTA scheduling. The only traffic between the coordinator and a compute chiplet is CTA control state going out (block index, grid and block dimensions, argument pointer) with the program counter, and completions coming back. This has two consequences:

- **Global view:** the coordinator sees every chiplet. It can balance work across the whole GPU, instead of each chiplet scheduling a fixed share of the grid with only a local view.
- **Room for more logic:** launch logic is small compared with the compute grid. A dedicated die leaves room for more sophisticated scheduling, and the compute chiplets stay simple and identical.

This project tests the **performance** side of that argument in SimX. The area and cost side, that a separate die is worth building, is argued qualitatively only (see §5).

*Arjun Ganesan*: Background in design verification and interest in chiplet architecture. Interested in chiplets from working with them and with UCIe protocols in a previous job.

*Ernest Wang*: Background in advanced packaging and system-technology co-optimization. Interested in how advanced packaging enables better architectures.

## 2. Problem and goal

**Question:** Does a central coordinator with a global view of all chiplets reduce launch overhead and end-to-end runtime for chains of GEMMs, compared with per-chiplet dispatch that has only a local view? The coordinator has to send every CTA over a chiplet link, so the question is whether the global view pays for that crossing.

We will test three claims:

1. **Control is cheap to send across a link.** Dispatching each CTA over a slow link costs little performance, as long as each chiplet buffers one or two CTAs ahead.
2. **Control traffic is tiny compared with data traffic.** CTA control messages are a small fraction of the bytes crossing chiplet links for each GEMM.
3. **A global view beats local views.** One coordinator dispatching dynamically across all chiplets finishes GEMM chains faster than per-chiplet KMUs that are each assigned a fixed slice of the grid. We expect this to matter most when work is imbalanced.

## 3. Approach

### Model
- **Compute chiplet** = one Vortex cluster (cores + private L2).
- **Shared base die** = the L3 and DRAM. Each cluster reaches the L3 over a configurable **data link**.
- **Coordinator** = the KMU. It reaches each core's CTA dispatcher over a configurable **control link**.

### Starting point in SimX (Vortex v3.0)
- SimX already has a single, global KMU (`sim/simx/kmu/`). It sends each CTA as one `kmu_req_t` message (PC, kernel entry, argument pointer, block index, grid and block dimensions; about 100 bytes). It dispatches one CTA per cycle, to the next core with room, and each core holds at most 2 CTAs it has not yet started.
- The KMU-to-core lanes and the credit returns are 1-cycle register slices. Each cluster's L2 connects directly to the shared L3.
- Each kernel launch is a separate simulator `run()`. Between launches, everything except the L3 and DRAM is reset, and host-side work takes zero simulated cycles. Stock SimX therefore does not model the gap between kernels. We measure launch overhead *within* each kernel instead (definition below).

### Vortex changes (SimX only)
1. **Link model:**
   - Configurable latency on the KMU lanes and credit returns (control link).
   - A delay buffer with a bandwidth limit on each cluster-to-L3 path (data link).
   - Byte and message counters on each link.
2. **Dispatch modes in the KMU:**
   - The existing dynamic global dispatch (coordinator).
   - A new static per-chiplet partition (local-view baseline), where each chiplet walks a fixed share of the grid.
   - The per-core launch buffer depth becomes configurable.
3. **Instrumentation**, dumped to CSV:
   - Per-kernel core-idle cycles at kernel start and in the tail.
   - Per-chiplet busy and idle cycles.
   - Control vs. data bytes on each link.
4. **GEMM-chain harness:** a host program, built from the existing `sgemm` regression test, that launches N GEMMs back to back with each output feeding the next GEMM, and checks the final result.

### Builds
All builds have the same total number of cores and are evaluated at 2 and 4 chiplets.

| Build | Dispatch | What crosses the link |
|---|---|---|
| Monolithic (reference) | Stock global KMU, no link delays | Nothing |
| Local view (baseline) | One KMU per chiplet, static share of the grid | Kernel descriptor, once per chiplet per launch |
| Coordinator (ours) | Global dynamic KMU over the control link | Every CTA message and credit return |

The baseline sends *less* control traffic over the links than our design, so the comparison isolates whether the global view is worth a link crossing on every CTA.

### Benchmarks
GEMM chains whose length mimics network depth. Small GEMM sizes match small-batch inference, where launch overhead matters most, and keep simulation time manageable. The same binaries run unmodified on every build, and outputs are checked for correctness.

## 4. Expected outcome

**Deliverables**
- A configurable multi-chiplet Vortex in SimX (control-link and data-link models, two dispatch modes).
- A GEMM-chain benchmark and its counters.
- A study comparing the coordinator with the local-view baseline and the monolithic reference across link settings.
- A report stating which claims hold and under what conditions.

**Metrics**
- End-to-end cycles per GEMM and per chain.
- **Launch overhead per GEMM:** core-idle cycles at the start of each kernel (waiting for the first CTA) plus the tail (waiting for the last CTAs to finish).
- Per-chiplet idle time.
- Inter-chiplet traffic, split into control and data bytes.

**Experiments (sweeps)**
- Control-link latency; data-link latency and bandwidth.
- Per-core launch buffer depth: 1, 2, 4, 8 CTAs.
- Chiplet count: 2 vs. 4 at equal total cores.
- GEMM size and chain length.
- **Imbalance cases:**
  - Grids that do not divide evenly across cores.
  - Chains that mix GEMM shapes.
  - One chiplet with a slower data link.

A clear result is one of two outcomes: the coordinator reduces launch overhead and runtime (and we can say under which link settings and imbalance levels), or it does not and we can say why.

## 5. Stretch goals and scope

**Stretch goals** (only after the core study is complete, in order):
1. **On-device kernel queue.** The coordinator holds the whole GEMM chain and launches GEMM N+1 as soon as every CTA of GEMM N has completed, with no host round trip. This needs:
   - A CTA-completion signal back to the KMU (credits currently return when a CTA is accepted, not when it finishes).
   - A way for the host to enqueue several kernel descriptors.

   To keep the comparison fair, caches must stay warm across kernels in the baseline too.
2. **Data-aware placement.** The coordinator places each CTA on the chiplet that owns the data it uses. This needs a home chiplet for each memory address, which is a larger change.

**Out of scope**
- Area, synthesis and cost analysis of the coordinator die (argued qualitatively only).
- A sync-ownership directory (LRM-GPU style).
- RTL changes.

## 6. Milestones

| Week | Dates | Goal |
|---|---|---|
| 1 | Nov 11–17 | Vortex built; `sgemm` running on 2 and 4 clusters; GEMM-chain harness; link latency settings in place |
| 2 | Nov 18–24 | Both dispatch modes and the counters working. **Checkpoint 1:** basic multi-chiplet build working at 2 and 4 chiplets |
| 3 | Nov 25–Dec 1 | Sweeps for claims 1–3. Start stretch goal 1 only if the sweeps are done |
| 4 | Dec 2–8 | Remaining sweeps, plots and report. **Submission:** both builds running, with comparison data |

**Proposed split**
- Arjun: link model and counters.
- Ernest: KMU dispatch modes, then the kernel queue if time allows.
- Shared: setup, GEMM-chain harness, sweeps and report.

## 7. Risks and questions

**Risks**
- **Static and dynamic dispatch may perform about the same** on uniform GEMMs with identical chiplets. *Mitigation:* the imbalance cases are part of the core sweeps. "A global view only helps under imbalance" is still a useful finding.
- **The coordinator may show no measurable effect.** *Mitigation:* first find the regime where launch overhead is a large share of runtime (small GEMMs, slow links, more chiplets). Then characterize the result either way.
- **Simulation time.** *Mitigation:* small GEMMs, a limited set of configurations, sweeps scripted early and run in parallel.
- **Version drift** between the course Docker image and the public Vortex repository. *Mitigation:* develop against one version only.

**Questions for the instructor**
- Is a static per-chiplet partition a fair "local view" baseline, or should we model a specific product's dispatch scheme?
- Are there recommended latency and bandwidth values for UCIe-class die-to-die links?
- Is a qualitative argument for the area and cost side acceptable, given the SimX-only scope?
- What literature are we missing?

## References

- Arunkumar, Akhil, et al. "MCM-GPU: Multi-chip-module GPUs for continued performance scalability." ISCA 2017.
- Milic, Ugljesa, et al. "Beyond the socket: NUMA-aware GPUs." MICRO 2017.
- Kim, Hyojong, et al. "CODA: Enabling co-location of computation and data for multiple GPU systems." ACM TACO 15.3 (2018).
- Khairy, Mahmoud, et al. "Locality-centric data and threadblock management for massive GPUs." MICRO 2020.
- Feng, Yuan, et al. "Barre Chord: Efficient virtual memory translation for multi-chip-module GPUs." ISCA 2024.
- Chen, Zhiqiang, et al. "A deadlock-free bridge module for inter-chiplet cache-coherent communication in an open chiplet ecosystem." HPCA 2026.
- Zhong, et al. "LRM-GPU: Alleviating synchronization overhead for multi-chiplet GPU architecture." HPCA 2026.
- Chung, Euijun, Jae Hyung Ju, and Hyesoon Kim. "Making locality-aware GEMM compatible with page-granularity placement on chiplet GPUs." arXiv:2606.11718 (2026).
- Abdolrashidi, Amir Ali, et al. "BlockMaestro: Enabling programmer-transparent task-based execution in GPU systems." ISCA 2021.
- NVIDIA. CUDA Graphs and Programmatic Dependent Launch (CUDA Programming Guide).
