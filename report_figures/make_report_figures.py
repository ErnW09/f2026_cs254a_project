#!/usr/bin/env python3
"""Paper figures for the report: four results figures at an ACM page's full width.

Redraws four figures in an academic-paper style: no titles, notes or
paragraphs (the captions in README.md carry that text), panel letters for the
captions to cite, and every figure exactly \\textwidth wide (acmart sigconf:
506 pt = 7.0 in), so it prints at 100% with 6.5-7.5 pt text.

  chiplet_cost      headline figure 1: both memory models on one x axis
  global_view       headline figure 3, turned so the link cases run along x
  latency_sweep     the packaging latency sweep: four panels in a row
  bandwidth_sweep   the packaging bandwidth sweep: four panels in a row

Nothing is recomputed. The values come from the data CSVs the original figures
write: headline_figures/data/{1_chiplet_cost,3_where_the_global_view_pays}.csv
and results/figures/data/packaging_{latency,bandwidth}_sweep.csv. The
technology constants (presets, plausible latencies, when a link cannot bind)
come from scripts/plot_packaging.py.

Writes <name>.pdf (vector, fonts embedded: use this in LaTeX) and <name>.png
(300 dpi preview) next to this script. Run it in the project image, which has
matplotlib, with the host's Liberation Sans mounted (else DejaVu Sans):

    docker run --rm -v "$PWD":/work -w /work \\
        -v /usr/share/fonts/truetype/liberation:/fonts:ro \\
        cs254a_project python3 report_figures/make_report_figures.py
"""
import argparse
import csv
import importlib.util
import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager, transforms  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402
from matplotlib.ticker import FuncFormatter, MultipleLocator, NullLocator  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
HEADLINE = ROOT / "headline_figures" / "data"
PACKAGING = ROOT / "results" / "figures" / "data"


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


PKG = _load("plot_packaging", ROOT / "scripts" / "plot_packaging.py")   # stdlib only at import

# ---------------------------------------------------------------- style

TEXT_W = 7.0                      # in: acmart sigconf \textwidth (506 pt)
TEXT, TEXT2 = "#191919", "#5f5f5f"
GRID, AXIS, BAND = "#e4e4e4", "#444444", "#efefef"
# The project's palette (headline_figures/make_figures.py), which is the
# dataviz reference palette's first slots: blue, orange, aqua.
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
GRAY_DARK, GRAY_LIGHT = "#7d7d7d", "#c2c2c2"
# Workloads: the reference palette's first seven slots in its fixed order
# (validated: worst adjacent CVD dE 11.8), with a marker each as the second
# encoding for print and colour-vision deficiency.
WORKLOADS = ["sgemm_chain", "sgemm_layers", "pathfinder", "nw", "lud", "guassian", "sgemm2"]
WL_COLOR = dict(zip(WORKLOADS, ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17",
                                "#6a4ce2"]))
WL_MARKER = dict(zip(WORKLOADS, ["o", "s", "^", "v", "D", "P", "X"]))
DISPLAY = {}                      # workload -> label, e.g. {"guassian": "gaussian"}
MEAN = "geometric mean"

FONT_DIRS = [os.environ.get("REPORT_FONT_DIR"), "/fonts", "/usr/share/fonts/truetype/liberation"]
FONT_FILES = ["LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf"]


