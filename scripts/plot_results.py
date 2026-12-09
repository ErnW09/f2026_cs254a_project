#!/usr/bin/env python3
"""Draw the project's figures from the tables in results/.

Run from the worktree root on the host (matplotlib is in the project
container, not on the host):

    ./container.sh exec "cd /work/.claude/worktrees/numa-memory && python3 scripts/plot_results.py"

Inside the container, from the same directory, `python3 scripts/plot_results.py`
is enough. Options:

    --only NAME    draw only the figures whose name contains NAME
    --out DIR      write somewhere other than results/figures (for trials)
    --check        after drawing, compare figures 13-20 with the notes'
                   tables and list every value that differs or is not quoted

Figures 13-20 (kernel boundary, claim 2, slow chiplet, dispatch table, steal
threshold, layered and irregular workloads) are in plot_session.py, which
uses this module's style, selection and Figure class.

Writes results/figures/<name>.png (180 dpi) and .svg for every figure, and
results/figures/data/<name>.csv with the numbers each one plots (the table
view of a static figure). It also prints those numbers, so they can be
checked against the docs.

The per-chiplet memory figures take their runs from the sets named in
PC_SETS below (the corrected simulator: first-touch ties broken by a page
hash, code fetched locally). The dispatch, data-link and control-link
figures use the sgemm_chain and ctrl_link_sweep sets.

Runs are picked by their fields in results/all_runs.csv (set, app, clusters,
cores, n, chain, dispatch, memory, placement, hops, link settings, ...),
never by row position. A selection that finds no run, or more than one,
stops the script with the criteria and the candidates it saw. Where a set
holds two runs of the same configuration (the review's verify set repeats
some runs across its batches), the batch is named with a label prefix. By default a
selection also requires an empty `env`, `perf` and `debug`, the default
tie seed (0) and, for per-chiplet memory, code fetched locally
(`code_local` 1), and no -D flags
beyond the ones that have their own column (see KNOWN_FLAGS), so a variant
run such as `x_ft_nocp_d1` (-DVX_CFG_CP_LLC_CLIENT=0) is never picked by
accident. Runs whose SimX output was printed in hexadecimal (`notes` starts
with "hex") have empty numeric fields and are dropped before any selection.

Standard library + matplotlib only.
"""
import argparse
import csv
import sys
from pathlib import Path

# --------------------------------------------------------------------------
# Sources of the per-chiplet memory figures, all on the corrected simulator
# (docs/chiplet_memory_discussion.md §3.8). Hub-memory rows of the memory
# figures come from the same sets.
# --------------------------------------------------------------------------
PC_SETS = {
    "sweep": "chiplet_memory",                   # 2x4 / 4x4 / 4x8, all dispatch, 1 hop, link off
    "code_remote": "chiplet_memory_code_remote", # the sweep's per-chiplet rows, code over the link
    "seeds": "chiplet_memory_seeds",             # first touch, tie seeds 1-3
    "large": "chiplet_memory_large",             # 128x128 and 256x256, 4x4, contiguous
    "cold_warm": "cold_start_warm",              # 4x4 64x64 contiguous, link on/off
    "cold_cold": "cold_start_cold",              # the same, VORTEX_CP_NO_ALLOC_MIN=1
    "sensitivity": "central_sensitivity",        # link latency 19 and 21 (20 is the sweep)
}
SEEDS = (0, 1, 2, 3)

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
OUT = RESULTS / "figures"
DPI = 180

# -D flags that have their own column in all_runs.csv (or come with --perf).
KNOWN_FLAGS = {
    "VX_CFG_NUM_CLUSTERS", "VX_CFG_NUM_CORES", "VX_CFG_L2_ENABLE", "VX_CFG_L3_ENABLE",
    "VX_CFG_L2_SIZE", "VX_CFG_CHIPLET_DISPATCH", "VX_CFG_CHIPLET_MEMORY",
    "VX_CFG_MEM_PLACEMENT", "VX_CFG_MEM_PAGE_SIZE", "VX_CFG_MEM_REMOTE_HOPS",
    "VX_CFG_MEM_TIE_SEED", "VX_CFG_DATA_LINK_LATENCY", "VX_CFG_DATA_LINK_BW",
    "VX_CFG_KMU_LINK_LATENCY", "VX_CFG_KMU_LAUNCH_CREDITS", "PERF_ENABLE",
    "VX_CFG_MEM_CODE_LOCAL",
    # kernel boundary (D1), rebalance dispatch (D2), slow chiplet (link fixes)
    "VX_CFG_KERNEL_BOUNDARY", "VX_CFG_LOCAL_BARRIER", "VX_CFG_HOST_RTT",
    "VX_CFG_REBALANCE_BASE", "VX_CFG_REBALANCE_POOL", "VX_CFG_SLOW_CHIPLET",
    "VX_CFG_SLOW_CHIPLET_LINK_LATENCY", "VX_CFG_SLOW_CHIPLET_LINK_BW",
}
ANY = object()   # selection value meaning "any value of this field"
# A selection also requires no kernel boundary and no slow chiplet unless it
# asks for them (every figure so far predates both).
DEFAULTS = {"env": "", "perf": "", "debug": "", "extra": "", "kernel_boundary": "0",
            "slow_chiplet": "-1"}

# Runs are selected by the link hardware, in units that mean the same in either
# data-link meaning (tabulate_runs.py's link_added_cycles and link_chiplet_bw),
# so a run made in the old meaning (setting 20 / 32 per lane) and one made in
# the new meaning (21 / 64 per chiplet) select alike. The figures' labels keep
# the old settings they were drawn with.
LINK_ON = {"link_added_cycles": 21, "link_chiplet_bw": 64}
LINK_OFF = {"link_added_cycles": 0, "link_chiplet_bw": 0}


def old_link(lat, bw):
    """Selection for old-meaning settings (latency setting, B/cycle per lane):
    a built link adds the setting + 1 cycles; a chiplet has 2 lanes."""
    built = bool(lat or bw)
    return {"link_added_cycles": lat + 1 if built else 0,
            "link_chiplet_bw": 2 * bw if built else 0}

# ---- palette (dataviz reference palette, light mode; validated with
# validate_palette.js --pairs all: dispatch trio worst CVD dE 12.6, memory
# trio 18.1) ----
INK, INK2 = "#191919", "#666666"
GRID, AXIS = "#e7e7e7", "#c2c2c2"
SURFACE = "#ffffff"
DISPATCH = {0: ("central", "#257de0"), 1: ("contiguous", "#f47230"),
            2: ("interleaved", "#00b894")}
MEMORY = {"hub": "#6a4ce2", "interleaved pages": "#008a17",
          "first touch": "#ee7fac"}
BLUE_RAMP = ["#eef5fe", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced",
             "#2370cd", "#1757ac", "#0e3d7e"]
DEPTH = {1: "#6aabf1", 2: "#2370cd", 4: "#0e3d7e"}   # ordinal, light -> dark
MINUS = "−"


class SelectionError(Exception):
    pass


# ---------------------------------------------------------------- data ---

def read_csv(name):
    path = RESULTS / name
    if not path.exists():
        raise SelectionError(f"missing table {path}")
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def extra_flags(configs):
    out = []
    for tok in configs.split():
        if tok.startswith("-D"):
            key = tok[2:].split("=", 1)[0]
            if key not in KNOWN_FLAGS:
                out.append(tok[2:])
    return " ".join(sorted(out))


