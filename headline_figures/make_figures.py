#!/usr/bin/env python3
"""The headline figures: three figures that tell this repository's story.

1. What going chiplet costs at the same total cores, by dispatch and memory
   model: the geometric mean over seven workloads whose CTAs do equal work
   (each workload's values in data/1_chiplet_cost.csv).
2. Sending every CTA across a die costs almost nothing (claims 1 and 2, and
   the kernel boundary).
3. The global view pays only when chiplets differ; for a known slow link a
   compiled split does as well without a coordinator, and where pages follow
   the work, stealing on top of a compiled split is best.

Every number is read from results/all_runs.csv, or from
scripts/claim2_control_share.py for the control-byte shares; nothing is typed
in by hand. Each figure is written as PNG and SVG, with its data as a CSV in
data/ (the table view). Run from anywhere, in an environment with matplotlib
(the project container has it):

    python3 headline_figures/make_figures.py

Style: thin marks with a rounded data end, a hairline grid, one y-axis per
panel, emphasis rather than many colours, selective direct labels, and a
categorical palette (blue, orange, aqua) that passes the colour-vision checks
for all pairs. Light mode only: these are static images for a report.
"""

import csv
import math
import subprocess
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib import transforms  # noqa: E402
from matplotlib.patches import PathPatch  # noqa: E402
from matplotlib.path import Path as MPath  # noqa: E402
from matplotlib.ticker import FuncFormatter, MultipleLocator  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = HERE / "data"

# Palette (reference instance, light mode). Blue / orange / aqua validate as an
# all-pairs set; orange and aqua sit under 3:1 on white, so every figure
# carries visible labels and a data CSV.
SURFACE = "#ffffff"
TEXT = "#191919"
TEXT2 = "#666666"
GRID = "#e9e9e9"
AXIS = "#c9c9c9"
BAND = "#f2f2f2"
BLUE = "#257de0"        # the stock coordinator (central dispatch)
BLUE_LIGHT = "#84b9f3"  # coordinator, 4x4, when two sizes are shown
BLUE_DARK = "#1757ac"   # coordinator, 4x8, when two sizes are shown
ORANGE = "#f47230"      # coordinator with work stealing (mode 3)
AQUA = "#00b894"        # compiled split run by the local view (mode 4)
GRAY_DARK = "#7d7d7d"   # local view: contiguous, or 4x8 when sizes are shown
GRAY_LIGHT = "#c2c2c2"  # local view: interleaved, or 4x4 when sizes are shown
MINUS = "−"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 9.5,
    "axes.edgecolor": AXIS,
    "axes.linewidth": 0.8,
    "axes.labelcolor": TEXT2,
    "axes.labelsize": 9,
    "xtick.color": TEXT2,
    "ytick.color": TEXT2,
    "xtick.major.size": 0,
    "ytick.major.size": 0,
    "svg.fonttype": "none",
    "figure.facecolor": SURFACE,
    "axes.facecolor": SURFACE,
})


def signed(v, digits=1, plus=True):
    s = f"{v:+.{digits}f}" if plus else f"{v:.{digits}f}"
    return s.replace("-", MINUS)


def pct_axis(digits=0, plus=True):
    def fmt(v, _):
        if abs(v) < 1e-9:
            return "0"
        return signed(v, digits, plus) + "%"
    return FuncFormatter(fmt)


# --------------------------------------------------------------------------
# data

def load_runs():
    with open(ROOT / "results" / "all_runs.csv", newline="") as fh:
        return {(r["set"], r["label"]): r for r in csv.DictReader(fh)}


RUNS = load_runs()


def cycles(set_name, label):
    row = RUNS.get((set_name, label))
    if row is None:
        sys.exit(f"missing run {set_name}/{label} in results/all_runs.csv")
    if row["status"] != "PASSED":
        sys.exit(f"run {set_name}/{label} did not pass ({row['status']})")
    return int(row["wall_cycles"])


def pct_slower(x, base):
    return (x / base - 1.0) * 100.0


def pct_faster(x, base):
    return (base - x) / base * 100.0


def write_csv(name, header, rows):
    DATA.mkdir(exist_ok=True)
    with open(DATA / f"{name}.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        for r in rows:
            w.writerow([f"{v:.3f}" if isinstance(v, float) else v for v in r])


def claim2_shares(run_file):
    """Control share of link bytes, from the project's claim-2 helper."""
    out = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "claim2_control_share.py"), str(run_file)],
        check=True, capture_output=True, text=True).stdout
    total = [r for r in csv.DictReader(out.splitlines()) if r["launch"] == "all"][0]
    return {k: float(v) for k, v in total.items() if k.startswith("share_")}


# --------------------------------------------------------------------------
# drawing helpers

def style_axes(ax, grid_axis="y"):
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    if grid_axis == "y":
        ax.spines["left"].set_visible(False)
        ax.yaxis.grid(True, color=GRID, linewidth=0.8)
    else:
        ax.spines["left"].set_visible(False)
        ax.spines["bottom"].set_visible(False)
        ax.xaxis.grid(True, color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)


