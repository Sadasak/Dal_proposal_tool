/*
 * Dal.editor: the editor application.
 * It owns the project in memory, the single undo step, the live preview (built by Dal.render, the
 * same code the print view uses), project files and the backup copy.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const C = Dal.checks;
  const F = Dal.format;
  const M = Dal.model;
  const R = Dal.render;
  const S = Dal.store;
  const T = Dal.tabs;
  const U = Dal.ui;
  const X = Dal.fields;
  const h = U.h;

  const PREVIEW_DELAY_MS = 120;
  const BACKUP_EVERY_MS = 4000;
  const URL_SWEEP_DELAY_MS = 5000;
  const PAGE_WIDTH_PX = (210 * 96) / 25.4;
  const PAGE_HEIGHT_PX = (297 * 96) / 25.4;
  const PREVIEW_MARGIN_PX = 28;
  const THUMB_CHROME_PX = 18; // padding, border and gap around one thumbnail
  const MAX_THUMB_SCALE = 0.1;
  const MIN_BLOB_URL_LENGTH = 4096;
  const SAMPLE_NAME = "مشروع المثال";
  const PRINT_VIEW = "print.html?source=editor";
  const PAGE_NAMES = C.PAGE_NAMES;
  const CHECK_DELAY_MS = 250;
  const FLASH_MS = 1600;
  const FILE_ERRORS = {
    "bad-file": "هذا الملف ليس مشروعًا صالحًا لهذه الأداة.",
    "newer-version": "هذا الملف محفوظ بإصدار أحدث من الأداة. حدّثوا الأداة ثم افتحوه.",
  };

  /** autoPrint: the print view opens the print dialog by itself (the tests switch it off). */
  const config = { autoPrint: true };

  const state = {
    project: null,
    fileName: "",
    fileHandle: null,
    dirty: false, // changes not yet in the project file
    backupPending: false, // changes not yet in the backup copy
    tab: "cover",
    eventId: "", // the event open in «الفعاليات»
    view: { type: "event", eventId: "" }, // the proposal shown in the preview
    previewPage: "cover",
    pages: [],
    undo: { before: null, redo: null, key: null },
    dialog: null, // handle of an open form dialog, so list changes can redraw it
  };

  const els = {};
  const shown = { main: "", thumbs: [], options: "" };
  const blobUrls = new Map();
  let previewTimer = 0;
  let sweepTimer = 0;
  const printJobs = new Map(); // print window -> the message it will ask for

  /* ---------- changes and undo ---------- */

  /**
   * The one way the project changes. Changes with the same key in a row (typing in one field,
   * dragging one crop) share an undo step; any other key starts a new one.
   * options.rebuild redraws the form, for changes that add, remove or reorder things.
   */
  function change(key, mutate, options) {
    if (key !== state.undo.key || !state.undo.before) {
      state.undo.before = M.clone(state.project);
      state.undo.key = key;
    }
    state.undo.redo = null;
    mutate(state.project);
    state.dirty = true;
    state.backupPending = true;
    updateTopBar();
    if (options && options.rebuild) rerender();
    schedulePreview();
  }

  /** Sets one field. The field stops being sample content. */
  function edit(path, value) {
    change("field:" + path.join("."), (project) => {
      const owner = X.getAt(project, path.slice(0, -1));
      owner[path[path.length - 1]] = value;
      M.clearSample(owner, path[path.length - 1]);
    });
  }

  /** The user says a sample value is right as it is. */
  function confirmSample(path) {
    change("sample:" + path.join("."), (project) => M.clearSample(X.getAt(project, path.slice(0, -1)), path[path.length - 1]));
  }

  /** Undoes the last change; pressed again, it brings the change back. */
  function undo() {
    const step = state.undo;
    if (step.before) {
      step.redo = state.project;
      state.project = step.before;
      step.before = null;
    } else if (step.redo) {
      step.before = state.project;
      state.project = step.redo;
      step.redo = null;
    } else {
      return;
    }
    step.key = null;
    state.dirty = true;
    state.backupPending = true;
    renderAll();
  }

  /* ---------- photos as blob URLs ---------- */

  /**
   * The preview is rebuilt on every change. A blob URL lets Chrome reuse the decoded photo, where
   * a long data URL would be decoded again each time.
   */
  function displayUrl(src) {
    if (!src || src.length < MIN_BLOB_URL_LENGTH || !src.startsWith("data:")) return src;
    let url = blobUrls.get(src);
    if (!url) {
      const comma = src.indexOf(",");
      const meta = src.slice(5, comma);
      if (!meta.endsWith(";base64")) return src;
      const binary = atob(src.slice(comma + 1));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      url = URL.createObjectURL(new Blob([bytes], { type: meta.slice(0, -7) || "application/octet-stream" }));
      blobUrls.set(src, url);
    }
    return url;
  }

  /** Frees the blob URLs of photos that are no longer in the project or in the undo step. */
  function sweepUrls() {
    const used = new Set();
    const collect = (node) => {
      if (typeof node === "string") {
        if (blobUrls.has(node)) used.add(node);
      } else if (node && typeof node === "object") {
        Object.keys(node).forEach((key) => collect(node[key]));
      }
    };
    [state.project, state.undo.before, state.undo.redo].forEach(collect);
    blobUrls.forEach((url, src) => {
      if (used.has(src)) return;
      URL.revokeObjectURL(url);
      blobUrls.delete(src);
    });
  }

  /* ---------- preview ---------- */

  /** The proposal the preview shows: the chosen upcoming event when it still exists, else the general one. */
  function currentView() {
    const upcoming = M.upcomingEvents(state.project);
    if (state.view.type === "event" && upcoming.length) {
      const ev = upcoming.find((item) => item.id === state.view.eventId) || upcoming[0];
      return { type: "event", eventId: ev.id };
    }
    return { type: "general", eventId: "" };
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(refreshPreview, PREVIEW_DELAY_MS);
    clearTimeout(sweepTimer);
    sweepTimer = setTimeout(sweepUrls, URL_SWEEP_DELAY_MS);
  }

  function syncViewSelect(view) {
    const options = M.upcomingEvents(state.project)
      .map((ev) => ["event:" + ev.id, "مقترح فعالية: " + (ev.name || "فعالية بلا اسم")])
      .concat([["general", "المقترح العام"]]);
    const signature = JSON.stringify(options);
    if (signature !== shown.options) {
      els.viewSelect.replaceChildren(...options.map(([value, label]) => h("option", { value }, label)));
      shown.options = signature;
    }
    els.viewSelect.value = view.type === "event" ? "event:" + view.eventId : "general";
  }

  function makeThumb() {
    const thumb = h("div", { class: "thumb", role: "button", tabindex: "0" }, h("div", { class: "thumb-stage" }, h("div", { class: "thumb-doc dal-doc" })), h("span", { class: "thumb-no", dir: "ltr" }));
    const go = () => showTab(thumb.dataset.page);
    thumb.addEventListener("click", go);
    thumb.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      go();
    });
    return thumb;
  }

  /** Rebuilds the pages and replaces only those whose HTML changed. */
  function refreshPreview() {
    clearTimeout(previewTimer);
    const view = currentView();
    const result = R.build(state.project, { type: view.type, eventId: view.eventId, resolveUrl: displayUrl });
    syncViewSelect(view);
    if (!result.pages.some((page) => page.key === state.previewPage)) state.previewPage = result.pages[0].key;
    state.pages = result.pages.map((item) => item.key);
    if (shown.thumbs.length !== result.pages.length) {
      els.thumbs.replaceChildren(...result.pages.map(makeThumb));
      shown.thumbs = result.pages.map(() => "");
      fitPreview();
    }
    result.pages.forEach((page, index) => {
      const thumb = els.thumbs.children[index];
      if (shown.thumbs[index] !== page.html) {
        thumb.querySelector(".thumb-doc").innerHTML = page.html;
        shown.thumbs[index] = page.html;
      }
      thumb.dataset.page = page.key;
      thumb.title = PAGE_NAMES[page.key];
      thumb.classList.toggle("on", page.key === state.previewPage);
      thumb.querySelector(".thumb-no").textContent = F.twoDigits(page.number);
    });
    const page = result.pages.find((item) => item.key === state.previewPage);
    if (shown.main !== page.html) {
      els.previewDoc.innerHTML = page.html;
      shown.main = page.html;
    }
    els.pageLabel.textContent = PAGE_NAMES[page.key] + " · " + page.number + " / " + result.pages.length;
  }

  /** Width / height of a photo frame as it is laid out on its page, or 0 when it is on no page. */
  function frameAspect(key) {
    const frame = key ? els.thumbs.querySelector('.ph[data-photo="' + CSS.escape(key) + '"]') : null;
    return frame && frame.offsetHeight ? frame.offsetWidth / frame.offsetHeight : 0;
  }

  /** Scales the page to fill the preview area, and the thumbnails so that all of them fit in one row. */
  function fitPreview() {
    const box = els.previewArea.getBoundingClientRect();
    const scale = Math.min((box.width - PREVIEW_MARGIN_PX) / PAGE_WIDTH_PX, (box.height - PREVIEW_MARGIN_PX) / PAGE_HEIGHT_PX);
    els.previewStage.style.setProperty("--scale", Math.max(0.15, scale).toFixed(4));
    const count = Math.max(state.pages.length, 1);
    const thumbWidth = (box.width - PREVIEW_MARGIN_PX) / count - THUMB_CHROME_PX;
    els.thumbs.style.setProperty("--thumb-scale", Math.min(MAX_THUMB_SCALE, Math.max(0.04, thumbWidth / PAGE_WIDTH_PX)).toFixed(4));
  }

  /* ---------- form and tabs ---------- */

  function renderTabs() {
    els.tabs.replaceChildren(
      ...T.TABS.map((tab) =>
        h("button", { type: "button", class: "tab" + (tab.id === state.tab ? " on" : "") + (tab.extra ? " extra" : ""), role: "tab", "aria-selected": String(tab.id === state.tab), "data-tab": tab.id, onclick: () => showTab(tab.id) }, tab.label)
      )
    );
  }

  function renderForm() {
    const scroll = els.form.scrollTop;
    els.form.replaceChildren();
    U.append(els.form, [T.TABS.find((tab) => tab.id === state.tab).render()]);
    els.form.scrollTop = scroll;
  }

  /** Redraws the form, and the form dialog when one is open. */
  function rerender() {
    renderForm();
    if (state.dialog) state.dialog.rerender();
  }

  function renderAll() {
    const known = state.project.events.some((ev) => ev.id === state.eventId);
    if (!known) state.eventId = (M.upcomingEvents(state.project)[0] || state.project.events[0] || { id: "" }).id;
    updateTopBar();
    renderTabs();
    refreshPreview();
    rerender();
    sweepUrls();
  }

  /** Opens a tab and shows its page. eventId also selects that event (for «الفعاليات»). */
  function showTab(id, eventId) {
    const tab = T.TABS.find((item) => item.id === id);
    if (!tab) return;
    state.tab = id;
    if (eventId) state.eventId = eventId;
    if (id === "event" && M.upcomingEvents(state.project).length) state.view.type = "event";
    if (id === "events") followEvent();
    else if (tab.page) state.previewPage = tab.page;
    renderTabs();
    refreshPreview();
    renderForm();
    els.form.scrollTop = 0;
  }

  /** Points the preview at the event open in «الفعاليات»: its own proposal, or the journey page. */
  function followEvent() {
    const ev = M.findEvent(state.project, state.eventId);
    if (!ev) return;
    if (ev.status === "upcoming") {
      state.view = { type: "event", eventId: ev.id };
      state.previewPage = "event";
    } else {
      state.previewPage = "journey";
    }
  }

  function selectEvent(id) {
    state.eventId = id;
    followEvent();
    refreshPreview();
    renderForm();
  }

  function addEvent() {
    const ev = M.blank.event("upcoming");
    state.eventId = ev.id;
    change("event-add:" + ev.id, (project) => project.events.push(ev), { rebuild: true });
    followEvent();
    refreshPreview();
  }

  /** «فعالية سابقة»: a short form in a dialog. Cancelling leaves the project as it was. */
  async function addPastEvent() {
    const before = { project: M.clone(state.project), undo: Object.assign({}, state.undo), dirty: state.dirty };
    const ev = M.blank.event("done");
    const indexOf = () => state.project.events.findIndex((item) => item.id === ev.id);
    change("event-add:" + ev.id, (project) => project.events.push(ev));
    const added = await U.dialog({
      title: "فعالية سابقة",
      wide: true,
      body: () => [X.note("أدخلوا ما تحتاجه صفحة «مسيرتنا» فقط. يمكن إكمال الباقي لاحقًا من تبويب «الفعاليات»."), T.pastEventFields(indexOf())],
      actions: [
        {
          label: "إضافة الفعالية",
          value: true,
          primary: true,
          check: () => {
            const current = state.project.events[indexOf()];
            return current.name.trim() && current.date.start ? "" : "اكتبوا اسم الفعالية وتاريخها أولًا.";
          },
        },
        { label: "إلغاء", value: false },
      ],
      onOpen: (handle) => (state.dialog = handle),
    });
    state.dialog = null;
    if (added !== true) {
      state.project = before.project;
      state.undo = before.undo;
      state.dirty = before.dirty;
      renderAll();
      return;
    }
    let shownOnJourney = false;
    change("event-added:" + ev.id, (project) => {
      const current = project.events[indexOf()];
      shownOnJourney = M.journeyReady(current) && M.journeyTicked(project) < M.MAX_JOURNEY_EVENTS;
      current.after.showInJourney = shownOnJourney;
    });
    state.undo.before = before.project;
    state.eventId = ev.id;
    if (state.tab !== "events") state.previewPage = "journey";
    else followEvent();
    renderAll();
    U.toast(shownOnJourney ? "أُضيفت الفعالية وتظهر في «مسيرتنا»." : "أُضيفت الفعالية. لإظهارها في «مسيرتنا» أكملوا سطر النتيجة والصورة ثم علّموها.");
  }

  /* ---------- top bar ---------- */

  function updateTopBar() {
    els.fileName.textContent = state.fileName || SAMPLE_NAME;
    els.fileState.textContent = state.dirty ? "تغييرات غير محفوظة" : state.fileName ? "محفوظ" : "";
    els.fileState.classList.toggle("dirty", state.dirty);
    els.undoButton.disabled = !state.undo.before && !state.undo.redo;
    els.undoButton.textContent = !state.undo.before && state.undo.redo ? "إعادة" : "تراجع";
  }

  function suggestedName(project) {
    return [project.settings.initiativeName || "دال", project.settings.year].filter(Boolean).join(" ");
  }

  function formatTime(ms) {
    const time = new Date(ms);
    const iso = time.getFullYear() + "-" + F.twoDigits(time.getMonth() + 1) + "-" + F.twoDigits(time.getDate());
    return F.gregorian(iso) + "، " + F.twoDigits(time.getHours()) + ":" + F.twoDigits(time.getMinutes());
  }

  /* ---------- files ---------- */

  /** Makes project the open project. file: { name, handle, dirty }. */
  function loadProject(project, file) {
    while (project.contact.steps.length < M.LIMITS.steps[0]) project.contact.steps.push(M.blank.reason());
    state.project = project;
    state.fileName = file.name || "";
    state.fileHandle = file.handle || null;
    state.dirty = Boolean(file.dirty);
    state.backupPending = Boolean(file.dirty);
    state.undo = { before: null, redo: null, key: null };
    state.view = { type: project.export.type, eventId: project.export.eventId };
    state.eventId = "";
    shown.options = "";
    if (!state.pages.includes(state.previewPage)) state.previewPage = "cover";
    renderAll();
  }

  async function openProject() {
    if (state.dirty && !(await U.confirm({ title: "فتح مشروع آخر", text: "في المشروع الحالي تغييرات لم تُحفظ في ملف. فتح مشروع آخر يتركها.", yes: "فتح مشروع آخر", no: "العودة" }))) return;
    let opened;
    try {
      opened = await S.open(els.openInput);
    } catch (error) {
      U.alert("تعذّر فتح الملف", FILE_ERRORS[error.code] || FILE_ERRORS["bad-file"]);
      return;
    }
    if (!opened) return;
    const backup = await S.readBackup();
    const newerBackup = backup && backup.unsaved && backup.name === opened.name && backup.savedAt > opened.modified;
    if (newerBackup && (await U.confirm({ title: "نسخة احتياطية أحدث", text: "في المتصفح نسخة احتياطية من هذا المشروع أحدث من الملف، بتاريخ " + formatTime(backup.savedAt) + ".", yes: "استعادة النسخة الاحتياطية", no: "فتح الملف كما هو" }))) {
      loadProject(M.load(backup.project), { name: opened.name, handle: opened.handle, dirty: true });
      return;
    }
    loadProject(opened.project, { name: opened.name, handle: opened.handle, dirty: false });
  }

  /** Writes project to a file and makes it the open project. Resolves with false when the user cancelled. */
  async function saveTo(project, options) {
    let name = options.name;
    if (!S.hasPickers() && (options.saveAs || !name)) {
      name = await U.prompt({ title: options.title, label: "اسم الملف", value: options.suggest, hint: "يُنزَّل الملف إلى مجلد التنزيلات، وينتهي اسمه بـ ‎.dal.json", yes: "حفظ" });
      if (name == null) return false;
    }
    let saved;
    try {
      saved = await S.save(project, { handle: options.handle, name: name || options.suggest, saveAs: options.saveAs });
    } catch (error) {
      U.alert("تعذّر الحفظ", "لم يُكتب الملف. تأكّدوا من أن المجلد يسمح بالكتابة ثم أعيدوا المحاولة.");
      return false;
    }
    if (!saved) return false;
    if (project !== state.project) loadProject(project, { name: saved.name, handle: saved.handle, dirty: false });
    state.fileName = saved.name;
    state.fileHandle = saved.handle;
    state.dirty = false;
    updateTopBar();
    await backupNow();
    U.toast("حُفظ المشروع في «" + saved.name + "».");
    return true;
  }

  function saveProject(saveAs) {
    return saveTo(state.project, { title: saveAs ? "حفظ باسم" : "حفظ المشروع", name: state.fileName, handle: state.fileHandle, saveAs: Boolean(saveAs), suggest: state.fileName.replace(/(\.dal)?\.json$/i, "") || suggestedName(state.project) });
  }

  /** «نسخة لعام جديد»: saves a copy without the upcoming events under a new name and opens it. */
  async function newYearCopy() {
    if (state.dirty) {
      // The copy drops the upcoming events, so unsaved work on them would be lost with it.
      const save = await U.confirm({ title: "نسخة لعام جديد", text: "في المشروع الحالي تغييرات لم تُحفظ في ملف. احفظوه أولًا حتى لا تضيع، ثم تُنشأ نسخة العام الجديد.", yes: "حفظ المشروع الحالي", no: "إلغاء" });
      if (!save || !(await saveProject(false))) return false;
    }
    const copy = M.newYearCopy(state.project);
    const dropped = M.upcomingEvents(state.project).length;
    const text = "تُنشأ نسخة لعام " + copy.settings.year + " في ملف جديد: تبقى الإعدادات والشعارات والنصوص والبرامج والمزايا وجهات التواصل والفعاليات السابقة، وتُحذف الفعاليات القادمة (عددها " + dropped + "). ملف هذا العام لا يتغيّر.";
    if (!(await U.confirm({ title: "نسخة لعام جديد", text, yes: "اختيار اسم الملف" }))) return false;
    return saveTo(copy, { title: "نسخة لعام جديد", name: "", handle: null, saveAs: true, suggest: suggestedName(copy) });
  }

  /* ---------- backup ---------- */

  async function backupNow() {
    state.backupPending = false;
    await S.writeBackup({ project: state.project, name: state.fileName, savedAt: Date.now(), unsaved: state.dirty });
  }

  async function offerRestore(backup) {
    const text = "حُفظت تلقائيًا نسخة من «" + (backup.name || SAMPLE_NAME) + "» بتاريخ " + formatTime(backup.savedAt) + (backup.unsaved ? "، وفيها تغييرات لم تُحفظ في ملف." : ".");
    if (!(await U.confirm({ title: "متابعة العمل السابق؟", text, yes: "متابعة العمل السابق", no: "البدء من المثال" }))) return;
    try {
      loadProject(M.load(backup.project), { name: backup.name, handle: null, dirty: Boolean(backup.unsaved) });
      state.backupPending = false;
    } catch (error) {
      U.toast("تعذّرت استعادة النسخة الاحتياطية.", "error");
    }
  }

  /* ---------- export ---------- */

  /** Every check for one export: the data checks, and the overflow measured on its pages at real size. */
  function checkExport(view) {
    if (!els.measure) {
      els.measure = h("div", { class: "dal-doc measure-host", "aria-hidden": "true" });
      document.body.append(els.measure);
    }
    const result = R.build(state.project, { type: view.type, eventId: view.eventId, resolveUrl: displayUrl });
    els.measure.innerHTML = result.pages.map((page) => page.html).join("");
    const overflow = C.measure(els.measure);
    els.measure.replaceChildren();
    const items = C.run(state.project, view).concat(overflow);
    return { title: result.title, blocking: items.filter((item) => item.level === "block"), warnings: items.filter((item) => item.level !== "block") };
  }

  /** What to set in the browser's print dialog, as a sentence and a small drawing. */
  function printHint() {
    const row = (mark, text, english) => h("li", null, h("i", { class: "hint-mark " + mark }), h("span", null, text), h("span", { class: "hint-en", dir: "ltr" }, english));
    return h(
      "div",
      { class: "print-hint" },
      h("p", null, h("b", null, "في نافذة الطباعة التي ستفتح: "), "اختاروا الوجهة «حفظ بتنسيق PDF»، ثم افتحوا «إعدادات إضافية» وأوقفوا «الرؤوس والتذييلات» وفعّلوا «رسومات الخلفية»."),
      h("ul", { class: "hint-picture", "aria-hidden": "true" }, row("pick", "الوجهة: حفظ بتنسيق PDF", "Save as PDF"), row("off", "الرؤوس والتذييلات", "Headers and footers"), row("on", "رسومات الخلفية", "Background graphics"))
    );
  }

  /** Opens a tab and puts the caret in the field a check item is about. */
  function goToField(path) {
    const where = C.tabOf(path);
    const ev = where.eventIndex >= 0 ? state.project.events[where.eventIndex] : null;
    showTab(where.tab, ev ? ev.id : undefined);
    const find = (selector) => els.form.querySelector(selector);
    const inside = (holder) => (holder ? holder.querySelector("input:not([hidden]):not([type=file]), textarea, select") || holder.querySelector("button:not(:disabled)") : null);
    const target =
      find('[data-path="' + path + '"]') ||
      find('[data-path="' + path + '.start"]') ||
      inside(find('[data-field="' + path + '"]')) ||
      inside(find('[data-item="' + path + '"]')) ||
      inside(find('[data-list="' + path + '"]')) ||
      (path === "events" ? find('[data-action="add-upcoming"]') : null);
    if (!target) return false;
    for (let el = target.parentElement; el && el !== els.form; el = el.parentElement) {
      if (el.tagName === "DETAILS") el.open = true;
    }
    const holder = target.closest(".field, .item, .list") || target;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
    holder.classList.add("flash");
    setTimeout(() => holder.classList.remove("flash"), FLASH_MS);
    return true;
  }

  /**
   * «تصدير PDF»: asks for the type and the optional sponsor name, lists what the checks found and
   * opens the print view. Blocking items switch the print button off; warnings do not. Each item
   * is a link to its field.
   */
  async function exportPdf() {
    await document.fonts.ready;
    const view = currentView();
    const typeSelect = h(
      "select",
      { id: "export-type" },
      M.upcomingEvents(state.project).map((ev) => h("option", { value: "event:" + ev.id }, "مقترح فعالية: " + (ev.name || "فعالية بلا اسم"))),
      h("option", { value: "general" }, "المقترح العام")
    );
    typeSelect.value = view.type === "event" ? "event:" + view.eventId : "general";
    const prepared = h("input", { type: "text", id: "export-prepared" });
    prepared.value = state.project.export.preparedFor;
    const fileName = h("bdi", { class: "file-name" });
    const results = h("div", { id: "export-results", class: "check-results", "aria-live": "polite" });
    const chosen = () => (typeSelect.value === "general" ? { type: "general", eventId: "" } : { type: "event", eventId: typeSelect.value.slice(6) });
    let handle = null;
    let timer = 0;

    const refresh = () => {
      const report = checkExport(chosen());
      const link = (item) => h("li", null, h("button", { type: "button", class: "check-item", "data-code": item.code, "data-path": item.path, onclick: () => handle.close({ path: item.path }) }, item.text));
      const group = (level, title, items) => (items.length ? h("section", { class: "check-group " + level, "data-level": level }, h("h3", null, title), h("ul", null, items.map(link))) : null);
      const count = report.blocking.length + report.warnings.length;
      results.replaceChildren();
      U.append(results, [
        count ? null : h("p", { class: "check-clear" }, "لا ملاحظات. المقترح جاهز للتصدير."),
        group("block", "يجب إصلاحها قبل التصدير (" + report.blocking.length + ")", report.blocking),
        group("warn", "تنبيهات (" + report.warnings.length + ")، ويمكن التصدير معها", report.warnings),
        count ? h("p", { class: "field-hint" }, "اضغطوا أي ملاحظة للانتقال إلى حقلها.") : null,
      ]);
      // The year and the extension stay one left-to-right piece («… 2026.pdf»), as file lists show them.
      const cut = report.title.lastIndexOf(" ") + 1;
      const last = report.title.slice(cut);
      if (/^[\x21-\x7E]+$/.test(last)) fileName.replaceChildren(report.title.slice(0, cut), h("bdi", { dir: "ltr" }, last + ".pdf"));
      else fileName.textContent = report.title + ".pdf";
      handle.setDisabled("print", report.blocking.length > 0);
    };
    typeSelect.addEventListener("change", () => {
      state.view = chosen();
      refreshPreview();
      refresh();
    });
    prepared.addEventListener("input", () => {
      edit(["export", "preparedFor"], prepared.value);
      clearTimeout(timer);
      timer = setTimeout(refresh, CHECK_DELAY_MS);
    });

    const answer = await U.dialog({
      title: "تصدير PDF",
      wide: true,
      body: [
        h(
          "div",
          { class: "grid" },
          h("div", { class: "field" }, h("label", { class: "field-label", for: "export-type" }, "نوع المقترح"), typeSelect, h("div", { class: "field-hint" }, "المقترح العام بلا مبالغ، ولكل فعالية قادمة مقترحها.")),
          h("div", { class: "field" }, h("label", { class: "field-label", for: "export-prepared" }, "مقدّم إلى (اختياري)"), prepared, h("div", { class: "field-hint" }, "اسم الجهة يظهر على الغلاف. اتركوه فارغًا لإخفاء السطر."))
        ),
        h("p", { class: "file-line" }, "اسم الملف المقترح: ", fileName),
        results,
        printHint(),
      ],
      actions: [
        { label: "طباعة / حفظ PDF", value: "print", primary: true },
        { label: "إغلاق", value: false },
      ],
      onOpen: (opened) => {
        handle = opened;
        refresh();
      },
    });
    clearTimeout(timer);
    renderForm();
    if (answer === "print") openPrintView(chosen());
    else if (answer && answer.path) goToField(answer.path);
  }

  /**
   * Opens the clean print view in a new window. That window asks for the project with a message
   * and gets it back the same way, which works between file:// pages with no browser flags.
   */
  function openPrintView(view) {
    if (state.project.export.type !== view.type || state.project.export.eventId !== view.eventId) {
      change("export-choice", (project) => {
        project.export.type = view.type;
        project.export.eventId = view.eventId;
      });
    }
    const win = global.open(PRINT_VIEW, "_blank");
    if (!win) {
      U.alert("تعذّر فتح نافذة التصدير", "منع المتصفح فتح النافذة. اسمحوا بالنوافذ المنبثقة لهذه الصفحة ثم اضغطوا «تصدير PDF» من جديد.");
      return;
    }
    printJobs.forEach((message, other) => {
      if (other.closed) printJobs.delete(other);
    });
    printJobs.set(win, { type: "dal-print-project", project: M.clone(state.project), options: { type: view.type, eventId: view.eventId, preparedFor: state.project.export.preparedFor, print: config.autoPrint } });
  }

  /** A print window says it is ready: it gets the project that was current when it was opened. */
  function onMessage(event) {
    const message = printJobs.get(event.source);
    if (!message || !event.data || event.data.type !== "dal-print-ready") return;
    event.source.postMessage(message, global.location.protocol === "file:" ? "*" : global.location.origin);
  }

  /* ---------- start ---------- */

  function onKeyDown(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const dialogOpen = document.querySelector("dialog[open]") !== null;
    if (event.code === "KeyS") {
      event.preventDefault();
      if (!dialogOpen) saveProject(false);
    } else if (event.code === "KeyZ") {
      const active = document.activeElement;
      const typingHere = active && active.dataset && active.dataset.path && state.undo.key === "field:" + active.dataset.path && active.matches("input[type=text], textarea");
      // In a dialog, and in the field being typed in, Ctrl+Z stays the browser's own text undo.
      if (dialogOpen || typingHere) return;
      event.preventDefault();
      undo();
    }
  }

  const ACTIONS = {
    open: openProject,
    save: () => saveProject(false),
    "save-as": () => saveProject(true),
    "new-year": newYearCopy,
    undo,
    guide: () => U.dialog({ title: "دليل سريع", wide: true, body: T.guide(), actions: [{ label: "فهمت", value: true, primary: true }] }),
    export: exportPdf,
  };

  async function start() {
    ["file-name", "file-state", "undo-button", "tabs", "form", "view-select", "page-label", "preview-area", "preview-stage", "preview-doc", "thumbs", "open-input"].forEach((id) => {
      els[id.replace(/-(\w)/g, (match, letter) => letter.toUpperCase())] = document.getElementById(id);
    });
    document.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => ACTIONS[button.dataset.action]()));
    els.viewSelect.addEventListener("change", () => {
      const value = els.viewSelect.value;
      state.view = value === "general" ? { type: "general", eventId: "" } : { type: "event", eventId: value.slice(6) };
      refreshPreview();
      renderForm();
    });
    els.form.addEventListener("focusout", () => (state.undo.key = null));
    document.addEventListener("keydown", onKeyDown);
    global.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && state.backupPending) backupNow();
    });
    global.addEventListener("pagehide", () => {
      if (state.backupPending) backupNow();
    });
    setInterval(() => {
      if (state.backupPending) backupNow();
    }, BACKUP_EVERY_MS);
    new ResizeObserver(fitPreview).observe(els.previewArea);

    loadProject(M.load(global.DAL_PROJECT_FILE), { name: "", handle: null, dirty: false });
    fitPreview();
    // Frame shapes depend on text metrics, so the crop boxes are drawn again once the fonts are in.
    document.fonts.ready.then(() => {
      refreshPreview();
      if (!state.dialog) renderForm();
    });
    const backup = await S.readBackup();
    Dal.editor.ready = true;
    if (backup && backup.project) offerRestore(backup);
  }

  Dal.editor = {
    ready: false,
    config,
    state,
    change,
    edit,
    confirmSample,
    undo,
    rerender,
    currentView,
    displayUrl,
    frameAspect,
    refreshPreview,
    showTab,
    selectEvent,
    addEvent,
    addPastEvent,
    loadProject,
    saveProject,
    newYearCopy,
    exportPdf,
    checkExport,
    goToField,
    backupNow,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(window);
