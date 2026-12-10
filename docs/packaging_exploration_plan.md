# Packaging-technology exploration: research and plan

Written 2026-12-09 in answer to [packaging_exploration_brief.md](packaging_exploration_brief.md). **This is the plan as it was approved. No simulation was run to write it:** every number from a simulation below comes from runs that were already in `results/all_runs.csv`. Sources are named by a key in brackets and listed at the end.

**Status: approved and run the same day** (stages 0, A, B and C as written; stage D was not run). The results are in [packaging_exploration_discussion.md](packaging_exploration_discussion.md). Three things in this plan turned out differently:
- Stage 0 is 4 configurations, not 3, so the study is 2,300 runs in 235 distinct configurations as planned, with one of them run twice.
- §3.5's expectation that bandwidth would move the organic result did not hold at 4 × 4 and 2 × 8: the organic preset's bandwidth limit costs under 0.4 points there.
- §3.5 repeats figure 1's README in saying `nw`, `lud` and `guassian` are bound by write bandwidth on the current link. The sweep shows the limit hardly binds for them at 4 × 4 and 2 × 8 (results note §4.2).

How sure each real-world number is:
- **A**: measured on a shipped product, read in the vendor's own paper or slides.
- **B**: measured on a test chip, or stated by a vendor or a specification as a target.
- **C**: an assumption made in a paper, a figure seen only in a secondary source, or my own arithmetic.

## Summary

- **The four technologies become three simulator presets.** Organic substrate, 2.5D silicon (bridge and interposer together) and 3D stacking. A bridge and an interposer use the same bump pitch and the same kind of link, so they get the same latency and bandwidth and differ only in energy per bit, reach and cost (§2.3).

  | Preset | Latency per crossing | Real bandwidth per core, each way | The same per simulated core | Energy |
  |---|---|---|---|---|
  | Organic substrate | 30 ns | 12 GB/s | 4.8 GB/s | 1.2 pJ/bit |
  | Silicon bridge | 10 ns | 62 GB/s | 24.8 GB/s | 0.5 pJ/bit |
  | Silicon interposer | 10 ns | 62 GB/s | 24.8 GB/s | 0.4 pJ/bit |
  | 3D stacking (hybrid bonding) | under 1 ns, modelled as 2.5 ns | no limit | no limit | 0.05 pJ/bit |

  The simulated figure is 0.4 times the real one because bandwidth is matched per clock cycle, and the simulated clock is 400 MHz against 1 GHz (§1).

- **The current link is an organic-substrate link, not a bridge.** Its bandwidth was calibrated from MCM-GPU, and MCM-GPU assumes an organic package. Its latency (52.5 ns) is above every organic figure found (20–32 ns). So figure 1's 8.9–11.8% is the cost with a slow organic link, and the bridge case has not been measured yet (§2.4).
- **Only the organic preset's bandwidth can limit this simulator.** A chiplet's two memory ports move at most one 72 B message per cycle each, so any link of 57.6 GB/s per chiplet or more behaves as unlimited. The 2.5D preset reaches that at 4 cores per chiplet. The 2.5D and 3D presets therefore differ from each other in latency and energy only (§1).
- **Latency is the least certain number.** Organic has two product measurements. No shipped 2.5D product publishes what a crossing costs, so its 10 ns is built from specification targets. The plan therefore sweeps latency and bandwidth separately and marks the presets on the sweep, so the conclusions do not rest on one number (§3.2).
- **The plan is about 2,300 runs in 235 configurations, about 1 to 1¼ hours of machine time on 8 build directories.** It needs no simulator change. It gives figure 1 once per technology, two sensitivity curves and a link-energy table (§3).
- **Rough expectation, to be tested:** by interpolating the existing runs on latency alone, going chiplet should cost about 5–7% on organic, 1–2% on 2.5D silicon and about 0% on 3D with hub memory, before bandwidth effects (§3.5).
- **Eleven open questions** are in §4. The three that change the runs: whether latency is carried over in nanoseconds or in clock cycles, whether one 2.5D preset for both bridge and interposer is acceptable, and whether every dispatch policy is needed at every preset.

## 1. What the simulator needs from each technology

A preset is three settings (`docs/link_settings_discussion.md` §2):

| Setting | Meaning | Limits |
|---|---|---|
| `VX_CFG_DATA_LINK_LATENCY` | Cycles one crossing of the data link adds over on-die wiring | At least 1 when a link is built |
| `VX_CFG_DATA_LINK_BW` | Bytes per cycle per chiplet in each direction, split over the chiplet's 2 memory ports | 0 is unlimited |
| `VX_CFG_KMU_LINK_LATENCY` | Total cycles one crossing of the control link takes | 1 is stock (on-die) |

**Conversions.** The clock is 400 MHz, so one cycle is 2.5 ns and 1 B/cycle is 0.4 GB/s.

**Latency** is converted from nanoseconds: cycles = ns / 2.5, rounded up, and at least 1. §4 question 2 asks whether it should be carried over in cycles instead.

**Bandwidth is scaled per core,** as settled (D8 option ii). A real chiplet's die-to-die bandwidth in one direction is divided by its core count and by its clock. That gives bytes per cycle per core. A simulated chiplet of K cores gets K times that:

> setting = real GB/s ÷ real cores ÷ real clock in GHz × K