def setup_style():
    family = "DejaVu Sans"
    for d in FONT_DIRS:
        if d and (Path(d) / FONT_FILES[0]).is_file():
            for f in FONT_FILES:
                if (Path(d) / f).is_file():
                    font_manager.fontManager.addfont(str(Path(d) / f))
            family = "Liberation Sans"
            break
    else:
        print("warning: Liberation Sans not found (mount it at /fonts); using DejaVu Sans, "
              "which is wider", file=sys.stderr)
    plt.rcParams.update({
        "font.family": family, "font.size": 7, "axes.labelsize": 7, "axes.titlesize": 7,
        "xtick.labelsize": 6.5, "ytick.labelsize": 6.5, "legend.fontsize": 7,
        "text.color": TEXT, "axes.labelcolor": TEXT, "axes.edgecolor": AXIS,
        "xtick.color": AXIS, "ytick.color": AXIS, "xtick.labelcolor": TEXT, "ytick.labelcolor": TEXT,
        "axes.linewidth": 0.6, "xtick.major.width": 0.6, "ytick.major.width": 0.6,
        "xtick.major.size": 2.5, "ytick.major.size": 2.5, "xtick.major.pad": 2.0,
        "ytick.major.pad": 2.0, "axes.labelpad": 3.0, "axes.titlepad": 4.0,
        "legend.frameon": False, "legend.handlelength": 1.6, "legend.handleheight": 0.8,
        "legend.handletextpad": 0.45, "legend.columnspacing": 1.3, "legend.borderaxespad": 0,
        "hatch.linewidth": 0.6, "axes.unicode_minus": True,
        "pdf.fonttype": 42, "ps.fonttype": 42, "svg.fonttype": "none",
    })
    return family


def style_axes(ax, grid="y"):
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    ax.grid(axis=grid, color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)


def number(v, signed=False):
    s = f"{v:+.0f}" if signed and v else f"{v:.0f}"
    return s.replace("-", "−")


def adjust(fig, left, right, top, bottom, wspace=None):
    """Margins and the gap between panels in inches, so they stay fixed."""
    w, h = fig.get_size_inches()
    kw = dict(left=left / w, right=1 - right / w, top=1 - top / h, bottom=bottom / h)
    if wspace is not None:
        n = len(fig.axes)
        kw["wspace"] = wspace / ((w - left - right - wspace * (n - 1)) / n)
    fig.subplots_adjust(**kw)


def below(ax, pts):
    """x in data units, y pts points below the axes."""
    return transforms.offset_copy(ax.get_xaxis_transform(), fig=ax.figure, y=-pts, units="points")


def header(ax, x0, x1, text, divider=None):
    """A panel heading over data x0..x1, and a rule left of the block."""
    ax.annotate(text, xy=((x0 + x1) / 2, 1), xycoords=("data", "axes fraction"), xytext=(0, 4),
                textcoords="offset points", ha="center", va="bottom", fontsize=7, fontweight="bold")
    if divider is not None:
        ax.plot([divider, divider], [0, 1.1], transform=ax.get_xaxis_transform(), color="#b5b5b5",
                linewidth=0.6, clip_on=False, zorder=1)


def legend(fig, handles, ncol):
    """One row above the panels, centred on them."""
    x0 = min(a.get_position().x0 for a in fig.axes)
    x1 = max(a.get_position().x1 for a in fig.axes)
    fig.legend(handles=handles, loc="upper center", ncol=ncol,
               bbox_to_anchor=((x0 + x1) / 2, 1 - 0.03 / fig.get_size_inches()[1]))


def check_inside(fig, name):
    """Fail if any text, legend or mark is drawn past the page's edge (it would
    be clipped in the PDF, whose size is fixed at the paper's width)."""
    fig.canvas.draw()
    tight = fig.get_tightbbox(fig.canvas.get_renderer())    # inches
    w, h = fig.get_size_inches()
    over = [f"{side} by {d:.3f} in" for side, d in
            (("left", -tight.x0), ("bottom", -tight.y0), ("right", tight.x1 - w), ("top", tight.y1 - h))
            if d > 0.005]
    if over:
        sys.exit(f"{name}: drawn past the page edge: {', '.join(over)}")


def save(fig, name, out):
    check_inside(fig, name)
    for ext, dpi in (("pdf", None), ("png", 300)):
        fig.savefig(out / f"{name}.{ext}", dpi=dpi, facecolor="white")
    w, h = fig.get_size_inches()
    print(f"wrote {out / name}.pdf and .png ({w:.2f} x {h:.2f} in)")
    plt.close(fig)


