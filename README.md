# Dal sponsorship proposal tool · أداة مقترحات دال

<div dir="rtl">

## للفريق: البدء السريع

1. انقروا مرتين على `OPEN-TOOL.html` (أو على `app/index.html`). استعملوا Chrome أو Edge على الحاسوب. لا تحتاج الأداة إلى إنترنت ولا إلى تثبيت.
2. تبدأ الأداة بمقترح مثال كامل. عدّلوا كل تبويب، وكل حقل عليه «مثال» ما زال من المثال.
3. اضغطوا «حفظ» واحفظوا ملف المشروع (ينتهي بـ ‎.dal.json) خارج مجلد الأداة، مثلًا في مجلد الفريق المشترك. هذا الملف فيه عملكم كله: النصوص والصور.
4. للتصدير: اضغطوا «تصدير PDF» وراجعوا الملاحظات، ثم «طباعة / حفظ PDF». في نافذة الطباعة اختاروا «حفظ بتنسيق PDF»، وأوقفوا «الرؤوس والتذييلات»، وفعّلوا «رسومات الخلفية».
5. في السنة الجديدة: «نسخة لعام جديد» تنشئ ملفًا جديدًا يُبقي كل شيء عدا الفعاليات القادمة.

تنبيهات:

- يعدّل شخص واحد في كل مرة.
- النسخة الاحتياطية في المتصفح لا تغني عن «حفظ».
- لا تغيّروا الملفات داخل مجلد `app`. إن وصلتكم نسخة أحدث من الأداة فاستبدلوا المجلد كله، وملفات مشاريعكم لا تتأثر.
- «دليل سريع» داخل الأداة يشرح الباقي.

</div>

## For maintainers

A local tool for the Dal sponsors team. They fill in content in an Arabic, right-to-left editor and export A4 sponsorship proposals as PDFs through Chrome or Edge. It runs offline from `file://`: no server, no account, no network calls.

AI coding agents: read `AGENTS.md` and the steering files in `.kiro/steering/` first.

## Hand-over to the sponsors team

Make the hand-over zip with:

```
python3 tests/tools/make_zip.py
```

It writes `dist/dal-proposal-tool.zip`, with everything under one folder named `dal-proposal-tool/`. The zip holds the tool, this README, `AGENTS.md`, the steering files, `brand/`, `design/` and `tests/`. It leaves out `.git`, `notes/` (internal build notes), `dist/`, the test output and the generated test photos. Before it finishes, it scans every text file in the zip for private strings and stops if it finds one.

The team needs only `app/`, whole and with its subfolders:

1. Unzip anywhere (a shared drive or a USB stick works too).
2. Double-click `OPEN-TOOL.html` at the top of the folder, or `index.html` inside `app/`. In a browser other than Chrome or Edge, `OPEN-TOOL.html` explains how to open it in one of them instead.
3. The editor starts with the sample project. «دليل سريع» in the top bar explains the rest in Arabic.

The team keeps its own work in `.dal.json` project files, saved wherever it likes with «حفظ». A newer `app/` folder can replace the old one at any time; project files are not stored inside it.

`tests/run.sh` checks this: it renders the sample from a copy of `app/` that has nothing beside it, and the editor tests fail if the editor reads a file outside `app/`.

## Open the tool

- Editor: double-click `app/index.html` (Chrome or Edge). It opens with the sample project.
- «تصدير PDF» in the editor opens the export dialog: the proposal type (the general proposal, or one of the upcoming events), the optional «مقدّم إلى» name, the file name, the results of the checks and the print settings. «طباعة / حفظ PDF» then opens the print view and starts the browser's print dialog. There: destination "Save as PDF", headers and footers off, background graphics on.
- The file name Chrome offers is the title of the print view: «مبادرة دال - <event name> - مقترح رعاية <year>.pdf», or «مبادرة دال - مقترح رعاية <year>.pdf» for the general proposal. «مبادرة دال» is the initiative name from the settings.
- `app/print.html` opened by itself shows the bundled sample as an event proposal.

