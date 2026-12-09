# Chiplet cut figure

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
```

The script uses only the standard library. It writes the SVG itself, then renders the PNG and PDF with `google-chrome` (or `chromium`) from `PATH`. The colours match `scripts/plot_results.py`: blue for control and the coordinator, purple for memory and the data link.
