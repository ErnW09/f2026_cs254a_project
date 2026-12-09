#!/usr/bin/env bash
# Acceptance harness: runs the 21 reference SimX cases one after the other in
# one build dir and compares each run's LAUNCH, DATALINK, MEMHOME and PERF
# lines (and its PASSED! marker) with the goldens in golden/, made on the
# pristine baseline build (Vortex chiplet 5c0e100). It also checks each case's
# headline numbers (total wall cycles, etc.) against the values the project
# docs quote. Prints one PASS/FAIL row per run and a final count; exits 1 on
# any failure.
#
# Usage: scripts/accept/accept.sh <build-dir> [options]
#   <build-dir>       the build dir as a path inside the container, where the
#                     project is mounted at /work, e.g. /work/vortex/build
#   --new-link        run the link-on cases with the new link-setting meaning:
#                     VX_CFG_DATA_LINK_LATENCY 21 (was 20) and
#                     VX_CFG_DATA_LINK_BW 64 (was 32), and accept key=value
#                     fields appended at the end of DATALINK lines (the
#                     golden's fields must still match exactly)
#   --extra='-D...'   extra CONFIGS appended to every run, to check that a
#                     feature leaves these cases unchanged, e.g.
#                     --extra='-DVX_CFG_KERNEL_BOUNDARY=0'
#   --tolerate=P,...  line prefixes (LAUNCH, DATALINK, MEMHOME, PERF) whose
#                     lines may carry appended key=value fields
#                     (--new-link adds DATALINK)
#   --only=REGEX      run only the cases whose id matches (grep -E)
#   --list            print the cases and their commands, run nothing
#   --log-dir=DIR     host dir for the raw logs
#                     (default: <project>/logs/accept/<date-time>, git-ignored)
#   --offline         run nothing; compare the logs already in --log-dir
#   --make-golden     write golden/<id>.lines and golden/<id>.cmd from these
#                     runs instead of comparing (baseline build only)
#   --timeout=SEC     VORTEX_CP_POLL_TIMEOUT_S for each run (default 300)
#
# Case ids: 01 sgemm -n16 2 clusters; 02/03 sgemm_chain 2 clusters, link
# off/on; 04-06 hub memory, link on, dispatch 0/1/2 at 2x4 n32, 4x4 n64, 4x8
# n64; 07 4x4 n64 link off; 08 4x4 n64 link on, per-chiplet memory,
# interleaved (il) and first-touch (ft) pages.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() { awk 'NR > 1 && !/^#/ {exit} NR > 1 {sub(/^# ?/, ""); print}' "$0"; }

# The project dir holds container.sh; walk up from here (scripts/accept/) to
# find it.
PROJECT_DIR=${CS254A_PROJECT:-}
if [ -z "$PROJECT_DIR" ]; then
  d=$HERE
  while [ "$d" != / ] && [ ! -x "$d/container.sh" ]; do d=$(dirname "$d"); done
  PROJECT_DIR=$d
fi
[ -x "$PROJECT_DIR/container.sh" ] || { echo "container.sh not found above $HERE; set CS254A_PROJECT" >&2; exit 2; }

BUILD=
NEW_LINK=0
EXTRA=
TOLERATE=
ONLY=
LIST=0
LOG_DIR=
OFFLINE=0
MAKE_GOLDEN=0
TIMEOUT=300
for a in "$@"; do
  case "$a" in
    --new-link)     NEW_LINK=1 ;;
    --extra=*)      EXTRA=${a#*=} ;;
    --tolerate=*)   TOLERATE=${a#*=} ;;
    --only=*)       ONLY=${a#*=} ;;
    --list)         LIST=1 ;;
    --log-dir=*)    LOG_DIR=${a#*=} ;;
    --offline)      OFFLINE=1 ;;
    --make-golden)  MAKE_GOLDEN=1 ;;
    --timeout=*)    TIMEOUT=${a#*=} ;;
    -h|--help)      usage; exit 0 ;;
    -*)             echo "Unknown option: $a" >&2; usage; exit 2 ;;
    *)              [ -z "$BUILD" ] || { usage; exit 2; }; BUILD=$a ;;
  esac
