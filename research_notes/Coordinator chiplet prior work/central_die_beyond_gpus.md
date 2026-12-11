# A central control, scheduler or host die in chiplet systems other than GPUs (2017–2026)

Scope: chiplet and multi-chip systems outside conventional multi-die GPUs where a separate die (controller, host, I/O or scheduler chiplet) orchestrates compute dies. Each design is graded against the project's proposal: a coordinator chiplet (hardware queues, kernel management, CTA scheduler) that sends per-CTA control messages over a die-to-die link to compute chiplets that hold only cores and caches. The grades are:

- **EXACT MATCH**: a dedicated die does fine-grained work dispatch to compute-only dies.
- **PARTIAL**: a central die exists but does only coarse control, configuration, host offload, or I/O and memory; or the controller sits on one of the compute dies.
- **NOT A MATCH**: control is replicated on every chiplet, or there is no central die.

Evidence labels:

- **VERIFIED**: I read it in a primary source (paper PDF, Hot Chips slides, or a vendor document) and quote it. Quotes from two-column PDFs were rebuilt from extracted text, and "..." marks a column break or an omission.
- **SECONDARY**: the claim comes from press coverage, an aggregator, or a search summary.
- **INFERRED**: my own reasoning.

Gradings are always my judgment (INFERRED).

---

## Q1. Chiplet DNN accelerators (Simba, NN-Baton, Gemini, SCAR, Monad, Hecaton, Chiplet Cloud, SIAM, and others): who schedules, at what granularity, and on which die?

