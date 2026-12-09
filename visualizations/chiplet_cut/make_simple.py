#!/usr/bin/env python3
"""Presentation version: where a monolithic Vortex is cut, hub vs per-chiplet memory.

A 1920x1080 slide figure, two panels with the same layout. The hub die is one band
above the cut, holding the coordinator and the hub's part of the memory system:
  (a) hub memory: the shared L3 and DRAM sit on the hub, so every L2 miss crosses
      the data link;
  (b) per-chiplet memory: each chiplet owns an L3 slice and a DRAM, the hub only
      routes, and only remote pages cross the data link, twice, through the hub
      (VX_CFG_MEM_REMOTE_HOPS = 2).

Writes chiplet_cut_simple.svg, .png (2x) and .pdf next to this script.

    python3 visualizations/chiplet_cut/make_simple.py
    python3 visualizations/chiplet_cut/make_simple.py --svg-only

The detailed figure (every SimX level and the exact link objects) is make_figure.py.
"""
import argparse
import os

from make_figure import (CTRL, CTRL_FILL, CUT, HERE, HUB_BAND, INK, INK2, MEM, MEM_FILL, Svg, escape,
                         render)

NAME = "chiplet_cut_simple"
W, H = 1920, 1080
PW = 870                                   # panel width
PANELS = [(60, "hub"), (990, "per-chiplet")]
SLICE_FILL = "#e4dcfb"

# Vertical layout, shared by both panels down to the L2.
PHEAD_Y, PCAP_Y = 184, 216                 # panel title, one-line takeaway
PROC_Y = 240                               # top of the die
MEMBAR_Y, MEMBAR_B = 280, 350              # hub memory (a) or hub router (b)
COORD_Y, COORD_B = 380, 460
CTRL_CH = 490                              # KMU -> clusters
CUT_Y = 520
CL_Y = 548
FAN_Y = 612
CORE_Y, CORE_B = 632, 722
L2_Y, L2_B = 752, 808
SLICE_Y, SLICE_B = 828, 898                # (b) only
CL_B = {"hub": 834, "per-chiplet": 924}
PROC_B = {"hub": 860, "per-chiplet": 950}
LEGEND_Y = 1046

GUTTER = 40                                # outer side of a cluster: its data line


def tspans(g, x, y, parts, anchor="start"):
    """One <text> line made of (text, size, weight, fill, dx) runs."""
    runs = "".join(f'<tspan font-size="{size}" font-weight="{weight}" fill="{fill}"'
                   + (f' dx="{dx}"' if dx else "") + f'>{escape(s)}</tspan>'
                   for s, size, weight, fill, dx in parts)
    g.add(f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}">{runs}</text>')


def titled_box(g, x, y, w, h, title, sub, fill, stroke, tcol, tsize=26, ssize=18, sw=2, dash=None):
    g.rect(x, y, w, h, fill=fill, stroke=stroke, sw=sw, rx=10, dash=dash)
    block = tsize + (ssize * 1.35 if sub else 0)
    ty = y + (h - block) / 2 + tsize * 0.82
    g.text(x + w / 2, ty, title, size=tsize, weight="bold", fill=tcol, anchor="middle")
    if sub:
        g.text(x + w / 2, ty + ssize * 1.45, sub, size=ssize, fill=INK2, anchor="middle")


