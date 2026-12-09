| point | dispatch | L | barrier | total on | total off | change | boundary/kernel | kernel_end - drain_end | idle on | idle off | CTRLLINK (per launch) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| c4x4 | 0 | 1 | - | 173,002 | 173,002 | +0.00% (+0) | 1/1/1 | -18/-23/-12 | 1.54% | 1.54% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x4 | 0 | 16 | - | 173,006 | 173,002 | +0.00% (+4) | 16/16/16 | -3/-8/-1 | 1.57% | 1.56% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x4 | 0 | 64 | - | 173,035 | 172,892 | +0.08% (+143) | 64/64/64 | -1/-1/-1 | 1.76% | 1.68% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x4 | 1 | 1 | 0 | 170,318 | 170,318 | +0.00% (+0) | 3/3/3 | -10/-10/-27 | 0.16% | 0.16% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 1 | 16 | 0 | 170,361 | 170,318 | +0.03% (+43) | 33/33/33 | 20/20/3 | 0.19% | 0.16% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 1 | 64 | 0 | 170,649 | 170,318 | +0.19% (+331) | 129/129/129 | 116/116/99 | 0.36% | 0.16% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 1 | 16 | 1 | 170,326 | 170,318 | +0.00% (+8) | 17/17/17 | 4/4/-13 | 0.17% | 0.16% | cta 0, credit 0, completion 0, barrier 12, descriptor 4 |
| c4x4 | 1 | 16 | 2 | 176,265 | 170,318 | +3.49% (+5947) | 2001/2001/2001 | 1988/1988/1971 | 3.53% | 0.16% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 2 | 1 | 0 | 158,527 | 158,527 | +0.00% (+0) | 3/3/3 | -20/-2/-10 | 0.06% | 0.06% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 2 | 16 | 0 | 158,585 | 158,527 | +0.04% (+58) | 33/33/33 | 10/28/20 | 0.10% | 0.06% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 2 | 64 | 0 | 158,873 | 158,527 | +0.22% (+346) | 129/129/129 | 106/124/116 | 0.28% | 0.06% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x4 | 2 | 16 | 1 | 158,543 | 158,527 | +0.01% (+16) | 17/17/17 | -6/12/4 | 0.07% | 0.06% | cta 0, credit 0, completion 0, barrier 12, descriptor 4 |
| c4x4 | 2 | 16 | 2 | 164,489 | 158,527 | +3.76% (+5962) | 2001/2001/2001 | 1978/1996/1988 | 3.68% | 0.06% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 0 | 1 | - | 92,441 | 92,441 | +0.00% (+0) | 1/1/1 | -9/-47/-13 | 6.19% | 6.19% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x8 | 0 | 16 | - | 92,451 | 92,441 | +0.01% (+10) | 16/16/16 | -1/-32/-1 | 6.25% | 6.24% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x8 | 0 | 64 | - | 91,468 | 91,298 | +0.19% (+170) | 64/64/64 | -1/-1/-1 | 4.71% | 4.53% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| c4x8 | 1 | 1 | 0 | 88,002 | 88,002 | +0.00% (+0) | 3/3/3 | -33/-15/-2 | 0.26% | 0.26% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 1 | 16 | 0 | 88,045 | 88,002 | +0.05% (+43) | 33/33/33 | -3/15/28 | 0.31% | 0.26% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 1 | 64 | 0 | 88,330 | 88,002 | +0.37% (+328) | 129/129/129 | 93/111/124 | 0.63% | 0.26% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 1 | 16 | 1 | 88,014 | 88,002 | +0.01% (+12) | 17/17/17 | -19/-1/12 | 0.27% | 0.26% | cta 0, credit 0, completion 0, barrier 12, descriptor 4 |
| c4x8 | 1 | 16 | 2 | 93,946 | 88,002 | +6.75% (+5944) | 2001/2001/2001 | 1965/1983/1996 | 6.57% | 0.26% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 2 | 1 | 0 | 83,493 | 83,493 | +0.00% (+0) | 3/3/3 | -5/-2/-5 | 0.19% | 0.19% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 2 | 16 | 0 | 83,571 | 83,493 | +0.09% (+78) | 33/33/33 | 25/28/25 | 0.29% | 0.19% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 2 | 64 | 0 | 83,859 | 83,493 | +0.44% (+366) | 129/129/129 | 121/124/121 | 0.63% | 0.19% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| c4x8 | 2 | 16 | 1 | 83,523 | 83,493 | +0.04% (+30) | 17/17/17 | 9/12/9 | 0.23% | 0.19% | cta 0, credit 0, completion 0, barrier 12, descriptor 4 |
| c4x8 | 2 | 16 | 2 | 89,475 | 83,493 | +7.16% (+5982) | 2001/2001/2001 | 1993/1996/1993 | 6.87% | 0.19% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| pcft | 0 | 1 | - | 186,224 | 186,224 | +0.00% (+0) | 1/1/1 | -34/-73/-73 | 2.17% | 2.17% | cta 256, credit 256, completion 256, barrier 0, descriptor 0 |
| pcft | 1 | 1 | 0 | 181,850 | 181,844 | +0.00% (+6) | 3/3/3 | 0/0/0 | 3.50% | 3.49% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
| pcft | 2 | 1 | 0 | 170,173 | 170,173 | +0.00% (+0) | 3/3/3 | -23/-26/-26 | 2.98% | 2.98% | cta 0, credit 0, completion 0, barrier 8, descriptor 4 |
c4x4 d1 off: L=1 170318 vs L=64 170318 -> same
c4x4 d2 off: L=1 158527 vs L=64 158527 -> same
c4x8 d1 off: L=1 88002 vs L=64 88002 -> same
c4x8 d2 off: L=1 83493 vs L=64 83493 -> same
