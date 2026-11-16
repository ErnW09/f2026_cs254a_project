#!/usr/bin/env bash
# Render every page (or one) in headless Chrome and print the selftest report.
#   tools/selftest.sh            # all pages
#   tools/selftest.sh launch     # one page
# Exit code 1 if any page threw, logged an error, used an unknown [[term]] or a malformed ref.
set -euo pipefail
SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHROME="${CHROME:-$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser)}"
URL="file://$SITE/index.html?selftest=1"
[ $# -ge 1 ] && URL="$URL&page=$1"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
timeout "${SELFTEST_TIMEOUT:-90}" "$CHROME" --headless=new --disable-gpu --no-sandbox --no-first-run --user-data-dir="$TMP/profile" \
  --virtual-time-budget=20000 --dump-dom "$URL" 2>"$TMP/stderr" >"$TMP/dom.html" || true
python3 - "$TMP/dom.html" <<'EOF'
import html, json, re, sys
dom = open(sys.argv[1], encoding="utf-8", errors="replace").read()
m = re.search(r'<pre id="vx-selftest">(.*?)</pre>', dom, re.S)
if not m:
    print("selftest report not found (boot failed?). First 2000 chars of DOM:\n" + dom[:2000]); sys.exit(1)
r = json.loads(html.unescape(m.group(1)))
fail = False
print(f"glossary entries: {r['glossaryCount']}")
for pid in r.get("missingPages", []):
    print(f"FAIL  {pid:12} page never registered (script failed to load or parse?)"); fail = True
for e in r.get("loadErrors", []):
    print(f"FAIL  load error: {e[:400]}"); fail = True
for pid, p in r["pages"].items():
    probs = p["newErrors"] + [f"unknown term [[{t}]]" for t in p["newMissingTerms"]] + [f"bad ref {b}" for b in p["newBadRefs"]]
    flag = "FAIL" if probs else ("stub" if p["stub"] else "ok")
    fail |= bool(probs)
    print(f"{flag:5} {pid:12} sections={p['sections']:<3} svgs={p['svgs']:<3} refs={p['refs']:<4} terms={p['terms']:<4} text={p['textLength']}")
    for x in probs: print("      - " + x[:400])
    for w in p["newWarnings"]: print("      ~ " + w[:300])
glob = [w for w in r["warnings"] if not any(w in p["newWarnings"] for p in r["pages"].values())]
for w in glob: print("warning: " + w[:300])
sys.exit(1 if fail else 0)
EOF
