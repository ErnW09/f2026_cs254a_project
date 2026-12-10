#!/usr/bin/env python3
"""Figures and tables of the packaging-technology study
(docs/packaging_exploration_plan.md §3.3 and §3.4).

Usage:
    scripts/plot_packaging.py [--out DIR] [--only NAME[,NAME...]] [--allow-missing]
                              [--list-skipped] [--selftest]

  --out DIR        where figures go (default results/figures); each figure writes
                   DIR/<name>.svg, DIR/<name>.png and DIR/data/<name>.csv with
                   exactly the numbers it plots; each table writes
                   DIR/data/<name>.csv and prints a markdown version.
  --only NAMES     comma-separated subset of: packaging_cost (figure P1),
                   packaging_latency_sweep (P2), packaging_bandwidth_sweep (P3),
                   packaging_summary_latency and packaging_summary_effects
                   (S1 and S2, the study in two figures),
                   packaging_cost_by_workload (table P4), packaging_energy (table
                   P5), packaging_checks (sensitivity table), packaging_vs_plan
                   (plan §3.5's estimate against the measurement), integrity.
  --allow-missing  skip what is absent (or not PASSED) and list it at the end.
                   Without it, a missing, duplicated or failed run stops the
                   script with the set and label it wanted. A duplicated run
                   always stops it.
  --selftest       FOR TESTING THE LAYOUT ONLY: every missing run of the new
                   sets is fabricated in memory from the existing link-off and
                   current-link runs of the same workload and build. Figures are
                   stamped, CSVs start with a '# SELFTEST' line, and an --out
                   under results/ is refused. Implies --allow-missing.

Every number is read from results/all_runs.csv (one row per run, key = set +
label); nothing measured is typed in. The cost metric is figure 1's
(headline_figures/make_figures.py, fig1_ratio and fig1_panel): per workload,
cycles over the monolithic GPU's cycles (hub memory, 1 x 8 or 1 x 16 at the
same total cores, for both memory models); sgemm_layers' four presets enter as
their own geometric mean; the geometric mean over the 7 workloads, as percent
slower. The integrity section checks that this code reproduces figure 1's own
data CSV before anything new is trusted.

Runs read (labels as written by results/runs/pkg_presets/tools/gen_specs.py;
the _pc twin of a set is per-chiplet memory with the same labels):
  monolithic     equal_cores c1x8_mono, c1x16_mono; equal_cores_wl <w>_c1x8_mono, ...
  ref            equal_cores{,_pc} <b>_link_d<m>; equal_cores_wl{,_pc} <w>_<b>_link_d<m>
  off            equal_cores{,_pc} <b>_nolink_d<m>; equal_cores_wl{,_pc} <w>_<b>_nolink_d2;
                 pkg_presets{,_pc} <w>_<b>_off_d<m> (m = 0, 1, 3)
  org / si / 3d  pkg_presets{,_pc} <w>_<b>_<p>_d<m>[_lat<L>], <w>_<b>_si_d2_bwh
  sweep          pkg_sweep{,_pc} <w>_<b>_L<L>_binf_d2, <w>_<b>_L12_b<tok>_d2
  checks         pkg_checks <w>_<b>_<p>_h1_d<m>, <w>_<b>_org_ctl1_d<m>, chk_*
Run in the project container (matplotlib):
  ./container.sh exec "cd /work && python3 scripts/plot_packaging.py"
"""

import argparse
import csv
import hashlib
import math
import sys
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# --------------------------------------------------------------------------
# The technologies: docs/packaging_exploration_plan.md §2.3 ("The settings"
# and the energy table) and §2.2 (plausible end-to-end latency). The only place
# a hardware number is written down; every label and unit below is derived.
CYCLE_NS = 2.5          # 400 MHz (§1)
GBS_PER_BPC = 0.4       # 1 B/cycle = 0.4 GB/s (§1)
WRITE_CHARGED_B = 72    # a write message as link_bytes charges it: a 64 B block + 8 B header
TECHS = OrderedDict([
    # key: name, data-link latency (cycles), bandwidth (B/cycle per core, or
    # per chiplet for the current link; None = no limit), control link (cycles),
    # plausible latency in ns (§2.2), energy rows (name, preset, low, high pJ/bit)
    ("off", dict(name="Link off", lat=0, bw_core=None, kmu=1, ns_range=None, energy=[])),
    ("3d", dict(name="3D stacking", lat=1, bw_core=None, kmu=2, ns_range=(0.5, 2),
                energy=[("3D stacking (hybrid bonding)", 0.05, 0.01, 0.05)])),
    ("si", dict(name="2.5D silicon", lat=4, bw_core=62, kmu=5, ns_range=(5, 18),
                energy=[("Silicon bridge", 0.5, 0.25, 0.85),
                        ("Silicon interposer", 0.4, 0.25, 0.56)])),
    ("org", dict(name="Organic substrate", lat=12, bw_core=12, kmu=13, ns_range=(10, 35),
                 energy=[("Organic substrate", 1.2, 0.5, 2.0)])),
    # The current link: 64 B/cycle per chiplet at every K. §2.4 places it in the
    # organic class, so its energy row uses organic's pJ/bit (see the report).
    ("ref", dict(name="Current link", lat=21, bw_chiplet=64, kmu=1, ns_range=None,
                 energy=[("Current link (organic class)", 1.2, 0.5, 2.0)])),
])
SI_HALF_BW_CORE = 31                  # A4, `_bwh`
SWEEP_LAT = [2, 4, 8, 12, 21, 32]     # B1, cycles
ORG_IN_CYCLES = 32                    # MCM-GPU's organic link carried over in cycles, not ns (check b)
assert ORG_IN_CYCLES in SWEEP_LAT
SWEEP_BW = [("1p5", 1.5), ("3", 3), ("6", 6), ("24", 24), ("48", 48)]   # B2, B/cycle per core
UNLIMITED_BPC_CHIPLET = 144           # §1: at or above this per chiplet the link never binds

# Builds as in figure 1: (name, chiplets, cores per chiplet, monolithic label)
BUILDS = [("c2x4", 2, 4, "c1x8_mono"), ("c4x2", 4, 2, "c1x8_mono"),
          ("c2x8", 2, 8, "c1x16_mono"), ("c4x4", 4, 4, "c1x16_mono")]
BUILD = {b[0]: b for b in BUILDS}
SWEEP_BUILDS = ["c4x4", "c2x8"]
# The 7 workloads of figure 1, each counted once; sgemm_layers' four presets
# enter as their own geometric mean (headline_figures/make_figures.py).
WORKLOADS = [("sgemm_chain", ["chain"]), ("sgemm_layers", ["mlp", "dec8", "dec4", "mixed"]),
             ("pathfinder", ["pathfinder"]), ("nw", ["nw"]), ("lud", ["lud"]),
             ("guassian", ["gauss"]), ("sgemm2", ["sgemm2"])]
WL_KEYS = [k for _, ks in WORKLOADS for k in ks]
KEY_NAME = {"chain": "sgemm_chain", "mlp": "sgemm_layers -p mlp",
            "dec8": "sgemm_layers -p decode", "dec4": "sgemm_layers -p decode -m 4",
            "mixed": "sgemm_layers -p mixed", "pathfinder": "pathfinder", "nw": "nw",
            "lud": "lud", "gauss": "guassian", "sgemm2": "sgemm2"}
# Picked out in P3: the workloads with by far the most link writes per read
# (figure 1's README: 8-22 under hub memory). Not "bound by write bandwidth":
# at 30 ns and 52.5 ns removing the limit barely moves them
# (docs/packaging_exploration_discussion.md §4.2).
WRITE_BOUND = ["nw", "lud", "guassian"]
MEMS = [("hub", "Hub memory"), ("pc", "Per-chiplet memory, pages interleaved")]
MEM_SHORT = {"hub": "Hub memory", "pc": "Per-chiplet memory"}
POLICIES = [("d0", "Coordinator, stock round robin"),
            ("d3", "Coordinator with work stealing"),
            ("d1", "Per-chiplet, contiguous split"),
            ("d2", "Per-chiplet, interleaved split")]
POLICY = dict(POLICIES)


def build_text(b):
    _, c, k, _ = BUILD[b]
    return f"{c} × {k}"


def tech_unit_parts(t):
    """A technology's link in physical units, from TECHS: [latency, bandwidth...]."""
    s = TECHS[t]
    if s["lat"] == 0:
        return ["no link"]
    ns = f"{s['lat'] * CYCLE_NS:g} ns"
    if "bw_chiplet" in s:
        per_chiplet = s["bw_chiplet"] * GBS_PER_BPC
        per_core = sorted({s["bw_chiplet"] / kk * GBS_PER_BPC for _, _, kk, _ in BUILDS})
        return [ns, f"{per_chiplet:g} GB/s per chiplet",
                f"({per_core[0]:g}–{per_core[-1]:g} per core)"]
    if s["bw_core"] is None:
        return [ns, "no bandwidth limit"]
    return [ns, f"{s['bw_core'] * GBS_PER_BPC:g} GB/s per core"]


def tech_units(t):
    p = tech_unit_parts(t)
    return ", ".join(p[:2]) + (" " + " ".join(p[2:]) if len(p) > 2 else "")


# --------------------------------------------------------------------------
# run variants: what was run, and where its row lives

class V:
    """One run variant: kind (ref, off, org, si, 3d, sweep, h1, ctl1), dispatch,
    a label suffix or tag, and its link (latency cycles, B/cycle per core or
    None for no limit, per-chiplet B/cycle for the current link)."""

    def __init__(self, kind, d, extra="", lat=0, bw_core=None, bw_chiplet=None, hops=None,
                 desc=""):
        self.kind, self.d, self.extra = kind, d, extra
        self.lat, self.bw_core, self.bw_chiplet, self.hops = lat, bw_core, bw_chiplet, hops
        self.desc = desc

    def bw_per_core(self, k):
        if self.bw_chiplet is not None:
            return self.bw_chiplet / k
        return self.bw_core


def v_ref(d, extra=""):
    return V("ref", d, extra, lat=TECHS["ref"]["lat"], bw_chiplet=TECHS["ref"]["bw_chiplet"],
             desc=f"current link, {d}{extra}")


def v_off(d):
    return V("off", d, desc=f"link off, {d}")


def v_preset(p, d, lat=None, bwh=False):
    s = TECHS[p]
    extra = (f"_lat{lat}" if lat is not None else "") + ("_bwh" if bwh else "")
    return V(p, d, extra, lat=s["lat"] if lat is None else lat,
             bw_core=SI_HALF_BW_CORE if bwh else s["bw_core"], desc=f"{p} {d}{extra}")


