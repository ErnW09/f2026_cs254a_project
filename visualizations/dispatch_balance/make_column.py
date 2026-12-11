#!/usr/bin/env python3
"""Paper version: balancing CTAs around a slow chiplet, one ACM column wide.

The same schematic as make_figure.py (the slide version), redrawn for a single
column of a two-column ACM paper (acmart sigconf, \\columnwidth = 241 pt):
  (a) coordinator work stealing (VX_CFG_CHIPLET_DISPATCH=3), decided at run time;
  (b) compiled split (VX_CFG_CHIPLET_DISPATCH=4), decided before launch.
Both panels share one time axis, so the even split's end (12 units) and the
balanced end (9 units) line up from (a) to (b). The schematic's numbers come
from make_figure.py, so the two versions cannot drift apart.

One SVG unit is one point and the page is 240 pt wide, so the sizes below are
the sizes in print at \\columnwidth. No text is under 6.5 pt. The slide's
"schematic, not measured" note moves to the LaTeX caption (README.md).

Writes dispatch_balance_column.svg, .pdf (vector, for \\includegraphics) and
.png (600 dpi preview) next to this script, with the print-size SVG class, the
fit check and the renderer of ../chiplet_cut/make_column.py.

    python3 visualizations/dispatch_balance/make_column.py
    python3 visualizations/dispatch_balance/make_column.py --svg-only
"""
import argparse
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CUT_DIR = os.path.join(HERE, "..", "chiplet_cut")
sys.path.insert(0, CUT_DIR)


def _load(name, path):
    """Import a sibling script by path: both folders have a make_figure.py."""
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cc = _load("chiplet_cut_column", os.path.join(CUT_DIR, "make_column.py"))
slide = _load("dispatch_balance_slide", os.path.join(HERE, "make_figure.py"))
Fig, render, text_w = cc.Fig, cc.render, cc.text_w
CTRL, CTRL_FILL, INK, INK2 = cc.CTRL, cc.CTRL_FILL, cc.INK, cc.INK2
ORANGE, AQUA, ORANGE_TINT, AQUA_TINT = slide.ORANGE, slide.AQUA, slide.ORANGE_TINT, slide.AQUA_TINT
CTA_FILL, CTA_LINE, AXIS, DIVIDER = slide.CTA_FILL, slide.CTA_LINE, slide.AXIS, slide.DIVIDER
T_FAST, T_SLOW, EVEN, END_EVEN, END_BAL, COUNTS = (slide.T_FAST, slide.T_SLOW, slide.EVEN, slide.END_EVEN,
                                                   slide.END_BAL, slide.COUNTS)

NAME = "dispatch_balance_column"
W = 240
LEFT = 1                                    # page margin
END_X = 224                                 # x of the even split's end; its label is centred on it
ROW_H, ROW_PITCH = 12, 15
ARROW = 7                                   # length of the arrows into the rows
PROFILE_U = 9                               # profile bar length per time unit
TABLE_X, TABLE_W = 27, 13

# Sizes, pt.
S_HEAD, S_WHEN = 8.5, 7
S_LABEL, S_SMALL = 7, 6.5
SW_ROW, SW_LINE = 0.8, 1.2
DASH_GHOST, DASH_EVEN = "1.8 1.2", "2.2 1.8"


def _left_zone():
    """X0, time 0: right of the coordinator box, the arrows and the row labels."""
    label_w = max(text_w("chiplet 3", S_LABEL, "bold"), text_w("slow link", S_SMALL))
    coord_w = max(text_w("Coordinator", 7.5, "bold"), text_w("for all chiplets", S_SMALL)) + 5
    need_a = LEFT + coord_w + 1.5 + ARROW + 2.5 + label_w + 3
    need_b = TABLE_X + TABLE_W + 1.5 + ARROW + 2.5 + label_w + 3
    return max(need_a, need_b), coord_w, label_w


X0, COORD_W, LABEL_W = _left_zone()
LABEL_R = X0 - 3                            # right edge of the row labels
FAN_END = LABEL_R - LABEL_W - 2.5
U = (END_X - X0) / END_EVEN                 # pt per time unit


def x(t):
    return X0 + U * t


def row_top(top, r):
    return top + r * ROW_PITCH


def row_mid(top, r):
    return row_top(top, r) + ROW_H / 2


def rows_bottom(top):
    return row_top(top, 3) + ROW_H


def cta(g, top, r, t0, d, fill=CTA_FILL, stroke=CTA_LINE, dash=None, sw=0.5):
    """One CTA on chiplet r from time t0 for d time units."""
    g.rect(x(t0) + 0.6, row_top(top, r), U * d - 1.2, ROW_H, fill=fill, stroke=stroke, sw=sw, rx=1.6,
           dash=dash)


def run(g, top, r, t0, n, d):
    for i in range(n):
        cta(g, top, r, t0 + i * d, d)


