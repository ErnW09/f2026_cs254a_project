#!/usr/bin/env python3
"""Paper version: the chiplet cut, hub vs per-chiplet memory, one ACM column wide.

The same picture as make_simple.py (the slide version), redrawn for a single
column of a two-column ACM paper (acmart sigconf, \\columnwidth = 241 pt):
  (a) hub memory: the shared L3 and DRAM sit on the hub, so every L2 miss
      crosses the data link;
  (b) per-chiplet memory: each chiplet owns an L3 slice and a DRAM, the hub only
      routes, and only remote pages cross the data link, twice, through the hub.

The panels are stacked so each one gets the full column width. One SVG unit is
one point, and the page is 240 pt wide, so the sizes below are the sizes in
print when the figure is included at \\columnwidth. No text is under 6.5 pt.
The slide's title and takeaway sentences move to the LaTeX caption (README.md).

Writes chiplet_cut_column.svg, .pdf (vector, for \\includegraphics) and .png
(600 dpi preview) next to this script.

    python3 visualizations/chiplet_cut/make_column.py
    python3 visualizations/chiplet_cut/make_column.py --svg-only
"""
import argparse
import os
import subprocess
import sys
import tempfile
from html import escape

from make_figure import CTRL, CTRL_FILL, CUT, HERE, HUB_BAND, INK, INK2, MEM, MEM_FILL, Svg, chrome

NAME = "chiplet_cut_column"
FONT = "Liberation Sans, Arial, Helvetica, DejaVu Sans, sans-serif"
FONT_FILES = {"normal": "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
              "bold": "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"}
SLICE_FILL = "#e4dcfb"
MIN_TEXT = 6.5                              # pt: nothing in the figure is smaller

W = 240                                     # pt; 241 pt is \columnwidth, LaTeX scales the rest
DIE_X0, DIE_X1 = 10, 236                    # the die; the scissors sit left of it
INSET, GAP = 4, 10                          # die -> cluster, cluster -> cluster
GUTTER, PAD = 9, 4                          # cluster's outer side (its data line), inner side
CORE_GAP = 3

# Line weights, pt.
SW_DATA, SW_CTRL, SW_FAN, SW_CUT = 1.3, 1.1, 0.75, 1.0
DASH_CUT, DASH_REMOTE = "3.6 1.9", "2.6 1.6"
DOT_R = 2.4


# ---------------------------------------------------------------- text metrics

_fonts = {}


def text_w(s, size, weight="normal", spacing=0):
    """Width of s in pt, from the font Chrome will use (Liberation Sans)."""
    try:
        from PIL import ImageFont
    except ImportError:                     # no PIL: skip the fit checks
        return 0.0
    key = weight
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT_FILES[weight], 1000)
    return _fonts[key].getlength(s) / 1000 * size + spacing * len(s)


class Fig(Svg):
    """Svg in points, with every text's box recorded for the overlap check."""

    def __init__(self, w, h, title):
        super().__init__(w, h, title=title)
        self.boxes = []                      # (x0, y0, x1, y1, text)

    def text(self, x, y, s, size=12, fill=INK, weight="normal", anchor="start", style="normal",
             rotate=None, spacing=None, halo=False):
        assert size >= MIN_TEXT, f"{s!r} at {size} pt"
        w = text_w(s, size, weight, spacing or 0)
        x0 = {"start": x, "middle": x - w / 2, "end": x - w}[anchor]
        self.boxes.append((x0, y - 0.72 * size, x0 + w, y + 0.21 * size, s))
        super().text(x, y, s, size=size, fill=fill, weight=weight, anchor=anchor, style=style,
                     rotate=rotate, spacing=spacing, halo=halo)

    def runs(self, x, y, parts, anchor="start"):
        """One line of (text, size, weight, fill) runs, the gap before each run a space."""
        widths = [text_w(s, size, wt) for s, size, wt, _ in parts]
        gaps = [0] + [2.6] * (len(parts) - 1)
        total = sum(widths) + sum(gaps)
        x = {"start": x, "middle": x - total / 2, "end": x - total}[anchor]
        for (s, size, wt, fill), w, gp in zip(parts, widths, gaps):
            x += gp
            self.text(x, y, s, size=size, weight=wt, fill=fill)
            x += w
        return total

    def check(self):
        """Fail if two labels overlap or one leaves the page."""
        bad = []
        for i, (a0, b0, a1, b1, s) in enumerate(self.boxes):
            if a0 < -0.01 or a1 > self.w + 0.01:
                bad.append(f"off the page: {s!r} ({a0:.1f}..{a1:.1f})")
            for c0, d0, c1, d1, t in self.boxes[i + 1:]:
                if a0 < c1 - 0.3 and c0 < a1 - 0.3 and b0 < d1 - 0.3 and d0 < b1 - 0.3:
                    bad.append(f"overlap: {s!r} and {t!r}")
        if bad:
            sys.exit("layout check failed:\n  " + "\n  ".join(bad))

    def svg(self):
        # width/height in CSS px (0.75 pt each) so that one viewBox unit prints as one point
        w_px, h_px = self.w * 4 / 3, self.h * 4 / 3
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w_px:g}" height="{h_px:g}" '
                f'viewBox="0 0 {self.w} {self.h}" font-family="{FONT}">\n'
                f'<title>{escape(self.title)}</title>\n'
                '<defs>\n'
                f'  <marker id="arr-ctrl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.6" '
                f'markerHeight="4.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" '
                f'fill="{CTRL}"/></marker>\n'
                '</defs>\n'
                f'<rect width="{self.w}" height="{self.h}" fill="#ffffff"/>\n')
        return head + "\n".join(self.out) + "\n</svg>\n"