- The real clock is taken as 1 GHz for every GPU, which is MCM-GPU's simulated clock [MCM]. Neither NVIDIA nor AMD publishes one. A 2 GHz clock would halve every bandwidth setting; the half-bandwidth runs cover that.
- In GB/s the simulated figure is therefore 0.4 times the real one: 12 GB/s per real core is 12 B per cycle, which is 4.8 GB/s at 400 MHz. What is kept is the bytes a core can send per cycle of its own clock.
- The setting follows K. A 2-core chiplet gets half the link of a 4-core chiplet, so total die-to-die bandwidth is the same for every build with the same total cores. The existing runs do not do this: they use 64 B/cycle per chiplet at every K.
- Not adopted, as settled: per-lane scaling, which gives a link about 20 times narrower.

**Control link.** A CTA crosses the same physical link as data. Its latency is set to the stock 1 cycle plus the data link's added cycles.

**Energy** needs no run of its own: energy = link bytes × 8 × pJ/bit × crossings. `link_bytes` and `link_wr_real_bytes` are in `results/all_runs.csv` for every run. Under hub memory a message crosses once. Under per-chiplet memory a remote message is counted once but crosses `VX_CFG_MEM_REMOTE_HOPS` times.

**Two properties of the link model that shape the presets** (`sim/simx/bw_link.h` at Vortex `0ae5a8b`, read, not run):

1. **A built link adds at least 1 cycle (2.5 ns).** A hybrid-bonded crossing takes under 1 ns, so the 3D preset is an upper bound, and the link-off runs are its lower bound.
2. **At 144 B/cycle per chiplet (57.6 GB/s) or more, bandwidth stops mattering.** A lane passes one message per cycle at most. The largest message is 72 B, and a chiplet has two lanes each way. A stage 0 run checks this before anything depends on it (§3.2).

## 2. Preset table

### 2.1 Bandwidth

"Density" is gigabytes per second per millimetre of die edge in one direction. The UCIe specification prints both directions summed (28–224 standard, 165–1,317 advanced), and the top of each range assumes its highest data rate [UCIe1]. The values here are half of those.

| Technology | Bump pitch, reach | Density, one direction | Product figure | Per core, one direction |
|---|---|---|---|---|
| Organic substrate | 100–150 µm, up to 25 mm [UCIe1] [AMD20] | 14–112 GB/s per mm (UCIe standard package, 4–32 GT/s) **B** | MCM-GPU: 768 GB/s per link for a 64-SM module **C**. AMD EPYC 7001: about 21 GB/s each way per link for an 8-core die **A/C** | **12 GB/s per SM** (MCM-GPU) |
| Silicon bridge (EMIB, CoWoS-L) | 55 µm on Sapphire Rapids; up to 2 mm [HC33-I] [UCIe1] | 82–658 GB/s per mm (UCIe advanced package) **B**. Sapphire Rapids: 196 GB/s per mm at 5.4 Gb/s per pin **A**, direction not stated | NVIDIA Blackwell: 10 TB/s between its two dies, 80 SMs each **A**, direction not stated | **62 GB/s per SM** if 10 TB/s is both directions summed; 125 if it is one |
| Silicon interposer (CoWoS-S) | 35–45 µm; about 1 mm at 8.4 Gb/s, 5–7 mm at 2 Gb/s [MI300-ISSCC] [HBM] | As the bridge | AMD MI300: 2.4 and 3.0 TB/s per direction between adjacent base dies, 76 compute units each **A** | **32–39 GB/s per compute unit** |
| 3D stacking (hybrid bonding) | 9 µm today [VC]; UCIe-3D covers 9 µm down to 1 µm [UCIe2] | 4,000 GB/s per mm² of bonded area at 9 µm (UCIe-3D) **B** | AMD MI300X: 2.1 TB/s between each GPU chiplet (38 compute units) and the base die under it **A**, direction not stated | 55 GB/s per compute unit, set by the design; the bond allows far more |

- **Organic.**
  - MCM-GPU's Table 3 gives "768GB/s per link, Ring, 32 cycles/hop" at 1 GHz, for four modules of 64 SMs [MCM]. The package is organic, with ground-referenced signalling at 20 Gb/s per wire. The paper calls 768 GB/s "easily realizable", 1.5 TB/s harder and 3 TB/s in need of new work. It is a design assumption, not a product.
  - AMD's first EPYC has "over 256GB/s total in-package bandwidth" on six links between four 8-core dies [ZEP]. The per-link width (42.6 GB/s both ways) is from secondary sources. It is a CPU, so it is not used for the per-core figure.
  - On a 20 mm die edge the UCIe standard package gives 0.28–2.2 TB/s each way. MCM-GPU's 768 GB/s is inside that range.
- **Bridge.**
  - NVIDIA: "160 Streaming Multiprocessors (SMs) across two dies" and a die-to-die link that "provides 10 TB/s of bandwidth" [NV-BLOG] [NV-PR]. The SM count is "up to", by product. NVIDIA does not say whether 10 TB/s is per direction. The plan takes the lower reading, 5 TB/s each way.
  - Sapphire Rapids' figures are from an Intel slide [HC33-I]. The ISSCC paper's body was not read (§4 question 11).
  - AMD's MI250X joins two GPU dies with a bridge at only 200 GB/s each way [MI250]. Its two dies are two separate GPUs, not one GPU split in two, so it is not used.
