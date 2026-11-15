#!/usr/bin/env bash
# Build, enter and manage the cs254a_project container.
set -euo pipefail

NAME=cs254a_project
IMAGE=cs254a_project
PLATFORM=linux/amd64   # the prebuilt Vortex toolchain is x86_64-only
TOOLDIR=/opt/vortex-tools
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$PROJECT_DIR/logs"   # git-ignored

# Attach a terminal only when there is one, so scripts and tools can run
# commands in the container non-interactively.
TTY=""
if [ -t 0 ] && [ -t 1 ]; then TTY="-it"; fi

usage() {
  cat <<EOF
Usage: ./container.sh <command>
  build        Build the image (first time, or after vortex/VERSION changes)
               Output is also saved to logs/docker-build.log
  shell        Open a shell in the container, creating or starting it as needed
  vortex       Configure and build Vortex into vortex/build
               (first time, after a git pull, or after editing a .toml config)
               Output is also saved to logs/vortex-build.log
  exec <cmd>   Run a command in the container from /work, e.g.
               ./container.sh exec "cd vortex/build && ./ci/blackbox.sh --driver=simx --app=sgemm"
  stop         Stop the container
  rm           Remove the container (source and build stay on the host)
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
    mkdir -p "$LOG_DIR"
    docker build --platform "$PLATFORM" -t "$IMAGE" \
      --build-arg USER_UID="$(id -u)" --build-arg USER_GID="$(id -g)" \
      "$PROJECT_DIR" 2>&1 | tee "$LOG_DIR/docker-build.log"
    ;;
  shell)
    ensure_running
    docker exec -it "$NAME" bash
    ;;
  vortex)
    ensure_running
    mkdir -p "$LOG_DIR"
    docker exec "$NAME" bash -c \
      "mkdir -p /work/vortex/build && cd /work/vortex/build && ../configure --xlen=32 --tooldir=$TOOLDIR && make -s" \
      2>&1 | tee "$LOG_DIR/vortex-build.log"
    ;;
  exec)
    shift
    [ $# -gt 0 ] || { usage; exit 1; }
    ensure_running
    docker exec $TTY -w /work "$NAME" bash -lc "$*"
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
