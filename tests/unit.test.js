/*
 * Unit tests for the formatting rules, the project model and the page builder.
 * They run under Node with no dependencies: node tests/unit.test.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const F = require(path.join(ROOT, "app/js/dal-format.js"));
const M = require(path.join(ROOT, "app/js/dal-model.js"));
const P = require(path.join(ROOT, "app/js/dal-photo.js"));
const R = require(path.join(ROOT, "app/js/dal-render.js"));
const C = require(path.join(ROOT, "app/js/dal-checks.js"));

const readProject = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const sample = readProject("app/sample/sample.dal.json");
const lecture = readProject("tests/one-day-lecture.dal.json");
const clone = (value) => JSON.parse(JSON.stringify(value));
const pageOf = (result, key) => result.pages.find((page) => page.key === key).html;
const keys = (result) => result.pages.map((page) => page.key);

const tests = [];
const test = (name, run) => tests.push({ name, run });

/* ---------- PDF safety ---------- */

test("page CSS has no mask-image and no opacity on the pattern, which break the PDF in Apple's viewers", () => {
  const css = fs.readFileSync(path.join(ROOT, "app/css/pages.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // Chrome writes mask-image as a PDF soft mask that iPhone and Mac Preview draw wrongly (the cover photo vanished).
  assert.ok(!/mask-image|(^|[\s;{])mask\s*:/.test(css), "pages.css uses a CSS mask");
  // With opacity, Chrome's PDF drew the pattern tile at another size. Lighten the tiles with tests/tools/make_tiles.py.
  const patternRules = css.match(/[^{}]*\.pattern[^{}]*\{[^}]*\}/g) || [];
  assert.ok(patternRules.every((rule) => !/opacity\s*:/.test(rule)), "a .pattern rule sets opacity");
});

/* ---------- format ---------- */

test("Arabic-Indic and Persian digits become Western digits", () => {
  assert.strictEqual(F.toWesternDigits("٢٠٢٦ و ۱۵"), "2026 و 15");
  assert.strictEqual(F.toWesternDigits("١٬٥٠٠"), "1,500");
});

test("numbers of 4 digits or more get thousands separators", () => {
  assert.strictEqual(F.groupThousands(1500), "1,500");
  assert.strictEqual(F.groupThousands(300), "300");
  assert.strictEqual(F.groupThousands(""), "");
  assert.strictEqual(F.formatCount("1200+"), "1,200+");
  assert.strictEqual(F.formatCount("١٢٠+"), "120+");
  assert.strictEqual(F.formatCount("نحو 1200"), "نحو 1200");
});

test("Gregorian dates use Arabic month names", () => {
  assert.strictEqual(F.gregorian({ start: "2025-12-04" }), "4 ديسمبر 2025");
  assert.strictEqual(F.gregorian({ start: "2026-12-09", end: "2026-12-10" }, { year: false }), "9–10 ديسمبر");
  assert.strictEqual(F.gregorian({ start: "2026-11-28", end: "2026-12-02" }), "28 نوفمبر – 2 ديسمبر 2026");
  assert.strictEqual(F.gregorian({ start: "2026-12-30", end: "2027-01-02" }, { year: false }), "30 ديسمبر 2026 – 2 يناير 2027");
  assert.strictEqual(F.gregorian({ start: "2026-12-09", end: "2026-12-09" }), "9 ديسمبر 2026");
  assert.strictEqual(F.gregorian({ start: "2026-02-30" }), "");
  assert.strictEqual(F.gregorian("2026-08-19"), "19 أغسطس 2026");
  assert.strictEqual(F.monthYear("2026-12"), "ديسمبر 2026");
});

test("Hijri dates come from the Umm al-Qura calendar with Western digits", () => {
  assert.strictEqual(F.hijri({ start: "2026-12-01" }), "21 جمادى الآخرة 1448 هـ");
  assert.strictEqual(F.hijri({ start: "2025-12-04" }), "13 جمادى الآخرة 1447 هـ");
  const range = F.hijri({ start: "2026-12-09", end: "2026-12-17" });
  assert.ok(/^29 جمادى الآخرة .* 8 رجب 1448 هـ$/.test(range), range);
});

test("a hand-typed Hijri date replaces the computed one", () => {
  assert.strictEqual(F.hijri({ start: "2026-12-01", hijri: "٢٠ جمادى الآخرة 1448 هـ" }), "20 جمادى الآخرة 1448 هـ");
});

test("Latin runs and numbers are isolated inside Arabic text", () => {
  const ltr = (s) => '<bdi dir="ltr">' + s + "</bdi>";
  assert.strictEqual(F.text("حضر 500+ طالب"), "حضر " + ltr("500+") + " طالب");
  assert.strictEqual(F.text("تابعونا على @dal_htu."), "تابعونا على " + ltr("@dal_htu") + ".");
  assert.strictEqual(F.text("راسلونا: name@example.com"), "راسلونا: " + ltr("name@example.com"));
  assert.strictEqual(F.text("في Al Hussein Technical University اليوم"), "في " + ltr("Al Hussein Technical University") + " اليوم");
  assert.strictEqual(F.text("من 9–10 صباحًا"), "من " + ltr("9") + "–" + ltr("10") + " صباحًا");
  assert.strictEqual(F.text("اتصلوا على 079 000 0000"), "اتصلوا على " + ltr("079 000 0000"));
  assert.strictEqual(F.text("بين 200 300 طالب"), "بين " + ltr("200") + " " + ltr("300") + " طالب");
  assert.strictEqual(F.text("٢٠٢٦"), ltr("2026"));
  assert.strictEqual(F.text("نص عربي فقط"), "نص عربي فقط");
});

test("typed text is HTML-escaped", () => {
  assert.strictEqual(F.text('<b>"دال" & شركاه</b>'), "&lt;" + '<bdi dir="ltr">b</bdi>' + "&gt;&quot;دال&quot; &amp; شركاه&lt;/" + '<bdi dir="ltr">b</bdi>' + "&gt;");
});

/* ---------- model ---------- */

test("load fills every missing field", () => {
  const project = M.load({ events: [{ name: "فعالية", roles: [{ name: "راعٍ", amount: "١٬٢٠٠" }] }] });
  assert.strictEqual(project.version, M.VERSION);
  assert.strictEqual(project.settings.showHijri, true);
  assert.deepStrictEqual(project.about.numbers, []);
  assert.strictEqual(project.events[0].status, "upcoming");
  assert.strictEqual(project.events[0].roles[0].amount, 1200);
  assert.strictEqual(project.events[0].after.showInJourney, false);
});

test("a file from a newer version of the tool is refused", () => {
  assert.throws(() => M.load({ version: M.VERSION + 1 }), (error) => error.code === "newer-version");
});

test("a photo crop is clamped: it stays inside the photo and zoom stops at 1.2", () => {
  const photo = M.load({ about: { photo: { src: "data:,x", crop: { x: -1, y: 4, zoom: 3 } } } }).about.photo;
  assert.deepStrictEqual(photo.crop, { x: 0, y: 1, zoom: 1.2 });
  const rect = P.sourceRect(1600, 1200, 800, 400, { x: 1, y: 1, zoom: 1.2 });
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 1600.001 && rect.y + rect.height <= 1200.001, JSON.stringify(rect));
  assert.ok(Math.abs(rect.width / rect.height - 2) < 1e-9);
});

test("cash total sums the cash roles, taken ones included", () => {
  const zad = M.load(sample).events[0];
  assert.strictEqual(M.cashTotal(zad), 1500);
  zad.roles[1].status = "taken";
  assert.strictEqual(M.cashTotal(zad), 1500);
  assert.strictEqual(M.budgetTotal(zad), 1500);
});

test("perks ticked on every role are common, the rest stay on their card", () => {
  const project = M.load(sample);
  const split = M.splitPerks(project.events[0].roles, project.perks);
  assert.strictEqual(split.common.length, 4);
  assert.deepStrictEqual(split.byRole.map((list) => list.length), [2, 1, 1, 1]);
  const single = M.splitPerks(project.events[0].roles.slice(0, 1), project.perks);
  assert.strictEqual(single.common.length, 0);
  assert.strictEqual(single.byRole[0].length, 6);
});

test("the journey lists ticked, complete done events, oldest first, at most 4", () => {
  const project = M.load(sample);
  assert.deepStrictEqual(M.journeyEvents(project).map((ev) => ev.date.start), ["2025-12-04", "2026-05-14", "2026-08-19"]);
  const done = project.events[1];
  for (let year = 2020; year < 2023; year += 1) project.events.push(Object.assign(clone(done), { id: "old-" + year, date: { start: year + "-01-01", end: "", hijri: "" } }));
  assert.deepStrictEqual(M.journeyEvents(project).map((ev) => ev.date.start), ["2022-01-01", "2025-12-04", "2026-05-14", "2026-08-19"]);
  done.after.result = "";
  assert.ok(!M.journeyEvents(project).some((ev) => ev.id === done.id));
});

test("public sponsors are listed once", () => {
  const project = M.load(sample);
  project.events[3].after.sponsors = [{ name: "اسم الجهة الداعمة", logo: "data:,logo", public: true }, { name: "جهة خاصة", logo: "", public: false }];
  assert.deepStrictEqual(M.publicSponsors(project), [{ name: "اسم الجهة الداعمة", logo: "data:,logo" }]);
});

test("cover pills fall back to the first programme item", () => {
  const event = M.load(lecture).events[0];
  assert.deepStrictEqual(M.coverPills(event).map((pill) => pill.label), ["المحاضرة وجلسة الأسئلة"]);
  assert.strictEqual(M.load(sample).events[0].phases.length, 2);
});

/* ---------- render ---------- */

test("the event export has 8 pages and the general export 7, numbered as exported", () => {
  const event = R.build(sample, { type: "event" });
  assert.deepStrictEqual(keys(event), ["cover", "about", "journey", "programs", "event", "why", "support", "contact"]);
  const general = R.build(sample, { type: "general" });
  assert.deepStrictEqual(keys(general), ["cover", "about", "journey", "programs", "why", "support", "contact"]);
  assert.ok(pageOf(general, "contact").includes('<span class="no"><bdi dir="ltr">07</bdi></span>'));
  assert.ok(pageOf(event, "contact").includes('<span class="no"><bdi dir="ltr">08</bdi></span>'));
  assert.strictEqual(event.title, "مبادرة دال - زاد القلوب - مقترح رعاية 2026");
  assert.strictEqual(general.title, "مبادرة دال - مقترح رعاية 2026");
});

test("the general export shows no amounts, total or money split", () => {
  const support = pageOf(R.build(sample, { type: "general" }), "support");
  assert.ok(support.includes("كيف تدعم دال؟"));
  assert.ok(!support.includes("دينار") && !support.includes('class="need') && !support.includes('class="amt"') && !support.includes("محجوز"));
  assert.ok(support.includes('class="common"') && support.includes("راعي الجوائز"));
  const cover = pageOf(R.build(sample, { type: "general" }), "cover");
  assert.ok(cover.includes('<h1 data-f="settings.initiativeName">مبادرة دال</h1>') && !cover.includes('class="pill"') && !cover.includes('class="hijri"'));
});

test("the event export shows amounts, the total, the split and the taken badge", () => {
  const result = R.build(sample, { type: "event" });
  const support = pageOf(result, "support");
  assert.ok(support.includes('<bdi dir="ltr">1,500</bdi><small>دينار</small>'));
  assert.ok(support.includes('<span class="badge">محجوز</span>') && support.includes('class="role taken"'));
  assert.ok(support.includes("كونوا شركاء زاد القلوب") && support.includes("كيف تدعم الفعالية؟"));
  assert.strictEqual(support.split('class="chip"').length - 1, 4);
  assert.ok(pageOf(result, "contact").includes("شركاء في زاد القلوب"));
  assert.ok(pageOf(result, "cover").includes('<bdi dir="rtl">9–10 ديسمبر</bdi>'));
});

test("email and Instagram contacts are links", () => {
  const contact = pageOf(R.build(sample, { type: "event" }), "contact");
  assert.ok(contact.includes('href="mailto:name@example.com"'));
  assert.ok(contact.includes('href="https://www.instagram.com/dal_htu/"'));
  assert.ok(contact.includes('<bdi class="v" dir="ltr">@dal_htu</bdi>'));
  assert.strictEqual(R.instagramHandle("https://www.instagram.com/dal_htu/?hl=ar"), "dal_htu");
  assert.strictEqual(R.instagramHandle("@dal_htu"), "dal_htu");
});

test("the journey page is left out when no event is ticked, and page numbers follow", () => {
  const project = clone(sample);
  project.events.forEach((ev) => { ev.after.showInJourney = false; });
  assert.deepStrictEqual(keys(R.build(project, { type: "event" })), ["cover", "about", "programs", "event", "why", "support", "contact"]);
  assert.deepStrictEqual(keys(R.build(project, { type: "general" })), ["cover", "about", "programs", "why", "support", "contact"]);
});

test("the one-day lecture renders without its optional parts", () => {
  const result = R.build(lecture, { type: "event" });
  assert.strictEqual(result.pages.length, 8);
  const event = pageOf(result, "event");
  assert.ok(event.includes('class="datecard"') && !event.includes('class="timeline"') && !event.includes('class="highlights') && !event.includes('class="lead"'));
  const support = pageOf(result, "support");
  assert.ok(support.includes('class="need solo"') && !support.includes('class="split"') && !support.includes('class="common"'));
  assert.ok(support.includes('class="roles n1"') && support.split("<li>").length - 1 === 3);
  const cover = pageOf(result, "cover");
  assert.ok(!cover.includes('class="prepared"') && cover.includes('<bdi dir="rtl">18 فبراير</bdi>'));
  assert.ok(pageOf(result, "journey").includes('class="journey n1"'));
  assert.ok(!pageOf(result, "why").includes('class="sponsors"'));
});

test("the sponsor line on the cover follows the export choice", () => {
  assert.ok(pageOf(R.build(sample, {}), "cover").includes('<span class="name">اسم الجهة الراعية</span>'));
  assert.ok(!pageOf(R.build(sample, { preparedFor: "" }), "cover").includes('class="prepared"'));
  assert.ok(pageOf(R.build(sample, { preparedFor: "ACME Corp" }), "cover").includes('<span class="name"><bdi dir="ltr">ACME Corp</bdi></span>'));
});

test("Hijri lines disappear when Hijri dates are switched off", () => {
  const project = clone(sample);
  project.settings.showHijri = false;
  const result = R.build(project, { type: "event" });
  assert.ok(!result.pages.some((page) => page.html.includes("هـ") || page.html.includes("الموافق")));
});

test("an event export needs an upcoming event", () => {
  const project = clone(sample);
  assert.throws(() => R.build(project, { type: "event", eventId: "missing" }), (error) => error.code === "event-not-found");
  project.events = project.events.filter((ev) => ev.status === "done");
  assert.throws(() => R.build(project, { type: "event" }), (error) => error.code === "no-upcoming-event");
  assert.strictEqual(R.build(project, { type: "general" }).pages.length, 7);
});

/* ---------- editor support in the model ---------- */

test("the bundled sample marks its content as sample; the lecture project marks nothing", () => {
  const project = M.load(sample);
  assert.deepStrictEqual(project.settings._sample, ["initiativeName", "universityName", "city", "instagram", "year", "deadline"]);
  assert.deepStrictEqual(project.brand._sample, ["coverPhoto"]);
  assert.deepStrictEqual(project.events[0].roles[0]._sample, ["name", "covers", "amount"]);
  assert.ok(M.countSample(project) > 100);
  assert.strictEqual(M.countSample(M.load(lecture)), 0);
});

test("sample flags survive a load, drop unknown names, and clear field by field", () => {
  const project = M.load({ about: { headline: "عنوان", lead: "", _sample: ["headline", "lead", "nonsense", "headline"] } });
  assert.deepStrictEqual(project.about._sample, ["headline"], "only filled fields that exist stay flagged");
  assert.ok(M.isSample(project.about, "headline") && !M.isSample(project.about, "lead"));
  M.clearSample(project.about, "headline");
  assert.ok(!("_sample" in project.about));
  assert.strictEqual(R.build(sample, { type: "event" }).pages.some((page) => page.html.includes("_sample")), false, "flags never reach a page");
});

test("clone copies the structure and shares nothing that can change", () => {
  const project = M.load(sample);
  const copy = M.clone(project);
  copy.about.numbers[0].value = "1";
  copy.events[0].roles.pop();
  assert.strictEqual(project.about.numbers[0].value, "500+");
  assert.strictEqual(project.events[0].roles.length, 4);
  assert.deepStrictEqual(M.clone(project), project);
});

test("a copy for a new year keeps everything but the upcoming events and bumps the year", () => {
  const project = M.load(sample);
  const copy = M.newYearCopy(project);
  assert.strictEqual(copy.settings.year, "2027");
  assert.deepStrictEqual(copy.events.map((ev) => ev.status), ["done", "done", "done"]);
  assert.deepStrictEqual(copy.export, { type: "general", eventId: "", preparedFor: "" });
  ["brand", "about", "journey", "programs", "why", "support", "perks", "contact"].forEach((key) => assert.deepStrictEqual(copy[key], project[key], key));
  assert.strictEqual(copy.settings.deadline.start, project.settings.deadline.start);
  assert.strictEqual(project.events.length, 4, "the source project is not changed");
  assert.strictEqual(R.build(copy, {}).pages.length, 7);
});

test("an event marked done takes its date range from its programme", () => {
  const event = M.load(sample).events[0];
  event.date = { start: "2026-12-01", end: "", hijri: "تاريخ قديم" };
  M.setEventStatus(event, "done");
  assert.deepStrictEqual([event.status, event.date], ["done", { start: "2026-12-09", end: "2026-12-17", hijri: "" }]);
  const past = M.blank.event("done");
  past.date = { start: "2024-03-10", end: "", hijri: "" };
  assert.deepStrictEqual(M.setEventStatus(past, "done").date, { start: "2024-03-10", end: "", hijri: "" }, "with no programme the typed date stays");
});

test("a past event is ready for the journey once it has a date, a result line and a photo", () => {
  const event = M.blank.event("done");
  assert.strictEqual(M.journeyReady(event), false);
  event.date.start = "2024-03-10";
  event.after.result = "نتيجة";
  assert.strictEqual(M.journeyReady(event), false);
  event.after.photo = { src: "data:,x", crop: { x: 0.5, y: 0.5, zoom: 1 } };
  assert.strictEqual(M.journeyReady(event), true);
  assert.strictEqual(M.journeyTicked(M.load(sample)), 3);
});

test("blank items have the shape of loaded ones and fresh ids", () => {
  const event = M.blank.event("upcoming");
  assert.deepStrictEqual(M.load({ events: [event] }).events[0], event);
  assert.notStrictEqual(M.blank.event("upcoming").id, event.id);
  assert.notStrictEqual(M.blank.role().id, M.blank.role().id);
  assert.deepStrictEqual(M.load({ events: [{ roles: [M.blank.role()] }] }).events[0].roles[0].perks, []);
});

test("a zoomed crop is drawn as a larger image box, shifted by the crop position", () => {
  assert.strictEqual(P.cropStyle({ x: 0.5, y: 0.25, zoom: 1 }), "object-position:50% 25%");
  assert.strictEqual(P.cropStyle({ x: 1, y: 0, zoom: 1.2 }), "object-position:100% 0%;position:absolute;width:120%;height:120%;left:-20%;top:0%");
  assert.strictEqual(P.cropStyle({ x: 0.5, y: 0.5, zoom: 7 }), "object-position:50% 50%;position:absolute;width:120%;height:120%;left:-10%;top:-10%");
});

test("the preview can swap photo URLs without changing the page", () => {
  const plain = R.build(sample, { type: "event" });
  const swapped = R.build(sample, { type: "event", resolveUrl: (src) => "blob:test#" + src.length });
  assert.ok(pageOf(swapped, "about").includes('src="blob:test#') && !pageOf(swapped, "about").includes("data:image/jpeg"));
  assert.strictEqual(pageOf(swapped, "about").replace(/src="blob:test#\d+"/g, ""), pageOf(plain, "about").replace(/src="data:image\/jpeg[^"]*"/g, ""));
});

/* ---------- names, titles and room for tall or deep letters ---------- */

test("the print view's title is a safe file name", () => {
  const project = clone(lecture);
  project.settings.initiativeName = "مبادرة: دال / HTU";
  project.events[0].name = 'محاضرة "الأثر" 1/2';
  assert.strictEqual(R.build(project, { type: "event" }).title, "مبادرة دال HTU - محاضرة الأثر 1 2 - مقترح رعاية 2027");
  assert.strictEqual(R.build(project, { type: "general" }).title, "مبادرة دال HTU - مقترح رعاية 2027");
});

test("a name gets room only when its letters need it", () => {
  const sampleCover = pageOf(R.build(sample, { type: "event" }), "cover");
  assert.ok(sampleCover.includes('<h1 data-f="events.0.name">زاد القلوب</h1>'), "the sample title needs none");
  const project = clone(lecture);
  project.events[0].name = "أسبوع الإتقان";
  const result = R.build(project, { type: "event" });
  assert.ok(pageOf(result, "cover").includes('<h1 class="tail high" data-f="events.0.name">'), "a tail (ع) and a hamza on the cover title");
  assert.ok(pageOf(result, "event").includes('<h2 data-f="events.0.name">'), "the same name as a headline: ع is not deep enough to matter there");
  project.events[0].name = "ملتقى الجامعي";
  assert.ok(pageOf(R.build(project, { type: "event" }), "event").includes('<h2 class="tail" data-f="events.0.name">'), "a word that ends in ي");
  project.events[0].name = "يوم القرآن";
  assert.ok(pageOf(R.build(project, { type: "event" }), "event").includes('<h2 data-f="events.0.name">'), "ي inside a word has no tail");
});

test("pages name the field each text comes from", () => {
  const result = R.build(sample, { type: "event" });
  [["about", "about.description"], ["about", "about.numbers.1.value"], ["journey", "events.2.after.result"], ["programs", "programs.items.3.name"], ["event", "events.0.programme.4.title"], ["why", "why.reasons.0.title"], ["support", "events.0.roles.2.name"], ["contact", "contact.contacts.0.value"]].forEach(([page, path]) => {
    assert.ok(pageOf(result, page).includes('data-f="' + path + '"'), page + " names " + path);
  });
  const project = clone(sample);
  project.programs.items[0] = { name: "", line: "", photo: null };
  assert.ok(pageOf(R.build(project, { type: "event" }), "programs").includes('data-f="programs.items.1.name"') && !pageOf(R.build(project, { type: "event" }), "programs").includes('data-f="programs.items.0.name"'), "an empty item is skipped and the others keep their stored index");
});

/* ---------- checks before export ---------- */

const TODAY = "2026-06-15";
const TABS = ["cover", "about", "journey", "programs", "event", "why", "support", "contact", "events", "perks", "settings"];
const check = (project, type, extra) => C.run(project, Object.assign({ type, today: TODAY }, extra));
const found = (items, level, code) => items.filter((item) => item.level === level && item.code === code).map((item) => item.path);
/** Sets one field of a copy of the lecture project and returns the copy. */
function lectureWith(path, value) {
  const project = clone(lecture);
  const keys = path.split(".");
  keys.slice(0, -1).reduce((node, key) => node[key], project)[keys[keys.length - 1]] = value;
  return project;
}

test("checks: the lecture project passes, and the sample only has warnings", () => {
  assert.deepStrictEqual(check(lecture, "event"), []);
  assert.deepStrictEqual(check(lecture, "general"), []);
  assert.deepStrictEqual(check(M.load(readProject("tests/stress.dal.json")), "event", { today: "2027-05-20" }), []);
  const items = check(sample, "event");
  assert.ok(items.length > 0 && items.every((item) => item.level === "warn" && item.code === "sample-left"), JSON.stringify(items.map((item) => item.code)));
});

test("checks, blocking: a required field left empty", () => {
  ["settings.initiativeName", "settings.year", "about.headline", "journey.headline", "programs.headline", "why.headline", "support.headlineEvent", "contact.headline", "contact.steps.1.title",
    "events.0.name", "events.0.tagline", "events.0.description", "events.0.place", "events.0.audience", "events.0.expectedAttendance", "events.0.programme.0.title"].forEach((path) => {
    assert.deepStrictEqual(found(check(lectureWith(path, ""), "event"), "block", "required"), [path], path);
  });
  assert.deepStrictEqual(found(check(lectureWith("events.0.date.start", ""), "event"), "block", "required"), ["events.0.date"]);
  assert.deepStrictEqual(found(check(lectureWith("events.0.programme.0.date.start", ""), "event"), "block", "required"), ["events.0.programme.0.date"]);
  assert.deepStrictEqual(found(check(lectureWith("events.0.programme", []), "event"), "block", "required"), ["events.0.programme"]);
  assert.deepStrictEqual(found(check(lectureWith("events.0.roles.0.amount", null), "event"), "block", "required"), ["events.0.roles.0.amount"], "a cash role needs an amount");
  assert.deepStrictEqual(found(check(lectureWith("about.numbers.2.value", ""), "event"), "block", "required"), ["about.numbers", "about.numbers.2.value"], "fewer than 3 numbers");
  assert.deepStrictEqual(found(check(lectureWith("programs.items.1.name", ""), "event"), "block", "required"), ["programs.items.1.name"], "a program with a line but no name");
  assert.deepStrictEqual(found(check(lectureWith("why.reasons", [{ title: "سبب واحد", text: "" }]), "event"), "block", "required"), ["why.reasons"]);
  assert.deepStrictEqual(found(check(lectureWith("contact.contacts", []), "event"), "block", "required"), ["contact.contacts"]);
  assert.deepStrictEqual(found(check(lectureWith("support.headlineGeneral", ""), "general"), "block", "required"), ["support.headlineGeneral"]);
  assert.deepStrictEqual(found(check(lectureWith("support.ways", []), "general"), "block", "required"), ["support.ways"]);
  assert.deepStrictEqual(check(lectureWith("events.0.description", ""), "general"), [], "the general proposal does not read the upcoming event");
  const noEvent = clone(lecture);
  noEvent.events = noEvent.events.filter((ev) => ev.status === "done");
  assert.deepStrictEqual(found(check(noEvent, "event"), "block", "required"), ["events"]);
});

test("checks, blocking: an event export with no sponsor role", () => {
  const project = lectureWith("events.0.roles", []);
  assert.deepStrictEqual(found(check(project, "event"), "block", "no-roles"), ["events.0.roles"]);
  assert.deepStrictEqual(found(check(lectureWith("events.0.roles.0.name", ""), "event"), "block", "no-roles"), ["events.0.roles"], "a role with no name does not count");
  assert.deepStrictEqual(check(project, "general"), []);
});

test("checks, blocking: a text over its limit", () => {
  [["events.0.name", 30], ["events.0.tagline", 70], ["events.0.description", 300], ["events.0.expectedAttendance", 8], ["about.description", 300], ["about.numbers.0.value", 8], ["about.numbers.0.label", 30], ["programs.items.0.line", 90], ["perks.0.text", 40]].forEach(([path, limit]) => {
    assert.deepStrictEqual(found(check(lectureWith(path, "ن".repeat(limit + 1)), "event"), "block", "over-limit"), [path], path);
    assert.deepStrictEqual(found(check(lectureWith(path, "ن".repeat(limit)), "event"), "block", "over-limit"), [], path + " at its limit");
  });
});

test("checks, warning: a missing photo", () => {
  ["brand.coverPhoto", "about.photo", "programs.items.0.photo", "why.photo", "events.0.photo"].forEach((path) => {
    assert.deepStrictEqual(check(lectureWith(path, null), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn missing-photo " + path], path);
  });
  assert.deepStrictEqual(check(lectureWith("events.0.photo", null), "general"), [], "the event photo is not in the general proposal");
  assert.deepStrictEqual(check(lectureWith("events.1.after.photo", null), "event").map((item) => item.code + " " + item.path), ["missing-photo events.1.after.photo"], "a ticked past event with no photo");
  assert.deepStrictEqual(check(lectureWith("events.1.after.result", ""), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn journey-incomplete events.1.after.result"]);
});

test("checks, warning: the money split is not the cash total", () => {
  const split = (amounts) => lectureWith("events.0.budget", amounts.map((amount, i) => ({ item: "بند " + (i + 1), amount })));
  assert.deepStrictEqual(check(split([200, 50]), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn budget-mismatch events.0.budget"]);
  assert.ok(check(split([200, 50]), "event")[0].text.includes("250") && check(split([200, 50]), "event")[0].text.includes("300"));
  assert.deepStrictEqual(check(split([200, 100]), "event"), []);
  assert.deepStrictEqual(check(split([]), "event"), [], "no split, no warning");
});

test("checks, warning: numbers older than 6 months", () => {
  assert.deepStrictEqual(check(lectureWith("about.asOf", "2025-11"), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn numbers-old about.asOf"]);
  assert.deepStrictEqual(check(lectureWith("about.asOf", "2025-12"), "event"), [], "exactly 6 months is still fine");
  assert.deepStrictEqual(check(lectureWith("about.asOf", ""), "event"), []);
});

test("checks, warning: sample content left, for each part that is exported", () => {
  const paths = (type) => found(check(sample, type), "warn", "sample-left");
  assert.deepStrictEqual(paths("event"), ["settings.initiativeName", "brand.coverPhoto", "about.headline", "journey.headline", "programs.headline", "why.headline", "support.headlineEvent", "perks.0.text", "contact.headline", "events.0.name", "events.1.name", "events.2.name", "events.3.name"]);
  assert.deepStrictEqual(paths("general"), ["settings.initiativeName", "brand.coverPhoto", "about.headline", "journey.headline", "programs.headline", "why.headline", "support.headlineGeneral", "perks.0.text", "contact.headline", "events.1.name", "events.2.name", "events.3.name"]);
  const project = M.load(sample);
  ["headline", "lead", "description", "photo", "asOf", "universityTitle", "universityText"].forEach((key) => M.clearSample(project.about, key));
  project.about.numbers.forEach((number) => ["value", "label"].forEach((key) => M.clearSample(number, key)));
  assert.ok(!found(check(project, "event"), "warn", "sample-left").some((path) => path.startsWith("about")), "a part with no sample content left is not listed");
  M.clearSample(project.settings, "initiativeName");
  assert.strictEqual(found(check(project, "event"), "warn", "sample-left")[0], "settings.universityName", "the item points at the first field that is left");
});

test("checks, warning: the deadline has passed", () => {
  assert.deepStrictEqual(check(lectureWith("settings.deadline.start", "2026-06-14"), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn deadline-passed settings.deadline"]);
  assert.deepStrictEqual(check(lectureWith("settings.deadline.start", TODAY), "event"), [], "the deadline day itself is not late");
  assert.deepStrictEqual(check(lectureWith("settings.deadline.start", ""), "event"), []);
});

test("checks, warning: a contact that cannot be a link", () => {
  assert.deepStrictEqual(check(lectureWith("contact.contacts.0.value", "name at example"), "event").map((item) => item.level + " " + item.code + " " + item.path), ["warn contact-link contact.contacts.0.value"]);
});

test("checks: a past event with only its short fields passes", () => {
  const project = clone(lecture);
  const past = M.blank.event("done");
  Object.assign(past, { name: "ملتقى الربيع", date: { start: "2024-03-10", end: "", hijri: "" } });
  Object.assign(past.after, { result: "لقاء مفتوح حضره طلاب من كل التخصصات.", attendance: "80+", photo: project.about.photo, showInJourney: true });
  project.events.push(past);
  assert.deepStrictEqual(check(project, "event"), []);
  assert.deepStrictEqual(M.journeyEvents(M.load(project)).map((ev) => ev.name), ["ملتقى الربيع", "ملتقى البدايات"]);
});

test("checks: every item names a field with a label and a tab", () => {
  const broken = clone(sample);
  broken.about.headline = "";
  broken.events[0].roles = [];
  broken.events[0].description = "ن".repeat(301);
  broken.events[0].photo = null;
  broken.settings.deadline.start = "2020-01-01";
  broken.about.asOf = "2020-01";
  const items = check(broken, "event");
  assert.ok(["required", "no-roles", "over-limit", "missing-photo", "numbers-old", "sample-left", "deadline-passed"].every((code) => items.some((item) => item.code === code)));
  items.forEach((item) => {
    assert.ok(TABS.includes(C.tabOf(item.path).tab), item.path + " has a tab");
    assert.notStrictEqual(C.fieldLabel(item.path), item.path, item.path + " has a label");
    assert.ok(/[\u0621-\u064A]/.test(item.text) && !/[٠-٩]/.test(item.text), "Arabic text with Western digits: " + item.text);
  });
  assert.deepStrictEqual(C.tabOf("events.2.after.photo"), { tab: "events", eventIndex: 2 });
  assert.deepStrictEqual(C.tabOf("brand.coverPhoto"), { tab: "cover", eventIndex: -1 });
  assert.deepStrictEqual(C.tabOf("brand.dalLogoOnDark"), { tab: "settings", eventIndex: -1 });
  assert.deepStrictEqual(C.tabOf("export.preparedFor"), { tab: "cover", eventIndex: -1 });
});

/* ---------- runner ---------- */

let failures = 0;
tests.forEach(({ name, run }) => {
  try {
    run();
    console.log("  ok   " + name);
  } catch (error) {
    failures += 1;
    console.log("  FAIL " + name + "\n       " + String(error.message).split("\n").join("\n       "));
  }
});
console.log(tests.length - failures + " of " + tests.length + " unit tests passed");
process.exit(failures ? 1 : 0);