class Runs:
    def __init__(self):
        rows = read_csv("all_runs.csv")
        self.hex = [r for r in rows if r["notes"].startswith("hex")]
        self.rows = [r for r in rows if not r["notes"].startswith("hex")]
        for r in self.rows:
            r["extra"] = extra_flags(r["configs"])
        self.per_core = read_csv("per_core.csv")
        self.memhome = read_csv("memhome.csv")

    def one(self, set_, **want):
        crit = dict(DEFAULTS)
        crit["set"] = set_
        crit.update(want)
        crit = {k: v for k, v in crit.items() if v is not ANY}
        crit = {k: str(v) for k, v in crit.items()}
        prefix = crit.pop("label_prefix", "")
        for k in crit:
            if self.rows and k not in self.rows[0]:
                raise SelectionError(f"unknown field {k!r} in selection {crit}")
        hits = [r for r in self.rows if r["label"].startswith(prefix)
                and all(r[k] == v for k, v in crit.items())]
        if prefix:
            crit["label_prefix"] = prefix
        if len(hits) != 1:
            near = [r["label"] for r in self.rows if r["set"] == set_]
            what = "no run" if not hits else f"{len(hits)} runs ({', '.join(h['label'] for h in hits)})"
            raise SelectionError(
                f"expected exactly one run, found {what}\n  criteria: {crit}\n"
                f"  runs in set {set_!r}: {len(near)}"
                + (f" (e.g. {', '.join(near[:8])})" if near else " -- is the set name right?"))
        r = hits[0]
        if r["status"] != "PASSED":
            raise SelectionError(f"run {r['set']}/{r['label']} has status {r['status']}")
        if not r["wall_cycles"]:
            raise SelectionError(f"run {r['set']}/{r['label']} has no wall cycles")
        return r

    def maybe(self, set_, **want):
        """Like one(), but returns None when no run matches."""
        try:
            return self.one(set_, **want)
        except SelectionError as e:
            if "found no run" in str(e):
                return None
            raise

    def cores(self, run):
        rows = [c for c in self.per_core if c["set"] == run["set"] and c["label"] == run["label"]]
        want = int(run["clusters"]) * int(run["cores_per_cluster"])
        if len(rows) != want:
            raise SelectionError(f"{run['set']}/{run['label']}: {len(rows)} per-core rows, expected {want}")
        return rows

    def homes(self, run):
        rows = [m for m in self.memhome if m["set"] == run["set"] and m["label"] == run["label"]]
        if not rows:
            raise SelectionError(f"{run['set']}/{run['label']}: no memhome rows")
        return rows


def chain_run(R, set_, c, k, n, d, **kw):
    """An sgemm_chain run (chain of 3) at design point c x k, n x n, dispatch d."""
    kw.setdefault("memory", "hub")
    kw.setdefault("launch_credits", 2)       # stock launch-buffer depth
    kw.setdefault("kmu_link_latency", 1)     # stock control link
    kw.setdefault("tie_seed", 0)
    if "link_latency" in kw or "link_bw" in kw:   # settings in the old meaning
        kw.update(old_link(int(kw.pop("link_latency", 0)), int(kw.pop("link_bw", 0))))
    if kw["memory"] == "per-chiplet":
        kw.setdefault("page_size", 4096)
        kw.setdefault("remote_hops", 2)
        kw.setdefault("code_local", 1)          # the corrected model's default
    else:
        kw.setdefault("code_local", "")         # not recorded for hub memory
    return R.one(set_, app="sgemm_chain", clusters=c, cores_per_cluster=k, n=n,
                 chain=3, dispatch=d, **kw)


def pc_run(R, set_, c, k, n, d, placement, **kw):
    """A per-chiplet memory run; placement is 'interleaved' or 'first-touch'."""
    return chain_run(R, set_, c, k, n, d, memory="per-chiplet", placement=placement, **kw)


PLACEMENTS = {"il": ("interleaved", "interleaved pages"), "ft": ("first-touch", "first touch")}


def wall(r):
    return int(r["wall_cycles"])


def per_launch(r):
    return [int(x) for x in r["wall_per_launch"].split("/")]


def pct(a, b):
    return 100.0 * (a - b) / b


def fmt_pct(x, digits=1):
    s = f"{abs(x):.{digits}f}%"
    return ("+" if x > 0 else MINUS if x < 0 else "") + s


def dp_label(c, k, n):
    return f"{c}×{k}, {n}×{n}"


def src(r):
    return f"{r['set']}/{r['label']}"


# ---------------------------------------------------------------- style ---

def setup_style():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["DejaVu Sans"],
        "font.size": 8.5,
        "axes.titlesize": 9,
        "axes.titleweight": "bold",
        "axes.titlecolor": INK,
        "axes.titlelocation": "left",
        "axes.edgecolor": AXIS,
        "axes.linewidth": 0.8,
        "axes.labelcolor": INK2,
        "axes.labelsize": 8.5,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "xtick.color": INK2,
        "ytick.color": INK2,
        "xtick.labelcolor": INK2,
        "ytick.labelcolor": INK,
        "xtick.major.size": 3,
        "ytick.major.size": 0,
        "xtick.major.width": 0.8,
        "text.color": INK,
        "legend.frameon": False,
        "legend.fontsize": 8,
        "svg.fonttype": "path",      # exact glyphs in any viewer
        "svg.hashsalt": "plot_results",   # fixed element ids: reruns give identical SVGs
        "lines.linewidth": 1.6,
        "lines.solid_capstyle": "round",
        "lines.solid_joinstyle": "round",
        "figure.facecolor": SURFACE,
        "axes.facecolor": SURFACE,
    })
    return plt


def vgrid(ax):
    ax.xaxis.grid(True, color=GRID, linewidth=0.7)
    ax.set_axisbelow(True)


def hgrid(ax):
    ax.yaxis.grid(True, color=GRID, linewidth=0.7)
    ax.set_axisbelow(True)


def thousands(x, _pos=None):
    return f"{x:,.0f}"