def box(g, x, y, w, h, title, sub, fill, stroke, tcol, tsize=7.5, ssize=6.5, sw=0.8, inline=True):
    """A rounded box: bold title, grey qualifier beside it (inline) or under it."""
    g.rect(x, y, w, h, fill=fill, stroke=stroke, sw=sw, rx=2.6)
    if inline or not sub:
        parts = [(title, tsize, "bold", tcol)] + ([(sub, ssize, "normal", INK2)] if sub else [])
        need = g.runs(x + w / 2, y + h / 2 + tsize * 0.36, parts, anchor="middle")
    else:
        block = tsize * 0.72 + 2.2 + ssize * 0.72
        ty = y + (h - block) / 2 + tsize * 0.72
        g.text(x + w / 2, ty, title, size=tsize, weight="bold", fill=tcol, anchor="middle")
        g.text(x + w / 2, ty + 2.2 + ssize * 0.72 + 0.4, sub, size=ssize, fill=INK2, anchor="middle")
        need = max(text_w(title, tsize, "bold"), text_w(sub, ssize))
    assert need <= w - 4, f"{title!r} needs {need:.1f} pt in a {w:.1f} pt box"


# ---------------------------------------------------------------- one panel

def panel(g, top, mode):
    """Draw one panel with its heading baseline-aligned under `top`; return its bottom."""
    hub = mode == "hub"
    mid = (DIE_X0 + DIE_X1) / 2
    data_dash = None if hub else DASH_REMOTE

    # vertical layout, top to bottom
    head_y = top + 8.5
    die_y = top + 12.5
    bar_y, bar_b = die_y + 4, die_y + 18                # hub memory (a) or hub router (b)
    coord_y, coord_b = bar_b + 5, bar_b + 19
    ctrl_ch = coord_b + 6                                # KMU -> clusters
    cut_y = ctrl_ch + 6.5
    cl_y = cut_y + 4.5
    title_y = cl_y + 8.8
    fan_y = cl_y + 13
    core_y, core_b = fan_y + 4.6, fan_y + 4.6 + 19
    l2_y, l2_b = core_b + 5, core_b + 17
    slice_y, slice_b = l2_b + 5, l2_b + 25              # (b) only
    cl_b = (l2_b if hub else slice_b) + 4
    die_b = cl_b + 4

    if hub:
        g.runs(DIE_X0, head_y, [("(a) Hub memory", 8.5, "bold", INK),
                                ("main configuration", 7, "normal", INK2)])
    else:
        g.runs(DIE_X0, head_y, [("(b) Per-chiplet memory", 8.5, "bold", INK),
                                ("each chiplet owns an L3 slice + DRAM", 7, "normal", INK2)])

    # the die; the hub is the tinted band above the cut
    g.rect(DIE_X0, die_y, DIE_X1 - DIE_X0, cut_y - die_y, fill=HUB_BAND, stroke="none", rx=0)

    # clusters 0 and 1: geometry first, the hub's lines need the drop positions
    cw = (DIE_X1 - DIE_X0 - 2 * INSET - GAP) / 2
    clusters = []
    for i in range(2):
        x0 = DIE_X0 + INSET + i * (cw + GAP)
        x1 = x0 + cw
        left = x0 + (GUTTER if i == 0 else PAD)
        right = x1 - (PAD if i == 0 else GUTTER)
        dx = x0 + GUTTER / 2 if i == 0 else x1 - GUTTER / 2       # its data line
        clusters.append((x0, x1, left, right, dx))

    # the hub's part of the memory system: a bar the data lines hang from
    bx0, bx1 = clusters[0][0], clusters[1][1]
    if hub:
        box(g, bx0, bar_y, bx1 - bx0, bar_b - bar_y, "Shared L3 + DRAM", "one copy for every chiplet",
            MEM_FILL, MEM, MEM)
    else:
        box(g, bx0, bar_y, bx1 - bx0, bar_b - bar_y, "Hub router",
            "sends remote pages to their home chiplet", "#ffffff", MEM, MEM)

    # coordinator, and the die's label beside it
    cwid = 136
    box(g, mid - cwid / 2, coord_y, cwid, coord_b - coord_y, "Coordinator", "command processor + KMU",
        CTRL_FILL, CTRL, CTRL)
    g.text(clusters[0][2], (coord_y + coord_b) / 2 + 2.3, "HUB DIE", size=6.5, weight="bold", fill=INK2,
           spacing=0.6)

    ctrl_xs, data_xs = [], []
    for i, (x0, x1, left, right, dx) in enumerate(clusters):
        inner = right - left
        g.rect(x0, cl_y, cw, cl_b - cl_y, fill="#fbfbfb", stroke="#8f8f8f", sw=0.7, rx=3)
        title_w = g.runs(left, title_y, [(f"Cluster {i}", 7.5, "bold", INK),
                                         (f"= chiplet {i}", 7, "normal", INK2)])

        corew = (inner - 3 * CORE_GAP) / 4
        centres = []
        for k in range(4):
            cx = left + k * (corew + CORE_GAP)
            c = cx + corew / 2
            centres.append(c)
            g.line(c, core_b, c, l2_y, stroke=MEM, sw=0.6)
            g.rect(cx, core_y, corew, core_b - core_y, fill="#f6f6f6", stroke="#9a9a9a", sw=0.55, rx=2)
            g.text(c, core_y + 8.3, "Core", size=7, weight="bold", anchor="middle")
            g.text(c, core_y + 15.4, "+ L1", size=6.5, fill=INK2, anchor="middle")
            assert text_w("Core", 7, "bold") <= corew - 2, "core label does not fit"
        g.rect(left, l2_y, inner, l2_b - l2_y, fill=MEM_FILL, stroke=MEM, sw=0.8, rx=2.4)
        g.text(left + inner / 2, l2_y + 8.7, "L2 cache", size=7.5, weight="bold", fill=MEM, anchor="middle")
        if not hub:
            g.line(left + inner / 2, l2_b, left + inner / 2, slice_y, stroke=MEM, sw=1.0)
            box(g, left, slice_y, inner, slice_b - slice_y, "L3 slice + DRAM", "home of this chiplet's pages",
                SLICE_FILL, MEM, MEM, sw=0.95, inline=False)

        # control: KMU -> every core of this cluster; the drop clears the cluster's title
        drop = max(left + 0.8 * inner, left + title_w + 4.5)
        assert drop < centres[-1] - 2, "control drop runs into the last core"
        ctrl_xs.append(drop)
        g.line(drop, ctrl_ch, drop, fan_y, stroke=CTRL, sw=SW_CTRL)
        g.line(centres[0], fan_y, centres[-1], fan_y, stroke=CTRL, sw=SW_CTRL, cap="round")
        for c in centres:
            g.line(c, fan_y, c, core_y - 0.3, stroke=CTRL, sw=SW_FAN, marker="arr-ctrl")

        # data: from the hub's memory bar down the cluster's outer edge into the L2
        # (and, per-chiplet, on to the L3 slice, where remote pages arrive)
        edge = left if i == 0 else right
        data_xs.append(dx)
        taps = [(l2_y + l2_b) / 2] + ([] if hub else [(slice_y + slice_b) / 2])
        g.line(dx, bar_b, dx, taps[-1], stroke=MEM, sw=SW_DATA, dash=data_dash)
        for ty in taps:
            g.line(dx, ty, edge, ty, stroke=MEM, sw=SW_DATA, dash=data_dash)

    # coordinator -> both clusters
    g.line(mid, coord_b, mid, ctrl_ch, stroke=CTRL, sw=SW_CTRL)
    g.line(min(ctrl_xs), ctrl_ch, max(ctrl_xs), ctrl_ch, stroke=CTRL, sw=SW_CTRL, cap="round")

    # die outline
    g.rect(DIE_X0, die_y, DIE_X1 - DIE_X0, die_b - die_y, fill="none", stroke="#555555", sw=0.9, rx=4)

    # the cut: across the die below the hub, then down between the clusters
    g.line(DIE_X0 - 3, cut_y, DIE_X1 + 3, cut_y, stroke="#ffffff", sw=2.6)
    for x in ctrl_xs:
        g.line(x, cut_y - 2, x, cut_y + 2, stroke=CTRL, sw=SW_CTRL)
    for x in data_xs:
        g.line(x, cut_y - 2, x, cut_y + 2, stroke=MEM, sw=SW_DATA)
    g.line(DIE_X0 - 3, cut_y, DIE_X1 + 3, cut_y, stroke=CUT, sw=SW_CUT, dash=DASH_CUT)
    g.line(mid, cut_y, mid, die_b + 3, stroke=CUT, sw=SW_CUT, dash=DASH_CUT)
    g.add(f'<text x="0.2" y="{cut_y + 2.9:.1f}" font-size="8.5" fill="{CUT}" '
          f'font-family="DejaVu Sans, sans-serif">✂</text>')

    for x in ctrl_xs:
        g.dot(x, cut_y, CTRL, r=DOT_R)
    for x in data_xs:
        g.dot(x, cut_y, MEM, r=DOT_R)
    g.text(data_xs[0] + 4, cut_y - 3, "data link", size=6.5, weight="bold", fill=MEM)
    g.text(ctrl_xs[0] - 4, cut_y - 3, "control link", size=6.5, weight="bold", fill=CTRL, anchor="end")
    return die_b + 3