def v_sweep(lat, tok=None, bpc=None):
    tag = f"L{lat}_binf" if tok is None else f"L{lat}_b{tok}"
    return V("sweep", "d2", tag, lat=lat, bw_core=bpc, desc=tag)


def v_h1(p, d):
    s = TECHS[p]
    return V("h1", d, p, lat=s["lat"], bw_core=s["bw_core"], hops=1, desc=f"{p} h1 {d}")


def v_ctl1(d):
    s = TECHS["org"]
    return V("ctl1", d, "org", lat=s["lat"], bw_core=s["bw_core"], desc=f"org ctl1 {d}")


def v_tech(t, d):
    """The run behind technology t under dispatch d (P1, P4)."""
    if t == "ref":
        return v_ref(d)
    if t == "off":
        return v_off(d)
    return v_preset(t, d)


def locate(v, w, b, mem):
    """(set, label) of variant v for workload key w, build b, memory model mem."""
    pc = "_pc" if mem == "pc" else ""
    if v.kind == "ref":
        if w == "chain":
            return f"equal_cores{pc}", f"{b}_link_{v.d}{v.extra}"
        return f"equal_cores_wl{pc}", f"{w}_{b}_link_{v.d}{v.extra}"
    if v.kind == "off":
        if w == "chain":
            return f"equal_cores{pc}", f"{b}_nolink_{v.d}"
        if v.d == "d2":
            return f"equal_cores_wl{pc}", f"{w}_{b}_nolink_d2"
        return f"pkg_presets{pc}", f"{w}_{b}_off_{v.d}"
    if v.kind in ("org", "si", "3d"):
        return f"pkg_presets{pc}", f"{w}_{b}_{v.kind}_{v.d}{v.extra}"
    if v.kind == "sweep":
        return f"pkg_sweep{pc}", f"{w}_{b}_{v.extra}_d2"
    if v.kind == "h1":
        assert mem == "pc", "one crossing per remote access exists only for per-chiplet memory"
        return "pkg_checks", f"{w}_{b}_{v.extra}_h1_{v.d}"
    if v.kind == "ctl1":
        assert mem == "hub", "the control-link check ran with hub memory only"
        return "pkg_checks", f"{w}_{b}_org_ctl1_{v.d}"
    raise ValueError(v.kind)


def locate_mono(w, b):
    mono = BUILD[b][3]
    return ("equal_cores", mono) if w == "chain" else ("equal_cores_wl", f"{w}_{mono}")


# --------------------------------------------------------------------------
# the run table

class Missing(Exception):
    pass


class Runs:
    def __init__(self, path, allow_missing, selftest):
        self.allow = allow_missing or selftest
        self.selftest = selftest
        self.rows, self.dups = {}, set()
        with open(path, newline="") as fh:
            for r in csv.DictReader(fh):
                k = (r["set"], r["label"])
                if k in self.rows:
                    self.dups.add(k)
                self.rows[k] = r
        self.used = OrderedDict()        # key -> row, every run a number came from
        self.missing = OrderedDict()     # key -> why
        self.fabricated = set()

    def get(self, set_name, label, fab=None):
        k = (set_name, label)
        if k in self.dups:
            sys.exit(f"duplicated run {set_name}/{label} in results/all_runs.csv")
        r = self.rows.get(k)
        if r is None:
            if self.selftest and fab is not None:
                self.fabricated.add(k)
                return fab()
            self.miss(k, "absent")
        if r["status"] != "PASSED":
            self.miss(k, f"status {r['status']}")
        self.used[k] = r
        return r

    def miss(self, k, why):
        if not self.allow:
            sys.exit(f"run {k[0]}/{k[1]}: {why} in results/all_runs.csv "
                     "(--allow-missing skips it)")
        self.missing.setdefault(k, why)
        raise Missing(k)


def opt(f, *a):
    try:
        return f(*a)
    except Missing:
        return None


def gmean(xs):
    return math.exp(sum(math.log(x) for x in xs) / len(xs))


def pct(ratio):
    return (ratio - 1.0) * 100.0


def span(xs):
    xs = [x for x in xs if x is not None]
    return (min(xs), max(xs)) if xs else (None, None)


class Study:
    def __init__(self, runs):
        self.R = runs

    def row(self, v, w, b, mem):
        return self.R.get(*locate(v, w, b, mem), fab=lambda: self.fabricate(v, w, b, mem))

    def cyc(self, v, w, b, mem):
        return int(self.row(v, w, b, mem)["wall_cycles"])

    def mono(self, w, b):
        return int(self.R.get(*locate_mono(w, b))["wall_cycles"])

    def key_ratio(self, v, w, b, mem):
        return self.cyc(v, w, b, mem) / self.mono(w, b)

    @staticmethod
    def every(f, args):
        """f over every argument tuple; a missing run raises only after all were
        tried, so the skipped-run list names every run a value needed."""
        xs = [opt(f, *a) for a in args]
        if None in xs:
            raise Missing(args)
        return xs

    def wl_ratio(self, v, name, b, mem):
        """Figure 1's per-workload ratio (sgemm_layers: its presets' geometric mean)."""
        return gmean(self.every(self.key_ratio, [(v, k, b, mem) for k in dict(WORKLOADS)[name]]))

    def mean_pct(self, v, b, mem):
        """Figure 1's quantity: % slower than monolithic, geometric mean of 7 workloads."""
        return pct(gmean(self.every(self.wl_ratio, [(v, n, b, mem) for n, _ in WORKLOADS])))

    def wl_pct(self, v, name, b, mem):
        return pct(self.wl_ratio(v, name, b, mem))

    # ---- self-test only: a plausible stand-in for a run not yet made --------
    def fabricate(self, v, w, b, mem):
        """SELFTEST ONLY. Cycles from the same workload's real link-off and
        current-link runs: a latency share linear in ns and a bandwidth share
        growing as 1/bandwidth, calibrated so the current link's own settings give
        its own cycles, plus a deterministic jitter of up to 0.4%."""
        k = BUILD[b][2]
        off = self.cyc(v_off("d2"), w, b, mem)
        d = v.d if v.d in ("d0", "d1", "d2", "d3") else "d2"
        ref_row = self.row(v_ref(d), w, b, mem)
        ref2 = self.cyc(v_ref("d2"), w, b, mem)
        policy = int(ref_row["wall_cycles"]) / ref2
        extra = max(ref2 - off, 0)
        lat_ns = v.lat * CYCLE_NS
        ref_ns = TECHS["ref"]["lat"] * CYCLE_NS
        inv = lambda bpc: 0.0 if bpc is None or bpc * k >= UNLIMITED_BPC_CHIPLET else 1.0 / bpc  # noqa: E731
        ref_inv = inv(TECHS["ref"]["bw_chiplet"] / k)
        lat_part = 0.6 * extra * lat_ns / ref_ns
        bw_part = 0.4 * extra * inv(v.bw_per_core(k)) / ref_inv if ref_inv else 0.0
        if v.kind == "off" or v.lat == 0:
            lat_part = bw_part = 0.0
        c = (off + lat_part + bw_part) * policy
        if v.hops == 1:
            c -= 0.25 * lat_part
        h = int(hashlib.sha1(repr(locate(v, w, b, mem)).encode()).hexdigest()[:8], 16)
        c *= 1 + 0.004 * ((h % 2001) / 1000.0 - 1.0)
        r = dict(ref_row)
        r["wall_cycles"] = str(int(round(c)))
        r["status"] = "PASSED"
        if v.kind == "off":
            for f in ("link_bytes", "link_wr", "link_wr_real_bytes"):
                r[f] = ""
        if v.hops == 1:
            r["remote_hops"] = "1"
        return r


# --------------------------------------------------------------------------
# output helpers

class Out:
    def __init__(self, path, selftest):
        self.dir = Path(path)
        self.data = self.dir / "data"
        self.selftest = selftest

    def csv(self, name, header, rows):
        self.data.mkdir(parents=True, exist_ok=True)
        with open(self.data / f"{name}.csv", "w", newline="") as fh:
            if self.selftest:
                fh.write("# SELFTEST: values for missing runs are fabricated; not results\n")
            w = csv.writer(fh)
            w.writerow(header)
            for r in rows:
                # 6 decimals, so a value read back rounds as the unrounded one does
                w.writerow(["" if v is None else f"{v:.6f}" if isinstance(v, float) else v
                            for v in r])

    def save(self, fig, name, mf):
        self.dir.mkdir(parents=True, exist_ok=True)
        if self.selftest:
            fig.text(0.995, 0.997, "SELF-TEST: values for missing runs are fabricated, not results",
                     ha="right", va="top", fontsize=9, color="#c0392b", fontweight="bold")
        dpi = mf.PNG_WIDTH_PX / fig.get_figwidth()
        for ext in ("png", "svg"):
            fig.savefig(self.dir / f"{name}.{ext}", dpi=dpi, facecolor=mf.SURFACE)
        import matplotlib.pyplot as plt
        plt.close(fig)
        print(f"wrote {self.dir / name}.svg, .png and data/{name}.csv")


def fmt_pct(v, digits=1):
    if v is None:
        return "—"
    return f"{v:+.{digits}f}%".replace("-", "−")


def fmt_range(lo, hi, digits=1):
    if lo is None:
        return "—"
    a, b = f"{lo:+.{digits}f}", f"{hi:+.{digits}f}"
    return (f"{a}%" if a == b else f"{a} to {b}%").replace("-", "−")


def markdown(header, rows):
    out = ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


_MF = None


def viz():
    """The headline figures' style (fonts, colours, helpers), imported on first use."""
    global _MF
    if _MF is None:
        sys.path.insert(0, str(ROOT / "headline_figures"))
        sys.dont_write_bytecode = True   # leave no __pycache__ in headline_figures/
        import make_figures as mf  # noqa: E402  (sets the shared rcParams)
        assert [n for n, _ in mf.FIG1_WORKLOADS] == [n for n, _ in WORKLOADS]
        _MF = mf
    return _MF


POLICY_STYLE = None


def policy_style(mf):
    # figure 1's encoding: stock coordinator a blue ring, stealing orange,
    # contiguous dark gray, interleaved light gray
    return {"d0": dict(color=mf.BLUE, ring=True), "d3": dict(color=mf.ORANGE, ring=False),
            "d1": dict(color=mf.GRAY_DARK, ring=False), "d2": dict(color=mf.GRAY_LIGHT, ring=False)}


