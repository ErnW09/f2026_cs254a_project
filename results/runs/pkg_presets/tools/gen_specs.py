#!/usr/bin/env python3
"""Write the specs for the packaging-technology study
(docs/packaging_exploration_plan.md §2.3 and §3.2): sets pkg_presets and
pkg_presets_pc (stage A), pkg_sweep and pkg_sweep_pc (stage B) and pkg_checks
(stages 0 and C).

Workloads, builds, total L2 (1 MB / clusters) and dispatch codes are those of
figure 1 (results/runs/equal_cores_wl/tools/gen_specs.py), with sgemm_chain
added. K is the cores per chiplet. The presets:
  org  organic substrate: latency 12, bandwidth 12*K B/cycle, control link 13
  si   2.5D silicon:      latency 4,  bandwidth 62*K B/cycle, control link 5
  3d   hybrid bonding:    latency 1,  no bandwidth limit,     control link 2
The _pc sets add per-chiplet memory with pages interleaved.

Stage A (pkg_presets{,_pc}_spec.txt):
  A1 <w>_<b>_<preset>_d<m>         every preset, dispatch 0-3
  A2 <w>_<b>_<preset>_d3_lat<L>    mode 3, data-link latency of the preset +-1
                                   (org 11/13, si 3/5, 3d 2)
  A3 <w>_<b>_off_d<m>              link off (no link or control-link flag),
                                   dispatch 0, 1, 3, workloads but sgemm_chain
  A4 <w>_<b>_si_d2_bwh             si at half bandwidth (31*K), interleaved
Stage B (pkg_sweep{,_pc}_spec.txt), 4x4 and 2x8, interleaved, no control-link
flag:
  B1 <w>_<b>_L<L>_binf_d2          latency 2..32, no bandwidth limit
  B2 <w>_<b>_L12_b<tok>_d2         latency 12, b*K B/cycle, b = 1.5..48 per core
Stages 0 and C (pkg_checks_spec.txt):
  chk_*                            the stage-0 checks
  C1 <w>_<b>_<preset>_h1_d<m>      per-chiplet memory, one crossing per remote
                                   access (VX_CFG_MEM_REMOTE_HOPS=1)
  C2 <w>_<b>_org_ctl1_d<m>         hub, org with the control link at stock 1

Usage: gen_specs.py <out dir>   (writes the five *_spec.txt files and prints
                                 the configurations and runs per stage)
"""
import os
import sys
from collections import OrderedDict

WORKLOADS = [  # (label key, app, args with '~' for a space)
    ("chain", "sgemm_chain", "-n64"),
    ("mlp", "sgemm_layers", "-p~mlp"),
    ("dec8", "sgemm_layers", "-p~decode"),
    ("dec4", "sgemm_layers", "-p~decode~-m~4"),
    ("mixed", "sgemm_layers", "-p~mixed"),
    ("pathfinder", "pathfinder", "-n64"),
    ("nw", "nw", "-n~256~-p~10"),
    ("lud", "lud", "-s~64"),
    ("gauss", "guassian", "-q~-s~32"),
    ("sgemm2", "sgemm2", "-n~64~-t~4"),
]
BUILDS = [("c2x4", 2, 4), ("c4x2", 4, 2), ("c2x8", 2, 8), ("c4x4", 4, 4)]
SWEEP_BUILDS = [("c4x4", 4, 4), ("c2x8", 2, 8)]
DISPATCH = {
    "d0": [],
    "d1": ["-DVX_CFG_CHIPLET_DISPATCH=1"],
    "d2": ["-DVX_CFG_CHIPLET_DISPATCH=2"],
    "d3": ["-DVX_CFG_CHIPLET_DISPATCH=3", "-DVX_CFG_REBALANCE_BASE=1",
           "-DVX_CFG_REBALANCE_POOL=25"],
}
PC = ["-DVX_CFG_CHIPLET_MEMORY=1", "-DVX_CFG_MEM_PLACEMENT=0"]
HOPS1 = ["-DVX_CFG_MEM_REMOTE_HOPS=1"]
TOTAL_L2 = 1048576

# preset: (data-link latency, bandwidth B/cycle per core or None, control link)
PRESETS = OrderedDict([("org", (12, 12, 13)), ("si", (4, 62, 5)), ("3d", (1, None, 2))])
WHISKERS = {"org": [11, 13], "si": [3, 5], "3d": [2]}
SWEEP_LAT = [2, 4, 8, 12, 21, 32]
SWEEP_BW = [("1p5", 1.5), ("3", 3), ("6", 6), ("24", 24), ("48", 48)]