def panel(g, px, mode):
    hub = mode == "hub"
    mid = px + PW / 2
    proc_b, cl_b = PROC_B[mode], CL_B[mode]
    data_dash = None if hub else "10 6"

    if hub:
        tspans(g, px, PHEAD_Y, [("(a) Hub memory", 30, "bold", INK, 0),
                                ("main configuration", 20, "normal", INK2, 16)])
        g.text(px, PCAP_Y, "Every L2 miss crosses the data link to the shared L3 on the hub.", size=20, fill=INK2)
    else:
        tspans(g, px, PHEAD_Y, [("(b) Per-chiplet memory", 30, "bold", INK, 0),
                                ("each chiplet owns an L3 slice + DRAM", 20, "normal", INK2, 16)])
        g.text(px, PCAP_Y, "Local pages stay on the chiplet. Remote pages cross twice, through the hub.",
               size=20, fill=INK2)

    # the die; the hub is the tinted band above the cut
    g.rect(px, PROC_Y, PW, CUT_Y - PROC_Y, fill=HUB_BAND, stroke="none", rx=0)
    g.text(px + 18, PROC_Y + 27, "HUB DIE", size=15, weight="bold", fill=INK2, spacing=1.5)
    g.text(px + PW - 18, PROC_Y + 27, "one Vortex processor before the cut", size=16, fill=INK2,
           anchor="end", style="italic")

    # the hub's part of the memory system: a bar the data lines hang from
    if hub:
        titled_box(g, px + 30, MEMBAR_Y, PW - 60, MEMBAR_B - MEMBAR_Y, "Shared L3 + DRAM",
                   "one copy for every chiplet", MEM_FILL, MEM, MEM, tsize=24, ssize=17)
    else:
        titled_box(g, px + 30, MEMBAR_Y, PW - 60, MEMBAR_B - MEMBAR_Y, "Hub router",
                   "sends remote pages to their home chiplet", "#ffffff", MEM, MEM, tsize=24, ssize=17, sw=1.8)

    # coordinator
    titled_box(g, mid - 200, COORD_Y, 400, COORD_B - COORD_Y, "Coordinator", "command processor + KMU",
               CTRL_FILL, CTRL, CTRL)

    # clusters: cluster 0 has its data line on the left edge, cluster 1 on the right
    cw, gap = (PW - 60 - 50) / 2, 50
    ctrl_xs, data_xs = [], []
    for i in range(2):
        x0 = px + 30 + i * (cw + gap)
        x1 = x0 + cw
        left = x0 + (GUTTER if i == 0 else 18)
        right = x1 - (18 if i == 0 else GUTTER)
        inner = right - left
        g.rect(x0, CL_Y, cw, cl_b - CL_Y, fill="#fbfbfb", stroke="#8f8f8f", sw=1.8, rx=12)
        tspans(g, left, CL_Y + 34, [(f"Cluster {i}", 22, "bold", INK, 0),
                                    (f"= chiplet {i}", 20, "normal", INK2, 10)])
        corew = (inner - 36) / 4
        centres = []
        for k in range(4):
            cx = left + k * (corew + 12)
            centres.append(cx + corew / 2)
            g.line(cx + corew / 2, CORE_B, cx + corew / 2, L2_Y, stroke=MEM, sw=1.8)
            g.rect(cx, CORE_Y, corew, CORE_B - CORE_Y, fill="#f6f6f6", stroke="#9a9a9a", sw=1.4, rx=7)
            g.text(cx + corew / 2, CORE_Y + 40, "Core", size=19, weight="bold", anchor="middle")
            g.text(cx + corew / 2, CORE_Y + 65, "+ L1", size=16, fill=INK2, anchor="middle")
        g.rect(left, L2_Y, inner, L2_B - L2_Y, fill=MEM_FILL, stroke=MEM, sw=2, rx=8)
        g.text(left + inner / 2, L2_Y + 36, "L2 cache", size=21, weight="bold", fill=MEM, anchor="middle")
        if not hub:
            g.line(left + inner / 2, L2_B, left + inner / 2, SLICE_Y, stroke=MEM, sw=3)
            g.rect(left, SLICE_Y, inner, SLICE_B - SLICE_Y, fill=SLICE_FILL, stroke=MEM, sw=2.4, rx=8)
            g.text(left + inner / 2, SLICE_Y + 30, "L3 slice + DRAM", size=21, weight="bold", fill=MEM,
                   anchor="middle")
            g.text(left + inner / 2, SLICE_Y + 55, "home of this chiplet's pages", size=16, fill=INK2,
                   anchor="middle")

        # control: KMU -> every core of this cluster
        cx_drop = left + 0.8 * inner
        ctrl_xs.append(cx_drop)
        g.line(cx_drop, CTRL_CH, cx_drop, FAN_Y, stroke=CTRL, sw=3.6)
        g.line(centres[0], FAN_Y, centres[-1], FAN_Y, stroke=CTRL, sw=3.6, cap="round")
        for c in centres:
            g.line(c, FAN_Y, c, CORE_Y - 1, stroke=CTRL, sw=2.4, marker="arr-ctrl")

        # data: from the hub's memory bar down the cluster's outer edge into the L2
        # (and, per-chiplet, on to the L3 slice, where remote pages arrive)
        dx = x0 + 20 if i == 0 else x1 - 20
        edge = left if i == 0 else right
        data_xs.append(dx)
        taps = [(L2_Y + L2_B) / 2] + ([] if hub else [(SLICE_Y + SLICE_B) / 2])
        g.line(dx, MEMBAR_B, dx, taps[-1], stroke=MEM, sw=4, dash=data_dash)
        for ty in taps:
            g.line(dx, ty, edge, ty, stroke=MEM, sw=4, dash=data_dash)

    # coordinator -> both clusters
    g.line(mid, COORD_B, mid, CTRL_CH, stroke=CTRL, sw=3.6)
    g.line(min(ctrl_xs), CTRL_CH, max(ctrl_xs), CTRL_CH, stroke=CTRL, sw=3.6, cap="round")

    # die outline
    g.rect(px, PROC_Y, PW, proc_b - PROC_Y, fill="none", stroke="#555555", sw=2.4, rx=14)

    # the cut: across the die below the hub, then down between the clusters
    g.line(px - 10, CUT_Y, px + PW + 10, CUT_Y, stroke="#ffffff", sw=8)
    for x in ctrl_xs:
        g.line(x, CUT_Y - 6, x, CUT_Y + 6, stroke=CTRL, sw=3.6)
    for x in data_xs:
        g.line(x, CUT_Y - 6, x, CUT_Y + 6, stroke=MEM, sw=4)
    g.line(px - 10, CUT_Y, px + PW + 10, CUT_Y, stroke=CUT, sw=3.6, dash="14 7")
    g.line(mid, CUT_Y, mid, proc_b + 10, stroke=CUT, sw=3.6, dash="14 7")
    g.text(px - 38, CUT_Y + 8, "✂", size=24, fill=CUT)

    for x in ctrl_xs:
        g.dot(x, CUT_Y, CTRL, r=8)
    for x in data_xs:
        g.dot(x, CUT_Y, MEM, r=8)
    g.text(ctrl_xs[0] - 14, CUT_Y + 21, "control link", size=17, weight="bold", fill=CTRL, anchor="end")
    g.text(data_xs[0] + 14, CUT_Y - 9, "data link", size=17, weight="bold", fill=MEM)