def read(path):
    with open(path, newline="") as fh:
        return list(csv.DictReader(fh))


def bars(ax, x, values, series, width):
    """One group of bars centred on x; series: (key, label, fill, hatch)."""
    offs = [(i - (len(series) - 1) / 2) * width for i in range(len(series))]
    for (key, _, fill, hatch), off in zip(series, offs):
        v = values[key]
        if hatch:
            ax.bar(x + off, v, width * 0.86, color="white", edgecolor=fill, hatch=hatch,
                   linewidth=0.6, zorder=3)
        else:
            ax.bar(x + off, v, width, color=fill, edgecolor="white", linewidth=0.4, zorder=3)
    return offs


def bar_handles(series):
    return [Patch(facecolor="white" if hatch else fill, edgecolor=fill if hatch else "none",
                  hatch=hatch, linewidth=0.6 if hatch else 0, label=label)
            for _, label, fill, hatch in series]


# ---------------------------------------------------------------- chiplet cost

F1_MEMS = [("hub memory", "(a) Hub memory"),
           ("per-chiplet memory, pages interleaved", "(b) Per-chiplet memory, pages interleaved")]
F1_BUILDS = [("c2x4", "2×4", 8), ("c4x2", "4×2", 8), ("c2x8", "2×8", 16), ("c4x4", "4×4", 16)]
F1_SERIES = [("stock_coordinator_pct_slower", "Coordinator, round robin", BLUE, None),
             ("stealing_pct_slower", "Coordinator, work stealing", ORANGE, None),
             ("contiguous_pct_slower", "Per-chiplet, contiguous split", GRAY_DARK, None),
             ("interleaved_pct_slower", "Per-chiplet, interleaved split", GRAY_LIGHT, None)]


def chiplet_cost(out):
    rows = {(r["memory"], r["build"]): r for r in read(HEADLINE / "1_chiplet_cost.csv")
            if r["workload"] == MEAN}
    fig, ax = plt.subplots(figsize=(TEXT_W, 2.0))
    adjust(fig, left=0.52, right=0.04, top=0.40, bottom=0.36)
    width = 0.2
    x, ticks, labels, blocks, pairs = 0.0, [], [], [], []
    for m, (mem, title) in enumerate(F1_MEMS):
        start = x
        for i, (b, text, cores) in enumerate(F1_BUILDS):
            if i == 2:
                x += 0.3                                   # 8 cores, then 16
            r = rows[(mem, b)]
            vals = {k: float(r[k]) for k, *_ in F1_SERIES}
            offs = bars(ax, x, vals, F1_SERIES, width)
            # work stealing at data-link latency 20-22 cycles
            lo, hi = float(r["stealing_min_pct_latency_20_22"]), float(r["stealing_max_pct_latency_20_22"])
            sx = x + offs[1]
            ax.plot([sx, sx], [lo, hi], color=TEXT, linewidth=0.7, zorder=4, solid_capstyle="butt")
            for y in (lo, hi):
                ax.plot([sx - 0.045, sx + 0.045], [y, y], color=TEXT, linewidth=0.6, zorder=4)
            ticks.append(x)
            labels.append(text)
            if i % 2 == 1:
                pairs.append((ticks[-2], x, f"{cores} cores"))
            x += 1.0
        blocks.append((start, x - 1.0, title))
        x += 0.75
    ax.set_xlim(-0.55, x - 0.75 + 0.55 - 1.0)
    ax.set_ylim(0, 16)
    ax.yaxis.set_major_locator(MultipleLocator(5))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: number(v)))
    style_axes(ax)
    ax.spines["bottom"].set_visible(False)
    ax.axhline(0, color=AXIS, linewidth=0.6, zorder=5)
    ax.set_xticks(ticks)
    ax.set_xticklabels(labels)
    ax.tick_params(axis="x", length=0, pad=3)
    for x0, x1, text in pairs:
        ax.plot([x0 - 0.42, x1 + 0.42], [0, 0], transform=below(ax, 11.5), color="#b5b5b5",
                linewidth=0.5, clip_on=False)
        ax.text((x0 + x1) / 2, 0, text, transform=below(ax, 13.5), ha="center", va="top",
                fontsize=6.5, color=TEXT2)
    for k, (x0, x1, title) in enumerate(blocks):
        header(ax, x0, x1, title, divider=None if k == 0 else (blocks[k - 1][1] + x0) / 2)
    ax.set_ylabel("Slowdown vs. monolithic\nGPU, same cores (%)")
    legend(fig, bar_handles(F1_SERIES), 4)
    save(fig, "chiplet_cost", out)