done
[ -n "$BUILD" ] || [ "$LIST" = 1 ] || { usage; exit 2; }
[ "$NEW_LINK" = 1 ] && TOLERATE="${TOLERATE:+$TOLERATE,}DATALINK"
if [ "$MAKE_GOLDEN" = 1 ] && { [ "$NEW_LINK" = 1 ] || [ -n "$EXTRA" ]; }; then
  echo "--make-golden takes no --new-link or --extra: goldens use the old link meaning" >&2; exit 2
fi
GOLDEN_DIR=$HERE/golden
LOG_DIR=${LOG_DIR:-$PROJECT_DIR/logs/accept/$(date +%Y%m%d-%H%M%S)}

LINK="-DVX_CFG_DATA_LINK_LATENCY=20 -DVX_CFG_DATA_LINK_BW=32"
NEWLINK="-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"
PC_IL="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=0"
PC_FT="-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"
D1=-DVX_CFG_CHIPLET_DISPATCH=1
D2=-DVX_CFG_CHIPLET_DISPATCH=2
L2_2=-DVX_CFG_L2_SIZE=524288
L2_4=-DVX_CFG_L2_SIZE=262144

# id | app | clusters | cores | args | configs ({LINK} = the link-on flags) | expected numbers
CASES=$(cat <<EOF
01_sgemm_n16_c2|sgemm|2||-n16||cycles=9884,instrs=7520,total=9887
02_chain_c2|sgemm_chain|2||||walls=9887/9793/9791
03_chain_c2_link|sgemm_chain|2|||{LINK}|total=31499,link_rd=80
04_c2x4_n32_hub_link_d0|sgemm_chain|2|4|-n32|{LINK} $L2_2|total=50859
04_c2x4_n32_hub_link_d1|sgemm_chain|2|4|-n32|$D1 {LINK} $L2_2|total=50230
04_c2x4_n32_hub_link_d2|sgemm_chain|2|4|-n32|$D2 {LINK} $L2_2|total=48409
05_c4x4_n64_hub_link_d0|sgemm_chain|4|4|-n64|{LINK} $L2_4|total=173002
05_c4x4_n64_hub_link_d1|sgemm_chain|4|4|-n64|$D1 {LINK} $L2_4|total=170318
05_c4x4_n64_hub_link_d2|sgemm_chain|4|4|-n64|$D2 {LINK} $L2_4|total=158527
06_c4x8_n64_hub_link_d0|sgemm_chain|4|8|-n64|{LINK} $L2_4|total=92441
06_c4x8_n64_hub_link_d1|sgemm_chain|4|8|-n64|$D1 {LINK} $L2_4|total=88002
06_c4x8_n64_hub_link_d2|sgemm_chain|4|8|-n64|$D2 {LINK} $L2_4|total=83493
07_c4x4_n64_hub_nolink_d0|sgemm_chain|4|4|-n64|$L2_4|total=153339
07_c4x4_n64_hub_nolink_d1|sgemm_chain|4|4|-n64|$D1 $L2_4|total=154016
07_c4x4_n64_hub_nolink_d2|sgemm_chain|4|4|-n64|$D2 $L2_4|total=149879
08_c4x4_n64_pc_il_link_d0|sgemm_chain|4|4|-n64|$PC_IL {LINK} $L2_4|total=189974
08_c4x4_n64_pc_il_link_d1|sgemm_chain|4|4|-n64|$D1 $PC_IL {LINK} $L2_4|total=174738
08_c4x4_n64_pc_il_link_d2|sgemm_chain|4|4|-n64|$D2 $PC_IL {LINK} $L2_4|total=166830
08_c4x4_n64_pc_ft_link_d0|sgemm_chain|4|4|-n64|$PC_FT {LINK} $L2_4|total=186224
08_c4x4_n64_pc_ft_link_d1|sgemm_chain|4|4|-n64|$D1 $PC_FT {LINK} $L2_4|total=181844
08_c4x4_n64_pc_ft_link_d2|sgemm_chain|4|4|-n64|$D2 $PC_FT {LINK} $L2_4|total=170173
EOF
)

