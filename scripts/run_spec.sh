#!/usr/bin/env bash
# Run a spec of mixed apps and arguments (the sgemm_layers specs,
# scripts/specs/layers_*_spec.txt) one run at a time in one build dir, through
# ./container.sh. scripts/sgemm_sweep.sh runs one app with -n only; this runs
# any app with any arguments.
#
# Usage: scripts/run_spec.sh [--build-dir=DIR] [--log-dir=DIR] [--env='K=V ...']
#                            [--only=REGEX] <spec>
#   --build-dir=DIR  build dir relative to /work in the container
#                    (default: vortex/build)
#   --log-dir=DIR    where the logs go (default: logs/sweeps/<spec name>)
#   --env='K=V ...'  environment for every run (e.g. VORTEX_CTA_TRACE=1)
#   --only=REGEX     run only the labels that match (grep -E)
#
# Spec lines (blank lines and # comments are ignored):
#   <label> <ref> <app> <clusters> <cores> <args> [CONFIGS...]
# <ref> is informational (a reference label or '-'); <args> uses '~' for a
# space and '-' for none. Every run has L2 and L3 on; CONFIGS are passed as
# given (the specs set VX_CFG_L2_SIZE themselves). One log per line,
# <log-dir>/<label>.log, starting with a '### run_spec' line that holds the
# command. Afterwards: scripts/strip_log.py --dir <log-dir> results/runs/<set>
# and scripts/tabulate_runs.py.
set -uo pipefail
usage() { awk 'NR > 1 && !/^#/ {exit} NR > 1 {sub(/^# ?/, ""); print}' "$0"; }

BUILD_DIR=vortex/build
LOG_DIR=
RUN_ENV=
ONLY=
while [ $# -gt 0 ]; do
  case "$1" in
    --build-dir=*) BUILD_DIR=${1#*=} ;;
    --log-dir=*)   LOG_DIR=${1#*=} ;;
    --env=*)       RUN_ENV=${1#*=} ;;
    --only=*)      ONLY=${1#*=} ;;
    -h|--help)     usage; exit 0 ;;
    -*)            echo "Unknown option: $1" >&2; usage; exit 1 ;;
    *)             break ;;
  esac
  shift
done
[ $# -eq 1 ] || { usage; exit 1; }
SPEC=$1
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR=${LOG_DIR:-"$PROJECT_DIR/logs/sweeps/$(basename "$SPEC" .txt)"}
mkdir -p "$LOG_DIR"

while read -r label ref app clusters cores args configs; do
  case "$label" in ''|'#'*) continue ;; esac
  if [ -n "$ONLY" ] && ! echo "$label" | grep -qE "$ONLY"; then continue; fi
  [ "$args" = "-" ] && args=""
  args=${args//\~/ }
  bb="./ci/blackbox.sh --driver=simx --app=$app --clusters=$clusters --cores=$cores --l2cache --l3cache"
  [ -n "$args" ] && bb="$bb --args='$args'"
  cmd="cd /work/$BUILD_DIR && $RUN_ENV CONFIGS='$(echo $configs)' $bb"
  log="$LOG_DIR/$label.log"
  t0=$SECONDS
  { echo "### run_spec $label: $cmd"; "$PROJECT_DIR/container.sh" exec "$cmd" 2>&1; } > "$log" < /dev/null
  walls=$(grep '^LAUNCH: wall_cycles=' "$log" | sed 's/.*wall_cycles=\([0-9a-f]*\).*/\1/' | paste -sd/)
  st=FAILED; grep -qE '^PASSED!?$' "$log" && st=PASSED
  echo "$st $label $((SECONDS - t0))s walls=$walls"
done < "$SPEC"
echo "Logs in $LOG_DIR"