def policy_handle(mf, d, label=None):
    from matplotlib.lines import Line2D
    st = policy_style(mf)[d]
    return Line2D([], [], marker="o", linestyle="", markersize=8,
                  markerfacecolor=mf.SURFACE if st["ring"] else st["color"],
                  markeredgecolor=st["color"] if st["ring"] else mf.SURFACE,
                  markeredgewidth=2 if st["ring"] else 1.0, label=label or POLICY[d])


def spread_labels(ys, min_gap):
    """Push label positions apart by at least min_gap, keeping their order."""
    order = sorted(range(len(ys)), key=lambda i: ys[i])
    pos = [ys[i] for i in order]
    for _ in range(50):
        moved = False
        for i in range(1, len(pos)):
            if pos[i] - pos[i - 1] < min_gap:
                mid = (pos[i] + pos[i - 1]) / 2
                pos[i - 1], pos[i] = mid - min_gap / 2, mid + min_gap / 2
                moved = True
        if not moved:
            break
    out = [0.0] * len(ys)
    for i, p in zip(order, pos):
        out[i] = p
    return out


def data_per_point(ax, points):
    """Data units per typographic point on ax's y-axis."""
    fig = ax.figure
    h_in = ax.get_position().height * fig.get_figheight()
    y0, y1 = ax.get_ylim()
    return (y1 - y0) / (h_in * 72)


# --------------------------------------------------------------------------
# P1: the cost of going chiplet, per technology

P1_TECHS = ["off", "3d", "si", "org", "ref"]


def p1_values(S):
    """mem -> tech -> d -> {build: % slower or None}."""
    vals = {}
    for mem, _ in MEMS:
        vals[mem] = {t: {d: {b: opt(S.mean_pct, v_tech(t, d), b, mem) for b, *_ in BUILDS}
                         for d, _ in POLICIES} for t in P1_TECHS}
    return vals


def p1_summary(per_build):
    xs = list(per_build.values())
    if any(x is None for x in xs):
        return None, None, None
    return sum(xs) / len(xs), min(xs), max(xs)


def packaging_cost(S, out):
    mf = viz()
    import matplotlib.pyplot as plt
    vals = p1_values(S)
    rows = []
    for mem, mem_name in MEMS:
        for t in P1_TECHS:
            for d, _ in POLICIES:
                pb = vals[mem][t][d]
                rows.append([mem_name.lower(), TECHS[t]["name"], tech_units(t), POLICY[d]]
                            + [pb[b] for b, *_ in BUILDS] + list(p1_summary(pb)))
    out.csv("packaging_cost",
            ["memory", "technology", "link", "dispatch"]
            + [f"{b}_pct_slower" for b, *_ in BUILDS]
            + ["mean_of_builds_pct", "min_over_builds_pct", "max_over_builds_pct"], rows)

    every = [x for m in vals.values() for t in m.values() for d in t.values()
             for x in d.values() if x is not None]
    if not every:
        print("packaging_cost: no data, figure skipped")
        return
    ymax = 5 * math.ceil((max(every) + 1.5) / 5)
    # below the lowest mark, a band for the interleaved split's numbers
    ymin = 5 * math.floor((min(min(every), 0) - 1.0) / 5) - 0.12 * (ymax - min(min(every), 0))
    label_y = ymin + 0.045 * (ymax - ymin)
    top_in, panel_in, between_in, bottom_in = 2.3, 3.0, 1.55, 1.0
    height = top_in + 2 * panel_in + between_in + bottom_in
    fig, axes = plt.subplots(2, 1, figsize=(8.8, height), sharey=True)
    fig.subplots_adjust(left=0.09, right=0.985, top=1 - top_in / height,
                        bottom=bottom_in / height, hspace=between_in / panel_in)
    st = policy_style(mf)
    order = ["d0", "d3", "d1", "d2"]
    offs = dict(zip(order, [-0.3, -0.1, 0.1, 0.3]))
    ticks = []
    for t in P1_TECHS:
        name = TECHS[t]["name"]
        if t == "si":
            name += "\n(bridge or interposer)"
        ticks.append("\n".join([name] + tech_unit_parts(t)))
    for ax, (mem, mem_name) in zip(axes, MEMS):
        ax.set_xlim(-0.55, len(P1_TECHS) - 0.45)
        ax.set_ylim(ymin, ymax)
        ax.set_yticks([y for y in range(5 * math.ceil(ymin / 5), ymax + 1, 5)])
        ax.yaxis.set_major_formatter(mf.pct_axis())
        mf.style_axes(ax)
        ax.axhline(0, color=mf.TEXT2, linewidth=0.9, zorder=2)
        for i in range(1, len(P1_TECHS)):
            ax.axvline(i - 0.5, color=mf.GRID, linewidth=0.8, zorder=1)
        for i, t in enumerate(P1_TECHS):
            have = False
            for d in order:
                mean, lo, hi = p1_summary(vals[mem][t][d])
                if mean is None:
                    continue
                have = True
                x = i + offs[d]
                ax.plot([x, x], [lo, hi], color=st[d]["color"], linewidth=1.6, zorder=3,
                        solid_capstyle="round")
                ax.plot(x, mean, marker="o", markersize=8, linestyle="", zorder=5,
                        markerfacecolor=mf.SURFACE if st[d]["ring"] else st[d]["color"],
                        markeredgecolor=st[d]["color"] if st[d]["ring"] else mf.SURFACE,
                        markeredgewidth=2 if st[d]["ring"] else 1.2)
                if d == "d2":
                    ax.text(x, label_y, fmt_pct(mean), ha="center", va="center",
                            fontsize=8.2, color=mf.TEXT)
            if not have:
                ax.text(i, (ymin + ymax) / 2, "no runs yet", ha="center", va="center",
                        fontsize=8.5, color=mf.TEXT2, style="italic")
        ax.set_xticks(range(len(P1_TECHS)))
        ax.set_xticklabels(ticks, fontsize=8.4, color=mf.TEXT, linespacing=1.3)
        ax.set_ylabel("Slower than the monolithic GPU")
        mf.panel_title(ax, mem_name, pad=10)
    fig.legend(handles=[policy_handle(mf, d) for d in order], loc="upper left",
               bbox_to_anchor=(0.08, 1 - 1.33 / height), ncol=2, frameon=False, fontsize=8.8,
               handletextpad=0.35, columnspacing=2.0, labelcolor=mf.TEXT)
    names = [n for n, _ in WORKLOADS]
    mf.header(fig, "What going chiplet costs, by packaging technology",
              f"Each mark: the geometric mean over {len(WORKLOADS)} workloads of cycles ÷ the "
              "monolithic GPU's at the same total cores\n"
              f"({', '.join(names[:-1])} and {names[-1]}; sgemm_layers' four presets count once).\n"
              "Dot: the mean of the four builds (2 × 4, 4 × 2, 2 × 8 and 4 × 4 chiplets × cores); "
              "line: their minimum to maximum.\n"
              "Numbers at the foot: the interleaved split's dot. Bandwidth is per simulated core, "
              "0.4 × the real figure (plan §1).",
              top=1 - 0.16 / height, gap=0.36 / height)
    out.save(fig, "packaging_cost", mf)


# --------------------------------------------------------------------------
# P2 and P3: the sweeps

def latency_points():
    """(ns, variant) for P2: interleaved split, no bandwidth limit."""
    pts = [(0.0, v_off("d2")), (TECHS["3d"]["lat"] * CYCLE_NS, v_preset("3d", "d2"))]
    pts += [(L * CYCLE_NS, v_sweep(L)) for L in SWEEP_LAT]
    return sorted(pts, key=lambda p: p[0])


NO_LIMIT_X = 60.0   # where "no limit" sits on P3's log axis


def bandwidth_points():
    """(GB/s per core or None for no limit, variant) for P3: latency 12 (30 ns)."""
    org = TECHS["org"]
    pts = [(bpc * GBS_PER_BPC, v_sweep(org["lat"], tok, bpc)) for tok, bpc in SWEEP_BW]
    pts.append((org["bw_core"] * GBS_PER_BPC, v_preset("org", "d2")))
    pts.sort(key=lambda p: p[0])
    pts.append((None, v_sweep(org["lat"])))
    return pts


def sweep_values(S, points):
    """mem -> build -> series name -> [(x, % slower or None)]; series: the 7
    workloads and 'geometric mean'."""
    res = {}
    for mem, _ in MEMS:
        res[mem] = {}
        for b in SWEEP_BUILDS:
            series = OrderedDict((n, []) for n, _ in WORKLOADS)
            series["geometric mean"] = []
            for x, v in points:
                for n, _ in WORKLOADS:
                    series[n].append((x, opt(S.wl_pct, v, n, b, mem)))
                series["geometric mean"].append((x, opt(S.mean_pct, v, b, mem)))
            res[mem][b] = series
    return res


def sweep_csv(out, name, xname, points, res):
    """One row per plotted value, naming the runs it was computed from (each
    workload's runs at that point; the monolithic references are in the note)."""
    rows = []
    for mem, mem_name in MEMS:
        for b in SWEEP_BUILDS:
            for s, pts in res[mem][b].items():
                for (x, y), (_, v) in zip(pts, points):
                    keys = (WL_KEYS if s == "geometric mean" else dict(WORKLOADS)[s])
                    runs = " ".join("/".join(locate(v, k, b, mem)) for k in keys)
                    rows.append([mem_name.lower(), build_text(b), s,
                                 "no limit" if x is None else x, runs, y])
    out.csv(name, ["memory", "build", "workload", xname, "runs", "pct_slower"], rows)


def sweep_markdown(res, points, xhead, series, fmt_x):
    """The plotted values as markdown, from the unrounded numbers."""
    head = ["Memory, build", "Series"] + [fmt_x(x) for x, _ in points]
    rows = []
    for mem, _ in MEMS:
        for b in SWEEP_BUILDS:
            for s in series:
                rows.append([f"{MEM_SHORT[mem]}, {build_text(b)}", s]
                            + [fmt_pct(y) for _, y in res[mem][b][s]])
    print(f"\n### {xhead}\n")
    print(markdown(head, rows))
    print()