def bw_flag(per_core, k):
    v = per_core * k
    assert float(v).is_integer(), (per_core, k)
    return f"-DVX_CFG_DATA_LINK_BW={int(v)}"


def link(lat, bw=None, kmu=None):
    """Data-link (and control-link) flags; bw is already B/cycle per chiplet."""
    f = [f"-DVX_CFG_DATA_LINK_LATENCY={lat}"]
    if bw is not None:
        assert isinstance(bw, int) and bw > 0, bw
        f.append(f"-DVX_CFG_DATA_LINK_BW={bw}")
    if kmu is not None:
        f.append(f"-DVX_CFG_KMU_LINK_LATENCY={kmu}")
    return f


def preset_link(p, k, lat=None, bw_per_core=None, kmu=True):
    plat, pbw, pkmu = PRESETS[p]
    bpc = pbw if bw_per_core is None else bw_per_core
    bw = None if bpc is None else int(bpc * k)
    if bpc is not None:
        assert float(bpc * k).is_integer()
    return link(plat if lat is None else lat, bw, pkmu if kmu else None)


def line(label, app, args, c, k, d, mem, linkf):
    flags = DISPATCH[d] + mem + linkf + [f"-DVX_CFG_L2_SIZE={TOTAL_L2 // c}"]
    return f"{label} - {app} {c} {k} {args} {' '.join(flags)}"


def presets_spec(pc):
    mem = PC if pc else []
    st = OrderedDict((s, []) for s in ("A1", "A2", "A3", "A4"))
    for w, app, args in WORKLOADS:
        for b, c, k in BUILDS:
            for p in PRESETS:
                for d in ("d0", "d1", "d2", "d3"):
                    st["A1"].append(line(f"{w}_{b}_{p}_{d}", app, args, c, k, d, mem,
                                         preset_link(p, k)))
            for p in PRESETS:
                for lat in WHISKERS[p]:
                    st["A2"].append(line(f"{w}_{b}_{p}_d3_lat{lat}", app, args, c, k, "d3", mem,
                                         preset_link(p, k, lat=lat)))
            if w != "chain":
                for d in ("d0", "d1", "d3"):
                    st["A3"].append(line(f"{w}_{b}_off_{d}", app, args, c, k, d, mem, []))
            st["A4"].append(line(f"{w}_{b}_si_d2_bwh", app, args, c, k, "d2", mem,
                                 preset_link("si", k, bw_per_core=31)))
    return st


def sweep_spec(pc):
    mem = PC if pc else []
    st = OrderedDict((s, []) for s in ("B1", "B2"))
    for w, app, args in WORKLOADS:
        for b, c, k in SWEEP_BUILDS:
            for lat in SWEEP_LAT:
                st["B1"].append(line(f"{w}_{b}_L{lat}_binf_d2", app, args, c, k, "d2", mem,
                                     link(lat)))
            for tok, bpc in SWEEP_BW:
                assert float(bpc * k).is_integer(), (bpc, k)
                st["B2"].append(line(f"{w}_{b}_L12_b{tok}_d2", app, args, c, k, "d2", mem,
                                     link(12, int(bpc * k))))
    return st


def checks_spec():
    st = OrderedDict((s, []) for s in ("0", "C1", "C2"))
    chain = ("sgemm_chain", "-n64")
    nw = ("nw", "-n~256~-p~10")
    # must reproduce equal_cores/c2x4_link_d2 and equal_cores_pc/c4x4_link_d1
    # (same flags as equal_cores_wl's chk_* lines)
    st["0"].append(line("chk_chain_c2x4_link_d2", *chain, 2, 4, "d2", [], link(21, 64)))
    st["0"].append(line("chk_chain_c4x4_link_d1", *chain, 4, 4, "d1", PC, link(21, 64)))
    # does 248 B/cycle (si at K=4) behave as unlimited?
    st["0"].append(line("chk_nw_c4x4_L4_b248_d2", *nw, 4, 4, "d2", [], link(4, 248)))
    st["0"].append(line("chk_nw_c4x4_L4_binf_d2", *nw, 4, 4, "d2", [], link(4)))
    for w, app, args in WORKLOADS:
        for b, c, k in BUILDS:
            for p in ("org", "si"):
                for d in ("d2", "d3"):
                    st["C1"].append(line(f"{w}_{b}_{p}_h1_{d}", app, args, c, k, d, PC + HOPS1,
                                         preset_link(p, k)))
        for b, c, k in SWEEP_BUILDS:
            for d in ("d0", "d3"):
                st["C2"].append(line(f"{w}_{b}_org_ctl1_{d}", app, args, c, k, d, [],
                                     preset_link("org", k, kmu=False)))
    return st


