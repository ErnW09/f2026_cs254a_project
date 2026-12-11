# Patents and published applications on dispatching GPU work across chiplets (2015–2026)

Scope: granted patents and published applications that put command processing, scheduling or work distribution on a separate die and send work to compute chiplets, and the main alternatives (a primary chiplet, a front end copied onto every die, fully decentralized dispatch). Searches covered Google Patents pages, USPTO gazette and PDF links, Justia and patent-review sites, and trade-press coverage (Tom's Hardware, TechSpot, PC Gamer, Wccftech, HotHardware, ComputerBase) used only to find leads. Search date: 2026-12-10.

How each entry is marked:
- **VERIFIED**: I read the patent page itself on Google Patents. The quoted claim and description text are short verbatim fragments returned by a page-fetch tool. That tool caps each quote at about 125 characters, so long claims come in pieces. Check the PDF before quoting any of this in a paper.
- **INFERRED/SECONDARY**: the information comes from news coverage, a search snippet or an abstract, and I did not read the patent text.
- **Grades**: EXACT MATCH means the dispatch logic sits on a dedicated die and the compute dies hold only cores and caches. PARTIAL means some of that is present. NOT A MATCH means the design is different.
- A patent filing is a disclosure. It does not show that anyone shipped such a product. None of this is legal (freedom-to-operate) advice.

## Q0. Overall: is the coordinator-chiplet split already patented or disclosed?

### Takeaway
Yes. Prior filings disclose it, and the closest are AMD's. No document I read claims exactly the project's split: one coordinator die holding hardware queues, kernel management and CTA scheduling, with compute dies that hold only cores and caches and are fed per-CTA over a die-to-die link. Four documents come close in what they describe:
- AMD's "front end processor die" feeding "shader engine dies" (US12361628B2, priority 2022).
- AMD's base die that keeps the command processor, with compute dies stacked on top (US12660682B2, priority 2021).
- AMD's "global command processor die" with work stealing (US12153957B2, priority 2022).
- Intel's base die with a "scheduler" and "dispatch unit" serving compute chiplets (US11756150B2 family, priority 2019).

The competing design, with launch logic copied onto every die and each die taking a static share of the grid, is also disclosed and claimed: AMD US11790590B2 (priority 2021) and Intel US10997686B2 (priority 2019).

### Cited Findings
Summary table. Each document has a detailed entry under its vendor's question below.

| # | Number | Title (assignee) | Priority | Category | Grade | Status of my reading |
|---|---|---|---|---|---|---|
| 1 | US12361628B2 (pub. US20240193844A1) | Configurable multiple-die graphics processing unit (AMD) | 2022-12-08 | (a),(c) | PARTIAL, the strongest | VERIFIED |
| 2 | US12660682B2 (pub. US20220320042A1) | Die stacking for modular parallel processors (AMD) | 2021-03-30 | (b),(c) | PARTIAL, strong | VERIFIED |
| 3 | US12153957B2 / US12775490B2 (pubs. US20240111578A1, US20250068464A1) | Hierarchical work scheduling (AMD) | 2022-09-30 | (a),(d) work stealing | PARTIAL | VERIFIED (description); claims only partly read |
| 4 | US11756150B2 (family incl. US20200294181A1 / US10803548B2, inferred) | Disaggregation of system-on-chip (SOC) architecture (Intel) | 2019-03-15 | (b) | Description: very close to EXACT. Claims: NOT A MATCH (they cover caches) | VERIFIED for US11756150B2; family link INFERRED |
| 5 | US11790590B2 / US12165252B2 (pub. US20220319089A1) | Multi-accelerator compute dispatch (AMD) | 2021-03-31 | (c),(d) replicated + static | NOT A MATCH for the coordinator; the closest prior art for the competing design | VERIFIED |
| 6 | US10997686B2 (pub. US20200219223A1) | Workload scheduling and distribution on a distributed graphics device (Intel) | 2019-01-09 | (c),(d) replicated + static partitions | NOT A MATCH for the coordinator; prior art for the competing design | VERIFIED |
| 7 | US11847489B2 (pub. US20220237028A1) | Graphics processor techniques with split between workload distribution control data on shared control bus... (Apple) | 2021-01-26 | (c),(d) primary distributor, crosses dies, credits | PARTIAL | VERIFIED |
| 8 | US12190164B2 (pub. US20230048951A1) and siblings US12086644, US12265844, US12333339 | Kickslot manager circuitry...; Logical slot to hardware slot mapping...; QoS...; Affinity-based scheduling (Apple) | 2021-08-11 | (c),(d) | PARTIAL | VERIFIED for US12190164B2 description; siblings SECONDARY |
| 9 | US11841803B2 (pub. US20200409859A1) | GPU chiplets using high bandwidth crosslinks (AMD; current assignee per Google: Onesta IP, LLC) | 2019-06-28 | (c) primary chiplet | NOT A MATCH (no dispatch die) | VERIFIED |
| 10 | US11507527B2 (pub. US20210097013A1) | Active bridge chiplet with integrated cache (AMD) | 2019-09-27 | (b) bridge holds cache only, (c) | NOT A MATCH | VERIFIED |
| 11 | US11941723B2 / US12299769B2 (pub. US20230206382A1) | Dynamic dispatch for workgroup distribution (AMD) | 2021-12-29 | (d) dynamic, resource-aware | PARTIAL (dispatch policy only, no die split) | VERIFIED |
| 12 | US11755336B2 / US12443416B2 (pub. US20230095365A1) | Distributed geometry (AMD) | 2021-09-29 | (d) decentralized round-robin | NOT A MATCH (the opposite of a coordinator) | VERIFIED |
| 13 | US12051154B2 (pub. US20220207827A1) | Systems and methods for distributed rendering using two-level binning (AMD) | late 2021 (SECONDARY) | (c) master chiplet, (d) static/dynamic bins | NOT A MATCH / weak PARTIAL | SECONDARY |
| 14 | US20260003655A1 | GPU die ID virtualization in chiplet (ATI/AMD) | 2024-06-26 | (c) | NOT A MATCH (command processing on each chiplet) | VERIFIED |
| 15 | US 2026/0299998 A1 | Workgroup Dispatch for Configurable Compute Clusters (AMD) | filed 2025-03-25 | (d) a static grid segment per cluster | NOT A MATCH | SECONDARY |
| 16 | US12657023B2 / US12499080B2 (pubs. US20250291591A1, US20250291764A1) | ...distributed graphics and compute engines and synchronization in multi-dielet parallel processor architectures (NVIDIA) | 2024-03-15 | (c) monolithic view | NOT A MATCH (on what I read) | VERIFIED (partial read) |

### Inferences
- What is not new is the split itself: a dedicated front-end or command-processor die feeding compute dies that hold shader engines and CUs. AMD filed it twice (2021 and 2022), and Intel's 2019 boilerplate figure shows a base die with a scheduler and a dispatch unit. The project should not claim that split as novel.
- What I found no claim or disclosure of: CTA-granularity scheduling on the coordinator, where the coordinator picks the target core or cluster for each CTA and sends per-CTA control state across the link, paired with compute dies that have no second-level dispatcher. In the AMD documents the compute dies hold whole "shader engines". AMD shader engines normally include their own workgroup-to-CU dispatcher, and that unit is not named in the patents, so this is an inference. In AMD's hierarchical-scheduling patent the dies explicitly have "local scheduler circuits".
- Apple US11847489B2 is the closest match to the "credits/completions come back" mechanism. Its independent claims require that the workload-distribution bus "implement flow control using a credit management system". It also discloses sub-units on different dies, with only one distribution circuit enabled at a time.
- AMD US11790590B2 is close to a verbatim description of the competing design: mirrored queues, a command processor on every chiplet, round-robin or contiguous-chunk workgroup assignment, counter broadcast, and a designated notifier chiplet.
- A defensible way for the project to describe its contribution: a head-to-head evaluation of centralized per-CTA dispatch over a die-to-die link against replicated static-share dispatch, in an open simulator (SimX/Vortex). The architectural idea itself should be cited as prior art.

### Gaps
- For several documents I could not read the full independent-claim set, because the page fetch was cut off: US12153957B2, US12775490B2, US11755336B2 and US12657023B2. Their claims may be narrower or broader than summarized here.
- I did not run structured searches of Espacenet, CNIPA or USPTO PPUBS. Chinese, Korean and Japanese filings may be missing; see Q4.

## Q1. AMD: chiplet GPU patents (crosslinks, active bridge, front-end die, command-processor chiplet, scheduling across chiplets, primary/secondary chiplet, unified dispatch)

### Takeaway
AMD holds the densest set of filings. They cover four models:
- **Primary chiplet as the only entry point** (2019): US11841803B2 and US11507527B2.
- **Command processor on a separate base or front-end die** (2021, 2022): US12660682B2 and US12361628B2.
- **Global command-processor die above local schedulers, with work stealing** (2022): US12153957B2.
- **Replicated per-chiplet command processors taking static shares** (2021): US11790590B2.

US12361628B2 is the nearest to the project's design.

### Cited Findings

#### 1. US12361628B2, "Configurable multiple-die graphics processing unit" (AMD). PARTIAL, the strongest match. VERIFIED
- **Bibliographic data.** Inventors: Mark Fowler, Samuel Naffziger, Michael Mantor, Mark Leather. Application US 18/077,424, priority and filing date 2022-12-08. Published as US20240193844A1 on 2024-06-13 and granted 2025-07-15. Counterpart WO2024123775A1; continuation US20250384611A1 (pending). — [Google Patents](https://patents.google.com/patent/US12361628B2/en)
- **Embodiment.** The GPU is split into "chiplet sets". Each set has one front-end (FE) die and several shader-engine (SE) dies.
  - The FE die "includes one or more of a command processor, a graphics register bus hub, a geometry engine". It "performs scheduling of the graphics workloads for execution on the shader engines".
  - The FE dies "include command processors (not shown) that receive command buffers for execution on the SE dies 105".
  - The SE dies hold the shader engines ("each shader engine die includes a shader engine and graphics pipeline").
  - A mode selector "acts as a partition switch that controls which FE die fetches and schedules commands for each of the sets of SE dies". In the unified mode, FE-1 "fetches and schedules commands for concurrent execution on all of the SE dies 105". In the second mode, each FE die schedules only its own set.
  - A bridge chiplet provides "a high-bandwidth die-to-die interconnect" and holds a shared LLC. The SE dies are "stacked vertically on top of the corresponding front end die". — [Google Patents](https://patents.google.com/patent/US12361628B2/en)
- **Claim language (claim 1, fragments).**
  - "a first front end processor die configured to fetch commands for processing graphics workloads;"
  - "configured to receive and execute commands from the second front end processor die in a second mode"
  - "collectively interface with an application as a single parallel processor in the first mode"

  Claim 8 (apparatus) and claim 13 (method) recite the same structure, e.g. "receiving and executing the commands from the first front end processor die at a first plurality of shader engine dies". — [Google Patents](https://patents.google.com/patent/US12361628B2/en)
- **Grade rationale.** The dispatch and command logic sits on a dedicated FE die, and the compute dies only "receive and execute" commands. That matches (a). It falls short of EXACT because:
  - the SE dies hold whole shader engines with a "graphics pipeline", not just cores and caches;
  - the FE die is replicated per chiplet set, and the claims are directed at switching between unified and partitioned modes;
  - the text is graphics-oriented and never says the SE dies lack scheduling.

  The patent cites AMD's US20210097013A1, US20210272229A1 (dynamic transparent reconfiguration of a multi-tenant GPU) and US11295507B2 (spatial partitioning in a multi-tenancy GPU), plus Apple's M1 Ultra press release as non-patent literature. — [Google Patents](https://patents.google.com/patent/US12361628B2/en)
- **Press coverage.** Tom's Hardware summarizes the modes: one FE die schedules all SE dies, or each group has its own FE die, or a mix. It says it is "unclear" when or whether this will become a product. — [Tom's Hardware](https://www.tomshardware.com/pc-components/gpus/amd-patents-configurable-multi-chiplet-gpu-illustration-shows-three-dies)

#### 2. US12660682B2, "Die stacking for modular parallel processors" (AMD). PARTIAL, strong. VERIFIED
- **Bibliographic data.** Inventor: Michael Mantor. Application US 17/217,165, priority 2021-03-30. Published as US20220320042A1 on 2022-10-06 and granted 2026-06-16. Family: WO2022212323A1, EP4315423, JP7916350B2, CN117397388A, KR. — [Google Patents](https://patents.google.com/patent/US12660682B2/en)
- **Embodiment.** "Virtual compute dies" (shader-engine dies, SEDs) are 3D-stacked on a base active-interposer die.
  - "at least a portion of the graphics processing pipeline, such as the command processor, is retained in the base IC dies", together with cache levels, memory PHYs and "logic that controls multiple SEDs 412 together".
  - Each SED "does not contain the entire graphics pipeline"; it holds the shader system, pixel pipes and geometry logic.
  - Two base dies are joined by an active bridge. They "use a cooperative command processor for coordinating operations between the multiple dies", and the whole assembly is "a single monolithic unit" in which "each chiplet is not exposed as a separate device to an application". — [Google Patents](https://patents.google.com/patent/US12660682B2/en)
- **Claim language (claim 1, fragments).**
  - "a first base integrated circuit (IC) die including a first plurality of virtual compute dies" "3D stacked on top of the first base IC die,"
  - "wherein a first subset of a parallel processing pipeline logic is positioned at the first plurality of virtual compute dies," "and further wherein a second subset of the parallel processing pipeline logic is positioned at the first base IC die;"
  - "an active bridge chip communicably coupling..." "...are together addressable as a single monolithic unit."

  Claim 7 (system with a host "configured to generate a command stream") and claim 14 (IC device) are similar. — [Google Patents](https://patents.google.com/patent/US12660682B2/en)
- **Grade rationale.** This is category (b): a base or interposer die holds the command processor. It is the closest any document comes to saying the compute dies lack the front end, although it does not say that literally. It is PARTIAL rather than EXACT because:
  - the claim language only says the pipeline is split between base and stacked dies, without naming the command processor or scheduler;
  - the stacked dies hold geometry and pixel logic;
  - with two base dies there is a cooperating command processor on each, so the front end is replicated per base die rather than held by one coordinator.

#### 3. US12153957B2 and continuation US12775490B2, "Hierarchical work scheduling" (AMD). PARTIAL. VERIFIED (description); claims partly read
- **Bibliographic data.** Inventors: Matthaeus G. Chajdas, Christopher J. Brennan, Michael Mantor, Robert W. Martin, Nicolai Haehnle. Application US 17/957,714, priority 2022-09-30. Published as US20240111578A1 on 2024-04-04 and granted 2024-11-26. Counterpart WO2024072932A1. — [Google Patents US12153957B2](https://patents.google.com/patent/US12153957B2/en)
- **Continuation.** US 18/940,931, published as US20250068464A1 on 2025-02-27; the Google page lists the grant US12775490B2 with a 2026-10-27 date. — [Google Patents US20250068464A1](https://patents.google.com/patent/US20250068464A1/en)
- **Embodiment.** A stacked-die processor includes "a global command processor (CP) die 314" and a cache die. Its active interposer dies (AIDs) each carry "engine dies (ED) 308" ("shader engine dies or other compute dies").
  - The hierarchy has both levels: "include both the global CP die 314 and one or more local scheduler circuits", and "each scheduling domain 316 also includes a work scheduler circuit 310 that is local to each AID 304".
  - Distribution: "the global CP 220 distributes (e.g., evenly) work items across the two or more scheduling domains".
  - Rebalancing: overloaded domains "preemptively return work items back to the global CP die 314", and "a scheduling domain can also steal away work from other scheduling domains when it is idle", including "the second ED 308B steals work directly away from the first ED 308A".
  - Queues: local queues are private; "there is always only one shared queue one level above". — [Google Patents](https://patents.google.com/patent/US20250068464A1/en)
- **Claim language (claim 1 of both, fragments).**
  - "scheduling, by a first scheduler circuit of the processor, a first work item for consumption by a first workgroup processing element associated with the first scheduler circuit;"
  - "producing a set of new work items as a result of consumption of the first work item"
  - "distributing, by the first scheduler circuit, at least one new work item ... to a second scheduler circuit of the processor that is different from the first scheduler circuit."

  The claims, as far as I could read them, cover producer-consumer work redistribution between scheduler circuits, not the die split. — [Google Patents](https://patents.google.com/patent/US12153957B2/en)
- **Grade rationale.** A dedicated global CP die exists, which matches (a), and dynamic distribution with work stealing is disclosed, which matches (d). It is PARTIAL because the compute and interposer dies carry their own local schedulers. That is the opposite of "compute chiplets hold only cores and caches".

#### 4. US11790590B2 and continuation US12165252B2, "Multi-accelerator compute dispatch" (AMD). NOT A MATCH for the coordinator; prior art for the competing design. VERIFIED
- **Bibliographic data.** Inventors: Milind N. Nemlekar, Maxim V. Kazakov, Prerit Dak. Application US 17/218,421, priority 2021-03-31. Published as US20220319089A1 on 2022-10-06 and granted 2023-10-17. Continuation US12165252B2 (2024-12-10). Family: WO2022211993A1, EP4315046A1, JP2024511765A, KR20230160844A, CN117157620A. — [Google Patents](https://patents.google.com/patent/US11790590B2/en)
- **Embodiment.**
  - The front end is copied onto every chiplet: "each chiplet 201 that is participating in the execution of a kernel dispatch packet 302 has a command processor 136".
  - The chiplets "'mirror' (store the same contents) a single software queue into their respective hardware command queues 137".
  - Static workgroup assignment: chiplets are "pre-configured to execute certain workgroup numbers", workgroups are assigned "in a round robin manner, by workgroup identifier" or in contiguous sets (a "workgroup chunk size"), and each chiplet's command processor "iterates through a list of all workgroups ... and ignores workgroup numbers that are not assigned to that chiplet". A runtime-negotiated variant is also mentioned.
  - Completion: each chiplet broadcasts a counter, and "a single chiplet 201 is designated as the client notifier".
  - Software view: the group "'appears' to the client as a single APD 116". — [Google Patents](https://patents.google.com/patent/US11790590B2/en)
- **Claim language.** Claim 1: "assigning workgroups of a kernel dispatch packet to the chiplets ...". Claim 9 (chiplet): "a command processor configured to: ...". Claim 15: "notify each other chiplet of the plurality of chiplets of such completion, the notifying comprising broadcasting a counter". Dependent claims cover mutually exclusive workgroup sets, pre-designated assignment and a notifier chiplet. — [Google Patents](https://patents.google.com/patent/US11790590B2/en)

#### 5. US11841803B2, "GPU chiplets using high bandwidth crosslinks" (AMD; current assignee per Google: Onesta IP, LLC). NOT A MATCH. VERIFIED
- **Bibliographic data.** Inventors: Skyler J. Saleh, Samuel Naffziger, Milind S. Bhagavat, Rahul Agarwal. Filed 2019-06-28. Published as US20200409859A1 on 2020-12-31 and granted 2023-12-12. Related: US20240330196A1 and US12572476B2. — [Google Patents](https://patents.google.com/patent/US11841803B2/en)
- **Embodiment.** "the primary GPU chiplet 106-1 serves as the singular entry point from the CPU 102 to the entire GPU chiplet array". "From the CPU's point of view, it appears to be addressing a single die, monolithic GPU". A passive crosslink joins the chiplets' last-level caches. The text I read does not describe how commands or workgroups are distributed, or whether each chiplet has a command processor. — [Google Patents](https://patents.google.com/patent/US11841803B2/en)
- **Claim language (claim 1).** "a central processing unit (CPU) communicably coupled to a first graphics processing unit (GPU) chiplet of a GPU chiplet array"; "a second GPU chiplet communicably coupled to the first GPU chiplet via a passive crosslink"; "wherein the passive crosslink is dedicated for inter-chiplet communications." — [Google Patents](https://patents.google.com/patent/US11841803B2/en)
- **Press.** Tom's Hardware and HPCwire covered it as AMD's chiplet-GPU patent in January 2021. — [Tom's Hardware](https://www.tomshardware.com/news/amd-gpu-chiplet-patent); [HPCwire](https://www.hpcwire.com/2021/01/05/amd-files-patent-on-new-gpu-chiplet-approach/)

#### 6. US11507527B2 (pub. US20210097013A1), "Active bridge chiplet with integrated cache" (AMD). NOT A MATCH. VERIFIED
- **Bibliographic data.** Inventors: Skyler J. Saleh, Ruijin Wu. Filed 2019-09-27. Published 2021-04-01 and granted 2022-11-22. Continuation US12688138B2. — [Google Patents](https://patents.google.com/patent/US20210097013A1/en)
- **Embodiment.** The active bridge "operates as a memory crossbar with a shared, unified last level cache (LLC)" and routes synchronization signals. I found no scheduling or dispatch logic on the bridge. The primary chiplet is "the singular entry point from the CPU". Only "the computational workload is distributed across multiples of these active silicon dies", with no mechanism given. — [Google Patents](https://patents.google.com/patent/US20210097013A1/en)
- **Claim language.** "...a second GPU chiplet communicably coupled to the first GPU chiplet via an active bridge chiplet, wherein the active bridge chiplet includes a level of cache memory that is shared by the first and second GPU chiplets". — [Google Patents](https://patents.google.com/patent/US20210097013A1/en)
- **Grade rationale.** The active bridge is a candidate for (b), but in this document it holds only cache and interconnect.

#### 7. US11941723B2 and continuation US12299769B2, "Dynamic dispatch for workgroup distribution" (AMD). PARTIAL (dispatch policy only). VERIFIED
- **Bibliographic data.** Inventors: Randy Ramsey, Yash Ukidave. Filed 2021-12-29. Published as US20230206382A1 on 2023-06-29 and granted 2024-03-26. PCT WO2023129328A1. — [Google Patents](https://patents.google.com/patent/US11941723B2/en)
- **Embodiment.** It contrasts with prior art: "Typical approaches to workgroup load-balancing for a group of shader engines have involved round-robin style or other type of load-balancing based on static parameters". Instead, a dispatch controller in, or coupled to, the command processor assigns each workgroup "based at least in part on indications of available resources", including the number of active CUs per shader engine and status reported by each shader engine's SPI. The description explicitly covers "chiplet-based GPU designs or other designs with distributed elements". — [Google Patents](https://patents.google.com/patent/US11941723B2/en)
- **Claim language.**
  - Claim 1: "a dispatch controller of the command processor to dynamically assign each workgroup of a plurality of workgroups to a respective shader engine for execution", "based at least in part on an indication of the quantity of active physical resources".
  - Claim 15 (system): multiple devices whose dispatch controller "coordinates with one or more other dispatch controllers of one or more other graphics processing devices".
  - Dependent claim 16: each device "comprises a graphics processing unit (GPU) chiplet". — [Google Patents](https://patents.google.com/patent/US11941723B2/en)
- **Grade rationale.** This is relevant prior art for a dynamic, resource-aware CTA scheduler on a coordinator, category (d). It does not place the command processor on a separate die, and the multi-chiplet claim describes coordinating peer dispatch controllers, i.e. a replicated front end.

#### 8. US11755336B2 and continuation US12443416B2, "Distributed geometry" (AMD). NOT A MATCH (decentralized). VERIFIED
- **Bibliographic data.** Inventors: Todd Martin, Tad Robert Litwiller, Nishank Pathak, Randy Wayne Ramsey. Filed 2021-09-29. Published as US20230095365A1 on 2023-03-30 and granted 2023-09-12. Continuation US12443416B2 (granted 2025-10-14). — [Google Patents](https://patents.google.com/patent/US11755336B2/en); [USPTO Gazette US12443416](https://patentsgazette.uspto.gov/week41/OG/html/1539-2/US12443416-20251014.html)
- **Embodiment.** "Instead of having a central distributor to distribute work to the individual chiplets, each chiplet determines on its own the work to be performed". Chiplets "fetch indices a primitive group at a time in a round-robin fashion" using logical IDs, offsets and strides. Each chiplet's command processor generates state IDs independently. — [Google Patents](https://patents.google.com/patent/US11755336B2/en)
- **Claim language (claim 1).** "a plurality of geometry engines ..., wherein a first geometry engine ... comprises circuitry configured to: calculate, based on one or more parameters, at least a first location of a first portion of an index buffer ... with respect to other portions processed by other geometry engines". — [Google Patents](https://patents.google.com/patent/US11755336B2/en)
- **Relevance.** This is graphics-specific prior art for the static, decentralized competing design: each die computes its own share and no coordinator exists. — [TechSpot](https://www.techspot.com/news/101121-amd-patent-potentially-describes-future-gpu-chiplet-design.html); [PC Gamer](https://www.pcgamer.com/amds-new-chiplet-gpu-patent-could-finally-do-for-graphics-cards-what-ryzen-did-for-its-cpus/)

#### 9. US12051154B2 (pub. US20220207827A1), "Systems and methods for distributed rendering using two-level binning" (AMD). NOT A MATCH / weak PARTIAL. SECONDARY
- **Embodiment, per coverage.** Coarse screen-space bins are distributed across GPU chiplets. A first chiplet acts "as a sort of master processor while additional GPU chiplets will be slaved to it". Both static division (each chiplet always gets the same block) and dynamic division are described. I did not read the patent text. — [Google Patents](https://patents.google.com/patent/US12051154); [Wccftech](https://wccftech.com/amd-pushes-to-optimize-shaders-in-gaming-with-new-gpu-chiplet-patent/); [HotHardware](https://hothardware.com/news/rdna-3-chiplet-patent-details-cutting-edge-architecture); [ComputerBase](https://www.computerbase.de/2022-07/amd-patentantrag-gpu-chiplet-auslastung/)

#### 10. US20260003655A1, "GPU die ID virtualization in chiplet" (ATI Technologies ULC / AMD). NOT A MATCH. VERIFIED
- **Bibliographic data.** Filed 2024-06-26, published 2026-01-01, pending. — [Google Patents](https://patents.google.com/patent/US20260003655A1/en)
- **Embodiment.** Each chiplet includes "a memory subsystem, and a command processing circuit or controller". The command processing circuit "schedules a workgroup to the circuit blocks 408A-408B" within its own chiplet. Partitions map guest OSes to subdivisions using virtual-to-physical ID translation. — [Google Patents](https://patents.google.com/patent/US20260003655A1/en)
- **Claim language (claim 1).** "a command processing circuit; and a plurality of subdivisions ... receive a command comprising a virtual hardware resource identifier; translate the virtual hardware resource identifier to a physical identifier ...". — [Google Patents](https://patents.google.com/patent/US20260003655A1/en)

#### 11. US 2026/0299998 A1, "Workgroup Dispatch for Configurable Compute Clusters" (AMD). NOT A MATCH. SECONDARY
- **Bibliographic data.** Inventors: Alexander Fuad Ashkar, Manu Rastogi, Rakan Khraisha. Filed 2025-03-25, published 2026-10-01.
- **Embodiment, per coverage.** Each compute cluster has its own dispatcher that claims a contiguous grid segment along one dimension. The segment size is programmable from the number of active clusters, and each dispatcher skips segments that belong to other clusters, so it can dispatch on consecutive cycles. Coverage does not mention dies.
- **Claim fragment (from coverage).** "dispatching, during a second processor cycle immediately following the first processor cycle". — [Patentlyze](https://patentlyze.com/patent/amd-workgroup-dispatch-configurable-gpu-clusters/)
- **Relevance.** This is another static-share, per-cluster-dispatcher scheme, the same family of idea as the competing design.

### Inferences
- In date order:
  - **2019:** primary chiplet plus passive or active bridge (#5, #6).
  - **2021:** command processor kept on the base die (#2); replicated command processors with static shares (#4); decentralized geometry (#8); dynamic resource-aware dispatch (#7).
  - **2022:** dedicated FE die (#1); global CP die with work stealing (#3).

  AMD therefore disclosed both the centralized (dedicated-die) model and the replicated model, and has claims covering each.
- AMD's MI300-style partition modes (SPX, etc.) are not described in any document I read. US12361628B2's unified-versus-partitioned modes are the nearest analog, and it cites AMD's spatial-partitioning patents US11295507B2 and US20210272229A1, which I did not read.

### Gaps
- I did not read the US12051154B2 text. Its "master chiplet" characterization comes from press coverage.
- I could not see every independent claim of US12153957B2 or US12775490B2. A later claim may recite the global CP die or work stealing.
- I did not search for AMD filings that use "I/O die" together with "command processor" for Instinct-style accelerators. My one query found nothing relevant.

## Q2. NVIDIA: multi-die / MCM-GPU patents on CTA distribution across dies or a front end on a separate die

### Takeaway
I found no NVIDIA patent or application that claims or describes distributing CTAs across dies, or a front end on a separate die. NVIDIA's published multi-dielet family (priority 2024) covers presenting a "monolithic view" to software through address remapping and memory barriers. In the portions I read, it does not cover work distribution.

### Cited Findings
- **US12657023B2**, "Method and apparatus for supporting distributed graphics and compute engines and synchronization in multi-dielet parallel processor architectures—memory barriers" (NVIDIA). VERIFIED.
  - Bibliographic data: priority 2024-03-15. Published as US20250291591A1 on 2025-09-18 and granted 2026-06-16.
  - Claim 1 recites "A multi-dielet processing system comprising: a plurality of processors on respectively different dielets" with memory-barrier handling circuits that use "acknowledgements received from other dielets".
  - The description aims to "present a monolithic view (e.g., a unified view) of the GPU to the software". It notes that "The multi-dielet GPU may additionally have any number of dielets that have no GPUs".
  - In the parts I read, it does not say which dielet holds the front end or work distributor, and it does not describe distributing CTAs across dielets.
  - Grade: NOT A MATCH. — [Google Patents](https://patents.google.com/patent/US12657023B2/en)
- **US12499080B2** (pub. US20250291764A1), sibling with the same title stem. Per the search summary it covers hardware remapping and/or memory barriers. SECONDARY; I did not read the text. — [Google Patents](https://patents.google.com/patent/US12499080B2/en)
- **NVIDIA single-die CTA dispatch patents.** These include the cooperative group array / distributed shared memory families (e.g. US20230289215A1, US20230289189A1, US12333311). They describe a compute work distributor that launches CTAs to SMs and GPCs within one GPU, not across dies. SECONDARY (search snippets). — [Google Patents US20230289215A1](https://patents.google.com/patent/US20230289215A1/en); [Justia US12333311](https://patents.justia.com/patent/12333311)
- **Context only (academic, not a patent).** NVIDIA's MCM-GPU paper (ISCA 2017) proposed distributed CTA scheduling across GPU modules. I found no corresponding patent. — [NVIDIA Research PDF](https://research.nvidia.com/sites/default/files/publications/ISCA_2017_MCMGPU.pdf)

### Inferences
- The multi-dielet family's goal of a "monolithic view", and its note that some dielets have no GPU, suggest more siblings may exist (titles of the form "...—<suffix>"). One of them could cover work distribution. This is not verified.

### Gaps
- I did not read the last ~18% of the US12657023B2 page, or any of US12499080B2. I did not run assignee-restricted searches of NVIDIA filings with terms such as "dielet" plus "work distribution", or "GPC" plus "die". A dedicated NVIDIA sweep on Google Patents is needed before concluding that NVIDIA has no such filing.

## Q3. Intel: disaggregated GPU patents (base die with scheduler, command streamer on a separate tile, tile-based workload distribution)

### Takeaway
Intel's 2019-era omnibus GPU filings contain a figure (FIG. 28 in US11756150B2) showing chiplets bonded to a base die. The base die holds global logic with a "scheduler", a "dispatch unit", the host "interface" and an inter-chiplet fabric with L3. The compute chiplets hold clusters of compute units. As a disclosure this is very close to the project's split. US11756150B2 claims caches rather than the scheduler. Separately, Intel's US10997686B2 claims the replicated approach: each tile has its own command streamers and hardware context and executes only its own partition of a shared command buffer.

### Cited Findings
- **US11756150B2**, "Disaggregation of system-on-chip (SOC) architecture" (Intel). VERIFIED.
  - Bibliographic data: priority 2019-03-15, filed 2022-02-17. Published as US20220180468A1 on 2022-06-09 and granted 2023-09-12. Inventors include Naveen Matam and Altug Koker. — [Google Patents](https://patents.google.com/patent/US11756150B2/en)
  - FIG. 28 base die: "The interconnect fabric 2808 can be an inter-chiplet fabric that is integrated into the base die 2810". The global logic "is a microcontroller that can execute firmware to perform scheduler 2811 and power management 2821 functionality". The scheduler performs "global scheduling operations for the parallel processor 2820". A "dispatch unit 2803" is also on the base die. — [Google Patents](https://patents.google.com/patent/US11756150B2/en)
  - FIG. 28 compute chiplets: described as containing "clusters of compute units (e.g., execution units, streaming multiprocessors, etc.)", plus a fabric node, interconnect buffer and cache, and power and clock control. I found no chiplet-level scheduler in the text I read. — [Google Patents](https://patents.google.com/patent/US11756150B2/en)
  - Family member's wording (from the search snippet): "The base die 2810 can include global logic 2801, which can include scheduler 2811 and power management 2821 logic units, an interface 2802, a dispatch unit 2803, and an interconnect fabric module 2808 with L3 cache banks." SECONDARY for this exact sentence. — [FreePatentsOnline US20200294181](https://www.freepatentsonline.com/y2020/0294181.html); [USPTO PDF US10803548](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10803548)
  - Claims: claim 1 recites a multi-chip module whose first die has "a plurality of graphics processing resources including a graphics multiprocessor" with caches and a fabric, and whose second die, in a 2.5D or 3D arrangement, holds a third cache those resources can access. Claim 14 is similar. No scheduler or dispatch element appears in either. — [Google Patents](https://patents.google.com/patent/US11756150B2/en)
  - Grade: the description is very close to EXACT for (b), since the base die holds the scheduler and dispatch unit and the chiplets hold compute clusters and caches. The claims are NOT A MATCH. How work moves from base die to chiplets is not described in detail ("dispatch unit 2803" is only listed).
- **US10997686B2**, "Workload scheduling and distribution on a distributed graphics device" (Intel). VERIFIED.
  - Bibliographic data: filed 2019-01-09. Published as US20200219223A1 on 2020-07-09 and granted 2021-05-04. Continuations US11481864B2 and US20230039853A1. — [Google Patents](https://patents.google.com/patent/US10997686B2/en)
  - Embodiment: each tile has command streamers (RCS, POCS, CCS, copy and video) and "a local scheduler for the engine block tile". "a separate hardware context 1720A-1720D can be created and associated with each respective GPU". The "tile-group offset specifies the beginning position in the batch buffer" and the "tile-group step can specify the number of partitions". Work partitions can also be acquired dynamically by atomically updating a WPARID. The device "can be configured to be presented to a host processing system as a single graphics processor". — [Google Patents](https://patents.google.com/patent/US10997686B2/en)
  - Claim 1 (fragment): "the first tile of graphics processing engines is to read a first partition identifier from a first hardware context". Each tile conditionally executes its own partition's commands and bypasses the others'. Claim 16: "configured to be presented to a host processor of the data processing system as a single device". — [Google Patents](https://patents.google.com/patent/US10997686B2/en)
  - The text does not say the tiles are separate dies.
  - Grade: NOT A MATCH for the coordinator. It is direct prior art for the "replicated front end, static share" competing design.
- **Other Intel multi-tile filings** (SECONDARY, not read): US12367540 / US12217327 "Multi-tile graphics processing unit" (virtual partitions executed on separate tiles) and US10733693 "High vertex count geometry work distribution for multi-tile GPUs". — [Google Patents US12367540](https://patents.google.com/patent/US12367540); [Justia US10733693](https://patents.justia.com/patent/10733693)

### Inferences
- The FIG. 28 base-die text appears to be shared boilerplate across many of Intel's large March-2019 GPU filings. That is inferred from the identical reference numerals in the US11756150B2 page and the US20200294181/US10803548 snippet. It probably appears as a disclosure (not a claim) in dozens of Intel documents, which strengthens its value as prior art against the split itself.

### Gaps
- I did not confirm the exact family relationship between US11756150B2, US20200294181A1 and US10803548B2. They share a title and priority date, but the Google page for US11756150B2 does not list the other two.
- I did not check whether any continuation (US 18/455,128, 18/470,652 or 18/820,907) claims the base-die scheduler.
- I did not identify any Intel filing specifically about Ponte Vecchio-style command streamers on a base tile.

## Q4. Others: Apple, Qualcomm, Huawei/HiSilicon, Samsung, Tenstorrent, Cerebras, Graphcore, Biren, Moore Threads

### Takeaway
Apple has a substantial family on a primary or global workload-distribution circuit that feeds distributed GPU sub-units, including sub-units on different dies. One Apple patent claims credit-based flow control on the workload-distribution bus. It is the closest prior art for the project's control path with credits coming back, but the distributor sits on one of the GPU dies rather than on a dedicated die. For Qualcomm, Huawei, Samsung, Tenstorrent, Cerebras, Graphcore, Biren and Moore Threads my searches found nothing relevant.

### Cited Findings
- **US11847489B2** (pub. US20220237028A1), "...graphics processor techniques with split between workload distribution control data on shared control bus and corresponding graphics data on memory interfaces" (Apple). PARTIAL. VERIFIED.
  - Bibliographic data: inventors Max J. Batley, Jonathan M. Redshaw, Ji Rao, Ali Rabbani Rankouhi. Filed 2021-01-26, granted 2023-12-19. Counterpart WO2022164736A1. — [Google Patents](https://patents.google.com/patent/US11847489B2/en)
  - Embodiment: "the global workload distribution circuitry may send control information that identify batches of workgroups from a compute kernel" over a control bus. The distributed circuitry "may use the control bus to notify the global workload distribution circuitry when work is finished". "GPU sub-units 230A-230M are included on die 710A and GPU sub-units 230N-230Q are included on die 710B". In the multi-die case there are two distribution circuits, 220A and 220B, and "at most one of these workload distribution circuits is enabled at a given time". Sub-units keep "distributed workload distribution circuitry configured to allocate workload within a GPU sub-unit". — [Google Patents](https://patents.google.com/patent/US11847489B2/en)
  - Claims: claim 1 recites "a set of multiple graphics processor units including at least first and second graphics processors", control data "indicating different workgroups distributed to the first and second graphics processors from a compute kernel", and a bus that must "implement flow control using a credit management system". Claim 18 (method): "providing, by the shared workload distribution bus, a credit management system". — [Google Patents](https://patents.google.com/patent/US11847489B2/en)
  - Grade: PARTIAL. Central distribution of workgroup batches, completion reporting and credit flow control all match. The differences: a primary distributor is replicated on each die with only one enabled, rather than a dedicated die, and the sub-units have local allocators.
- **US12190164B2** (pub. US20230048951A1), "Kickslot manager circuitry for graphics processors" (Apple). PARTIAL. VERIFIED (description).
  - Bibliographic data: filed 2021-08-11, granted 2025-01-07.
  - Embodiment: "Each mGPU 320 includes distributed control circuitry which may receive work from primary control circuitry 210", "assign work within the mGPU, and report work completion back to primary control circuitry 210". "primary control circuitry 210 assigns work from a logical slot to at most one distributed hardware slot in each sub-unit". There are three distribution modes: a single mGPU, a single group, or multiple groups. "each group of mGPUs 305 is implemented on the same die or semiconductor substrate".
  - The part I read did not say where the primary control circuitry physically sits. — [Google Patents](https://patents.google.com/patent/US12190164B2/en)
- **Apple siblings** (SECONDARY, not read): US12086644 "Logical slot to hardware slot mapping for graphics processors", US12265844 "Quality of service techniques in distributed graphics processor" and US12333339 "Affinity-based graphics scheduling". — [USPTO PDF US12086644](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12086644); [Google Patents US12265844](https://patents.google.com/patent/US12265844); [USPTO Gazette US12333339](https://patentsgazette.uspto.gov/week24/OG/html/1535-3/US12333339-20250617.html)
- **Chinese-language search.** A search for chiplet ("芯粒") GPU task scheduling and thread-block distribution returned only single-die scheduling patents, e.g. CN114003359A from Shanghai Jiao Tong University on persistent thread-block scheduling, with no chiplet content. — [Google Patents CN114003359A](https://patents.google.com/patent/CN114003359A/zh)
- **Vendor-name search.** A search naming Huawei, Moore Threads and Biren together with chiplet GPU scheduling returned only AMD results. (Search only; no source to cite.)

### Inferences
- Apple's multi-die design (M1/M2 Ultra-style), as disclosed, uses a "one active primary distributor on one die" model with credit-controlled control traffic crossing the die boundary. That is category (c), a primary die, not category (a), a dedicated coordinator die.

### Gaps
- I ran no Espacenet or CNIPA searches. Biren, Moore Threads, Huawei/HiSilicon, Samsung, Qualcomm, Tenstorrent, Cerebras and Graphcore are effectively unsearched beyond one web query each. A Chinese-vendor filing is plausible, and its absence here is not evidence that none exists.
- I did not determine where Apple's primary control circuitry sits in the multi-die embodiments of the slot-mapping family.

## Q5. Does any document explicitly say the compute chiplets lack a command processor or scheduler, with that logic only on a separate die?

### Takeaway
None of the documents I read states this outright. The nearest statements are AMD US12660682B2, where the command processor "is retained in the base IC dies" and the compute die "does not contain the entire graphics pipeline", and AMD US12361628B2, where the shader-engine dies "receive and execute the commands from the respective FE dies". Intel's FIG. 28 describes chiplets without naming any scheduler on them. Two AMD documents explicitly do the opposite and put scheduling on the compute dies: US12153957B2 (local scheduler circuits) and US11790590B2 (a command processor on every chiplet).

### Cited Findings
- **US12660682B2:** "at least a portion of the graphics processing pipeline, such as the command processor, is retained in the base IC dies", and the shader-engine die "does not contain the entire graphics pipeline". — [Google Patents](https://patents.google.com/patent/US12660682B2/en)
- **US12361628B2:** FE dies "include command processors (not shown) that receive command buffers for execution on the SE dies 105". FE-1 "fetches and schedules commands for concurrent execution on all of the SE dies 105". The text does not say the SE dies lack schedulers. — [Google Patents](https://patents.google.com/patent/US12361628B2/en)
- **US11756150B2:** the base die holds "scheduler 2811" and "dispatch unit 2803". The chiplets are described as "clusters of compute units", with no scheduler mentioned. — [Google Patents](https://patents.google.com/patent/US11756150B2/en)
- **US12153957B2 / US20250068464A1 (counter-example):** "include both the global CP die 314 and one or more local scheduler circuits". — [Google Patents](https://patents.google.com/patent/US20250068464A1/en)
- **US11790590B2 (counter-example):** "each chiplet 201 that is participating in the execution of a kernel dispatch packet 302 has a command processor 136". — [Google Patents](https://patents.google.com/patent/US11790590B2/en)

### Inferences
- What the project's design adds, as far as these documents show, is that the compute dies keep no workgroup or CTA dispatcher at all, with CTA-to-core placement done on the coordinator and sent per CTA across the link. In AMD's shader-engine-die patents, per-SE workgroup dispatch to CUs is not discussed. AMD shader engines conventionally contain it, so it probably remains on the SE die. That last point is inferred from general AMD architecture, not from the patent text.

### Gaps
- The full claim sets and remaining description of US12361628B2 and US12660682B2 could mention SE-level dispatch (an SPI or workgroup distributor) on the SE dies. I did not see such a mention in the portions I read. Checking the PDFs for "SPI", "workgroup" and "dispatch" would settle it.
