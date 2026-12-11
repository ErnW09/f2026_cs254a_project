# Where shipping and announced multi-die GPUs and AI accelerators place their front end (command processor, queues/schedulers, workgroup/CTA dispatcher)

**Conventions**

- **VERIFIED**: I read it in a primary source: a vendor document, a vendor-authored industry paper, or Linux or vendor driver source. The URL and an exact quote, or a file and line, are given.
- **INFERRED**: my reasoning from verified facts.
- **SECONDARY**: from press or analyst coverage (Chips and Cheese, ServeTheHome, Tom's Hardware, Phoronix and the like). Not confirmed by the vendor.

**Kernel sources**

- Linux files were fetched on 2026-12-10 from torvalds/linux master, HEAD 17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19. Line numbers refer to that snapshot and may drift slightly on later masters.
- Link stem: https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/

**Placement options and target design**

- (a) A dedicated die with no compute.
- (b) A base or I/O die that also holds cache, memory interfaces or I/O.
- (c) Every compute die (or stack) carries its own copy.
- (d) One compute die acts as primary for the package.
- Target design: all dispatch logic on a dedicated die, with the compute dies holding only cores and caches.
- Grades: EXACT MATCH, PARTIAL, or NOT A MATCH.

**Who gathered what**

- The NVIDIA, Apple, Huawei, Biren, Rebellions, Tenstorrent and Dojo findings, and all Intel findings, were gathered by two helper agents.
- I re-checked their most load-bearing quotes myself:
  - The NVIDIA "Each die contains a GigaThread Engine" figure text.
  - The xe_tile.c "Multi-tile Design" comment.
  - The Asahi t600x-die0.dtsi GPU node.

## Overall classification across products (summary)

### Takeaway
No shipping or announced product I could document puts the front end on a dedicated die with no compute. There is no EXACT MATCH.

The dominant pattern is a replicated front end (c), where each compute die carries a full command processor and scheduler:
- AMD MI300/MI350/MI450
- NVIDIA Blackwell
- Huawei 910C
- Biren BR100
- probably Gaudi 3

A lighter coordination layer sits on top of the replicated front ends:
- AMD: hardware ACE-to-ACE cooperation with a "master" XCC.
- Intel PVC: the driver splits the work statically across stacks.

Only two designs funnel work through a single front end:
- **Apple M1 Ultra (d).** The GPU firmware coprocessor is on die 0 only.
- **Intel Ponte Vecchio, within one stack.** One set of command streamers serves 8 compute tiles that list only cores and L1. The front end is probably on the base tile, which is undisclosed.

The most important finding for the project is that AMD says it considered a separate scheduling chiplet for MI300 and rejected it. The paper gives three reasons:
- wiring between chiplets;
- scheduling throughput as chiplets are added;
- partition flexibility.

The ISCA 2024 quote is under the MI300 section below.

### Cited Findings
| Product | Where the front end sits | Option | How work crosses dies | Grade | Evidence level |
|---|---|---|---|---|---|
| AMD MI300X / MI300A / MI325X (CDNA 3) | Each XCD has its own HWS, hardware queues and 4 ACEs. IODs hold Infinity Cache, HBM PHYs/controllers, the fabric and I/O | (c), with XCC0 as "master" for read-pointer updates and a "nominated XCD" signalling completion | In SPX, the ACE on every XCD reads the same AQL packet and launches its own subset of workgroups (round-robin, configurable). ACEs sync over a high-priority Infinity Fabric channel | NOT A MATCH | VERIFIED (white paper, ISCA 2024, amdgpu/amdkfd source) |
| AMD MI350X / MI355X (CDNA 4) | Same as CDNA 3: "scheduler, hardware queues and ACE" on each XCD. 2 IODs hold Infinity Cache, memory controllers and I/O | (c) | Same driver path as MI300 (per-XCC MQDs) | NOT A MATCH | VERIFIED |
| AMD MI450 / MI455X (CDNA 5, 2026) | White paper names a "front-end command processor" but not its die. The driver for GC 12.1 / gfx1250 has a MES (firmware scheduler) per XCC. In SPX "coop mode" the XCC0 MES is master. MES register accesses are classed local-XCD, remote-XCD or remote-MID | (c), with XCC0 primary (INFERRED from driver) | Per-XCC MQDs with a logical XCC ID and workgroup chunk size 1, as on MI300 | NOT A MATCH (inferred) | Driver VERIFIED; placement INFERRED |
| AMD MI250X (CDNA 2) | Each GCD "constitutes one GPU device" with its own PCIe x16 | (c), not unified | Software only (two GPUs) | NOT A MATCH | VERIFIED (ROCm docs) |
| AMD RDNA 3 (Navi 31/32) | The single GCD holds "core GPU functionality". MCDs hold only Infinity Cache and GDDR6 controllers | Front end on the only compute die. Not (a) to (d) as a multi-compute-die split | n/a (one compute die) | NOT A MATCH | VERIFIED (press release) + INFERRED |
| NVIDIA B200/B300 (Blackwell, Blackwell Ultra) | "Each die contains a GigaThread Engine with MIG control, L2 cache, and 8 GPCs" | (c) | Presented as one CUDA device. The CTA distribution policy across dies is undisclosed | NOT A MATCH | VERIFIED (NVIDIA figure text) |
| NVIDIA Rubin (2026) | 2 compute dies. Front-end placement undisclosed | unknown (likely c) | undisclosed | likely NOT A MATCH | VERIFIED die count only |
| Intel Ponte Vecchio / Max 1550 | Front end is per stack (each stack is a "tile" = complete GPU with its own CCS, GuC and copy engines). Within a stack, compute tiles list only Xe-cores and L1, and the base tile holds L2, PCIe, HBM and fabric. Which die holds the CCS/GuC is undisclosed | (c) across stacks; probably (b) within a stack | Implicit scaling: the driver statically divides workgroups across stacks round-robin | PARTIAL | Mostly VERIFIED; placement inside the stack INFERRED |
| Intel Gaudi 3 | Two identical dies, "transparent to the software". The control block has its own NoC. Its die is undisclosed | likely (c) | Graph compiler orchestrates | NOT A MATCH (as disclosed) | VERIFIED + INFERRED |
| Intel Meteor Lake / Arrow Lake | Render/compute GT (engines and GuC) on the GPU tile. The media GT, with its own GuC, is on the SoC tile | Front end co-located with the engines it feeds | n/a | NOT A MATCH | VERIFIED (driver) + INFERRED |
| Intel Lunar Lake | GPU on the compute tile (monolithic GPU) | n/a | n/a | NOT A MATCH | SECONDARY + VERIFIED driver |
| Intel Panther Lake | The Xe3 GPU tile has "only the GPU compute". Media is on the compute tile | Front end on the GPU tile (INFERRED) | n/a | NOT A MATCH | SECONDARY + VERIFIED driver |
| Apple M1 Ultra | GPU firmware coprocessor (ASC) and its mailbox are instantiated only on die 0, and that single front end drives the GPU cores on both dies | (d) | GPU firmware on die 0 | PARTIAL | VERIFIED (Asahi DT) + INFERRED |
| Huawei Ascend 910 | The task scheduler subsystem and control CPUs are on the Vitruvian compute die. The Nimbus I/O die holds PCIe, network and HCCS only | Front end on the compute die; I/O die has none | n/a | NOT A MATCH (inverse of the target) | VERIFIED (HC31 slides) |
| Huawei Ascend 910C | 2 dies = 2 devices (/dev/davinci per die) | (c), not unified | Software | NOT A MATCH | SECONDARY |
| Biren BR100 | Two identical tiles, each with a PCIe block. The tile also ships alone (BR104) | (c) (INFERRED) | undisclosed | NOT A MATCH | VERIFIED slides + INFERRED |
| Rebellions REBEL-Quad | Four identical compute chiplets over UCIe-A | likely (c) | undisclosed | likely NOT A MATCH | SECONDARY |
| Tenstorrent Blackhole | Dispatch runs as prefetcher and dispatcher kernels on reserved Tensix cores or idle Ethernet cores of the same chip | (c), in software | Software | NOT A MATCH (useful analog) | VERIFIED (tt-metal source) |
| Tesla Dojo | The DIP (host interface + HBM + NIC, no compute) sits at the tile edge. Its dispatch role is undisclosed | unknown | undisclosed | UNKNOWN | SECONDARY |

### Inferences
- **Closest analogs to the coordinator chiplet**, in order. None matches it.
  1. **Ponte Vecchio, within one stack.** One CCS/GuC/copy-engine set serves 8 compute tiles that hold only Xe-cores and L1. The front end is probably on the base tile, but that tile also holds L2, memory and I/O, so it is option (b), not (a). This placement is undisclosed.
  2. **Apple M1 Ultra.** A single front end on die 0 drives the cores on die 1 over UltraFusion, but it lives on a compute die (d).
  3. **Tesla Dojo DIP.** It is physically a non-compute interface die, but its dispatch role is unknown.
- **The project should answer AMD's stated reasons for per-chiplet schedulers.** MI300's ISCA paper gives these reasons for rejecting a separate scheduling chiplet: inter-chiplet wiring, scheduling throughput that scales with chiplet count, and support for variable partition sizes. These are the strongest published arguments against a coordinator chiplet, so a CS254A evaluation should address them directly.
- **MI455X moves the opposite way from the target.** Per the white paper, its L2 moved off the XCD onto the base die (FCD). The driver evidence, however, suggests the dispatch firmware (MES) stayed on each XCD. AMD is therefore stripping caches off the compute die while keeping the front end there.

### Gaps
- No vendor states the physical die of the front end for:
  - Ponte Vecchio (base vs compute tile)
  - Gaudi 3
  - Rubin
  - MI455X (the white paper does not say; driver naming only)
  - Biren
  - Rebellions
- Undisclosed: whether NVIDIA's two GigaThread engines operate as peers or as primary and secondary, and how CTAs are split across Blackwell's dies.

## AMD Instinct MI300X / MI300A / MI325X / MI355X (CDNA 3 and CDNA 4): what is on each XCD vs each IOD/AID, and how SPX gives a single-GPU view

### Takeaway
The hypothesis is confirmed: MI300-class parts use a replicated front end (option c). Each XCD holds its own hardware scheduler (HWS), hardware queue descriptors and four ACEs.

**In SPX mode, there is no single dispatcher dealing out workgroups.**
- The ACE on every XCD reads the same AQL packet from the same user queue.
- Each XCD launches only its own subset of workgroups. Each ACE knows the partition size and its own virtual XCC ID, and the driver programs a round-robin chunk size of 1 workgroup.
- The XCDs synchronize over a dedicated high-priority Infinity Fabric channel.
- A "nominated XCD" signals kernel completion. The driver calls XCC0 the "Master XCC", the only one that updates the queue read pointer.

**The IODs hold no dispatch.** They hold the Infinity Cache, HBM interfaces, the Infinity Fabric network-on-chip, and the inter-package links and PCIe.

AMD's ISCA 2024 paper says it chose "per-chiplet schedulers" instead of "a separate scheduling chiplet".

CDNA 4 (MI350X/MI355X) keeps the same organization and uses the same driver code path.

Grade: NOT A MATCH.

### Cited Findings
**What is on each XCD (CDNA 3)**
- VERIFIED. The CDNA 3 white paper says: "each XCD contains a shared set of global resources such as the scheduler, hardware queues, and four Asynchronous Compute Engines (ACE) that send compute shader workgroups to the Compute Units (CUs)... The four ACEs are each associated with 40 CUs, although at the aggregate level there are only 38 CUs active... The 38 CUs all share a 4MB L2 cache". Figure 3 of the same paper labels "HWS HARDWARE SCHEDULER", ACE0–ACE3, and "HQD0-7" per ACE inside the XCD. — [AMD CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)

**What is on each IOD (CDNA 3)**
- VERIFIED. The CDNA 3 white paper says: "The IODs are manufactured on TSMC's 6nm process and vertically stacked beneath a pair of XCDs. They contain a brand new AMD Infinity Cache and the HBM3 interface to the on-package memory and are connected to the rest of the system by the AMD Infinity Fabric network." It adds: "Each IOD includes two 16-lane, bi-directional inter-package AMD Infinity Fabric links... One of the links is multi-purpose and can be configured to act as a x16 PCIe® Gen 5". The paper also calls the IODs dies "containing system infrastructure". — [AMD CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)
- VERIFIED. The CDNA 3 white paper frames the chip as "a single logical processor with a dozen chiplets, each specialized in both design and fabrication for compute or memory and communication". — [AMD CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)

**How SPX dispatch works (ISCA 2024: the decisive primary source)**

Source: Smith, Loh, Schulte et al. (AMD), "Realizing the AMD Exascale Heterogeneous Processor Vision", ISCA 2024 industry track. Author copy: [ISCA 2024 paper PDF](https://dci.dci-gitlab.cines.fr/webextranet/_downloads/484384c0c918544deb72dfe528d6affa/2024-isca-MI300A-exascale.pdf).

- VERIFIED. Each XCD dispatches for itself: "each MI300A XCD contains the necessary hardware to handle dispatching kernels to that XCD. These Asynchronous Compute Engines (ACE) are responsible for interfacing with the user-mode queues, reading AQL packets, decoding these packets, and appropriately programming microarchitectural resources to initiate the dispatch of the kernel. Further, ACE hardware then finds space within the XCD's compute units for the workgroups, initializes wavefront register state, and gives it a program counter to begin execution. Finally, ACE hardware is responsible for detecting when all workgroups in a kernel have completed and signaling completion indicators to software."
- VERIFIED. The XCDs cooperate on a single dispatch:
  - "MI300A also allows the kernel scheduling hardware on each XCD to work cooperatively with other XCDs to present to user-mode software a multi-XCD partition... when a dispatch packet is submitted into the queue, an ACE in each XCD of a partition will read the AQL packet. All of these processors decode the packet and set up their local microarchitecture to launch a subset of the requested workgroups; the ACE knows how many XCDs are in the partition, so it knows that its XCD is only responsible for executing a subset of the kernel's total workgroups."
  - "The decision of which workgroups are scheduled into which XCD is configurable to allow tradeoffs between factors like inter-workgroup data reuse in the XCD's L2 cache versus initiating work on as many XCDs as possible to maximize memory bandwidth".
- VERIFIED. Synchronization and completion: "all XCDs must indicate that their subset of a dispatch's waves have completed, and their writes are visible to the appropriate coherence scope before a nominated XCD can send a signal that indicates the kernel has completed. The Infinity Fabric on MI300A includes a high-priority communication channel to facilitate performant communication and synchronization between the ACEs on each XCD of a partition." The paper's Figure 13 is titled "Multi-XCD kernel dispatch and completion flow."
- VERIFIED. **AMD explicitly rejected a scheduling chiplet:** "This cooperative protocol allows the partition to take a single kernel dispatch from a single software-visible queue and spread the workgroups across the XCDs, making the partition appear as a single logical GPU despite its multi-chiplet nature... Instead of requiring a separate scheduling chiplet, we used per-chiplet schedulers to reduce inter-chiplet wiring requirements and increase workgroup scheduling throughput as more chiplets are added. This also enables MI300A to present partitions with different numbers of chiplets".
- VERIFIED. The same paper describes the IOD side: "The XCDs and CCDs all connect to the IF interconnect that provides the SoC's network-on-chip (NoC) functionality... The IF routes memory requests to and from the system's 128 HBM memory channels as well as the I/O interfaces. Each memory channel is also paired with a 2MB slice of the Infinity Cache".

**Partitioning (ROCm documentation)**
- VERIFIED. The amd-smi partitioning page says: "SPX: All XCCs work together as one logical GPU". It adds that in SPX "Workgroups are distributed round-robin across all XCCs. You cannot control which XCC a workgroup runs on." In CPX, "Each XCC is its own logical GPU, so you control work placement explicitly." It defines an XCC as "the CUs, ACEs, caches, and global resources of one XCD". — [ROCm amd-smi GPU partitioning](https://rocm.docs.amd.com/projects/amdsmi/en/latest/conceptual/partition.html)
- VERIFIED. An AMD ROCm blog says: "In the SPX mode, workgroups launched to the device are distributed round-robin to the XCDs in the device", and "CPX mode can be viewed as having explicit scheduling privileges for each individual compute element (XCD)." — [ROCm blog, MI300 compute and memory partition modes](https://rocm.blogs.amd.com/software-tools-optimization/compute-memory-modes/README.html)
- VERIFIED. The CDNA 3 white paper says: "the GPU is presented as a single processor so that all XCDs operate for a single user or problem... the GPU can be divided into as many partitions as XCDs... MI300X discrete GPU can be configured with up to eight partitions, one per XCD, while the AMD Instinct MI300A APU has a maximum of three partitions with two XCDs per partition." The partition figure is titled "AMD Instinct™ MI300X and MI325X GPUs: Partitioning and Virtualization". — [AMD CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)

**Linux driver evidence (amdkfd/amdgpu, GC 9.4.3 = MI300 series)**

Every user AQL queue is instantiated once per XCC, and XCC0 is the master:

- **`kfd_mqd_manager_v9.c`, `init_mqd_v9_4_3()`, L733–801** ([link](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/amd/amdkfd/kfd_mqd_manager_v9.c#L733)). VERIFIED.
  - The function loops `for (xcc = 0; xcc < NUM_XCC(mm->dev->xcc_mask); xcc++)` and builds one MQD (memory queue descriptor) per XCC for the same queue.
  - For AQL queues it sets:
    ```c
    m->compute_tg_chunk_size = 1;
    m->compute_current_logic_xcc_id = (local_xcc_start + xcc) % NUM_XCC(mm->dev->xcc_mask);
    switch (xcc) { case 0: /* Master XCC */ m->cp_hqd_pq_control &= ~CP_HQD_PQ_CONTROL__NO_UPDATE_RPTR_MASK; ...
    ```
    This is at L771–783.
  - L743 has `uint32_t local_xcc_start = mm->dev->dqm->current_logical_xcc_start++;`.
  - For PM4 (non-AQL) queues, L786–790 has `m->compute_current_logic_xcc_id = 0; m->compute_tg_chunk_size = 0; m->pm4_target_xcc_in_xcp = q->pm4_target_xcc;`.
  - The AQL default from `init_mqd()` (L314–318) sets `NO_UPDATE_RPTR` on every XCC's copy. Only XCC0 has it cleared.
- **`kfd_mqd_manager_v9.c`, `load_mqd_v9_4_3()`, L935–960.** VERIFIED. `for_each_inst(xcc_id, xcc_mask)` calls `hqd_load(... (uint32_t __user *)p->write_ptr ..., xcc_id)`. That is, every XCC's hardware queue descriptor (HQD) is loaded with the same user write pointer. `destroy_mqd_v9_4_3()` (L907–933) likewise tears down the HQD on each XCC.
- **`kfd_mqd_manager_v9.c`, `init_mqd_hiq_v9_4_3()`, L618–650.** VERIFIED. The kernel-to-HWS interface queue (HIQ) is also per XCC, with the comment `/* Set no_update_rptr = 0 in Master XCC */` at L642.
- **`kfd_mqd_manager_v9.c` L1054–1062.** VERIFIED. The v9_4_3 multi-XCC MQD functions are used for `IP_VERSION(9, 4, 3)`, `(9, 4, 4)` and `(9, 5, 0)`. The CDNA 4 parts therefore use the same per-XCC mechanism.
- **`gfx_v9_4_3.c`, `gfx_v9_4_3_switch_compute_partition()`, ~L817–846** ([link](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/amd/amdgpu/gfx_v9_4_3.c#L817)). VERIFIED. When firmware (PSP) does not do it, the driver writes each XCC's own CP register:
  ```c
  tmp = REG_SET_FIELD(tmp, CP_HYP_XCP_CTL, NUM_XCC_IN_XCP, num_xccs_per_xcp);
  tmp = REG_SET_FIELD(tmp, CP_HYP_XCP_CTL, VIRTUAL_XCC_ID, i % num_xccs_per_xcp);
  WREG32_SOC15(GC, GET_INST(GC, i), regCP_HYP_XCP_CTL, tmp);
  ```
  `gfx_v9_4_3_get_xccs_per_xcp()` (L807–815) reads NUM_XCC_IN_XCP back, with the comment "Value is expected to be the same on all, fetch from first instance".
- **`gfx_v9_4_3.c`, per-XCC firmware queues and doorbells.** VERIFIED.
  - Per-XCC kernel interface queues (KIQ): `amdgpu_gfx_kiq_init(adev, GFX9_MEC_HPD_SIZE, xcc_id)` and `amdgpu_gfx_kiq_init_ring(adev, xcc_id)` at L1085–1091.
  - Per-XCC MEC doorbell ranges: `regCP_MEC_DOORBELL_RANGE_LOWER/UPPER` offset by `xcc_id * adev->doorbell_index.xcc_doorbell_range` at L1992–2000.
- **`kfd_device.c` L352–353.** VERIFIED. GC 9.5.0 maps to `gfx_target_version = 90500` (gfx950).
- SECONDARY. The ROCm system-requirements page lists gfx950 = MI355X/MI350X and gfx942 = MI325X/MI300X/MI300A (search-result summary of the page). — [ROCm system requirements](https://rocm.docs.amd.com/projects/install-on-linux/en/latest/reference/system-requirements.html)

**CDNA 4 (MI350X/MI355X)**
- VERIFIED. The CDNA 4 white paper says: "In the AMD CDNA 4 XCD... the global resources such as the scheduler, hardware queues and Asynchronous Compute Engines (ACE) that send compute shader workgroups to the Compute Units (CUs) only need minor enhancements." — [AMD CDNA 4 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-4-architecture-whitepaper.pdf)
- VERIFIED. On the IODs, the same paper says: "The shared portion of the memory hierarchy including the AMD Infinity Cache™ and memory controllers resides in the IODs that are vertically stacked below the XCDs... the IODs primarily contain components such as SRAM and I/O". It adds that CDNA 4 "employs two larger IODs with a direct connection between them, rather than the four smaller IODs in the previous generation." — [AMD CDNA 4 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-4-architecture-whitepaper.pdf)
- VERIFIED. Partitioning is "similar to the previous generation and can be spatially partitioned along XCD lines", with SPX, DPX, QPX and CPX shown. — [AMD CDNA 4 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-4-architecture-whitepaper.pdf)

### Inferences
- **The answer to "one dispatcher or each XCD for itself?" is each XCD for itself.** All XCC command processors in a partition hold an HQD for the same user queue (same ring, same write pointer). Each knows NUM_XCC_IN_XCP and its own VIRTUAL_XCC_ID or logical XCC ID, and launches only the workgroups that map to it. The driver uses a chunk of 1, giving the documented round-robin. This follows from the ISCA text plus the per-XCC MQD code.
- **One XCD has a modest primary role (d-like).** XCC0's CP is the only one allowed to advance the queue read pointer ("Master XCC"). A nominated XCD signals completion. AMD's design is therefore "replicated front end + light primary".
- **The start XCC rotates per queue.** The per-device counter `current_logical_xcc_start++` rotates which physical XCC is logical XCC 0 for each new queue. This probably spreads small kernels' first workgroups across different XCDs. This is my reading of the code; AMD does not document it.
- **PM4 queues are not spread.** They target one XCC in the partition (`pm4_target_xcc_in_xcp`). Only AQL dispatches get the cooperative multi-XCD treatment, consistent with ISCA's statement that AQL's high-level packet is what makes cooperation possible.
- **MI300A, MI300X and MI325X share the same CDNA 3 XCD and the same mechanism.** The ISCA paper describes MI300A, the white paper's partition figure covers MI300X and MI325X, and the driver's GC 9.4.3 path covers all of them.

### Gaps
- No AMD document says how the doorbell write reaches every XCC's CP in a partition: a fabric broadcast from the IOD, or each CP polling the write pointer. The driver loads the same write-pointer address into each XCC's HQD, but the hardware delivery path is undocumented.
- Not found: the size or latency of the "high-priority communication channel" between ACEs.
- Not found: the exact SPX workgroup-to-XCD mapping options beyond chunk size 1.
- I did not read the Hot Chips 2023/2024 or ISSCC 2024 MI300 talks. The ISCA 2024 paper and the white papers covered the question.
- The CDNA 2 white paper PDF could not be downloaded (it returned an HTML/empty file).

## AMD MI400 / MI450 / MI455X (CDNA 5, 2026): has AMD moved the front end onto a base or I/O die?

### Takeaway
AMD's public CDNA 5 material does not say where the command processor sits. It only says the "front-end command processor architecture" was improved to cut dispatch latency. The package has:
- 8 XCDs (TSMC N2), with no L2 on the XCDs;
- 2 Fabric and Cache Dies (FCDs: 192 MB L2, Infinity Fabric, HBM4 controllers);
- 2 I/O dies (the white paper also calls them "MID" chiplets: UALoE/UALink SerDes, xGMI to the CPU, PCIe Gen6).

The upstream Linux driver for the matching IP (GC 12.1.0, reported to KFD as gfx target 120500, i.e. gfx1250) points to a front end that stays on each XCD:
- one MES (micro-engine scheduler firmware) instance per XCC;
- in SPX "cooperative mode", the MES on XCC0 is the "master" with the others as "slaves" sharing a buffer;
- per-XCC queue descriptors with logical XCC IDs and a workgroup chunk size of 1, as on MI300;
- the MES register-access code classifies accesses as LOCAL_XCD, REMOTE_XCD or REMOTE_MID.

So the evidence points to option (c) with an XCC0 primary, not a move to the base die. This is INFERRED from the driver. Grade: NOT A MATCH (inferred).

### Cited Findings
**AMD CDNA 5 white paper** — [AMD CDNA 5 white paper](https://www.amd.com/content/dam/amd/en/documents/products/technologies/cdna/amd-cdna5-whitepaper.pdf)

- VERIFIED: "Several enhancements to the chip's front-end command processor architecture reduce task dispatch latencies by reducing kernel startup delays and delays between kernels."
- VERIFIED: "The AMD Instinct MI455X GPU, like its predecessor the AMD Instinct MI355X GPU, has 8 Accelerator Complex Die (XCD) chiplets... Each XCD is divided into two Shader Engines (SEs) with 16 WGPs each."
- VERIFIED: "Instead of the previous generation's 32 MB per GPU, the AMD Instinct MI455X GPU has 192 MB, implemented as 96 blocks of 1 MB each on each of the two Fabric and Cache dies (FCDs)."
- VERIFIED: "TSMC's N2 process... for the XCD chiplets and the N3 Performance process... for the FCD and MID chiplets... Figure 8 shows the 8 XCD, 2 IOD, and 2 FCD dies". Figure 8 labels them "XCD: Accelerator Complex Die", "FCD: Fabric and Cache Die" and "IOD: IO Die". (The white paper uses both "MID" and "IOD".)
- VERIFIED: partitioning: "Each GPU can be configured at boot time to have 1, 2, 4, or 8 partitions, each consisting of one to eight XCDs", with SPX, DPX, QPX and CPX shown.

**ServeTheHome (MI455X deep dive, 2026-08-12)** — SECONDARY — [ServeTheHome MI455X deep dive](https://www.servethehome.com/amd-instinct-mi455x-deep-dive-cdna-5-marks-the-next-era-of-instinct/2/)

- The XCDs "remain the location of AMD's performance-critical compute blocks".
- On the FCDs "the extensive Infinity Fabric network is located", along with the L2 and HBM controllers.
- "the IODs hold the SerDes and related circuitry for the UAL/UALoE links", plus xGMI to the CPU and PCIe Gen6.
- The article does not mention the command processor.

**Linux driver: `soc_v1_0.c`** ([link](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/amd/amdgpu/soc_v1_0.c)) — VERIFIED

- The die-revision enum names three die types: `SOC_V1_0_MID_A0_AID_A0_XCD_A0 ... SOC_V1_0_MID_A0_AID_A1_XCD_B0` (L329–334). `soc_v1_0_set_rev_id` composes the revision from `SOC_V1_0_DIE_REV(mid_rev, aid_rev, xcd_rev)`.
- The SMN addressing comment (L113–145) reads: "bit[39:34]: Die ID / bit[32]: local or remote die in same socket", then `/* local die routing for MID0 on local socket */` and `/* Initiated from host, accessing to non-MID0 is cross-die traffic */`.
- GC `IP_VERSION(12, 1, 0)` is the supported GC (L402).

**Linux driver: `kfd_device.c` L473–474** — VERIFIED

- `case IP_VERSION(12, 1, 0): gfx_target_version = 120500;`, i.e. gfx1250.

**gfx1250 = MI450** — SECONDARY (search-result summaries; pages not opened)

- Phoronix and Tom's Hardware report gfx1250 as the MI450-series (CDNA 5) target. AMD has not officially confirmed the mapping.
- Sources: [Phoronix, gfx1250-strict](https://phoronix.com/news/AMD-gfx1250-strict); [Tom's Hardware, MI400 kernel patches](https://www.tomshardware.com/pc-components/gpus/amds-linux-kernel-patches-suggest-enablement-of-next-gen-instinct-mi400-series-ai-gpu-accelerators).

**Linux driver: `mes_v12_1.c`** ([link](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/amd/amdgpu/mes_v12_1.c)) — VERIFIED

- `mes_v12_1_setup_coop_mode()` (L1730–1764):
  ```c
  case AMDGPU_SPX_PARTITION_MODE: adev->mes.enable_coop_mode = 1; adev->mes.master_xcc_ids[xcc_id] = 0;
  ```
  - In DPX the master is `(xcc_id/num_xcc_per_xcp) * (num_xcc / 2)`.
  - In QPX it is `(xcc_id/num_xcc_per_xcp) * (num_xcc / 4)`.
  - In CPX it is `adev->mes.enable_coop_mode = 0;`.
- Comments at L486 and L507: "Suspend gang is handled by master MES" and "Resume gang is handled by master MES".
- L293–294 and L353–354 redirect queue operations: `if (mes->enable_coop_mode) xcc_id = mes->master_xcc_ids[xcc_id];`.
- `mes_v12_1_get_rrmt()` (L533–550):
  ```c
  rrmt_opt->xcd_die_id = mes_v12_1_get_xcc_from_reg(reg);
  rrmt_opt->mode = (xcc_id == rrmt_opt->xcd_die_id) ? MES_RRMT_MODE_LOCAL_XCD : MES_RRMT_MODE_REMOTE_XCD;
  ... else { rrmt_opt->mode = MES_RRMT_MODE_REMOTE_MID;
  ```

**Linux driver: `mes_v12_api_def.h`** (drivers/gpu/drm/amd/include/) — VERIFIED

- L321: `uint32_t mes_coop_mode : 1; /* 0: non-coop; 1: coop */`
- L330–331: `/* shared buffer of master/slaves, valid if mes_coop_mode=1 */ uint64_t coop_sch_shared_mc_addr;`

**Linux driver: `kfd_mqd_manager_v12_1.c` L513–523** — VERIFIED

- The same per-XCC AQL setup as MI300:
  ```c
  m->compute_tg_chunk_size = 1; m->compute_current_logical_xcc_id = (local_xcc_start + xcc) % NUM_XCC(mm->dev->xcc_mask);
  ```
- PM4 queues target a single XCC (`pm4_target_xcc_in_xcp`).

### Inferences
- **The MES for XCC n most likely runs on XCD n.**
  - The MES treats register accesses to its own XCC as "LOCAL_XCD", to another XCC as "REMOTE_XCD", and to everything else as "REMOTE_MID". That classification makes sense if the scheduler for each XCC sits on that XCD.
  - Host-initiated accesses land on MID0 ("accessing to non-MID0 is cross-die traffic"). The host interface therefore sits on an I/O die (MID0), but scheduling does not.
- **The kernel's names map onto the white paper's dies.** MID = the white paper's IOD/"MID" chiplet. AID is probably the kernel name for the FCD base die, which continues MI300's "AID" (active interposer die) naming. This mapping is my inference from the names.
- **Net for CDNA 5: still a replicated per-XCD front end with an XCC0 primary.** The structural change is that L2 moved down to the base die (FCD). The compute die now holds WGPs, their private caches and (inferred) the front end. That is the reverse of the coordinator-chiplet split.

### Gaps
- No AMD disclosure (white paper, ServeTheHome coverage) states the physical die of the CDNA 5 command processor or ACEs. The conclusion rests on driver naming.
- The GC 12.1 = MI450 mapping is secondary. Phoronix reporting via a search summary also mentioned uncertainty about GC 12.1 vs gfx1250. The kernel itself maps GC 12.1.0 to gfx target 120500.
- MI430X (reportedly gfx1251) was not examined.

## AMD MI200 / MI250X (CDNA 2): two GCDs, each its own GPU?

### Takeaway
Confirmed. Each MI250X GCD is a separate GPU device with its own PCIe x16 link to the host, so each GCD carries its own complete front end (option c, with no hardware unification). Software, not hardware, spreads work across the two GCDs. Grade: NOT A MATCH.

### Cited Findings
- VERIFIED. ROCm documentation: the MI250 is "an OAM package that consists of two GCDs, each of which constitutes one GPU device in the system", and "Each GCD maintains its own PCIe x16 link to the host part of the system." — [ROCm MI250 microarchitecture](https://rocm.docs.amd.com/en/develop/reference/gpu-arch/mi250.html)
- VERIFIED (via the CDNA 3 white paper's retrospective): "The AMD CDNA 2 architecture harnessed advanced packaging to couple homogeneous dies into a dual-processor package... This simple approach enabled doubling the resources by replicating compute, memory, and communication". — [AMD CDNA 3 white paper](https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/white-papers/amd-cdna-3-white-paper.pdf)
- VERIFIED. The ISCA 2024 paper says ACEs "in AMD GPUs such as the MI250X work similarly" to MI300's per-XCD ACEs. The cross-XCD cooperation is described as new in MI300A: "MI300A also allows the kernel scheduling hardware on each XCD to work cooperatively". — [ISCA 2024 paper PDF](https://dci.dci-gitlab.cines.fr/webextranet/_downloads/484384c0c918544deb72dfe528d6affa/2024-isca-MI300A-exascale.pdf)

### Inferences
- Because each GCD is a full GPU with its own PCIe endpoint, each must contain its own command processor, ACEs and HWS. The MI300 generation added the cooperative multi-die dispatch on top of this replicated base.

### Gaps
- I could not retrieve the CDNA 2 white paper PDF, so its exact block-diagram wording for the GCD front end is unquoted.

## AMD RDNA 3 (Navi 31/32: GCD + MCDs), RDNA 4, and later chiplet plans

### Takeaway
RDNA 3 splits memory and cache from logic, not dispatch from compute. The single GCD holds the "core GPU functionality": all compute units and, by inference, the command processor and front end. The MCDs hold only Infinity Cache and GDDR6 memory controllers. There is only one compute die, so the front end shares a die with all of the compute. Grade: NOT A MATCH. Structurally it is the reverse of the project: the logic is central and the memory-side chiplets are satellites.

### Cited Findings
- VERIFIED. The AMD press release (Nov 3, 2022) describes a "Graphics Compute Die (GCD) with up to 96 compute units that provide the core GPU functionality" and "Memory Cache Die (MCD) at 37.5mm2, each with up to 16MB of second-generation AMD Infinity Cache technology." The GCD is 5 nm (306 mm²) and the MCDs are 6 nm. — [AMD press release, RDNA 3 chiplet design](https://ir.amd.com/news-events/press-releases/detail/1099/amd-unveils-worlds-most-advanced-gaming-graphics-cards-built-on-groundbreaking-amd-rdna-3-architecture-with-chiplet-design)
- SECONDARY. Each MCD pairs its Infinity Cache with a 64-bit GDDR6 memory controller, so six MCDs give a 384-bit bus. — [TechPowerUp RX 7900 XT review](https://techpowerup.com/review/amd-radeon-rx-7900-xt/2.html); [Tom's Hardware RDNA 3 deep dive](https://www.tomshardware.com/news/amd-rdna-3-gpu-architecture-deep-dive-the-ryzen-moment-for-gpus)

### Inferences
- The MCDs contain only cache and memory PHY/controllers, and the GCD has "the core GPU functionality". The command processor, geometry front end and shader engines are therefore on the GCD. AMD's architecture slides (reproduced by the press) also show this, but I could not retrieve a vendor text quote naming the command processor.

### Gaps
- No vendor text quote names the "command processor" on the GCD. The AnandTech article redirected (site closed), and the Tom's Hardware page body did not load.
- RDNA 4 (Navi 48/44) is widely reported to be monolithic. I did not verify this against an AMD primary source in this session.
- No AMD disclosure of a future chiplet consumer GPU (RDNA 5 / gfx13) was found. Only rumors exist, which are excluded here.

## NVIDIA Blackwell B200/B300/GB200/GB300 and Rubin (2026)

### Takeaway
On Blackwell and Blackwell Ultra, both reticle-sized dies carry a GigaThread Engine, per NVIDIA's own figure description: "Each die contains a GigaThread Engine with MIG control, L2 cache, and 8 GPCs". The front end is replicated (option c), and the two dies present as one CUDA device over the 10 TB/s NV-HBI.

NVIDIA does not disclose:
- whether one GigaThread Engine is primary;
- which die hosts PCIe, NVLink-C2C, the copy engines or the GSP;
- how CTAs are split across dies.

Rubin also uses 2 compute dies, and its front-end placement is undisclosed. Grade: NOT A MATCH.

### Cited Findings
**Blackwell Ultra developer blog** — [NVIDIA developer blog, Blackwell Ultra](https://developer.nvidia.com/blog/inside-nvidia-blackwell-ultra-the-chip-powering-the-ai-factory-era/)

- VERIFIED (I re-checked this in the page HTML): the Figure 1 alt text reads "Diagram of NVIDIA Blackwell Ultra GPU showing dual reticle dies linked by a 10 TB/s NV-HBI interface. Each die contains a GigaThread Engine with MIG control, L2 cache, and 8 GPCs".
- VERIFIED: the section titled "Dual-reticle design: one GPU" says the dies are "functioning as a single, NVIDIA CUDA-programmed accelerator".
- VERIFIED: "Unified compute domain: 160* Streaming Multiprocessors (SMs) across two dies".
- VERIFIED: "Enhanced GigaThread Engine: Next-generation work scheduler providing improved context switching performance and optimized workload distribution across all 160 SMs."
- VERIFIED: "Full coherence: Shared L2 cache with fully coherent memory accesses."

**Rubin platform developer blog** — VERIFIED (first part of page read) — [NVIDIA developer blog, Rubin platform](https://developer.nvidia.com/blog/inside-the-nvidia-rubin-platform-six-new-chips-one-ai-supercomputer/)

- The comparison table lists "Compute dies" = 2 for both Blackwell and Rubin.
- Nothing on GigaThread placement.

**NVIDIA open-gpu-kernel-modules (commit f6913565, 2026-12-01)** — VERIFIED (helper agent) — [NVIDIA open-gpu-kernel-modules](https://github.com/NVIDIA/open-gpu-kernel-modules)

- `src/nvidia/src/kernel/gpu/gpu.c` (~L7899–7983): device-info entries are filtered by `dieletInstance` (matched to `pEntry->groupId`) and `dieLocalInstanceId`.
- GB100 code looks up PBUS/TMR with `DEVICE_INFO_DIELET_INSTANCE_ANY`.
- So the driver enumerates hardware engines per die ("dielet").

**Chips and Cheese** — SECONDARY — [Chips and Cheese, Nvidia's B200](https://chipsandcheese.com/p/nvidias-b200-keeping-the-cuda-juggernaut)

- "Both dies appear to software as a single GPU".
- "L2 partitions on B200 almost certainly correspond to its two dies".
- Thread-to-thread latency is about 90–100 ns within a partition and 190–220 ns across.
- On CTA placement it only speculates: "Perhaps Nvidia's scheduler tries to fill one partition's SMs before going to the other."

### Inferences
- **Two physical GigaThread Engines cooperate to look like one scheduler.** This resembles AMD's cooperative per-XCD scheme, but NVIDIA documents no mechanism.
- **Engines carry per-die identity.** The per-"dielet" engine enumeration in the driver supports that each die carries its own engine copies.

### Gaps
Not disclosed:
- whether the two GigaThread Engines are peers or primary and secondary;
- which die holds PCIe, NVLink-C2C, the copy engines and the GSP;
- the CTA-to-die distribution policy;
- any die-affinity control in CUDA.

Not read:
- the Blackwell technical brief;
- the Hot Chips 2024 slides;
- Rubin Ultra (4 dies).

## Intel Ponte Vecchio / Data Center GPU Max, Gaudi 3, Falcon Shores / Jaguar Shores

### Takeaway
**Ponte Vecchio.** Each of the two stacks is a complete GPU, a "tile" in Intel driver terms. Each stack has:
- its own compute command streamers (4 CCS);
- 9 copy engines;
- its own GuC firmware microcontroller.

So across the package the front end is replicated (c). Spreading one kernel across both stacks ("implicit scaling") is done by the driver, which statically partitions workgroups round-robin across stacks.

Within a stack, Intel's slides list only Xe-cores and L1 for the 8 compute tiles. The base tile carries L2, the PCIe host interface, HBM, the fabric and EMIB. The stack's single front end therefore probably sits on the base tile (b), but Intel does not say so. Grade: PARTIAL, the closest structural analog found.

**Gaudi 3.** Two identical dies act as one device, and control has its own block and NoC. Which die holds it is not disclosed; likely (c). Grade: NOT A MATCH (as disclosed).

**Falcon Shores and Jaguar Shores.** No front-end disclosure.

### Cited Findings
**Linux xe driver: `xe_tile.c` "DOC: Multi-tile Design", L25–72** — VERIFIED (I re-checked this) — [xe_tile.c](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/xe/xe_tile.c#L25)

- "in the Intel world, a 'tile' is pretty close to what most people would think of as being a complete GPU... pretty much all hardware is replicated per-tile, although certain responsibilities like PCI communication, reporting of interrupts to the OS, etc. are handled solely by the 'root tile.'"
- The GT "is where the hardware engines, the execution units, and the GuC all reside."
- "PVC is an example of an Intel platform built on a multi-tile design (i.e., multiple GPUs behind a single PCI device); each PVC tile only has a single GT."
- "multi-GT platforms like MTL only replicate a subset of the GPU hardware and behave differently than multi-tile platforms like PVC where nearly everything is replicated."
- "Per-GT functionality: GuC, Hardware engines, Programmable hardware units".

**Linux xe driver: `xe_pci.c`** — VERIFIED (helper agent)

- The PVC descriptor has `.max_gt_per_tile = 1, .max_remote_tiles = 1` (L376–377), giving 2 tiles.
- The GT engine mask is `BCS0..BCS8 | CCS0..CCS3` (L76–84).
- Side note: `pvc_desc` is `__maybe_unused`/`require_force_probe`, and upstream xe does not currently bind PVC.

**Intel oneAPI GPU Optimization Guide** — VERIFIED

- Multi-stack architecture page ([link](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2024-2/multi-stack-gpu-architecture.html)):
  - "The default for each stack is to use a single Compute Command Streamer (CCS) that includes all the hardware computing resources on that stack."
  - Explicit scaling: "the most common mode is to use each stack as a device... Each stack is an independent entity."
- Work scheduling page ([link](https://www.intel.com/content/www/us/en/docs/oneapi/optimization-guide-gpu/2024-2/work-scheduling-and-memory-distribution.html)):
  - "The root device driver uses deterministic heuristics to distribute work-groups and memory pages to all stacks."
  - "the slowest moving dimension is divided in number-of-stacks chunks and distributed round-robin between stacks."
  - "Static partitioning happens at work-group granularity."
  - Memory is "colored across all stacks" at page granularity.

**Intel Ponte Vecchio deck** — VERIFIED (helper agent) — Gomes (Intel), "Ponte Vecchio: A Multi Tile 3D Stacked Processor", HPC User Forum, Mar 2022, same title as the ISSCC 2022 paper — [Intel deck PDF](https://www.hpcuserforum.com/wp-content/uploads/2021/05/Gomes_Intel_Ponte-Vecchio_Mar2022-HPC-UF.pdf)

- Compute tile: "Per Tile 8 Xe-cores... L1 Cache 4MB Per Tile".
- Base tile: "L2 Cache 144MB, Host Interface PCIe Gen5, HBM2e, Modular Die Fabric Interface (MDFI), EMIB", plus the RAMBO cache and Xe Link PHY.
- Neither slide names a command streamer, dispatcher or GuC.

**Chips and Cheese** — SECONDARY — [Chips and Cheese, Ponte Vecchio](https://chipsandcheese.com/p/intels-ponte-vecchio-chiplets-gone-crazy)

- "The base tile then acts as an IO die".
- The TLB is implemented on the base tile, per Intel's ISSCC presentation.

**Gaudi 3 white paper** — VERIFIED (helper agent) — [Intel Gaudi 3 white paper](https://cdrdv2-public.intel.com/817486/gaudi-3-ai-accelerator-white-paper.pdf)

- "two identical compute dies... The die-to-die connection is transparent to the software, providing performance and behavior equivalent to that of a large unified single die".
- The host link is a single PCIe Gen5 x16.
- "The engine scheduling and entire orchestration is done by the Graph Compiler."

**Gaudi 3 Hot Chips 2024 talk** — VERIFIED (helper agent) — Kaplan — [Hot Chips 2024 Gaudi 3 slides](https://hc2024.hotchips.org/assets/program/conference/day1/60_HC2024.Intel.RomanKaplan.Gaudi3-0826.pdf)

- "Control has a separate block and NOC fabric".
- "Sync Manager handles on-die control logic: Dispatches work to the designated units; Waits on counted events, and triggers start-of-job".

**Falcon Shores** — SECONDARY — [TechCrunch, Falcon Shores not coming to market](https://techcrunch.com/2025/01/30/intel-wont-bring-its-falcon-shores-ai-chip-to-market)

- Intel will "leverage Falcon Shores as an internal test chip, without bringing it to market".

### Inferences
- **PVC within one stack: probably (b).** One CCS/GuC/copy-engine set serves 8 identical compute tiles that list only cores and L1, so the stack's front end is probably on the base tile. That is option (b), which also holds L2, HBM and PCIe. It is the nearest documented layout to "compute dies hold only cores and caches", but the front end shares its die with the memory system and I/O.
- **PVC across stacks: replicated (c), coordinated in software.** The root tile acts as (d) only for PCI and interrupts.
- **PVC's implicit scaling is a software analog of a coordinator.** The driver does static round-robin partitioning across stacks at workgroup granularity, on top of replicated hardware front ends.
- **Gaudi 3: probably (c), possibly with one copy as primary.** The dies are "identical", and the Sync Manager is "on-die", so each die probably carries its own control block. The separate control NoC is a useful precedent for a dedicated control fabric.

### Gaps
- No Intel source states whether PVC's CCS/GuC/copy engines are physically on the base tile or on a compute tile.
- I did not read the Hot Chips 33/34 PVC slides or the ISSCC 2022 paper text. The March 2022 deck of the same title was used.
- Not disclosed for Gaudi 3: which die holds the Sync Manager, the queues and PCIe. The Gaudi 3 driver is not upstream.
- Falcon Shores and Jaguar Shores: no architecture disclosure found.

## Intel client GPUs: Meteor Lake, Arrow Lake, Lunar Lake, Panther Lake

### Takeaway
On Meteor Lake and Arrow Lake, the render/compute command streamers and the primary GuC are on the graphics tile. The media engines moved to the SoC tile and are driven as a separate "Standalone Media GT" with its own GuC. The die split is render vs media, and each block has its own front end, so this is NOT A MATCH.

Lunar Lake puts the GPU on the compute tile (monolithic GPU). Panther Lake has a GPU tile that holds "only the GPU compute", with media on the compute tile. The front end is inferred to be on the GPU tile. Both are NOT A MATCH.

### Cited Findings
**xe driver** — VERIFIED

- `xe_tile.c` L49–52: "platforms like MTL that have separate chips for render and media IP are still only a single logical GPU, but the graphics and media IP blocks are each exposed as a separate GT within that single GPU." — [xe_tile.c](https://github.com/torvalds/linux/blob/17e6e84b2d0a9fe8d44fb3bf491cfea0729ebc19/drivers/gpu/drm/xe/xe_tile.c#L49)
- `xe_pci.c` L916–921: "Before media version 13, the media IP was part of the primary GT".
- The MTL descriptor has `.max_gt_per_tile = 2` (L386–394).
- Arrow Lake reuses `mtl_desc` (L533). (helper agent)

**i915 driver** — VERIFIED (helper agent)

- `i915_pci.c` L751–757:
  ```c
  .type = GT_MEDIA, .name = "Standalone Media GT", ... .engine_mask = BIT(VECS0) | BIT(VCS0) | BIT(VCS2) | BIT(GSC0)
  ```
- `gt/intel_sa_media.c` L29–33: "Standalone media shares the general MMIO space with the primary GT."

**Meteor Lake tile contents** — SECONDARY — [HotHardware, Meteor Lake architecture](https://hothardware.com/reviews/intel-meteor-lake-architecture)

- "The Graphics tile does not house the Media Engine... separated out to reside on the SOC tile, along with the display interfaces".

**Lunar Lake** — SECONDARY plus driver

- The compute tile houses the CPU cores, GPU and NPU. — [Wikipedia, Lunar Lake](https://en.wikipedia.org/wiki/Lunar_Lake)
- The xe `lnl_desc` still has 2 GTs (render + media) on one die (xe_pci.c L399–410), so the GT split is logical, not physical.

**Panther Lake** — SECONDARY — [Chips and Cheese, Panther Lake reveal](https://chipsandcheese.com/p/panther-lakes-reveal-at-itt-2025)

- "the Compute tile has the main CPU complex, the Low Power CPU complex, the ISP, the NPU, the Media engines, and the 8MB Memory Side Cache".
- "The GPU tile only has the GPU compute on board and nothing else".
- "The Platform Controller tile houses all of the I/O IP".

### Inferences
- Each front end sits on the die with the engines it feeds. The render/compute CS and GuC are with the Xe cores on the GPU tile, and the media CS and GuC are with the media engines on the SoC or compute tile. Intel splits dies by function, not by dispatch vs execution.

### Gaps
- No Intel primary source explicitly states "the render command streamer is on the GPU tile". This is inferred from the driver's GT model and the tile contents.
- The Panther Lake display placement comes only from secondary sources.

## Apple M1 / M2 / M3 Ultra (UltraFusion)

### Takeaway
M1 Ultra joins two M1 Max dies, and Apple says it is "recognized by software as one chip". Asahi Linux's device trees show the GPU's firmware coprocessor (ASC) and its mailbox are instantiated only on die 0. The kernel submits all GPU work through that mailbox, so a single front end on die 0 drives GPU cores on both dies.

This is option (d), one compute die primary. Die 1's identical front end is presumably idle. Grade: PARTIAL. It is a single package-wide front end feeding remote-die cores, which is coordinator-like behavior, but it sits on a compute die.

### Cited Findings
- VERIFIED. Apple newsroom (M1 Ultra launch): UltraFusion lets M1 Ultra "behave and be recognized by software as one chip". The release has no explicit "one GPU" wording. — [Apple newsroom, M1 Ultra](https://www.apple.com/newsroom/2022/03/apple-unveils-m1-ultra-the-worlds-most-powerful-chip-for-a-personal-computer/)
- VERIFIED (I re-checked these). Asahi Linux `asahi-wip` device trees:
  - `t600x-die0.dtsi` L3–4 is headed "Devices used on die 0 on the Apple T6002 "M1 Ultra" SoC". It defines `gpu: gpu@406400000` with `reg-names = "asc", "sgx"` (L734–738) and `agx_mbox: mbox@406408000` (L786).
  - `t6002.dtsi` includes `t600x-die0.dtsi` once (L267) but `t600x-dieX.dtsi` for both dies (L268, L280).
  - `t6002.dtsi` L317: "On t6002, the die0 GPU power domain needs both AFR power domains". L379: `compatible = "apple,agx-t6002"`.
  - Links: [t600x-die0.dtsi](https://github.com/AsahiLinux/linux/blob/asahi-wip/arch/arm64/boot/dts/apple/t600x-die0.dtsi); [t6002.dtsi](https://github.com/AsahiLinux/linux/blob/asahi-wip/arch/arm64/boot/dts/apple/t6002.dtsi)
- VERIFIED (helper agent). Asahi GPU driver `drivers/gpu/drm/asahi/hw/t600x.rs` (branch `gpu/rust-wip`): `HWCONFIG_T6002` has `num_dies: 2` (L56) and per-die idle-register mappings for "die 0/die 1" (L32–36). — [t600x.rs](https://github.com/AsahiLinux/linux/blob/gpu/rust-wip/drivers/gpu/drm/asahi/hw/t600x.rs)

### Inferences
- The single GPU firmware instance on die 0's ASC schedules and dispatches work to GPU cores on both dies over UltraFusion. Apple therefore runs one front end for the whole package, located on one of the compute dies.

### Gaps
- M2 Ultra (T6022) and M3 Ultra were not checked, and Asahi does not support M3.
- Apple discloses nothing about GPU work distribution across dies.

## Other multi-die AI GPUs and accelerators: Huawei Ascend 910/910B/910C, Biren BR100, Rebellions REBEL, Tenstorrent Blackhole/Quasar, Tesla Dojo

### Takeaway
None of these products puts dispatch on a dedicated die.

- **Ascend 910** keeps its task scheduler and control CPUs on the compute die. Its separate Nimbus I/O die holds only host, network and interconnect I/O, which is the inverse of the target.
- **Ascend 910C** reportedly exposes each of its two dies as a separate device.
- **Biren BR100** uses two identical tiles that each carry a PCIe block (c, inferred).
- **Rebellions REBEL-Quad** uses four identical compute chiplets, and its front-end placement is undisclosed.
- **Tenstorrent** dispatches in software on reserved cores of the same chip.
- **Tesla Dojo's DIP** is a non-compute host-interface, HBM and NIC die, but no source says it dispatches.

### Cited Findings
**Huawei Ascend 910** — VERIFIED (helper agent, text extracted from the slides) — Hot Chips 31 (2019) — [Hot Chips 31 Ascend slides](https://www.old.hotchips.org/hc31/HC31_1.11_Huawei.Davinci.HengLiao_v4.0.pdf)

- The "AI Training SoC" diagram shows the Virtuvian compute die with "Taishan MP4" CPU clusters, DVPP, "TS Subsys" (task scheduler), L3 cache, DMA engines, "Da Vinci AI Cores 0~31" and a "CHIE NOC (Mesh)".
- The "Nimbus V3" I/O die shows IO, HAC, Network, "PCIE Subsys" (to X86/ARM host), CCIX and "Hydra Subsys".
- "Vitruvian 456mm2, Nimbus 168mm2".
- Caveat: which die each block sits on is read from the diagram layout.

**Huawei Ascend 910C** — SECONDARY — [SGLang Ascend glossary](https://docs.sglang.io/docs/hardware-platforms/ascend-npus/reference/glossary)

- "On the A3 Series, each card has 2 dies, giving 16 devices per node" (/dev/davinci0–15).

**Biren BR100** — VERIFIED (helper agent) — Hot Chips 34 slides — [Hot Chips 34 Biren slides](https://hc34.hotchips.org/assets/program/conference/day1/GPU%20HPC/HC2022.BirenTech.MikeHong.LingjieXu.v01.pdf)

- "One Tapeout, Multiple Products".
- "896GB/s high speed die-to-die interconnect".
- The block diagram shows a PCIe block on each tile. The spec reads "Host Interface PCIe Gen 5 x16 w/ CXL".
- No command-processor block is drawn.

**Rebellions REBEL-Quad** — SECONDARY — [ServeTheHome, REBEL-Quad at Hot Chips 2025](https://www.servethehome.com/rebellions-rebel-quad-ucie-and-144gb-hbm3e-accelerator-at-hot-chips-2025/)

- "four compute ASICs", connected by UCIe-A.
- Dual PCIe Gen5 x16 on the card.

**Tenstorrent tt-metal** — VERIFIED (helper agent)

- `tt_metal/api/tt-metalium/mesh/dispatch_core_config.hpp` L17: `enum class DispatchCoreType : uint32_t { WORKER, ETH, COUNT };` and L19: `enum class DispatchCoreAxis { ROW, COL, COUNT };`. — [dispatch_core_config.hpp](https://github.com/tenstorrent/tt-metal/blob/main/tt_metal/api/tt-metalium/mesh/dispatch_core_config.hpp)
- So prefetcher and dispatcher firmware runs on a reserved row or column of Tensix worker cores, or on idle Ethernet cores, of the same chip.

**Tesla Dojo** — SECONDARY — [The Register, Dojo](https://www.theregister.com/2022/08/24/tesla_supercomputer_dojo); [ServeTheHome, Dojo at Hot Chips 34](https://www.servethehome.com/tesla-dojo-custom-ai-supercomputer-at-hc34/)

- The DIP bridges "between the host CPU and training processors" and provides shared HBM and a 400 Gb/s NIC.
- DIP cards sit at the tile edges over PCIe Gen4.

### Inferences
- **Ascend 910 is the inverse of the coordinator chiplet.** Huawei moved host and network I/O off the compute die but kept the task scheduler with the cores.
- **BR100 must carry a full front end per tile.** The same tile ships alone as BR104 (BR104's single-tile status is SECONDARY), so each tile needs its own command processor.
- **Tenstorrent's dispatch region is an on-die software analog.** Its reserved dispatch row or column is a soft coordinator region inside one chip, not a separate die.

### Gaps
Not disclosed or not found:
- No primary Huawei document on the 910B/910C per-die scheduler.
- Where BR100's command processor sits, and which tile is primary.
- Whether REBEL chiplets each have a command processor.
- Any Tenstorrent dispatch or control chiplet in Quasar/Aegis plans.
- Whether Dojo's DIP performs any dispatch or control.
