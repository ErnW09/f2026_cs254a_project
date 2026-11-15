# CS254A Project Proposal 

Project number: 26   Project title: Central Coordinator for Chiplet-based GP-GPU Systems

Team members: Arjun Ganesan, Ernest Wang

# **1 Why this project**

Traditional silicon dies are limited to \~800mm^2 with larger dies having significant yield implications. Chiplet architectures have been introduced to solve this “area” problem, at the cost of interconnect speed. With the rise of useful LLM-based agents, the compute demand has exponentially increased, thus spurring interest in chiplet based architectures. Modern models contain a significant amount of GEMM operations, which potentially incur a heavy kernel launch overhead for each launched GEMM. As neural networks grow deeper in size, this overhead becomes a non-significant portion of the overall run time for inference. Without the monolithic limit, we are interested in investigating significantly more complicated distribution and launching logic and its impacts on performance in consideration of slower chiplet-to-chiplet interconnects.

*Arjun Ganesan*: Background in design verification and interest in chiplet architecture. Interested in chiplets due to working with them and UCIe protocols in last job

*Ernest Wang:* Background in advanced packaging and system technology co-optimization. Generally interested in how advanced packaging enables better architectures

# **2 Problem and goal**

Can a significantly more complicated central coordinator chiplet that hosts the KMU and the sync-ownership directory reduce launch overhead for chains of GEMMs compared to a standard layout? We hope to formulate an argument using Vortex GPU as a baseline of how increased central coordination logic addresses the chiplet interconnect weakness and how it translate to performance

# **3 Approach**

Vortex changes: We aim to create a highly abstract black box simulation using SimX 

Starting references: 

- Arunkumar, Akhil, et al. "MCM-GPU: Multi-chip-module GPUs for continued performance scalability." ACM SIGARCH Computer Architecture News 45.2 (2017): 320-332.  
- Feng, Yuan, et al. "Barre chord: Efficient virtual memory translation for multi-chip-module gpus." 2024 ACM/IEEE 51st Annual International Symposium on Computer Architecture (ISCA). IEEE, 2024\.  
- Chen, Zhiqiang, et al. "A Deadlock-Free Bridge Module for Inter-Chiplet Cache-Coherent Communication in an Open Chiplet Ecosystem." 2026 IEEE International Symposium on High Performance Computer Architecture (HPCA). IEEE, 2026\.  
- Kim, Hyojong, et al. "Coda: Enabling co-location of computation and data for multiple gpu systems." ACM Transactions on Architecture and Code Optimization (TACO) 15.3 (2018): 1-23.  
- Chung, Euijun, Jae Hyung Ju, and Hyesoon Kim. "Making Locality-aware GEMM Compatible with Page-Granularity Placement on Chiplet GPUs." arXiv preprint arXiv:2606.11718 (2026).

# **4 Expected outcome**

Deliverables: Two configurable builds of multi-chiplet Vortex in SIMX and their performance results: one with our coordinator chiplet augmentations and one without 

Metrics: Launch cycles per GEMM and inter-chiplet traffic

Benchmarks: The GEMMs should run identically on both builds

There is clear indication that the complex coordinator either reduces or doesn’t reduce launch overhead and traffic

Experiments: Run both builds with varying amounts of GEMMs to mimic increasing neural network depth and to see the scaling effect of number of launches on launch overhead

# **5 Stretch goal**

If we have definitive findings on the effect of the more complex coordinator chiplet, we will try to make the central chiplet data-aware. It should place each CTA on the chiplet that owns the data that CTA uses. This will result in less cross-chiplet data movement. We could measure the effects of this in tandem with the more complex central coordinator chiplet.

# **6 Milestones**

\[Checkpoint 1\]: Have the basic multi-chiplet build working properly

\[Submission Date\]: Have both builds running and data to compare results

# **7 Risks and questions**

Risks and uncertainties: 

- The coordinator chiplet changes may not have any verifiable effect

Questions for the instructor: \[items\]

- Is this an interesting problem to address, what literature are we potentially missing?