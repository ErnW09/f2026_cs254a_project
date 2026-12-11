# Balancing CTAs around a slow chiplet

`dispatch_balance.svg` / `.png` / `.pdf`: a portrait figure (900×1110, the PNG at 2×) with two stacked panels. It is sized for half of a 16:9 slide beside bullet points, and has no title of its own because the slide's title names the topic. It shows the two ways the study balances CTAs when one chiplet is slow. Each panel is a timeline, one row per chiplet and one box per CTA.

- **(a) Coordinator work stealing** (`VX_CFG_CHIPLET_DISPATCH=3`, decided at run time). One central KMU deals each chiplet its share. A chiplet that runs out takes CTAs from the back of the busiest chiplet's pool (the last `VX_CFG_REBALANCE_POOL`% of its share, 25% by default). Code: `Kmu::take_group` in `vortex/sim/simx/kmu/kmu.cpp`.
- **(b) Compiled split** (`VX_CFG_CHIPLET_DISPATCH=4`, decided before launch). A profile of each chiplet's time per CTA sizes the shares in a dispatch table (`scripts/map/mapper.py profile`). Each chiplet's own KMU follows the table, with no coordinator.

It is a schematic, not measured data. There are 4 chiplets and 32 CTAs, and chiplet 3 takes 1.5× as long per CTA. An even split ends at 12 time units, and both policies end at 9. For measured results see `headline_figures/README.md` §3, `docs/rebalance_discussion.md` and `docs/mapping_table_discussion.md`.

Colours follow `headline_figures/make_figures.py`: orange is the coordinator with stealing, aqua the compiled split.

## Paper (single-column) version

`dispatch_balance_column.pdf` / `.svg` / `.png`: the same two panels, redrawn for one column of a two-column ACM paper.

- **Print size:** the page is 240 × 258 pt (3.33 × 3.58 in), and one SVG unit is one point. At `\columnwidth` (241 pt in `acmart` sigconf) it prints at 100.5% scale. Labels are 6.5 to 8.5 pt.
- **Shared time axis:** both panels use one time axis, so the even split's end (12 units) and the balanced end (9 units) line up from (a) to (b).
- **Same numbers as the slide:** the schematic's values (CTA counts, the 1.5× slow chiplet, the end times) and colours are read from `make_figure.py`, so the two versions cannot drift apart.
- **Moved to the caption:** the "schematic, not measured" note. Keep it there.
- **Shared code:** `../chiplet_cut/make_column.py` supplies the print-size SVG class, the Liberation Sans text measurement, the overlap check and the renderer.
- **Files:** use the PDF in LaTeX (vector, fonts embedded). The PNG is a 600 dpi preview.

```latex
\begin{figure}[t]
  \centering
  \includegraphics[width=\columnwidth]{figures/dispatch_balance_column.pdf}
  \caption{Balancing CTAs around a slow chiplet. (a)~Coordinator work stealing: one
    central KMU deals each chiplet its share, and a chiplet that runs out takes CTAs
    from the back (the last 25\%) of the busiest chiplet's pool at run time.
    (b)~Compiled split: a profile of each chiplet's time per CTA sizes the shares in a
    dispatch table before launch, and each chiplet's own KMU follows it. Schematic, not
    measured: 4~chiplets, 32~CTAs (8 each in an even split); chiplet~3 takes
    1.5$\times$ as long per CTA.}
  \label{fig:dispatch-balance}
\end{figure}
```

## Regenerate

```bash
python3 visualizations/dispatch_balance/make_figure.py             # svg, then png (2x) and pdf via headless Chrome
python3 visualizations/dispatch_balance/make_figure.py --svg-only  # no Chrome needed
python3 visualizations/dispatch_balance/make_column.py             # the paper version: vector pdf + 600 dpi png
```

It reuses the SVG helper and the renderer of `visualizations/chiplet_cut/make_figure.py`.
