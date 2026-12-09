"""Figures 13-20: the kernel boundary (D1), claim 2's control share, the slow
chiplet and mode 3 (D2), the dispatch table, why stealing pays, and the
layered and irregular workloads. Called by plot_results.py, which owns the
style, the run selection and the Figure class; this module only adds figures
and their checks against the notes:

    python3 scripts/plot_results.py               # every figure, 1-20
    python3 scripts/plot_results.py --check       # and check 13-20 against the notes

Every number plotted is read from results/all_runs.csv, per_core.csv and
launches.csv (or, for claim 2, computed by scripts/claim2_control_share.py
from the run files in results/runs/), never typed in. check() compares the
data CSVs written for these figures with the tables of the notes in docs/
and prints every mismatch.

Colours (dataviz reference palette, light mode). Where a figure shows the
three static dispatch modes and mode 3 together, mode is the row or panel and
colour is only a second cue: no four hues of the palette pass the all-pairs
checks (validate_palette.js --pairs all). Policy colours, validated as a set
with --pairs all (worst CVD dE 18.1, normal-vision 29.0):
    mode 3 (rebalance)          violet  #6a4ce2
    dispatch table (mode 4)     green   #008a17
    mode 3 with a table base    magenta #ee7fac  (below 3:1: labelled)
"""
import csv
import math
import os
import re
import subprocess
import sys
from pathlib import Path

P = None   # the plot_results module, set by figures()

MODE3 = "#6a4ce2"
TABLE = "#008a17"
TABLE3 = "#ee7fac"
STATIC = "#8c8c8c"        # static modes when they are the background
POINT_LIGHT, POINT_DARK = "#6aabf1", "#0e3d7e"   # 4x4 / 4x8 (ordinal, blue ramp 300 / 700)
FULL, REAL = "#84b9f3", "#1757ac"                # write-charging rules (ordinal, 250 / 600)
SEQ = ["#eef5fe", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
LINK_NEW = {"link_added_cycles": 21, "link_chiplet_bw": 64}


def figures(module):
    global P
    P = module
    return [fig_boundary_cost, fig_claim2_share, fig_slow_chiplet, fig_split_or_adaptivity,
            fig_steal_threshold, fig_layers_modes, fig_irregular_idle, fig_decode_layer_idle,
            fig_equal_cores, fig_launch_depth, fig_chain_length]


def wall(r):
    return int(r["wall_cycles"])


def pctf(a, b):
    return 100.0 * (a - b) / b


def fp(x, d=1, plus=True):
    s = f"{abs(x):.{d}f}%"
    if x < 0:
        return P.MINUS + s
    return ("+" if plus and x > 0 else "") + s


def axis_pct(ax, axis="x", digits=0):
    f = (lambda v, _: (f"{v:+.{digits}f}%".replace("-", P.MINUS) if v else "0"))
    (ax.xaxis if axis == "x" else ax.yaxis).set_major_formatter(f)


def latency_runs(R, set_, **kw):
    """The run at global link latency 21 and, if they were run, at 20 and 22."""
    out = {}
    for lat in (20, 21, 22):
        r = R.maybe(set_, link_added_cycles=lat, link_chiplet_bw=64, **kw)
        if r is not None:
            out[lat] = r
    if 21 not in out:
        raise P.SelectionError(f"no run at latency 21 in {set_} for {kw}")
    return out


def range_mark(ax, y, lo, hi, color, mid, size=34, ring=True, filled=True, zorder=3):
    """A dot at mid and, if given, a thin line from lo to hi (the 20-22 range)."""
    if lo is not None and hi is not None and hi > lo:
        ax.plot([lo, hi], [y, y], color=color, linewidth=1.4, solid_capstyle="round",
                zorder=zorder - 1, alpha=0.9)
    ax.scatter([mid], [y], s=size, color=color if filled else P.SURFACE,
               edgecolors=P.SURFACE if filled else color, linewidths=0.9 if filled else 1.4,
               zorder=zorder)


# ------------------------------------------------------------ 13. D1 ---

D1_LOCAL = [("hub", "hub barrier", lambda L: 1 + 2 * L),
            ("direct", "direct links", lambda L: 1 + L),
            ("host", "host round trip", lambda L: 1 + 2000)]


def d1_run(R, set_, c, k, d, L, kb, barrier=""):
    kw = dict(app="sgemm_chain", clusters=c, cores_per_cluster=k, dispatch=d,
              kmu_link_latency=L, kernel_boundary=kb)
    if kb and d != 0:
        kw["local_barrier"] = barrier
    return R.one(set_, **kw)


def fig_boundary_cost(R, plt):
    from matplotlib.ticker import FixedLocator, NullLocator
    F = P.Figure(plt, "boundary_cost",
                 "The kernel boundary costs its formula, and only the host round trip adds more "
                 "than half a percent",
                 "Left: boundary cycles per kernel from the last retire, measured (dots) against "
                 "the formula (lines), 2 chiplets × 1 core, 16×16, link off. Right: cycles the "
                 "boundary adds to the chain, against the same build with the boundary off, "
                 "4×4 and 4×8, 64×64, hub memory, data link on (21 cycles, 64 B/cycle per "
                 "chiplet). L is the control-link latency.",
                 (6.6, 4.3),
                 notes=["Local view's boundary carries 1 cycle for its on-die completion message. "
                        "On-package boundaries mostly hide behind the write-through drain "
                        "(kernel_boundary_discussion.md §4.2). Log scales. Runs: d1_arith, d1_study."])
    gs = F.fig.add_gridspec(1, 2, width_ratios=[1, 1.35])
    ax = F.fig.add_subplot(gs[0])
    rows = []
    Ls = (1, 16, 64)
    series = [("coordinator", "coordinator", lambda L: L, 0, "")] + \
             [(b, lab, f, 1, b) for b, lab, f in D1_LOCAL]
    for key, lab, formula, d, barrier in series:
        pts = []
        for L in Ls:
            r = R.maybe("d1_arith", app="sgemm_chain", clusters=2, cores_per_cluster=1,
                        dispatch=d, kmu_link_latency=L, kernel_boundary=1,
                        **({"local_barrier": barrier} if barrier else {}))
            if r is None:
                continue
            per = int(r["boundary_cycles"]) / int(r["launches"])
            pts.append((L, per))
            rows.append(["arith 2×1", lab, L, per, formula(L), P.src(r)])
        xs = [p[0] for p in pts]
        if key == "host":
            ax.plot([1, 64], [2001, 2001], color=P.AXIS, linewidth=1.0, linestyle=(0, (3, 2)), zorder=1)
        else:
            ax.plot(Ls, [formula(L) for L in Ls], color=P.AXIS, linewidth=1.0,
                    linestyle=(0, (3, 2)), zorder=1)
        ax.scatter(xs, [p[1] for p in pts], s=30, color=P.INK, edgecolors=P.SURFACE,
                   linewidths=0.8, zorder=3)
        lx, ly = (pts[-1] if key != "host" else (64, 2001))
        txt = {"coordinator": "coordinator: L", "hub": "hub: 1 + 2L", "direct": "direct: 1 + L",
               "host": "host: 1 + 2000"}[key]
        off = {"coordinator": (6, -6), "hub": (6, 0), "direct": (6, 3), "host": (6, 0)}[key]
        ax.annotate(txt, (lx, ly), xytext=off, textcoords="offset points",
                    ha="left", va="center", fontsize=7.2, color=P.INK2)
    ax.set_xscale("log", base=2)
    ax.set_yscale("log")
    ax.xaxis.set_major_locator(FixedLocator(Ls))
    ax.xaxis.set_minor_locator(NullLocator())
    ax.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}")
    ax.set_xlim(0.8, 420)
    ax.set_ylim(0.7, 5000)
    ax.yaxis.set_major_formatter(lambda v, _: f"{v:,.0f}")
    ax.set_xlabel("control-link latency L (cycles)")
    ax.set_ylabel("boundary per kernel (cycles)")
    ax.set_title("Measured = formula", fontsize=8.5)
    P.hgrid(ax)

    ax = F.fig.add_subplot(gs[1])
    cases = [(0, "", 16, "coordinator, L=16"), (0, "", 64, "coordinator, L=64"),
             (1, "hub", 16, "contiguous, hub, L=16"), (1, "hub", 64, "contiguous, hub, L=64"),
             (1, "direct", 16, "contiguous, direct, L=16"), (1, "host", 16, "contiguous, host, L=16"),
             (2, "hub", 16, "interleaved, hub, L=16"), (2, "hub", 64, "interleaved, hub, L=64"),
             (2, "direct", 16, "interleaved, direct, L=16"), (2, "host", 16, "interleaved, host, L=16")]
    yt, yl = [], []
    for i, (d, barrier, L, lab) in enumerate(cases):
        y = len(cases) - 1 - i
        yt.append(y)
        yl.append(lab)
        vals = []
        for (c, k), col in (((4, 4), POINT_LIGHT), ((4, 8), POINT_DARK)):
            on = d1_run(R, "d1_study", c, k, d, L, 1, barrier)
            # local view ignores L with the boundary off: its baseline is the L=1 run
            off = d1_run(R, "d1_study", c, k, d, L if d == 0 else 1, 0)
            added = wall(on) - wall(off)
            share = pctf(wall(on), wall(off))
            vals.append(share)
            ax.scatter([max(share, 1e-3)], [y], s=30, color=col, edgecolors=P.SURFACE,
                       linewidths=0.8, zorder=3,
                       label=f"{c}×{k}" if i == 0 else None)
            rows.append([f"{c}×{k}", lab, L, wall(on), wall(off), added, round(share, 3),
                         f"{P.src(on)} / {P.src(off)}"])
        ax.plot([max(min(vals), 1e-3), max(vals)], [y, y], color=P.GRID, linewidth=2.0, zorder=1)
        ax.annotate(" / ".join(fp(v, 2 if v < 1 else 1, plus=False) for v in vals), (9.5, y),
                    xytext=(0, 0), textcoords="offset points", ha="left", va="center",
                    fontsize=7.0, color=P.INK2, annotation_clip=False)
    ax.set_xscale("log")
    ax.set_xlim(1e-3, 9)
    ax.xaxis.set_major_formatter(lambda v, _: f"{v:g}%")
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.6)
    ax.set_xlabel("added cycles, % of the chain")
    ax.set_title("Added to the chain (4×4 / 4×8 at right)", fontsize=8.5)
    P.vgrid(ax)
    F.bottom_legend = (*ax.get_legend_handles_labels(), 2)
    F.data(["point", "build", "L", "wall on (or boundary per kernel)", "wall off (or formula)",
            "added cycles", "added %", "runs"],
           [r if r[0] != "arith 2×1" else [r[0], r[1], r[2], r[3], r[4], "", "", r[5]] for r in rows])
    F.save(extra_bottom_in=0.0)