## Folder layout

```
OPEN-TOOL.html          double-click: opens app/index.html in Chrome or Edge
README.md               this file
AGENTS.md               pointer for AI coding agents
.kiro/steering/         steering for AI agents: product.md, tech.md, structure.md
app/
  index.html            editor
  print.html            clean print view of one export
  css/pages.css         the 8 page templates (shared by the editor preview and the print view)
  css/print.css         print view chrome
  css/editor.css        editor chrome
  js/dal-format.js      digits, dates, Hijri, bidi isolation
  js/dal-model.js       project format, defaults, migration hook, computed values, sample flags
  js/dal-photo.js       crop maths, export-time photo downscale
  js/dal-render.js      project -> pages (used by both the preview and the print view)
  js/dal-checks.js      export checks: blocking items and warnings, each with the path of its field
  js/dal-print.js       print view controller
  js/dal-store.js       project files and the IndexedDB backup
  js/dal-import.js      photo import (JPEG, PNG, HEIC) in a Web Worker
  js/dal-ui.js          element builder, dialogs, toasts
  js/dal-fields.js      form controls (text, date, photo with crop, lists ...)
  js/dal-tabs.js        content of each editor tab, the guide text
  js/dal-editor.js      editor application: state, undo, preview, files, export
  js/dal-egg.js         the «67» easter egg (editor only)
  fonts/                Thmanyah Black, Alexandria static TTFs (Regular, Medium, SemiBold, Bold)
  assets/               default logos and pattern tiles (copied from brand/)
  vendor/libheif/       HEIC decoder with its licence files
  sample/               sample.dal.json and sample.dal.js (same project, loadable from file://)
tests/
  run.sh                runs all tests
  unit.test.js          Node unit tests (format, model, renderer, checks)
  editor.test.js        editor tests in headless Chrome
  typography.test.js    ink check: finds text lines that touch the line below them
  fixtures/             sources of the test projects; generated/ holds the synthetic test photos
  tools/                build and check scripts
  one-day-lecture.dal.json   second test project
  stress.dal.json       third test project: every text at its limit, names that wrap to two lines
  out/                  PDFs, page PNGs and screenshots written by the tests
  tools/make_zip.py     makes the hand-over zip in dist/
  tools/make_tiles.py   makes the pattern tiles at a chosen strength
brand/                  brand kit (read-only input)
design/                 approved mockup and placeholder photos
notes/                  internal build notes (plan, build brief, build log); not in the zip
dist/                   the hand-over zip (not tracked)
```

All scripts are classic scripts on one global, `Dal`, because Chrome blocks ES modules on `file://`. `print.html` loads only `dal-format`, `dal-model`, `dal-photo`, `dal-render` and `dal-print`.

## How the pieces fit