# ---------------------------------------------------------------- legend

def legend(g, y):
    """Two columns: the two links, then the cut and the remote-only dash beside the data link."""
    size, sw_len = 7, 13
    col2 = 0
    for x, yy, kind, label in [(DIE_X0, y, "ctrl", "control link: CTAs out, credits back"),
                               (DIE_X0, y + 10, "data", "data link: memory requests and fills")]:
        g.line(x, yy - 2.4, x + sw_len, yy - 2.4, stroke=CTRL if kind == "ctrl" else MEM,
               sw=SW_CTRL if kind == "ctrl" else SW_DATA)
        g.dot(x + sw_len / 2, yy - 2.4, CTRL if kind == "ctrl" else MEM, r=DOT_R)
        g.text(x + sw_len + 3, yy, label, size=size)
        col2 = max(col2, x + sw_len + 3 + text_w(label, size))
    x = col2 + 9
    g.line(x, y - 2.4, x + sw_len, y - 2.4, stroke=CUT, sw=SW_CUT, dash=DASH_CUT)
    g.text(x + sw_len + 3, y, "the cut: new die edges", size=size)
    g.line(x, y + 10 - 2.4, x + sw_len, y + 10 - 2.4, stroke=MEM, sw=SW_DATA, dash=DASH_REMOTE)
    g.text(x + sw_len + 3, y + 10, "remote pages only", size=size)
    return y + 12