def sweep_monotonic(res, points, rising=True):
    """Print every step against the expected direction (cost should rise with
    latency, fall with bandwidth), for every series of every panel."""
    bad = []
    for mem, _ in MEMS:
        for b in SWEEP_BUILDS:
            for s, pts in res[mem][b].items():
                for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                    if y0 is None or y1 is None:
                        continue
                    if (y1 < y0) if rising else (y1 > y0):
                        bad.append(f"{MEM_SHORT[mem]}, {build_text(b)}, {s}: "
                                   f"{'no limit' if x0 is None else f'{x0:g}'} → "
                                   f"{'no limit' if x1 is None else f'{x1:g}'}: "
                                   f"{y1 - y0:+.2f} points")
    word = "latency" if rising else "bandwidth"
    print(f"Steps against the expected direction ({word} up, cost "
          f"{'down' if rising else 'up'}): {len(bad)}")
    for line in bad:
        print(f"- {line}")
    print()


def draw_sweep(ax, mf, series, xmap, picked, label_side, also=()):
    """Thin lines per workload, a bold line for the mean; direct labels on the
    mean, the picked workloads (all if picked is None) and those in also."""
    labels = []
    for s, pts in series.items():
        xy = [(xmap(x), y) for x, y in pts if y is not None]
        if len(xy) < 1:
            continue
        mean = s == "geometric mean"
        pick = picked is None or s in picked
        color = mf.TEXT if mean else (mf.GRAY_DARK if pick and picked else "#a9a9a9")
        lw = 2.4 if mean else (1.5 if pick and picked else 1.0)
        z = 6 if mean else (4 if pick else 3)
        ax.plot([p[0] for p in xy], [p[1] for p in xy], color=color, linewidth=lw, zorder=z,
                marker="o", markersize=4.2 if mean else 2.8, markeredgewidth=0,
                solid_capstyle="round", solid_joinstyle="round")
        if mean or pick or s in also:
            end = xy[-1] if label_side == "right" else xy[0]
            labels.append((end, s, mean))
    return labels


def place_labels(ax, mf, labels, side, dx_pt=5, leader_pt=14):
    """Labels at the line ends, pushed apart to keep their order; a label moved
    off its line's end gets a thin leader line back to it."""
    if not labels:
        return
    ax.figure.canvas.draw()
    per_pt = data_per_point(ax, 1)
    ys = spread_labels([e[1] for e, _, _ in labels], 9.2 * per_pt)
    moved = any(abs(y - e[1]) > 2 * per_pt for (e, _, _), y in zip(labels, ys))
    dx = leader_pt if moved else dx_pt
    for ((x, y0), s, mean), y in zip(labels, ys):
        dy = (y - y0) / per_pt
        leader = (dict(arrowstyle="-", color="#8a8a8a", linewidth=0.75, shrinkA=0, shrinkB=2)
                  if abs(dy) > 2 else None)
        ax.annotate(s, (x, y0), xytext=(dx if side == "right" else -dx, dy),
                    textcoords="offset points", ha="left" if side == "right" else "right",
                    va="center", fontsize=7.8, color=mf.TEXT if mean else mf.TEXT2,
                    fontweight="bold" if mean else "normal", annotation_clip=False,
                    arrowprops=leader)


def sweep_figure(S, out, name, points, xname):
    mf = viz()
    import matplotlib.pyplot as plt
    res = sweep_values(S, points)
    sweep_csv(out, name, xname, points, res)
    ys = [y for m in res.values() for bb in m.values() for pts in bb.values()
          for _, y in pts if y is not None]
    xs_with_data = {x for m in res.values() for bb in m.values() for pts in bb.values()
                    for x, y in pts if y is not None}
    if len(xs_with_data) < 2:
        print(f"{name}: data at {len(xs_with_data)} of {len(points)} points, figure skipped")
        return None
    return res, ys, mf, plt


def packaging_latency_sweep(S, out):
    pts = latency_points()
    got = sweep_figure(S, out, "packaging_latency_sweep", pts, "latency_ns")
    if got is None:
        return
    res, ys, mf, plt = got
    sweep_markdown(res, pts, "Latency sweep, no bandwidth limit (figure P2): % slower than "
                   "monolithic", ["geometric mean"] + [n for n, _ in WORKLOADS],
                   lambda x: f"{x:g} ns")
    sweep_monotonic(res, pts)
    ymax = 5 * math.ceil(max(ys) / 5)
    ymin = min(-5, 5 * math.floor(min(ys) / 5))
    yspan = ymax - ymin
    ytop = ymax + 0.33 * yspan        # room for the technology brackets
    top_in, panel_in, between_in, bottom_in = 1.75, 3.3, 0.85, 0.6
    height = top_in + 2 * panel_in + between_in + bottom_in
    fig, axes = plt.subplots(2, 2, figsize=(11.5, height), sharey=True, sharex=True)
    fig.subplots_adjust(left=0.065, right=0.88, top=1 - top_in / height,
                        bottom=bottom_in / height, hspace=between_in / panel_in, wspace=0.3)
    brackets = [(t, TECHS[t]["ns_range"], TECHS[t]["lat"] * CYCLE_NS) for t in ("3d", "si", "org")]
    brackets.append(("ref", None, TECHS["ref"]["lat"] * CYCLE_NS))
    for r, b in enumerate(SWEEP_BUILDS):
        for c, (mem, mem_name) in enumerate(MEMS):
            ax = axes[r][c]
            ax.set_xlim(-2, 82)
            ax.set_ylim(ymin, ytop)
            ax.set_xticks([0, 10, 20, 30, 40, 50, 60, 70, 80])
            ax.yaxis.set_major_locator(mf.MultipleLocator(5 if yspan <= 40 else 10))
            ax.yaxis.set_major_formatter(mf.pct_axis())
            mf.style_axes(ax)
            ax.axhline(0, color=mf.TEXT2, linewidth=0.9, zorder=2)
            # gridlines stop below the brackets
            for gl in ax.get_ygridlines():
                gl.set_visible(True)
            ax.set_yticks([v for v in ax.get_yticks() if ymin - 1e-9 <= v <= ymax])
            # brackets: each technology's plausible range, dot at its preset
            for j, (t, rng, preset) in enumerate(brackets):
                y = ymax + (0.29 - 0.068 * j) * yspan
                lab = TECHS[t]["name"].replace(" substrate", "").replace(" silicon", "")
                if rng:
                    ax.plot(rng, [y, y], color=mf.TEXT2, linewidth=3.2, alpha=0.35,
                            solid_capstyle="butt", zorder=2)
                ax.plot([preset, preset], [ymin, y], color=mf.AXIS, linewidth=0.6, alpha=0.8, zorder=1)
                ax.plot(preset, y, marker="o", markersize=5, color=mf.TEXT, zorder=3)
                txt = (f"{lab}: {rng[0]:g}–{rng[1]:g} ns plausible, preset {preset:g}"
                       if rng else f"{lab}: {preset:g} ns")
                anchor = max(rng[1], preset) if rng else preset
                ax.annotate(txt, (anchor, y), xytext=(6, 0), textcoords="offset points",
                            ha="left", va="center", fontsize=7.4, color=mf.TEXT2)
            labels = draw_sweep(ax, mf, res[mem][b], lambda x: x, None, "right")
            place_labels(ax, mf, labels, "right")
            mf.panel_title(ax, f"{MEM_SHORT[mem]} · {build_text(b)} (chiplets × cores)", pad=8)
            if r == 1:
                ax.set_xlabel("Latency per crossing, ns (one cycle = 2.5 ns)")
            if c == 0:
                ax.set_ylabel("Slower than the monolithic GPU")
            ax.tick_params(labelbottom=True)
    mf.header(fig, "What going chiplet costs against the link's latency",
              "Interleaved split, no bandwidth limit. Thin lines: each workload (sgemm_layers' "
              "four presets as one); bold: their geometric mean.\n"
              "0 ns: link off. 2.5 ns: the 3D preset's run (the model's 1-cycle floor). "
              "Bars at the top: each technology's plausible latency (plan §2.2); "
              "dots: the presets.",
              top=1 - 0.16 / height, gap=0.36 / height)
    out.save(fig, "packaging_latency_sweep", mf)