[ "$LIST" = 1 ] || [ "$OFFLINE" = 1 ] || mkdir -p "$LOG_DIR"
[ "$MAKE_GOLDEN" = 1 ] && mkdir -p "$GOLDEN_DIR"
[ "$LIST" = 1 ] || echo "build=$BUILD new_link=$NEW_LINK extra='$EXTRA' tolerate='$TOLERATE' logs=$LOG_DIR"

npass=0; nfail=0; t_all=$SECONDS
failed=()
while IFS='|' read -r id app clusters cores args configs expect; do
  [ -n "$id" ] || continue
  if [ -n "$ONLY" ] && ! echo "$id" | grep -qE "$ONLY"; then continue; fi
  link=$LINK; [ "$NEW_LINK" = 1 ] && link=$NEWLINK
  configs=${configs//\{LINK\}/$link}
  configs="$(echo $configs $EXTRA)"   # trim, append the extra flags
  bb="./ci/blackbox.sh --driver=simx --app=$app --clusters=$clusters"
  [ -n "$cores" ] && bb="$bb --cores=$cores"   # empty: the default (1), as the reference runs did
  bb="$bb --l2cache --l3cache"
  [ -n "$args" ] && bb="$bb --args='$args'"
  cmd="cd $BUILD && VORTEX_CP_POLL_TIMEOUT_S=$TIMEOUT CONFIGS='$configs' $bb"
  if [ "$LIST" = 1 ]; then printf '%-28s %s\n' "$id" "$cmd"; continue; fi
  log=$LOG_DIR/$id.log
  t0=$SECONDS
  if [ "$OFFLINE" != 1 ]; then
    { echo "### accept.sh $id: $cmd"; "$PROJECT_DIR/container.sh" exec "$cmd" 2>&1; } > "$log" < /dev/null
  fi
  dt=$((SECONDS - t0))
  if [ ! -f "$log" ]; then
    printf 'FAIL %-28s %4ss  no log %s\n' "$id" "$dt" "$log"; nfail=$((nfail + 1)); failed+=("$id"); continue
  fi
  if [ "$MAKE_GOLDEN" = 1 ]; then
    python3 "$HERE/accept_lines.py" extract "$log" > "$GOLDEN_DIR/$id.lines"
    printf '%s\n' "$cmd" > "$GOLDEN_DIR/$id.cmd"
    res=$(python3 "$HERE/accept_lines.py" compare "$GOLDEN_DIR/$id.lines" "$log" --expect="$expect")
  else
    if [ ! -f "$GOLDEN_DIR/$id.lines" ]; then
      res="no golden $GOLDEN_DIR/$id.lines"; false
    else
      res=$(python3 "$HERE/accept_lines.py" compare "$GOLDEN_DIR/$id.lines" "$log" \
            --tolerate="$TOLERATE" --expect="$expect")
    fi
  fi
  if [ $? -eq 0 ]; then
    printf 'PASS %-28s %4ss  %s\n' "$id" "$dt" "$res"; npass=$((npass + 1))
  else
    printf 'FAIL %-28s %4ss  %s\n' "$id" "$dt" "$res"; nfail=$((nfail + 1)); failed+=("$id")
  fi
done <<< "$CASES"

[ "$LIST" = 1 ] && exit 0
echo "$npass PASS, $nfail FAIL of $((npass + nfail)) in $((SECONDS - t_all))s${failed[*]:+ (failed: ${failed[*]})}"
[ "$nfail" -eq 0 ]
