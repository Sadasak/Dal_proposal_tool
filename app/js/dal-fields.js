/*
 * Dal.fields: the form controls of the editor.
 * Every control is bound to a path in the project (a list of keys) and reports edits through
 * Dal.editor, which owns the project, the undo step and the preview.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const F = Dal.format;
  const M = Dal.model;
  const P = Dal.photo;
  const U = Dal.ui;
  const h = U.h;

  const SAMPLE_TITLE = "محتوى من المثال. تختفي العلامة عند تعديل الحقل، أو اضغطوها إن كان المحتوى صحيحًا كما هو.";
  const HIJRI_EMPTY = "يُحسب بعد اختيار التاريخ";
  const CROP_HINT = "اسحبوا الصورة داخل الإطار لضبط موضعها، أو حرّكوها بأسهم لوحة المفاتيح.";
  const CROP_KEY_STEP = 0.05;
  /** Arrow keys move the frame over the photo: [x, y] steps. */
  const CROP_KEYS = { ArrowLeft: [-CROP_KEY_STEP, 0], ArrowRight: [CROP_KEY_STEP, 0], ArrowUp: [0, -CROP_KEY_STEP], ArrowDown: [0, CROP_KEY_STEP] };
  const MAX_AMOUNT_DIGITS = 7;
  const IMPORT_ERRORS = {
    unsupported: "هذا الملف ليس صورة JPEG أو PNG أو HEIC.",
    "too-large": "الصورة أكبر من أن تُفتح. حوّلوها إلى JPEG ثم أعيدوا المحاولة.",
    "heic-unavailable": "تعذّر تشغيل قارئ صور HEIC. حوّلوا الصورة إلى JPEG ثم أعيدوا المحاولة.",
    "decode-failed": "تعذّر فتح هذه الصورة. احفظوها بصيغة JPEG ثم أعيدوا المحاولة.",
  };
  const LOGO_ERRORS = { unsupported: "اختاروا ملف SVG أو PNG.", "too-large": "ملف الشعار كبير جدًا (الحد 1.5 ميغابايت)." };

  let serial = 0;
  const newId = () => {
    serial += 1;
    return "f" + serial;
  };
  const editor = () => Dal.editor;
  const keyOf = (path) => path.join(".");
  const last = (path) => path[path.length - 1];
  const getAt = (root, path) => path.reduce((node, key) => (node == null ? undefined : node[key]), root);
  const valueAt = (path) => getAt(editor().state.project, path);
  const ownerAt = (path) => getAt(editor().state.project, path.slice(0, -1));

  /* ---------- shared parts ---------- */

  /** The «مثال» tag of a field that still holds sample content. A click confirms the content as it is. */
  function sampleTag(path) {
    if (!M.isSample(ownerAt(path), last(path))) return null;
    const tag = h("button", { type: "button", class: "sample-tag", title: SAMPLE_TITLE }, "مثال");
    tag.addEventListener("click", () => {
      editor().confirmSample(path);
      tag.remove();
    });
    return tag;
  }

  function dropTag(field) {
    const tag = field.querySelector(":scope > .field-head .sample-tag");
    if (tag) tag.remove();
  }

  /** Label, «مثال» tag, the control and its one-line hint. */
  function wrap(options, control, labelFor, extra) {
    return h(
      "div",
      { class: "field" + (options.wide ? " wide" : ""), "data-field": keyOf(options.path) },
      h(
        "div",
        { class: "field-head" },
        h("label", { class: "field-label", for: labelFor }, options.label, options.required ? h("span", { class: "required", title: "حقل مطلوب" }, " *") : null),
        sampleTag(options.path),
        extra
      ),
      control,
      options.hint ? h("div", { class: "field-hint" }, options.hint) : null
    );
  }

  /** Arabic-Indic digits become Western digits as they are typed; the caret stays where it was. */
  function westernize(el) {
    const western = F.toWesternDigits(el.value);
    if (western === el.value) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    el.value = western;
    if (start != null) el.setSelectionRange(start, end);
  }

  /* ---------- simple fields ---------- */

  /**
   * One line of text, or several with multiline.
   * options: { path, label, hint, limit, multiline, rows, ltr, number, placeholder, required, wide, onInput }
   * number marks a field that holds a count such as 120+ (free text, shown left to right).
   */
  function text(options) {
    const el = options.multiline ? h("textarea", { id: newId(), rows: options.rows || 3 }) : h("input", { id: newId(), type: "text" });
    const stored = valueAt(options.path);
    el.value = stored == null ? "" : String(stored);
    el.dataset.path = keyOf(options.path);
    if (options.limit) el.maxLength = options.limit;
    if (options.ltr || options.number) el.dir = "ltr";
    if (options.number) el.dataset.number = "";
    if (options.placeholder) el.placeholder = options.placeholder;
    const counter = options.limit ? h("span", { class: "counter" }) : null;
    const count = () => {
      if (!counter) return;
      counter.textContent = el.value.length + " / " + options.limit;
      counter.classList.toggle("over", el.value.length > options.limit);
    };
    count();
    const field = wrap(options, el, el.id, counter);
    el.addEventListener("input", () => {
      westernize(el);
      count();
      dropTag(field);
      editor().edit(options.path, el.value);
      if (options.onInput) options.onInput(el.value);
    });
    return field;
  }

  /** An amount in JOD: digits only, stored as a number, or null when empty. */
  function amount(options) {
    const el = h("input", { id: newId(), type: "text", inputmode: "numeric", dir: "ltr" });
    const stored = valueAt(options.path);
    el.value = stored == null ? "" : String(stored);
    el.dataset.path = keyOf(options.path);
    el.dataset.number = "";
    const field = wrap(options, h("div", { class: "with-unit" }, el, h("span", { class: "unit" }, "دينار")), el.id);
    el.addEventListener("input", () => {
      const digits = F.toWesternDigits(el.value).replace(/\D/g, "").slice(0, MAX_AMOUNT_DIGITS);
      if (digits !== el.value) el.value = digits;
      dropTag(field);
      editor().edit(options.path, digits === "" ? null : Number(digits));
      if (options.onInput) options.onInput();
    });
    return field;
  }

  /** options.options: [[value, label], ...]. options.apply(project, value) replaces the plain assignment. */
  function select(options) {
    const current = valueAt(options.path);
    const el = h("select", { id: newId() }, options.options.map(([value, label]) => h("option", { value, selected: value === current }, label)));
    el.dataset.path = keyOf(options.path);
    el.addEventListener("change", () => {
      editor().change(
        "select:" + newId(),
        (project) => {
          if (options.apply) options.apply(project, el.value);
          else getAt(project, options.path.slice(0, -1))[last(options.path)] = el.value;
        },
        { rebuild: options.rebuild }
      );
    });
    return wrap(options, el, el.id);
  }

  /** A checkbox bound to a boolean. */
  function toggle(options) {
    const box = h("input", { id: newId(), type: "checkbox", checked: Boolean(valueAt(options.path)) });
    box.dataset.path = keyOf(options.path);
    box.addEventListener("change", () => {
      editor().change("toggle:" + newId(), (project) => (getAt(project, options.path.slice(0, -1))[last(options.path)] = box.checked), { rebuild: options.rebuild });
    });
    return h(
      "div",
      { class: "field toggle-field" + (options.wide ? " wide" : ""), "data-field": keyOf(options.path) },
      h("label", { class: "toggle" }, box, h("span", null, options.label)),
      options.hint ? h("div", { class: "field-hint" }, options.hint) : null
    );
  }

  /**
   * A date value { start, end, hijri }: one day, or a range with options.range.
   * The Hijri box is an optional correction; its placeholder shows the computed Hijri date.
   */
  function date(options) {
    const value = valueAt(options.path) || { start: "", end: "", hijri: "" };
    const path = keyOf(options.path);
    const start = h("input", { type: "date", id: newId(), "data-path": path + ".start" });
    const end = options.range ? h("input", { type: "date", "data-path": path + ".end" }) : null;
    const hijri = h("input", { type: "text", class: "hijri", title: "اتركوه فارغًا ليُحسب تلقائيًا", "data-path": path + ".hijri" });
    start.value = value.start;
    if (end) end.value = value.end;
    hijri.value = value.hijri;
    const computed = (v) => F.hijri({ start: v.start, end: v.end }) || HIJRI_EMPTY;
    hijri.placeholder = computed(value);
    const control = h(
      "div",
      { class: "date-control" },
      h("div", { class: "date-row" }, end ? h("span", { class: "date-word" }, "من") : null, start, end ? [h("span", { class: "date-word" }, "إلى"), end] : null),
      h("div", { class: "date-row" }, h("span", { class: "date-word" }, "الهجري"), hijri)
    );
    const field = wrap(options, control, start.id);
    const update = () => {
      westernize(hijri);
      const next = { start: start.value, end: end ? end.value : "", hijri: hijri.value.trim() };
      hijri.placeholder = computed(next);
      dropTag(field);
      editor().edit(options.path, next);
      if (options.onInput) options.onInput(next);
    };
    [start, end, hijri].forEach((el) => el && el.addEventListener("input", update));
    return field;
  }

  /** A month, stored as "YYYY-MM". */
  function month(options) {
    const el = h("input", { id: newId(), type: "month", "data-path": keyOf(options.path) });
    el.value = valueAt(options.path) || "";
    const field = wrap(options, el, el.id);
    el.addEventListener("input", () => {
      dropTag(field);
      editor().edit(options.path, el.value);
    });
    return field;
  }

  /* ---------- photos and logos ---------- */

  /**
   * A photo with its crop. options: { path, label, hint, frameKey, aspect, rebuild }
   * frameKey names the frame on the page (its data-photo), so the crop box takes that frame's
   * shape; aspect (width / height) is used while the frame is not on any page.
   */
  function photo(options) {
    const path = keyOf(options.path);
    const field = h("div", { class: "field wide photo-field", "data-field": path });
    const status = h("div", { class: "photo-status", role: "status" });
    const input = h("input", { type: "file", accept: Dal.importer.PHOTO_ACCEPT, hidden: true, "data-photo-input": path });
    let busy = false;
    let applyCrop = null;

    function cropBox(value) {
      const aspect = editor().frameAspect(options.frameKey) || options.aspect || 1.5;
      const img = h("img", { src: editor().displayUrl(value.src), alt: "", draggable: "false" });
      img.style.cssText = P.cropStyle(value.crop);
      const frame = h("div", { class: "crop-frame", style: "aspect-ratio:" + aspect.toFixed(4), tabindex: "0", role: "group", "aria-label": options.label + ": " + CROP_HINT, "data-crop-frame": path }, img);
      let drag = null;
      applyCrop = (crop) => {
        const next = P.cleanCrop(crop);
        img.style.cssText = P.cropStyle(next);
        editor().change("crop:" + path, (project) => {
          const target = getAt(project, options.path);
          if (target) target.crop = next;
        });
        return next;
      };
      frame.addEventListener("pointerdown", (event) => {
        if (!img.naturalWidth) return;
        frame.setPointerCapture(event.pointerId);
        drag = { x: event.clientX, y: event.clientY, crop: P.cleanCrop(valueAt(options.path).crop) };
        event.preventDefault();
      });
      frame.addEventListener("pointermove", (event) => {
        if (!drag) return;
        const box = frame.getBoundingClientRect();
        const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight) * drag.crop.zoom;
        const spareX = img.naturalWidth * scale - box.width;
        const spareY = img.naturalHeight * scale - box.height;
        applyCrop({
          x: spareX > 1 ? drag.crop.x - (event.clientX - drag.x) / spareX : drag.crop.x,
          y: spareY > 1 ? drag.crop.y - (event.clientY - drag.y) / spareY : drag.crop.y,
          zoom: drag.crop.zoom,
        });
      });
      const stop = () => {
        drag = null;
      };
      frame.addEventListener("pointerup", stop);
      frame.addEventListener("pointercancel", stop);
      frame.addEventListener("keydown", (event) => {
        const move = CROP_KEYS[event.key];
        if (!move) return;
        event.preventDefault();
        const current = P.cleanCrop(valueAt(options.path).crop);
        applyCrop({ x: current.x + move[0], y: current.y + move[1], zoom: current.zoom });
      });
      return frame;
    }

    function zoomControl(value) {
      const shown = h("output", { class: "zoom-value", dir: "ltr" }, P.cleanCrop(value.crop).zoom.toFixed(2) + "×");
      const range = h("input", { type: "range", min: "1", max: String(P.MAX_ZOOM), step: "0.01", "data-zoom": path });
      range.value = String(P.cleanCrop(value.crop).zoom);
      range.addEventListener("input", () => {
        const current = P.cleanCrop(valueAt(options.path).crop);
        const next = applyCrop({ x: current.x, y: current.y, zoom: Number(range.value) });
        shown.textContent = next.zoom.toFixed(2) + "×";
      });
      return h("label", { class: "zoom" }, "تكبير", range, shown);
    }

    function setPhoto(value) {
      editor().change(
        "photo:" + newId(),
        (project) => {
          const owner = getAt(project, options.path.slice(0, -1));
          owner[last(options.path)] = value;
          M.clearSample(owner, last(options.path));
        },
        { rebuild: options.rebuild }
      );
    }

    async function take(file) {
      if (!file || busy) return;
      busy = true;
      status.textContent = "";
      draw();
      try {
        const result = await Dal.importer.importPhoto(file);
        Dal.fields.lastImport = { path, kind: result.kind, width: result.width, height: result.height, sourceWidth: result.sourceWidth, sourceHeight: result.sourceHeight, ms: result.ms };
        setPhoto({ src: result.src, crop: { x: 0.5, y: 0.5, zoom: 1 } });
        status.className = "photo-status ok";
        status.textContent = "أُضيفت الصورة بحجم " + result.width + " × " + result.height + " بكسل، بلا بيانات الموقع أو الكاميرا.";
      } catch (error) {
        Dal.fields.lastImport = { path, error: error.code || "decode-failed" };
        status.className = "photo-status error";
        status.textContent = IMPORT_ERRORS[error.code] || IMPORT_ERRORS["decode-failed"];
      }
      busy = false;
      input.value = "";
      draw();
    }

    function draw() {
      const value = valueAt(options.path);
      let stage;
      if (busy) stage = h("div", { class: "photo-empty busy" }, h("div", { class: "progress" }, h("i")), h("span", null, "جارٍ تجهيز الصورة…"));
      else if (value) stage = cropBox(value);
      else stage = h("div", { class: "photo-empty" }, "لا توجد صورة بعد");
      field.replaceChildren(
        h("div", { class: "field-head" }, h("span", { class: "field-label" }, options.label), sampleTag(options.path)),
        stage,
        h(
          "div",
          { class: "photo-actions" },
          h("button", { type: "button", class: "btn small", disabled: busy, onclick: () => input.click() }, value ? "تغيير الصورة" : "اختيار صورة"),
          value && !busy ? h("button", { type: "button", class: "btn small ghost", "data-remove-photo": path, onclick: () => (setPhoto(null), draw()) }, "حذف الصورة") : null,
          value && !busy ? zoomControl(value) : null
        ),
        input,
        status,
        h("div", { class: "field-hint" }, options.hint, value && !busy ? " " + CROP_HINT : "")
      );
    }

    input.addEventListener("change", () => take(input.files[0]));
    draw();
    return field;
  }

  /**
   * A logo kept as it is (SVG or PNG). options: { path, label, hint, dark, fallback, accept }
   * fallback is the bundled file shown while the field is empty.
   */
  function logo(options) {
    const path = keyOf(options.path);
    const field = h("div", { class: "field logo-field", "data-field": path });
    const status = h("div", { class: "photo-status error", role: "status" });
    const input = h("input", { type: "file", accept: options.accept || ".svg,.png,image/svg+xml,image/png", hidden: true, "data-logo-input": path });
    const setLogo = (url) => {
      editor().change("logo:" + newId(), (project) => {
        const owner = getAt(project, options.path.slice(0, -1));
        owner[last(options.path)] = url;
        M.clearSample(owner, last(options.path));
      });
      draw();
    };
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      status.textContent = "";
      try {
        setLogo(await Dal.importer.readLogo(file));
      } catch (error) {
        status.textContent = LOGO_ERRORS[error.code] || LOGO_ERRORS.unsupported;
      }
    });
    function draw() {
      const value = valueAt(options.path);
      const shown = value ? editor().displayUrl(value) : options.fallback;
      field.replaceChildren(
        h("div", { class: "field-head" }, h("span", { class: "field-label" }, options.label), sampleTag(options.path)),
        h("div", { class: "logo-swatch" + (options.dark ? " dark" : "") }, shown ? h("img", { src: shown, alt: "" }) : h("span", null, "لا يوجد شعار")),
        h(
          "div",
          { class: "photo-actions" },
          h("button", { type: "button", class: "btn small", onclick: () => input.click() }, value ? "تغيير" : "اختيار ملف"),
          value ? h("button", { type: "button", class: "btn small ghost", onclick: () => setLogo("") }, options.fallback ? "استعادة الأصلي" : "حذف") : null
        ),
        input,
        status,
        options.hint ? h("div", { class: "field-hint" }, options.hint) : null
      );
    }
    draw();
    return field;
  }

  /* ---------- lists ---------- */

  /**
   * A list with add, delete (after a confirmation) and move up/down.
   * options: { path, title, hint, footnote, min, max, itemName, addLabel, blank(), itemLabel(item, index),
   *            fields(itemPath, item, index), onRemove(item, project) }
   * hint is shown above the items and footnote below them.
   */
  function list(options) {
    const items = valueAt(options.path) || [];
    const min = options.min || 0;
    const max = options.max == null ? Infinity : options.max;
    const itemName = options.itemName || "البند";
    const act = (mutate) => editor().change("list:" + newId(), (project) => mutate(getAt(project, options.path), project), { rebuild: true });
    const move = (from, to) => act((array) => array.splice(to, 0, array.splice(from, 1)[0]));
    const rows = items.map((item, index) => {
      const name = itemName + " " + (index + 1);
      const label = options.itemLabel ? options.itemLabel(item, index) : "";
      const remove = async () => {
        const sure = await U.confirm({ title: "حذف " + name, text: "هل تريدون حذف " + (label ? "«" + label + "»" : name) + "؟ يمكن التراجع بعدها بـ Ctrl+Z أو ⌘+Z.", yes: "حذف", danger: true });
        if (!sure) return;
        act((array, project) => {
          const removed = array.splice(index, 1)[0];
          if (options.onRemove) options.onRemove(removed, project);
        });
      };
      return h(
        "div",
        { class: "item", "data-item": keyOf(options.path.concat(index)) },
        h(
          "div",
          { class: "item-head" },
          h("span", { class: "item-title" }, name, label ? h("span", { class: "item-sub" }, label) : null),
          h("button", { type: "button", class: "icon-btn", title: "نقل لأعلى", "aria-label": "نقل لأعلى", "data-move": "up", disabled: index === 0, onclick: () => move(index, index - 1) }, "↑"),
          h("button", { type: "button", class: "icon-btn", title: "نقل لأسفل", "aria-label": "نقل لأسفل", "data-move": "down", disabled: index === items.length - 1, onclick: () => move(index, index + 1) }, "↓"),
          h("button", { type: "button", class: "icon-btn danger", title: items.length <= min ? "أقل عدد مسموح: " + min : "حذف", "data-remove": "", disabled: items.length <= min, onclick: remove }, "حذف")
        ),
        h("div", { class: "item-body" }, options.fields(options.path.concat(index), item, index))
      );
    });
    return h(
      "section",
      { class: "list", "data-list": keyOf(options.path) },
      h("div", { class: "list-head" }, h("h3", null, options.title), h("span", { class: "list-count", dir: "ltr" }, items.length + (max === Infinity ? "" : " / " + max))),
      options.hint ? h("div", { class: "field-hint" }, options.hint) : null,
      rows,
      options.footnote ? h("div", { class: "field-hint footnote" }, options.footnote) : null,
      h("button", { type: "button", class: "btn small add", "data-add": keyOf(options.path), disabled: items.length >= max, onclick: () => act((array) => array.push(options.blank())) }, "+ " + (options.addLabel || "إضافة"))
    );
  }

  /** The shared perks as ticks on one role. */
  function perkTicks(rolePath) {
    const role = valueAt(rolePath);
    const perks = editor().state.project.perks.filter((perk) => perk.text);
    const boxes = perks.map((perk) => {
      const box = h("input", { type: "checkbox", checked: role.perks.includes(perk.id), "data-perk": perk.id });
      box.addEventListener("change", () => {
        editor().change("perk:" + newId(), (project) => {
          const target = getAt(project, rolePath);
          target.perks = box.checked ? target.perks.concat(perk.id) : target.perks.filter((id) => id !== perk.id);
        });
      });
      return h("label", { class: "tick" }, box, h("span", null, perk.text));
    });
    return h(
      "div",
      { class: "field wide", "data-field": keyOf(rolePath.concat("perks")) },
      h("div", { class: "field-head" }, h("span", { class: "field-label" }, "المزايا")),
      perks.length ? h("div", { class: "ticks" }, boxes) : null,
      h("div", { class: "field-hint" }, perks.length ? "الميزة المعلَّمة في كل الأدوار تظهر مرة واحدة تحت «يحصل كل راعٍ على»." : "أضيفوا المزايا أولًا من تبويب «المزايا».")
    );
  }

  /** A titled group of fields laid out in two columns. */
  function section(title, ...children) {
    return h("section", { class: "group" }, title ? h("h2", null, title) : null, h("div", { class: "grid" }, children));
  }

  function note(textContent, kind) {
    return h("p", { class: "note" + (kind ? " " + kind : "") }, textContent);
  }

  Dal.fields = { getAt, text, amount, select, toggle, date, month, photo, logo, list, perkTicks, section, note, lastImport: null };
})(typeof window !== "undefined" ? window : globalThis);
