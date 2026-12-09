#!/usr/bin/env bash
# Configure and build the Vortex build dirs the rerun uses, in the container:
# <vortex>/build-rerun-1 .. <vortex>/build-rerun-<N> (vortex git-ignores /build*).
#
# Usage: scripts/rerun/build_dirs.sh <vortex dir as a /work path> <N> [<parallel>]
#   e.g. scripts/rerun/build_dirs.sh /work/vortex 10 4
#   Builds run <parallel> at a time (default 3). Logs: logs/rerun/_builds/.
# container.sh mounts the project's main checkout at /work, so give the vortex
# dir as a /work path that exists there.
set -uo pipefail
VX=${1:?usage: build_dirs.sh <vortex /work path> <N> [<parallel>]}
N=${2:?usage: build_dirs.sh <vortex /work path> <N> [<parallel>]}
PAR=${3:-3}
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOGS="$PROJECT_DIR/logs/rerun/_builds"
mkdir -p "$LOGS"
build_one() {
  local k=$1
  "$PROJECT_DIR/container.sh" exec "mkdir -p $VX/build-rerun-$k && cd $VX/build-rerun-$k && ../configure --xlen=32 --tooldir=/opt/vortex-tools && make -s" \
    > "$LOGS/build-rerun-$k.log" 2>&1 < /dev/null
  echo "build-rerun-$k exit=$?" | tee -a "$LOGS/build-rerun-$k.log"
}
running=0
for k in $(seq 1 "$N"); do
  build_one "$k" &
  running=$((running + 1))
  if [ "$running" -ge "$PAR" ]; then
    wait -n
    running=$((running - 1))
  fi
done
wait