class Figure:
    """One figure: a headline, a subtitle, notes, saved as PNG + SVG + CSV."""

    def __init__(self, plt, name, title, subtitle, size, notes=()):
        self.plt, self.name = plt, name
        self.fig = plt.figure(figsize=size)
        self.title, self.subtitle = title, subtitle
        self.notes = list(notes)
        self.table = []        # rows written to data/<name>.csv
        self.header = None
        self.bottom_legend = None   # (handles, labels, ncol): a legend under the plots

    def data(self, header, rows):
        self.header, self.table = header, rows
        print(f"\n== {self.name}")
        widths = [max(len(str(h)), *(len(str(r[i])) for r in rows)) for i, h in enumerate(header)]
        print("  " + "  ".join(str(h).ljust(w) for h, w in zip(header, widths)))
        for r in rows:
            print("  " + "  ".join(str(v).ljust(w) for v, w in zip(r, widths)))

    def _wrap(self, text, **font):
        """Greedy word wrap to the figure width, measured with the renderer."""
        fig = self.fig
        r = fig.canvas.get_renderer()
        limit = (fig.get_size_inches()[0] - 0.26) * fig.dpi
        probe = fig.text(0, 0, "", **font)
        out = []
        for para in text.split("\n"):
            line = ""
            for word in para.split(" "):
                cand = f"{line} {word}" if line else word
                probe.set_text(cand)
                if line and probe.get_window_extent(r).width > limit:
                    out.append(line)
                    line = word
                else:
                    line = cand
            out.append(line)
        probe.remove()
        return out

    def save(self, extra_bottom_in=0.0):
        fig = self.fig
        w, h = fig.get_size_inches()
        x = 0.12 / w
        tfont = dict(fontsize=10.5, fontweight="bold")
        sfont = dict(fontsize=8.2)
        nfont = dict(fontsize=7.4)
        title = self._wrap(self.title, **tfont)
        sub = self._wrap(self.subtitle.replace("\n", " "), **sfont)
        y = 0.12
        for line in title:
            fig.text(x, 1 - y / h, line, color=INK, va="top", ha="left", **tfont)
            y += 0.19
        y += 0.03
        for line in sub:
            fig.text(x, 1 - y / h, line, color=INK2, va="top", ha="left", **sfont)
            y += 0.155
        top_in = y + 0.08
        notes = [l for n in self.notes for l in self._wrap(n, **nfont)]
        yb = 0.06
        for line in reversed(notes):
            fig.text(x, yb / h, line, color=INK2, va="bottom", ha="left", **nfont)
            yb += 0.145
        if self.bottom_legend:
            handles, labels, ncol = self.bottom_legend
            rows_ = -(-len(handles) // ncol)
            fig.legend(handles, labels, loc="lower left", ncol=ncol, fontsize=7.6,
                       handlelength=2.6, columnspacing=1.6, borderaxespad=0,
                       bbox_to_anchor=(x, (yb + 0.04) / h))
            yb += 0.06 + 0.2 * rows_
        bottom_in = yb + 0.04 + extra_bottom_in
        fig.tight_layout(rect=[0, bottom_in / h, 1, 1 - top_in / h], h_pad=1.2, w_pad=1.6)
        OUT.mkdir(parents=True, exist_ok=True)
        fig.savefig(OUT / f"{self.name}.png", dpi=DPI, facecolor=SURFACE)
        fig.savefig(OUT / f"{self.name}.svg", facecolor=SURFACE,
                    metadata={"Date": None})   # no timestamp: reruns give identical files
        self.plt.close(fig)
        if self.header:
            (OUT / "data").mkdir(exist_ok=True)
            with open(OUT / "data" / f"{self.name}.csv", "w", newline="", encoding="utf-8") as f:
                wr = csv.writer(f)
                wr.writerow(self.header)
                wr.writerows(self.table)
        print(f"  -> results/figures/{self.name}.png, .svg")


def bar_label(ax, x, y, text, horizontal=True, inside=False, **kw):
    kw.setdefault("fontsize", 7.4)
    kw.setdefault("color", INK2)
    if horizontal:
        off = 3 if x >= 0 else -3
        ax.annotate(text, (x, y), xytext=(off, 0), textcoords="offset points",
                    ha="left" if x >= 0 else "right", va="center", **kw)
    else:
        ax.annotate(text, (x, y), xytext=(0, 2), textcoords="offset points",
                    ha="center", va="bottom", **kw)


# ------------------------------------------------------------ figures ---

DESIGN_POINTS = [(2, 4, 32), (4, 4, 64), (4, 8, 64), (4, 4, 128)]


def hub_dispatch_runs(R, c, k, n):
    """Hub memory, link on, the three dispatch modes, from the dispatch study."""
    perf = "1" if n == 128 else ""   # the 128x128 runs exist only with --perf=1
    return {d: chain_run(R, "sgemm_chain", c, k, n, d, perf=perf, **LINK_ON) for d in (0, 1, 2)}


def fig_dispatch_hub(R, plt):
    F = Figure(plt, "dispatch_hub",
               "Central dispatch is the slowest of the three at every design point",
               "Change in cycles against central dispatch (stock KMU). Hub memory, data link on "
               "(setting 20, 32 B/cycle per lane),\nsgemm_chain, chain of 3. Negative is faster.",
               (6.6, 3.5),
               notes=["Cycles = sum of the three launches' wall cycles. 128×128 runs carry "
                      "--perf=1 counters, which do not change cycles."])
    ax = F.fig.add_subplot(111)
    rows, ylabels, yt = [], [], []
    h = 0.34
    for i, (c, k, n) in enumerate(DESIGN_POINTS):
        runs = hub_dispatch_runs(R, c, k, n)
        base = wall(runs[0])
        y0 = len(DESIGN_POINTS) - 1 - i
        yt.append(y0)
        ylabels.append(f"{dp_label(c, k, n)}\ncentral: {base:,} cycles")
        for j, d in enumerate((1, 2)):
            v = pct(wall(runs[d]), base)
            y = y0 + (h / 2 + 0.02) * (1 if j == 0 else -1)
            ax.barh(y, v, height=h, color=DISPATCH[d][1], edgecolor=SURFACE, linewidth=0.6,
                    label=DISPATCH[d][0] if i == 0 else None)
            bar_label(ax, v, y, fmt_pct(v))
        rows += [[dp_label(c, k, n), DISPATCH[d][0], wall(runs[d]),
                  round(pct(wall(runs[d]), base), 2), runs[d]["idle_pct"], src(runs[d])]
                 for d in (0, 1, 2)]
    ax.axvline(0, color=INK2, linewidth=0.9)
    ax.set_yticks(yt)
    ax.set_yticklabels(ylabels, fontsize=8)
    ax.set_xlim(-12, 0.8)
    ax.set_xlabel("Change in cycles against central dispatch (%)")
    ax.xaxis.set_major_formatter(lambda x, _: f"{x:+.0f}%".replace("-", MINUS) if x else "0")
    vgrid(ax)
    ax.legend(loc="upper left", ncol=1, handlelength=1.2)
    ax.text(0.15, len(DESIGN_POINTS) - 0.62, "central = 0", fontsize=7.4, color=INK2,
            ha="left", va="center")
    F.data(["design point", "dispatch", "cycles", "change vs central %", "idle %", "run"], rows)
    F.save()


def fig_core_busy(R, plt):
    import random
    F = Figure(plt, "core_busy_4x8",
               "At 4×8, central dispatch spreads per-core busy time by 6%, the static splits by 0.3%",
               "Busy cycles of each of the 32 cores over the chain (one dot per core), and the "
               "chain's wall cycles (bar).\n4 chiplets × 8 cores, 64×64, hub memory, "
               "data link on. Every core runs 8 CTAs per launch in all three modes.",
               (6.6, 3.7),
               notes=["Spread = (slowest − fastest) / fastest. Idle = core-idle cycles / "
                      "(cores × wall cycles). Runs with --perf=1 (cycles equal the runs without it)."])
    ax = F.fig.add_subplot(111)
    rows = []
    rng = random.Random(7)
    for i, d in enumerate((0, 1, 2)):
        run = chain_run(R, "sgemm_chain", 4, 8, 64, d, perf="1", **LINK_ON)
        cores = R.cores(run)
        busy = sorted(int(c["busy_cycles"]) for c in cores)
        instrs = {c["instrs"] for c in cores}
        y0 = 2 - i
        ys = [y0 + rng.uniform(-0.17, 0.17) for _ in busy]
        ax.scatter([b / 1000 for b in busy], ys, s=22, color=DISPATCH[d][1],
                   edgecolors=SURFACE, linewidths=0.8, zorder=3)
        wl = wall(run)
        ax.plot([wl / 1000] * 2, [y0 - 0.3, y0 + 0.3], color=INK, linewidth=1.6,
                solid_capstyle="butt", zorder=2)
        spread = pct(busy[-1], busy[0])
        ax.annotate(f"spread {spread:.2f}%, idle {float(run['idle_pct']):.2f}%",
                    (wl / 1000, y0), xytext=(6, 0), textcoords="offset points",
                    va="center", fontsize=7.6, color=INK2)
        rows.append([DISPATCH[d][0], len(busy), busy[0], busy[-1],
                     round(sum(busy) / len(busy)), round(spread, 2), wl, run["idle_pct"],
                     "/".join(sorted(instrs)), src(run)])
    ax.set_yticks([2, 1, 0])
    ax.set_yticklabels([f"{DISPATCH[d][0]}" for d in (0, 1, 2)], fontsize=8.5)
    ax.set_ylim(-0.55, 2.55)
    ax.set_xlim(82, 96)
    ax.set_xlabel("Cycles over the chain of 3 launches (thousands)")
    ax.xaxis.set_major_formatter(thousands)
    vgrid(ax)
    ax.annotate("wall cycles", (92.441, 2.3), xytext=(-4, 0), textcoords="offset points",
                ha="right", va="center", fontsize=7.4, color=INK2)
    F.data(["dispatch", "cores", "min busy", "max busy", "mean busy", "spread %", "wall cycles",
            "idle %", "instrs per core", "run"], rows)
    F.save()


def fig_reads_vs_cycles(R, plt):
    F = Figure(plt, "reads_vs_cycles",
               "Fewer link reads did not mean fewer cycles",
               "Link reads and cycles of each dispatch mode, relative to contiguous dispatch at the "
               "same design point.\nHub memory, data link on, sgemm_chain, chain of 3.",
               (6.6, 4.0),
               notes=["Link reads = read requests on the data links, summed over the chain. "
                      "Central dispatch's reads vary by launch at 4 chiplets; the chain total is used."])
    ax = F.fig.add_subplot(111)
    rows = []
    offsets = {  # label placement per (dispatch, design point), points
        (0, (2, 4, 32)): (6, -2), (0, (4, 4, 64)): (-6, 9), (0, (4, 8, 64)): (6, 0),
        (0, (4, 4, 128)): (6, -1),
        (2, (2, 4, 32)): (6, 0), (2, (4, 4, 64)): (-6, 0), (2, (4, 8, 64)): (6, 3),
        (2, (4, 4, 128)): (6, 0),
    }
    for (c, k, n) in DESIGN_POINTS:
        runs = hub_dispatch_runs(R, c, k, n)
        b_rd, b_cy = int(runs[1]["link_rd"]), wall(runs[1])
        for d in (0, 1, 2):
            rd, cy = int(runs[d]["link_rd"]), wall(runs[d])
            x, y = pct(rd, b_rd), pct(cy, b_cy)
            rows.append([dp_label(c, k, n), DISPATCH[d][0], rd, round(rd / int(runs[d]["launches"])),
                         cy, round(x, 2), round(y, 2), src(runs[d])])
            if d == 1:
                continue
            ax.scatter([x], [y], s=46, color=DISPATCH[d][1], edgecolors=SURFACE,
                       linewidths=1.2, zorder=3)
            off = offsets[(d, (c, k, n))]
            ax.annotate(dp_label(c, k, n), (x, y), xytext=off, textcoords="offset points",
                        va="center", ha="left" if off[0] > 0 else "right" if off[1] == 0 else "center",
                        fontsize=7.4,
                        color=INK2)
    ax.scatter([0], [0], s=46, color=DISPATCH[1][1], edgecolors=SURFACE, linewidths=1.2, zorder=3)
    ax.annotate("contiguous\n(reference, all\ndesign points)", (0, 0), xytext=(6, 0),
                textcoords="offset points", va="center", fontsize=7.4, color=INK2)
    ax.axhline(0, color=AXIS, linewidth=0.9, zorder=1)
    ax.axvline(0, color=AXIS, linewidth=0.9, zorder=1)
    ax.set_xlim(-6, 80)
    ax.set_ylim(-8.5, 6.5)
    ax.set_xlabel("Link reads, change against contiguous dispatch (%)")
    ax.set_ylabel("Cycles, change against contiguous (%)")
    fmt = lambda x, _: (f"{x:+.0f}%".replace("-", MINUS) if x else "0")
    ax.xaxis.set_major_formatter(fmt)
    ax.yaxis.set_major_formatter(fmt)
    ax.tick_params(axis="y", labelcolor=INK2, size=3)
    vgrid(ax)
    hgrid(ax)
    from matplotlib.lines import Line2D
    handles = [Line2D([], [], marker="o", linestyle="", markersize=6.5, color=DISPATCH[d][1],
                      markeredgecolor=SURFACE, label=DISPATCH[d][0]) for d in (0, 1, 2)]
    ax.legend(handles=handles, loc="lower left", ncol=1, handletextpad=0.3)
    ax.text(79, -8.3, "more reads and fewer cycles", ha="right", va="bottom", fontsize=7.6,
            color=INK2, style="italic")
    ax.text(79, 6.4, "more reads and more cycles", ha="right", va="top", fontsize=7.6,
            color=INK2, style="italic")
    F.data(["design point", "dispatch", "link reads (chain)", "link reads per launch", "cycles",
            "reads vs contiguous %", "cycles vs contiguous %", "run"], rows)
    F.save()


def fig_latency_vs_bw(R, plt):
    F = Figure(plt, "link_latency_vs_bandwidth",
               "The data link's cost is latency, not bandwidth",
               "Change in cycles against the same build with the link off (29,471 cycles). "
               "2 chiplets × 1 core, 16×16,\nhub memory, chain of 3. The link adds one "
               "cycle more than its latency setting, each way.",
               (6.6, 3.3),
               notes=["Central and interleaved dispatch make the same assignment at 2 chiplets "
                      "× 1 core (and take the same cycles with the link on), so the rows mix them.",
                      "“Unlimited”: bandwidth setting 0 with a latency set. BW is per lane; "
                      "a chiplet has 2 lanes per direction."])
    ax = F.fig.add_subplot(111)
    base = chain_run(R, "sgemm_chain", 2, 1, 16, 0, **LINK_OFF)
    cases = [  # (label, dispatch, latency, bw)
        ("latency 0, 32 B/cycle", 2, 0, 32),
        ("latency 0, BW 100,000 (never limits)", 0, 0, 100000),
        ("latency 1, unlimited BW", 0, 1, 0),
        ("latency 20, unlimited BW", 2, 20, 0),
        ("latency 20, 32 B/cycle", 2, 20, 32),
        ("latency 20, 8 B/cycle", 2, 20, 8),
    ]
    rows = [["link off", "central", 0, 0, wall(base), 0.0, src(base)]]
    ys = list(range(len(cases) - 1, -1, -1))
    for (lab, d, lat, bw), y in zip(cases, ys):
        r = chain_run(R, "sgemm_chain", 2, 1, 16, d, link_latency=lat, link_bw=bw)
        v = pct(wall(r), wall(base))
        ax.barh(y, v, height=0.55, color=DISPATCH[0][1] if False else "#2370cd",
                edgecolor=SURFACE, linewidth=0.6)
        bar_label(ax, v, y, f"{fmt_pct(v, 2)}  ({wall(r):,})")
        rows.append([lab, DISPATCH[d][0], lat, bw, wall(r), round(v, 2), src(r)])
    ax.set_yticks(ys)
    ax.set_yticklabels([c[0] for c in cases], fontsize=8)
    ax.axvline(0, color=INK2, linewidth=0.9)
    ax.set_xlim(0, 9.8)
    ax.set_xlabel("Change in cycles against the link off (%)")
    ax.xaxis.set_major_formatter(lambda x, _: f"+{x:.0f}%" if x else "0")
    vgrid(ax)
    F.data(["case", "dispatch", "latency setting", "bw per lane", "cycles", "change %", "run"], rows)
    F.save()


def fig_ctrl_link(R, plt):
    F = Figure(plt, "ctrl_link_latency",
               "Control-link latency costs little until a round trip outlasts a core's queued CTAs",
               "sgemm 32×32 (one launch) on 2 chiplets × 2 cores, central dispatch, hub memory, "
               "data link off; 16 CTAs per core,\nabout 1,830 cycles each. Launch-buffer depth = "
               "credits per core (KMU_LAUNCH_CREDITS).",
               (6.8, 3.3),
               notes=["Up to latency 256 the three depths take identical cycles; their lines overlap. "
                      "1K = 1,024. Idle = core-idle cycles / (4 cores × wall cycles)."])
    ax1 = F.fig.add_subplot(121)
    ax2 = F.fig.add_subplot(122)
    lats = [1, 16, 64, 256, 1024, 2048]
    markers = {1: "o", 2: "s", 4: "^"}
    rows = []
    for D in (1, 2, 4):
        runs = [R.one("ctrl_link_sweep", app="sgemm", clusters=2, cores_per_cluster=2, n=32,
                      kmu_link_latency=L, launch_credits=D, dispatch=0, memory="hub", **LINK_OFF)
                for L in lats]
        wc = [wall(r) for r in runs]
        idle = [float(r["idle_pct"]) for r in runs]
        for ax, ys in ((ax1, [w / 1000 for w in wc]), (ax2, idle)):
            ax.plot(lats, ys, color=DEPTH[D], marker=markers[D], markersize=5,
                    markeredgecolor=SURFACE, markeredgewidth=0.8, label=f"depth {D}", zorder=3)
            if ax is ax2:
                ax.annotate(f"depth {D}", (lats[-1], ys[-1]), xytext=(5, 0),
                            textcoords="offset points", va="center", fontsize=7.6, color=INK)
        rows += [[D, L, w, round(pct(w, wc[0]), 2), i, src(r)]
                 for L, w, i, r in zip(lats, wc, idle, runs)]
    for ax in (ax1, ax2):
        ax.set_xscale("log", base=2)
        ax.set_xticks(lats)
        ax.set_xticklabels([str(L) if L < 1000 else f"{L // 1024}K" for L in lats])
        ax.set_xlim(0.7, 2048 * 3.2)
        ax.set_xlabel("Control-link latency setting (cycles, log scale)")
        ax.tick_params(axis="y", labelcolor=INK2, size=3)
        hgrid(ax)
    ax1.set_ylim(0, 70)
    ax1.legend(loc="upper left", handlelength=1.8)
    ax1.set_title("Wall cycles (thousands)", fontsize=8.5)
    ax1.yaxis.set_major_formatter(thousands)
    ax2.set_ylim(0, 60)
    ax2.set_title("Cores idle (% of core time)", fontsize=8.5)
    ax2.yaxis.set_major_formatter(lambda x, _: f"{x:.0f}%")
    F.data(["depth", "latency setting", "wall cycles", "change vs latency 1 %", "idle %", "run"], rows)
    F.save()


def grouped_change_bars(F, ax, groups, value_of, xlim, xlabel):
    """Horizontal bars, three per group (one per dispatch mode), from a zero line.

    groups: list of (section key, row label, payload); a gap separates sections.
    value_of(payload, d) -> (value %, data row) for dispatch d.
    """
    rows, yt, yl = [], [], []
    h = 0.26
    y0, prev = 0.0, None
    for (section, lab, payload) in groups:
        if prev is not None and section != prev:
            y0 -= 0.5
        prev = section
        for j, d in enumerate((0, 1, 2)):
            v, row = value_of(payload, d)
            y = y0 + (1 - j) * (h + 0.02)
            ax.barh(y, v, height=h, color=DISPATCH[d][1], edgecolor=SURFACE, linewidth=0.6,
                    label=DISPATCH[d][0] if len(rows) < 3 else None)
            bar_label(ax, v, y, fmt_pct(v), fontsize=7)
            rows.append(row)
        yt.append(y0)
        yl.append(lab)
        y0 -= 1.0
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.8)
    ax.axvline(0, color=INK2, linewidth=0.9)
    ax.set_xlim(*xlim)
    ax.set_xlabel(xlabel)
    from matplotlib.ticker import MultipleLocator
    ax.xaxis.set_major_locator(MultipleLocator(2))   # whole-percent ticks only
    ax.xaxis.set_major_formatter(lambda x, _: f"{x:+.0f}%".replace("-", MINUS) if x else "0")
    vgrid(ax)
    ax.legend(loc="lower right", ncol=3, handlelength=1.2, bbox_to_anchor=(1.0, 1.0),
              borderaxespad=0.2)
    return rows