### Takeaway
Most academic chiplet DNN accelerators either replicate control on every chiplet and fix the work split offline (Simba, Gemini, Hecaton, SCAR, NN-Baton), or centralize only DRAM, host I/O or reduction (Gemini and Hecaton I/O dies, SIAM's global accumulator chiplet). Three designs come closest to a dedicated orchestrating die:

- **Expert Streaming (2026)** puts a dedicated hardware scheduler "in the IO die for task allocation" to compute dies. It is the closest match, but the scheduler exists as synthesized RTL, not silicon.
- **Tsinghua/Polar Bear's hub-side accelerator (Hot Chips 2023)** has one RISC-V controller, PCIe, DMA and GDDR6 on a hub chiplet, and compute-only side chiplets. The hub also holds 4 of the 10 AI cores.
- **Arvon (JSSC 2024)** uses an FPGA host chiplet that programs DSP chiplets at runtime over AIB (covered under Q3).

Simba, the reference design, is essentially the project's baseline: a RISC-V controller on every chiplet, compiler-generated per-chiplet configuration binaries, and interrupt-based synchronization.

### Cited Findings

**Simba (Shao et al., MICRO 2019; NVIDIA 36-chiplet MCM)** — VERIFIED from the [MICRO 2019 paper PDF](https://research.nvidia.com/sites/default/files/pubs/2019-10_Simba%3A-Scaling-Deep-Learning/shao2019-micro.pdf)
- Each chiplet has its own controller: "Each Simba chiplet ... contains an array of PEs, a global PE, a NoP router, and a controller, all connected by a chiplet-level interconnect."
- The controller is per chiplet and does configuration, triggering and completion: "Each Simba chiplet contains a RISC-V processor core [4] that is responsible for configuring and managing the chiplet's PEs and Global PE states via memory-mapped registers using an AXI-based communication protocol. After all states are configured, the RISC-V triggers execution in the active PEs and Global PEs and waits for these blocks to send done notifications via interrupts. Synchronization of chiplet control processors across the package is implemented via memory-mapped interrupts."
- PEs report completion across chiplets: "Each Simba PE can unicast ... to any local or remote chiplet controller to signal execution completion."
- The work split is static and compile-time: "the flow generates the configuration binaries for each chiplet that implement the execution created by the mapper and placer." The mapper uses "a random search algorithm to sample the mapping space."
- There is no package-level controller die. One chiplet is designated the lead, but only to time the run and collect completions: "The runtime software designates one chiplet's RISC-V microcontroller to be the lead RISC-V, which tracks the time from the start of execution until all chiplets complete their assigned work ... Measurements conclude after all other partitions have signaled their completion to the lead RISC-V."
- The host sits off-package: "The silicon prototype test board is attached to an x86 host through PCI-E using a Xilinx FPGA."
- Area of the controller: the area table lists "RISC-V Processor 109K" µm², against "NoP Router 42K" and "Distributed Buffer 125K" (Global PE).
- Synchronization cost: "Simba achieves a 26× throughput improvement (compared to 32× for perfect weak scaling), while incurring a 24% latency increase due to synchronization cost across multiple chiplets."
- Cross-chiplet cost: "The additional latency to communicate across multiple chiplets, including inter-chiplet communication latency and synchronization latency, ultimately leads to a 2× greater execution time relative to employing a single chiplet."
- Load balance under a static split: "Failure to properly balance the load on the system leads to higher latency and energy caused by resources waiting for the slowest unit to complete, i.e., increased tail latency. ... State-of-the-art DNN tiling strategies typically assign the same amount of the work to each of the available resources." Simba's answer is a compile-time non-uniform partition.
- SECONDARY: Simba is also described in [CACM 2021](https://people.eecs.berkeley.edu/%7Eysshao/assets/papers/shao2021-cacm.pdf). I did not read Zimmer et al. (JSSC 2020).

**Hub-side multi-chiplet DL accelerator (Tan, Wu, Zhang, Shi, Zhang, Ma; Tsinghua and Polar Bear Tech; Hot Chips 2023 poster)** — VERIFIED from the [HC2023 poster PDF](https://hc2023.hotchips.org/assets/program/posters/HC2023.Tsinghua.Zhanhong.OnlinePoster.v01.pdf)
- Structure: "a Chiplet-based deep learning accelerator prototype that contains one HUB Chiplet and six extended SIDE Chiplets integrated on an RDL layer for the 2.5D package. The SIDE and the HUB contain one and four AI cores, respectively."
- In the architecture slide, the hub holds "PCIe 3.0 x8 (EP)" to the host PC, "Top RISC-V Ctrl.", "Sys. mem DMA" and "GDDR6 (32bit, 16Gbps)", plus four FNC (Flexible Neural Core) cores. Each side chiplet holds only an FNC, a D2D port and a CLRU (Chiplet Router Unit).
- The CLRU has "Four FIFO queues to deal with burst transfer" and a "Data parser: support the data request from another Chiplet (access memory / other CLRU)."
- D2D link: "A 12Gbps D2D interface is introduced to achieve 192Gb/s bandwidth per D2D port with 1.04pJ/bit efficiency and 55μm bump pitch." The chip summary gives "D2D Bandwidth 6×24GB/s for TX/RX."
- Die area and power: "HUB Chiplet 8.5mm × 6.8mm = 57.8mm²" and "SIDE Chiplet 3.5mm × 2.8mm = 9.8mm²". Power is "Hub: 4.75W" and "Side: 0.72W". "When enabling 0~6 SIDE Chiplets, the system power ranges from 4.5W to 12W."
- Scheduling: the poster shows a compiler flow with "Workload Partition" and a "Die-to-Die communication-aware workload generator". The software stack lists "Core-level task scheduling", "Batch-level Parallelism" and "Workload pipeline". The poster does not say whether the hub RISC-V dispatches tasks to side chiplets at runtime, or at what granularity.

**NN-Baton (Tan, Cai, Dong, Ma; ISCA 2021)** — VERIFIED from the [ISCA 2021 PDF](https://group.iiis.tsinghua.edu.cn/~maks/publications/pdf/ISCA2021-NNbaton.pdf)
- It is a mapping and design-space framework over three levels: package, chiplet and core.
- Its package model abstracts the on-package interconnect: "On-package transfer exploits a 2D-mesh NoP [64] or a shared IO die [58]". A figure label reads "Cross Bar (an abstraction IO die)".
- It leaves control out of the model: "we omit the controller and RISC-V overhead of Simba and primarily count the memory write/read operations coupled with the die-to-die communication."
- Result: "Compared to Simba, NN-Baton generates mapping strategies that save 22.5%∼44% energy."

**Gemini (Cai et al., HPCA 2024)** — VERIFIED from [arXiv 2312.16436](https://arxiv.org/pdf/2312.16436)
- The template "comprises two distinct types of chiplets: IO chiplets and Computing chiplets."
- I/O chiplet role: "The IO Chiplet is equipped with an array of IO functionalities, enabling interactions with DRAM, host systems, or other input sources (e.g., cameras)."
- Control is per core and static: "The control unit is primarily responsible for managing computation tasks based on statically-compiled instructions and task progress information, as well as managing the reception and transmission of data or messages to and from external cores or DRAMs."
- Why I/O is centralized: "if we equip each computing chiplet with IO-related PHY and controller [it] would occupy the chip's edge area and IO pins."

**Hecaton (LLM training on chiplets, arXiv 2407.05784, 2024)** — VERIFIED from [arXiv 2407.05784](https://arxiv.org/pdf/2407.05784)
- I/O dies handle memory: "The DRAM accesses are managed by IO dies, which contain memory controllers that oversee transactions from different channels."
- Each compute die has its own controller: "Each computing die should consist of the following modules: global weight and activation buffers, a PE array and vector unit for main computation, a NoP router with a corresponding interface, and a controller and network-on-chip (NoC) router for managing intra-die dataflow."

**SIAM (Krishnan et al., 2021, chiplet in-memory compute)** — VERIFIED from [arXiv 2108.08903](https://arxiv.org/pdf/2108.08903)
- Central chiplets handle data, not control: "The entire architecture consists of an array of chiplets that include IMC compute units, a global accumulator, a global buffer, and a DRAM chiplet. ... The global accumulator and buffers are used to perform the accumulation across chiplets."
- I found no control chiplet described.

**Chiplet Cloud (Peng et al., 2023, LLM serving)** — VERIFIED from [arXiv 2307.02666](https://arxiv.org/pdf/2307.02666)
- The controller is at board level: "Each Chiplet Cloud server ... contains a printed circuit board (PCB) with multiple chiplets, a controller and an off-PCB network interface. The controller, which can be an FPGA or a microcontroller, dispatches remote procedure calls from off-PCB interface to all chiplets. Chiplets are connected together via a 2D torus on-PCB network."
- The chiplets are separately packaged: "Compared to conventional package-level chiplet, the board-level chiplet architecture eliminates cost of advanced packaging."

**SCAR (multi-model scheduling on heterogeneous MCMs, arXiv 2405.00790, 2024)** — VERIFIED from [arXiv 2405.00790](https://arxiv.org/pdf/2405.00790)
- The "scheduler" is an offline search tool, not hardware: the authors "codify them into a scheduler, SCAR, with advanced techniques such as inter-chiplet pipelining." It treats "the NN-baton [68] as our baseline scheduler."
- I found no runtime controller die in the text I read.

**Expert Streaming (Ma, Li, Zhang et al., arXiv 2603.27624, 2026; MoE inference on chiplets)** — VERIFIED from [arXiv 2603.27624](https://arxiv.org/pdf/2603.27624)
- The scheduler sits on the I/O die: the Fig. 8 caption reads "Scheduler hardware design. The scheduler is implemented in the IO die for task allocation."
- It dispatches tasks to compute dies at runtime: "each die incorporates a router that receives task sequences issued by the scheduler and enables communication with other compute dies. After the scheduler assigns tasks, the compute die loads weights from DDR or from peer dies into private memory for expert inference."
- Compute dies keep a static program, while routing is decided live: "each chiplet internally stores a static instruction sequence for transformer operations, but the communication routing table is generated in real time."
- Compute dies contain only compute: "Each compute die integrates a PE array for linear operations, a non-linear unit (NLU), UCIe IP modules, and a data movement unit (DMU)."
- Dispatch is dynamic: when an expert's trajectory overlaps the set of idle chiplets, "the algorithm selects an idle chiplet c∗ to load a micro-slice of e". An "Expert–Chiplet Matcher (E–C Matcher) assigns computing chiplets and their communication paths."
- Cost: "The complete scheduler occupies only 0.43 mm2, as reported by Synopsys Design Compiler in UMC 28-nm technology, and achieves sub-microsecond scheduling latency under typical expert configurations."
- What is real silicon: "a taped-out 2 × 2 5nm MCM test chip integrating a UCIe-compliant high-speed D2D interconnect, along with a lightweight, specialized scheduler implemented as a synthesized RTL module." Results "are produced by cycle-accurate simulators with RTL-synthesized expert trajectory scheduler."
- The authors' framing: "each chiplet typically possesses an independent control path, enabling chiplet arrays to exhibit a Multi-Instruction-Multi-Data (MIMD) character." They add a central scheduler on top of that.
- Granularity tradeoff: "Finer micro-slices improve pipelining and reduce the required communication-buffer, but also increase relative control/scheduling overhead and per-transfer header cost, leading to diminishing returns when a micro-slice becomes too small."

**Monad (Hao et al., 2023)** — I downloaded [arXiv 2302.11256](https://arxiv.org/pdf/2302.11256). A keyword search found no controller, host or I/O-die description; the only "controller" hit was a memory controller. I treat it as having no central control die. This is low-confidence: I did not read the paper in full.

### Inferences
- INFERRED: across these designs the I/O-die pattern is common. DRAM PHYs, controllers and host links are centralized to save compute-die shoreline (Gemini states this rationale; Hecaton follows it). Control stays per chiplet or per core, driven by statically compiled instructions. DNN workloads are mostly statically schedulable, so these papers spend their effort on compile-time mapping (NN-Baton, SCAR, Gemini) rather than runtime dispatch.
- INFERRED: Simba maps closely onto the project's baseline: replicated per-chiplet launch logic plus a static (if non-uniform) split of work. Its measured 24% weak-scaling latency penalty from cross-chiplet synchronization, and its tail-latency argument, are the costs a coordinator would try to reduce.
- INFERRED: Expert Streaming is the only design found whose central die does runtime, load-dependent work allocation to compute-only dies. MoE routing is data-dependent and cannot be scheduled statically, much like dynamic CTA dispatch. That motivation is the best analog for a GPU coordinator: the central scheduler pays off when the work split is not knowable at compile time.

#### Grades (INFERRED)
| Design | Grade | Reason |
|---|---|---|
| Expert Streaming (2026) | **EXACT MATCH (architectural)** | A dedicated hardware scheduler on the I/O die issues task sequences to compute-only dies at runtime. Caveats: the scheduler is synthesized RTL, not silicon; the I/O die also serves DDR; compute dies still run a static per-die instruction sequence. |
| Hub-side (Tsinghua/Polar Bear, HC2023) | **PARTIAL (strong)** | The only controller (RISC-V), the host link, DMA and memory are on the hub, and side chiplets are compute-only. But the hub is also a compute die (4 of 10 cores), and the dispatch granularity is not disclosed. |
| Chiplet Cloud | **PARTIAL** | A board-level FPGA or microcontroller dispatches coarse RPCs to chiplets. |
| Gemini, Hecaton | **PARTIAL (I/O and memory only)** | I/O dies centralize DRAM and host I/O; control stays on each core or die. |
| SIAM | **PARTIAL (datapath only)** | The central chiplets are an accumulator, a buffer and DRAM, with no control role. |
| Simba | **NOT A MATCH** | A RISC-V on every chiplet, a static compile-time split, and a "lead" RISC-V used only for timing. |
| NN-Baton, SCAR | **NOT A MATCH** | Offline mapping and scheduling frameworks with no control die (NN-Baton models only an abstract I/O-die crossbar). |

### Gaps
- I did not read the Simba JSSC 2020 paper (Zimmer et al.). It may describe the board-level FPGA's role more fully.
- The hub-side poster does not say how the hub RISC-V hands work to side chiplets at runtime (granularity, message format). I found no full paper or journal version.
- I did not open Monad or the 2023 TODAES heterogeneous transformer chiplet paper beyond keyword searches. Neither appeared to describe a control die.
- I found no 2019–2026 academic DNN-chiplet paper, other than Expert Streaming, with a silicon or RTL central dispatcher. A targeted search for "global controller chiplet" and "control chiplet" on arXiv returned nothing.

---

## Q2. Commercial AI accelerators (Tenstorrent, Tesla Dojo, Rebellions, FuriosaAI, Graphcore, Esperanto, Cerebras, Intel Gaudi 3): is there a dedicated control or host die?

### Takeaway
No shipping commercial AI accelerator I could verify uses a dedicated die for fine-grained work dispatch to compute dies. Commercial multi-die parts fall into two groups:

- **Identical compute dies with on-die control and compiler-defined scheduling**: Gaudi 3 and REBEL-Quad.
- **Edge memory/I/O dies feeding a mesh of compute dies**: Dojo's DIP and Huawei Ascend 910's Nimbus I/O die.

Tenstorrent's roadmapped Grendel (a CPU chiplet paired with Tensix AI chiplets) is the closest commercial concept of a host chiplet orchestrating AI chiplets, but only secondary roadmap coverage supports it. Its on-die analog, Blackhole's 16 "big RISC-V" cores, acts as an on-device host.

### Cited Findings

**Tesla Dojo (Hot Chips 34, 2022)** — VERIFIED from the [Dojo microarchitecture/system slides](https://hc34.hotchips.org/assets/program/conference/day2/Machine%20Learning/HotChips_tesla_dojo_uarch.pdf) and the [Dojo system slides](https://hc34.hotchips.org/assets/program/conference/day2/Machine%20Learning/Hotchip%20Dojo%20System%20v25.pdf)
- DIP placement and role: "DOJO interface processors • Located on the edges of the mesh • Provide connectivity to the outside world • Provide shared memory support."
- Memory split: "Each training tile • 11GB of private SRAM, highly distributed • 160GB of shared DRAM, lower bandwidth but more contiguous."
- The DIP is a memory and I/O die: "V1 Dojo Interface Processor 32GB High-Bandwidth Memory ... 900 GB/s TTP Interface ... 32 GB/s Gen4 PCIe Interface."
- The DIP serves commands, not dispatch: "DIPs accept DMA commands to copy data to and from DRAM."
- Synchronization is compiler-defined and distributed: "Software defined barrier trees • Compiler defines sets of nodes for each barrier domain and a communication tree to cover each set ... Root node triggers a downstream wave."
- Long-range traffic is limited to control: "Restrict global traffic to synchronization and All Reduce primitives."
- The DIP's Z-plane Ethernet links exist to "Manage latency for sync and control across compute plane", cutting a route from "~30 Hops" to "~4 Hops".
- Die-to-die latency: "100ns die-to-die latency."
- Work placement is static at load time: "Parameters Are Sharded Across the Tiles at Load Time" and "Inputs Are Also Sharded (by Batch) Across the Tiles."

**Intel Gaudi 3 (Hot Chips 2024)** — VERIFIED from the [HC2024 Gaudi 3 slides](https://www.hc2024.hotchips.org/assets/program/conference/day1/60_HC2024.Intel.RomanKaplan.Gaudi3-0826.pdf)
- "2 compute dies connected over an" interposer bridge.
- "Control has a separate block and NOC fabric" and a "Separate NOC fabric for control path messages."
- "Sync Manager handles on-die control logic."
- The driver "Submits jobs through Submission Queues."
- "Graph Compiler: Determines all engine dependency and scheduling logic." The host is "2x Intel Xeon Host CPUs."
- SECONDARY: Intel describes the two dies as "two identical compute dies" that behave like "a large unified single die" ([search summary of Intel material](https://www.presidio.com/wp-content/uploads/2025/06/gaudi-3-ai-accelerator-white-paper.pdf)).

**Rebellions REBEL-Quad (Hot Chips 2025)** — SECONDARY
- [TechInsights](https://www.techinsights.com/zh-cn/node/61151) describes "four homogeneous compute dies" on a UCIe-Advanced die-to-die mesh, and a "device-local execution model that embeds task scheduling, synchronization, and data movement within the accelerator fabric" in place of "host-driven orchestration."
- [ServeTheHome](https://www.servethehome.com/rebellions-rebel-quad-ucie-and-144gb-hbm3e-accelerator-at-hot-chips-2025/): "There are four compute ASICs, four HBM3E sites, and four intergrated silicon capacitors (ISC) on each package."
- The [OCP marketplace listing](https://www.opencompute.org/marketplace/it-infrastructure/rebel-quad-ai-accelerator-ai-soc/) reportedly says the dies connect via AMBA CHI C2C over UCIe-Advanced (search summary only).
- Neither source mentions a central or I/O die.

**Tenstorrent** — mixed evidence
- Blackhole (SECONDARY, from [The Register, Aug 2024](https://www.theregister.com/2024/08/27/tenstorrent_ai_blackhole/)): the 16 "Big RISC-V" cores are "beefy enough to serve as an on-device host running Linux." The 752 "baby" RISC-V cores (about 700 inside Tensix cores) handle data movement, memory management, off-chip communication and system management. The article does not say whether Blackhole is chiplet-based; I treat it as monolithic.
- Grendel/Aegis/Quasar roadmap (SECONDARY; I could not fetch the article body):
  - Early coverage described Grendel as a multi-chiplet product pairing an Ascalon-based CPU chiplet ("Aegis", 128 Ascalon cores) with Tensix ML chiplets ([Tom's Hardware](https://www.tomshardware.com/news/tenstorrent-shares-roadmap-of-ultra-high-performance-risc-v-cpus-and-ai-accelerators)).
  - Quasar is a low-cost AI chiplet on Samsung SF4X ([AnandTech](https://anandtech.com/show/21081)), "designed to pair with CPU chiplets" ([AnandTech tag page](https://www.anandtech.com/tag/quasar)). A roadmap slide lists 32 Tensix NEO cores per Quasar chiplet ([EPCC/HPC Asia 2025 Tenstorrent slides](https://riscv.epcc.ed.ac.uk/assets/files/hpcasia25/Tenstorrent.pdf)).
  - A 2026 analysis says Aegis and Quasar are now chiplet products, with first licensee designs ([Counterpoint](https://www.counterpointresearch.com/en/insights/tenstorrent-at-the-open-frontier)).
- Open Chiplet Atlas (SECONDARY): Tenstorrent's open chiplet standard defines a five-layer architecture spec, a per-chiplet "OCA Security Processor" as root of trust, and debug and test ports ([Tenstorrent announcement](https://tenstorrent.com/vision/tenstorrent-announces-open-chiplet-atlas-ecosystem); [Unite.ai](https://www.unite.ai/tenstorrent-opens-oca-chiplet-harness-beta-under-apache-2-0/)). It is cited in the ETH paper as "Tenstorrent, 'Open chiplet architecture, revision 1.0,' Jul. 2025" ([arXiv 2511.15564](https://arxiv.org/pdf/2511.15564)).

**Huawei Ascend 910 (Hot Chips 31, 2019)** — SECONDARY ([ServeTheHome](https://www.servethehome.com/huawei-ascend-910-provides-a-nvidia-ai-training-alternative/); search summaries)
- One compute die with 32 DaVinci cores, memory controllers and other logic.
- "There is a Nimbus V3 chip that handles most of the I/O," co-packaged with the compute die and HBM2.
- I could not verify where the Arm CPU complex or the task scheduler sits. A search summary placed an Arm CPU complex on the compute die ([TechInsights](https://techinsights.com/vendor/huawei)).

**Esperanto ET-SoC-1 (Hot Chips 33, 2021; monolithic)** — VERIFIED from the [HC33 slides](https://www.hc33.hotchips.org/assets/program/conference/day2/HC2021.Esperanto.Dave_Ditzel.presentation.v1submitted.pdf)
- "4 high-performance ET-Maxion 64-bit RISC-V out-of-order cores" sit in a dedicated "MAXION / IO SHIRE" beside the Minion shires. There is also a "RISC-V SERVICE PROCESSOR", and the "GLOW/TVM driver runs on x86 host."
- SECONDARY: the Maxions are described as control CPUs while Minions do the data processing ([ServeTheHome](https://www.servethehome.com/esperanto-et-soc-1-1092-risc-v-ai-accelerator-solution-at-hot-chips-33/)).

### Inferences
- INFERRED: commercial vendors who split AI accelerators into dies chose either identical dies with control on every die (Gaudi 3, REBEL-Quad), which keeps one tape-out and avoids a control die on the critical path, or memory/I/O dies at the edges (Dojo, Ascend 910). None has publicly moved the scheduler or command processor to its own die.
- INFERRED: Esperanto and Blackhole show on-die versions of the pattern: a separate cluster of control or host cores beside a sea of compute cores. Tenstorrent's Grendel/Quasar plan would turn that on-die arrangement into a CPU chiplet plus AI chiplets. The disclosed material does not say whether the CPU chiplet would dispatch fine-grained kernels or act only as host.

#### Grades (INFERRED)
| Design | Grade | Reason |
|---|---|---|
| Tesla Dojo (D1 + DIP) | **PARTIAL** | The DIP is a memory, I/O and host-interface die that serves DMA commands; synchronization and placement are compiler-defined and distributed. |
| Huawei Ascend 910 | **PARTIAL** (secondary) | The I/O die handles I/O only; control is on the compute die. |
| Tenstorrent Grendel/Quasar (roadmap) | **PARTIAL at most** (unverified) | A CPU chiplet paired with AI chiplets; its dispatch role is undisclosed. |
| Intel Gaudi 3 | **NOT A MATCH** | Identical dies, an on-die Sync Manager, and scheduling set by the graph compiler. |
| Rebellions REBEL-Quad | **NOT A MATCH** (secondary) | Four homogeneous dies with device-local scheduling. |
| Blackhole, Esperanto ET-SoC-1 | **Not applicable (monolithic)** | On-die control and host cores only. |

### Gaps
- FuriosaAI (RNGD), Graphcore (Bow IPU) and Cerebras (WSE): I found no source on a central control die and did not research them in depth. My unverified understanding is that RNGD and WSE are monolithic, and that Bow IPU's second wafer only delivers power. All three should be treated as unconfirmed.
- I did not see REBEL-Quad's Hot Chips 2025 slides. I could not confirm whether each die has CPU cores or a command processor, or how work is split across the four dies.
- Ascend 910: I found no primary source on where the task scheduler sits.
- Tenstorrent: I could not retrieve the primary roadmap material or the OCA v1.0 spec, so I cannot say whether OCA defines a "host" or "management" chiplet role.

---

## Q3. Many-core and RISC-V chiplet systems (Occamy, Manticore, Celerity, ESP) and heterogeneous chiplet SoCs with a host or control chiplet (AIB, BoW, UCIe; DARPA CHIPS era)

### Takeaway
ETH's Occamy line (Occamy, then Ramora, then the Ogopogo concept) replicates a Linux-capable CVA6 "host domain" on every compute chiplet. That makes it NOT A MATCH, but it gives a measured cost for cross-chiplet control access: 27 cycles host-to-host over the narrow D2D segment.

The clearest silicon precedent for a dedicated host die is **Arvon** (U. Michigan with Intel; JSSC 2024; AIB from the DARPA CHIPS era). Its 14 nm FPGA chiplet "assumes the role of the host". It issues register-configuration and DMA commands at runtime, over AIB, to two 22 nm DSP chiplets that contain only systolic vector engines and memory.

Ventana Veyron V1 is the RISC-V version of the CPU I/O-die pattern: an IO Hub chiplet with the IOMMU and interrupt controller, over BoW.

### Cited Findings

**Occamy (ETH Zurich and U. Bologna; dual-chiplet, 12 nm, HBM2E; VLSI 2024 and JSSC)** — VERIFIED from [arXiv 2501.07330](https://arxiv.org/pdf/2501.07330) and [arXiv 2511.15564](https://arxiv.org/pdf/2511.15564)
- Each chiplet has its own host: "Each chiplet features six groups, totaling 216 cores, and a single Linux-capable 64-bit RISC-V host processor managing the groups and all other on-chip resources."
- The host dispatches only within its own chiplet: "The host domain is built around a Linux-capable RV64GC CVA6 core [11], which is used to dispatch and orchestrate on-chiplet computation; it provides various peripherals and a dedicated 512 KiB SPM for host management tasks."
- Separate networks carry control and data: "a hierarchical 512-bit AXI4 network for bulk data transfers and an atomics-capable 64-bit AXI4 network for synchronization, message passing, and management."
- Each cluster pairs eight worker cores with one DMA control core ([arXiv 2406.15068](https://arxiv.org/abs/2406.15068v1), via search summary).
- The D2D link is split by purpose: "a narrow (64-bit) segment with a single PHY and a wide (512-bit) segment with 38 PHYs ... The narrow and wide segments achieve effective duplex bandwidths of up to 1.33 Gb/s and 64 Gb/s, respectively."
- Measured cross-die cost: "Using the host core to access the other chiplet's host SPM through the narrow segment incurs 27 cycles of latency, while a DMA transfer over the wide segment exhibits 61 cycles of latency." The wide segment also reaches "a link utilization of 96% and an energy efficiency of 1.6 pJ/b" on a 16 KiB transfer.
- Ogopogo (a 7 nm quad-chiplet concept) keeps a host per chiplet: "The top mesh edge now connects the remaining chiplet resources including the host domain, system DMA, system SPM, and off-interposer IO. We update the host domain to our standardized Cheshire platform [23], which supports multi-core hosts."
- Ogopogo also adds hardware synchronization in the NoC: "To implement barrier synchronization, we instead join the inflight requests from multiple sources and then fork the response back to all sources. These capabilities come at a modest cost, increasing router area by less than 10%."

**Arvon (Tang et al., U. Michigan with Intel; JSSC April 2024)** — VERIFIED from the [JSSC 2024 PDF](https://web.eecs.umich.edu/~zhengya/papers/tang_jssc24.pdf)
- Package: "Arvon ... integrates a 14-nm FPGA chiplet with two efficient and densely packed 22-nm DSP chiplets," connected through AIB 1.0 and AIB 2.0 over EMIB.
- The FPGA is the host: "In Arvon, the FPGA assumes the role of the host, taking the form of an instruction-based processor ... A simple host processor is equipped with an instruction memory, data memories for inputs, outputs, and weights, and a direct memory access."
- It controls the DSPs at runtime: "Instructions are used to configure and reconfigure the DSPs in runtime, direct data flows between the data memories and the DSPs, as well as to conduct pre- and post-DSP processing."
- Mechanism: "A workload execution begins when the host processor in FPGAs is triggered to read the first instruction from the instruction memory. The instructions contain all the information such as address and data for register access, memory address, bus address, data length for DMA read and write, and the order of execution. Based on the instructions, the host processor generates the AXI bus transactions to access DSP configuration registers that are sent to the DSPs. It also issues DMA commands for reading from or writing to data memories, as well as for sending and receiving data to and from the DSPs."
- The host is a throughput concern: "Given the quick processing time of the vector engines in the DSPs, the FPGA implementation, which includes the host processor, is highly utilized to minimize latency and prevent any potential bottlenecks."
- DSP chiplet contents: "The central component of a DSP cluster is the vector engine, which consists of four instances of a 2-D systolic array." Peak is "4.14 TFLOPS" per DSP chiplet.
- Link cost: "the AIB 2.0 I/O consumes 0.10 pJ per bit, or 0.46 pJ/b including the adapter, and achieves a transfer latency of 1.5 ns." AIB 1.0 is "0.85 pJ/b including the adapter, with a transfer latency of 3.75 ns." Both are "abstracted using an AXI-compatible bus protocol."

**Ventana Veyron V1 (Hot Chips 2023)** — VERIFIED from the [HC2023 Ventana slides](https://hc2023.hotchips.org/assets/program/conference/day1/CPU1/Ventana%20HotChips23%20-%20Final.pdf)
- Split: "Veyron compute chiplets o In latest process node technology ... IO Hub o Implemented in lower-cost process node of choice o Customized for application requirements."
- The I/O side includes "IOMMU & Advanced Interrupt Architecture (AIA) system IP."
- Interconnect: "ODSA-compliant BoW die-to-die interface"; the cluster and chiplet are "compliant with AMBA Coherent Hub Interface (CHI)."
- SECONDARY: V2 moved to UCIe ([ServeTheHome](https://www.servethehome.com/ventana-veyron-v2-risc-v-cpu-launched-for-the-dsa-future/)).

### Inferences
- INFERRED: Arvon is structurally the closest silicon precedent to a coordinator chiplet. One die holds the only sequencer. It writes configuration registers and issues DMA commands across a die-to-die link to dies that, as far as the paper describes, hold only datapath and buffers. The paper names no local processor on the DSP chiplets (inferred from the description; not explicitly stated).
- INFERRED: Arvon's commands are per kernel or partition (conv/matrix-multiply configurations), not per threadblock. Its host is also a compute resource (pre- and post-processing on the FPGA), and the authors flag host utilization as a bottleneck risk. That matches a known risk for a GPU coordinator: dispatch throughput at the central die.
- INFERRED: Occamy's 27-cycle cross-chiplet host-SPM access (narrow 64-bit segment) gives an order of magnitude for a control message across a simple D2D link at about 1 GHz-class clocks. Arvon's 1.5 ns AIB 2.0 figure is raw PHY-plus-adapter latency, and Dojo reports 100 ns die-to-die on a much larger system.

#### Grades (INFERRED)
| Design | Grade | Reason |
|---|---|---|
| Arvon | **PARTIAL, closest silicon precedent (near-EXACT structurally)** | A dedicated host die sequences compute-only dies at runtime over AIB. Dispatch is per kernel configuration rather than fine-grained, and the host also computes. |
| Ventana Veyron V1 | **PARTIAL (I/O hub only)** | The hub provides the IOMMU and interrupt controller; there is no work dispatch. |
| Occamy, Ramora, Ogopogo | **NOT A MATCH** | Each chiplet has its own host, so control is replicated. |

### Gaps
- I did not research Manticore (Hot Chips 2020 concept), Celerity (a 16 nm monolithic chip, compared in [arXiv 2511.15564](https://arxiv.org/pdf/2511.15564) as a 2D-mesh system) or the Columbia ESP platform for chiplet-level control. My unverified understanding is that Manticore also put a host on each chiplet; treat that as unconfirmed.
- I found no UCIe-era (2023–2026) open demonstrator with a dedicated "control chiplet" orchestrating compute chiplets, beyond Expert Streaming's 2×2 UCIe test chip (Q1).

---

## Q4. CPU I/O dies (AMD EPYC/Ryzen from Rome on; Intel Granite Rapids and Clearwater Forest): what do they centralize, and do they dispatch any work?

### Takeaway
CPU I/O and base dies centralize memory controllers (AMD; Intel Clearwater Forest's base dies), PCIe, CXL and UPI, the coherent fabric, and platform services. AMD's 2024 white paper names a central "anchor" chiplet that "orchestrates the essential system level functions": root of trust, power and thermal management, and RAS isolation and recovery.

The OS schedules threads, so these dies do not dispatch threads. There is one hardware work distributor on an I/O die: Intel's **Dynamic Load Balancer (DLB)**, which moved onto Granite Rapids' I/O dies. It is a "hardware managed system of queues and arbiters" that distributes events and packets to software worker cores. Intel justifies it with an explicit static-versus-dynamic distribution argument that parallels the project's comparison.

### Cited Findings

**AMD chiplet white paper (December 2024)** — VERIFIED from the [AMD chiplet ecosystem white paper](https://www.amd.com/content/dam/amd/en/documents/solutions/technologies/chiplet-architecture-white-paper.pdf)
- "An SoC (System-on-Chip) built with chiplets relies on a central chiplet called an anchor. This anchor orchestrates the essential system level functions."
- Security: "Centralized Security Controls: The anchor plays a crucial role in overall security, serving as Root of Trust (RoT) for the SoC."
- Power: "Chiplet-Level Power Management: Highly specialized chiplets might have dedicated power budgets and manage their consumption independently, still notifying anchor about their power needs ... Chiplet is also allowed to manage its low power state based on whether Anchor can tolerate this power state, and specifically the latency associated with the wakeup."
- RAS: "Once isolated an anchor may attempt to repair or correct the fatal situation, without power cycling entire system."
- Task scheduling appears as a stack element, without saying which die runs it: "Command Processing: Often implemented in firmware, command processing represents the control environment and a scheduler for chiplet tasks."
- I/O chiplets: "I/O Capable Chiplets: These chiplets function as the interface between the SoC and the external world. They provide essential functionalities like memory controllers, analog interfaces, and high-speed communication interfaces."

**AMD Rome I/O die (2019)** — SECONDARY
- "eight-channel DDR4 memory controller, which is now housed inside the I/O die itself ... each chiplet can access the memory with equal latency" ([Tom's Hardware](https://www.tomshardware.com/news/amd-64-core-128-thread-7nm-rome-cpu,38032.html)).
- At ISSCC 2020, AMD described moving "the DRAM and PCIe logic to a 12 nm I/O die" while CCDs used 7 nm ([EE Times Asia](https://www.eetasia.com/isscc-2020-5g-chiplets-and-auto-processors/)).
- The I/O die's fabric connects the CCDs to each other and to the 128 PCIe Gen4 lanes and main memory ([arXiv 2204.03290](https://arxiv.org/pdf/2204.03290)).
- The primary source is Naffziger et al., "Pioneering Chiplet Technology and Design for the AMD EPYC and Ryzen Processor Families," ISCA 2021, pp. 57–70 ([dblp](https://dblp1.uni-trier.de/rec/conf/isca/NaffzigerBBLLSW21.html)). It is paywalled and I did not read it.

**Intel Granite Rapids and Sierra Forest (Hot Chips 2023)** — VERIFIED from the [HC2023 Intel slides (Gianos)](https://hc2023.hotchips.org/assets/program/conference/day1/Platforms/HC2023.Intel.Gianos.v7.pdf)
- "Separate Compute and IO silicon chiplets", with "EmiB packaging -> high bandwidth / low latency."
- "Logically Monolithic Mesh enables direct access between agents within the socket." Also: "Last level cache is shared amongst all cores and can be partitioned into per-die sub-numa clusters."
- Compute die: the "Core Tile ... Contains Core+L2, LLC+SF+CHA slice, mesh fabric interface." The memory controllers are on the compute die: "Common controller/IO supports DDR or MCR memory."
- I/O die: "Universal IO stacks • Each port can operate as UPI (x24), PCIe(x16), CXL(x16) ... Integrated workload accelerator engines," listing DSA, IAA, QAT and DLB.
- SECONDARY: the I/O dies "house several accelerators – DSA, IAA, QAT, and DLB to name a few – previously found on the compute die in Sapphire and Emerald" ([The Register](https://www.theregister.com/2024/09/24/intel_xeon_6p/)).

**Intel DLB (what the I/O-die "load balancer" does)** — VERIFIED from the [Intel white paper "Queue Management and Load Balancing on Intel Architecture"](https://builders.intel.com/docs/networkbuilders/SKU-343247-001US-queue-management-and-load-balancing-on-intel-architecture.pdf)
- "The Intel DLB is a hardware managed system of queues and" arbiters (the sentence is cut off in the extraction). The figure is titled "Work Distribution Before and After Intel DLB": software-managed shared head and tail pointers are replaced with "Device-managed head and tail pointers" and "Dequeue Logic / Load Balancer."
- Static distribution: "In static sharing, a producer of work may share work across multiple consumers (i.e., workers) without regard to the state or occupancy of the individual workers." Its listed drawbacks include "They cannot guarantee that worker cores are equally busy" and "The scheme is only as good as its least performant worker."
- Dynamic distribution: "In dynamic load balancing, the producer attempts to distribute work with regard to the state/occupancy of the workers in an effort to ensure that they are approximately equally busy and used to their fullest extent."
- Software baseline: "On current CPUs, the performance of atomic load balancing is in the region of 15 M to 30 M decisions per second ... the basic limitation of cross-core latency will continue to increase with the number of cores/CPU." Also: "dedicating cores for load balancing is not sustainable."
- Throughput matters: "The rate at which Intel DLB distributes work determines overall system performance." On power: "Intel DLB can rapidly vary the number of workers processing traffic dynamically according to traffic levels."

**Intel Clearwater Forest (Hot Chips 2025)** — VERIFIED from the [HC2025 Intel slides](https://www.hc2025.hotchips.org/assets/program/conference/day1/10_intel_soltis_v3.pdf)
- "Three Base Chiplets on Intel 3: Fabric, LLC, memory controllers and IO."
- "Two I/O Chiplets on Intel 7: High speed I/O, fabric and accelerators."
- SECONDARY: 12 compute chiplets on Intel 18A are stacked on the base dies with Foveros Direct ([TechPowerUp](https://www.techpowerup.com/340299/intel-details-clearwater-forest-xeon-with-288-e-cores-on-18a-process)).

### Inferences
- INFERRED: the CPU I/O-die precedent shows that a central die for memory, I/O, fabric, security, power and RAS is commercially viable at scale. It also shows the limit: thread dispatch stays in the OS. A GPU coordinator chiplet would go further than any CPU I/O die by putting hardware work dispatch (CTA scheduling) on the central die.
- INFERRED: Intel DLB is the closest shipping analog of "hardware queues plus a dispatcher on the non-compute die." Intel moved it from the compute tiles (Sapphire Rapids) to the I/O die (Granite Rapids). That suggests Intel judged the I/O-die-to-core path acceptable for event-granularity dispatch, in the tens to hundreds of nanoseconds, though Intel does not state that rationale.
- INFERRED: Intel keeps memory controllers on the compute or base dies (Granite Rapids, Clearwater Forest), while AMD centralizes them on the I/O die. So "central die" does not have to mean "memory die." A coordinator chiplet can be control-only while memory stays distributed, which is Granite Rapids' split.

#### Grades (INFERRED)
| Design | Grade | Reason |
|---|---|---|
| Intel Granite Rapids I/O die with DLB | **PARTIAL** | Hardware queue-based work distribution sits on the I/O die, but it hands software events to OS-scheduled worker threads that poll; it does not dispatch threads. |
| AMD Rome-onward I/O die and the 2024 "anchor" concept | **PARTIAL** | Memory, I/O, fabric, root of trust, power and RAS; no work dispatch. |
| Intel Clearwater Forest | **PARTIAL** | Base dies hold memory, LLC and fabric; I/O dies hold I/O and accelerators. |

### Gaps
- I could not open Naffziger et al. (ISCA 2021) or the ISSCC 2020 AMD paper, so I could not verify:
  - that AMD's Secure Processor and SMU sit on the I/O die (my belief is that they do on EPYC; treat it as unconfirmed);
  - AMD's stated cost of the I/O-die hop (memory-latency penalty versus Naples).
- DLB's dispatch latency and decisions-per-second in hardware are not in the white paper I read. Intel "proof points" pages exist ([Intel](https://www.intel.com/content/www/us/en/developer/articles/technical/proof-points-of-dynamic-load-balancer-dlb.html)) but I did not read them.

---

## Q5. Near-memory and processing-in-memory (PIM) chiplet systems: does a host or logic die schedule kernels onto PIM or compute dies?

### Takeaway
In commercial PIM, a separate host does all orchestration:

- **UPMEM**: the host CPU launches DPU kernels, and all inter-DPU communication goes through the host. This is coarse, kernel-level central control, with a high measured synchronization cost.
- **Samsung HBM-PIM**: the host's standard JEDEC memory controller drives the in-bank processing units with ordinary DRAM commands (secondary sources).

Neither uses a dedicated controller die inside the package. In HBM-PIM the processing sits in the DRAM dies, not on the logic base die.

### Cited Findings
- UPMEM (VERIFIED, from [PrIM, Gómez-Luna et al., arXiv 2105.03814](https://arxiv.org/pdf/2105.03814)):
  - "There is no support for direct communication between DPUs. All inter-DPU communication takes place through the host CPU by retrieving results from the DPU to the CPU and copying data from the CPU to the DPU."
  - The authors advise minimizing "inter-DPU communication and synchronization, which incurs high overhead, as it happens via the host CPU using CPU-DPU and DPU-CPU transfers."
  - The 2,556-DPU system beats a GPU (by 2.54× on average) on 10 PrIM benchmarks with "little or no inter-DPU synchronization."
- UPMEM execution flow (SECONDARY, from [arXiv 2510.15927](https://arxiv.org/pdf/2510.15927)): the host loads the kernel onto allocated DPUs, transfers inputs, launches execution and retrieves outputs.
- Samsung HBM-PIM / Aquabolt-XL (SECONDARY, from [Tom's Hardware](https://www.tomshardware.com/news/samsung-hbm2-hbm-pim-memory-tflops) and [IEEE Spectrum](https://spectrum.ieee.org/processing-in-dram-accelerates-ai)):
  - Processing units sit between bank pairs in modified DRAM dies, and are "controlled via conventional memory commands from the host."
  - The part works with "standard JEDEC-compliant HBM2 memory controllers."
  - It runs in either a standard mode or an in-memory processing mode.

### Inferences
- INFERRED: PIM shows both extremes of central control. UPMEM uses coarse kernel launch plus host-mediated communication, so the central-host cost shows up as synchronization overhead. HBM-PIM uses command-level control by an external memory controller, which is fine-grained but limited by command bandwidth. Neither puts a dedicated scheduler die in the package, so neither is a direct precedent for a coordinator chiplet.

#### Grades (INFERRED)
| Design | Grade | Reason |
|---|---|---|
| UPMEM | **PARTIAL** | A host on a separate chip, with coarse kernel launch and host-mediated communication. |
| Samsung HBM-PIM | **PARTIAL** (secondary) | The external host memory controller drives PIM with DRAM commands; there is no in-package controller die. |

### Gaps
- I did not research SK hynix AiM (GDDR6-AiM and its AiMX FPGA controller card) or academic PNM chiplet designs (for example, logic-die schedulers in HBM-based near-memory processing). These may hold closer precedents: a base logic die scheduling kernels onto stacked DRAM-PIM dies. This needs a follow-up.
- I did not obtain the primary Samsung ISCA 2021 and ISSCC 2021 HBM-PIM papers.

---

## Q6. Does any work report the cost (latency, bandwidth, energy, area) of a central controller die, or compare central and distributed control?

### Takeaway
No non-GPU chiplet work I found compares a central control die with replicated per-chiplet control head to head. The available numbers are pieces:

| Cost | Value | Source |
|---|---|---|
| Central scheduler area and latency | 0.43 mm² in 28 nm, sub-µs | Expert Streaming |
| Per-chiplet controller area | 109K µm² per chiplet | Simba |
| Synchronization cost of replicated control | 24% latency for weak scaling, 2× for a cross-chiplet layer | Simba |
| Cross-die control access | 27 cycles | Occamy |
| D2D link latency and energy | 1.5 ns, 0.46 pJ/b | Arvon (AIB 2.0) |
| D2D link energy | 1.04 pJ/bit | Hub-side |
| Die-to-die latency | 100 ns | Dojo |
| Software dispatch throughput limit | 15–30 M decisions/s | Intel DLB white paper |

These are enough to bound a coordinator's overhead, but not to settle central versus distributed control.

### Cited Findings
- Central hardware scheduler cost (VERIFIED, [Expert Streaming, arXiv 2603.27624](https://arxiv.org/pdf/2603.27624)): "The complete scheduler occupies only 0.43 mm2, as reported by Synopsys Design Compiler in UMC 28-nm technology, and achieves sub-microsecond scheduling latency under typical expert configurations." The scheduler is "implemented in the IO die for task allocation."
- Control and scheduling overhead versus granularity (VERIFIED, same source): "Finer micro-slices improve pipelining and reduce the required communication-buffer, but also increase relative control/scheduling overhead and per-transfer header cost, leading to diminishing returns when a micro-slice becomes too small."
- Per-chiplet controller area and replicated-control synchronization cost (VERIFIED, [Simba MICRO 2019](https://research.nvidia.com/sites/default/files/pubs/2019-10_Simba%3A-Scaling-Deep-Learning/shao2019-micro.pdf)):
  - The RISC-V controller is 109K µm² in each chiplet.
  - "a 24% latency increase due to synchronization cost across multiple chiplets" from 1 to 32 chiplets.
  - Inter-chiplet communication plus synchronization "leads to a 2× greater execution time relative to employing a single chiplet" for a small layer.
- Cross-die control-path latency (VERIFIED, [Occamy, arXiv 2511.15564](https://arxiv.org/pdf/2511.15564)): "Using the host core to access the other chiplet's host SPM through the narrow segment incurs 27 cycles of latency, while a DMA transfer over the wide segment exhibits 61 cycles of latency." The control (narrow) segment gets 1.33 Gb/s, against 64 Gb/s for data.
- Host-die link cost (VERIFIED, [Arvon JSSC 2024](https://web.eecs.umich.edu/~zhengya/papers/tang_jssc24.pdf)): AIB 2.0 is "0.46 pJ/b including the adapter, and achieves a transfer latency of 1.5 ns." The host "is highly utilized to minimize latency and prevent any potential bottlenecks."
- Hub-side link cost (VERIFIED, [HC2023 poster](https://hc2023.hotchips.org/assets/program/posters/HC2023.Tsinghua.Zhanhong.OnlinePoster.v01.pdf)):
  - "192Gb/s bandwidth per D2D port with 1.04pJ/bit."
  - The hub is 57.8 mm² and 4.75 W, against 9.8 mm² and 0.72 W per side chiplet. The hub also holds 4 cores, PCIe and the GDDR6 PHY, so the control share cannot be separated out.
- Dojo (VERIFIED, [HC34 Dojo slides](https://hc34.hotchips.org/assets/program/conference/day2/Machine%20Learning/HotChips_tesla_dojo_uarch.pdf)):
  - "100ns die-to-die latency."
  - "Restrict global traffic to synchronization and All Reduce primitives."
  - The DIP Z-plane exists to "Manage latency for sync and control across compute plane" (system slides).
- Dedicated control fabric (VERIFIED, [Gaudi 3 HC2024](https://www.hc2024.hotchips.org/assets/program/conference/day1/60_HC2024.Intel.RomanKaplan.Gaudi3-0826.pdf)): "Separate NOC fabric for control path messages."
- In-network synchronization cost (VERIFIED, [Ogopogo, arXiv 2511.15564](https://arxiv.org/pdf/2511.15564)): in-router barriers and multicast increase "router area by less than 10%."
- Software dispatch as a bottleneck (VERIFIED, [Intel DLB white paper](https://builders.intel.com/docs/networkbuilders/SKU-343247-001US-queue-management-and-load-balancing-on-intel-architecture.pdf)):
  - "On current CPUs, the performance of atomic load balancing is in the region of 15 M to 30 M decisions per second."
  - Static sharing "is only as good as its least performant worker."
- GPU cross-reference, out of scope here (SECONDARY, search summary of [CPElide, MICRO 2024](https://pages.cs.wisc.edu/~sinclair/papers/pdalmia-cpelide-micro24.pdf)): it splits a centralized GPU command processor's duties between a global CP and per-chiplet local CPs. The GPU researchers should cover it.

### Inferences
- INFERRED, a rough bound from the sources above: per-CTA control messages are small (tens of bytes). At about 0.5–1.6 pJ/b, a 64-byte message costs roughly 0.25–0.8 nJ in link energy. Latency would be roughly 2–100 ns depending on link class: AIB-class at a few ns; an Occamy-like narrow AXI path at 27 cycles; a Dojo-scale die-to-die hop at 100 ns.
- INFERRED: a sub-µs central scheduler (Expert Streaming) is adequate for expert- or task-granularity dispatch. Per-CTA dispatch at GPU rates (many CTAs per µs across chiplets) would need a higher-throughput, pipelined coordinator. Arvon's warning about host utilization and DLB's "rate ... determines overall system performance" both point to dispatch throughput, not latency, as the main risk of a central die.
- INFERRED: the main benefits sources attribute to central or dynamic control are:
  - load balance and avoiding the "slowest unit" or "least performant worker" (Simba, DLB);
  - handling data-dependent work that static partitioning cannot (Expert Streaming's MoE motivation);
  - power gating of idle workers (DLB);
  - saving compute-die shoreline and putting I/O on a cheaper node (Gemini, AMD, Ventana, Intel).

  The main costs are an extra die-to-die hop on the control path, a possible dispatch-throughput bottleneck, and an extra die to design and package.

#### Overall ranking of precedents for a GPU coordinator chiplet (INFERRED)
1. **Expert Streaming (2026)**: a hardware scheduler on the I/O die dynamically assigns task sequences to compute-only dies. It is the closest match (EXACT, architectural), with an RTL-synthesized scheduler and a 5 nm 2×2 UCIe test chip.
2. **Arvon (JSSC 2024)**: a dedicated FPGA host die sequences compute-only DSP dies over AIB at runtime. It is the closest silicon (PARTIAL, near-exact structurally), with per-kernel granularity.
3. **Tsinghua/Polar Bear hub-side accelerator (HC2023)**: the controller, I/O and memory are on the hub, and side chiplets are compute-only. PARTIAL, because the hub also computes and the dispatch granularity is undisclosed.
4. **Intel Granite Rapids I/O die with DLB**: a shipping hardware queue-based work distributor on a non-compute die. PARTIAL, because it distributes events to software threads rather than dispatching hardware work.
5. **Dojo DIP, AMD I/O die and anchor, Clearwater Forest base dies, Gemini/Hecaton I/O dies**: central memory, I/O and platform dies with no work dispatch. PARTIAL.
6. **Simba, Occamy, Gaudi 3, REBEL-Quad**: replicated per-die control with static, compiler-determined splits. NOT A MATCH. Simba in particular mirrors the project's baseline.

### Gaps
- I found no non-GPU paper that directly measures central versus distributed chiplet control (area, latency, energy) in one design.
- Expert Streaming's scheduler latency is given only as "sub-microsecond". It reports no per-dispatch D2D message size or link-latency breakdown.
- I found no published area or power for a control-only die in any shipping product. CPU I/O dies mix control with PHYs, so the control share cannot be separated out.
