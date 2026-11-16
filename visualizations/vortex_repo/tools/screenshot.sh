#!/usr/bin/env bash
# Screenshot one page with headless Chrome.
#   tools/screenshot.sh <page> <out.png> [query] [width] [height]
#   tools/screenshot.sh launch /tmp/launch.png "overlay=1&theme=dark" 1440 2400
# Note: the shot is taken at load; animations/timers may not have advanced.
set -euo pipefail
SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PAGE="${1:?page id}"; OUT="${2:?output png}"; Q="${3:-}"; W="${4:-1440}"; H="${5:-2000}"
CHROME="${CHROME:-$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser)}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
URL="file://$SITE/index.html${Q:+?$Q}#/$PAGE"
timeout 60 "$CHROME" --headless=new --disable-gpu --no-sandbox --no-first-run --hide-scrollbars --user-data-dir="$TMP/p" \
  --window-size="$W,$H" --virtual-time-budget=3000 --screenshot="$OUT" "$URL" >/dev/null 2>&1 || true
[ -s "$OUT" ] && echo "wrote $OUT" || { echo "screenshot failed"; exit 1; }
