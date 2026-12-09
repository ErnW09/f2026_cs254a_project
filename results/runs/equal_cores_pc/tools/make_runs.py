#!/usr/bin/env python3
"""Run list for equal_cores_pc: the equal_cores set (headline figure 1) with
per-chiplet memory and pages interleaved (VX_CFG_CHIPLET_MEMORY=1,
VX_CFG_MEM_PLACEMENT=0: page p homed at chiplet p % C; 2 hops to a remote
page and code local, the defaults).

Every label, and every other setting, is equal_cores': sgemm_chain -n64 with
a chain of 3, total L2 1 MB (L2_SIZE = 1 MB / clusters), data link 21 cycles
and 64 B/cycle per chiplet (new meaning) or off.

  c1x8_mono, c1x16_mono       one chiplet: every page is local; checks that the
                              monolithic baseline is the same as with hub memory
  <build>_link_<d>            builds c2x4, c4x2, c2x8, c4x4; d0 stock central
  <build>_nolink_<d>          dispatch, d1 contiguous, d2 interleaved, d3 mode 3
  <build>_link_<d>_lat20/22   (interleaved base, pool 25); data-link latency
                              20 and 22 for d0 and d3

  make_runs.py                writes lists/runs.tsv (scripts/rerun/run.py format)
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SET = "equal_cores_pc"
COLS = "set label status app args configs perf debug env table link_map reason".split()
MEM = "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0"
D = {
    "d0": "",
    "d1": "-DVX_CFG_CHIPLET_DISPATCH=1",
    "d2": "-DVX_CFG_CHIPLET_DISPATCH=2",
    "d3": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_REBALANCE_BASE=1 -DVX_CFG_REBALANCE_POOL=25",
}


def configs(dispatch, clusters, cores, lat):
    link = f"-DVX_CFG_DATA_LINK_LATENCY={lat} -DVX_CFG_DATA_LINK_BW=64" if lat else ""
    parts = [dispatch, MEM, link, f"-DVX_CFG_L2_SIZE={1048576 // clusters}",
             f"-DVX_CFG_NUM_CLUSTERS={clusters}", f"-DVX_CFG_NUM_CORES={cores}",
             "-DVX_CFG_L2_ENABLE -DVX_CFG_L3_ENABLE"]
    return " ".join(p for p in parts if p)


def row(label, cfg):
    r = dict.fromkeys(COLS, "")
    r.update(set=SET, label=label, status="run", app="sgemm_chain", args="-n64", configs=cfg)
    return r


rows = [row("c1x8_mono", configs("", 1, 8, 0)), row("c1x16_mono", configs("", 1, 16, 0))]
for b in ("c2x4", "c4x2", "c2x8", "c4x4"):
    cl, co = int(b[1]), int(b[3])
    for d, flags in D.items():
        rows.append(row(f"{b}_link_{d}", configs(flags, cl, co, 21)))
        rows.append(row(f"{b}_nolink_{d}", configs(flags, cl, co, 0)))
    for d in ("d0", "d3"):
        for lat in (20, 22):
            rows.append(row(f"{b}_link_{d}_lat{lat}", configs(D[d], cl, co, lat)))

os.makedirs(os.path.join(HERE, "lists"), exist_ok=True)
path = os.path.join(HERE, "lists", "runs.tsv")
with open(path, "w") as f:
    f.write("# written by tools/make_runs.py; scripts/rerun/run.py format\n")
    f.write("\t".join(COLS) + "\n")
    for r in rows:
        f.write("\t".join(r[c] for c in COLS) + "\n")
print(f"{path}: {len(rows)} runs")