def row_labels(g, top):
    for r in range(4):
        if r == 3:
            g.text(LABEL_R, row_mid(top, r) - 1.2, "chiplet 3", size=S_LABEL, weight="bold", anchor="end")
            g.text(LABEL_R, row_mid(top, r) + 6.3, "slow link", size=S_SMALL, fill=INK2, anchor="end")
        else:
            g.text(LABEL_R, row_mid(top, r) + 2.5, f"chiplet {r}", size=S_LABEL, anchor="end")


def fan(g, top, x_start, color, marker):
    assert FAN_END - x_start >= ARROW - 0.01, "no room for the arrows into the rows"
    for r in range(4):
        g.line(x_start, row_mid(top, r), FAN_END, row_mid(top, r), stroke=color, sw=SW_ROW, marker=marker)


def finish_lines(g, top, axis_y, color, label):
    """The even split's end (dashed) and the balanced end (solid), the gap
    between them, and the time axis with its labels."""
    g.line(X0, axis_y, x(END_EVEN) + 9, axis_y, stroke=AXIS, sw=0.7, marker="arr")
    g.line(x(END_EVEN), top - 6, x(END_EVEN), axis_y, stroke=INK2, sw=0.8, dash=DASH_EVEN)
    g.line(x(END_BAL), top - 6, x(END_BAL), axis_y, stroke=color, sw=SW_LINE)

    g.text(X0, axis_y + 8.2, "time", size=S_SMALL, fill=INK2)
    g.text(x(END_EVEN), axis_y + 8.2, "even split", size=S_LABEL, fill=INK2, anchor="middle")
    # the balanced end's label sits centred on its line when the two labels fit, else moves left
    w_even, w_lab = text_w("even split", S_LABEL), text_w(label, S_LABEL, "bold")
    cx = min(x(END_BAL), x(END_EVEN) - w_even / 2 - 4 - w_lab / 2)
    g.text(cx, axis_y + 8.2, label, size=S_LABEL, weight="bold", anchor="middle")

    # "finishes sooner": an arrow from the dashed line back to the solid one, its label above both
    g.line(x(END_EVEN) - 1, top - 3, x(END_BAL) + 2.4, top - 3, stroke=INK2, sw=0.7, marker="arr")
    g.text((x(END_BAL) + x(END_EVEN)) / 2, top - 7.6, "finishes sooner", size=S_SMALL, fill=INK2,
           anchor="middle")


def panel_stealing(g, y):
    g.runs(LEFT, y, [("(a) Coordinator work stealing", S_HEAD, "bold", INK),
                     ("decided at run time", S_WHEN, "normal", INK2)])
    top = y + 17
    b = rows_bottom(top)
    mid = (top + b) / 2

    # the coordinator deals every chiplet's CTAs
    g.rect(LEFT, top, COORD_W, b - top, fill=CTRL_FILL, stroke=CTRL, sw=0.8, rx=2.6)
    cx = LEFT + COORD_W / 2
    g.text(cx, mid - 0.5, "Coordinator", size=7.5, weight="bold", fill=CTRL, anchor="middle")
    g.text(cx, mid + 7, "for all chiplets", size=S_SMALL, fill=INK2, anchor="middle")
    fan(g, top, LEFT + COORD_W + 1.5, CTRL, "arr-ctrl")
    row_labels(g, top)

    axis_y = b + 21
    finish_lines(g, top, axis_y, ORANGE, "with stealing")

    # chiplets 0-2 run their 8 fast CTAs; 0 and 1 then go idle and steal
    for r in range(3):
        run(g, top, r, 0, EVEN, T_FAST)
    # chiplet 3 runs the first 6 of its 8; the last two (its 25% pool) are stolen
    run(g, top, 3, 0, 6, T_SLOW)
    for t0, thief in [(9.0, 1), (10.5, 0)]:
        cta(g, top, 3, t0, T_SLOW, fill=ORANGE_TINT, stroke=ORANGE, dash=DASH_GHOST, sw=0.75)
        cta(g, top, thief, EVEN * T_FAST, T_FAST, fill=ORANGE, stroke=ORANGE)
        sx = x(t0 + T_SLOW / 2)
        g.add(f'<path d="M{sx:.1f},{row_top(top, 3) - 0.6:.1f} Q{sx:.1f},{row_mid(top, thief):.1f} '
              f'{x(END_BAL) + 4.2:.1f},{row_mid(top, thief):.1f}" fill="none" stroke="{ORANGE}" '
              f'stroke-width="0.9" stroke-linecap="round" marker-end="url(#arr-orange)"/>')
    # the pool: the stealable last 25% of chiplet 3's list, bracketed below it
    g.poly([(x(9.0) + 1, b + 1.2), (x(9.0) + 1, b + 3.6), (x(END_EVEN) - 1, b + 3.6),
            (x(END_EVEN) - 1, b + 1.2)], stroke=ORANGE, sw=0.7)
    pc = x((9.0 + END_EVEN) / 2)
    g.text(pc, b + 10.6, "pool", size=S_SMALL, weight="bold", anchor="middle")
    g.text(pc, b + 17.4, "last 25%", size=S_SMALL, fill=INK2, anchor="middle")
    for s, wt in [("pool", "bold"), ("last 25%", "normal")]:
        assert text_w(s, S_SMALL, wt) / 2 + 2 <= (x(END_EVEN) - x(END_BAL)) / 2, f"{s!r} crosses a line"
    return axis_y + 10.5


