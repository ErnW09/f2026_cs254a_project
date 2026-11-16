#!/usr/bin/env bash
# Parse-check every site script with node (catches syntax errors that stop a page from registering).
set -u
SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bad=0
for f in "$SITE"/js/core/*.js "$SITE"/js/app.js "$SITE"/js/pages/*.js "$SITE"/data/*.js "$SITE"/data/glossary/*.js; do
  if ! node --check "$f" 2>/tmp/vx_syntax_err.txt; then
    echo "SYNTAX ERROR: ${f#$SITE/}"; head -5 /tmp/vx_syntax_err.txt; bad=1
  fi
done
[ $bad -eq 0 ] && echo "all scripts parse"
exit $bad