def fig_hub_vs_pc(R, plt):
    S = PC_SETS["sweep"]
    F = Figure(plt, "hub_vs_per_chiplet",
               "Routed through the hub, per-chiplet memory is slower than hub memory; with a "
               "direct link, first touch is faster",
               "Change in cycles of per-chiplet memory against hub memory, same design point and "
               "dispatch. Data link on (setting 20, 32 B/cycle per lane). 2 hops: a remote access "
               "crosses the link twice each way (via the hub); 1 hop: once (direct link). "
               "Positive is slower.",
               (6.8, 6.0),
               notes=["Per-chiplet runs: code fetched locally, first-touch ties broken by page hash "
                      "(seed 0). 4 KB pages: the 32×32 chain touches 7 pages, the 64×64 "
                      "chain 16 (chiplet_memory_discussion.md §5)."])
    ax = F.fig.add_subplot(111)
    groups = []
    for (c, k, n) in DESIGN_POINTS[:3]:
        dp = dp_label(c, k, n)
        groups.append(((c, k, n), f"{dp}\ninterleaved pages, 2 hops", ("il", (c, k, n), 2)))
        groups.append(((c, k, n), f"{dp}\nfirst touch, 2 hops", ("ft", (c, k, n), 2)))
        if (c, k, n) == (4, 4, 64):
            groups.append(((c, k, n), f"{dp}\nfirst touch, 1 hop", ("ft", (c, k, n), 1)))

    def value(payload, d):
        kind, (c, k, n), hops = payload
        hub = chain_run(R, S, c, k, n, d, **LINK_ON)
        r = pc_run(R, S, c, k, n, d, PLACEMENTS[kind][0], remote_hops=hops, **LINK_ON)
        v = pct(wall(r), wall(hub))
        return v, [dp_label(c, k, n), f"{PLACEMENTS[kind][1]}, {hops} hop{'s' if hops > 1 else ''}",
                   DISPATCH[d][0], wall(hub), wall(r), round(v, 2), src(hub), src(r)]

    rows = grouped_change_bars(F, ax, groups, value, (-6, 13),
                               "Change in cycles against hub memory (%)")
    F.data(["design point", "memory", "dispatch", "hub cycles", "per-chiplet cycles",
            "change %", "hub run", "per-chiplet run"], rows)
    F.save()