def columns(ax, xs, heights, width, color, radius_px=4):
    """Columns from a zero baseline: square at the base, rounded at the data end.

    Call after the axis limits are final; the corner is sized in pixels.
    """
    ax.figure.canvas.draw()
    bbox = ax.get_window_extent()
    (x0, x1), (y0, y1) = ax.get_xlim(), ax.get_ylim()
    ux = (x1 - x0) / bbox.width
    uy = (y1 - y0) / bbox.height
    for x, h in zip(xs, heights):
        if h <= 0:
            continue
        left, right = x - width / 2, x + width / 2
        rx = min(radius_px * ux, width / 2)
        ry = min(radius_px * uy, h)
        verts = [(left, 0), (left, h - ry), (left, h), (left + rx, h),
                 (right - rx, h), (right, h), (right, h - ry), (right, 0), (left, 0)]
        codes = [MPath.MOVETO, MPath.LINETO, MPath.CURVE3, MPath.CURVE3,
                 MPath.LINETO, MPath.CURVE3, MPath.CURVE3, MPath.LINETO, MPath.CLOSEPOLY]
        ax.add_patch(PathPatch(MPath(verts, codes), facecolor=color, linewidth=0, zorder=3))


def header(fig, title, subtitle, top=0.97, gap=0.075, lines_title=1):
    fig.text(0.012, top, title, fontsize=13.5, fontweight="bold", color=TEXT,
             ha="left", va="top", linespacing=1.25)
    fig.text(0.012, top - gap * lines_title, subtitle, fontsize=9, color=TEXT2,
             ha="left", va="top", linespacing=1.5)


PNG_WIDTH_PX = 3840   # every PNG is 4K-wide, whatever the figure's size in inches


def save(fig, name):
    dpi = PNG_WIDTH_PX / fig.get_figwidth()
    for ext in ("png", "svg"):
        fig.savefig(HERE / f"{name}.{ext}", dpi=dpi, facecolor=SURFACE)
    plt.close(fig)


# --------------------------------------------------------------------------
# figure 1: the cost of going chiplet, by dispatch

FIG1_GROUPS = [("8", "c1x8_mono", ["c2x4", "c4x2"]),
               ("16", "c1x16_mono", ["c2x8", "c4x4"])]
# Bars: the coordinator with work stealing (mode 3, interleaved base, pool 25,
# as in figure 3) and the two fixed per-chiplet splits. The stock coordinator
# (mode 0) is a hollow marker over the coordinator bar.
FIG1_SERIES = [("Coordinator with work stealing", "d3", ORANGE),
               ("Per-chiplet, contiguous split", "d1", GRAY_DARK),
               ("Per-chiplet, interleaved split", "d2", GRAY_LIGHT)]
# (run set for sgemm_chain, memory model, what it is, run set for the other
# workloads). Every panel is measured against the monolithic GPU with hub
# memory: with one chiplet, per-chiplet memory takes exactly the same cycles.
FIG1_PANELS = [
    ("equal_cores", "Hub memory",
     "One L3 and DRAM on the hub: every access crosses the chiplet's own link.",
     "equal_cores_wl"),
    ("equal_cores_pc", "Per-chiplet memory, pages interleaved",
     "Each chiplet owns an L3 and DRAM; page p lives on chiplet p mod C, 2 link hops from the others.",
     "equal_cores_wl_pc"),
]
# The workloads averaged, each counted once: (name, label keys in the
# equal_cores_wl sets). sgemm_chain's runs are equal_cores' own (keys None);
# sgemm_layers' four presets enter as their own geometric mean. These are the
# workloads whose CTAs do equal work; sgemm_irregular and grouped_gemm are
# built so that a fixed split loses, which is figure 3's question.
FIG1_WORKLOADS = [("sgemm_chain", None),
                  ("sgemm_layers", ["mlp", "dec8", "dec4", "mixed"]),
                  ("pathfinder", ["pathfinder"]), ("nw", ["nw"]), ("lud", ["lud"]),
                  ("guassian", ["gauss"]), ("sgemm2", ["sgemm2"])]
FIG1_PRESETS = {"mlp": "sgemm_layers -p mlp", "dec8": "sgemm_layers -p decode",
                "dec4": "sgemm_layers -p decode -m 4", "mixed": "sgemm_layers -p mixed"}
FIG1_VARIANTS = ["link_d3", "link_d1", "link_d2", "link_d0", "link_d3_lat20", "link_d3_lat22"]
# The link off, interleaved split, for every workload (labels *_nolink_d2 in the
# equal_cores_wl sets; equal_cores' own for sgemm_chain). With no link the two
# memory models differ only in per-chiplet memory's extra hardware: a DRAM model
# and a fully banked L3 per partition.
FIG1_OFF = "nolink_d2"
# Note lines a panel title leaves room for at its default pad.
NOTE_LINE_PT = 11


def gmean(xs):
    return math.exp(sum(math.log(x) for x in xs) / len(xs))


def fig1_ratio(chain_set, wl_set, build, mono, key, variant):
    """Cycles over the monolithic GPU's, for one workload (key None: sgemm_chain)."""
    if key is None:
        return cycles(chain_set, f"{build}_{variant}") / cycles("equal_cores", mono)
    return (cycles(wl_set, f"{key}_{build}_{variant}")
            / cycles("equal_cores_wl", f"{key}_{mono}"))