def packaging_bandwidth_sweep(S, out):
    pts = bandwidth_points()
    got = sweep_figure(S, out, "packaging_bandwidth_sweep", pts, "gbs_per_core")
    if got is None:
        return
    res, ys, mf, plt = got
    sweep_markdown(res, pts, "Bandwidth sweep at 30 ns (figure P3): % slower than monolithic",
                   ["geometric mean"] + WRITE_BOUND + ["pathfinder"],
                   lambda x: "no limit" if x is None else f"{x:g} GB/s")
    sweep_monotonic(res, pts, rising=False)
    ymax = 5 * math.ceil(max(ys) / 5)
    ymin = min(0, 5 * math.floor(min(ys) / 5))
    yspan = ymax - ymin
    ytop = ymax + 0.12 * yspan
    top_in, panel_in, between_in, bottom_in = 1.75, 3.3, 0.85, 0.6
    height = top_in + 2 * panel_in + between_in + bottom_in
    fig, axes = plt.subplots(2, 2, figsize=(11.5, height), sharey=True, sharex=True)
    fig.subplots_adjust(left=0.065, right=0.985, top=1 - top_in / height,
                        bottom=bottom_in / height, hspace=between_in / panel_in, wspace=0.1)
    xmap = lambda x: NO_LIMIT_X if x is None else x  # noqa: E731
    xt = [x for x, _ in pts if x is not None]
    org_x = TECHS["org"]["bw_core"] * GBS_PER_BPC
    si_x = TECHS["si"]["bw_core"] * GBS_PER_BPC
    for r, b in enumerate(SWEEP_BUILDS):
        for c, (mem, mem_name) in enumerate(MEMS):
            ax = axes[r][c]
            ax.set_xscale("log", base=2)
            ax.set_xlim(0.6 / 4.8, NO_LIMIT_X * 1.25)   # room for the labels on the left
            ax.set_ylim(ymin, ytop)
            # from here up the chiplet's link cannot bind (plan §1), so these
            # points equal "no limit"
            free = UNLIMITED_BPC_CHIPLET / BUILD[b][2] * GBS_PER_BPC
            ax.axvspan(free, NO_LIMIT_X * 1.25, color=mf.BAND, linewidth=0, zorder=0)
            ax.text(free * 1.06, ymax - 0.03 * yspan,
                    f"≥ {free:g} at {build_text(b)}:\nthe link cannot bind", ha="left", va="top",
                    fontsize=7.2, color=mf.TEXT2, linespacing=1.15)
            ax.set_xticks(xt + [NO_LIMIT_X])
            ax.set_xticklabels([f"{x:g}" for x in xt] + ["no\nlimit"])
            ax.minorticks_off()
            ax.yaxis.set_major_locator(mf.MultipleLocator(
                5 if yspan <= 40 else 10 if yspan <= 80 else 20))
            ax.yaxis.set_major_formatter(mf.pct_axis())
            mf.style_axes(ax)
            ax.axhline(0, color=mf.TEXT2, linewidth=0.9, zorder=2)
            ax.set_yticks([v for v in ax.get_yticks() if ymin - 1e-9 <= v <= ymax])
            si_ns = TECHS["si"]["lat"] * CYCLE_NS
            for x, lab, ha, xt_ in ((org_x, f"organic preset, {org_x:g}", "right", org_x / 1.06),
                                    (si_x, f"2.5D preset's bandwidth, {si_x:g}\n"
                                           f"(its latency is {si_ns:g} ns, not 30)", "center",
                                     si_x)):
                ax.axvline(x, color=mf.AXIS, linewidth=0.8, zorder=1)
                ax.text(xt_, ymax + 0.05 * yspan, lab, ha=ha, va="center", fontsize=7.4,
                        color=mf.TEXT2, linespacing=1.15,
                        bbox=dict(boxstyle="round,pad=0.15", facecolor=mf.SURFACE,
                                  edgecolor="none"))
            # the step from the last measured width to "no limit" is not a continuum
            series = res[mem][b]
            for s, sp in series.items():
                last, nolim = sp[-2], sp[-1]
                if last[1] is not None and nolim[1] is not None:
                    ax.plot([last[0], NO_LIMIT_X], [last[1], nolim[1]], color=mf.AXIS,
                            linewidth=0.9, linestyle=(0, (1, 2)), zorder=2)
            cut = OrderedDict((s, sp[:-1]) for s, sp in series.items())
            labels = draw_sweep(ax, mf, cut, xmap, WRITE_BOUND, "left", also=("pathfinder",))
            for s, sp in series.items():
                if sp[-1][1] is not None:
                    mean = s == "geometric mean"
                    ax.plot(NO_LIMIT_X, sp[-1][1], marker="o", markersize=4.2 if mean else 2.8,
                            markeredgewidth=0, zorder=5,
                            color=mf.TEXT if mean else (mf.GRAY_DARK if s in WRITE_BOUND
                                                        else "#a9a9a9"))
            place_labels(ax, mf, labels, "left")
            mf.panel_title(ax, f"{MEM_SHORT[mem]} · {build_text(b)} (chiplets × cores)", pad=8)
            if r == 1:
                ax.set_xlabel("Bandwidth per simulated core, each way, GB/s (log scale)")
            if c == 0:
                ax.set_ylabel("Slower than the monolithic GPU")
            ax.tick_params(labelbottom=True)
    key = {n: ks[0] for n, ks in WORKLOADS}
    per_read = [int(r["link_wr"]) / int(r["link_rd"])
                for n in WRITE_BOUND for b in SWEEP_BUILDS for mem, _ in MEMS
                for r in [S.row(v_preset("org", "d2"), key[n], b, mem)]]
    mf.header(fig, "What going chiplet costs against the link's bandwidth, at 30 ns",
              "Interleaved split, latency 30 ns (12 cycles). Dark lines: nw, lud and guassian, "
              f"which send {min(per_read):.0f}–{max(per_read):.0f} link writes per read; light: "
              "the other four; bold: the geometric mean of all seven.\n"
              "A simulated core's GB/s is 0.4 × the real per-core figure "
              f"(plan §1). Shaded: a chiplet's link of {UNLIMITED_BPC_CHIPLET} B/cycle "
              f"({UNLIMITED_BPC_CHIPLET * GBS_PER_BPC:g} GB/s) or more cannot bind, "
              "so those points equal no limit.",
              top=1 - 0.16 / height, gap=0.36 / height)
    out.save(fig, "packaging_bandwidth_sweep", mf)


# --------------------------------------------------------------------------
# S1 and S2: the study in two figures. S1 places each technology on the
# latency curve; S2 sets how far the technology moves the cost beside how far
# the other choices (hop count, latency unit, bandwidth, dispatch) move it.

S1_TECHS = ["3d", "si", "org", "ref"]


def mem_style(mf):
    """S1 and S2 tell the memory models apart by ink, fill and dash, not hue:
    blue and orange already mean the stock and stealing coordinators."""
    return {"hub": dict(color=mf.TEXT, face=mf.TEXT, ls="-"),
            "pc": dict(color=mf.GRAY_DARK, face=mf.SURFACE, ls=(0, (4, 2)))}


def mem_handle(mf, mem):
    from matplotlib.lines import Line2D
    s = mem_style(mf)[mem]
    return Line2D([], [], color=s["color"], marker="o", markersize=7, markerfacecolor=s["face"],
                  markeredgewidth=1.6, linewidth=2.2, label=MEM_SHORT[mem])


def range_dot(ax, mf, mem, at, mean, lo, hi, vertical):
    """A dot at the mean on a line from lo to hi, in mem's style."""
    s = mem_style(mf)[mem]
    line = ([at, at], [lo, hi]) if vertical else ([lo, hi], [at, at])
    ax.plot(*line, color=s["color"], linewidth=1.4 if vertical else 2.2, zorder=3,
            solid_capstyle="round")
    xy = (at, mean) if vertical else (mean, at)
    ax.plot(*xy, marker="o", markersize=7, linestyle="", color=s["color"],
            markerfacecolor=s["face"], markeredgewidth=1.6, zorder=4)


def packaging_summary_latency(S, out):
    mf = viz()
    import matplotlib.pyplot as plt
    pts = latency_points()
    sweep = {mem: [(x, {b: opt(S.mean_pct, v, b, mem) for b in SWEEP_BUILDS}) for x, v in pts]
             for mem, _ in MEMS}
    presets = {mem: {t: {b: opt(S.mean_pct, v_tech(t, "d2"), b, mem) for b, *_ in BUILDS}
                     for t in S1_TECHS} for mem, _ in MEMS}
    rows = []
    for mem, mem_name in MEMS:
        for x, pb in sweep[mem]:
            rows.append(["latency sweep, no bandwidth limit", mem_name.lower(), x, ""]
                        + [pb.get(b) for b, *_ in BUILDS] + list(p1_summary(pb)))
        for t in S1_TECHS:
            pb = presets[mem][t]
            rows.append(["technology preset", mem_name.lower(), TECHS[t]["lat"] * CYCLE_NS,
                         TECHS[t]["name"]] + [pb[b] for b, *_ in BUILDS] + list(p1_summary(pb)))
    out.csv("packaging_summary_latency",
            ["series", "memory", "latency_ns", "technology"]
            + [f"{b}_pct_slower" for b, *_ in BUILDS]
            + ["plotted_pct", "min_pct", "max_pct"], rows)
    ys = [y for r in rows for y in r[4:] if y is not None]
    if not ys:
        print("packaging_summary_latency: no data, figure skipped")
        return

    st = mem_style(mf)
    top_in, plot_in, bottom_in = 1.7, 3.8, 0.62
    height = top_in + plot_in + bottom_in
    fig = plt.figure(figsize=(8.8, height))
    ax = fig.add_axes([0.085, bottom_in / height, 0.705, plot_in / height])
    xmax = ORG_IN_CYCLES * CYCLE_NS
    ymin, ymax = math.floor(min(ys)) - 1, 5 * math.ceil(max(ys) / 5)
    ax.set_xlim(-2, xmax + 4)
    ax.set_ylim(ymin, ymax)
    ax.set_xticks(range(0, int(xmax) + 1, 10))
    ax.set_yticks([y for y in range(5 * math.ceil(ymin / 5), ymax + 1, 5)])
    ax.yaxis.set_major_formatter(mf.pct_axis())
    mf.style_axes(ax)
    ax.axhline(0, color=mf.TEXT2, linewidth=0.9, zorder=1)
    guides = [(TECHS[t]["lat"] * CYCLE_NS, "\n".join(TECHS[t]["name"].split(" ", 1)), "-")
              for t in S1_TECHS]
    guides.append((xmax, "Organic, latency\ncarried in cycles", ":"))
    for x, lab, ls in guides:
        ax.axvline(x, color=mf.AXIS, linewidth=0.8, linestyle=ls, zorder=0)
        ax.annotate(lab, (x, ymax), xytext=(0, 7), textcoords="offset points", ha="center",
                    va="bottom", fontsize=8.4, color=mf.TEXT, linespacing=1.2,
                    annotation_clip=False)
    ends = []
    for mem, _ in MEMS:
        s = st[mem]
        line = [(x,) + p1_summary(pb) for x, pb in sweep[mem]]
        line = [p for p in line if p[1] is not None]
        if len(line) >= 2:
            xs = [p[0] for p in line]
            ax.fill_between(xs, [p[2] for p in line], [p[3] for p in line], color=s["color"],
                            alpha=0.10, linewidth=0, zorder=1)
            ax.plot(xs, [p[1] for p in line], color=s["color"], linestyle=s["ls"], linewidth=2,
                    zorder=2, solid_capstyle="round")
            ends.append((line[-1][0], line[-1][1], MEM_SHORT[mem]))
        dodge = -0.9 if mem == "hub" else 0.9     # ns, so the two dots do not overlap
        for t in S1_TECHS:
            mean, lo, hi = p1_summary(presets[mem][t])
            if mean is not None:
                range_dot(ax, mf, mem, TECHS[t]["lat"] * CYCLE_NS + dodge, mean, lo, hi, True)
    if ends:
        fig.canvas.draw()
        at = spread_labels([y for _, y, _ in ends], 12 * data_per_point(ax, 1))
        for (x, y0, lab), y in zip(ends, at):
            ax.annotate(lab, (x, y), xytext=(8, 0), textcoords="offset points", va="center",
                        fontsize=9, color=mf.TEXT, annotation_clip=False)
    ax.set_xlabel(f"Link latency per crossing, ns (0 = link off; one cycle = {CYCLE_NS:g} ns)")
    ax.set_ylabel("Slower than the monolithic GPU")
    builds = " and ".join(build_text(b) for b in SWEEP_BUILDS)
    mf.header(fig, "Slowdown against a monolithic GPU, by link latency per crossing",
              f"Geometric mean of {len(WORKLOADS)} workloads, interleaved split. Lines: the "
              "latency sweep with no bandwidth limit,\n"
              f"mean of the {builds} builds (band: the two builds). Dots: each technology's "
              "preset, with its\n"
              "bandwidth limit, mean of all four builds (whisker: their range), set slightly "
              "apart to stay legible.",
              top=1 - 0.16 / height, gap=0.36 / height)
    out.save(fig, "packaging_summary_latency", mf)