def fig_code_local(R, plt):
    F = Figure(plt, "code_local_change",
               "Fetching code locally speeds up the static splits in every case; under central "
               "dispatch it moves cycles either way",
               "Change in cycles when every chiplet holds the program (the corrected default) "
               "instead of fetching code over the link from one chiplet's memory "
               "(VX_CFG_MEM_CODE_LOCAL=0). Per-chiplet memory, 2 hops, data link on, "
               "first-touch ties broken by page hash (seed 0). Negative is faster.",
               (6.8, 5.4),
               notes=["Central dispatch hands out CTAs by timing, so a timing change also changes "
                      "which CTAs each core gets (chiplet_memory_discussion.md §3.8)."])
    ax = F.fig.add_subplot(111)
    groups = []
    for (c, k, n) in DESIGN_POINTS[:3]:
        for kind in ("il", "ft"):
            groups.append(((c, k, n), f"{dp_label(c, k, n)}\n{PLACEMENTS[kind][1]}",
                           (kind, (c, k, n))))

    def value(payload, d):
        kind, (c, k, n) = payload
        far = pc_run(R, PC_SETS["code_remote"], c, k, n, d, PLACEMENTS[kind][0], code_local=0,
                     **LINK_ON)
        near = pc_run(R, PC_SETS["sweep"], c, k, n, d, PLACEMENTS[kind][0], **LINK_ON)
        v = pct(wall(near), wall(far))
        return v, [dp_label(c, k, n), PLACEMENTS[kind][1], DISPATCH[d][0], wall(far), wall(near),
                   round(v, 2), src(far), src(near)]

    rows = grouped_change_bars(F, ax, groups, value, (-6.5, 7.5),
                               "Change in cycles from code over the link to code local (%)")
    F.data(["design point", "placement", "dispatch", "code over link cycles",
            "code local cycles", "change %", "code-over-link run", "code-local run"], rows)
    F.save()


