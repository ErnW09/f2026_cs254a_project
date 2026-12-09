#!/usr/bin/env bash
# Run a SimX regression app (sgemm by default) once per line of a spec file
# and collect the cycle counts in a CSV. Runs go through ./container.sh one at
# a time, because they share one build dir and blackbox.sh rebuilds the SimX
# driver for each one.
#
# Usage: scripts/sgemm_sweep.sh [options] <spec-file> <out.csv>
#   --app=NAME       app in tests/regression to run (default: sgemm)
#   --build-dir=DIR  build dir to run in, relative to /work in the container
#                    (default: vortex/build)
#   --flags='...'    extra blackbox.sh flags for every run, e.g. --flags='--perf=1'
#   --timeout=SEC    abort a run that makes no progress for SEC seconds
#                    (default: 120; raise it for 256x256 and larger)
#   --env='K=V ...'  environment for every run, e.g.
#                    --env='VORTEX_CP_NO_ALLOC_MIN=1'
#   --log-dir=DIR    where logs are written, or read with --offline
#                    (default: logs/sweeps/<csv name>)
#   --offline        run nothing: build the CSV from existing logs, one
#                    <log-dir>/<label>.log per spec line. A missing log gives a
#                    row with status MISSING. To tabulate loose logs, write a
#                    spec whose labels are their file names.
#
# Example: sgemm_chain with core counters, on a worktree's own build:
#   scripts/sgemm_sweep.sh --app=sgemm_chain --flags='--perf=1' \
#     --build-dir=.claude/worktrees/<name>/vortex/build \
#     scripts/specs/chiplet_memory.txt results/chiplet_memory.csv
#
# Spec lines (blank lines and # comments are ignored):
#   <label> <clusters> <cores-per-cluster> <n> [extra -D flags ...]
# Every run has L2 and L3 on. Total L2 is held at 1 MB (D5): each cluster
# gets 1 MB / clusters unless a line sets VX_CFG_L2_SIZE itself.
# Data-link settings: scripts/specs/<name>.txt use the old meaning (the
# builds before the link fix); on a build with the fix use
# scripts/specs/<name>_newlink.txt, made by scripts/convert_link_specs.py,
# which describe the same hardware.
# A run that stops making progress for the timeout is aborted and marked FAILED.
# Full logs go to logs/sweeps/<csv name>/<label>.log (git-ignored).
set -euo pipefail

usage() { awk 'NR > 1 && !/^#/ {exit} NR > 1 {sub(/^# ?/, ""); print}' "$0"; }

APP=sgemm
BUILD_DIR=vortex/build
BLACKBOX_FLAGS=
POLL_TIMEOUT=120
RUN_ENV=
LOG_DIR=
OFFLINE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --app=*)       APP=${1#*=} ;;
    --build-dir=*) BUILD_DIR=${1#*=} ;;
    --flags=*)     BLACKBOX_FLAGS=${1#*=} ;;
    --timeout=*)   POLL_TIMEOUT=${1#*=} ;;
    --env=*)       RUN_ENV=${1#*=} ;;
    --log-dir=*)   LOG_DIR=${1#*=} ;;
    --offline)     OFFLINE=1 ;;
    -h|--help)     usage; exit 0 ;;
    -*)            echo "Unknown option: $1" >&2; usage; exit 1 ;;
    *)             break ;;
  esac
  shift
done