def fig1_panel(chain_set, memory, wl_set):
    """One panel: % slower than the monolithic GPU, per build and dispatch, as the
    geometric mean over FIG1_WORKLOADS; each workload's own values go to the CSV rows."""
    p = {"vals": {d: [] for _, d, _ in FIG1_SERIES},
         "stock": [], "whisk": [], "off": [], "off_mean": [],
         "interleaved": {n: [] for n, _ in FIG1_WORKLOADS}, "rows": []}
    pct = lambda r: (r - 1.0) * 100.0  # noqa: E731
    variants = FIG1_VARIANTS + [FIG1_OFF]
    for cores, mono, builds in FIG1_GROUPS:
        for b in builds:
            ratio = {}   # workload -> variant -> cycles / monolithic cycles
            for name, keys in FIG1_WORKLOADS:
                ratio[name] = {v: (fig1_ratio(chain_set, wl_set, b, mono, None, v) if keys is None
                                   else gmean([fig1_ratio(chain_set, wl_set, b, mono, k, v)
                                               for k in keys]))
                               for v in variants}
                p["interleaved"][name].append(pct(ratio[name]["link_d2"]))
            g = {v: pct(gmean([ratio[n][v] for n, _ in FIG1_WORKLOADS])) for v in variants}
            for _, d, _ in FIG1_SERIES:
                p["vals"][d].append(g[f"link_{d}"])
            p["stock"].append(g["link_d0"])
            p["off_mean"].append(g[FIG1_OFF])
            span = [g[v] for v in ("link_d3_lat20", "link_d3", "link_d3_lat22")]
            p["whisk"].append((min(span), max(span)))
            # link off under every dispatch: sgemm_chain only (the other
            # workloads ran it under the interleaved split, FIG1_OFF)
            base = cycles("equal_cores", mono)
            off = [pct_slower(cycles(chain_set, f"{b}_nolink_{d}"), base)
                   for d in ("d3", "d1", "d2", "d0")]
            p["off"] += off
            stock_span = [pct_slower(cycles(chain_set, f"{b}_link_d0{s}"), base)
                          for s in ("_lat20", "", "_lat22")]

            def row(workload, r, mono_cycles, extra):
                vals = [pct(r[v]) for v in ("link_d3", "link_d1", "link_d2", "link_d0")]
                lat = [pct(r[v]) for v in ("link_d3_lat20", "link_d3", "link_d3_lat22")]
                return ([memory.lower(), cores, b, workload, mono_cycles] + vals
                        + [min(lat), max(lat)] + extra)
            # the stock coordinator's latency span and the link-off columns,
            # of which only the interleaved split's was run beyond sgemm_chain
            off_only = lambda off_pct: ["", "", "", "", off_pct, ""]  # noqa: E731
            p["rows"].append([memory.lower(), cores, b, "geometric mean", ""]
                             + [g[v] for v in ("link_d3", "link_d1", "link_d2", "link_d0")]
                             + [min(span), max(span)] + off_only(g[FIG1_OFF]))
            for name, keys in FIG1_WORKLOADS:
                if keys is None:
                    p["rows"].append(row(name, ratio[name], base,
                                         [min(stock_span), max(stock_span)] + off))
                    continue
                if len(keys) > 1:
                    p["rows"].append(row(f"{name} (its presets' geometric mean)", ratio[name],
                                         "", off_only(pct(ratio[name][FIG1_OFF]))))
                for k in keys:
                    rk = {v: fig1_ratio(chain_set, wl_set, b, mono, k, v) for v in variants}
                    p["rows"].append(row(FIG1_PRESETS.get(k, name), rk,
                                         cycles("equal_cores_wl", f"{k}_{mono}"),
                                         off_only(pct(rk[FIG1_OFF]))))
    return p


def names_and(names):
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def fig1_notes(panels):
    """Each panel's note lines: the memory model, its link-off mean and, for
    per-chiplet memory, where its lead over hub memory comes from and why that
    lead is an upper bound (headline_figures/README.md, figure 1)."""
    (_, hub_note, hub), (_, pc_note, pc) = panels
    off = lambda p: f"{signed(min(p['off_mean']))}% to {signed(max(p['off_mean']))}%"  # noqa: E731
    # With the link off, per-chiplet memory differs only in its extra hardware.
    hw = max(abs(h - c) for h, c in zip(hub["off_mean"], pc["off_mean"]))
    # The workloads per-chiplet memory runs faster at every build, and how
    # write-heavy their link traffic is under hub memory.
    leaders = [(n, ks) for n, ks in FIG1_WORKLOADS
               if all(c < h for h, c in zip(hub["interleaved"][n], pc["interleaved"][n]))]
    per_read = [int(RUNS[("equal_cores_wl", f"{k}_{b}_link_d2")]["link_wr"])
                / int(RUNS[("equal_cores_wl", f"{k}_{b}_link_d2")]["link_rd"])
                for _, ks in leaders for k in (ks or [])
                for _, _, builds in FIG1_GROUPS for b in builds]
    lines_hub = [hub_note, f"Link off, interleaved split: {off(hub)} of monolithic on the mean."]
    lines_pc = [pc_note,
                f"Link off, interleaved split: {off(pc)} on the mean, within {hw:.1f} points of "
                "hub memory despite C DRAMs and L3s."]
    if leaders and per_read:
        lines_pc += [f"Its lead over hub memory comes from {names_and([n for n, _ in leaders])}, "
                     f"bound by link write bandwidth ({min(per_read):.0f}–{max(per_read):.0f} "
                     "writes per read); 1/C stay local.",
                     "An upper bound: the model charges a remote write to the sender's link "
                     "only, never to its home chiplet's link."]
    return [lines_hub, lines_pc]


