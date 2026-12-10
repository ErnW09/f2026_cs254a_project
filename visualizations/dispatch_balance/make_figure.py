#!/usr/bin/env python3
"""Two ways to balance CTAs around one slow chiplet, stacked in one figure.

  (a) Coordinator work stealing (VX_CFG_CHIPLET_DISPATCH=3): one central KMU
      deals each chiplet its share; a chiplet that runs out takes CTAs from
      the back of the busiest chiplet's pool, at run time.
  (b) Compiled split (VX_CFG_CHIPLET_DISPATCH=4): a profile of each chiplet's
      time per CTA sizes the shares before launch; each chiplet's own KMU
      follows the table, with no coordinator.

A schematic, not measured data: 4 chiplets, chiplet 3 takes 1.5x as long per
CTA, 32 CTAs. An even split ends at 12 time units; both policies end at 9.

Portrait (900x1110), sized for half of a 16:9 slide beside bullet points; the
slide's own title names the topic, so the figure has none. Writes
dispatch_balance.svg, .png (2x) and .pdf next to this script, reusing the SVG
helper and the headless-Chrome renderer of ../chiplet_cut.

    python3 visualizations/dispatch_balance/make_figure.py
    python3 visualizations/dispatch_balance/make_figure.py --svg-only
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "chiplet_cut"))
from make_figure import CTRL, CTRL_FILL, INK, INK2, Svg, escape, render  # noqa: E402

NAME = "dispatch_balance"
W, H = 900, 1110

# Palette of headline_figures/make_figures.py: orange is the coordinator with
# work stealing (mode 3), aqua the compiled split (mode 4).
ORANGE = "#f47230"
AQUA = "#00b894"
ORANGE_TINT, AQUA_TINT = "#fff4ee", "#e8f8f4"
CTA_FILL, CTA_LINE = "#dcdcdc", "#b4b4b4"
AXIS = "#9a9a9a"
DIVIDER = "#e3e3e3"

# The schematic: time per CTA and CTAs per chiplet.
T_FAST, T_SLOW = 1.0, 1.5
EVEN = 8                          # CTAs per chiplet under an even split
END_EVEN, END_BAL = 12.0, 9.0     # 8 x 1.5 ; 6 x 1.5 = 9 x 1.0
COUNTS = [9, 9, 8, 6]             # the table's CTAs per chiplet

# Layout.
LEFT, RIGHT = 36, 864             # page margins
X0, U = 300, 44                   # time 0, and pixels per time unit
ROW_H, ROW_GAP = 50, 12
LABEL_R = 290                     # right edge of the row labels
FAN_START, FAN_END = 176, 206     # the arrows into the rows
PANELS = {"a": 40, "b": 504}      # baseline of each panel's heading
TOP_GAP = 72                      # heading baseline to the first row
AXIS_GAP = 46                     # last row's bottom to the time axis
DIVIDER_Y = 456
LEGEND_Y = 944


def x(t):
    return X0 + U * t


def row_top(top, r):
    return top + r * (ROW_H + ROW_GAP)


def row_mid(top, r):
    return row_top(top, r) + ROW_H / 2


def rows_bottom(top):
    return row_top(top, 3) + ROW_H


def cta(g, top, r, t0, d, fill=CTA_FILL, stroke=CTA_LINE, dash=None, sw=1.2):
    """One CTA on chiplet r from time t0 for d time units (2px gap each side)."""
    g.rect(x(t0) + 2, row_top(top, r) + 3, U * d - 4, ROW_H - 6, fill=fill, stroke=stroke, sw=sw,
           rx=5, dash=dash)


def run(g, top, r, t0, n, d):
    for i in range(n):
        cta(g, top, r, t0 + i * d, d)


def curve(g, x1, y1, cx, cy, x2, y2, color, marker):
    g.add(f'<path d="M{x1:.1f},{y1:.1f} Q{cx:.1f},{cy:.1f} {x2:.1f},{y2:.1f}" fill="none" '
          f'stroke="{color}" stroke-width="2.4" stroke-linecap="round" marker-end="url(#{marker})"/>')


def heading(g, y, title, when):
    g.add(f'<text x="{LEFT}" y="{y}" text-anchor="start">'
          f'<tspan font-size="26" font-weight="bold" fill="{INK}">{escape(title)}</tspan>'
          f'<tspan font-size="19" fill="{INK2}" dx="14">{escape(when)}</tspan></text>')


def row_labels(g, top):
    for r in range(4):
        if r == 3:
            g.text(LABEL_R, row_mid(top, r) - 3, "chiplet 3", size=16, weight="bold", anchor="end")
            g.text(LABEL_R, row_mid(top, r) + 14, "slow link", size=13, fill=INK2, anchor="end")
        else:
            g.text(LABEL_R, row_mid(top, r) + 6, f"chiplet {r}", size=16, anchor="end")


def fan(g, top, color, marker):
    for r in range(4):
        g.line(FAN_START, row_mid(top, r), FAN_END, row_mid(top, r), stroke=color, sw=2, marker=marker)


def finish_lines(g, top, color, label):
    """The even split's end (dashed) and the balanced end (solid), the gap
    between them, and the time axis."""
    axis_y = rows_bottom(top) + AXIS_GAP
    g.line(X0, axis_y, x(END_EVEN) + 30, axis_y, stroke=AXIS, sw=1.6, marker="arr")
    g.text(X0, axis_y + 24, "time", size=15, fill=INK2)
    g.line(x(END_EVEN), top - 22, x(END_EVEN), axis_y, stroke=INK2, sw=2, dash="6 5")
    g.line(x(END_BAL), top - 22, x(END_BAL), axis_y, stroke=color, sw=3)
    g.text(x(END_EVEN), axis_y + 24, "even split", size=16, fill=INK2, anchor="middle")
    g.text(x(END_BAL), axis_y + 24, label, size=16, weight="bold", fill=INK, anchor="middle")
    g.line(x(END_EVEN) - 4, top - 11, x(END_BAL) + 8, top - 11, stroke=INK2, sw=1.8, marker="arr")
    g.text((x(END_BAL) + x(END_EVEN)) / 2 + 4, top - 20, "finishes sooner", size=14, fill=INK2,
           anchor="middle")


def panel_stealing(g):
    y = PANELS["a"]
    heading(g, y, "(a) Coordinator work stealing", "decided at run time")
    top = y + TOP_GAP
    mid = (row_top(top, 0) + rows_bottom(top)) / 2

    # the coordinator deals every chiplet's CTAs
    g.rect(LEFT, row_top(top, 0), FAN_START - 4 - LEFT, rows_bottom(top) - row_top(top, 0),
           fill=CTRL_FILL, stroke=CTRL, sw=2, rx=10)
    cx = (LEFT + FAN_START - 4) / 2
    g.text(cx, mid - 2, "Coordinator", size=17, weight="bold", fill=CTRL, anchor="middle")
    g.text(cx, mid + 20, "for all chiplets", size=13, fill=INK2, anchor="middle")
    fan(g, top, CTRL, "arr-ctrl")
    row_labels(g, top)

    finish_lines(g, top, ORANGE, "with stealing")

    # chiplets 0-2 run their 8 fast CTAs; 0 and 1 then go idle and steal
    for r in range(3):
        run(g, top, r, 0, EVEN, T_FAST)
    # chiplet 3 runs the first 6 of its 8; the last two (its 25% pool) are stolen
    run(g, top, 3, 0, 6, T_SLOW)
    for t0, thief in [(9.0, 1), (10.5, 0)]:
        cta(g, top, 3, t0, T_SLOW, fill=ORANGE_TINT, stroke=ORANGE, dash="6 4", sw=2)
        cta(g, top, thief, EVEN * T_FAST, T_FAST, fill=ORANGE, stroke=ORANGE)
        sx = x(t0 + T_SLOW / 2)
        curve(g, sx, row_top(top, 3) + 2, sx, row_mid(top, thief), x(END_BAL) + 13,
              row_mid(top, thief), ORANGE, "arr-orange")
    # the pool: the stealable last 25% of chiplet 3's list, bracketed below it
    b = rows_bottom(top)
    g.poly([(x(9.0) + 4, b + 3), (x(9.0) + 4, b + 10), (x(END_EVEN) - 4, b + 10),
            (x(END_EVEN) - 4, b + 3)], stroke=ORANGE, sw=1.8)
    g.add(f'<text x="{x(10.5):.1f}" y="{b + 30:.1f}" text-anchor="middle">'
          f'<tspan font-size="15" font-weight="bold" fill="{INK}">pool</tspan>'
          f'<tspan font-size="14" fill="{INK2}" dx="6">last 25%</tspan></text>')


def panel_table(g):
    y = PANELS["b"]
    heading(g, y, "(b) Compiled split", "decided before launch")
    top = y + TOP_GAP
    mid = (row_top(top, 0) + rows_bottom(top)) / 2

    # profile: measured time per CTA, one bar per chiplet
    g.text(LEFT, top - 12, "profile", size=15, weight="bold", fill=INK2)
    for r in range(4):
        t = T_SLOW if r == 3 else T_FAST
        g.rect(LEFT, row_mid(top, r) - 7, 40 * t, 14, fill="#8f8f8f", stroke="none", rx=4)
    g.line(104, mid, 123, mid, stroke=INK2, sw=2, marker="arr")
    # table: CTAs per chiplet
    g.text(150, top - 12, "table", size=15, weight="bold", fill=INK2, anchor="middle")
    for r, n in enumerate(COUNTS):
        g.rect(127, row_top(top, r) + 3, 46, ROW_H - 6, fill=AQUA_TINT, stroke=AQUA, sw=2, rx=5)
        g.text(150, row_mid(top, r) + 7, str(n), size=20, weight="bold", fill=INK, anchor="middle")
    fan(g, top, AQUA, "arr-aqua")
    row_labels(g, top)

    finish_lines(g, top, AQUA, "with table")

    # chiplets 0 and 1 get one extra CTA each from the start; chiplet 3 two fewer
    for r in range(2):
        cta(g, top, r, 0, T_FAST, fill=AQUA, stroke=AQUA)
        run(g, top, r, T_FAST, EVEN, T_FAST)
    run(g, top, 2, 0, EVEN, T_FAST)
    run(g, top, 3, 0, COUNTS[3], T_SLOW)
    for t0 in (9.0, 10.5):
        cta(g, top, 3, t0, T_SLOW, fill=AQUA_TINT, stroke=AQUA, dash="6 4", sw=2)


def legend(g, y):
    items = [
        ("block", CTA_FILL, CTA_LINE, None, "one CTA"),
        ("block", ORANGE, ORANGE, None, "stolen at run time"),
        ("block", AQUA, AQUA, None, "placed by the table"),
        ("block", "#ffffff", INK2, "6 4", "where it would have run"),
        ("line", None, INK2, "6 5", "end with an even split"),
    ]
    for i, (kind, fill, stroke, dash, label) in enumerate(items):
        xx = LEFT + (i % 2) * 440
        yy = y + (i // 2) * 40
        if kind == "block":
            g.rect(xx, yy - 20, 40, 27, fill=fill, stroke=stroke, sw=2 if dash else 1.2, rx=5, dash=dash)
        else:
            g.line(xx + 20, yy - 23, xx + 20, yy + 9, stroke=stroke, sw=2, dash=dash)
        g.text(xx + 54, yy, label, size=16, fill=INK)
    g.lines(LEFT, y + 122, ["Schematic, not measured: 4 chiplets, 32 CTAs (8 each in an even split);",
                            "chiplet 3 takes 1.5× as long per CTA."], size=14, fill=INK2, style="italic")


def draw():
    g = Svg(W, H, title="Balancing CTAs around a slow chiplet")
    g.add('<defs>'
          f'<marker id="arr-orange" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" '
          f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{ORANGE}"/></marker>'
          f'<marker id="arr-aqua" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" '
          f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{AQUA}"/></marker>'
          '</defs>')
    panel_stealing(g)
    g.line(LEFT, DIVIDER_Y, RIGHT, DIVIDER_Y, stroke=DIVIDER, sw=2)
    panel_table(g)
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
        render(svg_path, w=W, h=H)


if __name__ == "__main__":
    main()