- **One renderer.** `Dal.render.build(project, options)` returns the pages as HTML. The editor preview and the print view both use it, so what is previewed is what is printed.
- **Export.** The editor opens `print.html?source=editor` in a new window. That window posts "ready" to its opener and the editor answers with the project and the export choice (`postMessage`). This works between `file://` pages with no browser flag. The print view then draws each photo into a canvas at frame size x 2 (JPEG 0.82) and prints.
- **Project files.** «حفظ» and «فتح مشروع» use the File System Access API where the browser has it, else a download and a file input. A backup copy goes to IndexedDB every 4 seconds and when the tab is hidden; it is offered on the next start, or when a file older than its backup is opened.
- **Photos.** A picked photo is decoded at reduced size in a Web Worker (`createImageBitmap` with a resize), turned by its EXIF orientation, shrunk to 2400 px on the long edge and re-encoded as JPEG 0.85. The result has no EXIF. HEIC files are decoded by libheif first. Logos (SVG, PNG) are stored as they are.
- **Sample content.** Fields of the bundled sample are listed in `_sample` (see the schema). The editor shows «مثال» on them until they are edited or the tag is clicked.
- **Checks.** `Dal.checks.run(project, { type, eventId })` works on the data alone. Blocking: a required field is empty, an event export has no sponsor role, a text is over its limit. Warnings: a missing photo, a money split that differs from the cash total, numbers older than 6 months, sample content left, a deadline that has passed, a ticked past event that cannot be shown, a contact that cannot become a link. `Dal.checks.measure(root)` works on rendered pages at real size and warns when text leaves its box, when a page holds more than fits, or when a description runs to more than its three lines. Every item carries the path of its field (`events.0.roles.2.amount`); the export dialog shows the items as links and `Dal.editor.goToField(path)` opens the tab and focuses the field. Blocking items switch the print button off; warnings do not.
- **Background pattern.** The tiles in `app/assets/tiles/` are made from `brand/patterns/tiles/` by `python3 tests/tools/make_tiles.py <strength>`. Today the strength is 0.5, half the brand kit's contrast. The cover fades the pattern in with a gradient overlay. Do not use CSS `mask-image` or `opacity` on the pages: with a mask, Apple's PDF engine (iPhone, Mac Preview) hid most of the cover photo, and with opacity Chrome drew the tile at another size. A unit test fails on either.
- **Field paths on the pages.** Every text element the renderer writes has `data-f="<field path>"`. The overflow check uses it to name the field, and so can any later feature that needs to go from a page to its field.
- **Line spacing.** Thmanyah draws tails about half an em below a line (ي ج ع) and marks a little over one em above it (أ, لًا). Names set in it have `line-height: 1.6`, with margins that take the extra height back so a one-line name sits where the mockup has it. The renderer adds `tail` to a headline that ends a word in a deep tail and `high` to a cover title with a mark on a tall letter; only those get more room. See the "line spacing" block at the end of `app/css/pages.css`.

## Third-party code

| What | Where | Licence |
|------|-------|---------|
| libheif-js 1.23.7 (Emscripten build of libheif), HEIC/HEIF decoder | `app/vendor/libheif/` | LGPL-3.0, see `LICENSE` and `LICENSE-libheif` there |
| Alexandria font | `app/fonts/` | SIL OFL, see `Alexandria-OFL.txt` |
| Thmanyah Serif Text Black | `app/fonts/` | from the brand kit |

`libheif-bundle.wrapped.js` is the package's `libheif-wasm/libheif-bundle.js`, unchanged, inside a function. Chrome cannot start a worker from a `file://` script, so the importer reads that function's source and runs it in a worker made from a Blob. To update the decoder:

```
npm pack libheif-js@<version> && tar -xzf libheif-js-<version>.tgz && node tests/tools/build-vendor.js ./package
```

## Data schema (`.dal.json`, version 1)

One JSON object. Photos and logos are embedded as data URLs. `Dal.model.load()` upgrades older versions (see `MIGRATIONS` in `app/js/dal-model.js`) and fills in every missing field.

| Key | Content |
|-----|---------|
| `format`, `version` | `"dal-proposal"`, `1` |
| `settings` | `initiativeName`, `universityName`, `city`, `instagram`, `year`, `deadline` (date), `showHijri` |
| `brand` | `dalLogoOnLight`, `dalLogoOnDark`, `htuLogoOnLight`, `htuLogoOnDark` (data URL, empty = bundled file), `coverPhoto` (photo) |
| `about` | `headline`, `lead`, `description`, `photo`, `numbers[]` (`value`, `label`; the first is the big one), `asOf` (`YYYY-MM`), `universityTitle`, `universityText` |
| `journey` | `headline` |
| `programs` | `headline`, `lead`, `items[]` (`name`, `line`, `photo`) |
| `why` | `headline`, `photo`, `reasons[]` (`title`, `text`) |
| `support` | `headlineGeneral`, `headlineEvent`, `lead`, `ways[]` (roles of the general export, no amounts) |
| `perks[]` | shared perk list: `id`, `text` |
| `contact` | `headline`, `leadGeneral`, `leadEvent`, `steps[]` (`title`, `text`), `contacts[]` (`label`, `value`, `kind`: `email`, `instagram`, `phone`, `text`) |
| `events[]` | see below |
| `export` | last export choice: `type` (`event` or `general`), `eventId`, `preparedFor` |

