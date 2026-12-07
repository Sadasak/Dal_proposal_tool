/*
 * Editor tests. They drive app/index.html in headless Chrome started with no file-access flag,
 * so the page behaves as it does after a double-click.
 *
 *   node tests/editor.test.js
 *
 * Needs the synthetic photos: python3 tests/tools/make_test_images.py tests/fixtures/generated
 * Writes screenshots, the exported PDF and editor-results.json to tests/out/.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { launch, sleep } = require("./tools/chrome.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "tests/out");
const DOWNLOADS = path.join(OUT, "downloads");
const PHOTOS = path.join(ROOT, "tests/fixtures/generated");
const EDITOR_URL = "file://" + encodeURI(ROOT) + "/app/index.html";
const TABS = ["cover", "about", "journey", "programs", "event", "why", "support", "contact", "events", "perks", "settings"];
const PREVIEW_WAIT_MS = 320;
const EGG_COOLDOWN_MS = 10200;

/** Helpers that live in the page. T.type sets a field the way typing does (value, then an input event). */
const PAGE_HELPERS = `
  window.T = {
    scope() { const open = document.querySelectorAll("dialog[open]"); return open.length ? open[open.length - 1] : document.getElementById("form"); },
    field(path) { const el = this.scope().querySelector('[data-path="' + path + '"]'); if (!el) throw new Error("no field " + path); return el; },
    type(path, value) { const el = this.field(path); el.focus(); el.value = value; el.dispatchEvent(new InputEvent("input", { bubbles: true })); return el.value; },
    click(selector) { const el = document.querySelector(selector); if (!el) throw new Error("no element " + selector); el.click(); return true; },
    dialogTitle() { const open = document.querySelectorAll("dialog[open]"); return open.length ? open[open.length - 1].querySelector(".dialog-title").textContent : ""; },
    answer(value) { const open = document.querySelectorAll("dialog[open]"); const button = open.length && open[open.length - 1].querySelector('.dialog-actions [data-action="' + value + '"]'); if (!button) throw new Error("no dialog button " + value); button.click(); return true; },
    project() { return Dal.editor.state.project; },
    pageText(key) { const thumb = document.querySelector('#thumbs .thumb[data-page="' + key + '"]'); return thumb ? thumb.textContent : ""; },
    center(selector) { const el = document.querySelector(selector); el.scrollIntoView({ block: "center" }); const box = el.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height, left: box.x, top: box.y }; },
    async corners(src) {
      const img = new Image(); img.src = src; await img.decode();
      const canvas = document.createElement("canvas"); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(img, 0, 0);
      const at = (x, y) => Array.from(context.getImageData(Math.round(canvas.width * x), Math.round(canvas.height * y), 1, 1).data.slice(0, 3));
      return { width: canvas.width, height: canvas.height, topLeft: at(0.25, 0.25), topRight: at(0.75, 0.25), bottomLeft: at(0.25, 0.75), bottomRight: at(0.75, 0.75) };
    },
    watchGaps() { this.gap = 0; let last = performance.now(); clearInterval(this.timer); this.timer = setInterval(() => { const now = performance.now(); this.gap = Math.max(this.gap, now - last); last = now; }, 20); },
  };
  true;
`;

const results = { steps: [], imports: {} };
let failed = 0;

async function step(name, run) {
  try {
    const note = await run();
    results.steps.push({ name, ok: true, note: note || "" });
    console.log("  ok   " + name + (note ? "  [" + note + "]" : ""));
  } catch (error) {
    failed += 1;
    results.steps.push({ name, ok: false, note: String(error.message) });
    console.log("  FAIL " + name + "\n       " + String(error.message).split("\n").join("\n       "));
  }
}

const js = (value) => JSON.stringify(value);

