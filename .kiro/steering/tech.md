---
inclusion: always
---

# Tech rules

## Hard constraints

- The tool must work when `app/index.html` is double-clicked:
  - in Chrome or Edge, from `file://`
  - with no browser flags, no server, no install and no account
  - with no network: no CDN, no web fonts, no analytics. The editor tests fail when a request is not `file:`, `data:` or `blob:`.
- Plain HTML, CSS and JavaScript only:
  - Classic `<script>` tags hang everything on one global, `Dal`.
  - No ES modules (Chrome blocks module imports on `file://`), no bundler, no npm at run time.
- `file://` limits, and how the tool works around them:
  - A page cannot read another file with fetch or XHR. Projects open through a file input or the File System Access API.
  - The bundled sample is a `.dal.js` twin that sets `window.DAL_PROJECT_FILE`.
  - Chrome cannot start a worker from a `file://` script. The HEIC decoder (`app/vendor/libheif/libheif-bundle.wrapped.js`, libheif-js, LGPL-3.0) runs in a worker made from a Blob, and loads only when the first HEIC photo is picked.
- Editor to print view:
  - The editor opens `print.html?source=editor`.
  - That window posts "ready" to its opener, and the editor answers with the project through `postMessage`.
- `print.html` loads only `dal-format`, `dal-model`, `dal-photo`, `dal-render` and `dal-print`. Never load editor code, editor styles or the «67» egg there.
- Everything the tool needs lives inside `app/`. The editor tests fail if the editor reads a file outside it.

## Pages and PDF

- One renderer: `Dal.render` builds the pages for both the editor preview and the print view. Change pages in `app/js/dal-render.js` and `app/css/pages.css` only.
- The PDF comes from Chrome's print to PDF of `print.html`:
  - `@page { size: A4; margin: 0 }` with `print-color-adjust: exact`
  - The text must stay selectable.
  - Email and Instagram contacts stay links (`mailto:`, `https://www.instagram.com/<handle>/`).
  - The print view's `document.title` is the file name Chrome offers: «مبادرة دال - <event> - مقترح رعاية <year>».
- Fonts (`app/fonts/`):
  - Thmanyah Serif Text Black for headlines.
  - The static Alexandria TTFs (Regular, Medium, SemiBold, Bold) for text. Never use the variable Alexandria file: it made the PDF 3 times bigger.
  - Neither font has ﷺ or ۝, so keep the system fallback in the font stack.
- Use the pattern PNG tiles in `app/assets/tiles/`, not SVGs. The SVGs rasterised badly and made the PDF big.
- The tiles are made from `brand/patterns/tiles/` by `python3 tests/tools/make_tiles.py <strength>` (today 0.5, half the brand kit's contrast). Change the pattern strength there, never with CSS.
- Never use CSS `mask-image` or `opacity` on the patterns or photos. Chrome writes them into the PDF in ways that break:
  - With `mask-image`, Apple's PDF engine (iPhone, iPad, Mac Preview) hid most of the cover photo behind the pattern.
  - With `opacity`, Chrome drew the pattern tile at another size.
  - A unit test fails on either. Fades are done with `linear-gradient` overlays instead, as on the cover.
- After a change to page CSS, check the PDF in an Apple viewer too: AirDrop it to an iPhone, or open it in Preview on a Mac.
- Bidi: wrap every Latin run, number, date, email, handle and URL in `<bdi>` or `unicode-bidi: isolate`, using the `Dal.format` helpers. Without it, "9–10 December 2026" renders as "December 2026 10-9".
- Dates are stored as ISO strings. Hijri comes from `Intl.DateTimeFormat("ar-u-ca-islamic-umalqura-nu-latn")`, with an optional hand-typed override.
- Use Western digits, with thousands separators from 4 digits up (1,500).

## Line spacing (Arabic fonts)

- Thmanyah reaches about 0.5 em below a line (ي ج ع ق) and about 1.06 em above it (أ، لأ، لًا). Alexandria reaches 0.58 em below and up to 1.18 em above.
- Names set in Thmanyah therefore use `line-height: 1.6`. Margins take the extra height back, so a one-line name stays where the design has it and only wrapped lines move apart. See the "line spacing" block at the end of `app/css/pages.css`.
- `.role .type` has `margin-top: 2mm`. Less than that lets the dots of «راعي» touch «دعم نقدي».
- After any change to page CSS, fonts or text limits, run the tests. The ink check in `tests/typography.test.js` fails when two lines come closer than 0.1 mm.

## Photos

- Import (`app/js/dal-import.js`, in a Web Worker):
  - accepts JPEG, PNG and HEIC
  - decodes at reduced size and applies the EXIF orientation
  - shrinks the long edge to 2400 px and re-encodes as JPEG 0.85, which leaves no EXIF
  - takes about 1 second for a 200 MP phone photo
- Crop: `{ x, y, zoom }` in relative units, zoom 1.0-1.2. The crop can never leave the photo, and frames have a fixed aspect.
- At export (`app/js/dal-photo.js`), each photo is drawn at frame size × 2 (96 dpi) as JPEG 0.82.
- Size goal: 8 pages with 11 real photos under 4 MB (about 1.7 MB today), hard limit 8 MB.

## Data

- A project is one `.dal.json` file, `format: "dal-proposal"`, `version: 1`, with photos and logos embedded as data URLs.
- `Dal.model.load()` runs `MIGRATIONS` and fills in every missing field. Any schema change bumps `VERSION`, adds a migration, and updates the schema table in `README.md`.
- Limits and list sizes: `LIMITS` in `app/js/dal-model.js`. The checks and counters read them from there.
- Storage: the File System Access API where available, else a download and a file input. An IndexedDB backup is written every few seconds and when the tab is hidden.

## Tests

- Run `bash tests/run.sh` and make sure it exits 0 before calling any change done. It needs Google Chrome, Node, and Python 3 with Pillow and PyMuPDF (`pip install pillow pymupdf`).
- What it runs:
  - unit tests (`tests/unit.test.js`)
  - PDF renders of the sample, the one-day lecture and the stress project, plus a hand-over render from a copy of `app/` alone
  - editor tests in headless Chrome with no file-access flag (`tests/editor.test.js`)
  - the ink check (`tests/typography.test.js`)
  - the PDF report: pages, size, text, links (`tests/tools/pdf_report.py`)
- Test projects come from `tests/fixtures/`. Rebuild them with `node tests/tools/build-projects.js`.
- Headless Chrome is driven over `--remote-debugging-pipe`. Never open a debugging port or any other listening socket.
- Test photos are synthetic, made by `tests/tools/make_test_images.py`. Never put real photos or personal data into `tests/` or `app/sample/`.

## Do not

- Do not edit `brand/`. It is the source brand kit; copy what the tool needs into `app/assets/` or `app/fonts/`.
- Do not change the locked design (page set, order, A4, colors, fonts, layout) unless the team asks for it.
- Do not add sound, trackers or remote resources.
- Do not ship the internal build notes. Make the hand-over zip with `python3 tests/tools/make_zip.py`, which leaves out `.git`, `notes/`, test output and generated files, and scans the zip for private strings.