def summary_effect_specs():
    """S2's rows: (group, change, memory models, builds, [(technology, new, base)]).
    A row's values are new minus base, in points of figure 1's quantity, for
    every build and technology listed."""
    org = TECHS["org"]
    name = org["name"]
    gbs = lambda bpc: f"{bpc * GBS_PER_BPC:g}"  # noqa: E731
    both = [m for m, _ in MEMS]
    allb = [b for b, *_ in BUILDS]
    return [
        ("Packaging", f"Technology: {TECHS['3d']['name']} → {name.lower()}", both, allb,
         [(name, v_preset("org", "d2"), v_preset("3d", "d2"))]),
        ("Packaging", "Direct chiplet links: 1 crossing per remote\naccess, not 2 (organic)",
         ["pc"], allb, [(name, v_h1("org", "d2"), v_preset("org", "d2"))]),
        ("Modelling choices", "Organic latency carried over in cycles,\n"
         f"not ns ({org['lat'] * CYCLE_NS:g} → {ORG_IN_CYCLES * CYCLE_NS:g} ns)", both,
         SWEEP_BUILDS, [(name, v_sweep(ORG_IN_CYCLES), v_sweep(org["lat"]))]),
        ("Modelling choices", "Organic bandwidth halved\n"
         f"({gbs(org['bw_core'])} → {gbs(org['bw_core'] / 2)} GB/s per core)", both,
         SWEEP_BUILDS, [(name, v_sweep(org["lat"], "6", 6), v_preset("org", "d2"))]),
        ("Modelling choices", "Organic bandwidth limit removed\n"
         "(also bounds full-block write charging)", both, SWEEP_BUILDS,
         [(name, v_sweep(org["lat"]), v_preset("org", "d2"))]),
        ("Dispatch", "Stock coordinator instead of the\ninterleaved split (organic)", both, allb,
         [(name, v_tech("org", "d0"), v_tech("org", "d2"))]),
        ("Dispatch", "Stealing coordinator instead of the\ninterleaved split (every technology)",
         both, allb, [(TECHS[t]["name"], v_tech(t, "d3"), v_tech(t, "d2")) for t in P1_TECHS]),
    ]


def packaging_summary_effects(S, out):
    mf = viz()
    import matplotlib.pyplot as plt
    from matplotlib.ticker import FuncFormatter
    items = []      # (group, change, mem, (mean, lo, hi) or Nones)
    rows, md = [], []
    for group, change, mems, builds, comps in summary_effect_specs():
        for mem in mems:
            per = []
            for tech, new, base in comps:
                pb = {}
                for b in builds:
                    a, z = opt(S.mean_pct, new, b, mem), opt(S.mean_pct, base, b, mem)
                    pb[b] = None if a is None or z is None else a - z
                per.append((tech, new, base, pb))
            xs = [x for *_, pb in per for x in pb.values()]
            summ = ((sum(xs) / len(xs), min(xs), max(xs)) if None not in xs
                    else (None, None, None))
            items.append((group, change, mem, summ))
            flat = change.replace("\n", " ")
            for tech, new, base, pb in per:
                rows.append([group, flat, dict(MEMS)[mem].lower(), tech, new.desc, base.desc]
                            + [pb.get(b) for b, *_ in BUILDS] + list(summ) + [len(xs)])
            md.append([flat, MEM_SHORT[mem], ", ".join(build_text(b) for b in builds)
                       + (f"; {len(comps)} technologies" if len(comps) > 1 else ""),
                       "—" if summ[0] is None else f"{summ[0]:+.2f}".replace("-", "−"),
                       fmt_range(summ[1], summ[2], 2).replace("%", "")])
    out.csv("packaging_summary_effects",
            ["group", "change", "memory", "technology", "new", "base"]
            + [f"{b}_points" for b, *_ in BUILDS]
            + ["plotted_mean_points", "plotted_min_points", "plotted_max_points",
               "values_in_plotted_summary"], rows)
    print("\n### The study in two figures, S2: how far each change moves the cost "
          "(points of the geometric mean % slower than monolithic)\n")
    print("The plotted dot is the mean over every build (and technology) listed; the line "
          "their range.\n")
    print(markdown(["Change", "Memory", "Builds", "Mean, points", "Range, points"], md))
    print()
    xs = [x for *_, summ in items if summ[0] is not None for x in summ[1:]]
    if not xs:
        print("packaging_summary_effects: no data, figure skipped")
        return

    st_groups = OrderedDict()
    for group, change, mem, summ in items:
        st_groups.setdefault(group, OrderedDict()).setdefault(change, []).append((mem, summ))
    top_in, row_in, group_in, bottom_in = 1.55, 0.62, 0.42, 0.62
    n_rows = sum(len(c) for c in st_groups.values())
    plot_in = n_rows * row_in + len(st_groups) * group_in
    height = top_in + plot_in + bottom_in
    fig = plt.figure(figsize=(8.8, height))
    ax = fig.add_axes([0.40, bottom_in / height, 0.57, plot_in / height])
    y, yt, ylab = 0.0, [], []
    for group, changes in st_groups.items():
        ax.annotate(group, (0.012, y - 0.2), xycoords=("figure fraction", "data"), ha="left",
                    va="center", fontsize=9.5, fontweight="bold", color=mf.TEXT,
                    annotation_clip=False)
        y -= group_in / row_in + 0.1
        for change, mems in changes.items():
            for mem, (mean, lo, hi) in mems:
                if mean is not None:
                    at = y + (0 if len(mems) == 1 else 0.17 if mem == "hub" else -0.17)
                    range_dot(ax, mf, mem, at, mean, lo, hi, False)
            yt.append(y)
            ylab.append(change)
            y -= 1
    ax.set_ylim(y + 0.5, 0.3)
    ax.set_yticks(yt)
    ax.set_yticklabels(ylab, fontsize=8.6, color=mf.TEXT, linespacing=1.15)
    lo, hi = min(min(xs), 0), max(max(xs), 0)
    ax.set_xlim(2 * math.floor((lo - 0.5) / 2), 2 * math.ceil((hi + 0.5) / 2))
    ax.xaxis.set_major_locator(mf.MultipleLocator(2))
    ax.xaxis.set_major_formatter(FuncFormatter(
        lambda v, _: "0" if abs(v) < 1e-9 else mf.signed(v, 0)))
    mf.style_axes(ax, grid_axis="x")
    ax.axvline(0, color=mf.TEXT2, linewidth=0.9, zorder=1)
    ax.set_xlabel("Percentage points (← faster · slower →)")
    fig.legend(handles=[mem_handle(mf, m) for m, _ in MEMS], loc="upper left",
               bbox_to_anchor=(0.40, 1 - 1.08 / height), ncol=2, frameon=False, fontsize=9,
               handletextpad=0.4, columnspacing=1.8, labelcolor=mf.TEXT)
    mf.header(fig, "How far each change moves the slowdown against a monolithic GPU",
              f"Points of the geometric mean over {len(WORKLOADS)} workloads, interleaved split "
              "unless named. Dot: mean over the builds measured\n"
              f"(all four, or {' and '.join(build_text(b) for b in SWEEP_BUILDS)} for the sweeps; "
              "the stealing row also over the five technologies); line: their range.",
              top=1 - 0.16 / height, gap=0.36 / height)
    out.save(fig, "packaging_summary_effects", mf)


# --------------------------------------------------------------------------
# P4: per workload and technology

def packaging_cost_by_workload(S, out):
    rows, md = [], {}
    for mem, mem_name in MEMS:
        for name, _ in WORKLOADS + [("geometric mean", None)]:
            for t in P1_TECHS:
                for d, _ in POLICIES:
                    v = v_tech(t, d)
                    pb = [opt(S.mean_pct, v, b, mem) if name == "geometric mean"
                          else opt(S.wl_pct, v, name, b, mem) for b, *_ in BUILDS]
                    lo, hi = span(pb) if None not in pb else (None, None)
                    rows.append([mem_name.lower(), name, TECHS[t]["name"], POLICY[d]]
                                + pb + [lo, hi])
                    md[(mem, name, t, d)] = (lo, hi)
    out.csv("packaging_cost_by_workload",
            ["memory", "workload", "technology", "dispatch"]
            + [f"{b}_pct_slower" for b, *_ in BUILDS] + ["min_pct", "max_pct"], rows)
    techs = [TECHS[t]["name"] for t in P1_TECHS]
    print("\n## Table P4: % slower than monolithic, range over the four builds\n")
    for mem, mem_name in MEMS:
        print(f"### {mem_name}: interleaved split, per workload\n")
        print(markdown(["Workload"] + techs,
                       [[n] + [fmt_range(*md[(mem, n, t, "d2")]) for t in P1_TECHS]
                        for n, _ in WORKLOADS + [("geometric mean", None)]]))
        print(f"\n### {mem_name}: geometric mean of the {len(WORKLOADS)} workloads, per policy\n")
        print(markdown(["Dispatch"] + techs,
                       [[POLICY[d]] + [fmt_range(*md[(mem, "geometric mean", t, d)])
                                       for t in P1_TECHS] for d, _ in POLICIES]))
        print(f"\n### {mem_name}: each policy minus the interleaved split, points, per build "
              f"({', '.join(build_text(b) for b, *_ in BUILDS)})\n")
        gm = {(t, d, b): opt(S.mean_pct, v_tech(t, d), b, mem)
              for t in P1_TECHS for d, _ in POLICIES for b, *_ in BUILDS}
        print(markdown(["Dispatch"] + techs,
                       [[POLICY[d]] + [" / ".join(
                           "—" if gm[(t, d, b)] is None or gm[(t, "d2", b)] is None
                           else f"{gm[(t, d, b)] - gm[(t, 'd2', b)]:+.2f}".replace("-", "−")
                           for b, *_ in BUILDS) for t in P1_TECHS]
                        for d in ("d0", "d3", "d1")]))
        print()


# --------------------------------------------------------------------------
# P5: link energy

