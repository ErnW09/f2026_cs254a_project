# Project container (`cs254a_project`)

The image holds the Vortex toolchain. The source stays on the host: the project folder is mounted at `/work`, so `vortex/` is `/work/vortex` inside the container. Edits made on the host and builds made in the container are the same files, and nothing is lost when the container is removed.

This replaces the Lab 2 image (`mren1423/vortex-lab2:student`) for the project. The Lab 2 container is not affected.

## One-time setup

1. **Install Docker.**
   - Ubuntu: `sudo apt install docker.io && sudo usermod -aG docker $USER`, then log out and back in.
   - macOS: install Docker Desktop and turn on "Use Rosetta for x86_64/amd64 emulation". The toolchain is x86_64-only.
2. **Clone the project with its Vortex submodule** (see `README.md`):
   ```bash
   git clone --recursive git@github.com:ErnW09/f2026_cs254a_project.git
   cd f2026_cs254a_project
   git -C vortex switch chiplet
   ```
3. **Build the image.** This downloads the prebuilt toolchain pinned in `vortex/VERSION` and takes a while:
   ```bash
   ./container.sh build
   ```
4. **Configure and build Vortex** into `vortex/build`:
   ```bash
   ./container.sh vortex
   ```
5. **Smoke test** a 2-chiplet SimX run:
   ```bash
   ./container.sh shell
   cd vortex/build
   ./ci/blackbox.sh --driver=simx --app=sgemm --args="-n16"
   ./ci/blackbox.sh --driver=simx --app=sgemm --clusters=2 --l2cache --l3cache --args="-n16"
   ```

## Day to day

- Edit SimX on the host under `vortex/sim/simx/`. Run tests inside the container from `/work/vortex/build`. `blackbox.sh` rebuilds the SimX driver on every run.
- Run `./container.sh vortex` again after a `git pull` or after editing any `.toml` config. Skipping it leaves a stale build (see `vortex/AGENTS.md`).
- Run `./container.sh build` again only when `vortex/VERSION` changes, because that file pins the toolchain.
- Run a single command without opening a shell, for example from a script:
  ```bash
  ./container.sh exec "cd vortex/build && ./ci/blackbox.sh --driver=simx --app=sgemm --args=-n16"
  ```
- Other commands: `./container.sh stop`, `./container.sh rm`.
- Logs go in `logs/`, which git ignores. `./container.sh build` and `./container.sh vortex` save their output to `logs/docker-build.log` and `logs/vortex-build.log`. Put sweep and test-run logs there too.

## Layout

| Host | Container |
|---|---|
| project folder | `/work` |
| `vortex/` (source) | `/work/vortex` |
| `vortex/build/` (build output) | `/work/vortex/build` |
| `logs/` (build and run logs, git-ignored) | `/work/logs` |
| (in the image) toolchain | `/opt/vortex-tools` |
