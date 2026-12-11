# Report figures

Four results figures redrawn for the paper in an academic style.

- **No titles or notes:** the plots have no titles, subtitles or note paragraphs. The captions below carry that text.
- **Panel letters:** (a), (b), … mark each panel for the captions to cite.
- **Page size:** each figure is exactly `\textwidth` wide (504 pt = 7.0 in; acmart sigconf's is 506 pt), so it prints at 100.5% with 6.5–7.5 pt text.

| File | Source | Change |
|---|---|---|
| `chiplet_cost.pdf` | headline figure 1 (`headline_figures/1_chiplet_cost`) | Both memory models on one x axis, side by side. The stock coordinator is a bar beside the other three, not a ring. |
| `global_view.pdf` | headline figure 3 (`headline_figures/3_where_the_global_view_pays`) | Turned: the link cases run along x and speedup is on y, as grouped bars. |
| `latency_sweep.pdf` | packaging latency sweep (`results/figures/packaging_latency_sweep`) | The 2 × 2 grid becomes four panels in a row with one shared y axis and one legend. Each workload has its own colour and marker. |
| `bandwidth_sweep.pdf` | packaging bandwidth sweep (`results/figures/packaging_bandwidth_sweep`) | As the latency sweep. "No limit" is the ∞ tick. |

Use the PDFs in LaTeX: they are vector, with Liberation Sans embedded. The PNGs are 300 dpi previews.

## How they are made

`make_report_figures.py` recomputes nothing. It reads the data CSVs that the original figures write:

- `headline_figures/data/1_chiplet_cost.csv` (the geometric-mean rows)
- `headline_figures/data/3_where_the_global_view_pays.csv`
- `results/figures/data/packaging_latency_sweep.csv`
- `results/figures/data/packaging_bandwidth_sweep.csv`

The technology constants come from `scripts/plot_packaging.py`: the presets, the plausible latency ranges, and the bandwidth at which a chiplet's link can no longer bind. Regenerate the source figures first if their data changes.

- **Colours:** the project's palette. Blue is the stock coordinator, orange work stealing and aqua the compiled split, as in the headline figures; greys are the per-chiplet fixed splits.
- **Workload colours:** the dataviz reference palette's first seven slots, in its fixed order. The validator passes them: the worst adjacent colour-vision-deficiency ΔE is 11.8, against a target of 8. Each workload also has its own marker, so the lines stay apart in greyscale print.
- **Page-edge check:** the script fails if any text, legend or mark is drawn past the page edge, since the PDF's size is fixed.
- **Workload labels:** they come from the data; `DISPLAY` in the script renames one. For example, the data spells `guassian`.

```bash
# from the repository root; the project image has matplotlib 3.5, and the
# host's Liberation Sans is mounted at /fonts (without it: DejaVu Sans, wider)
docker run --rm -v "$PWD":/work -w /work \
    -v /usr/share/fonts/truetype/liberation:/fonts:ro \
    cs254a_project python3 report_figures/make_report_figures.py            # all four
#   ... make_report_figures.py --only latency_sweep                           # one
```

## LaTeX and suggested captions

Each figure spans both columns (`figure*`). These captions carry the text the slide versions had in their titles and notes; trim as the paper needs.

```latex
\begin{figure*}[t]
  \centering
  \includegraphics[width=\textwidth]{figures/chiplet_cost.pdf}
  \caption{Going chiplet costs 8--12\% with hub memory and 6--10\% with per-chiplet memory
    when CTAs are interleaved. Slowdown against a monolithic GPU with the same total cores
    ($1\times8$ or $1\times16$); $C\times K$ is $C$ chiplets of $K$ cores. Each bar is the
    geometric mean over seven workloads whose CTAs do equal work (sgemm\_chain,
    sgemm\_layers, pathfinder, nw, lud, guassian and sgemm2; sgemm\_layers' four presets
    count once). Data link on: 21~cycles and 64~B/cycle per chiplet; total L2 1~MB.
    Error bars: work stealing at data-link latency 20--22~cycles.
    (a)~Hub memory: one L3 and DRAM on the hub, so every access crosses the chiplet's own
    link. (b)~Per-chiplet memory: each chiplet owns an L3 and a DRAM, and page $p$ lives on
    chiplet $p \bmod C$, two link hops from the others.}
  \label{fig:chiplet-cost}
\end{figure*}

\begin{figure*}[t]
  \centering
  \includegraphics[width=\textwidth]{figures/global_view.pdf}
  \caption{The global view pays only when chiplets differ, and for a known slow link a
    compiled split gets most of the gain without a coordinator. Speedup of each dispatch
    policy over the best fixed split (contiguous or interleaved, per-chiplet dispatch) at
    $4\times4$, sgemm\_chain $64\times64$, data link 21~cycles and 64~B/cycle. ``same'': all
    links alike; otherwise chiplet~3's own link has $2\times$ latency (42~cycles),
    $4\times$ latency (84~cycles) or 4~B/cycle. Compiled split: per-chiplet CTA counts from
    a profile, dealt out by the per-chiplet dispatchers. Stealing on top of the compiled
    split adds up to 2~points with pages interleaved and up to 6 with first touch. A
    one-cycle timing change moves these results by up to about 2\%, and the stock
    coordinator's by up to 7~points.}
  \label{fig:global-view}
\end{figure*}

\begin{figure*}[t]
  \centering
  \includegraphics[width=\textwidth]{figures/latency_sweep.pdf}
  \caption{What going chiplet costs against the link's latency: interleaved split, no
    bandwidth limit, slowdown against a monolithic GPU with the same cores. Thin lines:
    each workload (sgemm\_layers' four presets as one); bold: their geometric mean.
    0~ns is the link off; one cycle is 2.5~ns, and 2.5~ns is the model's one-cycle floor.
    Grey bars: each technology's plausible latency; dots: the presets run (3D 2.5~ns,
    2.5D 10~ns, organic 30~ns) and the current link (52.5~ns).}
  \label{fig:latency-sweep}
\end{figure*}

\begin{figure*}[t]
  \centering
  \includegraphics[width=\textwidth]{figures/bandwidth_sweep.pdf}
  \caption{What going chiplet costs against the link's bandwidth, at 30~ns (12~cycles):
    interleaved split, slowdown against a monolithic GPU with the same cores. nw, lud and
    guassian send 8--28 link writes per read. A simulated core's GB/s is $0.4\times$ the
    real per-core figure. Shaded: a chiplet's link of 144~B/cycle (57.6~GB/s) or more
    cannot bind, so those points equal no limit ($\infty$); the 2.5D preset's 24.8~GB/s
    falls there. ``organic'': the organic preset, 4.8~GB/s per core.}
  \label{fig:bandwidth-sweep}
\end{figure*}
```
