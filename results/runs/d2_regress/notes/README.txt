Run by tools/regress.sh from a build dir (2 cores per cluster):
  regress.sh <log-dir> 2 2 ''      -> *_c2x2  (mode 3, defaults: contiguous, pool 25)
  regress.sh <log-dir> 4 2 ''      -> *_c4x2
  regress.sh <log-dir> 4 2 '-DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=100'
                                    -> b1p100_*_c4x2
cta_cluster runs with -g9 and -DVX_CFG_EXT_DXA_ENABLE. printf and fence leave
std::cout in hex, so their LAUNCH lines are hexadecimal (pool_pct=19 is 25).
Tree: 7f84a34.