def draw():
    # lay out once on a scratch figure to learn the height, then draw for real
    def build(h):
        g = Fig(W, h, "Cutting a monolithic Vortex into chiplets: hub vs per-chiplet memory")
        y = panel(g, 0, "hub")
        y = panel(g, y + 5, "per-chiplet")
        bottom = legend(g, y + 9)
        return g, bottom

    _, bottom = build(1000)
    h = 3 * -(-round(bottom + 1) // 3)            # a multiple of 3 pt: a whole number of CSS px
    g, _ = build(h)
    g.check()
    return g


# ---------------------------------------------------------------- output

def render(svg_path, w, h, dpi=600):
    """Render svg_path to a one-page vector PDF of w x h pt and a PNG at `dpi`."""
    exe = chrome()
    if not exe:
        print("no Chrome/Chromium on PATH: wrote the SVG only", file=sys.stderr)
        return
    w_px, h_px = round(w * 4 / 3), round(h * 4 / 3)
    png = os.path.splitext(svg_path)[0] + ".png"
    pdf = os.path.splitext(svg_path)[0] + ".pdf"
    with tempfile.TemporaryDirectory() as tmp:
        page = os.path.join(tmp, "page.html")
        with open(svg_path) as f:
            body = f.read()
        with open(page, "w") as f:
            f.write(f"<!doctype html><html><head><meta charset='utf-8'><style>"
                    f"@page{{size:{w_px}px {h_px}px;margin:0}}"
                    f"html,body{{margin:0;padding:0;background:#fff;overflow:hidden}}"
                    f"svg{{display:block}}</style></head><body>{body}</body></html>")
        common = [exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
                  f"--user-data-dir={os.path.join(tmp, 'profile')}"]
        subprocess.run(common + [f"--window-size={w_px},{h_px}", f"--force-device-scale-factor={dpi / 96:g}",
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
    g = draw()
    svg_path = os.path.join(HERE, NAME + ".svg")
    with open(svg_path, "w") as f:
        f.write(g.svg())
    print(f"wrote {svg_path} ({g.w} x {g.h} pt = {g.w / 72:.2f} x {g.h / 72:.2f} in)")
    if not args.svg_only:
        render(svg_path, g.w, g.h)


if __name__ == "__main__":
    main()