# ---------------------------------------------------------------- global view

F3_MEMS = [("hub memory", "(a) Hub memory"),
           ("per-chiplet memory, pages interleaved", "(b) Per-chiplet memory, interleaved pages"),
           ("per-chiplet memory, pages by first touch", "(c) Per-chiplet memory, first-touch pages")]
F3_CASES = [("All links alike", "same"), ("One slow link, 2× latency", "2× latency"),
            ("One slow link, 4× latency", "4× latency"), ("One link at 4 B/cycle", "4 B/cycle")]
F3_SERIES = [("coordinator", "Coordinator, round robin", BLUE, None),
             ("compiled", "Compiled split, no coordinator", AQUA, None),
             ("stealing", "Coordinator, work stealing", ORANGE, None),
             ("compiled_stealing", "Coordinator, stealing from compiled split", ORANGE, "//////")]


def global_view(out):
    rows = {(r["memory"], r["scenario"]): r for r in read(HEADLINE / "3_where_the_global_view_pays.csv")}
    fig, ax = plt.subplots(figsize=(TEXT_W, 2.1))
    adjust(fig, left=0.52, right=0.04, top=0.40, bottom=0.40)
    width = 0.19
    x, ticks, labels, blocks = 0.0, [], [], []
    for mem, title in F3_MEMS:
        start = x
        for case, text in F3_CASES:
            r = rows[(mem, case)]
            vals = {k: float(r[f"{k}_pct_faster_than_best_fixed_split"]) for k, *_ in F3_SERIES}
            bars(ax, x, vals, F3_SERIES, width)
            ticks.append(x)
            labels.append(text)
            x += 1.0
        blocks.append((start, x - 1.0, title))
        x += 0.6
    ax.set_xlim(-0.55, x - 0.6 - 1.0 + 0.55)
    ax.set_ylim(-16, 32)
    ax.yaxis.set_major_locator(MultipleLocator(10))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: number(v, signed=True)))
    style_axes(ax)
    ax.axhline(0, color=AXIS, linewidth=0.6, zorder=4)
    ax.spines["bottom"].set_visible(False)
    ax.set_xticks(ticks)
    ax.set_xticklabels(labels)
    ax.tick_params(axis="x", length=0, pad=3)
    for k, (x0, x1, title) in enumerate(blocks):
        header(ax, x0, x1, title, divider=None if k == 0 else (blocks[k - 1][1] + x0) / 2)
    ax.set_xlabel("Chiplet 3's link, against the other three")
    ax.set_ylabel("Speedup over the best\nfixed split (%)")
    legend(fig, bar_handles(F3_SERIES), 4)
    save(fig, "global_view", out)


# ---------------------------------------------------------------- the sweeps

SW_PANELS = [("hub memory", "4 × 4", "(a) Hub memory, 4×4"), ("hub memory", "2 × 8", "(b) Hub memory, 2×8"),
             ("per-chiplet memory, pages interleaved", "4 × 4", "(c) Per-chiplet memory, 4×4"),
             ("per-chiplet memory, pages interleaved", "2 × 8", "(d) Per-chiplet memory, 2×8")]