def link_energy(row, pj_per_bit, crossings, real_writes):
    """µJ, mW (averaged over the run) and pJ per instruction for one run.

    Real-size writes replace the writes' charged bytes (link_wr x 72) by
    link_wr_real_bytes. Atomics would need the same treatment, but all_runs.csv
    has no count of atomic messages to remove their charged bytes; no run of
    the study has any atomic on the link (link_amo_real_bytes is 0 or empty
    everywhere), and the script stops if one ever does."""
    if int(row["link_amo_real_bytes"] or 0):
        sys.exit(f"run {row['set']}/{row['label']} has atomics on the link: "
                 "link_energy's real-size rule does not handle them")
    b = int(row["link_bytes"] or 0)
    if real_writes:
        b = b - WRITE_CHARGED_B * int(row["link_wr"] or 0) + int(row["link_wr_real_bytes"] or 0)
    pj = b * 8 * pj_per_bit * crossings
    uj = pj * 1e-6
    seconds = int(row["wall_cycles"]) * CYCLE_NS * 1e-9
    return uj, uj * 1e-3 / seconds, pj / int(row["instrs"]), b


def energy_sanity(S):
    """Plan §3.3's worked example: nw, 4 x 4, hub, current link."""
    r = S.R.get(*locate(v_ref("d2"), "nw", "c4x4", "hub"))
    uj, mw, _, b = link_energy(r, 1.0, 1, False)
    _, _, _, breal = link_energy(r, 1.0, 1, True)
    uj_org_real = link_energy(r, 1.2, 1, True)[0]
    ok = (b == 20083456 and breal == 5683968 and round(uj, 1) == 160.7 and round(mw) == 85
          and round(uj_org_real) == 55)
    print(f"energy sanity (plan §3.3, nw 4 × 4 hub current link): {b:,} B "
          f"({breal:,} with real writes) -> {uj:.1f} µJ, {mw:.1f} mW at 1 pJ/bit; organic "
          f"real-write {uj_org_real:.1f} µJ: {'OK' if ok else 'MISMATCH'}")
    if not ok:
        sys.exit("energy sanity check failed: the energy formula no longer reproduces the "
                 "plan's worked example (§3.3)")
    return ok


def packaging_energy(S, out):
    try:
        energy_sanity(S)
    except Missing:
        print("energy sanity: run missing")
    mems = [("hub", "hub memory", "hub"), ("pc", "per-chiplet memory", "pc"),
            ("pc", "per-chiplet memory, 1 crossing", "h1")]
    rows, md = [], {}
    for mem, mem_name, kind in mems:
        for b, *_ in BUILDS:
            for w in WL_KEYS:
                for t in ("org", "si", "3d", "ref"):
                    if kind == "h1" and t not in ("org", "si"):
                        continue
                    v = v_h1(t, "d2") if kind == "h1" else v_tech(t, "d2")
                    r = opt(S.row, v, w, b, mem)
                    if r is None:
                        continue
                    crossings = 1 if mem == "hub" else int(r["remote_hops"])
                    set_name, label = locate(v, w, b, mem)
                    for ename, pjb, lo, hi in TECHS[t]["energy"]:
                        full = link_energy(r, pjb, crossings, False)
                        real = link_energy(r, pjb, crossings, True)
                        ext = [link_energy(r, p, crossings, rw)[i] for i in range(3)
                               for rw in (False, True) for p in (lo, hi)]
                        rows.append([mem_name, build_text(b), KEY_NAME[w], ename, set_name, label,
                                     crossings, pjb, lo, hi, full[3], real[3],
                                     int(r["wall_cycles"]), int(r["instrs"]),
                                     full[0], real[0], full[1], real[1], full[2], real[2]] + ext)
                        md[(kind, b, w, ename)] = (full, real)
    ext_names = [f"{q}_{rw}_{end}" for q in ("uJ", "mW", "pJ_per_instr")
                 for rw in ("full_block_writes", "real_size_writes") for end in ("pj_low", "pj_high")]
    out.csv("packaging_energy",
            ["memory", "build", "workload", "technology", "set", "label", "crossings",
             "pj_per_bit", "pj_per_bit_low", "pj_per_bit_high", "link_bytes_full_block_writes",
             "link_bytes_real_size_writes", "wall_cycles", "instrs",
             "uJ_full_block_writes", "uJ_real_size_writes", "mW_full_block_writes",
             "mW_real_size_writes", "pJ_per_instr_full_block_writes",
             "pJ_per_instr_real_size_writes"] + ext_names, rows)
    enames = [e[0] for t in ("org", "si", "3d", "ref") for e in TECHS[t]["energy"]]
    print("\n## Table P5: link energy, 4 × 4, interleaved split "
          "(full-block writes / writes at real size)\n")
    print(f"Energy = link bytes × 8 × pJ/bit × crossings, over {len(rows)} rows "
          f"({len({(r[4], r[5]) for r in rows})} runs); none of these runs has an atomic "
          "message on the link, so only writes change between the two rules.\n")
    for kind, mem_name in (("hub", "Hub memory"), ("pc", "Per-chiplet memory, 2 crossings"),
                           ("h1", "Per-chiplet memory, 1 crossing")):
        for qi, q in ((0, "µJ per run"), (1, "mW averaged over the run"), (2, "pJ per instruction")):
            cols = [e for e in enames if any((kind, "c4x4", w, e) in md for w in WL_KEYS)]
            if not cols:
                print(f"### {mem_name}, {q}: no runs yet\n")
                continue
            dig = 1 if qi < 2 else 2
            print(f"### {mem_name}, {q}\n")
            print(markdown(["Workload"] + cols,
                           [[KEY_NAME[w]] + [(f"{md[(kind, 'c4x4', w, e)][0][qi]:.{dig}f} / "
                                              f"{md[(kind, 'c4x4', w, e)][1][qi]:.{dig}f}")
                                             if (kind, "c4x4", w, e) in md else "—" for e in cols]
                            for w in WL_KEYS]))
            print()


# --------------------------------------------------------------------------
# sensitivity checks (plan §3.4)

def check_specs():
    """(id, what, memory models, builds, [(setting, variant), ...]); the first
    setting is the one the others are compared with."""
    org, si = TECHS["org"], TECHS["si"]
    g = lambda bpc: f"{bpc * GBS_PER_BPC:g} GB/s per core"  # noqa: E731
    both = [m for m, _ in MEMS]
    allb = [b for b, *_ in BUILDS]
    specs = [
        ("a", "organic bandwidth halved and doubled (30 ns)", both, SWEEP_BUILDS,
         [(f"org, {g(org['bw_core'])}", v_preset("org", "d2")),
          (g(org["bw_core"] / 2), v_sweep(org["lat"], "6", 6)),
          (g(org["bw_core"] * 2), v_sweep(org["lat"], "24", 24))]),
        ("a", "2.5D bandwidth halved (10 ns)", both, allb,
         [(f"si, {g(si['bw_core'])}", v_preset("si", "d2")),
          (f"si, {g(SI_HALF_BW_CORE)}", v_preset("si", "d2", bwh=True))]),
        ("b", "latency carried over in cycles (MCM-GPU's 32) instead of ns", both, SWEEP_BUILDS,
         [("30 ns, no limit", v_sweep(12)),
          (f"{ORG_IN_CYCLES * CYCLE_NS:g} ns ({ORG_IN_CYCLES} cycles), no limit",
           v_sweep(ORG_IN_CYCLES))]),
        ("c", "write-charging bound: organic vs its latency alone", both, SWEEP_BUILDS,
         [(f"org, {g(org['bw_core'])}", v_preset("org", "d2")), ("30 ns, no limit", v_sweep(12))]),
    ]
    for p in ("org", "si"):
        for d in ("d2", "d3"):
            specs.append(("d", f"per-chiplet memory, one crossing per remote access ({p})", ["pc"],
                          allb, [(f"{p}, 2 crossings, {d}", v_preset(p, d)),
                                 (f"{p}, 1 crossing, {d}", v_h1(p, d))]))
    for d in ("d0", "d3"):
        specs.append(("e", "control link at stock 1 cycle (organic)", ["hub"], SWEEP_BUILDS,
                      [(f"org, control link {org['kmu']}, {d}", v_preset("org", d)),
                       (f"org, control link 1, {d}", v_ctl1(d))]))
    from_gen = {"org": [11, 13], "si": [3, 5], "3d": [2]}   # A2 (gen_specs.py WHISKERS)
    for p, lats in from_gen.items():
        specs.append(("f", f"timing whiskers, stealing coordinator ({p})", both, allb,
                      [(f"{p}, latency {TECHS[p]['lat']}, d3", v_preset(p, "d3"))]
                      + [(f"{p}, latency {L}, d3", v_preset(p, "d3", lat=L)) for L in lats]))
    specs.append(("g", "the current link's latency alone", both, SWEEP_BUILDS,
                  [("current link, 52.5 ns, 64 B/cycle per chiplet", v_ref("d2")),
                   ("52.5 ns, no limit", v_sweep(21))]))
    return specs


def cannot_bind(v, builds):
    """The builds at which v's bandwidth limit is at least UNLIMITED_BPC_CHIPLET
    per chiplet, so it behaves as no limit (plan §1; confirmed by stage 0)."""
    out = []
    for b in builds:
        k = BUILD[b][2]
        bpc = v.bw_per_core(k)
        if bpc is not None and bpc * k >= UNLIMITED_BPC_CHIPLET:
            out.append(b)
    return out


def packaging_checks(S, out):
    rows, md = [], []
    for cid, what, mems, builds, settings in check_specs():
        for mem in mems:
            mem_name = dict(MEMS)[mem]
            base = {b: opt(S.mean_pct, settings[0][1], b, mem) for b in builds}
            for i, (setting, v) in enumerate(settings):
                pb = {b: opt(S.mean_pct, v, b, mem) for b in builds}
                full = None not in pb.values()
                lo, hi = span(pb.values()) if full else (None, None)
                diffs = ([pb[b] - base[b] for b in builds]
                         if full and None not in base.values() else None)
                dlo, dhi = span(diffs) if diffs and i > 0 else (None, None)
                free = cannot_bind(v, builds)
                rows.append([cid, what, mem_name.lower(), setting,
                             " ".join(builds)] + [pb.get(b) for b, *_ in BUILDS]
                            + [lo, hi, dlo, dhi, " ".join(free)])
                md.append([f"({cid}) {what}" if i == 0 else "", mem_name if i == 0 else "",
                           setting, ", ".join(build_text(b) for b in builds) if i == 0 else "",
                           fmt_range(lo, hi), "" if i == 0 else fmt_range(dlo, dhi, 2)
                           .replace("%", " pts"),
                           ", ".join(build_text(b) for b in free)])
    out.csv("packaging_checks",
            ["check", "what", "memory", "setting", "builds"]
            + [f"{b}_pct_slower" for b, *_ in BUILDS]
            + ["min_pct", "max_pct", "change_vs_first_min_points", "change_vs_first_max_points",
               "bandwidth_cannot_bind_at"],
            rows)
    print("\n## Sensitivity checks (plan §3.4): geometric mean % slower than monolithic, "
          "range over builds\n")
    print(f"'Cannot bind at': builds where the setting is {UNLIMITED_BPC_CHIPLET} B/cycle per "
          "chiplet or more, so it equals no limit there and says nothing about bandwidth.\n")
    print(markdown(["Check", "Memory", "Setting", "Builds", "Slower than monolithic",
                    "Change vs the first setting, per build", "Bandwidth cannot bind at"], md))
    print()