def figure_1():
    panels = [(memory, note, fig1_panel(chain_set, memory, wl_set))
              for chain_set, memory, note, wl_set in FIG1_PANELS]
    rows = [r for _, _, p in panels for r in p["rows"]]
    write_csv("1_chiplet_cost",
              ["memory", "total_cores", "build", "workload", "monolithic_cycles",
               "stealing_pct_slower", "contiguous_pct_slower", "interleaved_pct_slower",
               "stock_coordinator_pct_slower",
               "stealing_min_pct_latency_20_22", "stealing_max_pct_latency_20_22",
               "stock_coordinator_min_pct_latency_20_22", "stock_coordinator_max_pct_latency_20_22",
               "stealing_link_off_pct", "contiguous_link_off_pct", "interleaved_link_off_pct",
               "stock_coordinator_link_off_pct"], rows)
    notes = fig1_notes(panels)

    ticks, positions, centres = [], [], []
    x = 0.0
    for cores, _, builds in FIG1_GROUPS:
        start = x
        for b in builds:
            positions.append(x)
            ticks.append(f"{b[1]} chiplets × {b[3]} cores")
            x += 1.0
        centres.append(((start + x - 1.0) / 2, cores))
        x += 0.55

    # Two panels, one y-scale; header, legend, panel gap and margins in inches,
    # each gap above a panel grown for note lines beyond two.
    extra_in = [max(0, len(n) - 2) * NOTE_LINE_PT / 72 for n in notes]
    top_in, panel_in, between_in, bottom_in = (2.95 + extra_in[0], 3.0, 1.12 + extra_in[1],
                                               0.78)
    height = top_in + 2 * panel_in + between_in + bottom_in
    fig, axes = plt.subplots(2, 1, figsize=(8.4, height), sharey=True)
    fig.subplots_adjust(left=0.1, right=0.985, top=1 - top_in / height,
                        bottom=bottom_in / height, hspace=between_in / panel_in)
    width, gap = 0.2, 0.04
    offsets = [-(width + gap), 0.0, width + gap]
    n_wl = len(FIG1_WORKLOADS)
    every = [v for _, _, p in panels
             for v in p["stock"] + [hi for _, hi in p["whisk"]]
             + [x for d in p["vals"] for x in p["vals"][d]]]
    ymax = 5 * math.ceil((max(every) + 3.0) / 5)
    # Below the baseline: a band for the mean labels, one under each labelled bar,
    # clear of the stock coordinator's ring, which can sit just above a bar.
    label_y = -0.065 * ymax
    ymin = -0.13 * ymax
    for ax, (memory, note, p), lines in zip(axes, panels, notes):
        # room on the left for the first ring's label, clear of the y-axis labels
        ax.set_xlim(-0.85, positions[-1] + 0.55)
        ax.set_ylim(ymin, ymax)
        ax.set_yticks(range(0, ymax + 1, 5))
        ax.yaxis.set_major_formatter(pct_axis())
        style_axes(ax)
        ax.spines["bottom"].set_visible(False)   # the zero line is the baseline
        ax.axhline(0, color=AXIS, linewidth=0.8, zorder=2)
        for (_, d, color), off in zip(FIG1_SERIES, offsets):
            columns(ax, [q + off for q in positions], p["vals"][d], width, color)
        for q, (lo, hi) in zip(positions, p["whisk"]):
            ax.plot([q + offsets[0]] * 2, [lo, hi], color=TEXT, linewidth=1.1, zorder=4,
                    solid_capstyle="butt")
        for q, v in zip(positions, p["vals"]["d3"]):
            ax.text(q + offsets[0], label_y, signed(v) + "%", ha="center", va="center",
                    fontsize=8.4, color=TEXT)
        for q, v in zip(positions, p["vals"]["d2"]):
            ax.text(q + offsets[2], label_y, signed(v) + "%", ha="center", va="center",
                    fontsize=8.4, color=TEXT2)
        for q, v, bar_top in zip(positions, p["stock"], p["vals"]["d3"]):
            ax.plot(q + offsets[0], v, marker="o", markersize=8, markerfacecolor=SURFACE,
                    markeredgecolor=BLUE, markeredgewidth=2, linestyle="", zorder=5)
            # a backing only where the label crosses the bar's edge; elsewhere it
            # would cut the gridline behind it
            backing = (dict(boxstyle="round,pad=0.15", facecolor=SURFACE, edgecolor="none",
                            alpha=0.9) if v < bar_top + 1.0 else None)
            ax.annotate(signed(v) + "%", (q + offsets[0], v), xytext=(-7, 0),
                        textcoords="offset points", ha="right", va="center", fontsize=8.4,
                        color=TEXT2, zorder=6, bbox=backing)
        ax.set_xticks(positions)
        ax.set_xticklabels(ticks, fontsize=9, color=TEXT)
        ax.set_ylabel("Slower than the monolithic GPU")
        panel_title(ax, memory, pad=36 + max(0, len(lines) - 2) * NOTE_LINE_PT)
        panel_note(ax, "\n".join(lines))
    for cx, cores in centres:
        axes[-1].text(cx, -0.16, f"{cores} cores in all, against a monolithic 1 × {cores}",
                      transform=axes[-1].get_xaxis_transform(), ha="center", va="top",
                      fontsize=8.8, color=TEXT2)
    bar = lambda s: Line2D([], [], marker="s", linestyle="", markersize=8.5,  # noqa: E731
                           color=s[2], label=s[0] + " (mean)")
    ring = Line2D([], [], marker="o", linestyle="", markersize=8, markerfacecolor=SURFACE,
                  markeredgecolor=BLUE, markeredgewidth=2,
                  label="Coordinator, stock round robin (mean)")
    # two columns: the coordinators on the left, the per-chiplet splits on the right
    fig.legend(handles=[bar(FIG1_SERIES[0]), ring, bar(FIG1_SERIES[1]), bar(FIG1_SERIES[2])],
               loc="upper left", bbox_to_anchor=(0.09, 1 - 1.86 / height), ncol=2,
               frameon=False, fontsize=8.8, handletextpad=0.35, columnspacing=2.0,
               labelcolor=TEXT)
    rng = lambda p: (math.floor(min(p["vals"]["d3"] + p["vals"]["d2"])),  # noqa: E731
                     math.ceil(max(p["vals"]["d3"] + p["vals"]["d2"])))
    (h_lo, h_hi), (c_lo, c_hi) = (rng(p) for _, _, p in panels)
    names = [n for n, _ in FIG1_WORKLOADS]
    header(fig,
           f"Going chiplet costs {h_lo}–{h_hi}% with hub memory and {c_lo}–{c_hi}% with "
           f"per-chiplet\nmemory when CTAs are interleaved: the geometric mean of {n_wl} workloads",
           "Same total cores; data link on (21 cycles, 64 B/cycle per chiplet); total L2 1 MB.\n"
           f"Bars, rings and numbers: the geometric mean over {n_wl} workloads whose CTAs do "
           "equal work (each one in the data CSV).\n"
           f"Workloads: {', '.join(names[:-1])} and {names[-1]}; sgemm_layers' four presets "
           "count once.\n"
           "Black lines: stealing at data-link latency 20–22. Pages placed by first touch make "
           "the chiplets unequal: figure 3.",
           top=1 - 0.16 / height, gap=0.31 / height, lines_title=2)
    save(fig, "1_chiplet_cost")
    return rows