def sweep(name, xcol):
    """(memory, build) -> series -> [(x or None for no limit, y)], sorted by x."""
    res = {}
    for r in read(PACKAGING / f"{name}.csv"):
        x = None if r[xcol] == "no limit" else float(r[xcol])
        res.setdefault((r["memory"], r["build"]), {}).setdefault(r["workload"], []).append(
            (x, float(r["pct_slower"])))
    for series in res.values():
        for pts in series.values():
            pts.sort(key=lambda p: float("inf") if p[0] is None else p[0])
    return res


def draw_lines(ax, series, xmap=lambda x: x):
    for wl in WORKLOADS + [MEAN]:
        pts = [(xmap(x), y) for x, y in series[wl]]
        mean = wl == MEAN
        ax.plot([p[0] for p in pts], [p[1] for p in pts], color=TEXT if mean else WL_COLOR[wl],
                linewidth=1.5 if mean else 0.8, marker="o" if mean else WL_MARKER[wl],
                markersize=2.6 if mean else 2.2, markeredgewidth=0, zorder=6 if mean else 3,
                solid_joinstyle="round")


def line_handles():
    hs = [Line2D([], [], color=WL_COLOR[w], linewidth=0.8, marker=WL_MARKER[w], markersize=3,
                 markeredgewidth=0, label=DISPLAY.get(w, w)) for w in WORKLOADS]
    return hs + [Line2D([], [], color=TEXT, linewidth=1.5, marker="o", markersize=3,
                        markeredgewidth=0, label=MEAN)]


def sweep_frame(height):
    fig, axes = plt.subplots(1, 4, figsize=(TEXT_W, height), sharey=True)
    adjust(fig, left=0.52, right=0.06, top=0.42, bottom=0.34, wspace=0.12)
    for ax, (_, _, title) in zip(axes, SW_PANELS):
        style_axes(ax)
        ax.set_title(title, loc="left")
    axes[0].set_ylabel("Slowdown vs. monolithic\nGPU, same cores (%)")
    legend(fig, line_handles(), 8)
    return fig, axes


def xlabel(fig, axes, text):
    x0, x1 = axes[0].get_position().x0, axes[-1].get_position().x1
    fig.text((x0 + x1) / 2, 0.02 / fig.get_size_inches()[1], text, ha="center", va="bottom")


def latency_sweep(out):
    res = sweep("packaging_latency_sweep", "latency_ns")
    fig, axes = sweep_frame(2.05)
    techs = [(t, PKG.TECHS[t]) for t in ("3d", "si", "org")]
    short = {"3d": "3D", "si": "2.5D", "org": "organic"}
    current = PKG.TECHS["ref"]["lat"] * PKG.CYCLE_NS
    for i, (ax, (mem, build, _)) in enumerate(zip(axes, SW_PANELS)):
        ax.set_xlim(-3, 83)
        ax.set_ylim(-10, 50)
        ax.set_xticks([0, 20, 40, 60, 80])
        ax.yaxis.set_major_locator(MultipleLocator(10))
        ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: number(v)))
        ax.axhline(0, color=AXIS, linewidth=0.5, zorder=2)
        # each technology's plausible latency (bar) and its preset (dot, line)
        for j, (t, spec) in enumerate(techs):
            y = 46.5 - 3.6 * j
            lo, hi = spec["ns_range"]
            preset = spec["lat"] * PKG.CYCLE_NS
            ax.plot([lo, hi], [y, y], color="#a8a8a8", linewidth=2.4, solid_capstyle="butt", zorder=2)
            ax.plot([preset, preset], [-10, y], color="#cfcfcf", linewidth=0.5, zorder=1)
            ax.plot(preset, y, marker="o", markersize=2.6, color=TEXT, markeredgewidth=0, zorder=3)
            if i == 0:
                ax.text(max(hi, preset) + 2.8, y, short[t], va="center", fontsize=6.5, color=TEXT2)
        ax.plot([current, current], [-10, 46.5], color="#cfcfcf", linewidth=0.5, zorder=1)
        ax.plot(current, 46.5, marker="o", markersize=2.6, color=TEXT, markeredgewidth=0, zorder=3)
        if i == 0:
            ax.text(current + 2.8, 46.5, "current link", va="center", fontsize=6.5, color=TEXT2)
        draw_lines(ax, res[(mem, build)])
    xlabel(fig, axes, "Link latency per crossing (ns)")
    save(fig, "latency_sweep", out)