# ------------------------------------------------------- 14. claim 2 ---

def claim2(paths):
    """Per-run control shares from scripts/claim2_control_share.py (--runs-only)."""
    script = P.ROOT / "scripts" / "claim2_control_share.py"
    out = subprocess.run([sys.executable, str(script), "--runs-only"] + [str(p) for p in paths],
                         capture_output=True, text=True, check=True, cwd=str(P.ROOT)).stdout
    rows = list(csv.DictReader(out.splitlines()))
    return {Path(r["run"]).name: r for r in rows}


def fig_claim2_share(R, plt):
    F = P.Figure(plt, "claim2_share",
                 "Control is 2–15% of link bytes for the coordinator, under 0.4% in local view",
                 "Control bytes as a share of all bytes on the die-to-die links, over the chain of 3, "
                 "for the three CTA-message formats of decision D3, with writes charged a full 64 B "
                 "block or their real bytes. Control latency 16, boundary on (completion messages "
                 "counted), 64×64, hub memory, data link on.",
                 (6.6, 3.9),
                 notes=["(a) stock kmu_req_t, 98 B per CTA; (b) 81 B descriptor per chiplet, then "
                        "16 B per CTA; (c) descriptor, then 4 B per CTA. The local view sends no CTA "
                        "messages, so (b) and (c) coincide; (a) charges its descriptor as a full "
                        "kmu_req_t. Credits, completions and barrier messages 8 B each. Computed by scripts/claim2_control_share.py "
                        "from d1_study (c4x4_d0_L16_on, c4x8_d0_L16_on, c4x4_d1/d2_L16_b0_on)."])
    runs = ["c4x4_d0_L16_on", "c4x8_d0_L16_on", "c4x4_d1_L16_b0_on", "c4x4_d2_L16_b0_on"]
    base = P.ROOT / "results" / "runs" / "d1_study"
    sh = claim2([base / f"{r}.txt" for r in runs])
    groups = [("coordinator, 4×4", "c4x4_d0_L16_on", "abc"),
              ("coordinator, 4×8", "c4x8_d0_L16_on", "abc"),
              ("local view, contiguous, 4×4", "c4x4_d1_L16_b0_on", "ab"),
              ("local view, interleaved, 4×4", "c4x4_d2_L16_b0_on", "ab")]
    ax = F.fig.add_subplot(111)
    rows, yt, yl = [], [], []
    y = 0
    h = 0.36
    for gi, (glab, run, fmts) in enumerate(groups):
        for f in fmts:
            r = sh[run]
            vf, vr = float(r[f"share_{f}_full"]), float(r[f"share_{f}_real"])
            for j, (v, col, lab) in enumerate(((vf, FULL, "writes charged a full block"),
                                               (vr, REAL, "writes charged their real bytes"))):
                yy = -y + (h / 2 + 0.02) * (1 if j == 0 else -1)
                ax.barh(yy, v, height=h, color=col, edgecolor=P.SURFACE, linewidth=0.6,
                        label=lab if (gi, f, j) in ((0, "a", 0), (0, "a", 1)) else None)
                P.bar_label(ax, v, yy, f"{v:.2f}%")
            yt.append(-y)
            local = glab.startswith("local")
            yl.append(f"{glab}: ({f})" if not local else
                      f"{glab}: {'(a)' if f == 'a' else '(b) = (c)'}")
            rows.append([glab, f, r[f"ctrl_bytes_{f}"], r["data_full_bytes"], r["data_real_bytes"],
                         r[f"share_{f}_full"], r[f"share_{f}_real"], f"d1_study/{run}"])
            y += 1
        y += 0.4
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.8)
    ax.set_xlim(0, 17.5)
    ax.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}%")
    ax.set_xlabel("control bytes / (control + data bytes) on the links")
    P.vgrid(ax)
    ax.legend(loc="lower right", fontsize=7.4)
    F.data(["build", "format", "control bytes", "data bytes (full)", "data bytes (real)",
            "share full %", "share real %", "run"], rows)
    F.save()


# --------------------------------------------------- 15. slow chiplet ---

SLOW_POINTS = [(4, 4, 42, 64, "4×4, slow 42"), (4, 4, 84, 64, "4×4, slow 84"),
               (4, 8, 42, 64, "4×8, slow 42"), (4, 8, 84, 64, "4×8, slow 84"),
               (4, 4, 21, 4, "4×4, slow 21 cycles at 4 B/cycle")]
SLOW_MODES = [(0, None, "central"), (1, None, "contiguous"), (2, None, "interleaved"),
              (3, "interleaved", "mode 3")]


def slow_runs(R, c, k, lat, bw, d, base):
    kw = dict(app="sgemm_chain", clusters=c, cores_per_cluster=k, n=64, dispatch=d, memory="hub",
              slow_chiplet=3, slow_chiplet_link_latency=lat, slow_chiplet_link_bw=bw)
    if base:
        kw.update(rebalance_base=base, rebalance_pool=25)
    return latency_runs(R, "d2_slow", **kw)


def fig_slow_chiplet(R, plt):
    F = P.Figure(plt, "slow_chiplet",
                 "With one slow chiplet, mode 3 beats every static mode at four of five points",
                 "Chain cycles (thousands) with chiplet 3's own data link slower than the others', "
                 "which add 21 cycles per crossing at 64 B/cycle per chiplet. Dot: global link "
                 "latency 21; line: the range over 20, 21 and 22, where those runs exist. 64×64, "
                 "hub memory. Mode 3: interleaved base, 25% pool.",
                 (6.6, 7.8),
                 notes=["4×8 with slow 42 has no runs at latency 20 and 22: mode 3 moved no work "
                        "there and did not beat the best static mode. Runs: d2_slow "
                        "(rebalance_discussion.md §4.6)."])
    rows = []
    axes = []
    for pi, (c, k, lat, bw, plab) in enumerate(SLOW_POINTS):
        ax = F.fig.add_subplot(len(SLOW_POINTS), 1, pi + 1)
        axes.append(ax)
        data = {}
        for d, base, mlab in SLOW_MODES:
            data[mlab] = {L: wall(r) for L, r in slow_runs(R, c, k, lat, bw, d, base).items()}
            runs = slow_runs(R, c, k, lat, bw, d, base)
            rows.append([plab, mlab] + [data[mlab].get(L, "") for L in (20, 21, 22)]
                        + [" / ".join(P.src(runs[L]) for L in sorted(runs))])
        best = min(data[m][21] for m in ("central", "contiguous", "interleaved"))
        for i, (d, base, mlab) in enumerate(SLOW_MODES):
            v = data[mlab]
            y = len(SLOW_MODES) - 1 - i
            col = MODE3 if d == 3 else STATIC
            lo = min(v.values()) / 1000 if len(v) == 3 else None
            hi = max(v.values()) / 1000 if len(v) == 3 else None
            range_mark(ax, y, lo, hi, col, v[21] / 1000, size=30)
            if d == 3 or v[21] == best:
                txt = f"{v[21]:,}" + (f"  {fp(pctf(v[21], best))} vs best static" if d == 3 else
                                      "  best static")
                ax.annotate(txt, (max(v.values()) / 1000, y), xytext=(6, 0), textcoords="offset points",
                            va="center", fontsize=7.2, color=P.INK if d == 3 else P.INK2)
        ax.set_yticks(range(len(SLOW_MODES)))
        ax.set_yticklabels([m for _, _, m in reversed(SLOW_MODES)], fontsize=7.6)
        ax.set_ylim(-0.6, len(SLOW_MODES) - 0.4)
        lo_all = min(min(v.values()) for v in data.values()) / 1000
        hi_all = max(max(v.values()) for v in data.values()) / 1000
        span = hi_all - lo_all
        ax.set_xlim(lo_all - 0.04 * span, hi_all + 0.42 * span)
        ax.xaxis.set_major_formatter(P.thousands)
        ax.set_title(plab, fontsize=8.3)
        P.vgrid(ax)
        ax.tick_params(axis="x", labelsize=7.4)
    axes[-1].set_xlabel("chain cycles (thousands; each panel its own scale)")
    F.data(["point", "dispatch", "cycles at 20", "cycles at 21", "cycles at 22", "runs"], rows)
    F.save()