- **Interposer.**
  - Figure 7 of AMD's ISCA 2024 paper labels the base-die links "3.0 TB/s/dir (USR)" and "2.4 TB/s/dir (USR)" [MI300-ISCA]. Slide 4 of the Hot Chips 2024 talk gives "6 TB/s bisection" and "4.8 TB/s bisection", and 304 compute units on 8 GPU chiplets, two per base die [MI300-HC]. I read both directly.
  - The same GPU class has 304 AMD compute units or 160 NVIDIA SMs, so a compute unit is about half an SM. Per SM-equivalent, MI300 gives 63–79 GB/s. That matches Blackwell's 62. This step is my inference (**C**).
- **3D.** Bandwidth goes with bonded area, not edge length. One square millimetre at 9 µm pitch carries more than any figure above [UCIe2]. The plan sets no limit.

### 2.2 Latency

Nanoseconds for one crossing in one direction, in three parts. The interface is the transmitter, wire and receiver with the link adapter. The protocol part is serializing, crossing between clock domains, framing, and error checking with retry. The on-die part is the trip to the die edge and from the far die's edge.

| Technology | Interface | Protocol | On-die | End to end | Preset |
|---|---|---|---|---|---|
| Organic substrate | 2–10 | 5–15 | 2–10 | 20–32 measured or assumed; 10–35 plausible | **30 ns** |
| Silicon bridge | 2–5 | 1–3 | 2–10 | 5–18, nothing measured on a product | **10 ns** |
| Silicon interposer | 2–5 | 1–3 | 2–10 | 5–18, nothing measured on a product | **10 ns** |
| 3D stacking (hybrid bonding) | about 0.5 | 0 | about 0 | 0.5–2 | **under 1 ns** (modelled as 2.5) |

- **Organic, end to end.** This is the best-supported row.
  - AMD measures memory latency on the first EPYC as about 90 ns on the core's own die and 141–145 ns on another die in the same package [ZEP] [AMD20] (**A**). An independent run of Intel's latency checker gives 95–100 ns and 157–164 ns [MLC] (**A**). The extra 51–62 ns is a round trip, so one crossing is 25–31 ns. Halving it is my step. It includes the link protocol, the serializers and extra fabric hops on both dies.
  - NVIDIA's Simba test chip lists 20 ns per hop between chiplets and 10 ns per hop inside one [SIMBA] (**B**).
  - MCM-GPU assumes 32 cycles at 1 GHz, 32 ns, covering "data movement time within the local GPM to the edge of the die, serialization and deserialization latency over the inter-GPM link, and the wire latency to the next GPM" [MCM] (**C**). Later GPU studies reuse it [MGVM].
- **Organic, parts.**
  - Interface: UCIe targets under 2 ns for adapter and physical layer together on either package [UCIe1] (**B**). Intel quotes 10–20 ns for its on-package I/O on a standard package [HC34] (**B**). A PCIe-class serializer is "<10 ns" [OFA23].
  - Protocol: organic links carry few wires at high rates, so data is serialized 4:1 to 16:1 and crosses clock domains through FIFOs [SIMBA-J] [AMD20].
- **Bridge and interposer.** No shipped product publishes a crossing latency (**C** overall).
  - Interface: UCIe's 2 ns target [UCIe1]; 3.56 ns for Intel's AIB over a bridge, by Intel's own analysis [AIB]; "end-to-end latency of 5 ns" for GUC's interposer link, validated in silicon [GLINK]; under 2–4 ns for OCP's Bunch of Wires [BOW]. All **B**.
  - Protocol: these links are wide and clock-forwarded, with 2:1 serializing at most. Packing and unpacking a UCIe frame adds one 2 GHz cycle each way in a modelled design [HOTI25]. Architecture studies charge 1–5 cycles for the clock crossing [KITE] [KANNAN].
  - For Sapphire Rapids, "under 10 ns round trip" and "5–8 ns per tile" appear in secondary sources only [HLX].
- **On-die.** The same for organic and 2.5D, since the dies are the same size. A switch on AMD's I/O die costs 2–2.5 ns each way, measured [ICPE]. Intel's server mesh takes up to 18 cycles across the die [ICPE].
- **3D.**
  - UCIe-3D lists 0.5 ns, against 2 ns for the 2D packages: "the latency adder can be a couple of flops on both sides of the die", with no serializer and no adapter [UCIe3D] (**B**).
  - AMD's stacked cache adds 4 cycles to an L3 access, which includes a cache three times as large [VC] (**A**).
  - There is no trip to a die edge: the crossing is vertical, from where the signal already is.
  - Micro-bump stacking is slower. Intel quotes "< 10 ns" for Foveros on Meteor Lake [HC34] (**B**). In this simulator that is the 2.5D latency with no bandwidth limit, a point the latency sweep covers.

### 2.3 Energy, and the simulator settings