def config_of(l):
    f = l.split()
    return (f[3], f[4], " ".join(f[6:]))


EXPECTED = {  # file -> stage -> (configurations, runs)
    "pkg_presets": {"A1": (48, 480), "A2": (20, 200), "A3": (12, 108), "A4": (4, 40)},
    "pkg_sweep": {"B1": (12, 120), "B2": (10, 100)},
    "pkg_checks": {"0": (4, 4), "C1": (16, 160), "C2": (4, 40)},
}
EXPECTED["pkg_presets_pc"] = EXPECTED["pkg_presets"]
EXPECTED["pkg_sweep_pc"] = EXPECTED["pkg_sweep"]

MEANING = [
    "# New data-link meaning: VX_CFG_DATA_LINK_LATENCY is the cycles a crossing adds, "
    "VX_CFG_DATA_LINK_BW is B/cycle",
    "# per chiplet per direction (absent: no limit), VX_CFG_KMU_LINK_LATENCY is the "
    "control link's total cycles (absent: stock 1).",
    "# Line: <label> <ref> <app> <clusters> <cores> <args> <CONFIGS...>, '~' for a space.",
]


def main():
    out = sys.argv[1]
    files = [
        ("pkg_presets", presets_spec(False), "hub memory",
         "Stage A: the org, si and 3d presets (A1), mode-3 latency whiskers (A2), link off (A3), "
         "si at half bandwidth (A4)."),
        ("pkg_presets_pc", presets_spec(True), "per-chiplet memory, pages interleaved",
         "Stage A: the org, si and 3d presets (A1), mode-3 latency whiskers (A2), link off (A3), "
         "si at half bandwidth (A4)."),
        ("pkg_sweep", sweep_spec(False), "hub memory",
         "Stage B: latency sweep with no bandwidth limit (B1), bandwidth sweep at latency 12 (B2)."),
        ("pkg_sweep_pc", sweep_spec(True), "per-chiplet memory, pages interleaved",
         "Stage B: latency sweep with no bandwidth limit (B1), bandwidth sweep at latency 12 (B2)."),
        ("pkg_checks", checks_spec(), "hub memory unless the flags say otherwise",
         "Stage 0 checks (chk_*), per-chiplet memory with one crossing (C1), "
         "control link at stock 1 (C2)."),
    ]
    labels = {}
    all_configs = set()
    tot_c = tot_r = 0
    print(f"{'file':16} {'stage':5} {'configs':>7} {'runs':>5}")
    for name, st, mem, what in files:
        body = []
        fc = set()
        for s, ls in st.items():
            cfgs = {config_of(l) for l in ls}
            print(f"{name:16} {s:5} {len(cfgs):7} {len(ls):5}")
            assert (len(cfgs), len(ls)) == EXPECTED[name][s], (name, s, len(cfgs), len(ls))
            fc |= cfgs
            body += ls
        # Labels carry no memory tag (the set says it), so a hub file and its
        # _pc twin share labels. Within a file, and between files of different
        # stages, every label is unique.
        stage = name.replace("_pc", "")
        flabs = [l.split()[0] for l in body]
        assert len(set(flabs)) == len(flabs), f"duplicate label in {name}"
        for lab in flabs:
            for other, olabs in labels.items():
                if other != stage:
                    assert lab not in olabs, f"label {lab} of {name} also in {other}"
            labels.setdefault(stage, set()).add(lab)
        for l in body:
            assert len(l.split()) >= 7
        print(f"{name:16} {'all':5} {len(fc):7} {len(body):5}")
        tot_c += sum(len({config_of(l) for l in ls}) for ls in st.values())
        tot_r += len(body)
        all_configs |= fc
        head = [
            f"# Made by results/runs/pkg_presets/tools/gen_specs.py: set {name}, {mem}.",
            f"# {what} Run with scripts/run_spec.sh.",
        ] + MEANING
        with open(os.path.join(out, f"{name}_spec.txt"), "w") as f:
            f.write("\n".join(head + body) + "\n")
    assert (tot_c, tot_r) == (236, 2300), (tot_c, tot_r)
    print(f"{'total':16} {'':5} {tot_c:7} {tot_r:5}   "
          f"({len(all_configs)} distinct across all files)")


if __name__ == "__main__":
    main()
