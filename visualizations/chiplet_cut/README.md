# Chiplet cut figures

Two versions of the same picture:

- **`chiplet_cut_simple`**: for slides (1920×1080). It has two panels with the same layout.
  - **(a) Hub memory:** the main configuration. The shared L3 + DRAM sit on the hub with the coordinator, above the cut, so every L2 miss crosses the data link.
  - **(b) Per-chiplet memory** (`VX_CFG_CHIPLET_MEMORY=1`, D9): each chiplet owns an L3 slice + DRAM inside its own cut, and the hub keeps the coordinator and only routes memory traffic. Local pages never leave the chiplet, and remote pages cross the data link twice, through the hub (`VX_CFG_MEM_REMOTE_HOPS=2`, the default).
  - Drawn at 2 chiplets × 4 cores, the baseline design point.
- **`chiplet_cut`**: the detailed version, described below.

## Detailed version

`chiplet_cut.svg` / `.png` / `.pdf`: the Vortex SimX hierarchy (Processor → Cluster → Socket → Core) drawn as one monolithic die, with the line where the study cuts it into a hub die and compute chiplets.

- **Above the cut (hub die):** the coordinator (command processor + KMU), the global barrier, and, under hub memory, the L3 and DRAM.
- **Below the cut:** each cluster and everything in it (L2, sockets, L1 I$/D$, cores with their CTA dispatchers) becomes one compute chiplet. Clusters 0 and 1 are drawn in full. Clusters 2…C−1 exist only in the 4-chiplet builds.
- **What the cut severs:**
  - The **control link**: one KMU lane per core, `kmu-link-{req,credit,done}<core>` in `sim/simx/processor.cpp`.
  - The **data link**: one per L2 memory port, `data-link-{req,rsp}<cluster>-<port>`.
  - The global barrier also crosses the cut, but SimX wires it directly with no link delay.

It is drawn at 4 cores per cluster (the 2×4 and 4×4 design points), with `SOCKET_SIZE = 1`, 4 warps × 4 threads and 2 launch credits: the study's settings at Vortex `cs254a/chiplet-r2`. The notes under the legend cover the other builds that use the same cut: the local-view baseline and per-chiplet memory (D9).

## Regenerate

```bash
python3 visualizations/chiplet_cut/make_figure.py             # svg, then png (2x) and pdf via headless Chrome
python3 visualizations/chiplet_cut/make_figure.py --svg-only  # no Chrome needed
python3 visualizations/chiplet_cut/make_simple.py             # the slide version (same options)
```

The script uses only the standard library. It writes the SVG itself, then renders the PNG and PDF with `google-chrome` (or `chromium`) from `PATH`. The colours match `scripts/plot_results.py`: blue for control and the coordinator, purple for memory and the data link.