def bandwidth_sweep(out):
    res = sweep("packaging_bandwidth_sweep", "gbs_per_core")
    fig, axes = sweep_frame(2.05)
    nolim = PKG.NO_LIMIT_X
    organic = PKG.TECHS["org"]["bw_core"] * PKG.GBS_PER_BPC
    xs = sorted({x for s in res.values() for pts in s.values() for x, _ in pts if x is not None})
    for i, (ax, (mem, build, _)) in enumerate(zip(axes, SW_PANELS)):
        ax.set_xscale("log", base=2)
        ax.set_xlim(0.45, nolim * 1.45)
        ax.set_ylim(-8, 150)
        ax.set_xticks(xs + [nolim])
        ax.set_xticklabels([f"{x:g}" for x in xs] + ["∞"])
        ax.xaxis.set_minor_locator(NullLocator())
        ax.yaxis.set_major_locator(MultipleLocator(25))
        ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: number(v)))
        ax.axhline(0, color=AXIS, linewidth=0.5, zorder=2)
        # from here up a chiplet's link cannot bind, so these points equal no limit
        cores = int(build.split("×")[1])
        free = PKG.UNLIMITED_BPC_CHIPLET / cores * PKG.GBS_PER_BPC
        ax.axvspan(free, nolim * 1.45, color=BAND, linewidth=0, zorder=0)
        ax.text(free * 1.08, 146, "cannot\nbind", ha="left", va="top", fontsize=6.5, color=TEXT2,
                linespacing=1.05)
        ax.axvline(organic, color="#cfcfcf", linewidth=0.5, zorder=1)
        if i == 0:
            ax.text(organic / 1.08, 146, "organic", ha="right", va="top", fontsize=6.5, color=TEXT2)
        series = res[(mem, build)]
        # the step from the widest link measured to no limit is not a continuum
        for wl in WORKLOADS + [MEAN]:
            (x1, y1), (x2, y2) = series[wl][-2], series[wl][-1]
            assert x2 is None and x1 is not None
            mean = wl == MEAN
            ax.plot([x1, nolim], [y1, y2], color=TEXT if mean else WL_COLOR[wl], linewidth=0.6,
                    linestyle=(0, (1, 1.5)), zorder=2)
        draw_lines(ax, {wl: pts[:-1] for wl, pts in series.items()})
        for wl in WORKLOADS + [MEAN]:
            mean = wl == MEAN
            ax.plot(nolim, series[wl][-1][1], color=TEXT if mean else WL_COLOR[wl],
                    marker="o" if mean else WL_MARKER[wl], markersize=2.6 if mean else 2.2,
                    markeredgewidth=0, zorder=6 if mean else 3)
    xlabel(fig, axes, "Link bandwidth per simulated core, each way (GB/s, log scale; ∞: no limit)")
    save(fig, "bandwidth_sweep", out)


FIGURES = {"chiplet_cost": chiplet_cost, "global_view": global_view,
           "latency_sweep": latency_sweep, "bandwidth_sweep": bandwidth_sweep}


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--only", choices=FIGURES, help="draw one figure")
    ap.add_argument("--out", type=Path, default=HERE, help="output folder (default: this one)")
    args = ap.parse_args()
    family = setup_style()
    print(f"font: {family}")
    args.out.mkdir(parents=True, exist_ok=True)
    for name, draw in FIGURES.items():
        if args.only in (None, name):
            draw(args.out)


if __name__ == "__main__":
    main()