An event: `id`, `status` (`upcoming` or `done`), `name`, `date`, `tagline`, `lead`, `description`, `place`, `audience`, `expectedAttendance`, `phases[]` (`label`, `date`), `programme[]` (`date`, `title`, `note`), `highlights[]` (`title`, `text`), `photo`, `roles[]`, `budget[]` (`item`, `amount`), `after` (`attendance`, `result`, `photo`, `sponsors[]` (`name`, `logo`, `public`), `showInJourney`).

A role: `id`, `name`, `covers`, `kind` (`cash` or `inkind`), `amount` (JOD or `null`), `perks[]` (ids from the shared list), `status` (`available` or `taken`).

Shared shapes:

- date: `{ "start": "YYYY-MM-DD", "end": "YYYY-MM-DD" or "", "hijri": "" }`. `hijri` is an optional hand-typed override of the computed Hijri text.
- photo: `{ "src": "data:image/jpeg;base64,...", "crop": { "x": 0-1, "y": 0-1, "zoom": 1-1.2 } }` or `null`. `x` and `y` place the frame inside the part of the photo that does not fit, like CSS `object-position`, so a crop can never leave the photo.
- `_sample`: an optional list of field names on any object. It marks fields that still hold sample content («مثال»). A date and a photo count as one field each.

The token `{الفعالية}` in `support.headlineEvent` and `contact.leadEvent` is replaced by the event name.

Computed, never stored: the cash total (sum of the cash roles, taken ones included), which perks are common to all roles, page numbers, Hijri dates, the journey order.

## Tests

```
bash tests/run.sh
```

It needs Google Chrome, Node, and Python 3 with Pillow and PyMuPDF (`pip install pillow pymupdf`). It runs, in order:

1. `tests/unit.test.js`: format rules, the model, the page builder and every data check, under Node.
2. Renders of the three test projects as event and general exports to `tests/out/*.pdf` (headless Chrome, `--allow-file-access-from-files` so `print.html` can read the `.dal.json` files), and one render of the sample from a copy of `app/` alone (the hand-over).
3. `tests/editor.test.js`: the editor in headless Chrome started with **no** file-access flag and driven over `--remote-debugging-pipe` (no debugging port). It covers every tab, editing, lists, undo, photo import (a 12240 x 16320 JPEG with EXIF orientation and GPS, and a HEIC file), the crop control, the «فعالية سابقة» form, the export dialog, every check with its link to the field, the overflow warning on a 300-character description and on the stress project, save and reopen, «نسخة لعام جديد», the backup, the export handoff and the «67» easter egg. It writes screenshots and `editor-export.pdf` to `tests/out/`.
4. `tests/typography.test.js`: the ink check. For every text line of the stress project, the sample and the lecture it draws the line on a canvas, reads where the ink starts and ends, and fails when two neighbouring lines are closer than 0.1 mm. Each project is also checked with its texts replaced by worst-case words (راعي، لأهل، أهلًا، زكّاها). Results in `tests/out/typography-results.json`; `DAL_INK_VERBOSE=1` lists every kind of pair.
5. `tests/tools/pdf_report.py`: page counts, sizes, selectable text, the mailto and Instagram links, and one PNG per page.

The stress pages are too full on purpose, so their PDFs show clipped content; the editor test checks that the overflow warning names each of those pages.

The synthetic test photos (coloured blocks, no people) are made by `tests/tools/make_test_images.py` into `tests/fixtures/generated/` on the first run.

Environment variables: `CHROME` (browser binary), `DAL_CHROME_PROFILE` (reuse one profile folder instead of a temporary one per run).

To rebuild the three test projects after editing `tests/fixtures/*.src.json` or `tests/fixtures/stress.js`:

```
node tests/tools/build-projects.js
```
