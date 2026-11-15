#!/usr/bin/env bash
# Build, enter and manage the cs254a_project container.
set -euo pipefail

NAME=cs254a_project
IMAGE=cs254a_project
PLATFORM=linux/amd64   # the prebuilt Vortex toolchain is x86_64-only
TOOLDIR=/opt/vortex-tools
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<EOF
Usage: ./container.sh <command>
  build    Build the image (first time, or after vortex/VERSION changes)
  shell    Open a shell in the container, creating or starting it as needed
  vortex   Configure and build Vortex into vortex/build
           (first time, after a git pull, or after editing a .toml config)
  stop     Stop the container
  rm       Remove the container (source and build stay on the host)
EOF
}

exists()  { docker container inspect "$NAME" >/dev/null 2>&1; }
running() { [ "$(docker container inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" = "true" ]; }

ensure_running() {
  if ! exists; then
    docker run -dit --platform "$PLATFORM" --name "$NAME" --hostname "$NAME" \
      -v "$PROJECT_DIR":/work -w /work "$IMAGE" bash >/dev/null
  elif ! running; then
    docker start "$NAME" >/dev/null
  fi
}

case "${1:-}" in
  build)
    docker build --platform "$PLATFORM" -t "$IMAGE" \
      --build-arg USER_UID="$(id -u)" --build-arg USER_GID="$(id -g)" \
      "$PROJECT_DIR"
    ;;
  shell)
    ensure_running
    docker exec -it "$NAME" bash
    ;;
  vortex)
    ensure_running
    docker exec -it "$NAME" bash -c \
      "mkdir -p /work/vortex/build && cd /work/vortex/build && ../configure --xlen=32 --tooldir=$TOOLDIR && make -s"
    ;;
  stop)
    docker stop "$NAME"
    ;;
  rm)
    docker rm -f "$NAME"
    ;;
  *)
    usage
    exit 1
    ;;
esac