def fig_central_wins(R, plt):
    S = PC_SETS["sweep"]
    F = Figure(plt, "central_wins_2x4",
               "At 2×4, per-chiplet memory makes every dispatch mode idle 4–8% of core "
               "time; under interleaved pages central dispatch is level with interleaved "
               "dispatch and 4–7% ahead of contiguous",
               "2 chiplets × 4 cores, 32×32, data link on (setting 20), per-chiplet memory "
               "with 2 hops. A 32×32 matrix is one 4 KB page, so each matrix lives whole on one "
               "chiplet and the chiplets run at different speeds; under hub memory every chiplet "
               "is equally far from the data.",
               (6.8, 4.4),
               notes=["Left: dots, axis not from zero. Per-chiplet runs: code fetched locally, "
                      "first-touch ties broken by page hash (seed 0).",
                      "Central against interleaved dispatch flips sign when the link latency "
                      "setting moves by one (19 / 20 / 21): see central_sensitivity and "
                      "chiplet_memory_discussion.md §4.6."])
    gs = F.fig.add_gridspec(1, 2, width_ratios=[1.25, 1])
    ax1 = F.fig.add_subplot(gs[0])
    ax2 = F.fig.add_subplot(gs[1], sharey=ax1)
    mems = [("hub memory", None), ("interleaved pages", "il"), ("first touch", "ft")]
    rows = []
    h = 0.24
    for i, (lab, kind) in enumerate(mems):
        y0 = len(mems) - 1 - i
        for j, d in enumerate((0, 1, 2)):
            if kind is None:
                r = chain_run(R, S, 2, 4, 32, d, **LINK_ON)
            else:
                r = pc_run(R, S, 2, 4, 32, d, PLACEMENTS[kind][0], **LINK_ON)
            y = y0 + (1 - j) * (h + 0.03)
            cy, idle = wall(r), float(r["idle_pct"])
            ax1.plot([47, cy / 1000], [y, y], color=GRID, linewidth=0.8, zorder=1)
            ax1.scatter([cy / 1000], [y], s=40, color=DISPATCH[d][1], edgecolors=SURFACE,
                        linewidths=1.0, zorder=3, label=DISPATCH[d][0] if i == 0 else None)
            bar_label(ax1, cy / 1000, y, f"{cy:,}", fontsize=6.9)
            ax2.barh(y, idle, height=h, color=DISPATCH[d][1], edgecolor=SURFACE, linewidth=0.6)
            bar_label(ax2, idle, y, f"{idle:.2f}%", fontsize=6.9)
            rows.append([lab, DISPATCH[d][0], cy, r["idle_pct"], src(r)])
    ax1.set_yticks(range(len(mems)))
    ax1.set_yticklabels([m[0] for m in reversed(mems)], fontsize=8.2)
    ax1.set_ylim(-0.55, len(mems) - 0.45)
    ax1.set_xlim(47, 57.5)
    ax1.set_xlabel("Cycles over the chain (thousands)")
    vgrid(ax1)
    ax2.set_xlim(0, 10)
    ax2.set_xlabel("Cores idle (% of core time)")
    ax2.xaxis.set_major_formatter(lambda x, _: f"{x:.0f}%")
    ax2.tick_params(axis="y", labelleft=False)
    ax2.axvline(0, color=AXIS, linewidth=0.8)
    vgrid(ax2)
    ax1.legend(loc="lower left", bbox_to_anchor=(0.0, 1.08), ncol=3, handletextpad=0.2,
               columnspacing=1.0, borderaxespad=0)
    ax1.set_title("Cycles (fewer is faster)", fontsize=8.5, pad=22)
    ax2.set_title("Idle share of core time", fontsize=8.5, pad=22)
    F.data(["memory", "dispatch", "cycles", "idle %", "run"], rows)
    F.save()


def seed_variants(R, c, k, n, d):
    """First-touch runs of one configuration by tie seed: {seed: run}, seed 0 required."""
    out = {0: pc_run(R, PC_SETS["sweep"], c, k, n, d, "first-touch", **LINK_ON)}
    for s in SEEDS[1:]:
        r = R.maybe(PC_SETS["seeds"], app="sgemm_chain", clusters=c, cores_per_cluster=k, n=n,
                    chain=3, dispatch=d, memory="per-chiplet", placement="first-touch",
                    page_size=4096, remote_hops=2, code_local=1, tie_seed=s,
                    launch_credits=2, kmu_link_latency=1, **LINK_ON)
        if r is not None:
            out[s] = r
    return out


def seed_text(seeds):
    seeds = sorted(seeds)
    if len(seeds) > 1 and seeds == list(range(seeds[0], seeds[-1] + 1)):
        return f"seeds {seeds[0]}–{seeds[-1]}"
    return ("seed " if len(seeds) == 1 else "seeds ") + ", ".join(map(str, seeds))


def fig_pages(R, plt):
    from matplotlib.colors import LinearSegmentedColormap
    cmap = LinearSegmentedColormap.from_list("blue", BLUE_RAMP)
    vmax = 16
    F = Figure(plt, "page_homes",
               "At 4 chiplets, first touch gives the shared pages to one chiplet; the tie-break "
               "seed changes only which one (central dispatch, 4×4)",
               "Pages homed on each chiplet after the last launch. Per-chiplet memory, 4 KB pages, "
               "data link on, 2 hops, code fetched locally. Interleaved pages give the same split "
               "under all three dispatch modes (the script checks), so they get one row. Right: "
               "the tie-break seeds run for each first-touch row.",
               (6.6, 6.3),
               notes=["Counts include the argument page. –: the 2×4 build has 2 chiplets. "
                      "Seeds 1–3 were run at 4×4 for every dispatch mode and at 2×4 "
                      "and 4×8 for contiguous dispatch only (chiplet_memory_discussion.md "
                      "§4.3)."])
    ax = F.fig.add_subplot(111)
    rows, yt, yl = [], [], []
    y = 0.0
    for (c, k, n) in DESIGN_POINTS[:3]:
        il = [pc_run(R, PC_SETS["sweep"], c, k, n, d, "interleaved", **LINK_ON) for d in (0, 1, 2)]
        if len({r["mem_pages"] for r in il}) != 1:
            raise SelectionError(f"interleaved pages differ by dispatch at {dp_label(c, k, n)}: "
                                 f"{[r['mem_pages'] for r in il]}")
        lines = [("interleaved pages, any dispatch", il[0], "")]
        for d in (0, 1, 2):
            runs = seed_variants(R, c, k, n, d)
            splits = {}
            for s, r in sorted(runs.items()):
                splits.setdefault(r["mem_pages"], []).append(s)
            for split, seeds in splits.items():
                r = runs[seeds[0]]
                lines.append((f"first touch, {DISPATCH[d][0]} dispatch", r, seed_text(seeds)))
                for s in seeds:
                    rows.append([dp_label(c, k, n), f"first touch, {DISPATCH[d][0]}", s,
                                 runs[s]["mem_pages"], wall(runs[s]), src(runs[s])])
        rows.append([dp_label(c, k, n), "interleaved pages (all dispatch)", 0, il[0]["mem_pages"],
                     "", " ".join(src(r) for r in il)])
        ax.text(-0.04, y - 0.12, dp_label(c, k, n), transform=ax.get_yaxis_transform(),
                ha="right", va="bottom", fontsize=8.5, fontweight="bold", color=INK)
        for lab, r, seeds in lines:
            pages = [int(p) for p in r["mem_pages"].split("/")]
            if len(pages) != c:
                raise SelectionError(f"{src(r)}: {len(pages)} page counts for {c} chiplets")
            for ch in range(4):
                if ch >= c:
                    ax.add_patch(plt.Rectangle((ch, y), 1, 1, facecolor="#f6f6f6",
                                               edgecolor=SURFACE, linewidth=2))
                    ax.text(ch + 0.5, y + 0.5, "–", ha="center", va="center",
                            fontsize=8, color=AXIS)
                    continue
                v = pages[ch]
                ax.add_patch(plt.Rectangle((ch, y), 1, 1, facecolor=cmap(min(v, vmax) / vmax),
                                           edgecolor=SURFACE, linewidth=2))
                ax.text(ch + 0.5, y + 0.5, str(v), ha="center", va="center", fontsize=8.5,
                        color=SURFACE if v > 7 else INK, fontweight="bold" if v else "normal")
            ax.text(4.06, y + 0.5, seeds, ha="left", va="center", fontsize=7.6, color=INK2)
            yt.append(y + 0.5)
            yl.append(lab)
            y += 1
        y += 0.7
    ax.set_xlim(0, 4)
    ax.set_ylim(y - 0.7, -0.1)
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.8)
    ax.set_xticks([i + 0.5 for i in range(4)])
    ax.set_xticklabels([f"chiplet {i}" for i in range(4)], fontsize=8)
    ax.tick_params(axis="x", size=0, labeltop=True, labelbottom=False, labelcolor=INK)
    for s_ in ax.spines.values():
        s_.set_visible(False)
    F.data(["design point", "placement / dispatch", "tie seed", "pages per chiplet", "cycles",
            "run"], rows)
    F.save()


