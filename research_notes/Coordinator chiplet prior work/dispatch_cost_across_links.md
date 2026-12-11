# The cost of GPU work dispatch, and of per-CTA dispatch and control traffic across die-to-die links

Notation used throughout:
- **[VERIFIED]**: read in the primary source (paper text, vendor doc, or simulator source code) during this session. Numbers are quoted with units.
- **[SECONDARY]**: taken from a search-result summary, an aggregator, or a secondary write-up, and not read in the primary source. Check before citing in the report.
- **[INFERRED]**: my own reasoning or arithmetic from cited facts.
- Relevance grade for the coordinator-chiplet design (a central die sends every CTA over a D2D link):
  - **DIRECT**: directly measures or models this.
  - **RELATED**: measures or models a nearby quantity (per-kernel cross-die control, hierarchical dispatch, per-WG dispatch messages, launch costs).
  - **BACKGROUND**: general front-end or launch context.

**Headline: no source found earns DIRECT.** I found no paper, measurement or simulator study that measures or models what it costs to send *every* CTA/workgroup dispatch across a die-to-die or inter-chip link.

---

## Q1. Has anyone measured or modelled dispatch/launch latency or control-message traffic across die-to-die links in a multi-die GPU or accelerator?

### Takeaway
No one, as far as I can find, has measured or modelled per-CTA dispatch messages crossing a chiplet link. The project's claims (1), that per-CTA dispatch over a slow link is cheap with 1–2 CTAs buffered ahead, and (2), that control bytes are a small share of link bytes, are therefore **neither established nor contradicted**. They are untested.

The closest prior work points the other way on design choice, though not on measured cost:
- Shipping multi-die GPUs keep a scheduler and dispatch engines on every compute die (MI300X: an HWS and 4 ACEs per XCD).
- Academic chiplet-GPU simulators cross the chiplet link only once per kernel. CPElide does this with a global CP and per-chiplet local CPs, and calls the control-message overhead "negligible" because "there are few messages".
- AMD Research's 2026 megakernel runtime for MI350X (Fleet) deliberately keeps task dispatch inside each XCD to avoid cross-die coherence latency.

### Cited Findings