# ------------------------------------------- 16. split or adaptivity ---

MAP_POINTS = [  # point, label, static table pick, mode-3-with-table pick
    ("c4x4_hub_s42", "4×4, slow 42", "d4_obs_wi", "d3t_obs_wi_p25"),
    ("c4x4_hub_s84", "4×4, slow 84", "d4_obs_wi", "d3t_obs_wi_p0"),
    ("c4x8_hub_s42", "4×8, slow 42", "d4_obs_wi", "d3t_obs_wi_p0"),
    ("c4x8_hub_s84", "4×8, slow 84", "d4_prof_wi", "d3t_prof_wi_p0"),
    ("c4x4_hub_sbw4", "4×4, slow at 4 B/cycle", "d4_prof_wi", "d3t_prof_wi_p0"),
    ("c4x4_pcft_s42", "4×4, first touch, slow 42", "d4_obs_wi", "d3t_obs_wi_p25"),
    ("c4x4_pcft", "4×4, first touch", "d4_obs_wi", "d3t_prof_wi_p25"),
    ("c4x8_pcft", "4×8, first touch", "d4_obs_wi", "d3t_prof_wi_p25"),
]


def map_lat(R, label):
    out = {}
    for lat, suf in ((20, "_g20"), (21, ""), (22, "_g22")):
        hits = [r for r in R.rows if r["set"] == "map_study" and r["label"] == label + suf]
        if len(hits) != 1:
            raise P.SelectionError(f"map_study/{label + suf}: {len(hits)} runs")
        r = hits[0]
        if r["status"] != "PASSED" or int(r["link_added_cycles"]) != lat:
            raise P.SelectionError(f"map_study/{label + suf}: status {r['status']}, "
                                   f"link {r['link_added_cycles']}")
        out[lat] = r
    return out


def fig_split_or_adaptivity(R, plt):
    F = P.Figure(plt, "split_or_adaptivity",
                 "A weighted static split matches mode 3 under a slow link; under first touch "
                 "the table plus stealing is fastest",
                 "Change in chain cycles against the best static mode (central, contiguous or "
                 "interleaved) at the same link latency. Dot: global link latency 21; line: 20 to 22. "
                 "Mode 3: interleaved base, 25% pool. Table: the fastest weighted-interleaved dispatch "
                 "table run by the local view (mode 4). Mode 3 + table: the table as mode 3's base, "
                 "fastest pool.",
                 (6.6, 5.0),
                 notes=["Tables from shared/map/mapper.py: counts from a profile (prof) or replayed "
                        "from mode 3's own runs (obs); data/split_or_adaptivity.csv names each run. "
                        "Runs: map_study (mapping_table_discussion.md §4.4)."])
    ax = F.fig.add_subplot(111)
    series = [("mode 3", MODE3, None), ("table (mode 4)", TABLE, 2), ("mode 3 + table", TABLE3, 3)]
    rows, yt, yl = [], [], []
    off = 0.24
    for i, (pt, plab, pick_t, pick_3) in enumerate(MAP_POINTS):
        y0 = len(MAP_POINTS) - 1 - i
        yt.append(y0)
        yl.append(plab)
        stat = {d: map_lat(R, f"{pt}_d{d}") for d in (0, 1, 2)}
        best = {L: min(wall(stat[d][L]) for d in (0, 1, 2)) for L in (20, 21, 22)}
        bestmode = {L: min((wall(stat[d][L]), d) for d in (0, 1, 2))[1] for L in (20, 21, 22)}
        picks = [f"{pt}_d3_b1_p25", f"{pt}_{pick_t}", f"{pt}_{pick_3}"]
        for j, ((slab, col, _), lab) in enumerate(zip(series, picks)):
            runs = map_lat(R, lab)
            rel = {L: pctf(wall(runs[L]), best[L]) for L in (20, 21, 22)}
            y = y0 + off * (1 - j)
            range_mark(ax, y, min(rel.values()), max(rel.values()), col, rel[21], size=28)
            rows.append([plab, slab, lab] + [wall(runs[L]) for L in (20, 21, 22)]
                        + [best[L] for L in (20, 21, 22)]
                        + [round(rel[L], 2) for L in (20, 21, 22)]
                        + ["/".join(P.DISPATCH[bestmode[L]][0] for L in (20, 21, 22))])
    for s, (slab, col, _) in enumerate(series):
        ax.scatter([], [], s=28, color=col, label=slab)
    ax.axvline(0, color=P.INK2, linewidth=0.9)
    ax.text(0.3, len(MAP_POINTS) - 0.45, "best static mode = 0", fontsize=7.2, color=P.INK2, va="center")
    ax.axhline(2.5, color=P.AXIS, linewidth=0.8, linestyle=(0, (3, 2)))
    ax.text(4.3, 2.62, "hub memory ↑", fontsize=7.0, color=P.INK2, va="bottom", ha="right")
    ax.text(4.3, 2.38, "first touch ↓", fontsize=7.0, color=P.INK2, va="top", ha="right")
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.8)
    ax.set_ylim(-0.6, len(MAP_POINTS) - 0.3)
    ax.set_xlim(-20, 4.5)
    axis_pct(ax)
    ax.set_xlabel("change in chain cycles against the best static mode (%); negative is faster")
    P.vgrid(ax)
    F.bottom_legend = (*ax.get_legend_handles_labels(), 3)
    F.data(["point", "series", "run", "cycles at 20", "cycles at 21", "cycles at 22",
            "best static at 20", "best static at 21", "best static at 22",
            "change % at 20", "change % at 21", "change % at 22", "best static mode (20/21/22)"], rows)
    F.save()


# ----------------------------------------------- 17. steal threshold ---

THRESH_POINTS = [  # label, set, perf run, gain runs (pool 25, pool 0), n per core, case
    ("4×4, slow 42", "d2_slow", "perf1_c4x4_n64_hub_s42_d1",
     ("c4x4_n64_hub_s42_d3_b0_p25", "c4x4_n64_hub_s42_d3_b0_p0"), 16, "slow"),
    ("4×4, slow at 4 B/cycle", "d2_slow", "perf1_c4x4_n64_hub_sbw4_d1",
     ("c4x4_n64_hub_sbw4_d3_b0_p25", "c4x4_n64_hub_sbw4_d3_b0_p0"), 16, "slow"),
    ("4×4, slow 84", "d2_slow", "perf1_c4x4_n64_hub_s84_d1",
     ("c4x4_n64_hub_s84_d3_b0_p25", "c4x4_n64_hub_s84_d3_b0_p0"), 16, "slow"),
    ("4×8, slow 42", "d2_slow", "perf1_c4x8_n64_hub_s42_d1",
     ("c4x8_n64_hub_s42_d3_b0_p25", "c4x8_n64_hub_s42_d3_b0_p0"), 8, "slow"),
    ("4×8, slow 84", "d2_slow", "perf1_c4x8_n64_hub_s84_d1",
     ("c4x8_n64_hub_s84_d3_b0_p25", "c4x8_n64_hub_s84_d3_b0_p0"), 8, "slow"),
    ("4×4, first touch", "d2_first_touch", "perf1_c4x4_ft_d1",
     ("c4x4_n64_pc_ft_d3_b0_p25", "c4x4_n64_pc_ft_d3_b0_p0"), 16, "fast"),
    ("4×8, first touch", "d2_first_touch", "perf1_c4x8_ft_d1",
     ("c4x8_n64_pc_ft_d3_b0_p25", "c4x8_n64_pc_ft_d3_b0_p0"), 8, "fast"),
]


def by_label(R, set_, label):
    hits = [r for r in R.rows if r["set"] == set_ and r["label"] == label]
    if len(hits) != 1 or hits[0]["status"] != "PASSED":
        raise P.SelectionError(f"{set_}/{label}: {len(hits)} runs")
    return hits[0]


