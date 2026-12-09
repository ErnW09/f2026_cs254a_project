#!/usr/bin/env python3
"""Draw where a monolithic Vortex is cut into a hub die and compute chiplets.

Writes chiplet_cut.svg next to this script, then renders chiplet_cut.png
(2x) and chiplet_cut.pdf with headless Chrome. Standard library only.

    python3 visualizations/chiplet_cut/make_figure.py            # svg + png + pdf
    python3 visualizations/chiplet_cut/make_figure.py --svg-only

The tree is SimX's object tree (Processor -> Cluster -> Socket -> Core) at
the study's settings: SOCKET_SIZE = 1, 4 warps x 4 threads, 2 launch credits,
4 cores per cluster (the 2x4 and 4x4 design points). The links are the ones
processor.cpp inserts: kmu-link-{req,credit,done}<core> on the control path and
data-link-{req,rsp}<cluster>-<port> between each L2 and the L3.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from html import escape

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "chiplet_cut"

# Palette shared with scripts/plot_results.py.
INK, INK2 = "#191919", "#666666"
LINE = "#c2c2c2"
CTRL, CTRL_FILL, CTRL_TINT = "#257de0", "#eef5fe", "#cce3fd"
MEM, MEM_FILL = "#6a4ce2", "#f2effd"
CUT = "#d62f3c"
HUB_BAND = "#f5f7fb"
FONT = "DejaVu Sans, Verdana, Arial, Helvetica, sans-serif"

W, H = 1600, 1050

# Vertical layout.
PROC_Y, PROC_B = 102, 842          # processor (monolithic die) box
HUB_Y, HUB_B = 164, 252            # hub-level component boxes
DATA_CH = 284                      # horizontal data channel (L3 -> each cluster)
CTRL_CH = 308                      # horizontal control channel (KMU -> each cluster)
CUT_Y = 336                        # the cut
CL_Y, CL_B = 364, 826              # cluster boxes
L2_Y, L2_B = 400, 446
SK_Y, SK_B = 464, 776              # socket boxes
BUS_Y = 804                        # launch bus inside a cluster

# Horizontal layout.
PROC_X, PROC_R = 64, 1580
CLUSTERS = [(80, 690), (714, 1324)]          # expanded clusters 0 and 1
REST = (1350, 1564)                          # clusters 2 .. C-1, collapsed
GUTTER = 44                                  # left gutter of a cluster: control drop
DATA_AT = 0.75                               # data drop, as a fraction of cluster width


class Svg:
    def __init__(self, w=None, h=None, title="Cutting a monolithic Vortex into chiplets"):
        self.out = []
        self.w, self.h, self.title = w or W, h or H, title

    def add(self, s):
        self.out.append(s)

    def rect(self, x, y, w, h, fill="none", stroke=LINE, sw=1.2, rx=6, dash=None, extra=""):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" '
                 f'fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}{extra}/>')

    def line(self, x1, y1, x2, y2, stroke=INK2, sw=1.5, dash=None, cap="butt", marker=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        m = f' marker-end="url(#{marker})"' if marker else ""
        self.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" '
                 f'stroke-width="{sw}" stroke-linecap="{cap}"{d}{m}/>')

    def poly(self, pts, stroke=INK2, sw=1.5, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        p = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
        self.add(f'<polyline points="{p}" fill="none" stroke="{stroke}" stroke-width="{sw}" '
                 f'stroke-linejoin="round"{d}/>')

    def text(self, x, y, s, size=12, fill=INK, weight="normal", anchor="start", style="normal",
             rotate=None, spacing=None, halo=False):
        r = f' transform="rotate({rotate} {x:.1f} {y:.1f})"' if rotate is not None else ""
        ls = f' letter-spacing="{spacing}"' if spacing else ""
        h = (' paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"'
             if halo else "")
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" '
                 f'font-weight="{weight}" font-style="{style}" text-anchor="{anchor}"{ls}{r}{h}>'
                 f'{escape(s)}</text>')

    def lines(self, x, y, rows, size=12, gap=None, **kw):
        gap = gap or size * 1.32
        for i, s in enumerate(rows):
            self.text(x, y + i * gap, s, size=size, **kw)

    def dot(self, x, y, color, r=6):
        self.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#ffffff" stroke="{color}" '
                 f'stroke-width="{r * 0.43:.1f}"/>')
        self.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r * 0.37:.1f}" fill="{color}"/>')

    def svg(self):
        W, H = self.w, self.h
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
                f'viewBox="0 0 {W} {H}" font-family="{FONT}">\n'
                f'<title>{escape(self.title)}</title>\n'
                '<defs>\n'
                f'  <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{INK2}"/></marker>\n'
                f'  <marker id="arr-ctrl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" '
                f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{CTRL}"/></marker>\n'
                '</defs>\n'
                f'<rect width="{W}" height="{H}" fill="#ffffff"/>\n')
        return head + "\n".join(self.out) + "\n</svg>\n"


def box(g, x, y, w, h, title, sub=(), kind="plain", tsize=13, ssize=11, top=None):
    """A component box with a bold title and centred sub-lines."""
    fill, stroke = {"ctrl": (CTRL_FILL, CTRL), "mem": (MEM_FILL, MEM),
                    "plain": ("#ffffff", "#a9a9a9"), "muted": ("#f4f4f4", "#b5b5b5")}[kind]
    g.rect(x, y, w, h, fill=fill, stroke=stroke, sw=1.5 if kind in ("ctrl", "mem") else 1.2, rx=6,
           dash="5 3" if kind == "muted" else None)
    n = 1 + len(sub)
    block = tsize + (n - 1) * ssize * 1.32
    ty = (top if top is not None else y + (h - block) / 2) + tsize * 0.8
    tcol = {"ctrl": CTRL, "mem": MEM}.get(kind, INK)
    g.text(x + w / 2, ty, title, size=tsize, weight="bold", anchor="middle", fill=tcol if kind != "muted" else INK2)
    for i, s in enumerate(sub):
        g.text(x + w / 2, ty + tsize * 0.45 + ssize * (0.95 + 1.32 * i), s, size=ssize, anchor="middle", fill=INK2)


def hub(g):
    # band above the cut
    g.rect(PROC_X, PROC_Y, PROC_R - PROC_X, CUT_Y - PROC_Y, fill=HUB_BAND, stroke="none", rx=0)
    g.text(PROC_X + 14, PROC_Y + 20, "Processor (ProcessorImpl): one monolithic die before the cut",
           size=12.5, weight="bold", fill=INK2)

    # coordinator group: CP + KMU
    g.rect(76, 136, 450, 128, fill="none", stroke=CTRL, sw=1.1, rx=9, dash="4 3")
    g.text(88, 152, "COORDINATOR", size=10.5, weight="bold", fill=CTRL, spacing=1.2)
    box(g, 90, HUB_Y, 178, HUB_B - HUB_Y, "Command processor",
        ("host command queue", "DCR writes, kernel start", "DMA into the L3"), kind="ctrl")
    box(g, 316, HUB_Y, 196, HUB_B - HUB_Y, "KMU",
        ("one CTA per cycle,", "round-robin to the next", "core with a free credit"), kind="ctrl")
    g.line(268, 208, 314, 208, stroke=CTRL, sw=1.6, marker="arr-ctrl")
    g.text(291, 201, "start", size=10, anchor="middle", fill=CTRL)

    # global barrier
    box(g, 610, HUB_Y, 260, HUB_B - HUB_Y, "Global barrier (GbarUnit)",
        ("arrive / resume with every cluster;", "crosses the cut too, but SimX", "wires it with no link delay"),
        kind="muted", tsize=12.5)

    # hub memory group: L3 + DRAM
    g.rect(1066, 136, 500, 128, fill="none", stroke=MEM, sw=1.1, rx=9, dash="4 3")
    g.text(1078, 152, "HUB MEMORY (main configuration)", size=10.5, weight="bold", fill=MEM, spacing=1.2)
    box(g, 1080, HUB_Y, 214, HUB_B - HUB_Y, "L3 cache", ("shared by every cluster", "2 MB"), kind="mem")
    box(g, 1340, HUB_Y, 212, HUB_B - HUB_Y, "DRAM", ("DramSim model",), kind="mem")
    g.line(1294, 208, 1340, 208, stroke=MEM, sw=1.6)


def cluster_drops(x0, x1, data_x=None):
    """Control drop x (in the left gutter) and data drop x (into the L2)."""
    return x0 + 16, (data_x if data_x is not None else x0 + DATA_AT * (x1 - x0))


def cluster(g, idx, x0, x1):
    w = x1 - x0
    cx, dx = cluster_drops(x0, x1)
    g.rect(x0, CL_Y, w, CL_B - CL_Y, fill="#fbfbfb", stroke="#8f8f8f", sw=1.4, rx=8)
    g.text(x0 + GUTTER, CL_Y + 22, f"Cluster {idx}", size=13.5, weight="bold")
    g.text(x0 + GUTTER + 78, CL_Y + 22, f"→ compute chiplet {idx}", size=12.5, fill=INK2)

    # L2
    lx0, lx1 = x0 + GUTTER, x1 - 14
    g.rect(lx0, L2_Y, lx1 - lx0, L2_B - L2_Y, fill=MEM_FILL, stroke=MEM, sw=1.5, rx=6)
    g.text(lx0 + 14, L2_Y + 20, "L2 cache", size=13, weight="bold", fill=MEM)
    g.text(lx0 + 14, L2_Y + 37, "private to the cluster, write-through, 2 memory ports", size=11, fill=INK2)

    # sockets
    n, gap = 4, 12
    sw_ = (lx1 - lx0 - gap * (n - 1)) / n
    stubs = []
    for s in range(n):
        sx = lx0 + s * (sw_ + gap)
        g.rect(sx, SK_Y, sw_, SK_B - SK_Y, fill="#ffffff", stroke=LINE, sw=1.2, rx=6)
        g.text(sx + 8, SK_B - 8, f"Socket {s}", size=10.5, fill=INK2)
        # L1 I$ / D$ and their L2 requests
        bw = (sw_ - 24) / 2
        for k, lab in enumerate(("L1 I$", "L1 D$")):
            bx = sx + 8 + k * (bw + 8)
            g.line(bx + bw / 2, SK_Y + 8, bx + bw / 2, L2_B, stroke=MEM, sw=1.3)
            g.rect(bx, SK_Y + 8, bw, 32, fill=MEM_FILL, stroke=MEM, sw=1.2, rx=4)
            g.text(bx + bw / 2, SK_Y + 29, lab, size=10.5, anchor="middle", fill=MEM, weight="bold")
        # core
        kx, kw, ky, kb = sx + 7, sw_ - 14, SK_Y + 52, SK_B - 24
        g.rect(kx, ky, kw, kb - ky, fill="#f6f6f6", stroke="#9a9a9a", sw=1.2, rx=5)
        g.text(kx + 8, ky + 17, f"Core {s}", size=11.5, weight="bold")
        ix, iw = kx + 6, kw - 12
        g.rect(ix, ky + 26, iw, 92, fill="#ffffff", stroke=LINE, sw=1, rx=4)
        g.lines(ix + iw / 2, ky + 46, ["SIMT pipeline", "4 warps", "× 4 threads", "fetch → commit"],
                size=10.2, anchor="middle", fill=INK2, gap=15.5)
        g.rect(ix, ky + 126, iw, 30, fill="#ffffff", stroke=LINE, sw=1, rx=4)
        g.text(ix + iw / 2, ky + 145, "local memory", size=10.2, anchor="middle", fill=INK2)
        dy, db = ky + 164, kb - 6
        g.rect(ix, dy, iw, db - dy, fill=CTRL_FILL, stroke=CTRL, sw=1.5, rx=4)
        g.text(ix + iw / 2, dy + 18, "CTA", size=11, anchor="middle", fill=CTRL, weight="bold")
        g.text(ix + iw / 2, dy + 32, "dispatcher", size=11, anchor="middle", fill=CTRL, weight="bold")
        g.text(ix + iw / 2, dy + 48, "buffer: 2 CTAs", size=10, anchor="middle", fill=INK2)
        stubs.append((sx + sw_ * 0.72, db))

    # launch bus: gutter drop -> bus -> one stub per core
    g.line(cx, CTRL_CH, cx, BUS_Y, stroke=CTRL, sw=3.2)
    g.line(cx, BUS_Y, stubs[-1][0], BUS_Y, stroke=CTRL, sw=3.2, cap="round")
    for (x, yb) in stubs:
        g.line(x, BUS_Y, x, yb + 2, stroke=CTRL, sw=2, marker="arr-ctrl")
    g.text(x0 + 33, (SK_Y + SK_B) / 2 + 12, "KMU lanes, one per core: CTAs ↓, credits + completions ↑",
           size=10.5, anchor="middle", fill=CTRL, rotate=-90)

    # data drop into the L2
    g.line(dx, DATA_CH, dx, L2_Y, stroke=MEM, sw=3.6)
    g.text(dx - 9, CL_Y + 25, "misses, write-throughs ↑   fills ↓", size=10.5, anchor="end", fill=MEM)
    return cx, dx


def rest(g, x0, x1):
    """Clusters 2 .. C-1, collapsed: present only in the 4-chiplet builds."""
    w = x1 - x0
    cx, dx = cluster_drops(x0, x1, data_x=x1 - 26)
    for off in (8, 4):
        g.rect(x0 + off, CL_Y + off, w, CL_B - CL_Y, fill="#ffffff", stroke="#c4c4c4", sw=1.1, rx=8)
    g.rect(x0, CL_Y, w, CL_B - CL_Y, fill="#fbfbfb", stroke="#8f8f8f", sw=1.4, rx=8, dash="6 4")
    g.text(x0 + GUTTER, CL_Y + 22, "Clusters 2…C−1", size=13, weight="bold")
    lx0, lx1 = x0 + GUTTER, x1 - 14
    g.rect(lx0, L2_Y, lx1 - lx0, L2_B - L2_Y, fill=MEM_FILL, stroke=MEM, sw=1.5, rx=6)
    g.text(lx0 + 10, L2_Y + 20, "L2 cache", size=13, weight="bold", fill=MEM)
    g.lines(lx0 + (lx1 - lx0) / 2, 500, ["→ compute chiplets", "2 … C−1", "",
                                          "same contents as", "cluster 0", "",
                                          "only in the", "4-chiplet builds"],
            size=11.5, anchor="middle", fill=INK2, gap=17)
    # four core glyphs and their bus
    n, gap = 4, 8
    cw = (lx1 - lx0 - gap * (n - 1)) / n
    stubs = []
    for s in range(n):
        bx = lx0 + s * (cw + gap)
        g.rect(bx, SK_B - 92, cw, 64, fill="#f6f6f6", stroke="#9a9a9a", sw=1.1, rx=4)
        g.text(bx + cw / 2, SK_B - 68, "core", size=10, anchor="middle", fill=INK2)
        g.rect(bx + 4, SK_B - 58, cw - 8, 22, fill=CTRL_FILL, stroke=CTRL, sw=1.2, rx=3)
        stubs.append(bx + cw / 2)
    g.line(cx, CTRL_CH, cx, BUS_Y, stroke=CTRL, sw=3.2)
    g.line(cx, BUS_Y, stubs[-1], BUS_Y, stroke=CTRL, sw=3.2, cap="round")
    for x in stubs:
        g.line(x, BUS_Y, x, SK_B - 34, stroke=CTRL, sw=2, marker="arr-ctrl")
    g.line(dx, DATA_CH, dx, L2_Y, stroke=MEM, sw=3.6)
    return cx, dx


def legend(g):
    y = PROC_B + 34
    cols = [
        (64, "cut", "The cut", [
            "Processor-level units stay on the hub die.",
            "Each cluster, with everything inside it (L2,",
            "sockets, L1s, cores), becomes one compute chiplet."]),
        (584, "ctrl", "Control link: one lane per core", [
            "Out: CTA messages (kmu_req_t) from the KMU.",
            "Back: launch credits, and CTA completions",
            "when VX_CFG_KERNEL_BOUNDARY = 1.",
            "VX_CFG_KMU_LINK_LATENCY cycles each way."]),
        (1094, "mem", "Data link: one per L2 memory port", [
            "Out: L2 misses and write-throughs to the L3.",
            "Back: fills. VX_CFG_DATA_LINK_LATENCY cycles per",
            "crossing, VX_CFG_DATA_LINK_BW B/cycle per chiplet."]),
    ]
    for x, kind, title, body in cols:
        if kind == "cut":
            g.line(x, y - 4, x + 34, y - 4, stroke=CUT, sw=3, dash="9 5")
        else:
            col = CTRL if kind == "ctrl" else MEM
            g.line(x, y - 4, x + 34, y - 4, stroke=col, sw=3.4)
            g.dot(x + 17, y - 4, col)
        g.text(x + 44, y, title, size=13, weight="bold")
        g.lines(x + 44, y + 19, body, size=11.5, fill=INK2, gap=16)

    notes = [
        "Stays on one die: command processor → KMU, its DMA into the L3, and L3 → DRAM on the hub; "
        "core ↔ L1 ↔ L2 inside each chiplet.",
        "Same cut, other builds: the local-view baseline adds a KMU to every chiplet below the line, so only a "
        "per-kernel descriptor and the kernel-done barrier cross; per-chiplet memory",
        "(D9) moves an L3 slice and a DRAM into every chiplet and leaves only the coordinator on the hub. "
        "The monolithic reference is this tree with the links at stock settings",
        "(KMU link 1 cycle, data link off). Drawn at 4 cores per cluster, SOCKET_SIZE = 1. "
        "Source: sim/simx/processor.cpp, cluster.cpp, socket.cpp (Vortex cs254a/chiplet-r2).",
    ]
    g.lines(64, y + 100, notes, size=11, fill=INK2, gap=16)


def draw():
    g = Svg()
    g.text(64, 40, "Where a monolithic Vortex is cut into chiplets", size=21, weight="bold")
    g.text(64, 64, "SimX's hierarchy, Processor → Cluster → Socket → Core. The cut runs along every "
                   "cluster boundary: processor-level units become the hub die, each cluster becomes a",
           size=13, fill=INK2)
    g.text(64, 82, "compute chiplet, and the wires it severs become the control link (KMU ↔ every core) "
                   "and the data link (every L2 ↔ the L3).", size=13, fill=INK2)

    # left-margin region labels
    g.text(38, (PROC_Y + CUT_Y) / 2, "HUB DIE", size=12, weight="bold", fill=INK2, anchor="middle",
           rotate=-90, spacing=2)
    g.text(38, (CUT_Y + PROC_B) / 2, "COMPUTE CHIPLETS", size=12, weight="bold", fill=INK2, anchor="middle",
           rotate=-90, spacing=2)

    hub(g)
    drops = [cluster(g, i, x0, x1) for i, (x0, x1) in enumerate(CLUSTERS)]
    drops.append(rest(g, *REST))

    # channels from the KMU and the L3 to every cluster
    ctrl_xs = [c for c, _ in drops]
    data_xs = [d for _, d in drops]
    kmu_x, l3_x = 316 + 98, 1080 + 107
    g.line(kmu_x, HUB_B, kmu_x, CTRL_CH, stroke=CTRL, sw=3.2)
    g.line(min(ctrl_xs), CTRL_CH, max(ctrl_xs), CTRL_CH, stroke=CTRL, sw=3.2, cap="round")
    g.line(l3_x, HUB_B, l3_x, DATA_CH, stroke=MEM, sw=3.6)
    g.line(min(data_xs), DATA_CH, max(data_xs + [l3_x]), DATA_CH, stroke=MEM, sw=3.6, cap="round")
    # data drops pass over the control channel: open a gap in it, then redraw the drop
    for x in data_xs:
        if min(ctrl_xs) < x < max(ctrl_xs):
            g.rect(x - 7, CTRL_CH - 4, 14, 8, fill=HUB_BAND, stroke="none", rx=0)
            g.line(x, DATA_CH, x, CUT_Y, stroke=MEM, sw=3.6)

    # processor outline on top of the bands
    g.rect(PROC_X, PROC_Y, PROC_R - PROC_X, PROC_B - PROC_Y, fill="none", stroke="#555555", sw=2, rx=10)

    # the cut: across the die, then down between the clusters
    g.line(14, CUT_Y, W - 10, CUT_Y, stroke="#ffffff", sw=7)
    for x in ctrl_xs:
        g.line(x, CUT_Y - 5, x, CUT_Y + 5, stroke=CTRL, sw=3.2)
    for x in data_xs:
        g.line(x, CUT_Y - 5, x, CUT_Y + 5, stroke=MEM, sw=3.6)
    g.line(14, CUT_Y, W - 10, CUT_Y, stroke=CUT, sw=3.2, dash="12 6")
    for xa, xb in ((CLUSTERS[0][1], CLUSTERS[1][0]), (CLUSTERS[1][1], REST[0])):
        xm = (xa + xb) / 2
        g.line(xm, CUT_Y, xm, PROC_B + 8, stroke=CUT, sw=3.2, dash="12 6")
    g.text(16, CUT_Y + 8, "✂", size=24, fill=CUT, anchor="start")
    g.text((CLUSTERS[1][0] + 16 + cluster_drops(*CLUSTERS[1])[1]) / 2, CUT_Y + 19,
           "the cut: every cluster boundary becomes a die edge", size=11.5,
           fill=CUT, weight="bold", anchor="middle", style="italic")

    # where each link sits
    for x, kind in [(x, "ctrl") for x in ctrl_xs] + [(x, "mem") for x in data_xs]:
        col = CTRL if kind == "ctrl" else MEM
        g.dot(x, CUT_Y, col)
        right = x + 90 < PROC_R          # label right of the crossing unless it would leave the die
        g.text(x + 10 if right else x - 10, CUT_Y - 8, "control link" if kind == "ctrl" else "data link",
               size=11, weight="bold", fill=col, halo=True, anchor="start" if right else "end")

    legend(g)
    return g.svg()


def chrome():
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        p = shutil.which(name)
        if p:
            return p
    return None


def render(svg_path, w=W, h=H):
    """Render svg_path to a 2x PNG and a one-page PDF beside it."""
    W, H = w, h
    exe = chrome()
    if not exe:
        print("no Chrome/Chromium on PATH: wrote the SVG only", file=sys.stderr)
        return
    png = os.path.splitext(svg_path)[0] + ".png"
    pdf = os.path.splitext(svg_path)[0] + ".pdf"
    with tempfile.TemporaryDirectory() as tmp:
        page = os.path.join(tmp, "page.html")
        with open(svg_path) as f:
            body = f.read()
        with open(page, "w") as f:
            f.write(f"<!doctype html><html><head><meta charset='utf-8'><style>"
                    f"@page{{size:{W}px {H}px;margin:0}}html,body{{margin:0;padding:0;background:#fff}}"
                    f"svg{{display:block}}</style></head><body>{body}</body></html>")
        common = [exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                  f"--user-data-dir={os.path.join(tmp, 'profile')}"]
        subprocess.run(common + [f"--window-size={W},{H}", "--force-device-scale-factor=2",
                                 f"--screenshot={png}", "file://" + page],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(common + ["--no-pdf-header-footer", f"--print-to-pdf={pdf}", "file://" + page],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print("wrote", png)
    print("wrote", pdf)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--svg-only", action="store_true", help="skip the PNG and PDF")
    args = ap.parse_args()
    svg_path = os.path.join(HERE, NAME + ".svg")
    with open(svg_path, "w") as f:
        f.write(draw())
    print("wrote", svg_path)
    if not args.svg_only:
        render(svg_path)


if __name__ == "__main__":
    main()