# --------------------------------------------------------------------------
# integrity (printed)

def plan_estimate_pct(S, lat, b, mem):
    """Plan §3.5's estimate: each run's cycles interpolated linearly in latency
    between its link-off and current-link runs (interleaved split), then figure
    1's geometric mean."""
    ref_lat = TECHS["ref"]["lat"]

    def est(k):
        off = S.cyc(v_off("d2"), k, b, mem)
        ref = S.cyc(v_ref("d2"), k, b, mem)
        return (off + (ref - off) * lat / ref_lat) / S.mono(k, b)
    return pct(gmean([gmean([est(k) for k in ks]) for _, ks in WORKLOADS]))


def packaging_vs_plan(S, out):
    rows, md = [], []
    for mem, mem_name in MEMS:
        for t in ("3d", "si", "org"):
            pred = {b: opt(plan_estimate_pct, S, TECHS[t]["lat"], b, mem) for b, *_ in BUILDS}
            meas = {b: opt(S.mean_pct, v_preset(t, "d2"), b, mem) for b, *_ in BUILDS}
            diff = {b: None if pred[b] is None or meas[b] is None else meas[b] - pred[b]
                    for b, *_ in BUILDS}
            rows.append([mem_name.lower(), TECHS[t]["name"]]
                        + [x for b, *_ in BUILDS for x in (pred[b], meas[b], diff[b])])
            md.append([MEM_SHORT[mem], TECHS[t]["name"],
                       fmt_range(*span(pred.values())) if None not in pred.values() else "—",
                       fmt_range(*span(meas.values())) if None not in meas.values() else "—"]
                      + [fmt_pct(diff[b], 2).replace("%", "") for b, *_ in BUILDS])
    out.csv("packaging_vs_plan", ["memory", "technology"]
            + [f"{b}_{q}" for b, *_ in BUILDS for q in ("plan_estimate_pct", "measured_pct",
                                                         "measured_minus_estimate_points")],
            rows)
    print("\n## Against plan §3.5: its latency-only interpolation, interleaved split\n")
    print("Each run's cycles interpolated linearly in latency between the link off and the "
          "current link, then the geometric mean; ranges over the four builds; the last four "
          "columns are measured minus estimate, in points.\n")
    print(markdown(["Memory", "Technology", "Plan's estimate", "Measured"]
                   + [build_text(b) for b, *_ in BUILDS], md))
    print()


def spec_labels(set_name):
    spec = ROOT / "scripts" / "specs" / f"{set_name}_spec.txt"
    if not spec.exists():
        return None
    with open(spec) as fh:
        return [ln.split()[0] for ln in fh if ln.strip() and not ln.startswith("#")]


def integrity(S):
    R = S.R
    print("\n## Integrity\n")
    # 1. the new sets against their specs
    for set_name in ("pkg_presets", "pkg_presets_pc", "pkg_sweep", "pkg_sweep_pc", "pkg_checks"):
        labs = spec_labels(set_name)
        if labs is None:
            print(f"- {set_name}: no spec file")
            continue
        have = [lab for lab in labs if (set_name, lab) in R.rows]
        bad = [lab for lab in have if R.rows[(set_name, lab)]["status"] != "PASSED"]
        dup = [lab for lab in labs if (set_name, lab) in R.dups]
        extra = sorted(lab for s, lab in R.rows if s == set_name and lab not in set(labs))
        print(f"- {set_name}: {len(have)} of {len(labs)} runs in the CSV; not PASSED: "
              f"{len(bad)} {bad[:5]}; duplicated: {len(dup)}; not in the spec: {len(extra)}")
    # 2. si equals the 10 ns sweep point with no bandwidth limit, where si's
    # bandwidth is >= 144 B/cycle per chiplet (4 and 8 cores per chiplet)
    print("- si (62 B/cycle per core) against L4_binf, interleaved split, "
          "4 × 4 and 2 × 8 (they also differ in the control link, 5 cycles vs 1, which the "
          "simulator does not use under the fixed splits):")
    n = same = 0
    for mem, _ in MEMS:
        for b in SWEEP_BUILDS:
            for w in WL_KEYS:
                try:
                    a = (locate(v_preset("si", "d2"), w, b, mem), locate(v_sweep(4), w, b, mem))
                    if any(k not in R.rows for k in a):
                        raise Missing(a)
                    ca, cb = (int(R.get(*k)["wall_cycles"]) for k in a)
                except Missing:
                    continue
                n += 1
                if ca == cb:
                    same += 1
                else:
                    print(f"    DIFFER {mem} {b} {w}: {ca} vs {cb} ({(ca / cb - 1) * 100:+.3f}%)")
    print(f"    {same} of {n} pairs equal ({4 * len(WL_KEYS) - n} pairs not yet run)")
    # 3. the stage-0 checks
    chk = [("chk_chain_c2x4_link_d2", ("equal_cores", "c2x4_link_d2")),
           ("chk_chain_c4x4_link_d1", ("equal_cores_pc", "c4x4_link_d1")),
           ("chk_nw_c4x4_L4_b248_d2", ("pkg_checks", "chk_nw_c4x4_L4_binf_d2"))]
    for lab, other in chk:
        a, b = ("pkg_checks", lab), other
        if a not in R.rows or b not in R.rows:
            print(f"- stage 0 {lab} vs {b[0]}/{b[1]}: not in the CSV yet")
            continue
        ca, cb = (int(R.get(*k)["wall_cycles"]) for k in (a, b))
        print(f"- stage 0 {lab} vs {b[0]}/{b[1]}: {ca} vs {cb} "
              f"{'equal' if ca == cb else f'DIFFER ({(ca / cb - 1) * 100:+.3f}%)'}")
    # 4. reproduce figure 1 from its own data CSV, and its published ranges
    print("- figure 1 reproduced (current link d0-d3, link off d2; "
          "headline_figures/data/1_chiplet_cost.csv):")
    fig1 = {}
    with open(ROOT / "headline_figures" / "data" / "1_chiplet_cost.csv", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["workload"] == "geometric mean":
                fig1[("hub" if r["memory"].startswith("hub") else "pc", r["build"])] = r
    cols = {"d3": "stealing_pct_slower", "d1": "contiguous_pct_slower",
            "d2": "interleaved_pct_slower", "d0": "stock_coordinator_pct_slower"}
    worst = 0.0
    mine = {}
    for mem, _ in MEMS:
        for b, *_ in BUILDS:
            for d, col in list(cols.items()) + [("off", "interleaved_link_off_pct")]:
                v = v_off("d2") if d == "off" else v_ref(d)
                x = S.mean_pct(v, b, mem)
                mine[(mem, b, d)] = x
                worst = max(worst, abs(round(x, 3) - float(fig1[(mem, b)][col])))
    print(f"    40 values, largest difference after rounding to 3 decimals: {worst:.3f} "
          f"({'exact' if worst == 0 else 'MISMATCH'})")
    published = {("hub", "d2"): "8.9–11.8", ("pc", "d2"): "6.9–9.5",
                 ("hub", "off"): "−1.2–−0.3", ("pc", "off"): "−1.8–−0.8"}
    for (mem, d), want in published.items():
        xs = [mine[(mem, b, d)] for b, *_ in BUILDS]
        got = f"{min(xs):.1f}–{max(xs):.1f}".replace("-", "−")
        print(f"    {mem:3} {'link off' if d == 'off' else 'interleaved, current link'}: "
              f"{got}% (published {want}%) {'OK' if got == want else 'MISMATCH'}")
    # 5. every run used passed (enforced on read)
    fab = len(R.fabricated)
    print(f"- runs read: {len(R.used)}, every one PASSED"
          + (f"; {fab} more FABRICATED (selftest)" if fab else ""))


# --------------------------------------------------------------------------

OUTPUTS = OrderedDict([
    ("packaging_cost", packaging_cost),
    ("packaging_latency_sweep", packaging_latency_sweep),
    ("packaging_bandwidth_sweep", packaging_bandwidth_sweep),
    ("packaging_summary_latency", packaging_summary_latency),
    ("packaging_summary_effects", packaging_summary_effects),
    ("packaging_cost_by_workload", packaging_cost_by_workload),
    ("packaging_energy", packaging_energy),
    ("packaging_checks", packaging_checks),
    ("packaging_vs_plan", packaging_vs_plan),
])


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", default=str(ROOT / "results" / "figures"))
    ap.add_argument("--only", default="")
    ap.add_argument("--allow-missing", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--list-skipped", action="store_true",
                    help="with --allow-missing, print every skipped run, not just a count per set")
    a = ap.parse_args()
    outdir = Path(a.out).resolve()
    if a.selftest and (ROOT / "results").resolve() in [outdir, *outdir.parents]:
        sys.exit("--selftest fabricates values: give an --out outside results/")
    names = [n for n in a.only.split(",") if n] or list(OUTPUTS) + ["integrity"]
    unknown = [n for n in names if n not in OUTPUTS and n != "integrity"]
    if unknown:
        sys.exit(f"unknown output(s) {unknown}; choose from {list(OUTPUTS) + ['integrity']}")
    if a.selftest:
        print("SELFTEST: missing runs of the new sets are FABRICATED; outputs are not results")
    S = Study(Runs(ROOT / "results" / "all_runs.csv", a.allow_missing, a.selftest))
    out = Out(outdir, a.selftest)
    for n in names:
        if n == "integrity":
            integrity(S)
        else:
            OUTPUTS[n](S, out)
    R = S.R
    if R.missing:
        by_set = OrderedDict()
        for (s, lab), why in R.missing.items():
            by_set.setdefault((s, why), []).append(lab)
        print(f"\nSkipped: {len(R.missing)} runs not usable "
              "(each figure value or table cell that needed one is left empty)")
        for (s, why), labs in by_set.items():
            print(f"  {s} ({why}): {len(labs)} runs, e.g. {', '.join(labs[:4])}")
        if a.list_skipped:
            for (s, lab), why in R.missing.items():
                print(f"    {s}/{lab}: {why}")


if __name__ == "__main__":
    main()