def fig_steal_threshold(R, plt):
    F = P.Figure(plt, "steal_threshold",
                 "Stealing pays exactly where the speed gap clears the whole-CTA threshold",
                 "Measured time per CTA of the fast chiplets over the slow one (dot) against the "
                 "ratio below which moving whole CTAs can shorten a launch (tick). Filled: below the "
                 "threshold. Right: what mode 3 (contiguous base) gained from a 25% pool over pool 0.",
                 (6.6, 4.0),
                 notes=["One slow chiplet: threshold n/(n+1), n CTAs per core per launch. One fast "
                        "chiplet (first touch, which puts all of B on chiplet 0): n/(n+C−1), C = 4. "
                        "Time per CTA from mode 1's --perf=1 busy cycles per core. Runs: d2_slow, "
                        "d2_first_touch (rebalance_discussion.md §5)."])
    ax = F.fig.add_subplot(111)
    rows, yt, yl = [], [], []
    for i, (lab, set_, perf, (g25, g0), n, case) in enumerate(THRESH_POINTS):
        y = len(THRESH_POINTS) - 1 - i
        yt.append(y)
        yl.append(lab)
        run = by_label(R, set_, perf)
        cores = R.cores(run)
        k = int(run["cores_per_cluster"])
        per = {}
        for c in cores:
            per.setdefault(int(c["cluster"]), []).append(int(c["busy_cycles"]))
        mean = {ch: sum(v) / len(v) for ch, v in per.items()}
        if case == "slow":   # chiplet 3 slow, the others fast
            fast = sum(mean[ch] for ch in (0, 1, 2)) / 3
            slow = mean[3]
            thr = n / (n + 1)
        else:                # chiplet 0 fast, the others slow
            fast = mean[0]
            slow = sum(mean[ch] for ch in (1, 2, 3)) / 3
            thr = n / (n + 4 - 1)
        ratio = fast / slow
        gain = pctf(wall(by_label(R, set_, g25)), wall(by_label(R, set_, g0)))
        pays = ratio < thr
        ax.plot([thr, thr], [y - 0.28, y + 0.28], color=P.INK, linewidth=1.8, solid_capstyle="butt", zorder=2)
        ax.plot([min(ratio, thr), max(ratio, thr)], [y, y], color=P.GRID, linewidth=2.0, zorder=1)
        range_mark(ax, y, None, None, MODE3, ratio, size=40, filled=pays)
        ax.annotate(f"{fp(gain)}", (0.985, y), xytext=(0, 0), textcoords="offset points",
                    ha="right", va="center", fontsize=7.6,
                    color=P.INK if gain < -0.5 else P.INK2, annotation_clip=False)
        rows.append([lab, case, n, round(fast), round(slow), round(ratio, 3), round(thr, 3),
                     "yes" if pays else "no", wall(by_label(R, set_, g25)),
                     wall(by_label(R, set_, g0)), round(gain, 2), f"{set_}/{perf}"])
    ax.scatter([], [], s=40, color=MODE3, label="below threshold: a whole-CTA move can pay")
    ax.scatter([], [], s=40, color=P.SURFACE, edgecolors=MODE3, linewidths=1.4,
               label="above: no whole-CTA move pays")
    ax.plot([], [], color=P.INK, linewidth=1.8, label="threshold")
    ax.set_yticks(yt)
    ax.set_yticklabels(yl, fontsize=7.8)
    ax.set_ylim(-0.6, len(THRESH_POINTS) - 0.4)
    ax.set_xlim(0.70, 0.99)
    ax.text(0.985, len(THRESH_POINTS) - 0.45, "pool 25 vs 0", ha="right", fontsize=7.0, color=P.INK2)
    ax.axhline(1.5, color=P.AXIS, linewidth=0.8, linestyle=(0, (3, 2)))
    ax.set_xlabel("fast chiplet's time per CTA / slow chiplet's")
    P.vgrid(ax)
    F.bottom_legend = (*ax.get_legend_handles_labels(), 3)
    F.data(["point", "case", "CTAs per core per launch", "fast busy (mean per core)",
            "slow busy (mean per core)", "ratio", "threshold", "below threshold",
            "mode 3 contiguous pool 25", "pool 0", "gain %", "perf run"], rows)
    F.save()


# --------------------------------------------- 18-20. new workloads ---

WORKLOADS = [("layers:mlp:M32:64,256,64,256,64", "mlp (M=32)", "mlp"),
             ("layers:decode:M8:64,256,64,256,64", "decode (M=8)", "dec8"),
             ("layers:decode+:M4:64,256,64,256,64", "decode (M=4)", "dec4"),
             ("layers:mixed:M32:64,128,16,256,8,64", "mixed (M=32)", "mix"),
             ("irregular:row:n64", "irregular, by row", "irow"),
             ("irregular:col:n64", "irregular, by column", "icol")]
MODES4 = [(0, "central"), (1, "contiguous"), (2, "interleaved"), (3, "mode 3")]


def layers_run(R, set_, wl, c, k, d, **kw):
    want = dict(workload=wl, clusters=c, cores_per_cluster=k, dispatch=d, kernel_boundary=0,
                memory="hub", **kw)
    if d == 3:
        want.update(rebalance_base="interleaved", rebalance_pool=25)
    return R.one(set_, **want)


def layers_lat(R, wl, c, k, d):
    out = {21: layers_run(R, "layers_char", wl, c, k, d, kmu_link_latency=1, **LINK_NEW)}
    for lat in (20, 22):
        out[lat] = layers_run(R, "layers_noise", wl, c, k, d, link_added_cycles=lat, link_chiplet_bw=64)
    return out


def fig_layers_modes(R, plt):
    F = P.Figure(plt, "layers_modes",
                 "Interleaved dispatch and mode 3 lead the layered chains; the irregular kernel "
                 "punishes the split that sees its uneven axis",
                 "Chain cycles behind the fastest of the four modes at global link latency 21 "
                 "(0 = fastest), with the range of that gap over latencies 20 to 22 underneath. "
                 "Hub memory, data link on, control latency 1, boundary off. Mode 3: interleaved "
                 "base, 25% pool.",
                 (6.6, 5.4),
                 notes=["Darker is further behind. Runs: layers_char (latency 21), layers_noise "
                        "(20 and 22); sgemm_layers_discussion.md §4.1, §4.5."])
    ax = F.fig.add_subplot(111)
    rows = []
    grid = []
    ylabels = []
    for c, k in ((4, 4), (4, 8)):
        for wl, wlab, _ in WORKLOADS:
            lat = {d: layers_lat(R, wl, c, k, d) for d, _ in MODES4}
            best = {L: min(wall(lat[d][L]) for d, _ in MODES4) for L in (20, 21, 22)}
            line = []
            for d, mlab in MODES4:
                rel = {L: pctf(wall(lat[d][L]), best[L]) for L in (20, 21, 22)}
                line.append((rel[21], min(rel.values()), max(rel.values())))
                rows.append([f"{c}×{k}", wlab, mlab] + [wall(lat[d][L]) for L in (20, 21, 22)]
                            + [round(rel[L], 2) for L in (20, 21, 22)]
                            + [" / ".join(P.src(lat[d][L]) for L in (20, 21, 22))])
            grid.append(line)
            ylabels.append(f"{c}×{k}  {wlab}")
    vmax = 50.0

    def colour(v):
        i = min(len(SEQ) - 1, int(round(v / vmax * (len(SEQ) - 1))))
        return SEQ[i], i
    nrow = len(grid)
    for r, line in enumerate(grid):
        y = nrow - 1 - r
        for cidx, (v, lo, hi) in enumerate(line):
            col, idx = colour(v)
            ax.add_patch(__import__("matplotlib").patches.Rectangle(
                (cidx - 0.5 + 0.02, y - 0.5 + 0.03), 0.96, 0.94, facecolor=col, edgecolor="none"))
            ink = P.SURFACE if idx >= 5 else P.INK
            main = "fastest" if v == 0 else f"+{v:.2f}%" if v < 0.05 else f"+{v:.1f}%"
            ax.text(cidx, y + 0.12, main, ha="center", va="center", fontsize=7.4, color=ink,
                    fontweight="bold" if v == 0 else "normal")
            sub = f"{lo:.1f}–{hi:.1f}" if hi >= 0.05 else ("fastest at all three" if hi == 0 else
                                                          f"{lo:.2f}–{hi:.2f}")
            ax.text(cidx, y - 0.22, sub, ha="center", va="center", fontsize=6.2, color=ink)
    ax.set_xlim(-0.5, len(MODES4) - 0.5)
    ax.set_ylim(-0.5, nrow - 0.5)
    ax.set_xticks(range(len(MODES4)))
    ax.set_xticklabels([m for _, m in MODES4], fontsize=8)
    ax.xaxis.tick_top()
    ax.tick_params(axis="x", length=0)
    ax.set_yticks(range(nrow))
    ax.set_yticklabels(list(reversed(ylabels)), fontsize=7.8)
    for s in ax.spines.values():
        s.set_visible(False)
    ax.axhline(5.5, color=P.SURFACE, linewidth=4)
    F.data(["point", "workload", "dispatch", "cycles at 20", "cycles at 21", "cycles at 22",
            "behind fastest % at 20", "at 21", "at 22", "runs (20 / 21 / 22)"], rows)
    F.save()


