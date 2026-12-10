# Balancing CTAs around a slow chiplet

`dispatch_balance.svg` / `.png` / `.pdf`: a portrait figure (900×1110, the PNG at 2×) with two stacked panels. It is sized for half of a 16:9 slide beside bullet points, and has no title of its own because the slide's title names the topic. It shows the two ways the study balances CTAs when one chiplet is slow. Each panel is a timeline, one row per chiplet and one box per CTA.

- **(a) Coordinator work stealing** (`VX_CFG_CHIPLET_DISPATCH=3`, decided at run time). One central KMU deals each chiplet its share. A chiplet that runs out takes CTAs from the back of the busiest chiplet's pool (the last `VX_CFG_REBALANCE_POOL`% of its share, 25% by default). Code: `Kmu::take_group` in `vortex/sim/simx/kmu/kmu.cpp`.
- **(b) Compiled split** (`VX_CFG_CHIPLET_DISPATCH=4`, decided before launch). A profile of each chiplet's time per CTA sizes the shares in a dispatch table (`scripts/map/mapper.py profile`). Each chiplet's own KMU follows the table, with no coordinator.

It is a schematic, not measured data. There are 4 chiplets and 32 CTAs, and chiplet 3 takes 1.5× as long per CTA. An even split ends at 12 time units, and both policies end at 9. For measured results see `headline_figures/README.md` §3, `docs/rebalance_discussion.md` and `docs/mapping_table_discussion.md`.

Colours follow `headline_figures/make_figures.py`: orange is the coordinator with stealing, aqua the compiled split.

## Regenerate

```bash
python3 visualizations/dispatch_balance/make_figure.py             # svg, then png (2x) and pdf via headless Chrome
python3 visualizations/dispatch_balance/make_figure.py --svg-only  # no Chrome needed
```

It reuses the SVG helper and the renderer of `visualizations/chiplet_cut/make_figure.py`.
