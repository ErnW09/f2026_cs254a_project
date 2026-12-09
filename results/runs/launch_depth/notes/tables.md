### launch_depth (44 runs, all passed)

#### 4x4, link on: cycles (idle %) by launch-buffer depth

| dispatch | control latency | depth 1 | depth 2 | depth 4 | depth 8 |
|---|---|---|---|---|---|
| central | 1 | 174,109 (1.67) | 173,002 (1.54) | 172,962 (1.08) | 169,804 (0.66) |
| central | 16 | 174,109 (1.70) | 173,002 (1.56) | 172,962 (1.11) | 169,804 (0.68) |
| mode 3 | 1 | 158,434 (0.06, stolen 0) | 158,279 (0.06, stolen 0) | 158,283 (0.07, stolen 0) | 158,396 (0.06, stolen 0) |
| mode 3 | 16 | 158,434 (0.09, stolen 0) | 158,279 (0.09, stolen 0) | 158,283 (0.10, stolen 0) | 158,396 (0.09, stolen 0) |
| contiguous | 1 | 170,318 (0.16) |  |  | 170,318 (0.16) |
| interleaved | 1 | 158,644 (0.10) |  |  | 158,217 (0.05) |

#### 4x8, link on: cycles (idle %) by launch-buffer depth

| dispatch | control latency | depth 1 | depth 2 | depth 4 | depth 8 |
|---|---|---|---|---|---|
| central | 1 | 92,470 (6.07) | 92,441 (6.19) | 89,859 (4.15) | 84,120 (0.30) |
| central | 16 | 92,470 (6.12) | 92,441 (6.24) | 89,859 (4.20) | 84,120 (0.35) |
| mode 3 | 1 | 83,510 (0.23, stolen 0) | 83,479 (0.23, stolen 0) | 83,528 (0.28, stolen 0) | 83,675 (0.42, stolen 0) |
| mode 3 | 16 | 83,510 (0.29, stolen 0) | 83,479 (0.29, stolen 0) | 83,528 (0.34, stolen 0) | 83,675 (0.47, stolen 0) |
| contiguous | 1 | 88,080 (0.28) |  |  | 88,032 (0.25) |
| interleaved | 1 | 83,372 (0.16) |  |  | 83,675 (0.37) |

#### 4x4, link on, chiplet 3 slow (42 cycles, 64 B/cycle), mode 3, latency 1

| depth | cycles | idle % | stolen | CTAs per chiplet (last launch) |
|---|---|---|---|---|
| 1 | 167,566 | 3.60 | 12 | 66,65,65,60 |
| 2 | 167,916 | 3.74 | 12 | 66,65,65,60 |
| 4 | 168,692 | 4.15 | 8 | 66,65,65,60 |
| 8 | 172,090 | 5.94 | 0 | 64,64,64,64 |