def fig_irregular_idle(R, plt):
    F = P.Figure(plt, "irregular_idle",
                 "On the triangular kernel, the split along the uneven axis leaves cores idle",
                 "Idle share of core time (core-idle cycles / cores × wall cycles) for the "
                 "triangular GEMM whose CTAs do more work further down (by row) or further right "
                 "(by column). Hub memory, data link on (21 cycles, 64 B/cycle), latency 21. "
                 "Label: chain cycles.",
                 (6.6, 4.2),
                 notes=["Contiguous dispatch cuts the grid into row bands, interleaved deals columns "
                        "round-robin. Mode 3: interleaved base, 25% pool. Runs: layers_char "
                        "(sgemm_layers_discussion.md §4.2)."])
    rows = []
    axes = []
    panels = [((4, 4), "irregular:row:n64", "4×4, work grows by row"),
              ((4, 4), "irregular:col:n64", "4×4, work grows by column"),
              ((4, 8), "irregular:row:n64", "4×8, work grows by row"),
              ((4, 8), "irregular:col:n64", "4×8, work grows by column")]
    cols = {0: P.DISPATCH[0][1], 1: P.DISPATCH[1][1], 2: P.DISPATCH[2][1], 3: MODE3}
    for pi, ((c, k), wl, plab) in enumerate(panels):
        ax = F.fig.add_subplot(2, 2, pi + 1, sharex=axes[0] if axes else None)
        axes.append(ax)
        for i, (d, mlab) in enumerate(MODES4):
            r = layers_run(R, "layers_char", wl, c, k, d, kmu_link_latency=1, **LINK_NEW)
            y = len(MODES4) - 1 - i
            v = float(r["idle_pct"])
            ax.barh(y, v, height=0.62, color=cols[d], edgecolor=P.SURFACE, linewidth=0.6)
            P.bar_label(ax, v, y, f"{v:.1f}%  ({wall(r):,})", fontsize=7.0)
            rows.append([f"{c}×{k}", wl.split(":")[1], mlab, r["idle_pct"], wall(r), P.src(r)])
        ax.set_yticks(range(len(MODES4)))
        ax.set_yticklabels([m for _, m in reversed(MODES4)], fontsize=7.6)
        ax.set_title(plab, fontsize=8.3)
        ax.set_xlim(0, 52)
        ax.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}%")
        P.vgrid(ax)
    for ax in axes[2:]:
        ax.set_xlabel("idle share of core time")
    F.data(["point", "work varies by", "dispatch", "idle %", "cycles", "run"], rows)
    F.save()


def fig_decode_layer_idle(R, plt):
    F = P.Figure(plt, "decode_layer_idle",
                 "At 4×8, the decode chain's 16-CTA layers leave half the cores idle",
                 "Idle share of core time in each layer (launch) of the decode chain with M = 4, "
                 "at 4×4 and 4×8. Interleaved dispatch, hub memory, data link on, latency 21. "
                 "A 64 → 256 layer has 64 CTAs, a 256 → 64 layer 16.",
                 (6.6, 3.4),
                 notes=["Labels: idle share, then the layer's wall cycles. A 16-CTA layer runs one CTA per core on "
                        "4×4 and leaves 16 of 32 cores without one on 4×8, so it is no faster on "
                        "twice the cores. Runs: layers_char c_4x4_dec4_d2_L1, c_4x8_dec4_d2_L1; "
                        "launches.csv (sgemm_layers_discussion.md §4.3)."])
    launches = P.read_csv("launches.csv")
    ax = F.fig.add_subplot(111)
    rows = []
    layers = ["64 → 256", "256 → 64", "64 → 256", "256 → 64"]
    h = 0.36
    for j, ((c, k), col) in enumerate((((4, 4), POINT_LIGHT), ((4, 8), POINT_DARK))):
        run = layers_run(R, "layers_char", "layers:decode+:M4:64,256,64,256,64", c, k, 2,
                         kmu_link_latency=1, **LINK_NEW)
        ls = sorted((l for l in launches if l["set"] == "layers_char" and l["label"] == run["label"]),
                    key=lambda l: int(l["launch"]))
        if len(ls) != 4:
            raise P.SelectionError(f"{P.src(run)}: {len(ls)} launches")
        for i, l in enumerate(ls):
            idle = 100.0 * int(l["core_idle_cycles"]) / (int(l["cores"]) * int(l["wall_cycles"]))
            x = i + (h / 2 + 0.02) * (-1 if j == 0 else 1)
            ax.bar(x, idle, width=h, color=col, edgecolor=P.SURFACE, linewidth=0.6,
                   label=f"{c}×{k}" if i == 0 else None)
            P.bar_label(ax, x, idle, f"{idle:.1f}%\n{int(l['wall_cycles']):,}", horizontal=False,
                        fontsize=6.8)
            rows.append([f"{c}×{k}", i + 1, layers[i], l["wall_cycles"], l["core_idle_cycles"],
                         l["cores"], round(idle, 2), P.src(run)])
    ax.set_xticks(range(4))
    ax.set_xticklabels([f"layer {i + 1}: {t}" for i, t in enumerate(layers)], fontsize=7.8)
    ax.set_ylim(0, 64)
    ax.yaxis.set_major_formatter(lambda v, _: f"{v:.0f}%")
    ax.set_ylabel("idle share of core time")
    P.hgrid(ax)
    ax.legend(loc="upper left", fontsize=7.6)
    F.data(["point", "launch", "layer", "wall cycles", "core idle cycles", "cores", "idle %", "run"], rows)
    F.save()


# ------------------------------------------------ 21-23. A1-A3 sets ---

def heat(ax, grid, ylabels, cols, vmax, fmt_main, fmt_sub, gaps=()):
    """An annotated heat table: grid[r][c] = (value, sub-label or '')."""
    from matplotlib.patches import Rectangle
    nrow = len(grid)
    for r, line in enumerate(grid):
        y = nrow - 1 - r
        for c, (v, sub) in enumerate(line):
            idx = max(0, min(len(SEQ) - 1, int(round(max(v, 0) / vmax * (len(SEQ) - 1)))))
            ax.add_patch(Rectangle((c - 0.5 + 0.02, y - 0.5 + 0.03), 0.96, 0.94,
                                   facecolor=SEQ[idx], edgecolor="none"))
            ink = P.SURFACE if idx >= 5 else P.INK
            ax.text(c, y + (0.12 if sub else 0), fmt_main(v), ha="center", va="center",
                    fontsize=7.4, color=ink)
            if sub:
                ax.text(c, y - 0.22, sub, ha="center", va="center", fontsize=6.2, color=ink)
    ax.set_xlim(-0.5, len(cols) - 0.5)
    ax.set_ylim(-0.5, nrow - 0.5)
    ax.set_xticks(range(len(cols)))
    ax.set_xticklabels(cols, fontsize=8)
    ax.xaxis.tick_top()
    ax.tick_params(axis="x", length=0)
    ax.set_yticks(range(nrow))
    ax.set_yticklabels(list(reversed(ylabels)), fontsize=7.8)
    for s in ax.spines.values():
        s.set_visible(False)
    for g in gaps:
        ax.axhline(g, color=P.SURFACE, linewidth=4)


def eq_run(R, c, k, d, lat):
    kw = dict(app="sgemm_chain", clusters=c, cores_per_cluster=k, n=64, dispatch=d, memory="hub")
    if lat:
        kw.update(link_added_cycles=lat, link_chiplet_bw=64)
    else:
        kw.update(link_added_cycles=0, link_chiplet_bw=0)
    if d == 3:
        kw.update(rebalance_base="interleaved", rebalance_pool=25)
    return R.one("equal_cores", **kw)


def fig_equal_cores(R, plt):
    F = P.Figure(plt, "equal_cores",
                 "Split into chiplets, the same cores lose up to 15% once the die-to-die link costs "
                 "something",
                 "Chain cycles of each chiplet build against the monolithic build with the same "
                 "number of cores and the same 1 MB of L2 (1×8 or 1×16, central dispatch). Data link "
                 "off, or on (21 cycles per crossing, 64 B/cycle per chiplet); with the link on, "
                 "central dispatch and mode 3 also show the range over latencies 20 to 22. 64×64, "
                 "chain of 3, hub memory.",
                 (6.6, 5.0),
                 notes=["Negative: faster than the monolithic build. Mode 3: interleaved base, 25% "
                        "pool. Runs: equal_cores (results/runs/equal_cores/notes/tables.md)."])
    ax = F.fig.add_subplot(111)
    rows, grid, ylab = [], [], []
    for total, builds in ((8, ((2, 4), (4, 2))), (16, ((2, 8), (4, 4)))):
        mono = eq_run(R, 1, total, 0, 0)
        mw = wall(mono)
        for c, k in builds:
            for lat in (0, 21):
                line = []
                for d, mlab in MODES4:
                    r = eq_run(R, c, k, d, lat)
                    v = pctf(wall(r), mw)
                    sub, extra = "", ["", ""]
                    if lat and d in (0, 3):
                        rr = [eq_run(R, c, k, d, L) for L in (20, 22)]
                        vs = [pctf(wall(x), mw) for x in rr] + [v]
                        sub = f"{min(vs):.1f}–{max(vs):.1f}".replace("-", P.MINUS)
                        extra = [wall(rr[0]), wall(rr[1])]
                    line.append((v, sub))
                    rows.append([f"{c}×{k}", f"1×{total}", "on" if lat else "off", mlab, wall(r),
                                 mw, round(v, 2)] + extra + [P.src(r)])
                grid.append(line)
                ylab.append(f"{c}×{k}, link {'on' if lat else 'off'}  (vs 1×{total})")
    heat(ax, grid, ylab, [m for _, m in MODES4], 16.0,
         lambda v: fp(v, 2 if abs(v) < 0.05 else 1), None, gaps=(3.5,))
    F.data(["build", "monolithic", "link", "dispatch", "cycles", "monolithic cycles", "vs monolithic %",
            "cycles at latency 20", "cycles at latency 22", "run"], rows)
    F.save()