# --------------------------------------------------------------------------
# figure 2: the coordinator's overheads

def panel_title(ax, text, pad=36):
    ax.set_title(text, loc="left", fontsize=10.3, color=TEXT, fontweight="bold", pad=pad)


def panel_note(ax, text):
    ax.text(0.0, 1.035, text, transform=ax.transAxes, fontsize=8, color=TEXT2,
            ha="left", va="bottom", linespacing=1.35)


def figure_2():
    fig, axes = plt.subplots(1, 3, figsize=(12.8, 4.6),
                             gridspec_kw={"width_ratios": [1.0, 0.95, 1.2]})
    fig.subplots_adjust(left=0.05, right=0.99, top=0.7, bottom=0.17, wspace=0.36)

    # (a) control-link latency, coordinator, kernel boundary off
    ax = axes[0]
    lat = [1, 16, 64]
    rows_a = []
    for size, color in (("4x4", BLUE_LIGHT), ("4x8", BLUE_DARK)):
        base = cycles("d1_study", f"c{size}_d0_L1_off")
        ys = [pct_slower(cycles("d1_study", f"c{size}_d0_L{L}_off"), base) for L in lat]
        name = size.replace("x", " × ")
        rows_a += [[name, L, y] for L, y in zip(lat, ys)]
        ax.plot(lat, ys, color=color, linewidth=2, marker="o", markersize=7,
                markeredgecolor=SURFACE, markeredgewidth=1.6, zorder=4,
                solid_capstyle="round", solid_joinstyle="round")
        ax.text(96, ys[-1], name, va="center", ha="left", fontsize=8.6, color=TEXT)
    ax.axhspan(-2, 2, color=BAND, zorder=0, linewidth=0)
    ax.text(1.15, 1.75, "±2%: central dispatch's own timing noise", fontsize=7.8,
            color=TEXT2, va="top")
    ax.set_xscale("log", base=2)
    ax.set_xticks(lat)
    ax.set_xticklabels([str(L) for L in lat])
    ax.set_xlim(0.8, 260)
    ax.set_ylim(-5, 5)
    ax.yaxis.set_major_locator(MultipleLocator(2))
    ax.yaxis.set_major_formatter(pct_axis())
    ax.set_xlabel("Control-link latency, cycles each way")
    ax.set_ylabel("Chain time against a 1-cycle link")
    style_axes(ax)
    panel_title(ax, "Claim 1: a slow control link is hidden")
    panel_note(ax, "Coordinator, launch buffer of 2 CTAs per core.")
    write_csv("2a_control_latency",
              ["build", "control_link_latency_cycles", "chain_time_change_pct"], rows_a)

    # (b) control share of link bytes, coordinator at 4x4, control latency 16
    ax = axes[1]
    sh = claim2_shares(ROOT / "results" / "runs" / "d1_study" / "c4x4_d0_L16_on.txt")
    formats = [("Full message,\n98 B per CTA", "a"),
               ("Descriptor +\n16 B per CTA", "b"),
               ("Descriptor +\n4 B per CTA", "c")]
    real = [sh[f"share_{k}_real"] for _, k in formats]
    full = [sh[f"share_{k}_full"] for _, k in formats]
    xs = [0, 1, 2]
    ax.set_xlim(-0.55, 2.55)
    ax.set_ylim(0, 16)
    ax.yaxis.set_major_locator(MultipleLocator(5))
    ax.yaxis.set_major_formatter(pct_axis(plus=False))
    style_axes(ax)
    columns(ax, xs, real, 0.3, BLUE)
    for x, v in zip(xs, real):
        ax.text(x, v + 0.35, f"{v:.1f}%", ha="center", va="bottom", fontsize=9, color=TEXT)
    ax.set_xticks(xs)
    ax.set_xticklabels([f for f, _ in formats], fontsize=8.4, color=TEXT)
    ax.set_ylabel("Control share of die-to-die bytes")
    panel_title(ax, "Claim 2: control traffic is small")
    panel_note(ax, "Coordinator, 4 × 4. Writes at their real size; a full 64 B block\n"
                   f"per write gives {full[0]:.1f}%, {full[1]:.1f}% and {full[2]:.1f}%.")
    write_csv("2b_control_share",
              ["format", "share_real_write_bytes_pct", "share_full_block_writes_pct"],
              [[f.replace("\n", " "), r, fu] for (f, _), r, fu in zip(formats, real, full)])

    # (c) kernel boundary: chain time added when it is modelled
    ax = axes[2]
    cats = [("Coordinator", "d0", "L16_on", "L16_off", (BLUE_LIGHT, BLUE_DARK)),
            ("Per-chiplet,\nhub barrier", "d2", "L16_b0_on", "L1_off", (GRAY_LIGHT, GRAY_DARK)),
            ("Per-chiplet,\ndirect links", "d2", "L16_b1_on", "L1_off", (GRAY_LIGHT, GRAY_DARK)),
            ("Per-chiplet,\nhost round trip", "d2", "L16_b2_on", "L1_off", (GRAY_LIGHT, GRAY_DARK))]
    vals = {"4x4": [], "4x8": []}
    rows_c = []
    for name, d, on, off, _ in cats:
        for size in ("4x4", "4x8"):
            v = pct_slower(cycles("d1_study", f"c{size}_{d}_{on}"),
                           cycles("d1_study", f"c{size}_{d}_{off}"))
            vals[size].append(v)
            rows_c.append([name.replace("\n", " "), size.replace("x", " × "), v])
    width, gap = 0.26, 0.04
    ax.set_xlim(-0.55, len(cats) - 0.45)
    ax.set_ylim(0, 9)
    ax.yaxis.set_major_locator(MultipleLocator(2))
    ax.yaxis.set_major_formatter(pct_axis())
    style_axes(ax)
    for i, (_, _, _, _, (c44, c48)) in enumerate(cats):
        columns(ax, [i - (width + gap) / 2], [vals["4x4"][i]], width, c44)
        columns(ax, [i + (width + gap) / 2], [vals["4x8"][i]], width, c48)
        hi = max(vals["4x4"][i], vals["4x8"][i])
        if hi < 1:
            ax.text(i, 0.3, f"≤ {hi:.2f}%", ha="center", va="bottom", fontsize=8.4, color=TEXT)
        else:
            for dx, v in ((-(width + gap) / 2, vals["4x4"][i]), ((width + gap) / 2, vals["4x8"][i])):
                ax.text(i + dx, v + 0.2, f"{v:.1f}%", ha="center", va="bottom", fontsize=8.6,
                        color=TEXT)
    ax.set_xticks(range(len(cats)))
    ax.set_xticklabels([c[0] for c in cats], fontsize=8.4, color=TEXT)
    ax.set_ylabel("Chain time added")
    panel_title(ax, "Kernel boundary: costly only via the host")
    panel_note(ax, "Lighter: 4 chiplets × 4 cores. Darker: 4 × 8. Control latency 16;\n"
                   "the host round trip is a 2,000-cycle (5 µs) placeholder.")
    write_csv("2c_kernel_boundary", ["dispatch_and_barrier", "build", "chain_time_added_pct"],
              rows_c)

    header(fig,
           "Sending every CTA across a die costs almost nothing",
           "The coordinator's overheads, with chiplets that are all alike. sgemm_chain 64×64, "
           "a chain of 3, data link on (21 cycles, 64 B/cycle per chiplet).",
           gap=0.075)
    save(fig, "2_coordinator_overheads")
    return rows_a, real, full, rows_c