**Closest academic models of cross-chiplet front-end control (RELATED)**
- **CPElide (Dalmia, Kumar, Sinclair; MICRO 2024)** [VERIFIED; RELATED, the strongest match]. It proposes a global command processor (CP) plus a local CP per chiplet.
  - Kernels are split statically: "We use static, kernel-wide WG partitioning to divide a kernel's WGs into groups… These groups are sent to individual chiplets, where the local CP's local dispatcher round robin schedules them onto individual CUs."
  - Simulated control-link and CP parameters: "the modeled local/global CP latency is 2 µs… The CPs frequency is 1.5 GHz… the CPs private memory's access latency is 31 cycles… The global CP and local CP are connected via high bandwidth crossbar, with 65 cycles of unicast latency and 100 cycles of broadcast latency. We factor this overhead into CPElide. However, since there are few messages and communication only happens at the start of some kernels, the overall impact is negligible."
  - Critical-path control messages are modelled: "The local CPs will not launch WGs from the next kernel until the appropriate acknowledgments for acquires and releases are received by the global CP, which then sends a 'launch enable' message to the local CPs… we model their overhead."
  - Simulator: gem5 v21.1, 2–7 chiplets, baseline "Static Kernel Partitioning".
  - It also states, citing an AMD patent application: "Modern chiplet-based GPUs have a local, per-chiplet CP and elect one of these local CPs to manage work across the GPU." — [CPElide PDF](https://pages.cs.wisc.edu/~sinclair/papers/pdalmia-cpelide-micro24.pdf)
  - **Relevance:** per-kernel, not per-CTA, cross-chiplet messaging. The 65/100-cycle crossbar latencies are a usable precedent for a control-link latency parameter.
- **CAQS / "NUMA-Aware Queue Scheduler for Multi-Chiplet GPUs" (Surawar, UW–Madison MS thesis, Dec 2024)** [VERIFIED; RELATED]. It reuses the same parameters: "The global CP and local CP are connected via a high bandwidth crossbar, with 65 cycles of unicast latency and 100 cycles of broadcast latency. Similar to CPElide and prior work, the modeled local/global CP latency is 2 µs." Its baseline queue scheduler assigns whole kernels to chiplets round-robin ("Kernel2 is scheduled on Chiplet 1 following the baseline's round robin queue scheduling policy"). — [thesis PDF](https://pages.cs.wisc.edu/~sinclair/papers/nsurawar-msThesis-2024.pdf)
- **CDS: Deadline-Aware, Multi-Chiplet GPU Scheduler in gem5 (Anand, Swift, Sinclair; gem5 Users' Workshop 2026)** [VERIFIED at abstract level; RELATED].
  - It is a two-level scheduler in which "both local and global CPs monitor chiplet-level resources".
  - It uses "next-kernel prefetching" to "eliminate communication delays between consecutive kernels within the same stream". This is a kernel-granularity run-ahead buffer.
  - The abstract gives no latency numbers. The full paper is listed as available from June 2027. — [NSF PAR record](https://par.nsf.gov/biblio/10692913-cds-deadline-aware-multi-chiplet-gpu-scheduler-gem5)

**Real multi-die hardware evidence (RELATED)**
- **Fleet: Hierarchical Task-based Abstraction for Megakernels on Multi-Die GPUs (Chowdhary et al., AMD Research; arXiv 2604.15379, Apr 2026)** [VERIFIED; RELATED, the closest real-hardware study].
  - A persistent kernel on MI350X runs "one workgroup per XCD [that] serves as a scheduler… CUs occupied by scheduler blocks (8 of 256 CUs (3.1%) in MI350) are unavailable for computation."
  - Dispatch stays local by design: "Scheduler → worker dispatch (L2-local). Each scheduler assigns tasks to workers on its own XCD… these accesses resolve in the local L2 cache without cross-XCD coherence."
  - The authors explain why: "Since Fleet replaces hardware-based work-dispatch mechanisms with scheduler threads running on CUs, synchronization costs directly impact dispatch throughput… on chiplet architectures like MI350X, a device-scope atomic must be visible across all eight XCDs… This requires coherence traffic over the inter-chiplet fabric, inflating atomic latency compared to an L2-local operation."
  - Cross-XCD signalling is amortized: only the last worker on each XCD issues a fence and updates the global counter.
  - On dispatch stalls: "we observe that workers rarely stall waiting for task assignment in our designs. However, in designs with very short executing tasks, scheduling overhead might become more significant." No dispatch-latency number is given.
  - Task sizes: Linear tasks take "∼104K" cycles and Attention tasks "∼3.8K" cycles.
  - Results: Fleet achieves "1.3–1.5× lower decode latency than vLLM at batch sizes 1–8". The chiplet-unaware Mirage persistent-kernel baseline is "1.34× faster than vLLM at bs=1 (7.83 vs. 10.51 ms) due to persistent kernel launch overhead elimination". vLLM issues "almost 250 launches per decode token across 36 layers". — [arXiv 2604.15379](https://arxiv.org/abs/2604.15379)
- **AMD MI300X SPX-mode dispatch** [VERIFIED; RELATED].
  - "In the SPX mode, workgroups launched to the device are distributed round-robin to the XCDs in the device", and the programmer cannot choose the XCD.
  - CPX mode offers "additional small savings for kernel launch". No numbers are given. — [AMD ROCm blog: compute and memory partition modes](https://rocm.blogs.amd.com/software-tools-optimization/compute-memory-modes/README.html)
- **AMD CDNA 3 white paper** [VERIFIED; RELATED]: "each XCD contains a shared set of global resources such as the scheduler, hardware queues, and four Asynchronous Compute Engines (ACE) that send compute shader workgroups to the Compute Units." The dispatch hardware is therefore replicated on every compute die. The white paper does not say how the SPX round-robin across XCDs is coordinated. — [CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)
- **Chips and Cheese, "Testing AMD's Giant MI300X" (June 2024)** [VERIFIED; RELATED for link latency, BACKGROUND for dispatch].
  - The article does **not** measure kernel launch latency or workgroup dispatch rate.
  - Global-memory atomic "core-to-core" latency "ranges from about 116 ns to 202.5 ns depending on which pair of workgroups are exchanging data". The higher values "likely correspond to workgroups located on different XCDs", which is the author's inference.
  - Infinity Cache latency is "around 218 ns". — [Chips and Cheese](https://old.chipsandcheese.com/2024/06/25/testing-amds-giant-mi300x/)
- **NVIDIA B200 two-die cross-die penalty** [SECONDARY; BACKGROUND]. SemiAnalysis infers a die-to-die L2 latency penalty of "roughly 300 cycles" from bimodal SM-to-L2 pointer-chase latencies; it is an inference, not a direct link measurement. Chips and Cheese judged the cross-die penalty "small". Neither measures dispatch. — [SemiAnalysis](https://newsletter.semianalysis.com/p/dissecting-nvidia-blackwell-tensor); [Chips and Cheese B200](https://old.chipsandcheese.com/?p=37649)
- **Intel Data Center GPU Max (two-stack) "implicit scaling"** [SECONDARY; RELATED]: at kernel launch, the root-device driver distributes the work across the stacks. This is again a static or driver-level split, not per-workgroup cross-die dispatch. — [Intel oneAPI GPU Optimization Guide: Implicit Scaling](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2025-2/implicit-scaling-introduction.html)
- **MGvm (MICRO 2022, MCM-GPU virtual memory)** [SECONDARY; BACKGROUND]: "The GPU driver decides the allocation of CTAs to chiplets", using LASP static analysis. — [MGvm PDF](https://www.csa.iisc.ac.in/~arkapravab/papers/MICRO22_MGvm.pdf)

**Multi-GPU control-synchronization measurements (RELATED, inter-chip rather than inter-die)**
- **Zhang, Wahib, Zhang, Matsuoka, "A Study of Single and Multi-device Synchronization Methods in Nvidia GPUs" (arXiv 2004.05371, IPDPS 2020)** [VERIFIED; RELATED].
  - Table I, V100, kernel-fusion method: launch overhead is 1081 ns (traditional `<<<>>>`), 1063 ns (cooperative) and 1258 ns (cooperative multi-device).
  - "Kernel total latency" of a null kernel is 8888 ns, 10248 ns and 10874 ns respectively.
  - Multi-grid (multi-GPU) synchronization latency on a DGX-1 depends on grid size and GPU count. P100 over PCIe performs worse than V100 over NVLink, and the authors tie the step changes at 2–5 versus 6–8 GPUs to the NVLink topology.
  - The Fig. 8 heat-map values span about 18.7–71.9. The units were not captured in my extraction and are probably µs (INFERRED). — [arXiv 2004.05371](https://arxiv.org/abs/2004.05371)

**Bottom line for claims (1) and (2)**
- AQL kernel-dispatch packets are 64 bytes and describe an entire grid [SECONDARY]. Today's control traffic is per-kernel; per-CTA messages are a different design point. — [ROCm Code Object Format doc](https://rocmdoc.readthedocs.io/en/latest/ROCm_Compiler_SDK/ROCm-Codeobj-format.html); gem5 also defines `AQL_PACKET_SIZE` as 64 ([gem5 hsa_packet_processor.hh](https://gem5.googlesource.com/public/gem5/+/master/src/dev/hsa/hsa_packet_processor.hh)) [SECONDARY]

### Inferences
- **[INFERRED] Claim (1) is not contradicted.**
  - Measured cross-die latencies are about 0.1–0.3 µs: MI300X cross-workgroup atomics at 116–202.5 ns, and B200 at about 300 cycles (secondary).
  - Prior multi-chiplet simulators assume control-link latencies of about 65–100 cycles.
  - CTA run times are much longer: Fleet's linear tasks take about 104K cycles and attention tasks about 3.8K cycles.
  - By Little's law, a CU that keeps 1–2 CTAs queued hides a link round trip whenever RTT plus coordinator processing is shorter than about 1–2 CTA durations. That holds comfortably for long CTAs. It is marginal only for very short CTAs (sub-µs elementwise kernels) and for the first wave of each kernel, where nothing can be buffered unless the next kernel's CTAs are pre-sent.
  - Fleet's own caveat ("in designs with very short executing tasks, scheduling overhead might become more significant") is the one primary-source warning in this direction.
- **[INFERRED] Claim (2) is plausible but unquantified in the literature.**
  - At 100 B per CTA, a GEMM CTA that streams megabytes of tiles has a control share below 0.01%.
  - A memory-bound elementwise CTA that moves about 8 KB (256 threads × 4 elements × 4 B × read+write) has a share of about 1%.
  - Per-CTA messaging still multiplies control bytes by roughly the CTA count compared with a single 64 B per-kernel AQL packet. For example, 10,000 CTAs × 100 B = 1 MB per kernel. The report should present this as "large relative to per-kernel control, small relative to data".
- **[INFERRED] The field's revealed preference is hierarchical dispatch with only per-kernel or per-event traffic crossing dies:**
  - MI300X: per-XCD HWS and ACEs
  - CPElide, CAQS and CDS: per-kernel global-to-local CP messages
  - Fleet: per-XCD software schedulers and one fence per XCD per event
  - Intel: driver-level split

  Nobody has published the alternative (central per-CTA dispatch with run-ahead buffers) together with a cost model. That gap is the project's novelty, and it means the project cannot cite prior work to establish claims (1) and (2).

### Gaps
- I found no microbenchmark of MI300X/MI350X workgroup dispatch rate, or of per-XCD dispatch latency. Chips and Cheese did not test it, and AMD's blog gives no numbers.
- How SPX-mode round-robin across XCDs is implemented is undocumented. Either one CP or leader sends per-WG messages, or each XCD's ACEs process the same AQL packet and pick every eighth WG. CPElide cites an AMD patent application (US 2023/0376318 A1) for an "elected leader CP", but patents are out of scope.
- I found no measurement of NVIDIA B200 CTA dispatch across its two dies, and no public description of whether its work distributor is replicated per die.
- The MGPUSim ISCA 2019 paper's multi-GPU "unified GPU" dispatch model was not read in the primary source (the Medium post returned 403). See Q2 for MGPUSim's source code.
- The Fig. 8 units in Zhang et al. were not confirmed.

---

## Q2. What is known about GPU front-end microarchitecture and its throughput and latency (CTA dispatch rate, CP latency, kernel launch latency, ramp-up and tail)?

### Takeaway
- **Kernel launch latency is well measured:** about 1–2 µs of launch overhead on V100 and H100, about 5–10 µs end-to-end for a null kernel, about 20 µs for Kepler-era device-side launch, and 5–30 µs as the range cited in the academic literature.
- **CTA dispatch rate and per-CTA dispatch latency on real GPUs are essentially unmeasured** in public sources.
- **Mainstream simulators treat per-CTA dispatch as nearly free:**
  - GPGPU-Sim/Accel-Sim: TB launch latency of 0 cycles and up to 1 CTA per cluster per cycle.
  - gem5 AMD GPU model: one WG per CU per cycle, with no per-WG latency after a 4.4 µs packet-processing delay.
  - MGPUSim: the only one that sends an explicit per-WG MapWGReq message, with about 1 cycle per wavefront of dispatcher occupancy.

### Cited Findings

**Front-end microarchitecture (BACKGROUND)**
- AMD CDNA command processor [VERIFIED; BACKGROUND]. The CP fetcher (CPF) "Fetches commands out of memory to hand them over to the CPC". The packet processor (CPC) is firmware on a microcontroller that decodes packets and, for kernels, passes work on for scheduling. On CDNA 4, "The ADC is responsible for sending workgroups from the command processor to the workgroup manager". The page gives no throughput or latency numbers. — [ROCm Compute Profiler: Command processor](https://rocm.docs.amd.com/projects/rocprofiler-compute/en/latest/conceptual/cdna/command-processor.html)
- AMD workgroup manager (SPI) [SECONDARY; BACKGROUND]. The SPI accepts dispatched work from the CP and schedules wavefronts onto WGPs. The profiler exposes a "Wave Dispatch Rate" (average wavefronts dispatched per active cycle); "Values greater than one indicate parallel dispatch across multiple shader engines". This implies per-shader-engine dispatch pipes. — [ROCm Compute Profiler: SPI](https://rocm.docs.amd.com/projects/rocprofiler-compute/en/latest/conceptual/rdna/spi.html)
- CPElide's background section [VERIFIED; BACKGROUND]: "WG schedulers issue all WGs from a kernel in round-robin fashion across the available CUs before switching to another kernel." — [CPElide](https://pages.cs.wisc.edu/~sinclair/papers/pdalmia-cpelide-micro24.pdf)

**Kernel launch latency measurements (BACKGROUND/RELATED)**
- **V100** [VERIFIED]: 1081 ns launch overhead and 8888 ns null-kernel total latency. The authors note that launch overhead "is far smaller" than the commonly quoted null-kernel time. — [Zhang et al., arXiv 2004.05371](https://arxiv.org/abs/2004.05371). The companion ICPP 2019 poster, "Understanding the Overheads of Launching CUDA Kernels", is the same group's earlier work [SECONDARY]. — [poster abstract](https://www.hpcs.cs.tsukuba.ac.jp/icpp2019/data/posters/Poster17-abst.pdf)
- **H100** [VERIFIED via the fetched page]: a dummy kernel "running on a CUDA stream incurs a launch cost of about 2.1 microseconds", and about 1.3 µs with CUDA Graphs. The authors budget about 5 µs of stall per kernel boundary (launch, stragglers and memory latency). For a 512-block kernel on a 148-SM B200 they show a tail that leaves "80 empty SM's at the end". — [Hazy Research, "Look Ma, No Bubbles!" (May 2025)](https://hazyresearch.stanford.edu/blog/2025-05-27-no-bubbles)
- **Ranges used in academic work** [VERIFIED in BlockMaestro]: "Prior works have found that each kernel launch can incur an overhead of 5 − 30µs". BlockMaestro uses "the average baseline launch overhead of 5µs". — [BlockMaestro, ISCA 2021](https://cs.ucr.edu/~ajaha004/files/BlockMaestro.pdf)
- **NVIDIA material** [SECONDARY]:
  - The CUDA Graphs blog measured about 3.8 µs per kernel including overhead, against 2.9 µs of kernel execution, for short kernels launched back-to-back. — [NVIDIA blog, CUDA Graphs](https://developer.nvidia.com/blog/cuda-graphs/)
  - NVIDIA's guidance suggests budgeting about 1–5 µs per kernel. — [NVIDIA DL CUDA Graph docs](https://docs.nvidia.com/dl-cuda-graph/cuda-graph-basics/quantitative-benefits.html)
  - An Nsight Systems article shows about 20 µs API-to-execution launch latency in one V100 timeline. — [NVIDIA Nsight blog](https://developer.nvidia.com/blog/understanding-the-visualization-of-overhead-and-latency-in-nsight-systems)
- **CUDA Graphs are not free** [SECONDARY]: PyGraph found that 143 of 416 PyTorch2-generated CUDA Graphs hurt performance, mainly because of parameter-copy overheads. — [PyGraph, arXiv 2503.19779](https://arxiv.org/abs/2503.19779)

**LLM-decode launch and idle studies (BACKGROUND)**
- Fleet [VERIFIED]: about 250 kernel launches per decode token for Qwen3-8B under vLLM. Persistent execution alone gives 1.34× at bs=1. — [arXiv 2604.15379](https://arxiv.org/abs/2604.15379)
- TaxBreak [SECONDARY]: decomposes host overhead into framework, library and launch components. MoE models launch about 8–11× more kernels per output token than dense models. — [arXiv 2603.12465](https://arxiv.org/abs/2603.12465)
- lm-Meter [SECONDARY]: inter-kernel gaps cause more than 21% GPU idle time in on-device decode. — [arXiv 2510.06126](https://arxiv.org/abs/2510.06126)
- Mind the Memory Gap [SECONDARY]: CPU time between decode steps reaches up to 30% at batch 512 for OPT-1.3B. — [arXiv 2503.08311](https://arxiv.org/abs/2503.08311)

**Front-end modelling in simulators (RELATED: it shows what the community assumes)**
- **GPGPU-Sim / Accel-Sim** [VERIFIED from source].
  - Options `-gpgpu_kernel_launch_latency` ("Kernel launch latency in cycles. Default: 0") and `-gpgpu_TB_launch_latency` ("thread block launch latency in cycles. Default: 0").
  - The tested configs SM7_QV100, SM86_RTX3070 and SM90_H100 all set `-gpgpu_kernel_launch_latency 5000` and `-gpgpu_TB_launch_latency 0`.
  - The latency is charged once up front: `m_kernel_TB_latency = g_kernel_launch_latency + num_blocks() * g_TB_launch_latency`, decremented per cycle, and the kernel is not selected for CTA issue until it reaches 0. It is a serialized lump, not pipelined per-CTA latency.
  - CTA issue: each SIMT-core cluster issues at most one CTA per cycle (`issue_block2core` breaks after the first issue), and all clusters are polled every cycle. With 80 single-SM clusters on QV100, that is up to 80 CTAs per cycle with zero transport latency. — Sources: [gpgpusim.config (QV100)](https://github.com/accel-sim/gpgpu-sim_distribution/blob/dev/configs/tested-cfgs/SM7_QV100/gpgpusim.config), [abstract_hardware_model.cc](https://github.com/accel-sim/gpgpu-sim_distribution/blob/dev/src/abstract_hardware_model.cc), [gpu-sim.cc](https://github.com/accel-sim/gpgpu-sim_distribution/blob/dev/src/gpgpu-sim/gpu-sim.cc), [shader.cc](https://github.com/accel-sim/gpgpu-sim_distribution/blob/dev/src/gpgpu-sim/shader.cc)
- **gem5 AMD GPU model** [VERIFIED from source].
  - The HSA packet processor uses `pktProcessDelay = Param.Tick(4400000, "Packet processing delay")`, which is 4.4 µs at gem5's 1 ps tick. The comment says the value "was obtained empirically on Kaveri hardware via the KPS benchmark from ATMI".
  - `Shader::dispatchWorkgroups` walks all CUs each dispatcher tick and dispatches one WG to every CU that has resources. That allows up to n_CU WGs per cycle with no per-WG latency. — [HSADevice.py](https://github.com/gem5/gem5/blob/stable/src/dev/hsa/HSADevice.py), [shader.cc](https://github.com/gem5/gem5/blob/stable/src/gpu-compute/shader.cc)
- **MGPUSim v4** [VERIFIED from source; RELATED]. Its CP dispatcher sends an explicit `MapWGReq` message per workgroup to the target CU over a simulated port. After each send the dispatcher is busy for `latencyTable[#wavefronts]` cycles: `{1, 4,4,4,4, 5,6,7,8, …, 16}`, so a 4-wave WG costs 4 cycles and a 16-wave WG 16 cycles, about 1 wavefront per cycle. `constantKernelOverhead` is 0. The default algorithm is "partition", which gives each CU a contiguous chunk of ceil(numWG/numCU) WGs; "round-robin" and "greedy" are also available. It is the only mainstream simulator found that represents per-WG dispatch as a message, so its port latency could be configured as a link latency. — [builder.go](https://github.com/sarchlab/mgpusim/blob/v4/amd/timing/cp/internal/dispatching/builder.go), [dispatcher.go](https://github.com/sarchlab/mgpusim/blob/v4/amd/timing/cp/internal/dispatching/dispatcher.go), [partition.go](https://github.com/sarchlab/mgpusim/blob/v4/amd/timing/cp/internal/dispatching/partition.go)
- **MGPUSim dispatcher refactor** [SECONDARY]. An Akita blog post describes the older scheme ("each dispatcher sent a map request to a compute unit and waited for an acknowledgment") and the move of dispatchers into the CP as sub-components that share a CU resource pool. No cycle counts are given. — [Medium/Akita](https://medium.com/akita-simulation/refactoring-mgpusim-work-group-dispatching-mechanism-ca8ab433d32a)

### Inferences
- [INFERRED] Measured kernel-launch costs of about 1–10 µs are an order of magnitude or more above plausible D2D link latencies of about 0.1–0.3 µs. In the coordinator design, a per-kernel cost (host to coordinator) is therefore likely to dominate any per-CTA link cost, provided CTAs are pipelined and buffered.
- [INFERRED] Because GPGPU-Sim and gem5 treat per-CTA dispatch as free (zero TB latency, many CTAs per cycle), results from those simulators implicitly assume an ideal front end. The project's explicit link-latency and credit model, and MGPUSim's per-WG messages, are the exceptions. This makes a useful framing point for the report.
- [INFERRED] The 5000-cycle kernel launch latency in the Accel-Sim tested configs is about 3–4 µs at roughly 1.4–1.8 GHz, consistent with the measured 1–5 µs range.

### Gaps
- I found no measured CTA dispatch rate (CTAs per cycle per GPC or SE) or per-CTA dispatch latency for any NVIDIA or AMD GPU in a primary source. The Volta/Turing "Dissecting" microbenchmark papers (Jia et al.) were not checked in this pass.
- I found no published measurement of first-CTA ramp (time from kernel start to all SMs busy) on recent GPUs. The tail effect is documented only qualitatively (Hazy's "80 empty SMs").
- The ICPP 2019 poster's full numbers were not read.

---

## Q3. What do device-side and hardware-managed launch and dependent-kernel launch say about front-end cost, and does any place the front end on a separate die?

### Takeaway
A decade of proposals exists to cut front-end cost:
- DTBL (2015), LaPerm (2016) and SPAWN (2017) for device-side launch
- Wireframe (2017) and BlockMaestro (2021) for TB-level dependency resolution with pre-launch
- CUDA Graphs and PDL, the shipping mechanisms
- persistent megakernels (Hazy 2025, Mirage MPK, Fleet 2026)

They agree that kernel-granularity launch costs µs and that TB-granularity scheduling in hardware is cheap. **None places the front end on a separate die or models link latency between the scheduler and the SMs.** Fleet comes closest by building a hierarchical, per-die software front end on a real multi-die GPU.

### Cited Findings
- **CUDA Dynamic Parallelism launch cost model** [VERIFIED in SPAWN; RELATED].
  - SPAWN (Tang et al., HPCA 2017) simulates CDP with "Latency = Ax + b where A is 1721 cycles, b is 20210 cycles, x is number of child kernels launched per warp". The model is cited from Wang and Yalamanchili, IISWC 2014.
  - Config: 1.4 GHz, 13 SMXs, "16 CTAs/SMX, 32 HWQs across all SMXs".
  - SPAWN throttles child launches based on estimated "launch overhead and queuing latency". — [SPAWN PDF](https://par.nsf.gov/servlets/purl/10048265)
  - BlockMaestro restates this: "The widely used CDP kernel launch latency model… is based on Kepler and estimates a CDP kernel launch overhead of 20µs, significantly greater than modern host-side kernel launch times (5µs)". It re-models CDP launch at 3 µs ("removing the kernel launch API call overhead (2µs)"). — [BlockMaestro](https://cs.ucr.edu/~ajaha004/files/BlockMaestro.pdf)
- **DTBL (Wang, Rubin, Sidelnik, Yalamanchili; ISCA 2015)** [SECONDARY; RELATED]. Dynamically spawned thread blocks are coalesced into existing kernels. The paper argues that TB launch overhead is "considerably smaller" than kernel launch because it avoids the long SMX → KMU → Kernel Distributor path. A BFS iteration can trigger about 3K device kernel launches under CDP. — [CASL page](https://casl.gatech.edu/publications/dynamic-thread-block-launch-a-lightweight-execution-mechanism-to-support-irregular-applications-on-gpus)
- **BlockMaestro (Abdolrashidi et al., ISCA 2021)** [VERIFIED; RELATED].
  - "By pre-launching dependent kernels, we are able to mask kernel launch overheads… thread blocks (TBs) of pre-launched dependent kernels are not executed until thread block-level data dependencies are resolved."
  - It adds command-queue reordering to increase pre-launch opportunities.
  - The hardware sits in the TB scheduler: dependency-list buffers of "28 × 32 = 896 entries" and a parent-counter buffer, "a storage overhead of about 22KB".
  - Results: an average speedup of 51.76% (up to 2.92×). Against the CDP baseline in its Fig. 14, Wireframe reaches a "geomean speedup of 36.8%".
  - It has no multi-GPU or chiplet content (0 matches). — [BlockMaestro PDF](https://cs.ucr.edu/~ajaha004/files/BlockMaestro.pdf)
- **Programmatic Dependent Launch (PDL)** [VERIFIED, abstract level; RELATED]. Rebuilding the ThunderKittens megakernel as separate kernels and overlapping startup with PDL "reduce[s] decode-step latency by 5.7% in TK". Separate kernels "must acquire their full CTA footprint before initializing", which limits overlap. — [Qiang et al., "Understanding GPU Megakernels: Why Residency Can Mislead", arXiv 2611.00495 (Oct 2026)](https://arxiv.org/abs/2611.00495). The CUDA Programming Guide's PDL section was not read; only its table of contents was retrieved. — [CUDA Programming Guide](https://docs.nvidia.com/cuda/cuda-c-programming-guide/index.html)
- **Persistent megakernels** [VERIFIED; RELATED].
  - Hazy's Llama-1B megakernel uses an on-GPU interpreter in which each SM runs a pre-scheduled instruction sequence, with dependencies tracked by global-memory counters. It reports about 78% of H100 memory bandwidth, against at most about 50% for vLLM and SGLang.
  - Its B200 forward-pass breakdown lists about 80 µs of "setup and other overhead" (instruction barriers, page bookkeeping) out of about 600 µs. — [Hazy Research](https://hazyresearch.stanford.edu/blog/2025-05-27-no-bubbles)
  - Fleet ports Mirage MPK to MI350X and adds per-XCD schedulers (Q1). — [arXiv 2604.15379](https://arxiv.org/abs/2604.15379)
- **Front end on a separate die?** [VERIFIED by absence in the sources read]:
  - DTBL, SPAWN, BlockMaestro, PDL and the megakernels all assume a monolithic front end.
  - CPElide, CAQS and CDS place a global CP in a multi-chiplet GPU but send only per-kernel messages across chiplets (Q1).
  - I found no proposal that physically separates the CTA scheduler from the SMs across a D2D link.

### Inferences
- [INFERRED] BlockMaestro's pre-launch and CDS's next-kernel prefetching are the closest published analogues of the project's run-ahead CTA buffering, but at kernel granularity. The project applies the same latency-hiding idea at CTA granularity across a link, which can be presented as a natural extension rather than as already established.
- [INFERRED] Megakernel results show that a software, on-GPU front end can beat the hardware front end in the launch-bound regime (Mirage 1.34× over vLLM at bs=1). Fleet then shows that on multi-die hardware the software front end should itself be per-die. Evidence on whether a global (cross-die) software scheduler would be too slow is indirect: cross-XCD atomics "inflat[e] atomic latency".

### Gaps
- LaPerm (ISCA 2016) and Wireframe (MICRO 2017) were not read in the primary source.
- The DTBL paper's own TB-launch latency numbers were not retrieved; the PDF I fetched was SPAWN.
- I found no measurement of PDL's per-kernel savings in µs, or of hardware work-queue/AQL packet-processing latency on CDNA 3/4. gem5's 4.4 µs is from Kaveri, an older APU.

---

## Q4. Has anyone studied hierarchical dispatch (a global distributor plus per-die local schedulers), dispatch credit or buffering depth, or CTA prefetch/run-ahead buffering to hide dispatch latency?

### Takeaway
Hierarchical dispatch is well established:
- MI300X hardware, with an HWS and ACEs per XCD
- CPElide, CAQS and CDS (global CP plus local CPs, in gem5)
- Fleet (a per-XCD software scheduler on MI350X)

In all of them the global level hands out work per kernel, per chiplet-task or per event, never per CTA. **No study was found of per-CU CTA credit/buffer depth or of CTA-level run-ahead to hide dispatch latency.** Run-ahead exists only at kernel granularity (BlockMaestro pre-launch, CDS next-kernel prefetch, PDL).

### Cited Findings
- **CPElide's two-level CP** [VERIFIED; RELATED].
  - "The global CP acts as the interface with the host and dispatches work across chiplets… In addition to managing local scheduling decisions, our local CPs also pass runtime information back to the global CP."
  - The local CPs "have access to dynamic, micro-second scale information about their chiplet, which they communicate to the global CP".
  - The global-to-local link is a crossbar with 65-cycle unicast and 100-cycle broadcast latency.
  - Its tables need about 2 KB for 4 chiplets and fit in CP private memory. — [CPElide](https://pages.cs.wisc.edu/~sinclair/papers/pdalmia-cpelide-micro24.pdf)
- **CDS** [VERIFIED, abstract]: two-level (global and local CP) laxity-ordered scheduling with worst-fit chiplet selection, plus "next-kernel prefetching" to remove inter-kernel communication delays. — [NSF PAR](https://par.nsf.gov/biblio/10692913-cds-deadline-aware-multi-chiplet-gpu-scheduler-gem5)
- **Fleet** [VERIFIED].
  - Hierarchy: device-task → 8 chiplet-tasks (one per XCD) → CU-tasks round-robined by the per-XCD scheduler → wavefront-tasks.
  - The scheduler enqueues the next task into per-worker queues "concurrently with worker execution". This is a software run-ahead of depth at least one per worker, though the paper does not study the depth.
  - Per-chiplet tasks cut a layer's task count from 1,407 to 543 ("2.6× fewer"). At small batch sizes "the improvement comes entirely from reduced scheduling overhead: eight Chiplet-tasks per GEMM versus 96–256 CU-tasks in the Mirage baseline". — [arXiv 2604.15379](https://arxiv.org/abs/2604.15379)
  - **Relevance:** this is direct evidence that per-task dispatch overhead was measurable at decode scale on MI350X. That evidence comes from a software scheduler in HBM-backed queues, not from a hardware link.
- **MI300X hardware hierarchy** [VERIFIED]: per-XCD HWS, hardware queues and 4 ACEs (CDNA 3 white paper), with SPX round-robin of WGs across XCDs (AMD blog). — [CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf); [AMD ROCm blog](https://rocm.blogs.amd.com/software-tools-optimization/compute-memory-modes/README.html)
- **Software re-mapping around the static XCD round-robin** [SECONDARY; BACKGROUND]:
  - HipKittens' XCD swizzle remaps block IDs so chunks of consecutive IDs land on one XCD, with a reported 19% GEMM gain. — [HipKittens, arXiv 2511.08083](https://arxiv.org/abs/2511.08083)
  - SwizzlePerf: "By default, workgroups are assigned in a round-robin manner across XCDs". — [arXiv 2508.20258](https://arxiv.org/abs/2508.20258)
- **Kernel-level pre-launch** [VERIFIED]: BlockMaestro pre-launches dependent kernels and holds their TBs in the TB scheduler until dependencies resolve. — [BlockMaestro](https://cs.ucr.edu/~ajaha004/files/BlockMaestro.pdf)

### Inferences
- [INFERRED] The static round-robin of MI300X in SPX mode is the production example of the "per-chiplet static split" that the project's claim (3) argues against. Fleet and HipKittens both work around it in software, which is indirect evidence that placement control from a global view has value. Neither measures imbalance specifically.
- [INFERRED] The project's design of per-core credits with 1–2 CTAs buffered ahead has no direct precedent. The nearest precedents are:
  - Fleet's per-worker queues (depth unstudied)
  - the hardware practice of a CU holding multiple resident CTAs (occupancy), which already acts as a buffer whenever occupancy exceeds 1
  - kernel-level prefetch in CDS and BlockMaestro

### Gaps
- I found no sensitivity study of dispatch-buffer depth versus link latency in any GPU paper.
- Whether NVIDIA's GPC-level work distribution keeps per-GPC CTA queues, and how deep, is undocumented publicly.
- The full CDS paper is not yet available, so its prefetch depth and latency model are unknown.

---

## Q5. Are there analogues in other domains: task dispatch latency across chiplets in CPUs or accelerators, interrupt or doorbell latency across dies, or NoC control-traffic shares in multi-die systems?

### Takeaway
Only weak analogues turned up. Cross-die core-to-core latencies in chiplet CPUs (tens to a few hundred ns) and MI300X cross-XCD atomic latencies (up to about 200 ns) bound the one-way cost of a control message on a D2D link. No source quantified the control-traffic share of D2D bandwidth in any chiplet product.

### Cited Findings
- **MI300X cross-workgroup atomics** [VERIFIED; RELATED]: 116–202.5 ns, with the high end likely cross-XCD (the author's inference). — [Chips and Cheese](https://old.chipsandcheese.com/2024/06/25/testing-amds-giant-mi300x/)
- **AMD Zen CPUs** [SECONDARY; BACKGROUND]:
  - Intra-CCX core-to-core latency on the Ryzen 9 9950X is about 18.6–20.5 ns, and inter-CCD traffic "means taking a long trek through AMD's Infinity Fabric to the IOD and back out to the other CCD". — [AnandTech 9950X review](https://at-web1.www.anandtech.com/show/21524/the-amd-ryzen-9-9950x-and-ryzen-9-9900x-review/3)
  - Chips and Cheese notes that Zen 5's cross-cluster latencies regressed compared with earlier generations. — [Chips and Cheese 9950X](https://old.chipsandcheese.com/2024/08/14/amds-ryzen-9950x-zen-5-on-desktop/)
  - A user report on an EPYC 8534P gives typical cross-CCD CAS latency of about 250–300 ns, with spikes into the µs under load. This is anecdotal. — [LKML post](https://lkml.iu.edu/hypermail/linux/kernel/2604.3/10342.html)
- **Multi-GPU synchronization over NVLink versus PCIe** [VERIFIED; RELATED]: multi-grid synchronization latency grows with GPU count and follows the DGX-1 NVLink topology, and PCIe-connected P100s are worse than NVLink V100s. — [Zhang et al., arXiv 2004.05371](https://arxiv.org/abs/2004.05371)
- **AQL doorbell model** [SECONDARY; BACKGROUND]. A producer writes a 64-byte packet, atomically flips its format field from INVALID to KERNEL_DISPATCH, then rings the queue doorbell. This is a host-to-device control path whose costs feed the measured µs launch latencies. — [ROCm Code Object Format doc](https://rocmdoc.readthedocs.io/en/latest/ROCm_Compiler_SDK/ROCm-Codeobj-format.html)

### Inferences
- [INFERRED] With one-way D2D control latency around 100–300 ns and 1–2 CTAs buffered per core, per-CTA dispatch stays off the critical path whenever CTAs run longer than a few hundred ns to about 1 µs. That covers most compute kernels but not the tiniest elementwise CTAs. These numbers suggest a sensible range for sweeping the project's "configurable control-link latency": about 50–100 cycles (CPElide-like on-package crossbar), about 300–500 cycles (MI300X/B200-like D2D), and µs-scale (inter-package or PCIe-like).
- [INFERRED] The absence of any published control-traffic share for D2D links means claim (2) has to be supported by the project's own measurements, plus the bytes-per-CTA arithmetic in Q1.

### Gaps
- I found no study of task-dispatch latency across chiplets in chiplet CPUs (for example, OS scheduler IPIs across CCDs) or in AI accelerators (for example, Tenstorrent, Cerebras or Groq multi-chip dispatch) in this pass.
- I found no source on NoC or D2D control-traffic share in any multi-die product.