DEPTHS = (1, 2, 4, 8)


def depth_run(R, c, k, d, depth, slow=False):
    kw = dict(app="sgemm_chain", clusters=c, cores_per_cluster=k, n=64, dispatch=d, memory="hub",
              launch_credits=depth, kmu_link_latency=1, **LINK_NEW)
    if d == 3:
        kw.update(rebalance_base="interleaved", rebalance_pool=25)
    if slow:
        kw.update(slow_chiplet=3, slow_chiplet_link_latency=42, slow_chiplet_link_bw=64)
    return R.maybe("launch_depth", **kw)


def fig_launch_depth(R, plt):
    from matplotlib.ticker import FixedLocator, NullLocator
    F = P.Figure(plt, "launch_depth",
                 "A deeper launch buffer closes central dispatch's gap at 4×8, and takes away "
                 "mode 3's steals",
                 "Chain cycles (top) and idle share of core time (bottom) against the launch-buffer "
                 "depth (VX_CFG_KMU_LAUNCH_CREDITS; 2 is stock). 64×64, hub memory, data link on, "
                 "control latency 1. Right: mode 3 with chiplet 3's link at 42 cycles; labels give "
                 "the CTAs stolen over the chain.",
                 (6.6, 4.9),
                 notes=["Interleaved dispatch was run at depths 1 and 8 only (dotted). Control latency "
                        "16 gives the same cycles at every depth. Mode 3: interleaved base, 25% pool. "
                        "Runs: launch_depth (results/runs/launch_depth/notes/tables.md)."])
    rows = []
    panels = [((4, 4), False, "4×4"), ((4, 8), False, "4×8"), ((4, 4), True, "4×4, chiplet 3 slow")]
    axes = []
    for pi, ((c, k), slow, plab) in enumerate(panels):
        top = F.fig.add_subplot(2, 3, pi + 1)
        bot = F.fig.add_subplot(2, 3, pi + 4, sharex=top)
        axes += [top, bot]
        series = [(3, MODE3, "mode 3")] if slow else \
                 [(0, P.DISPATCH[0][1], "central"), (3, MODE3, "mode 3"), (2, STATIC, "interleaved")]
        for d, col, lab in series:
            pts = [(D, depth_run(R, c, k, d, D, slow)) for D in DEPTHS]
            pts = [(D, r) for D, r in pts if r is not None]
            xs = [D for D, _ in pts]
            dotted = d == 2
            for ax, key, scale in ((top, "wall", 1000.0), (bot, "idle", 1.0)):
                ys = [(wall(r) / scale) if key == "wall" else float(r["idle_pct"]) for _, r in pts]
                ax.plot(xs, ys, color=col, linewidth=1.2 if dotted else 1.8,
                        linestyle=(0, (1.5, 2)) if dotted else "-", marker="o", markersize=4,
                        markeredgecolor=P.SURFACE, markeredgewidth=0.7, zorder=3,
                        label=lab if (key == "wall" and pi == 0) or (slow and key == "wall") else None)
            if slow:
                ys = [wall(r) / 1000 for _, r in pts]
                top.set_ylim(min(ys) - 1.3, max(ys) + 0.6)
                for D, r in pts:
                    top.annotate(f"{r['ctas_stolen'] or 0} stolen", (D, wall(r) / 1000),
                                 xytext=(-7, 0) if D == 8 else (5, -9), textcoords="offset points",
                                 ha="right" if D == 8 else "left", va="center", fontsize=6.8,
                                 color=P.INK2)
            for D, r in pts:
                rows.append([plab, lab, D, wall(r), r["idle_pct"], r["ctas_stolen"], P.src(r)])
        for ax in (top, bot):
            ax.set_xscale("log", base=2)
            ax.xaxis.set_major_locator(FixedLocator(DEPTHS))
            ax.xaxis.set_minor_locator(NullLocator())
            ax.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}")
            ax.set_xlim(0.8, 10)
            P.hgrid(ax)
            ax.tick_params(axis="both", labelsize=7.4)
        top.set_title(plab, fontsize=8.3)
        top.yaxis.set_major_formatter(P.thousands)
        bot.yaxis.set_major_formatter(lambda v, _: f"{v:g}%")
        bot.set_xlabel("launch-buffer depth", fontsize=8)
        top.tick_params(axis="x", labelbottom=False)
        if pi == 0:
            top.set_ylabel("cycles (thousands)", fontsize=8)
            bot.set_ylabel("idle share", fontsize=8)
    for i in (1, 3):
        axes[i].set_ylim(bottom=0)
    axes[5].set_ylim(bottom=0)
    h1, l1 = axes[0].get_legend_handles_labels()
    F.bottom_legend = (h1, l1, 3)
    F.data(["point", "dispatch", "depth", "cycles", "idle %", "stolen", "run"], rows)
    F.save()


CHAINS = (1, 3, 6, 12)


def chain_run(R, n_chain, d, kb, barrier=""):
    lab = f"c4x4_ch{n_chain}_d{d}_kb{kb}" + (f"_L16{barrier}" if kb else "")
    return by_label(R, "chain_length", lab)


def fig_chain_length(R, plt):
    F = P.Figure(plt, "chain_length",
                 "The kernel boundary's share of the chain does not shrink as the chain grows",
                 "Left: cycles per kernel with no boundary. Right: the boundary's cycles as a share "
                 "of the chain (log scale), control latency 16: the coordinator's boundary "
                 "(central dispatch and mode 3, 16 cycles per kernel), the local view's hub barrier "
                 "(33) and a host round trip (2,001), both for interleaved dispatch. 4×4, 64×64, hub "
                 "memory, data link on.",
                 (6.6, 3.9),
                 notes=["Share = boundary cycles (from the last retire to the next kernel's start, "
                        "summed over kernels) / chain cycles with the boundary on. Mode 3: interleaved "
                        "base, 25% pool. Runs: chain_length (results/runs/chain_length/notes/tables.md)."])
    rows = []
    ax = F.fig.add_subplot(1, 2, 1)
    for d, col, lab in ((0, P.DISPATCH[0][1], "central"), (2, P.DISPATCH[2][1], "interleaved"),
                        (3, MODE3, "mode 3")):
        ys = []
        for n in CHAINS:
            r = chain_run(R, n, d, 0)
            ys.append(wall(r) / n)
            rows.append(["no boundary", lab, n, wall(r), round(wall(r) / n), "", "", P.src(r)])
        ax.plot(CHAINS, [y / 1000 for y in ys], color=col, marker="o", markersize=4,
                markeredgecolor=P.SURFACE, markeredgewidth=0.7)
        ax.annotate(lab, (CHAINS[-1], ys[-1] / 1000), xytext=(5, 0 if d != 3 else -7),
                    textcoords="offset points", fontsize=7.2, color=P.INK2, va="center")
    ax.set_xscale("log", base=2)
    from matplotlib.ticker import FixedLocator, NullLocator
    for a in (ax,):
        a.xaxis.set_major_locator(FixedLocator(CHAINS))
        a.xaxis.set_minor_locator(NullLocator())
        a.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}")
    ax.set_xlim(0.8, 30)
    ax.yaxis.set_major_formatter(lambda v, _: f"{v:.1f}")
    ax.set_xlabel("kernels in the chain")
    ax.set_ylabel("cycles per kernel (thousands)")
    ax.set_title("Later kernels run warm", fontsize=8.3)
    P.hgrid(ax)
    ax2 = F.fig.add_subplot(1, 2, 2)
    builds = [("coordinator (central)", 0, "hub", P.INK), ("coordinator (mode 3)", 3, "hub", P.INK),
              ("interleaved, hub barrier", 2, "hub", P.INK), ("interleaved, host round trip", 2, "host", P.INK)]
    for lab, d, barrier, col in builds:
        ys = []
        for n in CHAINS:
            r = chain_run(R, n, d, 1, barrier)
            share = 100.0 * int(r["boundary_cycles"]) / wall(r)
            ys.append(share)
            rows.append([lab, {0: "central", 2: "interleaved", 3: "mode 3"}[d], n, wall(r),
                         round(wall(r) / n), r["boundary_cycles"], round(share, 3), P.src(r)])
        ls = (0, (1.5, 2)) if d == 3 else "-"
        ax2.plot(CHAINS, ys, color=P.INK2, linestyle=ls, linewidth=1.4, marker="o", markersize=4,
                 markeredgecolor=P.SURFACE, markeredgewidth=0.7)
        if d != 3:   # central and mode 3 lie on top of each other: one label
            ax2.annotate("coordinator (central, mode 3)" if d == 0 else lab, (CHAINS[-1], ys[-1]),
                         xytext=(5, -4 if d == 0 else 3), textcoords="offset points",
                         fontsize=7.0, color=P.INK2, va="center")
    ax2.set_xscale("log", base=2)
    ax2.set_yscale("log")
    ax2.xaxis.set_major_locator(FixedLocator(CHAINS))
    ax2.xaxis.set_minor_locator(NullLocator())
    ax2.xaxis.set_major_formatter(lambda v, _: f"{v:.0f}")
    ax2.set_xlim(0.8, 80)
    ax2.set_ylim(0.01, 10)
    ax2.yaxis.set_major_formatter(lambda v, _: f"{v:g}%")
    ax2.set_xlabel("kernels in the chain")
    ax2.set_title("Boundary share of the chain", fontsize=8.3)
    P.hgrid(ax2)
    F.data(["build", "dispatch", "chain", "cycles", "cycles per kernel", "boundary cycles",
            "boundary share %", "run"], rows)
    F.save()