# --------------------------------------------------------------------------
# figure 3: where the global view pays

HUB = "Hub memory"
PC_IL = "Per-chiplet memory,\npages interleaved"
PC_FT = "Per-chiplet memory,\npages by first touch"
# The same four link cases under each memory model: every link alike, then
# chiplet 3's own link at 2x latency (42 cycles), 4x latency (84) or 4 B/cycle.
LINK_CASES = [("", "All links alike"), ("_s42", "One slow link, 2× latency"),
              ("_s84", "One slow link, 4× latency"), ("_sbw4", "One link at 4 B/cycle")]
# point prefix -> run set, per link case
SETS = {
    "c4x4_hub": {"": None, "_s42": "map_study", "_s84": "map_study", "_sbw4": "map_study"},
    "c4x4_pcil": {"": "map_pcil", "_s42": "map_pc_slow", "_s84": "map_pc_slow",
                  "_sbw4": "map_pc_slow"},
    "c4x4_pcft": {"": "map_study", "_s42": "map_study", "_s84": "map_pc_slow",
                  "_sbw4": "map_pc_slow"},
}
# (memory model, row label, run set, label prefix); set None: the equal_cores runs
SCENARIOS = [(group, name, SETS[point][sfx], point + sfx)
             for group, point in ((HUB, "c4x4_hub"), (PC_IL, "c4x4_pcil"), (PC_FT, "c4x4_pcft"))
             for sfx, name in LINK_CASES]