/** Names of the segments in a JPEG header, to prove there is no APP1 (EXIF or XMP) segment. */
function jpegSegments(buffer) {
  const names = [];
  let offset = 2;
  while (offset + 4 <= buffer.length && buffer[offset] === 0xff && buffer[offset + 1] !== 0xda) {
    names.push("APP" + (buffer[offset + 1] - 0xe0));
    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  return names.filter((name) => /^APP\d+$/.test(name));
}

function isColor(actual, expected) {
  return actual.every((channel, i) => Math.abs(channel - expected[i]) <= 25);
}

async function main() {
  fs.mkdirSync(DOWNLOADS, { recursive: true });
  const browser = await launch({ width: 1440, height: 900 });
  const requests = [];
  let page;

  async function openEditor() {
    await page.goto(EDITOR_URL);
    await page.waitFor("window.Dal && Dal.editor && Dal.editor.ready", 20000, "the editor to start");
    await page.evaluate(PAGE_HELPERS);
    await page.evaluate("document.fonts.ready.then(() => true)");
  }
  const tab = async (id) => {
    await page.evaluate("T.click('[data-tab=\"" + id + "\"]')");
    await sleep(PREVIEW_WAIT_MS);
  };
  const shot = (name, clip) => page.screenshot(path.join(OUT, name + ".png"), clip);
  const project = (expression) => page.evaluate("JSON.stringify(((p) => " + expression + ")(T.project()))").then(JSON.parse);

  /** Imports a photo through the file input of a photo control and returns what came out. */
  async function importPhoto(inputPath, fileName) {
    await page.evaluate("Dal.fields.lastImport = null; T.watchGaps(); window.sawBusy = false; new MutationObserver(() => { if (document.querySelector('.photo-empty.busy')) window.sawBusy = true; }).observe(document.body, { childList: true, subtree: true }); true");
    await page.setFiles('[data-photo-input="' + inputPath + '"]', [path.join(PHOTOS, fileName)]);
    await page.waitFor("Dal.fields.lastImport", 170000, "the import of " + fileName);
    return page.evaluate("JSON.stringify(Object.assign({ gap: Math.round(T.gap), sawBusy: window.sawBusy }, Dal.fields.lastImport))").then(JSON.parse);
  }

  /** Checks an imported photo: size, orientation applied, no EXIF. The source is turned by EXIF orientation 6. */
  async function checkImported(photoExpression, info, label) {
    const src = await page.evaluate("(" + photoExpression + ").src");
    const bytes = Buffer.from(src.split(",")[1], "base64");
    const apps = jpegSegments(bytes);
    const seen = JSON.parse(await page.evaluate("T.corners((" + photoExpression + ").src).then(JSON.stringify)"));
    assert.ok(src.startsWith("data:image/jpeg;base64,"), "the photo is stored as a JPEG data URL");
    assert.ok(!apps.includes("APP1") && !bytes.includes(Buffer.from("Exif")), "no EXIF segment, found " + apps.join(" "));
    assert.ok(Math.max(seen.width, seen.height) <= 2400, "long edge " + Math.max(seen.width, seen.height));
    assert.ok(seen.width > seen.height, "landscape after the EXIF turn: " + seen.width + " x " + seen.height);
    assert.ok(isColor(seen.topLeft, [30, 60, 200]) && isColor(seen.topRight, [200, 30, 30]) && isColor(seen.bottomLeft, [235, 200, 40]) && isColor(seen.bottomRight, [20, 150, 60]), "corner colours after the turn: " + js(seen));
    assert.ok(info.sawBusy, "the progress state was shown");
    assert.ok(info.gap < 250, "the tab stayed responsive, longest pause " + info.gap + " ms");
    results.imports[label] = { ms: info.ms, source: info.sourceWidth + " x " + info.sourceHeight, result: seen.width + " x " + seen.height, bytes: bytes.length, longestPauseMs: info.gap, exif: "none" };
    return info.ms + " ms, " + info.sourceWidth + " x " + info.sourceHeight + " -> " + seen.width + " x " + seen.height + ", " + Math.round(bytes.length / 1024) + " KB, longest pause " + info.gap + " ms, no EXIF";
  }

  try {
    fs.readdirSync(DOWNLOADS).forEach((name) => fs.unlinkSync(path.join(DOWNLOADS, name)));
    page = await browser.newPage();
    await page.send("Network.enable");
    await page.send("Page.setInterceptFileChooserDialog", { enabled: true });
    page.on("Network.requestWillBeSent", (params) => requests.push(params.request.url));
    const waitForDownload = await browser.allowDownloads(DOWNLOADS);

    await openEditor();
    await page.evaluate("Dal.store.clearBackup()");
    await openEditor();

    /* ---------- start ---------- */

    await step("the editor opens from file:// with no browser flag and shows the sample", async () => {
      assert.strictEqual(await page.evaluate("location.protocol"), "file:");
      assert.strictEqual(await page.evaluate("Dal.editor.state.pages.length"), 8);
      assert.ok(await page.evaluate("document.querySelector('#preview-doc .page.cover') !== null"), "the preview shows the cover");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('#thumbs .thumb').length"), 8);
      assert.strictEqual(await page.evaluate("document.querySelectorAll('dialog[open]').length"), 0);
      assert.strictEqual(await page.evaluate("getComputedStyle(document.getElementById('form')).direction"), "rtl");
      const form = await page.evaluate("JSON.stringify(document.getElementById('form').getBoundingClientRect())").then(JSON.parse);
      const preview = await page.evaluate("JSON.stringify(document.getElementById('preview-area').getBoundingClientRect())").then(JSON.parse);
      assert.ok(form.x > preview.x, "the form is on the right and the preview on the left");
      return "secure context: " + (await page.evaluate("window.isSecureContext")) + ", file pickers in this browser: " + (await page.evaluate("Dal.store.hasPickers()"));
    });

    await step("a click on a page thumbnail jumps to that page and its tab", async () => {
      await page.evaluate("T.click('#thumbs .thumb[data-page=\"why\"]')");
      await sleep(PREVIEW_WAIT_MS);
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([Dal.editor.state.previewPage, Dal.editor.state.tab, document.querySelector('#preview-doc .page').dataset.page, document.getElementById('page-label').textContent])").then(JSON.parse), ["why", "why", "why", "لماذا دال؟ · 6 / 8"]);
    });

    await step("the preview follows «نوع المقترح»: general proposal and event proposal", async () => {
      const choose = (value) => page.evaluate("(() => { const s = document.getElementById('view-select'); s.value = '" + value + "'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
      await choose("general");
      await tab("support");
      const general = await page.evaluate("document.getElementById('preview-doc').textContent");
      assert.strictEqual(await page.evaluate("Dal.editor.state.pages.length"), 7);
      assert.ok(general.includes("كيف تدعم دال؟") && !general.includes("دينار") && !general.includes("محجوز"), "the general support page has no amounts");
      assert.strictEqual(await page.evaluate("document.querySelector('#form [data-list=\"events.0.roles\"]')"), null, "event roles are not offered in the general view");
      await choose("event:evt-zad-alqulub");
      await sleep(PREVIEW_WAIT_MS);
      const event = await page.evaluate("document.getElementById('preview-doc').textContent");
      assert.strictEqual(await page.evaluate("Dal.editor.state.pages.length"), 8);
      assert.ok(event.includes("كيف تدعم الفعالية؟") && event.includes("1,500") && event.includes("محجوز"), "the event support page has the amounts");
      assert.ok(await page.evaluate("document.querySelector('#form [data-list=\"events.0.roles\"]') !== null"), "event roles are offered in the event view");
    });

    await step("every tab opens; every field has a label and a one-line hint", async () => {
      const counts = [];
      for (const id of TABS) {
        await tab(id);
        await shot("editor-tab-" + id);
        const info = await page.evaluate("JSON.stringify({ fields: document.querySelectorAll('#form .field').length, bare: [...document.querySelectorAll('#form .field')].filter((f) => !f.querySelector('.field-label, .toggle') || !f.querySelector('.field-hint')).map((f) => f.dataset.field), on: document.querySelector('.tab.on').dataset.tab })").then(JSON.parse);
        assert.strictEqual(info.on, id);
        assert.deepStrictEqual(info.bare, [], "fields with no label or hint in tab " + id);
        counts.push(id + " " + info.fields);
      }
      await tab("about");
      assert.strictEqual(await page.evaluate("document.querySelector('[data-list=\"about.numbers\"] .footnote').textContent"), "اكتبوا أرقام دال الكلية، حتى لو لم تُدخلوا كل الفعاليات هنا.");
      return "fields per tab: " + counts.join(", ");
    });

    await step("the «دليل سريع» panel opens", async () => {
      await page.evaluate("T.click('[data-action=\"guide\"]')");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "دليل سريع");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('dialog[open] .guide li').length"), 8);
      await shot("editor-guide");
      await page.evaluate("T.answer(true)");
    });

    /* ---------- editing ---------- */

    await step("typing updates the preview, clears the «مثال» tag and marks the project unsaved", async () => {
      await tab("about");
      assert.ok(await page.evaluate("document.querySelector('[data-field=\"about.headline\"] .sample-tag') !== null"), "the sample field starts with a tag");
      await page.evaluate("T.type('about.headline', 'مبادرة دال الطلابية')");
      await sleep(PREVIEW_WAIT_MS);
      assert.ok((await page.evaluate("document.getElementById('preview-doc').textContent")).includes("مبادرة دال الطلابية"));
      assert.ok(await page.evaluate("document.querySelector('[data-field=\"about.headline\"] .sample-tag') === null"), "the tag is gone");
      assert.ok(await page.evaluate("document.querySelector('[data-field=\"about.lead\"] .sample-tag') !== null"), "other fields keep their tag");
      assert.strictEqual(await page.evaluate("document.getElementById('file-state').textContent"), "تغييرات غير محفوظة");
      assert.deepStrictEqual(await project("[p.about._sample.includes('headline'), p.about._sample.includes('lead')]"), [false, true]);
    });

    await step("a click on a «مثال» tag confirms the content as it is", async () => {
      await page.evaluate("T.click('[data-field=\"about.lead\"] .sample-tag')");
      assert.deepStrictEqual(await project("[p.about._sample.includes('lead'), p.about.lead]"), [false, "نقرّب طلاب الجامعة من القرآن الكريم"]);
    });

    await step("Arabic-Indic digits become Western digits while typing", async () => {
      await tab("settings");
      assert.strictEqual(await page.evaluate("T.type('settings.year', '٢٠٢٧')"), "2027");
      assert.strictEqual(await project("p.settings.year"), "2027");
      await page.evaluate("T.type('settings.year', '2026')");
      await tab("about");
      assert.strictEqual(await page.evaluate("T.type('about.numbers.0.value', '٦٠٠+')"), "600+");
    });

    await step("limits: the field stops at its limit and the counter turns red above it", async () => {
      await tab("about");
      assert.strictEqual(await page.evaluate("T.field('about.description').maxLength"), 300);
      assert.strictEqual(await page.evaluate("T.field('about.numbers.0.value').maxLength"), 8);
      assert.strictEqual(await page.evaluate("T.field('about.numbers.0.label').maxLength"), 30);
      const counter = "document.querySelector('[data-field=\"about.description\"] .counter')";
      await page.evaluate("T.type('about.description', 'ن'.repeat(300))");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([" + counter + ".textContent, " + counter + ".classList.contains('over')])").then(JSON.parse), ["300 / 300", false]);
      await page.evaluate("T.type('about.description', 'ن'.repeat(301))");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([" + counter + ".textContent, " + counter + ".classList.contains('over')])").then(JSON.parse), ["301 / 300", true]);
      await page.evaluate("T.type('about.description', 'وصف قصير للمبادرة.')");
    });

    await step("lists: add, move, delete after a confirmation, and Ctrl+Z brings the item back", async () => {
      await tab("programs");
      const names = () => project("p.programs.items.map((item) => item.name)");
      const before = await names();
      await page.evaluate("T.click('[data-add=\"programs.items\"]')");
      await page.evaluate("T.type('programs.items.4.name', 'برنامج جديد')");
      assert.strictEqual((await names()).length, 5);
      await page.evaluate("T.click('[data-item=\"programs.items.4\"] [data-move=\"up\"]')");
      assert.deepStrictEqual(await names(), before.slice(0, 3).concat(["برنامج جديد", before[3]]));
      await page.evaluate("T.click('[data-item=\"programs.items.3\"] [data-remove]')");
      assert.ok((await page.evaluate("T.dialogTitle()")).startsWith("حذف"), "a confirmation is asked");
      await page.evaluate("T.answer(false)");
      assert.strictEqual((await names()).length, 5, "answering no keeps the item");
      await page.evaluate("T.click('[data-item=\"programs.items.3\"] [data-remove]')");
      await page.evaluate("T.answer(true)");
      assert.deepStrictEqual(await names(), before);
      await page.evaluate("document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, bubbles: true })); true");
      assert.strictEqual((await names()).length, 5, "undo restores the deleted item");
      await page.evaluate("T.click('[data-action=\"undo\"]')");
      assert.deepStrictEqual(await names(), before, "the undo button, pressed again, redoes the delete");
      await tab("about");
      assert.ok(await page.evaluate("document.querySelector('[data-add=\"about.numbers\"]').disabled"), "add is off at the maximum of 4 numbers");
    });

    await step("undo also answers ⌘+Z, and the guide and the button say so", async () => {
      await tab("about");
      const before = await project("p.about.universityTitle");
      await page.evaluate("T.type('about.universityTitle', 'عنوان مؤقت'); document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', metaKey: true, bubbles: true })); true");
      assert.strictEqual(await project("p.about.universityTitle"), before);
      await page.evaluate("T.click('[data-action=\"guide\"]')");
      assert.ok((await page.evaluate("document.querySelector('dialog[open] .guide').textContent")).includes("Ctrl+Z أو ⌘+Z"));
      await page.evaluate("T.answer(true)");
      assert.strictEqual(await page.evaluate("document.getElementById('undo-button').title"), "Ctrl+Z أو ⌘+Z");
    });

    /* ---------- photos ---------- */

    await step("photo import: 12240 x 16320 JPEG with EXIF orientation and GPS", async () => {
      await tab("about");
      const info = await importPhoto("about.photo", "big-200mp.jpg");
      assert.strictEqual(info.error, undefined, "import error " + info.error);
      assert.deepStrictEqual(await project("[p.about.photo.crop, Boolean(p.about._sample && p.about._sample.includes('photo'))]"), [{ x: 0.5, y: 0.5, zoom: 1 }, false]);
      return checkImported("T.project().about.photo", info, "big-200mp.jpg");
    });

    await step("photo import: HEIC", async () => {
      await tab("why");
      const info = await importPhoto("why.photo", "phone-12mp.heic");
      assert.strictEqual(info.error, undefined, "import error " + info.error);
      assert.strictEqual(info.kind, "heic");
      return checkImported("T.project().why.photo", info, "phone-12mp.heic");
    });

    await step("photo import: a file that is not a photo is refused with a message", async () => {
      const info = await importPhoto("why.photo", "../one-day-lecture.src.json");
      assert.strictEqual(info.error, "unsupported");
      assert.ok((await page.evaluate("document.querySelector('[data-field=\"why.photo\"] .photo-status.error').textContent")).length > 10);
    });

    await step("crop: dragging never leaves the photo and zoom stops at 1.2", async () => {
      await tab("about");
      const crop = () => project("p.about.photo.crop");
      const frame = '[data-crop-frame="about.photo"]';
      let box = await page.evaluate("JSON.stringify(T.center('" + frame + "'))").then(JSON.parse);
      await page.drag(box, { x: box.x + 150, y: box.y + 900 });
      assert.deepStrictEqual(await crop(), { x: 0.5, y: 0, zoom: 1 }, "dragged down past the top edge: stops at y = 0, and x cannot move at zoom 1");
      await page.drag(box, { x: box.x - 150, y: box.y - 2000 });
      assert.deepStrictEqual(await crop(), { x: 0.5, y: 1, zoom: 1 }, "dragged up past the bottom edge: stops at y = 1");
      const range = "document.querySelector('[data-zoom=\"about.photo\"]')";
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([" + range + ".min, " + range + ".max])").then(JSON.parse), ["1", "1.2"]);
      await page.evaluate(range + ".value = '3'; " + range + ".dispatchEvent(new InputEvent('input', { bubbles: true })); true");
      assert.strictEqual((await crop()).zoom, 1.2);
      assert.strictEqual(await page.evaluate("Dal.photo.cleanCrop({ x: 0.5, y: 0.5, zoom: 9 }).zoom"), 1.2);
      box = await page.evaluate("JSON.stringify(T.center('" + frame + "'))").then(JSON.parse);
      await page.drag(box, { x: box.x + 3000, y: box.y });
      assert.deepStrictEqual(await crop(), { x: 0, y: 1, zoom: 1.2 }, "zoomed in, dragged right past the left edge: stops at x = 0");
      await page.evaluate(range + ".value = '1.1'; " + range + ".dispatchEvent(new InputEvent('input', { bubbles: true })); true");
      await page.drag(box, { x: box.x - 40, y: box.y - 10 });
      const dragged = await crop();
      assert.ok(dragged.x > 0 && dragged.x < 1 && dragged.zoom === 1.1, js(dragged));
      await page.evaluate("(() => { const frame = document.querySelector('" + frame + "'); frame.focus(); frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return true; })()");
      const final = await crop();
      assert.ok(Math.abs(final.x - Math.min(1, dragged.x + 0.05)) < 1e-9 && final.y === dragged.y, "an arrow key moves the crop by one step: " + js(final));
      await sleep(PREVIEW_WAIT_MS);
      const field = await page.evaluate("JSON.stringify(T.center('[data-field=\"about.photo\"]'))").then(JSON.parse);
      await shot("editor-photo-crop", { x: Math.max(0, field.left - 12), y: Math.max(0, field.top - 12), width: field.width + 24, height: field.height + 24 });
      const style = await page.evaluate("document.querySelector('#preview-doc [data-photo=\"about.photo\"] img').getAttribute('style')");
      assert.ok(style.includes("width:110%"), "the preview shows the same crop: " + style);
    });

    /* ---------- events ---------- */

    const addPastEvent = async (name, date, withPhoto, shotName) => {
      await page.evaluate("T.click('#form [data-action=\"add-past\"]')");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "فعالية سابقة");
      const index = (await project("p.events.length")) - 1;
      const base = "events." + index;
      const paths = await page.evaluate("JSON.stringify([...document.querySelectorAll('dialog[open] [data-path]')].map((el) => el.dataset.path))").then(JSON.parse);
      assert.deepStrictEqual(paths, [base + ".name", base + ".after.attendance", base + ".date.start", base + ".date.end", base + ".date.hijri", base + ".after.result"], "the short form has only the short fields");
      await page.evaluate("T.answer(true)");
      assert.ok((await page.evaluate("document.querySelector('dialog[open] .dialog-problem').textContent")).length > 0, "a name and a date are asked for");
      await page.evaluate("T.type('" + base + ".name', " + js(name) + "); T.type('" + base + ".date.start', '" + date + "'); T.type('" + base + ".after.result', 'لقاء مفتوح حضره طلاب من كل التخصصات.'); T.type('" + base + ".after.attendance', '80+'); true");
      assert.strictEqual(await page.evaluate("document.querySelector('dialog[open] .dialog-problem').textContent"), "", "the message goes once the form is edited");
      if (withPhoto) {
        const info = await importPhoto(base + ".after.photo", "phone-12mp.jpg");
        assert.strictEqual(info.error, undefined, "import error " + info.error);
      }
      if (shotName) await shot(shotName);
      await page.evaluate("T.answer(true)");
      await sleep(PREVIEW_WAIT_MS);
      return index;
    };

    await step("«فعالية سابقة»: the short form adds an event that appears on مسيرتنا", async () => {
      await tab("journey");
      const index = await addPastEvent("ملتقى الربيع", "2024-03-10", true, "editor-past-event-form");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('dialog[open]').length"), 0);
      assert.deepStrictEqual(await project("[p.events[" + index + "].status, p.events[" + index + "].after.showInJourney, Dal.model.journeyEvents(p).map((ev) => ev.name)[0]]"), ["done", true, "ملتقى الربيع"]);
      const text = await page.evaluate("T.pageText('journey')");
      assert.ok(text.includes("ملتقى الربيع") && text.includes("10 مارس 2024") && text.includes("80+"), "the journey page shows the new event");
      const checks = await page.evaluate("JSON.stringify((() => { const r = Dal.editor.checkExport(Dal.editor.currentView()); return r.blocking.concat(r.warnings).map((item) => item.level + ' ' + item.code + ' ' + item.path); })())").then(JSON.parse);
      assert.ok(!checks.some((line) => line.startsWith("block ") || line.includes(" events." + index + ".")), "the event passes the checks with only its short fields: " + js(checks));
      await shot("editor-past-event-added");
    });

    await step("مسيرتنا: a fifth tick is refused until another one is removed", async () => {
      const index = await addPastEvent("لقاء الخريف", "2024-10-02", true);
      const id = await project("p.events[" + index + "].id");
      assert.strictEqual(await project("p.events[" + index + "].after.showInJourney"), false, "the fifth event is added without a tick");
      const tick = "document.querySelector('[data-journey-tick=\"" + id + "\"]')";
      await page.evaluate(tick + ".click(); true");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "الصفحة ممتلئة");
      await page.evaluate("T.answer(true)");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([" + tick + ".checked, Dal.model.journeyTicked(T.project())])").then(JSON.parse), [false, 4]);
      const other = await project("p.events.find((ev) => ev.name === 'ملتقى الربيع').id");
      await page.evaluate("document.querySelector('[data-journey-tick=\"" + other + "\"]').click(); true");
      await page.evaluate(tick + ".click(); true");
      assert.strictEqual(await project("p.events[" + index + "].after.showInJourney"), true, "after removing one tick the fifth event can be ticked");
    });

    await step("«فعالية سابقة»: cancelling leaves the project as it was", async () => {
      const before = await project("p.events.length");
      await page.evaluate("T.click('#form [data-action=\"add-past\"]')");
      await page.evaluate("T.type('events." + before + ".name', 'ستُلغى'); T.answer(false)");
      assert.strictEqual(await project("p.events.length"), before);
    });

    await step("«فعالية قادمة»: a new event gets its own proposal, and deleting it asks first", async () => {
      await tab("events");
      const count = await project("p.events.length");
      await page.evaluate("T.click('#form [data-action=\"add-upcoming\"]')");
      await page.evaluate("T.type('events." + count + ".name', 'يوم القرآن'); T.type('events." + count + ".date.start', '2027-03-01'); true");
      await sleep(PREVIEW_WAIT_MS);
      const id = await project("p.events[" + count + "].id");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([Dal.editor.currentView().eventId, Dal.editor.state.previewPage, [...document.getElementById('view-select').options].map((o) => o.textContent)])").then(JSON.parse), [id, "event", ["مقترح فعالية: زاد القلوب", "مقترح فعالية: يوم القرآن", "المقترح العام"]]);
      assert.ok((await page.evaluate("document.getElementById('preview-doc').textContent")).includes("يوم القرآن"), "the preview shows the new event");
      assert.strictEqual(await page.evaluate("document.querySelector('[data-event-chip=\"" + id + "\"] .chip-name').textContent"), "يوم القرآن", "the event's button follows its name");
      await page.evaluate("T.click('[data-delete-event=\"" + id + "\"]')");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "حذف الفعالية");
      await page.evaluate("T.answer(true)");
      await sleep(PREVIEW_WAIT_MS);
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([T.project().events.length, Dal.editor.currentView().eventId])").then(JSON.parse), [count, "evt-zad-alqulub"]);
    });

    await step("an upcoming event marked done takes its date range from its programme", async () => {
      await tab("events");
      await page.evaluate("T.click('[data-event-chip=\"evt-zad-alqulub\"]')");
      await page.evaluate("T.type('events.0.date.start', '2026-12-01'); T.type('events.0.date.end', ''); true");
      await shot("editor-tab-events-upcoming");
      await page.evaluate("const s = T.field('events.0.status'); s.value = 'done'; s.dispatchEvent(new Event('change', { bubbles: true })); true");
      assert.deepStrictEqual(await project("[p.events[0].status, p.events[0].date.start, p.events[0].date.end]"), ["done", "2026-12-09", "2026-12-17"]);
      assert.ok(await page.evaluate("T.field('events.0.after.result') !== null"), "the «after the event» part is open");
      assert.strictEqual(await page.evaluate("Dal.editor.currentView().type"), "general", "with no upcoming event the preview is the general proposal");
      await shot("editor-tab-events-done");
      await page.evaluate("T.click('[data-action=\"undo\"]')");
      assert.strictEqual(await project("p.events[0].status"), "upcoming");
    });

    /* ---------- the «67» easter egg ---------- */

    let eggShownAt = 0;
    await step("«67»: an attendance of ٦٧ shows the badge once and changes nothing", async () => {
      await tab("events");
      await page.evaluate("T.click('[data-event-chip=\"evt-qad-aflaha\"]')");
      const index = await project("p.events.findIndex((ev) => ev.id === 'evt-qad-aflaha')");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 0);
      assert.strictEqual(await page.evaluate("T.type('events." + index + ".after.attendance', '٦٧')"), "67");
      eggShownAt = Date.now();
      assert.strictEqual(await project("p.events[" + index + "].after.attendance"), "67");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([...document.querySelectorAll('#preview-area .sixseven')].map((el) => [el.dir, el.textContent, getComputedStyle(el).fontFamily.includes('Thmanyah'), getComputedStyle(el).pointerEvents]))").then(JSON.parse), [["ltr", "67", true, "none"]]);
      await sleep(450);
      await shot("editor-67");
      await page.evaluate("T.type('events." + index + ".after.attendance', '67+')");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 1, "no second badge within 10 seconds");
      await page.evaluate("T.type('events." + index + ".after.attendance', '67')");
      await sleep(2300);
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 0, "the badge goes away by itself");
      assert.strictEqual(await page.evaluate("T.field('events." + index + ".after.attendance').value"), "67");
    });

    await step("«67»: with prefers-reduced-motion nothing moves", async () => {
      await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      const names = await page.evaluate("(() => { const area = document.getElementById('preview-area'); const badge = document.createElement('div'); badge.className = 'sixseven'; badge.innerHTML = '<span>6</span><span>7</span>'; area.append(badge); area.classList.add('sixseven-on'); const found = [badge, badge.firstChild, document.getElementById('preview-stage')].map((el) => getComputedStyle(el).animationName); badge.remove(); area.classList.remove('sixseven-on'); return JSON.stringify(found); })()").then(JSON.parse);
      await page.send("Emulation.setEmulatedMedia", { features: [] });
      assert.deepStrictEqual(names, ["none", "none", "none"]);
    });

    /* ---------- export ---------- */

    /** What the checks say about one export (default: the one in the preview): [{ level, code, path, text }]. */
    const report = (view) => page.evaluate("JSON.stringify((() => { const r = Dal.editor.checkExport(" + (view ? js(view) : "Dal.editor.currentView()") + "); return r.blocking.concat(r.warnings); })())").then(JSON.parse);
    const has = (items, level, code, itemPath) => items.some((item) => item.level === level && item.code === code && item.path === itemPath);
    /** Changes the project as one undo step. */
    const mutate = (body) => page.evaluate("Dal.editor.change('test-' + Math.random(), (p) => { " + body + " }, { rebuild: true }); true");
    const openExport = async () => {
      await page.evaluate("T.click('[data-action=\"export\"]')");
      await page.waitFor("T.dialogTitle() === 'تصدير PDF' && document.getElementById('export-results').childElementCount > 0", 10000, "the export dialog");
    };
    const dialogItems = () => page.evaluate("JSON.stringify([...document.querySelectorAll('dialog[open] .check-item')].map((b) => ({ level: b.closest('.check-group').dataset.level, code: b.dataset.code, path: b.dataset.path, text: b.textContent })))").then(JSON.parse);
    const printDisabled = () => page.evaluate("document.querySelector('dialog[open] [data-action=\"print\"]').disabled");
    const followItem = async (code, itemPath) => {
      await page.evaluate("T.click('dialog[open] .check-item[data-code=\"" + code + "\"][data-path=\"" + itemPath + "\"]')");
      await sleep(PREVIEW_WAIT_MS);
      return page.evaluate("JSON.stringify({ dialogs: document.querySelectorAll('dialog[open]').length, tab: Dal.editor.state.tab, eventId: Dal.editor.state.eventId, path: document.activeElement.dataset.path || '', add: document.activeElement.dataset.add || '', field: (document.activeElement.closest('[data-field]') || { dataset: {} }).dataset.field || '', tag: document.activeElement.tagName, flash: document.querySelectorAll('#form .flash').length })").then(JSON.parse);
    };
    const selectType = (value) => page.evaluate("(() => { const s = document.getElementById('export-type'); s.value = '" + value + "'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");

    await step("export dialog: type, «مقدّم إلى», file name, print hint, and the checks as links", async () => {
      // Dates that no real clock can make late, so the list below does not depend on the day the tests run.
      await mutate("p.settings.deadline.start = '2099-12-31'; const now = new Date(); p.about.asOf = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');");
      const initiative = await project("p.settings.initiativeName");
      await openExport();
      const shown = await page.evaluate("JSON.stringify({ options: [...document.getElementById('export-type').options].map((o) => o.textContent), type: document.getElementById('export-type').value, prepared: document.getElementById('export-prepared').value, file: document.querySelector('dialog[open] .file-name').textContent, hint: document.querySelector('dialog[open] .print-hint').textContent, picture: document.querySelectorAll('dialog[open] .hint-picture li').length })").then(JSON.parse);
      assert.deepStrictEqual([shown.options, shown.type, shown.prepared], [["مقترح فعالية: زاد القلوب", "المقترح العام"], "event:evt-zad-alqulub", "اسم الجهة الراعية"]);
      assert.strictEqual(shown.file, initiative + " - زاد القلوب - مقترح رعاية 2026.pdf");
      assert.ok(["حفظ بتنسيق PDF", "الرؤوس والتذييلات", "رسومات الخلفية"].every((phrase) => shown.hint.includes(phrase)) && shown.picture === 3, "the print hint names the three settings");
      const items = await dialogItems();
      assert.ok(items.length > 3 && items.every((item) => item.level === "warn"), "the edited sample only has warnings: " + js(items.map((item) => item.code + " " + item.path)));
      assert.ok(items.some((item) => item.code === "sample-left") && items.every((item) => item.text.length > 10 && item.path));
      assert.strictEqual(await printDisabled(), false, "warnings do not stop the export");
      await shot("editor-export-dialog");

      await page.evaluate("(() => { const el = document.getElementById('export-prepared'); el.value = 'شركة الاختبار'; el.dispatchEvent(new InputEvent('input', { bubbles: true })); return true; })()");
      await sleep(PREVIEW_WAIT_MS + 250);
      assert.deepStrictEqual(await project("[p.export.preparedFor, Boolean(p.export._sample)]"), ["شركة الاختبار", false]);
      assert.ok((await page.evaluate("T.pageText('cover')")).includes("مقدّم إلى شركة الاختبار"), "the cover shows the sponsor name");

      await selectType("general");
      const general = await page.evaluate("JSON.stringify({ file: document.querySelector('dialog[open] .file-name').textContent, view: Dal.editor.currentView().type, pages: Dal.editor.state.pages.length })").then(JSON.parse);
      assert.deepStrictEqual(general, { file: initiative + " - مقترح رعاية 2026.pdf", view: "general", pages: 7 });
      assert.ok(!(await dialogItems()).some((item) => item.path.startsWith("events.0.")), "the general proposal does not check the upcoming event");
      await selectType("event:evt-zad-alqulub");
      assert.strictEqual(await page.evaluate("Dal.editor.currentView().type"), "event");
      await page.evaluate("T.answer(false)");
      assert.strictEqual(await page.evaluate("document.querySelectorAll('dialog[open]').length"), 0);
      return items.length + " warnings listed";
    });

    await step("export dialog: a blocking item switches the print button off and links to its field", async () => {
      await mutate("p.events[0].description = '';");
      await openExport();
      const items = await dialogItems();
      assert.ok(has(items, "block", "required", "events.0.description"), js(items.filter((item) => item.level === "block")));
      assert.strictEqual(await printDisabled(), true, "a blocking item switches the print button off");
      await shot("editor-export-blocked");
      const landed = await followItem("required", "events.0.description");
      assert.deepStrictEqual([landed.dialogs, landed.tab, landed.eventId, landed.path, landed.flash], [0, "events", "evt-zad-alqulub", "events.0.description", 1], "the link opens the tab and focuses the field");
      await page.evaluate("T.type('events.0.description', 'مسابقة قرآنية تبدأ باختبارات الحفظ، وتُختتم بتكريم الفائزين أمام مجتمع الجامعة.')");
      await openExport();
      assert.strictEqual((await dialogItems()).filter((item) => item.level === "block").length, 0);
      assert.strictEqual(await printDisabled(), false, "the print button is back once the field is filled");
      await page.evaluate("T.answer(false)");
    });

    await step("checks, blocking: no sponsor role, and a text over its limit", async () => {
      await mutate("p.events[0].roles = [];");
      assert.ok(has(await report(), "block", "no-roles", "events.0.roles"));
      assert.ok(!has(await report({ type: "general", eventId: "" }), "block", "no-roles", "events.0.roles"), "the general proposal needs no event roles");
      await openExport();
      assert.strictEqual(await printDisabled(), true);
      const landed = await followItem("no-roles", "events.0.roles");
      assert.deepStrictEqual([landed.tab, landed.add], ["events", "events.0.roles"], "the link focuses the button that adds a role");
      await page.evaluate("Dal.editor.undo(); true");
      assert.strictEqual(await project("p.events[0].roles.length"), 4);

      await page.evaluate("T.type('events.0.tagline', 'ن'.repeat(71))");
      const items = await report();
      assert.ok(has(items, "block", "over-limit", "events.0.tagline") && items.find((item) => item.code === "over-limit").text.includes("71"), js(items.filter((item) => item.level === "block")));
      await page.evaluate("T.type('events.0.tagline', 'مسابقة لحفظ القرآن الكريم وأسبوعٌ من الفعاليات الجامعية')");
      assert.strictEqual((await report()).filter((item) => item.level === "block").length, 0);
    });

    await step("checks, warnings: a missing photo, the money split, old numbers and a passed deadline, each linked to its field", async () => {
      await mutate("p.events[0].photo = null; p.events[0].budget[0].amount = 900; p.about.asOf = '2020-01'; p.settings.deadline.start = '2020-01-01';");
      const items = await report();
      [["missing-photo", "events.0.photo"], ["budget-mismatch", "events.0.budget"], ["numbers-old", "about.asOf"], ["deadline-passed", "settings.deadline"]].forEach(([code, itemPath]) => assert.ok(has(items, "warn", code, itemPath), code + " in " + js(items.map((item) => item.code + " " + item.path))));
      assert.strictEqual(items.filter((item) => item.level === "block").length, 0);
      await openExport();
      assert.strictEqual(await printDisabled(), false);
      const photo = await followItem("missing-photo", "events.0.photo");
      assert.deepStrictEqual([photo.tab, photo.field, photo.tag], ["events", "events.0.photo", "BUTTON"], "the link focuses the photo button");
      await openExport();
      const deadline = await followItem("deadline-passed", "settings.deadline");
      assert.deepStrictEqual([deadline.tab, deadline.path], ["settings", "settings.deadline.start"]);
      await openExport();
      const month = await followItem("numbers-old", "about.asOf");
      assert.deepStrictEqual([month.tab, month.path], ["about", "about.asOf"]);
      await openExport();
      const split = await followItem("budget-mismatch", "events.0.budget");
      assert.deepStrictEqual([split.tab, split.path], ["events", "events.0.budget.0.item"], "a list item links to the first field of the list");
      await page.evaluate("Dal.editor.undo(); true");
      assert.deepStrictEqual(await project("[Boolean(p.events[0].photo), p.events[0].budget[0].amount, p.settings.deadline.start]"), [true, 1000, "2099-12-31"]);
    });

    await step("checks, warning: text that leaves its box is measured on the rendered pages and names the page and the field", async () => {
      const overflow = async () => (await report()).filter((item) => item.code === "overflow");
      assert.deepStrictEqual(await overflow(), [], "nothing overflows before the change");
      await tab("events");
      const long = await page.evaluate("(() => { const words = 'مسابقة قرآنية تبدأ باختبارات الحفظ وترافقها فعاليات دال وجلساتها وتحدياتها وتُختتم بتكريم الفائزين أمام مجتمع الجامعة '; const text = words.repeat(4).slice(0, 299).trim() + '.'; return T.type('events.0.description', text.padEnd(300, 'ة')).length; })()");
      assert.strictEqual(long, 300);
      const full = await overflow();
      results.overflow300 = full.map((item) => item.path + " | " + item.text);
      assert.deepStrictEqual(
        full.map((item) => [item.level, item.path, item.text.startsWith("صفحة «عن الفعالية»: «وصف الفعالية»")]),
        [["warn", "events.0.description", true]],
        "a 300-character description sets the overflow warning off, with its page and its field: " + js(results.overflow300)
      );
      await openExport();
      assert.strictEqual(await printDisabled(), false, "a warning leaves the print button on");
      const followed = await followItem("overflow", "events.0.description");
      assert.deepStrictEqual([followed.tab, followed.path], ["events", "events.0.description"]);
      await page.evaluate("T.type('events.0.description', 'مسابقة قرآنية تبدأ باختبارات الحفظ، وتُختتم بتكريم الفائزين أمام مجتمع الجامعة.')");
      assert.deepStrictEqual(await overflow(), [], "the warning goes when the text is short again");
      return "300-character description: " + full.map((item) => item.text).join(" / ");
    });

    await step("«تصدير PDF» hands the project to the print view with no browser flag", async () => {
      await page.evaluate("Dal.editor.config.autoPrint = false; true");
      await openExport();
      const popup = browser.waitForPopup(20000);
      await page.evaluate("T.answer('print')");
      const print = await popup;
      await print.waitFor("document.documentElement.dataset.state === 'ready' || document.documentElement.dataset.state === 'error'", 30000, "the print view");
      const info = await print.evaluate("JSON.stringify({ state: document.documentElement.dataset.state, pages: document.querySelectorAll('.page').length, url: location.href, title: document.title, egg: document.querySelectorAll('.sixseven').length, scripts: [...document.scripts].map((s) => s.src.split('/').pop()), styles: [...document.styleSheets].map((s) => (s.href || '').split('/').pop()), frames: document.querySelectorAll('.ph[data-photo]').length, baked: document.querySelectorAll('.ph[data-baked]').length, text: document.getElementById('pages').textContent, bar: getComputedStyle(document.getElementById('print-bar')).display, barText: document.getElementById('print-bar').textContent })").then(JSON.parse);
      assert.strictEqual(info.state, "ready");
      assert.ok(info.url.startsWith("file:") && info.url.endsWith("print.html?source=editor"), info.url);
      assert.strictEqual(info.pages, 8);
      assert.strictEqual(info.title, (await project("p.settings.initiativeName")) + " - زاد القلوب - مقترح رعاية 2026", "the title is the file name Chrome offers in Save as PDF");
      assert.ok(info.text.includes("مبادرة دال الطلابية") && info.text.includes("67") && info.text.includes("شركة الاختبار"), "the print view shows the edited project");
      assert.deepStrictEqual([info.frames, info.baked], [12, 12], "every photo was downscaled for export");
      assert.deepStrictEqual([info.egg, info.scripts.filter((name) => /egg|editor|fields|tabs|ui|store|import|checks/.test(name)), info.styles], [0, [], ["pages.css", "print.css"]], "nothing of the editor or the egg is in the print view");
      assert.ok(info.bar !== "none" && ["حفظ بتنسيق PDF", "الرؤوس والتذييلات", "رسومات الخلفية"].every((phrase) => info.barText.includes(phrase)), "the print hint is on screen in the print view");
      await print.send("Emulation.setEmulatedMedia", { media: "print" });
      assert.strictEqual(await print.evaluate("getComputedStyle(document.getElementById('print-bar')).display"), "none", "the hint is not printed");
      await print.send("Emulation.setEmulatedMedia", { media: "" });
      await print.pdf(path.join(OUT, "editor-export.pdf"));
      await print.close();
      const size = fs.statSync(path.join(OUT, "editor-export.pdf")).size;
      assert.ok(size > 100000 && size < 8 * 1024 * 1024, "PDF size " + size);
      return "tests/out/editor-export.pdf, " + (size / 1024 / 1024).toFixed(2) + " MB";
    });

    await step("«67»: pressing 6 then 7 outside a field shows the badge; inside a field it does not", async () => {
      await tab("settings");
      const press = (code, onField) => page.evaluate("(" + (onField ? "T.field('settings.initiativeName')" : "document.body") + ").dispatchEvent(new KeyboardEvent('keydown', { code: '" + code + "', bubbles: true })); true");
      await sleep(Math.max(0, EGG_COOLDOWN_MS - (Date.now() - eggShownAt)));
      await page.evaluate("T.field('settings.initiativeName').focus(); true");
      await press("Digit6", true);
      await press("Digit7", true);
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 0, "typing 67 in a text field does nothing");
      await page.evaluate("document.activeElement.blur(); true");
      await press("Numpad6", false);
      await sleep(1100);
      await press("Numpad7", false);
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 0, "more than a second apart does nothing");
      await press("Digit6", false);
      await press("Digit7", false);
      assert.strictEqual(await page.evaluate("document.querySelectorAll('.sixseven').length"), 1);
    });

    /* ---------- storage ---------- */

    let savedText = "";
    let savedFile = "";
    await step("save without file pickers downloads the project; reopening it loses nothing", async () => {
      await page.evaluate("window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; true");
      const expected = await page.evaluate("Dal.store.serialize(T.project())");
      const download = waitForDownload(20000);
      await page.evaluate("T.click('[data-action=\"save\"]')");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "حفظ المشروع");
      await page.evaluate("document.getElementById('dialog-input').value = 'اختبار دال'; T.answer(true)");
      const file = await download;
      assert.strictEqual(file.name, "اختبار دال.dal.json");
      savedText = fs.readFileSync(file.file, "utf8");
      savedFile = path.join(DOWNLOADS, file.name);
      fs.copyFileSync(file.file, savedFile);
      assert.strictEqual(savedText, expected, "the file holds the project");
      assert.strictEqual(JSON.parse(savedText).version, 1);
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([Dal.editor.state.fileName, Dal.editor.state.dirty, document.getElementById('file-state').textContent])").then(JSON.parse), ["اختبار دال.dal.json", false, "محفوظ"]);
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.headline', 'تغيير لن يُحفظ'); true");
      await page.evaluate("T.click('[data-action=\"open\"]')");
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "فتح مشروع آخر", "unsaved changes are mentioned first");
      await page.evaluate("T.answer(true)");
      await page.setFiles("#open-input", [savedFile]);
      // The 4-second autosave may have run between the edit and the open; then the backup is offered first.
      await page.waitFor("T.dialogTitle() === 'نسخة احتياطية أحدث' ? (T.answer(false), false) : T.project().about.headline === 'مبادرة دال الطلابية'", 10000, "the file to open");
      assert.strictEqual(await page.evaluate("Dal.store.serialize(T.project())"), savedText, "the reopened project equals the saved one");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([Dal.editor.state.fileName, Dal.editor.state.dirty])").then(JSON.parse), ["اختبار دال.dal.json", false]);
      return (savedText.length / 1024 / 1024).toFixed(2) + " MB project file";
    });

    await step("opening a file that is older than its backup offers the backup", async () => {
      const openSaved = async () => {
        await page.evaluate("T.click('[data-action=\"open\"]')");
        if ((await page.evaluate("T.dialogTitle()")) === "فتح مشروع آخر") await page.evaluate("T.answer(true)");
        await page.setFiles("#open-input", [savedFile]);
        await page.waitFor("T.dialogTitle() === 'نسخة احتياطية أحدث'", 10000, "the backup offer");
      };
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.headline', 'من النسخة الاحتياطية'); Dal.editor.backupNow()");
      await openSaved();
      await page.evaluate("T.answer(true)");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([T.project().about.headline, Dal.editor.state.dirty, Dal.editor.state.fileName])").then(JSON.parse), ["من النسخة الاحتياطية", true, "اختبار دال.dal.json"]);
      await page.evaluate("Dal.editor.backupNow()");
      await openSaved();
      await page.evaluate("T.answer(false)");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([T.project().about.headline, Dal.editor.state.dirty])").then(JSON.parse), ["مبادرة دال الطلابية", false]);
      await page.evaluate("Dal.store.clearBackup()");
    });

    await step("a file that is not a project is refused with a message", async () => {
      await page.evaluate("T.click('[data-action=\"open\"]')");
      await page.setFiles("#open-input", [path.join(ROOT, "README.md")]);
      await page.waitFor("T.dialogTitle() === 'تعذّر فتح الملف'", 10000, "the error message");
      await page.evaluate("T.answer(true)");
      assert.strictEqual(await page.evaluate("Dal.editor.state.fileName"), "اختبار دال.dal.json");
    });

    await step("save and open through the File System Access API (stand-in file handle)", async () => {
      await page.evaluate(`
        window.fakeHandle = { name: "picked.dal.json", written: "", writes: 0,
          async createWritable() { const handle = this; return { async write(text) { handle.written = text; handle.writes += 1; }, async close() {} }; },
          async getFile() { return new File([this.written], this.name, { lastModified: Date.now() }); } };
        window.pickerCalls = [];
        window.showSaveFilePicker = async (options) => { window.pickerCalls.push("save:" + options.suggestedName); return window.fakeHandle; };
        window.showOpenFilePicker = async () => { window.pickerCalls.push("open"); return [window.fakeHandle]; };
        true`);
      await page.evaluate("T.click('[data-action=\"save-as\"]')");
      await page.waitFor("Dal.editor.state.fileName === 'picked.dal.json'", 10000, "save as");
      assert.strictEqual(await page.evaluate("window.fakeHandle.written"), savedText);
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.lead', 'عبارة محفوظة بالمقبض'); T.click('[data-action=\"save\"]')");
      await page.waitFor("window.fakeHandle.writes === 2 && !Dal.editor.state.dirty", 10000, "save to the same handle");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify(window.pickerCalls)").then(JSON.parse), ["save:اختبار دال.dal.json"], "a plain save does not ask again");
      await page.evaluate("T.type('about.lead', 'تغيير آخر'); T.click('[data-action=\"open\"]')");
      await page.evaluate("T.answer(true)");
      await page.waitFor("T.project().about.lead === 'عبارة محفوظة بالمقبض'", 10000, "open from the handle");
    });

    await step("«نسخة لعام جديد» keeps everything but the upcoming events and bumps the year", async () => {
      await page.evaluate("window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; true");
      const dialogText = "(document.querySelector('dialog[open] .dialog-body') || {}).textContent || ''";
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.lead', 'تغيير قبل نسخة العام الجديد'); T.click('[data-action=\"new-year\"]')");
      assert.ok((await page.evaluate(dialogText)).includes("احفظوه أولًا"), "with unsaved changes the current project is saved first");
      const currentYearFile = waitForDownload(20000);
      await page.evaluate("T.answer(true)");
      assert.strictEqual((await currentYearFile).name, "picked.dal.json");
      await page.waitFor("(" + dialogText + ").includes('تُنشأ نسخة')", 10000, "the explanation of the new-year copy");
      const before = await project("({ year: p.settings.year, done: p.events.filter((ev) => ev.status === 'done').map((ev) => ev.name), upcoming: p.events.filter((ev) => ev.status === 'upcoming').length, kept: [p.brand, p.about, p.programs, p.why, p.perks, p.contact, p.support, p.journey] })");
      const download = waitForDownload(20000);
      assert.strictEqual(await page.evaluate("T.dialogTitle()"), "نسخة لعام جديد");
      await page.evaluate("T.answer(true)");
      assert.strictEqual(await page.evaluate("document.getElementById('dialog-input').value"), (await project("p.settings.initiativeName")) + " " + (Number(before.year) + 1), "a file name is asked for");
      await page.evaluate("T.answer(true)");
      const file = await download;
      const copy = JSON.parse(fs.readFileSync(file.file, "utf8"));
      assert.strictEqual(before.upcoming, 1);
      assert.strictEqual(copy.settings.year, String(Number(before.year) + 1));
      assert.deepStrictEqual(copy.events.map((ev) => [ev.status, ev.name]), before.done.map((name) => ["done", name]), "done events stay, upcoming events go");
      assert.deepStrictEqual([copy.brand, copy.about, copy.programs, copy.why, copy.perks, copy.contact, copy.support, copy.journey], before.kept, "settings, brand, programs, reasons, perks and contacts are kept");
      assert.deepStrictEqual(copy.export, { type: "general", eventId: "", preparedFor: "" });
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([Dal.editor.state.fileName, T.project().settings.year, Dal.editor.currentView().type, Dal.editor.state.pages.length])").then(JSON.parse), [file.name, copy.settings.year, "general", 7], "the editor now works on the copy");
      return file.name;
    });

    await step("autosave: after a reload the backup is offered and restores the work", async () => {
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.lead', 'عبارة لم تُحفظ في ملف'); true");
      await sleep(4600);
      const backup = await page.evaluate("Dal.store.readBackup().then((b) => JSON.stringify([b.unsaved, b.project.about.lead, Date.now() - b.savedAt < 6000]))").then(JSON.parse);
      assert.deepStrictEqual(backup, [true, "عبارة لم تُحفظ في ملف", true], "the backup is written every few seconds");
      await openEditor();
      await page.waitFor("T.dialogTitle() === 'متابعة العمل السابق؟'", 10000, "the restore offer");
      assert.strictEqual(await project("p.about.lead"), "نقرّب طلاب الجامعة من القرآن الكريم", "the sample is loaded until the user decides");
      await shot("editor-restore-offer");
      await page.evaluate("T.answer(true)");
      assert.deepStrictEqual(await page.evaluate("JSON.stringify([T.project().about.lead, T.project().settings.year, Dal.editor.state.dirty])").then(JSON.parse), ["عبارة لم تُحفظ في ملف", "2027", true]);
      await page.evaluate("Dal.store.clearBackup()");
    });

    await step("the tab hidden event writes the backup at once", async () => {
      await page.evaluate("T.click('[data-tab=\"about\"]'); T.type('about.lead', 'حُفظت عند إخفاء التبويب'); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); true");
      await sleep(300);
      assert.strictEqual(await page.evaluate("Dal.store.readBackup().then((b) => b && b.project.about.lead)"), "حُفظت عند إخفاء التبويب");
      await page.evaluate("delete document.visibilityState; Dal.store.clearBackup()");
    });

    await step("print.html opens the bundled sample by itself with no browser flag", async () => {
      const print = await browser.newPage(EDITOR_URL.replace("index.html", "print.html"));
      await print.waitFor("document.documentElement.dataset.state === 'ready' || document.documentElement.dataset.state === 'error'", 30000, "the print view");
      assert.deepStrictEqual(await print.evaluate("JSON.stringify([document.documentElement.dataset.state, document.querySelectorAll('.page').length, document.title])").then(JSON.parse), ["ready", 8, "مبادرة دال - زاد القلوب - مقترح رعاية 2026"]);
      const opened = await browser.newPage(EDITOR_URL.replace("index.html", "print.html?source=editor"));
      await opened.waitFor("document.documentElement.dataset.state === 'error'", 30000, "the message of a print view opened without the editor");
      assert.ok((await opened.evaluate("document.getElementById('status').textContent")).includes("تصدير PDF"));
      assert.deepStrictEqual(print.errors, []);
      await print.close();
      await opened.close();
    });

    await step("the one-day lecture: nothing blocks and nothing overflows, in the event export and in the general one", async () => {
      const lecture = await browser.newPage(EDITOR_URL);
      await lecture.waitFor("window.Dal && Dal.editor && Dal.editor.ready", 20000, "the editor");
      await sleep(400);
      await lecture.evaluate("document.querySelectorAll('dialog[open] [data-action=\"false\"]').forEach((button) => button.click()); true");
      await lecture.evaluate("Dal.editor.loadProject(Dal.model.load(" + fs.readFileSync(path.join(ROOT, "tests/one-day-lecture.dal.json"), "utf8") + "), { name: 'one-day-lecture.dal.json', handle: null, dirty: false }); document.fonts.ready.then(() => true)");
      // Warnings that depend on the day the tests run (a passed deadline, old numbers) are left out.
      const found = await lecture.evaluate("JSON.stringify(['event', 'general'].map((type) => { const p = Dal.editor.state.project; const r = Dal.editor.checkExport({ type, eventId: Dal.model.upcomingEvents(p)[0].id }); return { pages: Dal.render.build(p, { type, eventId: Dal.model.upcomingEvents(p)[0].id }).pages.length, items: r.blocking.concat(r.warnings).filter((item) => item.level === 'block' || item.code === 'overflow').map((item) => item.code + ' ' + item.path) }; }))").then(JSON.parse);
      assert.deepStrictEqual(found, [{ pages: 8, items: [] }, { pages: 7, items: [] }]);
      assert.deepStrictEqual(lecture.errors, []);
      await lecture.close();
    });

    await step("the stress project: every page that is too full is named, with the field to shorten", async () => {
      const stress = await browser.newPage(EDITOR_URL);
      await stress.waitFor("window.Dal && Dal.editor && Dal.editor.ready", 20000, "the editor");
      await sleep(400);
      await stress.evaluate("document.querySelectorAll('dialog[open] [data-action=\"false\"]').forEach((button) => button.click()); true");
      await stress.evaluate("Dal.editor.loadProject(Dal.model.load(" + fs.readFileSync(path.join(ROOT, "tests/stress.dal.json"), "utf8") + "), { name: 'stress.dal.json', handle: null, dirty: false }); document.fonts.ready.then(() => true)");
      const items = await stress.evaluate("JSON.stringify((() => { const r = Dal.editor.checkExport(Dal.editor.currentView()); return r.blocking.concat(r.warnings).map((item) => Object.assign({ label: Dal.checks.fieldLabel(item.path) }, item)); })())").then(JSON.parse);
      const overflow = items.filter((item) => item.code === "overflow");
      results.stressOverflow = overflow.map((item) => item.path + " | " + item.text);
      assert.strictEqual(items.filter((item) => item.level === "block").length, 0, "texts at their limits do not block");
      ["مسيرتنا", "برامجنا", "عن الفعالية", "لماذا دال؟", "كيف تدعم", "تواصل معنا"].forEach((name) => assert.ok(overflow.some((item) => item.text.startsWith("صفحة «" + name + "»")), "an overflow warning names the page «" + name + "»: " + js(results.stressOverflow)));
      assert.ok(overflow.every((item) => item.path && item.label !== item.path && item.text.includes("«")), "every overflow warning names a field");
      assert.ok(overflow.some((item) => /^events\.\d+\.after\.result$/.test(item.path) && item.text.includes("صفّها")), "a journey row that is too short for its text is reported");
      assert.ok(overflow.some((item) => /^events\.\d+\.after\.sponsors\.\d+\.name$/.test(item.path)), "a sponsor name that does not fit its cell is reported");
      await stress.evaluate("document.querySelector('[data-action=\"export\"]').click(); true");
      await stress.waitFor("document.querySelectorAll('dialog[open] .check-item').length > 0", 10000, "the export dialog");
      await stress.screenshot(path.join(OUT, "editor-export-stress.png"));
      assert.deepStrictEqual(stress.errors, []);
      await stress.close();
      return overflow.length + " overflow warnings";
    });

    await step("no network: every request of the editor is a local file", async () => {
      const remote = requests.filter((url) => !/^(file|data|blob):/.test(url));
      assert.deepStrictEqual(remote, []);
      const appFolder = EDITOR_URL.slice(0, EDITOR_URL.lastIndexOf("/") + 1);
      const outside = requests.filter((url) => url.startsWith("file:") && !url.startsWith(appFolder));
      assert.deepStrictEqual(outside, [], "the editor reads nothing outside app/, so that folder can be handed over by itself");
      assert.deepStrictEqual(page.errors, [], "no script errors in the editor");
      return requests.length + " requests, all file: inside app/, data: or blob:";
    });
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, "editor-results.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(results.steps.length - failed + " of " + results.steps.length + " editor tests passed");
  Object.keys(results.imports).forEach((name) => console.log("  import " + name + ": " + JSON.stringify(results.imports[name])));
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("editor tests could not run: " + error.message);
  process.exit(1);
});