# ----------------------------------------------------------------- check ---

class Note:
    """The markdown tables of one note, in order, each as (heading, header, rows)."""

    def __init__(self, name):
        self.name = name
        path = P.ROOT / name if "/" in name else P.ROOT / "docs" / name
        self.text = path.read_text(encoding="utf-8")
        self.tables = []
        heading, cur = "", None
        for line in self.text.splitlines():
            if line.startswith("#"):
                heading = line.strip("# ").strip()
            if line.startswith("|"):
                cells = [c.strip() for c in line.strip().strip("|").split("|")]
                if cur is None:
                    cur = (heading, cells, [])
                    self.tables.append(cur)
                elif not set("".join(cells)) <= set("-: "):
                    cur[2].append(cells)
            else:
                cur = None

    def section(self, prefix):
        return [t for t in self.tables if t[0].startswith(prefix)]


def nums(cell):
    """The numbers in a table cell, as floats (signs and thousands separators read)."""
    cell = cell.replace("**", "").replace("−", "-").replace(",", "")
    return [float(x) for x in re.findall(r"[-+]?\d+(?:\.\d+)?", cell)]


class Checker:
    def __init__(self):
        self.n = 0
        self.bad = []

    def eq(self, what, plotted, noted, tol=0.0):
        self.n += 1
        if noted is None:
            self.bad.append(f"{what}: plotted {plotted}, not found in the note")
        elif abs(float(plotted) - float(noted)) > tol:
            self.bad.append(f"{what}: plotted {plotted}, note says {noted}")