def fig_n256(R, plt):
    F = Figure(plt, "n256_first_touch",
               "Hub memory's lead grows with the matrix; at 256×256 first touch leaves all of B "
               "on one chiplet",
               "4 chiplets × 4 cores, contiguous dispatch, data link on, per-chiplet memory with "
               "2 hops. Right panel: reads leaving each chiplet's L2 per kernel, mean of the 3 "
               "kernels.",
               (6.8, 3.9),
               notes=["64×64 runs are from the main sweep. Which chiplet holds B is arbitrary "
                      "(§4.3); that one chiplet holds all of it is not. Remote writes: 0 on "
                      "every chiplet."])
    gs = F.fig.add_gridspec(1, 2, width_ratios=[1, 1.15])
    ax1 = F.fig.add_subplot(gs[0])
    ax2 = F.fig.add_subplot(gs[1])
    rows = []
    sizes = [64, 128, 256]
    w = 0.36
    for i, n in enumerate(sizes):
        S = PC_SETS["sweep"] if n == 64 else PC_SETS["large"]
        hub = chain_run(R, S, 4, 4, n, 1, **LINK_ON)
        for j, kind in enumerate(("il", "ft")):
            r = pc_run(R, S, 4, 4, n, 1, PLACEMENTS[kind][0], **LINK_ON)
            v = pct(wall(r), wall(hub))
            x = i + (j - 0.5) * (w + 0.03)
            ax1.bar(x, v, width=w, color=MEMORY[PLACEMENTS[kind][1]], edgecolor=SURFACE,
                    linewidth=0.6, label=PLACEMENTS[kind][1] if i == 0 else None)
            bar_label(ax1, x, v, fmt_pct(v), horizontal=False, fontsize=7)
            rows.append(["cycles", f"{n}×{n}", PLACEMENTS[kind][1], wall(hub), wall(r),
                         round(v, 2), r["idle_pct"], "", "", "", f"{src(hub)} / {src(r)}"])
    ax1.set_xticks(range(len(sizes)))
    ax1.set_xticklabels([f"{n}×{n}" for n in sizes], fontsize=8)
    ax1.tick_params(axis="x", size=0, labelcolor=INK)
    ax1.tick_params(axis="y", labelcolor=INK2, size=3)
    ax1.set_ylim(0, 13)
    ax1.set_title("Chain cycles against hub memory", fontsize=8.5, pad=20)
    from matplotlib.ticker import MultipleLocator
    ax1.yaxis.set_major_locator(MultipleLocator(2))   # whole-percent ticks only
    ax1.yaxis.set_major_formatter(lambda x, _: f"+{x:.0f}%" if x else "0")
    ax1.legend(loc="lower left", bbox_to_anchor=(0.0, 1.0), ncol=2, fontsize=7.4,
               handlelength=1.0, borderaxespad=0.2)
    hgrid(ax1)

    ft = pc_run(R, PC_SETS["large"], 4, 4, 256, 1, "first-touch", **LINK_ON)
    homes = R.homes(ft)
    launches = sorted({int(m["launch"]) for m in homes})
    labels = []
    for ch in range(4):
        mine = [m for m in homes if int(m["chiplet"]) == ch]
        if len(mine) != len(launches):
            raise SelectionError(f"{src(ft)}: chiplet {ch} has {len(mine)} memhome rows")
        loc = sum(int(m["local_rd"]) for m in mine) / len(mine)
        rem = sum(int(m["remote_rd"]) for m in mine) / len(mine)
        rw = sum(int(m["remote_wr"]) for m in mine)
        last = max(mine, key=lambda m: int(m["launch"]))["pages"]
        y = 3 - ch
        ax2.barh(y, loc / 1000, height=0.55, color="#c2c2c2", edgecolor=SURFACE, linewidth=0.8,
                 label="local reads" if ch == 0 else None)
        ax2.barh(y, rem / 1000, left=loc / 1000, height=0.55, color="#1757ac", edgecolor=SURFACE,
                 linewidth=0.8, label="remote reads" if ch == 0 else None)
        share = 100 * rem / (loc + rem)
        bar_label(ax2, (loc + rem) / 1000, y, f"{share:.0f}% remote")
        labels.append(f"chiplet {ch}\n{last} pages")
        rows.append(["reads, 256×256 first touch", f"chiplet {ch}", "", "", "", "", "",
                     round(loc), round(rem), rw, src(ft)])
    ax2.set_yticks([3, 2, 1, 0])
    ax2.set_yticklabels(labels, fontsize=7.8)
    ax2.set_xlim(0, 27)
    ax2.set_xlabel("Reads per kernel (thousands)")
    ax2.set_title("256\u00d7256, first touch: reads per chiplet", fontsize=8.5, pad=20)
    ax2.legend(loc="lower left", bbox_to_anchor=(0.0, 1.0), ncol=2, fontsize=7.4,
               handlelength=1.0, borderaxespad=0.2)
    vgrid(ax2)
    F.data(["what", "size / chiplet", "memory", "hub cycles", "per-chiplet cycles",
            "change vs hub %", "idle %", "local rd per kernel", "remote rd per kernel",
            "remote wr (chain)", "run"], rows)
    F.save()


def fig_cold_start(R, plt):
    from matplotlib.ticker import MultipleLocator
    F = Figure(plt, "cold_start",
               "Started equally cold, the memory models tie with the link off; with it on, first "
               "touch stays behind",
               "Cycles of each kernel in the chain. 4 chiplets × 4 cores, 64×64, contiguous "
               "dispatch, per-chiplet memory with 2 hops. “Cold” sends every host upload "
               "around the caches (VORTEX_CP_NO_ALLOC_MIN=1); first touch always starts that way.",
               (6.8, 4.2))
    SPAN = 6.5
    COLD = "VORTEX_CP_NO_ALLOC_MIN=1"
    rows = []
    axes = [F.fig.add_subplot(121), F.fig.add_subplot(122)]
    series = [("hub", "warm"), ("hub", "cold"), ("interleaved pages", "warm"),
              ("interleaved pages", "cold"), ("first touch", "cold")]
    for ax, (link_name, link) in zip(axes, (("Data link on", LINK_ON), ("Data link off", LINK_OFF))):
        allv = []
        for mem, start in series:
            if mem == "first touch":
                # first touch starts cold either way; plot its warm-set run and check
                # that the cold-set run matches it
                r = pc_run(R, PC_SETS["cold_warm"], 4, 4, 64, 1, "first-touch", **link)
                rc = pc_run(R, PC_SETS["cold_cold"], 4, 4, 64, 1, "first-touch", env=COLD, **link)
                if per_launch(r) != per_launch(rc):
                    raise SelectionError(f"first touch differs between {src(r)} and {src(rc)}")
            else:
                S, env = ((PC_SETS["cold_cold"], COLD) if start == "cold"
                          else (PC_SETS["cold_warm"], ""))
                if mem == "hub":
                    r = chain_run(R, S, 4, 4, 64, 1, env=env, **link)
                else:
                    r = pc_run(R, S, 4, 4, 64, 1, "interleaved", env=env, **link)
            ks = per_launch(r)
            allv += ks
            dashed = start == "cold" and mem != "first touch"
            lab = f"{mem}, {start}" if mem != "first touch" else "first touch (always cold)"
            ax.plot([1, 2, 3], [v / 1000 for v in ks], color=MEMORY[mem],
                    linestyle=(0, (3, 2)) if dashed else "-",
                    marker="D" if mem == "first touch" else "o", markersize=5.5 if not dashed else 5,
                    markerfacecolor=SURFACE if dashed else MEMORY[mem],
                    markeredgecolor=MEMORY[mem] if dashed else SURFACE, markeredgewidth=1.2,
                    label=lab, zorder=3 if not dashed else 4)
            rows.append([link_name, mem, start] + ks + [sum(ks), src(r)])
        lo = min(allv) / 1000
        ax.set_ylim(lo - 0.6, lo - 0.6 + SPAN)
        ax.set_xlim(0.8, 3.2)
        ax.set_xticks([1, 2, 3])
        ax.set_xticklabels(["kernel 1", "kernel 2", "kernel 3"], fontsize=8)
        ax.tick_params(axis="x", size=0, labelcolor=INK)
        ax.tick_params(axis="y", labelcolor=INK2, size=3)
        ax.set_title(link_name, fontsize=8.5)
        ax.yaxis.set_major_locator(MultipleLocator(1))
        ax.yaxis.set_major_formatter(thousands)
        hgrid(ax)
        cold1 = [r_[3] for r_ in rows if r_[0] == link_name and r_[2] == "cold"]
        warm1 = [r_[3] for r_ in rows if r_[0] == link_name and r_[2] == "warm"]
        if pct(max(cold1), min(cold1)) < 1 and pct(max(warm1), min(warm1)) < 1:
            ax.text(3.15, lo - 0.6 + SPAN * 0.93,
                    f"Kernel 1: the three cold starts lie\nwithin {pct(max(cold1), min(cold1)):.1f}% "
                    f"of each other, the two\nwarm starts within {pct(max(warm1), min(warm1)):.1f}%",
                    ha="right", va="top", fontsize=7.2, color=INK2, linespacing=1.3)
    axes[0].set_ylabel("Cycles per kernel (thousands)")
    h_, l_ = axes[0].get_legend_handles_labels()
    F.bottom_legend = (h_, l_, 3)
    F.data(["link", "memory", "start", "kernel 1", "kernel 2", "kernel 3", "chain", "run"], rows)
    F.notes.append(f"Both panels span {SPAN * 1000:,.0f} cycles. After kernel 1 the warm and cold "
                   "lines of a memory model coincide. First touch's run in the cold set gives the "
                   "same cycles (checked).")
    F.save()