[ $# -eq 2 ] || { usage; exit 1; }
SPEC=$1
OUT=$2
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR=${LOG_DIR:-"$PROJECT_DIR/logs/sweeps/$(basename "$OUT" .csv)"}
TOTAL_L2=1048576
mkdir -p "$(dirname "$OUT")"
[ "$OFFLINE" = 1 ] || mkdir -p "$LOG_DIR"

# Print one log's CSV fields, comma-separated, in the order of the header
# below from instrs on. Lines are matched by their prefix and read as
# key=value pairs by name, so new keys do not break the parse.
parse_log() {
  awk '
    function kv(line,   f, nf, i, p) {
      split("", K)
      nf = split(line, f, /[ ,]+/)
      for (i = 1; i <= nf; i++)
        if ((p = index(f[i], "=")) > 1) K[substr(f[i], 1, p - 1)] = substr(f[i], p + 1)
    }
    function msgs(v,   a)  { split(v, a, "/"); return a[1] + 0 }   # "count/bytes"
    function bytes(v,   a) { return split(v, a, "/") > 1 ? a[2] + 0 : 0 }
    function d(x)          { return sprintf("%.0f", x) }
    /^PERF: instrs=/ && !perf {
      kv($0); perf = 1; instrs = K["instrs"]; cycles = K["cycles"]; ipc = K["IPC"]
    }
    /^LAUNCH: wall_cycles=/ {
      kv($0); launches++
      per_launch = per_launch (launches > 1 ? "/" : "") K["wall_cycles"]
      wall += K["wall_cycles"]; idle += K["core_idle_cycles"]
      core_wall += K["cores"] * K["wall_cycles"]
    }
    /^DATALINK: link=/ {
      kv($0); link = 1
      link_rd += msgs(K["req_rd"]); link_wr += msgs(K["req_wr"])
      link_bytes += bytes(K["req_rd"]) + bytes(K["req_wr"]) + bytes(K["req_amo"]) \
                  + bytes(K["req_other"]) + bytes(K["rsp_rd"])
      link_stall += K["req_bw_stall"] + K["rsp_bw_stall"]
    }
    /^MEMHOME: / && !/^MEMHOME: chiplet=/ {
      kv($0); if (K["partitions"] + 0 > parts) parts = K["partitions"] + 0
    }
    /^MEMHOME: chiplet=/ {
      kv($0); mem = 1
      c = K["chiplet"] + 0; if (c + 1 > parts) parts = c + 1
      pages[c] = K["pages"]   # cumulative, so the last one seen is the newest
      local_rd += K["local_rd"]; local_wr += K["local_wr"]
      remote_rd += K["remote_rd"]; remote_wr += K["remote_wr"]
    }
    /^BOUNDARY: / { kv($0); bnd = 1; bcyc += K["boundary_cycles"] }
    /^CTRLLINK: / {
      kv($0); ctl = 1
      c_cta += K["cta"]; c_cr += K["credit"]; c_co += K["completion"]
      c_ba += K["barrier"]; c_de += K["descriptor"]
    }
    /^DATALINK: link=/ && /wr_real_bytes=/ { wrr = 1; wr_real += K["wr_real_bytes"] }
    /^DATALINK: link=/ && /amo_real_bytes=/ { amr = 1; amo_real += K["amo_real_bytes"] }
    /^LAUNCH: .*stolen_per_chiplet=/ {
      # the value holds commas, which kv() splits on: read it on its own
      s = $0; sub(/.*stolen_per_chiplet=/, "", s); sub(/[ ].*$/, "", s)
      n = split(s, a, ","); stl = 1
      for (i = 1; i <= n; i++) stolen += a[i]
    }
    /^PASSED!/ { passed = 1 }
    END {
      lk = link ? d(link_rd) "," d(link_wr) "," d(link_bytes) "," d(link_stall) : ",,,"
      pg = ""
      for (c = 0; mem && c < parts; c++) pg = pg (c ? "/" : "") pages[c]
      mm = mem ? d(local_rd) "," d(local_wr) "," d(remote_rd) "," d(remote_wr) "," pg : ",,,,"
      pct = (launches && core_wall > 0) ? sprintf("%.2f", 100 * idle / core_wall) : ""
      ct = ctl ? d(c_cta) "," d(c_cr) "," d(c_co) "," d(c_ba) "," d(c_de) : ",,,,"
      print instrs "," cycles "," ipc "," d(launches) "," d(wall) "," d(idle) "," \
            (passed ? "PASSED" : "FAILED") "," lk "," mm "," pct "," per_launch "," \
            (bnd ? d(bcyc) : "") "," ct "," (wrr ? d(wr_real) : "") "," (amr ? d(amo_real) : "") "," (stl ? d(stolen) : "")
    }' "$1"
}

# cycles/ipc: the runtime's PERF line (max busy cycles over cores; leaves out
#   idle time, see processor.cpp). wall_cycles/core_idle_cycles: the SimX
#   LAUNCH lines, summed over the run's kernel launches.
# Appended columns, also summed over the launches. link_rd/link_wr: request
#   messages on the data links; link_bytes: bytes of req_rd, req_wr, req_amo,
#   req_other and rsp_rd; link_bw_stall: req + rsp bandwidth stalls (all from
#   the DATALINK link= lines). mem_*: the MEMHOME chiplet= lines; mem_pages is
#   pages homed per chiplet after the last launch, chiplet 0 first, joined
#   with '/'. idle_pct: 100 x core_idle_cycles / sum(cores x wall_cycles).
#   wall_per_launch: each launch's wall_cycles in order, joined with '/'.
#   boundary_cycles: BOUNDARY boundary_cycles (with VX_CFG_KERNEL_BOUNDARY on,
#   wall_cycles already includes it). ctrl_*: CTRLLINK message counts (die
#   crossings) by type. link_wr_real_bytes, link_amo_real_bytes: DATALINK
#   wr_real_bytes and amo_real_bytes (header + byte-mask bytes; the link fix).
#   ctas_stolen: stolen_per_chiplet of the rebalance LAUNCH lines.
#   A column is empty when its lines are absent from the log.
echo "label,clusters,cores_per_cluster,n,configs,instrs,cycles,ipc,launches,wall_cycles,core_idle_cycles,status,link_rd,link_wr,link_bytes,link_bw_stall,mem_local_rd,mem_local_wr,mem_remote_rd,mem_remote_wr,mem_pages,idle_pct,wall_per_launch,boundary_cycles,ctrl_cta,ctrl_credit,ctrl_completion,ctrl_barrier,ctrl_descriptor,link_wr_real_bytes,link_amo_real_bytes,ctas_stolen" > "$OUT"

[ "$OFFLINE" = 1 ] && echo "Offline: reading logs from $LOG_DIR" \
  || echo "app=$APP build=$BUILD_DIR flags='$BLACKBOX_FLAGS' logs=$LOG_DIR"

while read -r label clusters cores n extra; do
  case "$label" in ''|'#'*) continue ;; esac
  configs="$extra"
  if [[ "$configs" != *VX_CFG_L2_SIZE* ]]; then
    configs="$configs -DVX_CFG_L2_SIZE=$((TOTAL_L2 / clusters))"
  fi
  configs="$(echo $configs)"   # trim
  log="$LOG_DIR/$label.log"
  if [ "$OFFLINE" != 1 ]; then
    echo "[$(date +%H:%M:%S)] $label: ${clusters}x${cores}, n=$n, $configs"
    "$PROJECT_DIR/container.sh" exec \
      "cd $BUILD_DIR && VORTEX_CP_POLL_TIMEOUT_S=$POLL_TIMEOUT $RUN_ENV CONFIGS='$configs' ./ci/blackbox.sh --driver=simx --app=$APP \
       --clusters=$clusters --cores=$cores --l2cache --l3cache $BLACKBOX_FLAGS --args=-n$n" \
      > "$log" 2>&1 < /dev/null || true
  fi
  src=$log; [ -f "$log" ] || src=/dev/null
  IFS=, read -r instrs cycles ipc launches wall idle status link_rd link_wr link_bytes \
    link_stall mem_lrd mem_lwr mem_rrd mem_rwr mem_pages idle_pct per_launch new_cols < <(parse_log "$src")
  [ -f "$log" ] || status=MISSING
  echo "$label,$clusters,$cores,$n,\"$configs\",$instrs,$cycles,$ipc,$launches,$wall,$idle,$status,$link_rd,$link_wr,$link_bytes,$link_stall,$mem_lrd,$mem_lwr,$mem_rrd,$mem_rwr,$mem_pages,$idle_pct,$per_launch,$new_cols" >> "$OUT"
  echo "    $label: wall_cycles=$wall ($per_launch) idle=${idle_pct}% link_rd=$link_rd mem_local_rd=$mem_lrd mem_remote_rd=$mem_rrd $status"
done < "$SPEC"

echo "Wrote $OUT"