def read_data(name):
    with open(P.OUT / "data" / f"{name}.csv", newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def find(rows, *keys, col):
    for r in rows:
        if all(any(k == c.replace("**", "") for c in r) for k in keys):
            return r[col]
    return None


def check():
    """Compare the data CSVs of figures 13-20 with the notes' tables."""
    C = Checker()
    # 13. boundary_cost: d1 arithmetic and the study points
    kb = Note("kernel_boundary_discussion.md")
    arith = kb.section("4.1")[0][2]
    names = {"coordinator": "Coordinator", "hub barrier": "Contiguous, hub barrier",
             "direct links": "Contiguous, direct links", "host round trip": "Contiguous, host round trip"}
    study = kb.section("4.2")[0][2]
    for r in read_data("boundary_cost"):
        if r["point"] == "arith 2×1":
            row = next((x for x in arith if x[0] == names[r["build"]] and x[1] == r["L"]), None)
            C.eq(f"boundary_cost arith {r['build']} L={r['L']}", float(r["wall on (or boundary per kernel)"]),
                 nums(row[2])[0] if row else None)
            continue
        disp, *rest = r["build"].split(", ")
        d = {"coordinator": "0", "contiguous": "1", "interleaved": "2"}[disp]
        barrier = rest[0] if len(rest) == 2 else "—"
        row = next((x for x in study if x[0] == r["point"] and x[1] == d and x[2] == r["L"]
                    and x[3] == barrier), None)
        C.eq(f"boundary_cost {r['point']} {r['build']} total on", r["wall on (or boundary per kernel)"],
             nums(row[4])[0] if row else None)
        C.eq(f"boundary_cost {r['point']} {r['build']} total off", r["wall off (or formula)"],
             nums(row[5])[0] if row else None)
        if row and nums(row[6]):
            C.eq(f"boundary_cost {r['point']} {r['build']} change %", r["added %"],
                 nums(row[6])[1] if len(nums(row[6])) > 1 else 0.0, tol=0.006)
    # 14. claim2_share: engineering_decisions.md D3 quotes the 4x4 coordinator and the local view
    ed = (P.ROOT / "docs" / "engineering_decisions.md").read_text(encoding="utf-8")
    m = re.search(r"\(a\) ([\d.]+)%, \(b\) ([\d.]+)%, \(c\) ([\d.]+)% with writes charged a full "
                  r"block, and ([\d.]+)%, ([\d.]+)%, ([\d.]+)%", ed)
    loc = re.search(r"Local view with the hub barrier sends ([\d.]+)–([\d.]+)% with writes charged a "
                    r"full block \(([\d.]+)–([\d.]+)%", ed)
    for r in read_data("claim2_share"):
        if r["build"] == "coordinator, 4×4" and m:
            i = "abc".index(r["format"])
            C.eq(f"claim2 4x4 coordinator ({r['format']}) full", round(float(r["share full %"]), 1),
                 float(m.group(1 + i)))
            C.eq(f"claim2 4x4 coordinator ({r['format']}) real", round(float(r["share real %"]), 1),
                 float(m.group(4 + i)))
        elif r["build"].startswith("local view") and loc:
            v, vr = float(r["share full %"]), float(r["share real %"])
            C.n += 1
            if not (float(loc.group(1)) <= v <= float(loc.group(2))
                    and float(loc.group(3)) <= vr <= float(loc.group(4))):
                C.bad.append(f"claim2 {r['build']}: {v}/{vr} outside the quoted ranges")
        else:
            C.n += 1   # the 4x8 coordinator is not quoted in the notes
            C.bad.append(f"claim2 {r['build']} ({r['format']}): {r['share full %']}% / "
                         f"{r['share real %']}% - not quoted in any note (shown only in the figure)")
    # 15. slow_chiplet: rebalance_discussion.md §4.6, one table per point in order
    rb = Note("rebalance_discussion.md")
    tabs = [t for t in rb.section("4.6") if t[1][0] == "Dispatch"]
    order = [p[4] for p in SLOW_POINTS]
    lab = {"central": "Central (mode 0)", "contiguous": "Contiguous (mode 1)",
           "interleaved": "Interleaved (mode 2)"}
    noise = [t for t in rb.section("4.6") if t[1][0] == "Point"]
    noise_rows = noise[0][2] if noise else []
    for r in read_data("slow_chiplet"):
        t = tabs[order.index(r["point"])][2]
        if r["dispatch"] == "mode 3":
            # the last row of the table: interleaved, pool 25 (or 10, 25, 100)
            noted = nums(t[-1][1])[0]
        else:
            noted = nums(find(t, lab[r["dispatch"]], col=1) or "")[0] if find(t, lab[r["dispatch"]], col=1) else None
        C.eq(f"slow_chiplet {r['point']} {r['dispatch']} at 21", r["cycles at 21"], noted)
        if r["dispatch"] == "mode 3" and r["cycles at 20"]:
            key = {"4×4, slow 42": "4×4, 42", "4×4, slow 84": "4×4, 84", "4×8, slow 84": "4×8, 84",
                   "4×4, slow 21 cycles at 4 B/cycle": "Bandwidth 4"}[r["point"]]
            row = next((x for x in noise_rows if x[0] == key), None)
            ns = nums(row[2]) if row else []
            # "interleaved, pool 10-100: a / b / c" -> the last three numbers
            C.eq(f"slow_chiplet {r['point']} mode 3 at 20", r["cycles at 20"], ns[-3] if ns else None)
            C.eq(f"slow_chiplet {r['point']} mode 3 at 22", r["cycles at 22"], ns[-1] if ns else None)
    # 16. split_or_adaptivity: mapping_table_discussion.md §4.4
    mt = Note("mapping_table_discussion.md")
    t44 = mt.section("4.4")[0][2]
    plabel = {"4×4, slow at 4 B/cycle": "4×4, bandwidth 4", "4×4, first touch, slow 42": "4×4, first touch, slow 42"}
    for r in read_data("split_or_adaptivity"):
        row = next((x for x in t44 if x[0] == plabel.get(r["point"], r["point"])), None)
        if row is None:
            C.eq(f"split_or_adaptivity {r['point']}", r["cycles at 21"], None)
            continue
        col = {"mode 3": 2, "table (mode 4)": 3, "mode 3 + table": 5}[r["series"]]
        ns = nums(row[col])
        # cells read "a / b / c" (mode 3) or "name: a / b / c" (tables)
        vals = [x for x in ns if x >= 1000][-3:]
        for i, L in enumerate((20, 21, 22)):
            C.eq(f"split_or_adaptivity {r['point']} {r['series']} ({r['run']}) at {L}",
                 r[f"cycles at {L}"], vals[i] if len(vals) == 3 else None)
        bests = [x for x in nums(row[1]) if x >= 1000][-3:]
        C.eq(f"split_or_adaptivity {r['point']} best static", float(r["best static at 21"]),
             bests[1] if len(bests) == 3 else None)
    # 17. steal_threshold: rebalance_discussion.md §5 (one slow chiplet) and its text (first touch)
    t5 = [t for t in rb.section("5") if t[1][0] == "Point"]
    t5 = t5[0][2] if t5 else []
    key = {"4×4, slow 42": "4×4, 42", "4×4, slow at 4 B/cycle": "4×4, bandwidth 4",
           "4×4, slow 84": "4×4, 84", "4×8, slow 42": "4×8, 42", "4×8, slow 84": "4×8, 84"}
    sec5 = rb.text[rb.text.index("## 5."):rb.text.index("## 6.")]
    for r in read_data("steal_threshold"):
        if r["case"] == "slow":
            row = next((x for x in t5 if x[0] == key[r["point"]]), None)
            C.eq(f"steal_threshold {r['point']} ratio", float(r["ratio"]), nums(row[1])[0] if row else None)
            C.eq(f"steal_threshold {r['point']} threshold", float(r["threshold"]),
                 nums(row[2])[0] if row else None)
        else:
            pt = "4×4" if r["point"].startswith("4×4") else "4×8"
            m5 = re.search(re.escape(pt) + r" \(n = \d+, C = 4\): the threshold is [\d/]+ = (\d+\.\d+)\. "
                           r"Measured[^=]*= (\d+\.\d+)", sec5)
            C.eq(f"steal_threshold {r['point']} ratio", float(r["ratio"]), float(m5.group(2)) if m5 else None)
            C.eq(f"steal_threshold {r['point']} threshold", float(r["threshold"]),
                 float(m5.group(1)) if m5 else None)
    # 18. layers_modes: sgemm_layers_discussion.md §4.5 (20 / 21 / 22 per mode)
    sl = Note("sgemm_layers_discussion.md")
    t45 = sl.section("4.5")[0][2]
    wk = {"mlp (M=32)": "mlp", "decode (M=8)": "decode M=8", "decode (M=4)": "decode M=4",
          "mixed (M=32)": "mixed", "irregular, by row": "irregular, row",
          "irregular, by column": "irregular, column"}
    mcol = {"central": 2, "contiguous": 3, "interleaved": 4, "mode 3": 5}
    for r in read_data("layers_modes"):
        row = next((x for x in t45 if x[0] == r["point"] and x[1] == wk[r["workload"]]), None)
        ns = nums(row[mcol[r["dispatch"]]]) if row else None
        for i, L in enumerate((20, 21, 22)):
            C.eq(f"layers_modes {r['point']} {r['workload']} {r['dispatch']} at {L}",
                 r[f"cycles at {L}"], ns[i] if ns else None)
    # 19. irregular_idle: §4.2 (contiguous / interleaved / mode 3 idle; cycles); central from §4.1
    t42 = sl.section("4.2")[0][2]
    t41 = sl.section("4.1")[0][2]
    for r in read_data("irregular_idle"):
        axis = {"row": "row", "col": "column"}[r["work varies by"]]
        row = next((x for x in t42 if x[0] == r["point"] and x[1] == axis), None)
        if r["dispatch"] == "central":
            row1 = next((x for x in t41 if x[0] == r["point"] and x[1] == f"irregular, {axis}"), None)
            C.eq(f"irregular_idle {r['point']} {r['work varies by']} central cycles", r["cycles"],
                 nums(row1[3])[0] if row1 else None)
            C.n += 1
            C.bad.append(f"irregular_idle {r['point']} {r['work varies by']} central idle "
                         f"{r['idle %']}% - not quoted in the note")
            continue
        i = {"contiguous": 0, "interleaved": 1, "mode 3": 2}[r["dispatch"]]
        C.eq(f"irregular_idle {r['point']} {r['work varies by']} {r['dispatch']} cycles", r["cycles"],
             nums(row[2 + i])[0] if row else None)
        C.eq(f"irregular_idle {r['point']} {r['work varies by']} {r['dispatch']} idle %",
             round(float(r["idle %"]), 1), nums(row[6])[i] if row else None, tol=0.051)
    # 20. decode_layer_idle: §4.3 (layers 1 and 2; layers 3 and 4 repeat them)
    t43 = sl.section("4.3")[0][2]
    for r in read_data("decode_layer_idle"):
        row = next((x for x in t43 if x[0] == "decode (M=4)" and x[1] == r["layer"].replace(" ", " ")), None)
        col = 4 if r["point"] == "4×4" else 5
        if r["launch"] in ("1", "2"):
            C.eq(f"decode_layer_idle {r['point']} layer {r['launch']} cycles", r["wall cycles"],
                 nums(row[col])[0] if row else None)
            if r["point"] == "4×8":
                C.eq(f"decode_layer_idle 4×8 layer {r['launch']} idle %", round(float(r["idle %"]), 1),
                     nums(row[6])[0] if row else None, tol=0.051)
        else:
            C.n += 1
            C.bad.append(f"decode_layer_idle {r['point']} layer {r['launch']}: {r['wall cycles']} "
                         f"cycles, {float(r['idle %']):.1f}% idle - the note quotes layers 1-2 only")
    # 21. equal_cores: results/runs/equal_cores/notes/tables.md
    ec = Note("results/runs/equal_cores/notes/tables.md")
    ect = [row for t in ec.tables for row in t[2]]
    for r in read_data("equal_cores"):
        b = r["build"].replace("×", "x")
        row = next((x for x in ect if x[0] == b and x[1] == r["link"] and x[2] == r["dispatch"]), None)
        C.eq(f"equal_cores {b} link {r['link']} {r['dispatch']}", r["cycles"], nums(row[3])[0] if row else None)
        C.eq(f"equal_cores {b} link {r['link']} {r['dispatch']} vs monolithic", round(float(r["vs monolithic %"]), 2),
             nums(row[4])[0] if row else None, tol=0.006)
        if r["cycles at latency 20"]:
            row = next((x for x in ect if x[0] == b and x[1].startswith("on, latency") and x[2] == r["dispatch"]), None)
            ns = nums(row[3]) if row else []
            C.eq(f"equal_cores {b} {r['dispatch']} at 20", r["cycles at latency 20"], ns[0] if ns else None)
            C.eq(f"equal_cores {b} {r['dispatch']} at 22", r["cycles at latency 22"], ns[2] if ns else None)
    # 22. launch_depth
    ld = Note("results/runs/launch_depth/notes/tables.md")
    for r in read_data("launch_depth"):
        if r["point"].endswith("slow"):
            t = next(t for t in ld.tables if "slow" in t[0])[2]
            row = next((x for x in t if x[0] == r["depth"]), None)
            C.eq(f"launch_depth slow depth {r['depth']} cycles", r["cycles"], nums(row[1])[0] if row else None)
            C.eq(f"launch_depth slow depth {r['depth']} stolen", r["stolen"] or 0, nums(row[3])[0] if row else None)
            continue
        t = next(t for t in ld.tables if t[0].startswith(r["point"].replace("×", "x") + ", link on"))[2]
        row = next((x for x in t if x[0] == r["dispatch"] and x[1] == "1"), None)
        cell = row[1 + DEPTHS.index(int(r["depth"])) + 1] if row else ""
        ns = nums(cell)
        C.eq(f"launch_depth {r['point']} {r['dispatch']} depth {r['depth']} cycles", r["cycles"], ns[0] if ns else None)
        C.eq(f"launch_depth {r['point']} {r['dispatch']} depth {r['depth']} idle", float(r["idle %"]),
             ns[1] if len(ns) > 1 else None, tol=0.005)
    # 23. chain_length
    cl = Note("results/runs/chain_length/notes/tables.md")
    clt = cl.tables[0][2]
    for r in read_data("chain_length"):
        row = next((x for x in clt if x[0] == r["chain"] and x[1] == r["dispatch"]), None)
        if r["build"] == "no boundary":
            C.eq(f"chain_length {r['chain']} {r['dispatch']} cycles/kernel", r["cycles per kernel"],
                 nums(row[2])[0] if row else None)
            continue
        col = 6 if "host" in r["build"] else 4
        ns = nums(row[col]) if row else []
        C.eq(f"chain_length {r['chain']} {r['build']} share", round(float(r["boundary share %"]), 2),
             ns[0] if ns else None, tol=0.006)
        C.eq(f"chain_length {r['chain']} {r['build']} boundary cycles", r["boundary cycles"],
             ns[1] if len(ns) > 1 else None)
    print(f"\n== check: {C.n} plotted values compared with the notes, {len(C.bad)} not matching or not quoted")
    for b in C.bad:
        print("  " + b)
    return C