def fig_sensitivity(R, plt):
    from matplotlib.ticker import MultipleLocator
    F = Figure(plt, "central_sensitivity",
               "A one-cycle change in link latency moves central dispatch by up to 3.6% either "
               "way; the static splits move smoothly",
               "Cycles of the chain at link-latency settings 19, 20 and 21, as a change against "
               "each dispatch mode's own setting-20 value (the setting every other figure uses). "
               "Data link 32 B/cycle per lane; per-chiplet runs use interleaved pages, 2 hops, "
               "code fetched locally. Every step of one adds one cycle per link crossing.",
               (6.8, 5.4),
               notes=["Read a single central-dispatch number as good to about ±2%. Setting 20 "
                      "is from the main sweep; 19 and 21 from set central_sensitivity "
                      "(chiplet_memory_discussion.md §4.6)."])
    settings = (19, 20, 21)
    mems = [("hub memory", None), ("interleaved pages", "interleaved")]
    axes = []
    rows = []
    for mi, (mlab, placement) in enumerate(mems):
        for pi, (c, k, n) in enumerate(DESIGN_POINTS[:3]):
            ax = F.fig.add_subplot(2, 3, 3 * mi + pi + 1, sharey=axes[0] if axes else None)
            axes.append(ax)
            for d in (1, 2, 0):           # central drawn last, on top
                runs = []
                for L in settings:
                    S = PC_SETS["sweep"] if L == 20 else PC_SETS["sensitivity"]
                    kw = dict(link_latency=L, link_bw=32)
                    if placement is None:
                        runs.append(chain_run(R, S, c, k, n, d, **kw))
                    else:
                        runs.append(pc_run(R, S, c, k, n, d, placement, **kw))
                cy = [wall(r) for r in runs]
                rel = [pct(v, cy[1]) for v in cy]
                ax.plot(settings, rel, color=DISPATCH[d][1], marker="o", markersize=4.5,
                        markeredgecolor=SURFACE, markeredgewidth=0.8,
                        linewidth=2.0 if d == 0 else 1.4, zorder=4 if d == 0 else 3,
                        label=DISPATCH[d][0] if (mi, pi) == (0, 0) else None)
                rows.append([dp_label(c, k, n), mlab, DISPATCH[d][0]] + cy
                            + [round(pct(cy[1], cy[0]), 2), round(pct(cy[2], cy[1]), 2)]
                            + [" / ".join(src(r) for r in runs)])
            ax.axhline(0, color=AXIS, linewidth=0.8, zorder=1)
            ax.set_xticks(settings)
            ax.set_xlim(18.6, 21.4)
            ax.tick_params(axis="x", labelcolor=INK2, size=3)
            ax.tick_params(axis="y", labelcolor=INK2, size=3)
            ax.yaxis.set_major_locator(MultipleLocator(1))
            ax.yaxis.set_major_formatter(
                lambda x, _: f"{x:+.0f}%".replace("-", MINUS) if x else "0")
            hgrid(ax)
            if pi:
                ax.tick_params(axis="y", labelleft=False)
            if mi == 0:
                ax.set_title(dp_label(c, k, n), fontsize=8.5)
            if pi == 0:
                ax.set_ylabel(f"{mlab}\nchange vs setting 20", fontsize=8)
            if mi == 1:
                ax.set_xlabel("link latency setting", fontsize=8)
    axes[0].set_ylim(-4.2, 4.2)
    h_, l_ = axes[0].get_legend_handles_labels()
    order = [l_.index(x) for x in ("central", "contiguous", "interleaved")]
    F.bottom_legend = ([h_[i] for i in order], [l_[i] for i in order], 3)
    F.data(["design point", "memory", "dispatch", "cycles at 19", "cycles at 20", "cycles at 21",
            "step 19->20 %", "step 20->21 %", "runs (19 / 20 / 21)"], rows)
    # the comparisons the README quotes, printed for checking
    by = {(r[0], r[1], r[2]): r[3:6] for r in rows}
    print("  central behind contiguous / interleaved, % (19, 20, 21):")
    for (c, k, n) in DESIGN_POINTS[:3]:
        for mlab, _ in mems:
            key = lambda d: by[(dp_label(c, k, n), mlab, DISPATCH[d][0])]
            a = [round(pct(x, y), 2) for x, y in zip(key(0), key(1))]
            b = [round(pct(x, y), 2) for x, y in zip(key(0), key(2))]
            print(f"    {dp_label(c, k, n):12s} {mlab:18s} vs contiguous {a}  vs interleaved {b}")
    F.save()


FIGURES = [fig_dispatch_hub, fig_core_busy, fig_reads_vs_cycles, fig_latency_vs_bw,
           fig_ctrl_link, fig_hub_vs_pc, fig_code_local, fig_central_wins, fig_pages, fig_n256,
           fig_cold_start, fig_sensitivity]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--only", help="draw only figures whose name contains this")
    ap.add_argument("--out", help="output directory (default results/figures)")
    ap.add_argument("--check", action="store_true",
                    help="compare figures 13-20 with the notes' tables")
    a = ap.parse_args()
    global OUT
    if a.out:
        OUT = Path(a.out).resolve()
    plt = setup_style()
    R = Runs()
    print(f"all_runs.csv: {len(R.rows) + len(R.hex)} runs, {len(R.hex)} with hexadecimal "
          f"output excluded")
    print(f"per-chiplet memory sources: {PC_SETS}")
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import plot_session
    try:
        for f in FIGURES + plot_session.figures(sys.modules[__name__]):
            if a.only and a.only not in f.__name__:
                continue
            f(R, plt)
        if a.check:
            plot_session.check()
    except SelectionError as e:
        sys.exit(f"\nplot_results.py: {e}")


if __name__ == "__main__":
    main()