def panel_table(g, y):
    g.runs(LEFT, y, [("(b) Compiled split", S_HEAD, "bold", INK),
                     ("decided before launch", S_WHEN, "normal", INK2)])
    top = y + 17
    mid = (top + rows_bottom(top)) / 2

    # profile: measured time per CTA, one bar per chiplet
    g.text(LEFT, top - 4, "profile", size=S_SMALL, weight="bold", fill=INK2)
    for r in range(4):
        t = T_SLOW if r == 3 else T_FAST
        g.rect(LEFT, row_mid(top, r) - 2.4, PROFILE_U * t, 4.8, fill="#8f8f8f", stroke="none", rx=1.2)
    g.line(LEFT + PROFILE_U * T_SLOW + 2, mid, TABLE_X - 1.5, mid, stroke=INK2, sw=0.7, marker="arr")
    # table: CTAs per chiplet
    g.text(TABLE_X + TABLE_W / 2, top - 4, "table", size=S_SMALL, weight="bold", fill=INK2, anchor="middle")
    for r, n in enumerate(COUNTS):
        g.rect(TABLE_X, row_top(top, r), TABLE_W, ROW_H, fill=AQUA_TINT, stroke=AQUA, sw=0.8, rx=1.6)
        g.text(TABLE_X + TABLE_W / 2, row_mid(top, r) + 2.7, str(n), size=7.5, weight="bold", anchor="middle")
    fan(g, top, TABLE_X + TABLE_W + 1.5, AQUA, "arr-aqua")
    row_labels(g, top)

    axis_y = rows_bottom(top) + 8
    finish_lines(g, top, axis_y, AQUA, "with table")

    # chiplets 0 and 1 get one extra CTA each from the start; chiplet 3 two fewer
    for r in range(2):
        cta(g, top, r, 0, T_FAST, fill=AQUA, stroke=AQUA)
        run(g, top, r, T_FAST, EVEN, T_FAST)
    run(g, top, 2, 0, EVEN, T_FAST)
    run(g, top, 3, 0, COUNTS[3], T_SLOW)
    for t0 in (9.0, 10.5):
        cta(g, top, 3, t0, T_SLOW, fill=AQUA_TINT, stroke=AQUA, dash=DASH_GHOST, sw=0.75)
    return axis_y + 10.5


def legend(g, y):
    items = [
        ("block", CTA_FILL, CTA_LINE, None, "one CTA"),
        ("block", ORANGE, ORANGE, None, "stolen at run time"),
        ("block", AQUA, AQUA, None, "placed by the table"),
        ("block", "#ffffff", INK2, DASH_GHOST, "where it would have run"),
        ("line", None, INK2, DASH_EVEN, "end with an even split"),
    ]
    col2 = LEFT + 122
    for i, (kind, fill, stroke, dash, label) in enumerate(items):
        xx = LEFT if i % 2 == 0 else col2
        yy = y + (i // 2) * 10
        if kind == "block":
            g.rect(xx, yy - 6.6, 12, 8, fill=fill, stroke=stroke, sw=0.75 if dash else 0.5, rx=1.6, dash=dash)
        else:
            g.line(xx + 6, yy - 7.6, xx + 6, yy + 2.2, stroke=stroke, sw=0.8, dash=dash)
        g.text(xx + 16, yy, label, size=S_LABEL)
    return y + 22


def build(h):
    g = Fig(W, h, "Balancing CTAs around a slow chiplet")
    g.add('<defs>'
          f'<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" '
          f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{INK2}"/></marker>'
          f'<marker id="arr-orange" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.6" markerHeight="4.6" '
          f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{ORANGE}"/></marker>'
          f'<marker id="arr-aqua" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.6" markerHeight="4.6" '
          f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{AQUA}"/></marker>'
          '</defs>')
    y = panel_stealing(g, 8.5)
    g.line(LEFT, y + 4, W - LEFT, y + 4, stroke=DIVIDER, sw=0.6)
    y = panel_table(g, y + 16)
    return g, legend(g, y + 10)


def draw():
    _, bottom = build(1000)                 # once to learn the height, then for real
    h = 3 * -(-round(bottom + 1) // 3)      # a multiple of 3 pt: a whole number of CSS px
    g, _ = build(h)
    g.check()
    return g


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--svg-only", action="store_true", help="skip the PNG and PDF")
    args = ap.parse_args()
    g = draw()
    svg_path = os.path.join(HERE, NAME + ".svg")
    with open(svg_path, "w") as f:
        f.write(g.svg())
    print(f"wrote {svg_path} ({g.w} x {g.h} pt = {g.w / 72:.2f} x {g.h / 72:.2f} in); "
          f"time 0 at {X0:.1f} pt, {U:.2f} pt per unit")
    if not args.svg_only:
        render(svg_path, g.w, g.h)


if __name__ == "__main__":
    main()
