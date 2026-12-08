---
inclusion: always
---

# Structure

```
OPEN-TOOL.html        double-click: opens app/index.html (or asks for Chrome or Edge)
README.md             Arabic quick start for the team, then the English maintainer guide and data schema
AGENTS.md             pointer for AI agents to these steering files
.kiro/steering/       product.md, tech.md, structure.md (this file)
app/                  the tool; give this folder to the team, whole
  index.html          editor
  print.html          clean print view of one export
  css/pages.css       the 8 page templates (editor preview and print view)
  css/editor.css      editor chrome, the export dialog, the «67» badge
  css/print.css       print view chrome (hint bar, hidden on paper)
  js/dal-format.js    digits, dates, Hijri, bidi isolation
  js/dal-model.js     project format, LIMITS, defaults, migrations, computed values, sample flags
  js/dal-photo.js     crop maths, export-time photo downscale
  js/dal-render.js    project -> pages, LABELS (fixed page wording), file title
  js/dal-checks.js    export checks (blocking items and warnings, each with its field path)
  js/dal-print.js     print view controller (loads a project or takes it from the editor)
  js/dal-store.js     project files and the IndexedDB backup
  js/dal-import.js    photo import (JPEG, PNG, HEIC) in a Web Worker
  js/dal-ui.js        element builder, dialogs, toasts
  js/dal-fields.js    form controls: text with counter, date with Hijri, photo with crop, lists
  js/dal-tabs.js      the content of each editor tab, the «فعالية سابقة» form, the «دليل سريع» text
  js/dal-editor.js    editor app: state, undo, preview, files, export dialog
  js/dal-egg.js       the «67» easter egg (editor only)
  fonts/ assets/      fonts, default logos, pattern tiles
  vendor/libheif/     HEIC decoder with its licence files
  sample/             the bundled sample project (.dal.json and its .dal.js twin)
tests/                run.sh, unit, editor and ink tests, fixtures, tools (build, report, zip)
brand/                source brand kit (read-only): colors, fonts, logos, patterns, BRAND.md
design/               approved reference mockup and the grey placeholder photos
notes/                internal build notes; not part of the hand-over zip
```

## Where to change what

| To change | Edit | Then |
|-----------|------|------|
| How a page looks | `app/css/pages.css`, and `app/js/dal-render.js` for its markup | `bash tests/run.sh`; look at `tests/out/*-pNN.png` |
| Fixed wording on the pages (eyebrows, closing line, units) | `LABELS` in `app/js/dal-render.js` | tests |
| A text limit or list size | `LIMITS` in `app/js/dal-model.js` | tests, including the ink check on the stress project |
| A form field, its label or hint | `app/js/dal-tabs.js` (controls in `app/js/dal-fields.js`) | editor tests |
| An export check | `app/js/dal-checks.js` | unit and editor tests |
| The «دليل سريع» steps | the guide list in `app/js/dal-tabs.js` | also the Arabic part of `README.md` |
| The project format | `VERSION`, `MIGRATIONS` and defaults in `app/js/dal-model.js` | schema table in `README.md` |
| Photo import or export quality | `app/js/dal-import.js`, `app/js/dal-photo.js` | tests; check the PDF size |
| The bundled sample | `tests/fixtures/sample.src.json`, then `node tests/tools/build-projects.js` | tests |
| A logo or font the tool uses | copy from `brand/` into `app/assets/` or `app/fonts/` | tests |
| How strong the background pattern is | `python3 tests/tools/make_tiles.py <strength>` (1 = brand kit, today 0.5) | tests; look at the pages |
| The hand-over zip | `python3 tests/tools/make_zip.py` | writes `dist/dal-proposal-tool.zip` |
