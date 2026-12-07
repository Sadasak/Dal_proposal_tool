#!/bin/bash
# Renders the test projects with headless Chrome and checks the result.
#
#   bash tests/run.sh
#
# Output in tests/out/: <name>.pdf, <name>-pNN.png (one per page) and <name>.chrome.log,
# then a table with page counts, sizes, text and link checks. Exit status 1 when a check fails.
#
# Environment:
#   CHROME              Chrome or Chromium binary. Default: Google Chrome on macOS, else the first of
#                       google-chrome, chromium, chromium-browser on PATH.
#   DAL_CHROME_PROFILE  Use this profile folder for every Chrome run and keep it afterwards.
#                       Default: a fresh temporary profile for each run, removed when the run ends.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/tests/out"
APP_URL="file://$(printf '%s' "$ROOT/app" | sed 's/ /%20/g')"
VIRTUAL_TIME_MS=8000

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
if [ ! -x "$CHROME" ]; then
  CHROME="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
fi
if [ -z "$CHROME" ]; then
  echo "Chrome was not found. Set CHROME to the browser binary." >&2
  exit 2
fi

mkdir -p "$OUT"
failed=0

# render <name> <print.html query string>
render() {
  local name="$1" query="$2" profile status
  rm -f "$OUT/$name.pdf" "$OUT/$name".chrome.log "$OUT/$name"-p[0-9][0-9].png
  if [ -n "${DAL_CHROME_PROFILE:-}" ]; then
    profile="$DAL_CHROME_PROFILE"
    mkdir -p "$profile"
  else
    profile="$(mktemp -d)"
  fi
  "$CHROME" --headless=new --no-sandbox --disable-gpu --no-first-run --no-default-browser-check \
    --hide-scrollbars --allow-file-access-from-files --virtual-time-budget="$VIRTUAL_TIME_MS" \
    --user-data-dir="$profile" --no-pdf-header-footer --print-to-pdf="$OUT/$name.pdf" \
    "$APP_URL/print.html?$query" >"$OUT/$name.chrome.log" 2>&1
  status=$?
  if [ -z "${DAL_CHROME_PROFILE:-}" ] && [ -n "$profile" ] && [ -d "$profile" ]; then
    rm -r "$profile"
  fi
  if [ ! -s "$OUT/$name.pdf" ]; then
    echo "FAIL: Chrome did not write $name.pdf (exit $status), see tests/out/$name.chrome.log" >&2
    failed=1
  elif [ "$status" -ne 0 ]; then
    # Chrome sometimes hangs while shutting down after the PDF is complete; the checks below still run.
    echo "note: Chrome exited with status $status after writing $name.pdf, see tests/out/$name.chrome.log"
  fi
}

if command -v node >/dev/null 2>&1; then
  echo "== unit tests =="
  node "$ROOT/tests/unit.test.js" || failed=1
else
  echo "node was not found: unit tests skipped"
fi

echo "== rendering with $("$CHROME" --version 2>/dev/null) =="
render sample-event   "project=sample/sample.dal.json&type=event"
render sample-general "project=sample/sample.dal.json&type=general"
render lecture-event   "project=../tests/one-day-lecture.dal.json&type=event"
render lecture-general "project=../tests/one-day-lecture.dal.json&type=general"
# Every text at its limit and names on two lines: the pages are too full on purpose, and are still 8 and 7.
render stress-event   "project=../tests/stress.dal.json&type=event"
render stress-general "project=../tests/stress.dal.json&type=general"

# The hand-over is the app/ folder alone: a copy of it in another place, with nothing beside it, must still render the sample.
handover="$OUT/handover"
if [ -d "$handover" ]; then rm -r "$handover"; fi
mkdir -p "$handover"
cp -R "$ROOT/app" "$handover/app"
project_app_url="$APP_URL"
APP_URL="file://$(printf '%s' "$handover/app" | sed 's/ /%20/g')"
render handover-event "project=sample/sample.dal.json&type=event"
APP_URL="$project_app_url"
rm -r "$handover"

# The editor tests export a project with an attendance of 67: the PDF must show it once, with no «67» badge.
editor_pdf=""
if command -v node >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
  echo "== editor tests (headless Chrome with no file-access flag) =="
  rm -f "$OUT/editor-export.pdf" "$OUT"/editor-export-p[0-9][0-9].png
  python3 "$ROOT/tests/tools/make_test_images.py" "$ROOT/tests/fixtures/generated" || failed=1
  CHROME="$CHROME" node "$ROOT/tests/editor.test.js" || failed=1
  editor_pdf="editor-export=8:67=1"
else
  echo "node or python3 was not found: editor tests skipped"
fi

if command -v node >/dev/null 2>&1; then
  echo "== ink check: lines of text must not touch the line below =="
  CHROME="$CHROME" node "$ROOT/tests/typography.test.js" || failed=1
else
  echo "node was not found: ink check skipped"
fi

echo "== PDFs in tests/out =="
if command -v python3 >/dev/null 2>&1; then
  python3 "$ROOT/tests/tools/pdf_report.py" "$OUT" sample-event=8 sample-general=7 lecture-event=8 lecture-general=7 stress-event=8 stress-general=7 handover-event=8 $editor_pdf || failed=1
else
  echo "python3 was not found: only sizes are shown"
  wc -c "$OUT"/*.pdf
fi

exit "$failed"