def legend(g, y):
    x = 60
    g.line(x, y - 6, x + 46, y - 6, stroke=CUT, sw=3.6, dash="14 7")
    g.text(x + 58, y, "the cut: new die edges", size=19, fill=INK)
    x = 470
    g.line(x, y - 6, x + 46, y - 6, stroke=CTRL, sw=3.6)
    g.dot(x + 23, y - 6, CTRL, r=8)
    g.text(x + 58, y, "control link: CTAs out, credits back", size=19, fill=INK)
    x = 1000
    g.line(x, y - 6, x + 46, y - 6, stroke=MEM, sw=4)
    g.dot(x + 23, y - 6, MEM, r=8)
    g.text(x + 58, y, "data link: memory requests and fills", size=19, fill=INK)
    x = 1480
    g.line(x, y - 6, x + 46, y - 6, stroke=MEM, sw=4, dash="10 6")
    g.text(x + 58, y, "remote pages only", size=19, fill=INK)


def draw():
    g = Svg(W, H, title="Cutting a monolithic Vortex into chiplets: hub vs per-chiplet memory")
    g.text(60, 72, "Cutting a monolithic Vortex into chiplets", size=44, weight="bold")
    g.text(60, 112, "Each cluster becomes a compute chiplet; everything above the cut stays on the hub die. "
                    "Where the L3 and DRAM sit decides what crosses the data link.", size=22, fill=INK2)
    for px, mode in PANELS:
        panel(g, px, mode)
    legend(g, LEGEND_Y)
    return g.svg()


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--svg-only", action="store_true", help="skip the PNG and PDF")
    args = ap.parse_args()
    svg_path = os.path.join(HERE, NAME + ".svg")
    with open(svg_path, "w") as f:
        f.write(draw())
    print("wrote", svg_path)
    if not args.svg_only:
        render(svg_path, W, H)


if __name__ == "__main__":
    main()
