/*
 * Dal.checks: what stands between a project and a good PDF.
 *
 *   run(project, options)   reads the data: blocking items and warnings
 *   measure(root)           reads rendered pages: text that leaves its box
 *
 * Every item is { level: "block" | "warn", code, path, text }. `path` names the field to fix
 * ("about.description", "events.0.roles.2.amount" ...); tabOf(path) says where the editor shows it.
 * run() has no DOM access, so it also runs under Node for the unit tests.
 * Needs Dal.format, Dal.model and Dal.render.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const F = Dal.format;
  const M = Dal.model;
  const R = Dal.render;
  const LIMITS = M.LIMITS;

  const PAGE_NAMES = { cover: "الغلاف", about: "من نحن", journey: "مسيرتنا", programs: "برامجنا", event: "عن الفعالية", why: "لماذا دال؟", support: "كيف تدعم", contact: "تواصل معنا" };
  const MAX_AGE_MONTHS = 6;
  const NO_NAME = "بلا اسم";

  /* ---------- names of fields ---------- */

  const nth = (match, group) => Number(match[group || 1]) + 1;
  /** First match wins. A label is a text or a function of the match. */
  const FIELD_LABELS = [
    [/^settings\.initiativeName$/, "اسم المبادرة"],
    [/^settings\.year$/, "السنة"],
    [/^settings\.deadline$/, "آخر موعد لتأكيد الرعاية"],
    [/^settings\./, "الإعدادات"],
    [/^brand\.coverPhoto$/, "صورة الغلاف"],
    [/^brand\./, "الشعارات"],
    [/^export\.preparedFor$/, "مقدّم إلى"],
    [/^about\.headline$/, "عنوان «من نحن»"],
    [/^about\.lead$/, "العبارة التعريفية في «من نحن»"],
    [/^about\.description$/, "وصف المبادرة"],
    [/^about\.photo$/, "الصورة الرئيسية"],
    [/^about\.numbers\.(\d+)\.value$/, (m) => "قيمة الرقم " + nth(m)],
    [/^about\.numbers\.(\d+)\.label$/, (m) => "وصف الرقم " + nth(m)],
    [/^about\.numbers/, "الأرقام"],
    [/^about\.asOf$/, "الأرقام حتى شهر"],
    [/^about\.universityTitle$/, "عنوان مربع الجامعة"],
    [/^about\.universityText$/, "نص مربع الجامعة"],
    [/^journey\.headline$/, "عنوان «مسيرتنا»"],
    [/^programs\.headline$/, "عنوان «برامجنا»"],
    [/^programs\.lead$/, "العبارة التعريفية في «برامجنا»"],
    [/^programs\.items\.(\d+)\.name$/, (m) => "اسم البرنامج " + nth(m)],
    [/^programs\.items\.(\d+)\.line$/, (m) => "وصف البرنامج " + nth(m)],
    [/^programs\.items\.(\d+)\.photo$/, (m) => "صورة البرنامج " + nth(m)],
    [/^programs\.items/, "البرامج"],
    [/^why\.headline$/, "عنوان «لماذا دال؟»"],
    [/^why\.photo$/, "صورة «لماذا دال؟»"],
    [/^why\.reasons\.(\d+)\.title$/, (m) => "عنوان السبب " + nth(m)],
    [/^why\.reasons\.(\d+)\.text$/, (m) => "شرح السبب " + nth(m)],
    [/^why\.reasons/, "الأسباب"],
    [/^support\.headline(General|Event)$/, "عنوان «كيف تدعم»"],
    [/^support\.lead$/, "العبارة التعريفية في «كيف تدعم»"],
    [/^support\.ways\.(\d+)\.name$/, (m) => "اسم الدور " + nth(m)],
    [/^support\.ways\.(\d+)\.covers$/, (m) => "ما يغطيه الدور " + nth(m)],
    [/^support\.ways/, "أدوار الدعم"],
    [/^perks\.(\d+)\.text$/, (m) => "الميزة " + nth(m)],
    [/^perks/, "المزايا"],
    [/^contact\.headline$/, "عنوان «تواصل معنا»"],
    [/^contact\.lead(General|Event)$/, "عبارة «تواصل معنا»"],
    [/^contact\.steps\.(\d+)\.title$/, (m) => "عنوان الخطوة " + nth(m)],
    [/^contact\.steps\.(\d+)\.text$/, (m) => "شرح الخطوة " + nth(m)],
    [/^contact\.contacts\.(\d+)\.label$/, (m) => "عنوان جهة التواصل " + nth(m)],
    [/^contact\.contacts\.(\d+)\.value$/, (m) => "قيمة جهة التواصل " + nth(m)],
    [/^contact\.contacts/, "جهات التواصل"],
    [/^events\.\d+\.name$/, "اسم الفعالية"],
    [/^events\.\d+\.date$/, "تاريخ الفعالية"],
    [/^events\.\d+\.tagline$/, "عبارة الغلاف"],
    [/^events\.\d+\.lead$/, "العبارة التعريفية للفعالية"],
    [/^events\.\d+\.description$/, "وصف الفعالية"],
    [/^events\.\d+\.place$/, "المكان"],
    [/^events\.\d+\.audience$/, "الفئة المستهدفة"],
    [/^events\.\d+\.expectedAttendance$/, "الحضور المتوقع"],
    [/^events\.\d+\.photo$/, "صورة الفعالية"],
    [/^events\.\d+\.phases\.(\d+)\.date$/, (m) => "تاريخ موعد الغلاف " + nth(m)],
    [/^events\.\d+\.phases/, "مواعيد الغلاف"],
    [/^events\.\d+\.programme\.(\d+)\.title$/, (m) => "عنوان بند البرنامج " + nth(m)],
    [/^events\.\d+\.programme\.(\d+)\.date$/, (m) => "تاريخ بند البرنامج " + nth(m)],
    [/^events\.\d+\.programme/, "البرنامج"],
    [/^events\.\d+\.highlights\.(\d+)\.title$/, (m) => "عنوان اللحظة " + nth(m)],
    [/^events\.\d+\.highlights\.(\d+)\.text$/, (m) => "وصف اللحظة " + nth(m)],
    [/^events\.\d+\.highlights/, "أبرز اللحظات"],
    [/^events\.\d+\.roles\.(\d+)\.name$/, (m) => "اسم الدور " + nth(m)],
    [/^events\.\d+\.roles\.(\d+)\.covers$/, (m) => "ما يغطيه الدور " + nth(m)],
    [/^events\.\d+\.roles\.(\d+)\.amount$/, (m) => "مبلغ الدور " + nth(m)],
    [/^events\.\d+\.roles/, "أدوار الرعاية"],
    [/^events\.\d+\.budget\.(\d+)\.item$/, (m) => "اسم بند الدعم " + nth(m)],
    [/^events\.\d+\.budget\.(\d+)\.amount$/, (m) => "مبلغ بند الدعم " + nth(m)],
    [/^events\.\d+\.budget/, "أين يذهب الدعم"],
    [/^events\.\d+\.after\.result$/, "سطر النتيجة"],
    [/^events\.\d+\.after\.attendance$/, "الحضور الفعلي"],
    [/^events\.\d+\.after\.photo$/, "صورة الفعالية"],
    [/^events\.\d+\.after\.sponsors\.(\d+)\.name$/, (m) => "اسم الراعي " + nth(m)],
    [/^events/, "الفعاليات"],
  ];

  /** The Arabic name of a field, as the editor labels it. */
  function fieldLabel(path) {
    for (const [pattern, label] of FIELD_LABELS) {
      const match = pattern.exec(path);
      if (match) return typeof label === "function" ? label(match) : label;
    }
    return path;
  }

  /** The editor tab that shows a field, and the event it belongs to (index in project.events, or -1). */
  function tabOf(path) {
    const keys = String(path).split(".");
    if (keys[0] === "events") return { tab: "events", eventIndex: keys.length > 1 ? Number(keys[1]) : -1 };
    if (keys[0] === "brand") return { tab: keys[1] === "coverPhoto" ? "cover" : "settings", eventIndex: -1 };
    return { tab: keys[0] === "export" ? "cover" : keys[0], eventIndex: -1 };
  }

  /* ---------- data checks ---------- */

  function localToday() {
    const now = new Date();
    return now.getFullYear() + "-" + F.twoDigits(now.getMonth() + 1) + "-" + F.twoDigits(now.getDate());
  }

  const quoted = (text) => "«" + (text || NO_NAME) + "»";
  const filled = (value) => String(value == null ? "" : value).trim() !== "";

  /** Paths of the fields under node that still hold sample content. */
  function sampleFields(node, path, out) {
    if (!node || typeof node !== "object") return out;
    if (Array.isArray(node)) {
      node.forEach((item, index) => sampleFields(item, path + "." + index, out));
      return out;
    }
    if (Array.isArray(node[M.SAMPLE_KEY])) node[M.SAMPLE_KEY].forEach((key) => out.push(path + "." + key));
    Object.keys(node).forEach((key) => {
      if (key !== M.SAMPLE_KEY) sampleFields(node[key], path + "." + key, out);
    });
    return out;
  }

  /**
   * Checks one export of a project.
   * options: { type: "event" | "general", eventId, today: "YYYY-MM-DD" } (today defaults to the local date)
   * Blocking (level "block"): required, no-roles, over-limit.
   * Warnings (level "warn"): missing-photo, budget-mismatch, numbers-old, sample-left, deadline-passed,
   * journey-incomplete, contact-link. (The overflow warnings come from measure().)
   */
  function run(project, options) {
    const p = M.normalize(project);
    const o = options || {};
    const today = o.today || localToday();
    const items = [];
    const add = (level, code, path, text) => items.push({ level, code, path, text });
    const required = (value, path, text) => {
      if (!filled(value)) add("block", "required", path, text || "الحقل «" + fieldLabel(path) + "» فارغ.");
    };
    const within = (value, max, path) => {
      const length = String(value || "").length;
      if (length > max) add("block", "over-limit", path, "«" + fieldLabel(path) + "» أطول من الحد: " + length + " حرفًا، والحد " + max + ".");
    };
    const photo = (value, path, text) => {
      if (!value) add("warn", "missing-photo", path, text);
    };
    /** A list whose items need a name: too few named items block, and so does an item with content but no name. */
    const named = (list, path, key, min, tooFew, hasContent) => {
      if (list.filter((item) => filled(item[key])).length < min) add("block", "required", path, tooFew);
      list.forEach((item, i) => {
        if (!filled(item[key]) && hasContent(item)) required("", path + "." + i + "." + key);
      });
    };

    const upcoming = M.upcomingEvents(p);
    let ev = null;
    if (o.type !== "general") {
      ev = upcoming.find((e) => e.id === o.eventId) || upcoming[0] || null;
      if (!ev) add("block", "required", "events", "لا توجد فعالية قادمة لتصديرها. اختاروا المقترح العام، أو أضيفوا فعالية قادمة.");
    }
    const evPath = ev ? "events." + p.events.indexOf(ev) : "";

    /* cover and settings */
    required(p.settings.initiativeName, "settings.initiativeName");
    required(p.settings.year, "settings.year");
    photo(p.brand.coverPhoto, "brand.coverPhoto", "الغلاف بلا صورة.");

    /* من نحن */
    const a = p.about;
    required(a.headline, "about.headline");
    within(a.description, LIMITS.description, "about.description");
    if (a.numbers.filter((n) => filled(n.value) && filled(n.label)).length < LIMITS.numbers[0]) add("block", "required", "about.numbers", "«الأرقام»: اكتبوا " + LIMITS.numbers[0] + " أرقام على الأقل، لكل رقم قيمة ووصف.");
    a.numbers.forEach((n, i) => {
      if (filled(n.value) !== filled(n.label)) required("", "about.numbers." + i + (filled(n.value) ? ".label" : ".value"));
      within(n.value, LIMITS.numberValue, "about.numbers." + i + ".value");
      within(n.label, LIMITS.numberLabel, "about.numbers." + i + ".label");
    });
    photo(a.photo, "about.photo", "صفحة «من نحن» بلا صورة.");
    const asOf = /^(\d{4})-(\d{2})/.exec(a.asOf);
    if (asOf && Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - (Number(asOf[1]) * 12 + Number(asOf[2])) > MAX_AGE_MONTHS) {
      add("warn", "numbers-old", "about.asOf", "أرقام «من نحن» محدَّثة حتى " + F.monthYear(a.asOf) + "، أي منذ أكثر من " + MAX_AGE_MONTHS + " أشهر. حدّثوها أو غيّروا الشهر.");
    }

    /* مسيرتنا */
    const shown = M.journeyEvents(p);
    if (shown.length) required(p.journey.headline, "journey.headline");
    shown.forEach((done) => {
      const path = "events." + p.events.indexOf(done);
      required(done.name, path + ".name");
      within(done.name, LIMITS.eventName, path + ".name");
      within(done.after.attendance, LIMITS.numberValue, path + ".after.attendance");
    });
    p.events.forEach((done, i) => {
      if (done.status !== "done" || !done.after.showInJourney || M.journeyReady(done)) return;
      const start = "الفعالية " + quoted(done.name) + " معلَّمة للظهور في «مسيرتنا» لكنها ";
      if (!done.after.photo) add("warn", "missing-photo", "events." + i + ".after.photo", start + "بلا صورة، فلن تظهر.");
      else add("warn", "journey-incomplete", "events." + i + (done.date.start ? ".after.result" : ".date"), start + (done.date.start ? "بلا سطر نتيجة" : "بلا تاريخ") + "، فلن تظهر.");
    });

    /* برامجنا */
    required(p.programs.headline, "programs.headline");
    named(p.programs.items, "programs.items", "name", LIMITS.programs[0], "«البرامج»: أضيفوا برنامجين على الأقل، لكل برنامج اسم.", (it) => filled(it.line) || it.photo);
    p.programs.items.forEach((it, i) => {
      within(it.line, LIMITS.programLine, "programs.items." + i + ".line");
      if (filled(it.name)) photo(it.photo, "programs.items." + i + ".photo", "البرنامج " + quoted(it.name) + " بلا صورة.");
    });

    /* عن الفعالية */
    if (ev) {
      required(ev.name, evPath + ".name");
      required(ev.date.start, evPath + ".date");
      ["tagline", "description", "place", "audience", "expectedAttendance"].forEach((key) => required(ev[key], evPath + "." + key));
      within(ev.name, LIMITS.eventName, evPath + ".name");
      within(ev.tagline, LIMITS.tagline, evPath + ".tagline");
      within(ev.description, LIMITS.description, evPath + ".description");
      within(ev.expectedAttendance, LIMITS.numberValue, evPath + ".expectedAttendance");
      photo(ev.photo, evPath + ".photo", "صفحة «عن الفعالية» بلا صورة.");
      if (!ev.programme.length) add("block", "required", evPath + ".programme", "«البرنامج»: أضيفوا بندًا واحدًا على الأقل.");
      ev.programme.forEach((item, i) => {
        required(item.title, evPath + ".programme." + i + ".title");
        required(item.date.start, evPath + ".programme." + i + ".date");
      });
      ev.phases.forEach((phase, i) => required(phase.date.start, evPath + ".phases." + i + ".date"));
    }

    /* لماذا دال؟ */
    required(p.why.headline, "why.headline");
    named(p.why.reasons, "why.reasons", "title", LIMITS.reasons[0], "«الأسباب»: اكتبوا سببين على الأقل، لكل سبب عنوان.", (r) => filled(r.text));
    photo(p.why.photo, "why.photo", "صفحة «لماذا دال؟» بلا صورة.");

    /* كيف تدعم */
    required(ev ? p.support.headlineEvent : p.support.headlineGeneral, ev ? "support.headlineEvent" : "support.headlineGeneral");
    const rolesPath = ev ? evPath + ".roles" : "support.ways";
    const roles = ev ? ev.roles : p.support.ways;
    const hasContent = (r) => filled(r.covers) || r.amount != null || r.perks.length > 0;
    if (ev && !roles.some((r) => filled(r.name))) {
      add("block", "no-roles", rolesPath, "مقترح الفعالية يحتاج إلى دور رعاية واحد على الأقل. أضيفوا دورًا واكتبوا اسمه.");
    } else if (ev || o.type === "general") {
      named(roles, rolesPath, "name", LIMITS.roles[0], "«أدوار الدعم»: أضيفوا دورًا واحدًا على الأقل واكتبوا اسمه.", hasContent);
    }
    if (ev) {
      roles.forEach((r, i) => {
        if (filled(r.name) && r.kind === "cash" && !(r.amount > 0)) add("block", "required", rolesPath + "." + i + ".amount", "الدور " + quoted(r.name) + " نقدي بلا مبلغ.");
      });
      ev.budget.forEach((b, i) => {
        if (filled(b.item) !== b.amount > 0) required("", evPath + ".budget." + i + (filled(b.item) ? ".amount" : ".item"));
      });
      const cash = M.cashTotal(ev);
      const split = M.budgetTotal(ev);
      if (ev.budget.length && split !== cash) {
        add("warn", "budget-mismatch", evPath + ".budget", "مجموع بنود «أين يذهب الدعم» (" + F.groupThousands(split) + ") لا يساوي إجمالي الدعم النقدي (" + F.groupThousands(cash) + ").");
      }
    }
    const usedPerks = new Set();
    roles.forEach((r) => r.perks.forEach((id) => usedPerks.add(id)));
    p.perks.forEach((perk, i) => within(perk.text, LIMITS.perk, "perks." + i + ".text"));

    /* تواصل معنا */
    const c = p.contact;
    required(c.headline, "contact.headline");
    for (let i = 0; i < LIMITS.steps[0]; i += 1) required((c.steps[i] || {}).title, "contact.steps." + i + ".title");
    if (!c.contacts.some((x) => filled(x.value))) add("block", "required", "contact.contacts", "«جهات التواصل»: أضيفوا جهة واحدة على الأقل.");
    c.contacts.forEach((x, i) => {
      if (filled(x.value) !== filled(x.label)) required("", "contact.contacts." + i + (filled(x.value) ? ".label" : ".value"));
      if (filled(x.value) && x.kind !== "text" && !R.contactLink(x)) {
        add("warn", "contact-link", "contact.contacts." + i + ".value", "جهة التواصل " + quoted(x.label) + ": القيمة لا تصلح رابطًا، فلن تكون قابلة للضغط في الملف. راجعوها أو غيّروا النوع.");
      }
    });
    const deadline = p.settings.deadline.start;
    if (deadline && deadline < today) add("warn", "deadline-passed", "settings.deadline", "آخر موعد لتأكيد الرعاية (" + F.gregorian(p.settings.deadline) + ") قد مضى.");

    /* محتوى المثال: one warning for each part of the proposal that still holds some */
    const hidden = ev ? ["support.ways", "support.headlineGeneral"].concat(filled(c.leadEvent) ? ["contact.leadGeneral"] : []) : ["support.headlineEvent", "contact.leadEvent"];
    const perkShown = (path) => {
      const match = /^perks\.(\d+)\./.exec(path);
      return !match || usedPerks.has(p.perks[Number(match[1])].id);
    };
    const areas = [
      ["«الإعدادات»", sampleFields(p.settings, "settings", [])],
      ["«الغلاف»", sampleFields(p.brand, "brand", []).concat(sampleFields(p.export, "export", []))],
      ["«من نحن»", sampleFields(p.about, "about", [])],
      ["«مسيرتنا»", shown.length ? sampleFields(p.journey, "journey", []) : []],
      ["«برامجنا»", sampleFields(p.programs, "programs", [])],
      ["«لماذا دال؟»", sampleFields(p.why, "why", [])],
      ["«كيف تدعم»", sampleFields(p.support, "support", [])],
      ["«المزايا»", sampleFields(p.perks, "perks", []).filter(perkShown)],
      ["«تواصل معنا»", sampleFields(c, "contact", [])],
    ];
    if (ev) areas.push(["الفعالية " + quoted(ev.name), sampleFields(ev, evPath, []).filter((path) => !path.startsWith(evPath + ".after"))]);
    shown.forEach((done) => {
      const path = "events." + p.events.indexOf(done);
      areas.push(["الفعالية السابقة " + quoted(done.name), sampleFields(done, path, []).filter((field) => /\.(name|date)$/.test(field) || field.startsWith(path + ".after"))]);
    });
    areas.forEach(([label, fields]) => {
      const left = fields.filter((path) => !hidden.some((prefix) => path === prefix || path.startsWith(prefix + ".")));
      if (left.length) add("warn", "sample-left", left[0], label + ": ما زال فيها محتوى من المثال لم يُراجَع (عدد الحقول: " + left.length + ").");
    });

    return items;
  }

  /* ---------- overflow on rendered pages ---------- */

  /** Boxes that must hold their content. Only the ones with a fixed height can be too short for it. */
  const BOXES = ".stat, .fact, .total, .split, .highlight, .logo-cell, .journey > li, .timeline > li, .datecard, .reason, .role, .steps > li, .contacts .c, .uni, .deadline";
  const FIXED_HEIGHT = ".logo-cell, .journey > li";
  /** Text blocks of a page and the number of lines each one has in the approved design. */
  const TEXT_BLOCKS = "h2[data-f], h4[data-f], p[data-f], .lead[data-f], .d[data-f], .hk[data-f], .hv[data-f]";
  /** The description paragraph has room for three lines; a longer one takes its room from what is below it. */
  const DESC_LINES = 3;
  const usualLines = (el) => (el.matches(".desc") ? DESC_LINES : el.matches("p, .d, .hv, .contact .lead") ? 2 : 1);
  const BOX_SLACK_PX = 1.5;
  const PAGE_SLACK_MM = 1;

  const pathOf = (el) => (el && (el.dataset.f || ((el.querySelector("[data-f]") || {}).dataset || {}).f)) || "";

  /** The text block of a page that has grown the most beyond its usual number of lines. */
  function longestText(content) {
    let best = null;
    content.querySelectorAll(TEXT_BLOCKS).forEach((el) => {
      const lineHeight = parseFloat(global.getComputedStyle(el).lineHeight);
      if (!lineHeight) return;
      const extra = (Math.round(el.getBoundingClientRect().height / lineHeight) - usualLines(el)) * lineHeight;
      if (extra > 0 && (!best || extra > best.extra)) best = { extra, path: el.dataset.f };
    });
    return best ? best.path : "";
  }

  /**
   * Looks for text that leaves its box on rendered pages. root holds .page elements at their real
   * size (no CSS scaling), with fonts loaded. Returns warnings (code "overflow") that name the page
   * and the field.
   */
  function measure(root) {
    const items = [];
    const first = root.querySelector(".page");
    if (!first) return items;
    const pxPerMm = first.getBoundingClientRect().width / 210;
    root.querySelectorAll(".page").forEach((page) => {
      const seen = new Set();
      const add = (path, text) => {
        if (seen.has(path)) return;
        seen.add(path);
        items.push({ level: "warn", code: "overflow", path, text: "صفحة «" + PAGE_NAMES[page.dataset.page] + "»: " + text });
      };

      page.querySelectorAll(BOXES).forEach((box) => {
        const wide = box.scrollWidth - box.clientWidth > BOX_SLACK_PX;
        const tall = box.matches(FIXED_HEIGHT) && box.scrollHeight - box.clientHeight > BOX_SLACK_PX;
        const path = pathOf(box);
        if (!path || (!wide && !tall)) return;
        if (box.matches(".journey > li")) add(path, "نص الفعالية " + quoted((box.querySelector("h4") || {}).textContent) + " أطول من صفّها. اختصروا اسمها أو سطر نتيجتها، أو أظهروا فعاليات أقل.");
        else add(path, "«" + fieldLabel(path) + "» " + (wide ? "أعرض من مربعه" : "أطول من مربعه") + ". اختصروه.");
      });

      const content = page.querySelector(".content");
      const over = content ? (content.scrollHeight - content.clientHeight) / pxPerMm : 0;
      if (over > PAGE_SLACK_MM) {
        const bottom = content.getBoundingClientRect().bottom;
        const cut = Array.from(content.children).filter((child) => child.getBoundingClientRect().bottom > bottom + BOX_SLACK_PX);
        const path = longestText(content) || pathOf(cut[cut.length - 1]) || pathOf(content);
        add(path, "المحتوى أطول من الصفحة بنحو " + Math.ceil(over) + " مم، وما زاد لا يظهر في الملف. اختصروا «" + fieldLabel(path) + "» أو احذفوا بندًا.");
      }

      page.querySelectorAll(".desc[data-f]").forEach((el) => {
        const lineHeight = parseFloat(global.getComputedStyle(el).lineHeight);
        const lines = lineHeight ? Math.round(el.getBoundingClientRect().height / lineHeight) : 0;
        if (lines > DESC_LINES) add(el.dataset.f, "«" + fieldLabel(el.dataset.f) + "» أطول من مكانه في التصميم (" + lines + " أسطر، والمكان لثلاثة)، فيضيق ما تحته في الصفحة. اختصروه.");
      });

      const head = page.querySelector(".head");
      const logos = page.querySelector(".logos");
      const prepared = page.querySelector(".prepared");
      const foot = page.querySelector(".foot");
      if (head && logos && head.getBoundingClientRect().top < logos.getBoundingClientRect().bottom + 4 * pxPerMm) {
        add(pathOf(head), "نصوص الغلاف تصل إلى الشعارات. اختصروا «" + fieldLabel(pathOf(head)) + "» أو عبارة الغلاف أو مواعيده.");
      }
      if (head && prepared && head.lastElementChild && head.lastElementChild.getBoundingClientRect().bottom > prepared.getBoundingClientRect().top) {
        add("export.preparedFor", "سطر «مقدّم إلى» يتداخل مع نصوص الغلاف. اختصروا الاسم.");
      }
      const above = content || prepared;
      if (foot && above && foot.getBoundingClientRect().top < above.getBoundingClientRect().bottom - BOX_SLACK_PX) {
        add("settings.initiativeName", "السطر في أسفل الصفحة طويل ويتداخل مع ما فوقه. اختصروا اسم المبادرة أو اسم الجامعة في «الإعدادات».");
      }
    });
    return items;
  }

  Dal.checks = { PAGE_NAMES, fieldLabel, tabOf, run, measure };

  if (typeof module !== "undefined" && module.exports) module.exports = Dal.checks;
})(typeof window !== "undefined" ? window : globalThis);
