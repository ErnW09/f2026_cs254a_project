# CS254A Fall 2026: Central Coordinator for Chiplet-based GPUs

Arjun Ganesan, Ernest Wang. The project plan is in [docs/CS254A Project Proposal v2.md](docs/CS254A%20Project%20Proposal%20v2.md).

**Results at a glance:** the three [headline figures](headline_figures/README.md) tell the story. The detailed figures are in [results/figures](results/figures/README.md).

## Repositories

| Repo | What it holds |
|---|---|
| `f2026_cs254a_project` (this repo) | Proposals and course docs (`docs/`), Docker setup, sweep and plot scripts, results, report |
| `f2026_chiplet_vortex` (submodule at `vortex/`, branch `chiplet`) | Our SimX changes on top of Vortex commit `ca18837` |

All simulator changes go in `vortex/` on the `chiplet` branch. The full project diff against stock Vortex is:
```bash
git -C vortex diff ca18837 chiplet
```

## Getting started

```bash
git clone --recursive git@github.com:ErnW09/f2026_cs254a_project.git
cd f2026_cs254a_project
git -C vortex switch chiplet     # submodules check out detached; work on the branch
```
Then follow [DOCKER.md](DOCKER.md) to build the container and Vortex.

## Committing a Vortex change

Vortex is a separate repo, so a change takes two commits. **Push the Vortex commit first**, or your teammate's clone won't find it.
```bash
cd vortex
git add -A && git commit -m "..." && git push           # 1. the Vortex change
cd ..
git add vortex && git commit -m "Bump vortex: ..." && git push   # 2. record which Vortex commit the project uses
```
To pick up a teammate's changes:
```bash
git pull && git submodule update --recursive
git -C vortex switch chiplet && git -C vortex pull
```

Do not update from upstream Vortex during the project unless you need a specific fix.
