#!/usr/bin/env bash
# Strip agent-map's raw logs into shared/runs/map_<set>/ with the staged
# strip_log.py, and copy each set's lists, tables and scripts into tools/.
# Usage: stage_sets.sh SET [SET ...]   (accept equiv pins errors study)
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SH="$(cd "$HERE/.." && pwd)"
L=/home/ernwang/coursework/cs254a/project/logs/agents/agent-map
STRIP=$SH/project-tooling/scripts/strip_log.py
S=$L/stage
for set in "$@"; do
  out=$SH/runs/map_$set
  rm -rf "$S/$set" "$out"
  mkdir -p "$S/$set"
  case $set in
    accept) cp "$L"/accept2/*.log "$S/$set/" ;;
    equiv)  cp "$L"/equiv/*.log "$S/$set/" ;;
    pins)   cp "$L"/pins/*.log "$S/$set/" ;;
    errors) cp "$L"/errors/*.log "$L"/probe/*.log "$S/$set/" ;;
    study)  cp "$L"/study/*.log "$S/$set/" ;;
  esac
  python3 "$STRIP" --dir "$S/$set" "$out"
  echo new > "$out/LINK_MEANING"
  mkdir -p "$out/tools/lists" "$out/tools/tables" "$out/notes"
  cp "$HERE"/mapper.py "$HERE"/run_cases.sh "$HERE"/cmp_pairs.py "$HERE"/check_pins.py \
     "$HERE"/check_all_pins.sh "$HERE"/study_table.py "$HERE"/stage_sets.sh "$out/tools/"
  case $set in
    accept) cp "$L"/accept2.out "$out/notes/" ;;
    equiv)  cp "$HERE"/lists/equiv.txt "$HERE"/lists/gen_equiv.py "$out/tools/lists/"
            cp "$HERE"/tables/g*.txt "$out/tools/tables/"
            cp "$L"/equiv.out "$L"/equiv_cmp.txt "$out/notes/" ;;
    pins)   cp "$HERE"/lists/pins.txt "$HERE"/lists/gen_pins.py "$out/tools/lists/"
            cp -r "$HERE"/tables/pins "$out/tools/tables/"
            cp "$L"/pins.out "$L"/pins_check.txt "$out/notes/" ;;
    errors) cp "$HERE"/lists/errors.txt "$HERE"/lists/gen_errors.py "$HERE"/lists/probe.txt "$out/tools/lists/"
            cp -r "$HERE"/tables/errors "$HERE"/tables/probe "$out/tools/tables/"
            cp "$L"/errors.out "$L"/probe.out "$out/notes/" ;;
    study)  cp "$HERE"/lists/study_a.txt "$HERE"/lists/study_b.txt "$HERE"/lists/noise.txt \
               "$HERE"/lists/study_points.py "$HERE"/lists/gen_study_a.py "$HERE"/lists/gen_study_b.py \
               "$HERE"/lists/gen_noise.py "$out/tools/lists/"
            cp -r "$HERE"/tables/study "$out/tools/tables/"
            cp "$L"/study_a.out "$L"/study_b.out "$L"/noise.out "$L"/study_table.txt "$L"/noise_table.txt "$out/notes/" ;;
  esac
  echo "$set: $(ls "$out"/*.txt | wc -l) runs in $out"
done