| Technology | Energy evidence, pJ/bit | Preset | Range |
|---|---|---|---|
| Organic substrate | 2 (EPYC 7001's on-package serializer, **A**) [ZEP]; 1 (Intel on-package I/O, **B**) [HC34]; 1.17 (NVIDIA test chip, clocking included, **B**) [GRS19]; 0.82–1.75 (Simba, **B**) [SIMBA]; 0.5 target [UCIe3] | 1.2 | 0.5–2 |
| Silicon bridge | 0.5 (Sapphire Rapids, **A**; the slide prints no unit, two secondary sources print pJ/bit) [HC33-I] [HLX]; 0.85 (AIB on Stratix 10, **A**) [AIB]; 0.25–0.3 target [UCIe3] | 0.5 | 0.25–0.85 |
| Silicon interposer | 0.4 (MI300, measured, **A**) [MI300-ISSCC]; 0.56 (TSMC test chip, **B**) [LIP]; 0.25–0.3 (GUC, **B**) [GLINK] | 0.4 | 0.25–0.56 |
| 3D stacking (hybrid bonding) | under 0.05 (Intel's and UCIe-3D's target at 9 µm, **B**) [HC34] [UCIe2]; 0.03 analysed [UCIe3D]. No shipped measurement found. Micro-bump stacking: 0.2 (Lakefield, **A**) [LKF] | 0.05 | 0.01–0.05 |

**The settings.** K is the cores per chiplet: 2, 4 or 8 in figure 1's builds.

| Preset | `DATA_LINK_LATENCY` | `DATA_LINK_BW`, B/cycle at K = 2 / 4 / 8 | In GB/s per chiplet | `KMU_LINK_LATENCY` |
|---|---|---|---|---|
| `org`, organic substrate | 12 (30 ns) | 24 / 48 / 96 | 9.6 / 19.2 / 38.4 | 13 |
| `si`, bridge and interposer | 4 (10 ns) | 124 / 248 / 496 | 49.6 / 99.2 / 198.4 | 5 |
| `3d`, hybrid bonding | 1 (2.5 ns, the model's floor) | 0, unlimited | on-die ports: 51.2 | 2 |
| `off`, lower bound for 3D (existing runs) | 0, no link | 0 | on-die ports: 51.2 | 1 |
| `ref`, the current link (existing runs) | 21 (52.5 ns) | 64 / 64 / 64 | 25.6 | 1 |

The arithmetic:
- **Organic bandwidth.** 768 GB/s ÷ 64 SMs ÷ 1 GHz = 12 B per cycle per core. Times K: 24, 48, 96. Times 0.4: 9.6, 19.2, 38.4 GB/s.
- **2.5D bandwidth.** 10 TB/s ÷ 2 directions ÷ 80 SMs ÷ 1 GHz = 62.5, taken as 62 B per cycle per core. Times K: 124, 248, 496. At K = 4 and 8 this is above 144, so the link is unlimited in effect.
- **Latency.** 30 ns ÷ 2.5 = 12 cycles. 10 ns ÷ 2.5 = 4 cycles. Under 1 ns rounds up to the floor of 1.
- **Control.** 1 + 12 = 13, 1 + 4 = 5, 1 + 1 = 2.

**Why bridge and interposer share one preset.**
- CoWoS-L's bridges have "metal types, layer counts, and pitches" that "align with the offering from CoWoS-S" [TSMC]. Both carry the same wide, clock-forwarded links, so latency is the same.
- The two product bandwidths (62 per SM, 32–39 per compute unit) differ by the unit, not by the technology (§2.1).
- The preset uses the per-SM figure because the organic figure is per SM too. The per-compute-unit reading, 32, is run as the preset's half-bandwidth point (§3.2).
- What does differ, and is not modelled: an interposer is limited to about 3.3 reticles, 2,700 mm² [TSMC], and costs more; bridges sit only under adjacent die edges.
- Energy is computed for each of the two rows.

### 2.4 Where the current link sits

The current link is 21 cycles (52.5 ns) and 64 B/cycle (25.6 GB/s) per chiplet.
- **Bandwidth: organic.** It is 32, 16 and 8 B per cycle per core at K = 2, 4 and 8. The organic preset is 12 and the 2.5D preset 62.
- **Latency: above organic.** 52.5 ns is 1.75 times the organic preset, and above all three organic anchors (20, 25–31 and 32 ns). If latency were carried over in cycles instead (MCM-GPU's 32), it would be below.
- **So the existing results read as "a slow organic link".** The brief's "roughly the bridge case" does not hold against these sources. The link-off runs do stand as the 3D limit.

### 2.5 Packaging class and memory organization

The two are tied, so the report should lead with the natural pairs and show the others as secondary.
- **3D stacking with hub memory.** Compute chiplets sit on a base die that holds the L3 and the DRAM interface. MI300 is built this way [MI300-ISCA].
- **Organic or 2.5D with per-chiplet memory.** Each chiplet keeps an outer edge for its own DRAM, as in MCM-GPU.
- **Organic or 2.5D with hub memory** needs DRAM stacked on the hub, a mixed package. It is the project's main configuration so far.
- **Hop count under per-chiplet memory.** An organic link reaches 25 mm, and the first EPYC has six links among its four dies, one for every pair [ZEP], so one crossing per remote access is plausible. A 2.5D link reaches about 2 mm, so a remote access goes through the hub: two crossings. The plan runs two crossings everywhere and one crossing as a check.

## 3. Experiment plan

### 3.1 Questions

1. What does going chiplet cost under each packaging technology? This is figure 1's number, per preset.
2. Does the coordinator's standing against the fixed splits change with the technology?
3. Which part of the cost is latency and which is bandwidth, per workload?
4. What does the die-to-die traffic cost in energy under each technology?

### 3.2 Runs

Everything figure 1 used is kept: the 7 workloads (10 spec lines: `sgemm_chain`, four `sgemm_layers` presets, `pathfinder`, `nw`, `lud`, `guassian`, `sgemm2`, at figure 1's sizes), the builds 2 × 4, 4 × 2, 2 × 8 and 4 × 4, total L2 of 1 MB, both memory models, Vortex `0ae5a8b`. A "configuration" is one build with one set of flags; it costs one rebuild (about 40 s) and then its 10 runs (about 75–110 s together).

| Stage | What | Configurations | Runs |
|---|---|---|---|
| 0 | Checks before anything else | 3 | 4 |
| A1 | The three presets: 4 builds × 2 memory models × 4 dispatch policies | 96 | 960 |
| A2 | Timing whiskers for the stealing coordinator, as in figure 1: latency ±1 cycle (11 and 13, 3 and 5, and 2 for `3d`) | 40 | 400 |
| A3 | Link off under the stock coordinator, contiguous split and stealing coordinator, so the 3D lower bound exists for every policy (the interleaved split and `sgemm_chain` exist) | 24 | 216 |
| A4 | `si` at half bandwidth (31 B/cycle per core), interleaved split | 8 | 80 |
| B1 | Latency sweep with no bandwidth limit: 5, 10, 20, 30, 52.5 and 80 ns (2, 4, 8, 12, 21, 32 cycles); interleaved split; 4 × 4 and 2 × 8; both memory models | 24 | 240 |
| B2 | Bandwidth sweep at 30 ns: 0.6, 1.2, 2.4, 9.6 and 19.2 GB/s per core (1.5, 3, 6, 24, 48 B/cycle); same builds | 20 | 200 |
| C1 | Per-chiplet memory with one crossing per remote access: `org` and `si`, 4 builds, interleaved split and stealing coordinator | 16 | 160 |
| C2 | Control link at its stock 1 cycle: `org`, both coordinators, 4 × 4 and 2 × 8, hub memory | 4 | 40 |
| **Total** | | **235** | **2,300** |

- **Wall time.** 235 configurations at 116–150 s each is 7.6–9.8 hours of single-thread time. On 8 build directories that is **57–73 minutes**; on 4, about 2 to 2½ hours. The narrowest bandwidth points roughly double `nw`'s run time, which is inside this estimate. For comparison, the 72 link-off runs took 110 s on 8 directories.
- **Stage 0.**
  - Repeat one existing run through the harness and compare cycles (`chk_chain_c2x4_link_d2`).
  - Run `nw` at 4 × 4 with a 10 ns link at 248 B/cycle and with no limit. Equal cycles confirm §1's claim that 144 B/cycle or more is unlimited.
  - Check that no other session is using the build directories.
- **Stage A is the result. Stage B is the map that makes it robust:** if a reader disagrees with a preset's latency or bandwidth, the sweep shows what their number would give.
- **Sweep points that already exist** are reused: 2.5 ns is `3d`, and 4.8 GB/s per core at 30 ns is `org`.
- **Optional stage D, not counted.** Figure 3's first-touch row under each preset: `sgemm_chain` at 4 × 4, the six policies of `map_study`, about 20 runs and the mapper. It tests whether the coordinator's gain from unequal chiplets shrinks as the link gets faster. It should, because the imbalance comes from the cost of remote accesses.

**How it is run.** The same tools as `equal_cores_wl`.
- A spec generator, `results/runs/pkg_presets/tools/gen_specs.py`, modelled on `results/runs/equal_cores_wl/tools/gen_specs.py`.
- Then `split_spec.py`, `run_pieces.sh`, `scripts/strip_log.py` and `scripts/tabulate_runs.py`.
- Sets: `pkg_presets` and `pkg_presets_pc` (stage A), `pkg_sweep` and `pkg_sweep_pc` (stage B), `pkg_checks` (stages 0 and C).
- Labels: `<workload>_c<C>x<K>_<preset>_d<mode>`, with `_lat<N>` or `_bwh` for variants. One line, as an example:

```
nw_c4x4_org_d2 - nw 4 4 -n~256~-p~10 -DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_DATA_LINK_LATENCY=12 -DVX_CFG_DATA_LINK_BW=48 -DVX_CFG_KMU_LINK_LATENCY=13 -DVX_CFG_L2_SIZE=262144
```

### 3.3 Figures and tables

| Output | Shows | From |
|---|---|---|
| Figure P1 | Figure 1's layout with the technology on the x-axis: link off, 3D, 2.5D silicon, organic, current link. One bar or ring per dispatch policy, one panel per memory model. Geometric mean of the 7 workloads against monolithic | A1–A3 and existing runs |
| Figure P2 | Cost against latency per crossing in ns, one line per workload and the mean, with each technology's range shaded | B1 |
| Figure P3 | Cost against bandwidth in GB/s per core at 30 ns, with the presets marked and `nw`, `lud` and `guassian` picked out | B2 |
| Table P4 | Per workload and preset: percent slower than monolithic, for each policy | A1 |
| Table P5 | Link energy per workload and technology: µJ per run, mW averaged over the run, pJ per instruction; writes charged a full block and at their real size | A1 counters × §2.3 |
| Table P6 | The preset table of §2, as the report's hardware table | this file |

A note, `docs/packaging_exploration_discussion.md`, would hold the results. Whether P1 becomes a fourth headline figure is §4 question 10.

**Energy, worked on an existing run.** `nw` at 4 × 4, hub memory, interleaved split, current link: 20,083,456 link bytes, or 5,683,968 with writes at their real size, over 753,328 cycles (1.88 ms).
- 20,083,456 × 8 = 160.7 Mbit. At 1 pJ/bit that is 160.7 µJ, or 85 mW averaged over the run.
- Organic (1.2 pJ/bit): 193 µJ, 102 mW. Interposer (0.4): 64 µJ, 34 mW. Bridge (0.5): 80 µJ, 43 mW. 3D (0.05): 8 µJ, 4 mW.
- With writes at their real size the organic figure is 55 µJ. The write rule matters more than the choice between bridge and interposer.

### 3.4 Sensitivity checks

| Check | How | New runs |
|---|---|---|
| Half and double each preset's bandwidth (D8) | `org`: 2.4 and 9.6 GB/s per core in B2. `si`: half in A4; double is unlimited, in B1 | none beyond A4, B |
| Latency carried over in cycles instead of ns | The 80 ns point (32 cycles) in B1 is MCM-GPU's latency carried over in cycles | none |
| A real clock other than 1 GHz, or a compute unit in place of an SM | Each halves or doubles the bandwidth setting: the same runs as the first row | none |
| Writes charged a full block (`docs/TODO.md` §3) | Timing real bytes needs a simulator change. A bound without one: at their real size (12–16 B against 72 B charged) writes would not stall on the `org` link, so the true cost lies between `org` and the 30 ns point with no bandwidth limit, which B1 runs | none |
| One crossing per remote access | C1 | 160 |
| Control link latency | C2. Claim 1 says it is hidden up to 160 ns | 40 |
| Timing noise of the coordinators | A2, as figure 1 does | 400 |
| Latency and bandwidth of the current link, separated | Its latency with no bandwidth limit is the 52.5 ns point in B1 | none |

### 3.5 What I expect

These are predictions to test, not results.
- **A rough estimate from the existing runs.** Take each workload's cycles with the link off and with the current link, and interpolate on latency alone, with the interleaved split:

  | Geometric mean slower than monolithic, range over the four builds | Hub memory | Per-chiplet memory |
  |---|---|---|
  | Current link, 52.5 ns (measured) | 8.9% to 11.8% | 6.9% to 9.5% |
  | Organic latency, 30 ns | 4.6% to 6.7% | 3.7% to 4.7% |
  | 2.5D latency, 10 ns | 0.8% to 2.0% | 0.4% to 0.8% |
  | 3D, 2.5 ns | −0.7% to 0.2% | −1.2% to −0.4% |
  | Link off (measured) | −1.2% to −0.3% | −1.8% to −0.8% |

- **Bandwidth will move the organic row.** `nw`, `lud` and `guassian` are bound by write bandwidth today at 64 B/cycle. The organic preset gives 24 B/cycle at 4 × 2 and 96 at 2 × 8, so they should get worse on small chiplets and better on large ones.
- **On 2.5D and 3D the bandwidth limit disappears,** so those three workloads should fall furthest.
- **The coordinator's rank against the interleaved split should not change with the technology** while the chiplets are alike. The stock coordinator's deficit should shrink with latency.

### 3.6 Model limits that bear on this

- **Each write is charged a full 64 B block** though it carries 4–8 B (`docs/TODO.md` §3). This is what makes narrow links bind, so it weighs most on the organic preset. §3.4 gives a bound.
- **Remote accesses under per-chiplet memory are charged on the requester's link only** (`docs/TODO.md` §4). A narrow link into a busy home chiplet is not modelled, so organic results with per-chiplet memory are optimistic.
- **No link below 2.5 ns.** The 3D preset is reported as a bracket: link off to 2.5 ns.
- **The bandwidth is split evenly over a chiplet's two ports;** an idle port cannot lend to a busy one.
- **The scale is small.** As settled, the presets are a scaled design point, and the report compares ratios.

## 4. Open questions

For the user:

1. **Relabel the current link?** The sources put it in the organic class (§2.4). Should figure 1 and the report call it a slow organic link, or should figure 1 move to one of the presets?
2. **Latency in nanoseconds or in cycles?** Bandwidth is carried over per clock cycle (12 B per cycle per SM at 1 GHz becomes 12 B per cycle per core at 400 MHz). Latency is carried over in nanoseconds, as D8 recommends (30 ns is 12 cycles). Carried over in cycles, MCM-GPU's organic link would be 32 cycles. The sweep runs both points. Which is the headline? Also worth asking the instructor.
3. **One 2.5D preset for bridge and interposer?** The alternative is two presets with the raw product bandwidths (62 and 32 B per cycle per core). That adds 48 configurations and about 15 minutes, and differs only at 2 cores per chiplet.
4. **Every dispatch policy at every preset?** Stage A1 runs all four, as figure 1 does. Only the interleaved split and the stealing coordinator would halve it to 480 runs.
5. **The hop count per technology:** one crossing for organic and two for 2.5D as the main case (§2.5), or two everywhere with one as a check, as planned?
6. **Fix the write charging or the remote-path shortcut first?** Both need simulator changes (`docs/TODO.md` §3, §4), and both weigh on the organic preset. The plan brackets the first and states the second.
7. **Is stage D wanted,** figure 3's first-touch case per technology?
8. **What should link energy be compared with?** The simulator has no core energy model. The plan reports µJ, average mW and pJ per instruction, and ratios between technologies.
9. **Which 3D technology is the 3D row?** The plan uses hybrid bonding (SoIC, Foveros Direct). Micro-bump stacking (Foveros) is about 10 ns and 0.2 pJ/bit, close to the 2.5D preset.
10. **Does figure P1 become a fourth headline figure?**
11. **Two papers I could not read.** Both are behind a paywall that UCLA's library access would open; if you can pull them, two rows of §2 firm up.
    - Nassif et al., ISSCC 2022 (Sapphire Rapids): the latency of a tile crossing and the 0.5 pJ/bit.
    - Naffziger et al., ISCA 2021 (AMD chiplets): the energy and latency of the link between compute die and I/O die.

For the instructor (the first two are already in the decisions file):

- Are these the figures you would use per packaging technology, and is 10 ns reasonable for a 2.5D crossing with no product measurement behind it?
- Is per-core bandwidth scaling acceptable, with an SM, a compute unit and a Vortex core treated as one core each?
- Question 2 above.

## Sources

Read directly unless noted.

**Organic substrate**
- [MCM] Arunkumar et al., "MCM-GPU: Multi-Chip-Module GPUs for Continued Performance Scalability", ISCA 2017, Tables 1–3, §2.3, §3.2, §3.3. <https://research.nvidia.com/sites/default/files/publications/ISCA_2017_MCMGPU.pdf>
- [GRS19] Poulton et al., "A 1.17-pJ/b, 25-Gb/s/pin Ground-Referenced Single-Ended Serial Link for Off- and On-Package Communication", JSSC 54(1), 2019. <https://research.nvidia.com/sites/default/files/pubs/2019-01_A-1.17-pJ/b%2C-25-Gb/s/pin/JSSCC_2019_GRS_FINAL.pdf>
- [SIMBA] Shao et al., "Simba: Scaling Deep-Learning Inference with Multi-Chip-Module-Based Architecture", MICRO 2019, Table 2. <https://people.eecs.berkeley.edu/~ysshao/assets/papers/shao2019-micro.pdf>
- [SIMBA-J] Zimmer et al., "A 0.32–128 TOPS, Scalable Multi-Chip-Module-Based Deep Neural Network Inference Accelerator With Ground-Referenced Signaling in 16 nm", JSSC 55(4), 2020. <https://people.eecs.berkeley.edu/~ysshao/assets/papers/rc18-jsscc2020.pdf>
- [ZEP] Beck et al., "Zeppelin: an SoC for Multichip Architectures", ISSCC 2018, AMD's slides (slides 9–11, 14–18). The paper itself was not read. <https://www.slideshare.net/slideshow/isscc-2018-zeppelin-an-soc-for-multichip-architectures/88327178>
- [AMD20] Naffziger et al., "AMD Chiplet Architecture for High-Performance Server and Desktop Products", ISSCC 2020, AMD's slides (slides 8–10, 16, 20–21). <https://www.slideshare.net/AMD/amd-chiplet-architecture-for-highperformance-server-and-desktop-products>
- [MLC] "intel mlc EPYC 7601 Xeon E5-2699Av4 (2-socket)", measurements posted 2018-03-23. <https://gist.github.com/kazuki/c6ea34136c767d3b4bacbda5d39970dd>
- [ICPE] Velten et al., "Memory Performance of AMD EPYC Rome and Intel Cascade Lake SP Server Processors", ICPE 2022, §3.1. <https://arxiv.org/pdf/2204.03290>

**Standards**
- [UCIe1] Das Sharma, "The UCIe 1.1 Specification", UCIe Consortium webinar, 2023, slide "UCIe 1.0/1.1: Characteristics and Key Metrics". <https://www.uciexpress.org/_files/ugd/0c1418_bb24a8cef1b042c0a379f47e8fb39d13.pdf>
- [UCIe2] UCIe 2.0 white paper, 2024, Table 1 (UCIe-3D). <https://www.uciexpress.org/_files/ugd/0c1418_66072cdcb38c48a5a225e651bb5071db.pdf>
- [UCIe3] UCIe 3.0 white paper, 2025, Table 1 (power targets by data rate). <https://www.uciexpress.org/_files/ugd/8dc731_746ce30fe54b4988af132f574b6e36d6.pdf>
- [UCIe3D] Das Sharma et al., "High-performance, power-efficient three-dimensional system-in-package designs with universal chiplet interconnect express", Nature Electronics 7, 244–254, 2024, text and Extended Data Table 2. <https://www.nature.com/articles/s41928-024-01126-y>
- [HOTI25] Das Sharma et al., "On-Package Memory with UCIe", Hot Interconnects 2025, §IV.A. <https://arxiv.org/abs/2510.06513>
- [OFA23] Das Sharma, UCIe keynote, OpenFabrics Workshop 2023. <https://www.openfabrics.org/wp-content/uploads/2023-workshop/2023-workshop-presentations/day-2/201_DDasSharma.pdf>
- [AIB] Kehlet, "Accelerating Innovation Through a Standard Chiplet Interface: The Advanced Interface Bus (AIB)", Intel white paper, 2019, Tables 2–3. <https://www.intel.com/content/dam/www/public/us/en/documents/white-papers/accelerating-innovation-through-aib-whitepaper.pdf>
- [BOW] Open Compute Project, "Bunch of Wires (BoW) PHY Specification" v2.0, 2023, §2.2. <https://www.opencompute.org/documents/bow-specification-v2-0d-final-pdf/>

**Silicon bridge**
- [HC33-I] Mahajan and Sane, Intel packaging tutorial, Hot Chips 33, 2021 (slides 34–35 and "EMIB Link Capability"). <https://hc33.hotchips.org/assets/program/tutorials/Tutorial_Mahajan_Sane_HotChips_2021_Talk_final_Formatted_1.pdf>
- [HLX] Hardwareluxx, report of ISSCC 2022 paper 2.2 (Nassif et al., "Sapphire Rapids: The Next-Generation Intel Xeon Scalable Processor"), with its figures, 2022-02-21. Secondary. <https://www.hardwareluxx.de/index.php/news/hardware/prozessoren/58175-isscc-2022-wie-vier-dies-zu-einem-monolithischen-sapphire-rapids-werden.html>
- [NV-PR] NVIDIA, "NVIDIA Blackwell Platform Arrives to Power a New Era of Computing", 2024-03-18. <https://nvidianews.nvidia.com/news/nvidia-blackwell-platform-arrives-to-power-a-new-era-of-computing>
- [NV-BLOG] NVIDIA, "Inside NVIDIA Blackwell Ultra: The Chip Powering the AI Factory Era", 2025-08-22. <https://developer.nvidia.com/blog/inside-nvidia-blackwell-ultra-the-chip-powering-the-ai-factory-era>
- [MI250] Smith and James, AMD Instinct MI200, Hot Chips 34, 2022, and AMD's ROCm documentation for the MI250. <https://rocm.docs.amd.com/en/docs-7.2.3/conceptual/gpu-arch/mi250.html>
- [TSMC] TSMC, CoWoS technology page. <https://3dfabric.tsmc.com/english/dedicatedFoundry/technology/cowos.htm>

**Silicon interposer**
- [MI300-ISCA] Smith, Loh et al., "Realizing the AMD Exascale Heterogeneous Processor Vision", ISCA 2024, §IV–V, Figure 7. <https://www.computermachines.org/joe/publications/pdfs/isca2024_exascale.pdf>
- [MI300-HC] Smith and Alla, "AMD Instinct MI300X Generative AI Accelerator and Platform Architecture", Hot Chips 2024, slide 4. <https://www.hc2024.hotchips.org/assets/program/conference/day1/23_HC2024.AMD.MI300X.ASmith(MI300X).v1.Final.20240817.pdf>
- [MI300-ISSCC] Smith et al., "AMD Instinct MI300 Series Modular Chiplet Package", ISSCC 2024, paper 11.1, DOI 10.1109/ISSCC49657.2024.10454441. Read from a third-party copy.
- [LIP] Lin et al., "A 7nm 4GHz Arm-core-based CoWoS Chiplet Design for High Performance Computing", VLSI Circuits 2019 and JSSC 55(4), 2020. Abstracts only. <https://doi.org/10.1109/JSSC.2019.2960207>
- [GLINK] GUC, GLink 2.3LL press release, 2022-10-26. <https://design-reuse.com/news/52890/guc-glink-2-3ll-d2d-interconnect-ip-2-5d.html>
- [HBM] O'Connor et al., "Fine-Grained DRAM", MICRO 2017, §2.1. <https://www.cs.utexas.edu/users/skeckler/pubs/MICRO_2017_Fine_Grained_DRAM.pdf>

**3D stacking**
- [HC34] Gomes et al., "Meteor Lake and Arrow Lake: Intel Next-Gen 3D Client Architecture Platform with Foveros", Hot Chips 34, 2022 (slides 9–12, 25, 29). <https://hc34.hotchips.org/assets/program/conference/day2/Mobile%20and%20Edge/Meteor_Lake_Hotchips%20_%20Wilfred%20_%20final_submit%20(1).pdf>
- [LKF] ISSCC 2020 press kit, summary of paper 8.1 (Lakefield). <https://static1.squarespace.com/static/6130ef779c7a2574bd4b8888/t/6148cdd35c041a37fce15718/1632161241557/2020+Press+Kit.pdf>
- [VC] Wuu et al., "3D V-Cache: the Implementation of a Hybrid-Bonded 64MB Stacked Cache for a 7nm x86-64 CPU", ISSCC 2022, AMD's slides (slides 15, 20–21, 26). <https://www.slideshare.net/slideshow/3d-vcache/251610597>

**What other architecture studies assume**
- [MGVM] Pratheek et al., "Designing Virtual Memory System of MCM GPUs", MICRO 2022, Table I (768 GB/s, about 32 ns; 16 and 64 ns as sensitivity). <https://www.csa.iisc.ac.in/~arkapravab/papers/MICRO22_MGvm.pdf>
- [KITE] Bharadwaj et al., "Kite: A Family of Heterogeneous Interposer Topologies Enabled via Accurate Interconnect Modeling", DAC 2020, Table 2. <https://bpb-us-e1.wpmucdn.com/sites.gatech.edu/dist/c/332/files/2020/04/kite_dac2020.pdf>
- [KANNAN] Kannan, Enright Jerger and Loh, "Enabling Interposer-based Disintegration of Multi-core Processors", MICRO 2015, §5. <https://www.eecg.utoronto.ca/~enright/Kannan_MICRO48.pdf>
