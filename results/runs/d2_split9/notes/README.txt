n12_mode1_before ran on Vortex 5c0e100 (the tree before the balanced split;
it rounds the contiguous chunk up). The other four ran on the tree committed as
7f84a34. All five: sgemm_chain -n12, 4 clusters x 1 core, L2 and L3 on, link
off, default L2 size.