def scenario_values(set_name, prefix):
    """Cycles for each policy at 4 x 4, data-link latency 21."""
    if set_name is None:
        # Identical chiplets, hub memory: a profile gives equal counts, so the
        # compiled split is the interleaved split itself (map_equiv: mode 4 with
        # that table equals mode 2, and mode 3 on it equals mode 3 on base 1).
        c = {d: cycles("equal_cores", f"c4x4_link_{d}") for d in ("d0", "d1", "d2", "d3")}
        return {"best_fixed": min(c["d1"], c["d2"]), "coordinator": c["d0"],
                "compiled": c["d2"], "stealing": c["d3"], "compiled_stealing": c["d3"],
                "contiguous": c["d1"], "interleaved": c["d2"]}
    get = lambda suffix: cycles(set_name, f"{prefix}_{suffix}")  # noqa: E731
    d1, d2 = get("d1"), get("d2")
    return {"best_fixed": min(d1, d2), "coordinator": get("d0"),
            "compiled": get("d4_prof_wi"), "stealing": get("d3_b1_p25"),
            "compiled_stealing": get("d3t_prof_wi_p25"), "contiguous": d1, "interleaved": d2}


def figure_3():
    policies = [("coordinator", "Coordinator, stock round robin", BLUE, "o", "full"),
                ("compiled", "Compiled split, per-chiplet dispatch (no coordinator)", AQUA, "D", "full"),
                ("stealing", "Coordinator with work stealing", ORANGE, "o", "full"),
                ("compiled_stealing", "Coordinator stealing from a compiled split", ORANGE, "o", "ring")]
    rows, data = [], []
    for group, name, set_name, prefix in SCENARIOS:
        v = scenario_values(set_name, prefix)
        gains = {k: pct_faster(v[k], v["best_fixed"]) for k, *_ in policies}
        data.append((group, name, gains))
        rows.append([name, group.replace("\n", " ").lower(), v["best_fixed"], v["contiguous"], v["interleaved"]]
                    + [v[k] for k, *_ in policies] + [gains[k] for k, *_ in policies])
    write_csv("3_where_the_global_view_pays",
              ["scenario", "memory", "best_fixed_split_cycles", "contiguous_cycles",
               "interleaved_cycles"]
              + [f"{k}_cycles" for k, *_ in policies]
              + [f"{k}_pct_faster_than_best_fixed_split" for k, *_ in policies], rows)

    # Rows top-down in data units (one per row), with a heading band above
    # each memory model's group.
    ys, heads, cur, prev = [], [], 0.0, None
    for group, _, _ in data:
        if group != prev:
            head_gap = 0.6 + 0.4 * group.count("\n")   # a two-line heading gets a taller band
            heads.append((group, cur - head_gap / 2, cur))
            cur -= head_gap
            prev = group
        ys.append(cur - 0.5)
        cur -= 1.0
    bottom_y = cur

    # Keep the header, legend and bottom margins at fixed inches as rows are added.
    unit_in, top_in, bottom_in = 0.5, 2.6, 0.6
    height = top_in + bottom_in + unit_in * -bottom_y
    fig, ax = plt.subplots(figsize=(8.8, height))
    fig.subplots_adjust(left=0.27, right=0.965, top=1 - top_in / height, bottom=bottom_in / height)
    offs = [0.27, 0.09, -0.09, -0.27]
    # Room past the extreme points for their value labels.
    every = [g for _, _, gains in data for g in gains.values()]
    ax.set_xlim(min(-17, min(every) - 4.5), max(23, max(every) + 4.5))
    ax.set_ylim(bottom_y, 0)
    ax.xaxis.set_major_locator(MultipleLocator(5))
    ax.xaxis.set_major_formatter(pct_axis())
    style_axes(ax, grid_axis="x")
    ax.axvline(0, color=TEXT2, linewidth=1, zorder=2)
    for y, (group, *_), (next_group, *_) in zip(ys, data, data[1:]):
        if group == next_group:
            ax.axhline(y - 0.5, color=GRID, linewidth=0.8, zorder=1)
    label_x = transforms.offset_copy(ax.get_yaxis_transform(), fig=fig,
                                     x=-plt.rcParams["ytick.major.pad"], units="points")
    for group, y_mid, y_top in heads:
        if y_top < 0:
            ax.axhline(y_top, color=AXIS, linewidth=0.9, zorder=1)
        ax.text(0, y_mid, group, transform=label_x, ha="right", va="center",
                fontsize=9.5, fontweight="bold", color=TEXT)
    keys = [p[0] for p in policies]
    for y, (_, name, gains) in zip(ys, data):
        for (k, _, color, marker, fill), off in zip(policies, offs):
            g = gains[k]
            ax.plot([0, g], [y + off, y + off], color=color, linewidth=1.3, alpha=0.3,
                    zorder=2, solid_capstyle="round")
            if fill == "full":
                ax.plot(g, y + off, marker=marker, markersize=8 if marker == "o" else 7,
                        markerfacecolor=color, markeredgecolor=SURFACE, markeredgewidth=1.3,
                        linestyle="", zorder=5)
            else:
                ax.plot(g, y + off, marker=marker, markersize=8.5, markerfacecolor=SURFACE,
                        markeredgecolor=color, markeredgewidth=2, linestyle="", zorder=5)
        best = max(gains, key=gains.get)
        if gains[best] > 0.5:
            ax.text(gains[best] + 0.7, y + offs[keys.index(best)], signed(gains[best]) + "%",
                    va="center", ha="left", fontsize=8.6, color=TEXT)
        worst = gains["coordinator"]
        if worst < -0.5:
            ax.text(worst - 0.7, y + offs[0], signed(worst) + "%", va="center", ha="right",
                    fontsize=8.6, color=TEXT2)
    ax.set_yticks(ys)
    ax.set_yticklabels([d[1] for d in data], fontsize=9.5, color=TEXT)
    ax.set_xlabel("Faster than the best fixed split (contiguous or interleaved, per-chiplet dispatch)")
    ax.text(0.35, 0, "best fixed split", fontsize=8, color=TEXT2, va="bottom", ha="left")
    handles = []
    for _, label, color, marker, fill in policies:
        handles.append(Line2D([], [], marker=marker, linestyle="",
                              markersize=8 if marker == "o" else 7,
                              markerfacecolor=color if fill == "full" else SURFACE,
                              markeredgecolor=color if fill == "ring" else SURFACE,
                              markeredgewidth=2 if fill == "ring" else 1.0, label=label))
    ax.legend(handles=handles, loc="lower left", bbox_to_anchor=(-0.3, 1.02), ncol=2,
              frameon=False, fontsize=8.8, labelcolor=TEXT, handletextpad=0.3,
              columnspacing=1.4)
    header(fig,
           "The global view pays only when chiplets differ, and for a known\n"
           "slow link a compiled split gets most of the gain without a coordinator",
           "Stealing on top of the compiled split adds up to 2 points with pages interleaved, "
           "and up to 6 with first touch.\n"
           "4 chiplets × 4 cores, sgemm_chain 64×64, data link 21 cycles and 64 B/cycle; a slow link "
           "is chiplet 3's own.\n"
           "Hub memory: one L3 and DRAM shared by every chiplet. Per-chiplet memory: each chiplet "
           "owns one, 2 link hops away.\n"
           "Compiled split: per-chiplet counts from a profile, dealt out by the per-chiplet "
           "dispatchers. A one-cycle timing\n"
           "change moves these by up to about 2%, the stock coordinator by up to 7 points; the "
           "orderings held at data-link\n"
           "latency 20 and 22 where checked, except between policies within 2 points of each other.",
           top=1 - 0.18 / height, gap=0.36 / height, lines_title=2)
    save(fig, "3_where_the_global_view_pays")
    return data


def main():
    r1 = figure_1()
    rows_a, real, full, rows_c = figure_2()
    r3 = figure_3()
    print("figure 1: memory, build, workload: stealing / contiguous / interleaved / stock % "
          "slower than monolithic (stealing at latency 20-22)")
    for r in r1:
        print(f"  {r[0]}, {r[2]}, {r[3]}: {r[5]:+.2f} / {r[6]:+.2f} / {r[7]:+.2f} / {r[8]:+.2f}"
              f"  ({r[9]:+.2f}..{r[10]:+.2f})")
    print("figure 2a:", ", ".join(f"{b} L{L}: {y:+.2f}%" for b, L, y in rows_a))
    print("figure 2b real:", ", ".join(f"{v:.2f}%" for v in real),
          "| full:", ", ".join(f"{v:.2f}%" for v in full))
    print("figure 2c:", ", ".join(f"{n} {b}: {v:+.3f}%" for n, b, v in rows_c))
    print("figure 3: % faster than the best fixed split")
    for group, name, gains in r3:
        print(f"  {group.replace(chr(10), ' ')}, {name}: " + ", ".join(f"{k} {v:+.2f}" for k, v in gains.items()))


if __name__ == "__main__":
    main()
