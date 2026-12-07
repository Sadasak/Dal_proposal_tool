/*
 * Dal.tabs: what each tab of the editor shows. A tab is a function that returns form nodes built
 * with Dal.fields. The parts of an event are shared: a page tab shows the part of the previewed
 * event that appears on its page, and «الفعاليات» shows every part of the selected event.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const F = Dal.format;
  const M = Dal.model;
  const U = Dal.ui;
  const X = Dal.fields;
  const h = U.h;
  const LIMITS = M.LIMITS;

  /** Frame shapes of the design (width / height), used while a frame is not on any page. */
  const ASPECT = { cover: 210 / 192, about: 178 / 110, wide: 178 / 86, program: 5 / 4, journey: 92 / 67 };
  const LOGO_FOLDER = "assets/logos/";
  const MAX_SPONSORS = 8;
  const MAX_PERKS = 20;
  const NO_NAME = "فعالية بلا اسم";
  const RANGE_HINT = "يوم واحد، أو من يوم إلى يوم.";

  const editor = () => Dal.editor;
  const project = () => Dal.editor.state.project;

  function jump(label, tab, eventId) {
    return h("button", { type: "button", class: "btn small ghost", "data-jump": tab, onclick: () => editor().showTab(tab, eventId) }, label);
  }

  const jumps = (...buttons) => h("div", { class: "jumps" }, buttons);
  const divider = (title) => h("h2", { class: "divider" }, title);

  /** For an event's name field: keeps its button in «الفعاليات» in step with the name being typed. */
  function renameChip(id) {
    return (name) => {
      const label = document.querySelector('#form [data-event-chip="' + id + '"] .chip-name');
      if (label) label.textContent = name || NO_NAME;
    };
  }

  /** The upcoming event the preview shows, as { index, event }, or null in the general proposal. */
  function viewedEvent() {
    const view = editor().currentView();
    const index = view.type === "event" ? project().events.findIndex((ev) => ev.id === view.eventId) : -1;
    return index < 0 ? null : { index, event: project().events[index] };
  }

  /* ---------- parts of an event ---------- */

  function statusField(index) {
    return X.select({
      path: ["events", index, "status"],
      label: "الحالة",
      hint: "للفعالية القادمة مقترح خاص، والمنتهية تظهر في «مسيرتنا».",
      options: [["upcoming", "قادمة"], ["done", "منتهية"]],
      rebuild: true,
      apply: (p, value) => M.setEventStatus(p.events[index], value),
    });
  }

  function eventIdentity(index) {
    const base = ["events", index];
    return X.section(
      "الفعالية",
      X.text({ path: base.concat("name"), label: "اسم الفعالية", hint: "يظهر على الغلاف وفي عناوين الصفحات.", limit: LIMITS.eventName, required: true, onInput: renameChip(project().events[index].id) }),
      statusField(index),
      X.date({ path: base.concat("date"), label: "تاريخ الفعالية", hint: RANGE_HINT, range: true, required: true, wide: true })
    );
  }

  function eventCover(index) {
    const base = ["events", index];
    return [
      X.section("الفعالية على الغلاف", X.text({ path: base.concat("tagline"), label: "عبارة الغلاف", hint: "سطر واحد تحت اسم الفعالية على الغلاف.", limit: LIMITS.tagline, wide: true, required: true })),
      X.list({
        path: base.concat("phases"),
        title: "مواعيد الغلاف",
        hint: "بطاقات التاريخ على الغلاف، حتى 3. إن تُركت فارغة يُستخدم أول بند في البرنامج.",
        max: LIMITS.phases[1],
        itemName: "الموعد",
        addLabel: "إضافة موعد",
        blank: M.blank.phase,
        itemLabel: (item) => item.label,
        fields: (path) => [
          X.text({ path: path.concat("label"), label: "التسمية", hint: "مثل «اختبارات الحفظ»." }),
          X.date({ path: path.concat("date"), label: "التاريخ", hint: RANGE_HINT, range: true }),
        ],
      }),
    ];
  }

  function eventPage(index) {
    const base = ["events", index];
    const id = project().events[index].id;
    return [
      X.section(
        "صفحة «عن الفعالية»",
        X.text({ path: base.concat("lead"), label: "العبارة التعريفية (اختياري)", hint: "سطر قصير تحت اسم الفعالية في صفحتها.", wide: true }),
        X.text({ path: base.concat("description"), label: "وصف الفعالية", hint: "فقرة قصيرة عمّا سيحدث في الفعالية.", limit: LIMITS.description, multiline: true, wide: true, required: true }),
        X.text({ path: base.concat("place"), label: "المكان", hint: "أين تُقام الفعالية.", required: true }),
        X.text({ path: base.concat("audience"), label: "الفئة المستهدفة", hint: "لمن هذه الفعالية.", required: true }),
        X.text({ path: base.concat("expectedAttendance"), label: "الحضور المتوقع", hint: "مثل 200+. يظهر بعنوان «حضور متوقع».", number: true, limit: LIMITS.numberValue, required: true }),
        X.photo({ path: base.concat("photo"), label: "صورة الفعالية", hint: "صورة واسعة من فعالية مشابهة أو من التحضيرات.", frameKey: "events." + id + ".photo", aspect: ASPECT.wide })
      ),
      X.list({
        path: base.concat("programme"),
        title: "البرنامج",
        hint: "من بند إلى 8 بنود. البند الواحد يظهر بطاقة تاريخ واحدة.",
        min: LIMITS.programme[0],
        max: LIMITS.programme[1],
        itemName: "البند",
        addLabel: "إضافة بند",
        blank: M.blank.programmeItem,
        itemLabel: (item) => item.title,
        fields: (path) => [
          X.text({ path: path.concat("title"), label: "العنوان", hint: "ما الذي يحدث في هذا الموعد." }),
          X.text({ path: path.concat("note"), label: "ملاحظة (اختياري)", hint: "سطر صغير تحت العنوان." }),
          X.date({ path: path.concat("date"), label: "التاريخ", hint: RANGE_HINT, range: true, wide: true }),
        ],
      }),
      X.list({
        path: base.concat("highlights"),
        title: "أبرز اللحظات",
        hint: "حتى 3 بطاقات داكنة أسفل الصفحة. تختفي إن لم تُضف.",
        max: LIMITS.highlights[1],
        itemName: "اللحظة",
        addLabel: "إضافة لحظة",
        blank: M.blank.highlight,
        itemLabel: (item) => item.title,
        fields: (path) => [
          X.text({ path: path.concat("title"), label: "العنوان", hint: "كلمتان أو ثلاث." }),
          X.text({ path: path.concat("text"), label: "الوصف", hint: "سطر أو سطران.", multiline: true, rows: 2 }),
        ],
      }),
    ];
  }

  function eventSupport(index) {
    const base = ["events", index];
    const totals = h("div", { class: "computed", "data-computed": "totals" });
    const number = (value) => h("b", { dir: "ltr" }, F.groupThousands(value) || "0");
    const showTotals = () => {
      const ev = project().events[index];
      const cash = M.cashTotal(ev);
      const budget = M.budgetTotal(ev);
      const mismatch = ev.budget.length > 0 && budget !== cash;
      totals.replaceChildren(
        h("div", null, "إجمالي الدعم النقدي المطلوب: ", number(cash), " دينار (مجموع الأدوار النقدية، المحجوز منها أيضًا)"),
        ev.budget.length ? h("div", { class: mismatch ? "warn" : "" }, "مجموع بنود «أين يذهب الدعم»: ", number(budget), " دينار", mismatch ? "، ولا يساوي الإجمالي النقدي." : ".") : ""
      );
    };
    showTotals();
    return [
      X.list({
        path: base.concat("roles"),
        title: "أدوار الرعاية",
        hint: "من دور إلى 6. كل دور بطاقة في صفحة «كيف تدعم الفعالية؟».",
        min: LIMITS.roles[0],
        max: LIMITS.roles[1],
        itemName: "الدور",
        addLabel: "إضافة دور",
        blank: M.blank.role,
        itemLabel: (item) => item.name,
        fields: (path) => [
          X.text({ path: path.concat("name"), label: "اسم الدور", hint: "مثل «راعي الجوائز»." }),
          X.select({ path: path.concat("kind"), label: "نوع الدعم", hint: "نقدي بمبلغ، أو عيني بمواد وخدمات.", options: [["cash", "دعم نقدي"], ["inkind", "رعاية عينية"]], rebuild: true }),
          X.amount({ path: path.concat("amount"), label: "المبلغ", hint: "بالدينار. اختياري للرعاية العينية.", onInput: showTotals }),
          X.select({ path: path.concat("status"), label: "التوفّر", hint: "الدور المحجوز يظهر باهتًا وعليه «محجوز».", options: [["available", "متاح"], ["taken", "محجوز"]] }),
          X.text({ path: path.concat("covers"), label: "ماذا يغطي", hint: "جملة واحدة عمّا يموّله هذا الدور.", wide: true }),
          X.perkTicks(path),
        ],
      }),
      X.list({
        path: base.concat("budget"),
        title: "أين يذهب الدعم",
        hint: "حتى 8 بنود، ومجموعها يساوي الإجمالي النقدي. يختفي الشريط إن لم تُضف بنودًا.",
        max: LIMITS.budget[1],
        itemName: "البند",
        addLabel: "إضافة بند",
        blank: M.blank.budgetItem,
        itemLabel: (item) => item.item,
        fields: (path) => [
          X.text({ path: path.concat("item"), label: "البند", hint: "مثل «جوائز المراكز الأولى»." }),
          X.amount({ path: path.concat("amount"), label: "المبلغ", hint: "بالدينار.", onInput: showTotals }),
        ],
      }),
      totals,
    ];
  }

  /** The «إظهار في مسيرتنا» tick: needs a complete event, and at most 4 events can be ticked. */
  function journeyTick(index) {
    const id = project().events[index].id;
    const box = h("input", { type: "checkbox", checked: project().events[index].after.showInJourney, "data-journey-tick": id });
    box.addEventListener("change", () => {
      const ev = project().events[index];
      if (box.checked && !M.journeyReady(ev)) {
        box.checked = false;
        U.alert("الفعالية غير مكتملة", "لإظهار الفعالية في «مسيرتنا» أكملوا أولًا التاريخ وسطر النتيجة والصورة.");
        return;
      }
      if (box.checked && M.journeyTicked(project()) >= M.MAX_JOURNEY_EVENTS) {
        box.checked = false;
        U.alert("الصفحة ممتلئة", "تعرض «مسيرتنا» 4 فعاليات على الأكثر. أزيلوا العلامة عن فعالية أخرى أولًا.");
        return;
      }
      editor().change("journey:" + id + ":" + box.checked, (p) => (p.events[index].after.showInJourney = box.checked), { rebuild: true });
    });
    return h("label", { class: "toggle" }, box, h("span", null, "إظهار في مسيرتنا"));
  }

  /** The short form of a finished event: what «مسيرتنا» needs and nothing else. */
  function pastEventFields(index) {
    const base = ["events", index];
    const id = project().events[index].id;
    return [
      X.section(
        "",
        X.text({ path: base.concat("name"), label: "اسم الفعالية", hint: "كما يعرفها الطلاب.", limit: LIMITS.eventName, required: true, onInput: renameChip(id) }),
        X.text({ path: base.concat("after", "attendance"), label: "الحضور الفعلي", hint: "مثل 120+.", number: true, limit: LIMITS.numberValue }),
        X.date({ path: base.concat("date"), label: "تاريخ الفعالية", hint: RANGE_HINT, range: true, required: true, wide: true }),
        X.text({ path: base.concat("after", "result"), label: "سطر النتيجة", hint: "جملة واحدة عمّا تحقق في الفعالية.", wide: true }),
        X.photo({ path: base.concat("after", "photo"), label: "صورة الفعالية", hint: "تظهر بجانب الفعالية في صفحة «مسيرتنا».", frameKey: "events." + id + ".after.photo", aspect: ASPECT.journey })
      ),
      X.list({
        path: base.concat("after", "sponsors"),
        title: "الرعاة",
        hint: "من دعم هذه الفعالية. يظهر الراعي في المقترح فقط إذا عُلّم «إظهار علنًا».",
        max: MAX_SPONSORS,
        itemName: "الراعي",
        addLabel: "إضافة راعٍ",
        blank: M.blank.sponsor,
        itemLabel: (item) => item.name,
        fields: (path) => [
          X.text({ path: path.concat("name"), label: "اسم الجهة", hint: "كما تحب الجهة أن تُذكر." }),
          X.toggle({ path: path.concat("public"), label: "إظهار علنًا", hint: "يظهر في «بدعم من» وفي شريط «جهات دعمت فعالياتنا»." }),
          X.logo({ path: path.concat("logo"), label: "الشعار (اختياري)", hint: "SVG أو PNG. بلا شعار يظهر الاسم مكتوبًا.", accept: ".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg" }),
        ],
      }),
    ];
  }

  /** Every part of one event, for the «الفعاليات» tab. */
  function eventEditor(index) {
    const ev = project().events[index];
    const remove = async () => {
      const sure = await U.confirm({ title: "حذف الفعالية", text: "هل تريدون حذف «" + (ev.name || NO_NAME) + "» بكل بياناتها؟ يمكن التراجع بعدها بـ Ctrl+Z أو ⌘+Z.", yes: "حذف", danger: true });
      if (sure) editor().change("event-remove:" + ev.id, (p) => p.events.splice(index, 1), { rebuild: true });
    };
    const removeButton = jumps(h("button", { type: "button", class: "btn small danger", "data-delete-event": ev.id, onclick: remove }, "حذف هذه الفعالية"));
    if (ev.status === "upcoming") return [eventIdentity(index), eventCover(index), eventPage(index), eventSupport(index), removeButton];
    const hasPlan = ev.programme.length || ev.roles.length || ev.description;
    return [
      X.section("فعالية سابقة", statusField(index), h("div", { class: "field" }, journeyTick(index), h("div", { class: "field-hint" }, "تحتاج الفعالية إلى تاريخ وسطر نتيجة وصورة."))),
      pastEventFields(index),
      hasPlan ? h("details", { class: "more" }, h("summary", null, "بيانات الفعالية قبل انعقادها"), eventCover(index), eventPage(index), eventSupport(index)) : null,
      removeButton,
    ];
  }

  /* ---------- tabs ---------- */

  function coverTab() {
    const viewed = viewedEvent();
    return [
      X.section(
        "الغلاف",
        X.note(viewed ? "هذا غلاف مقترح الفعالية: اسمها وعبارتها ومواعيدها. السنة وسطر الجامعة من «الإعدادات»." : "هذا غلاف المقترح العام: اسم المبادرة والسنة وسطر الجامعة من «الإعدادات»."),
        X.photo({ path: ["brand", "coverPhoto"], label: "صورة الغلاف", hint: "صورة جماعية واسعة تملأ أعلى الغلاف في المقترحين.", frameKey: "brand.coverPhoto", aspect: ASPECT.cover }),
        X.text({ path: ["export", "preparedFor"], label: "مقدّم إلى (اختياري)", hint: "اسم الجهة التي يُرسَل إليها المقترح. اتركوه فارغًا لإخفاء السطر.", wide: true })
      ),
      viewed ? [X.section("", X.text({ path: ["events", viewed.index, "name"], label: "اسم الفعالية", hint: "عنوان الغلاف في مقترح الفعالية.", limit: LIMITS.eventName, required: true, wide: true })), eventCover(viewed.index)] : null,
      jumps(jump("اسم المبادرة والسنة والشعارات", "settings"), viewed ? jump("كل بيانات الفعالية", "events", viewed.event.id) : null),
    ];
  }

  function aboutTab() {
    return [
      X.section(
        "من نحن",
        X.text({ path: ["about", "headline"], label: "العنوان", hint: "اسم المبادرة عنوانًا للصفحة." }),
        X.text({ path: ["about", "lead"], label: "العبارة التعريفية", hint: "جملة قصيرة تلخّص رسالة دال." }),
        X.text({ path: ["about", "description"], label: "الوصف", hint: "فقرة قصيرة عن المبادرة وما تقدّمه.", limit: LIMITS.description, multiline: true, wide: true }),
        X.photo({ path: ["about", "photo"], label: "الصورة الرئيسية", hint: "صورة واسعة من أحد أنشطة المبادرة.", frameKey: "about.photo", aspect: ASPECT.about })
      ),
      X.list({
        path: ["about", "numbers"],
        title: "الأرقام",
        hint: "من 3 أرقام إلى 4. يكتبها الفريق، ولا تُحسب من الفعاليات المدخلة.",
        footnote: "اكتبوا أرقام دال الكلية، حتى لو لم تُدخلوا كل الفعاليات هنا.",
        min: LIMITS.numbers[0],
        max: LIMITS.numbers[1],
        itemName: "الرقم",
        addLabel: "إضافة رقم",
        blank: M.blank.number,
        itemLabel: (item) => item.label,
        fields: (path, item, index) => [
          X.text({ path: path.concat("value"), label: "القيمة", hint: index === 0 ? "مثل 500+. هذا الرقم الأول يظهر بخلفية داكنة." : "مثل 500+ أو 2,628.", number: true, limit: LIMITS.numberValue }),
          X.text({ path: path.concat("label"), label: "ما الذي يعدّه", hint: "مثل «عضو في مجتمع دال».", limit: LIMITS.numberLabel }),
        ],
      }),
      X.section(
        "",
        X.month({ path: ["about", "asOf"], label: "الأرقام حتى شهر", hint: "يظهر تحت الأرقام. حدّثوه كلما حدّثتم الأرقام." }),
        X.text({ path: ["about", "universityTitle"], label: "عنوان مربع الجامعة", hint: "اسم الجامعة." }),
        X.text({ path: ["about", "universityText"], label: "نص مربع الجامعة", hint: "سطران عن الجامعة.", multiline: true, rows: 2, wide: true })
      ),
    ];
  }

  function journeyTab() {
    const rows = M.doneEvents(project()).map((ev) => {
      const missing = [!ev.date.start && "التاريخ", !ev.after.result && "سطر النتيجة", !ev.after.photo && "الصورة"].filter(Boolean);
      return h(
        "div",
        { class: "journey-row", "data-journey-row": ev.id },
        journeyTick(project().events.indexOf(ev)),
        h("div", { class: "journey-info" }, h("b", null, ev.name || NO_NAME), h("span", null, F.gregorian(ev.date) || "بلا تاريخ"), missing.length ? h("span", { class: "warn" }, "ينقصها: " + missing.join("، ")) : null),
        jump("تعديل", "events", ev.id)
      );
    });
    return [
      X.section("مسيرتنا", X.text({ path: ["journey", "headline"], label: "عنوان الصفحة", hint: "جملة قصيرة عن أثر فعاليات دال.", wide: true })),
      h(
        "section",
        { class: "list" },
        h("div", { class: "list-head" }, h("h3", null, "الفعاليات السابقة"), h("span", { class: "list-count", dir: "ltr" }, M.journeyTicked(project()) + " / " + M.MAX_JOURNEY_EVENTS)),
        h("div", { class: "field-hint" }, "علّموا حتى 4 فعاليات لتظهر في الصفحة من الأقدم إلى الأحدث. بلا أي علامة تُحذف الصفحة من المقترح."),
        rows.length ? rows : X.note("لا توجد فعاليات سابقة بعد."),
        h("button", { type: "button", class: "btn small add", "data-action": "add-past", onclick: () => editor().addPastEvent() }, "+ فعالية سابقة")
      ),
    ];
  }

  function programsTab() {
    return [
      X.section(
        "برامجنا",
        X.text({ path: ["programs", "headline"], label: "عنوان الصفحة", hint: "ما الذي تفعله دال، في جملة." }),
        X.text({ path: ["programs", "lead"], label: "العبارة التعريفية", hint: "سطر واحد تحت العنوان." })
      ),
      X.list({
        path: ["programs", "items"],
        title: "البرامج",
        hint: "من برنامجين إلى 6. لكل برنامج بطاقة بصورة.",
        min: LIMITS.programs[0],
        max: LIMITS.programs[1],
        itemName: "البرنامج",
        addLabel: "إضافة برنامج",
        blank: M.blank.program,
        itemLabel: (item) => item.name,
        fields: (path, item, index) => [
          X.text({ path: path.concat("name"), label: "اسم البرنامج", hint: "كلمتان أو ثلاث." }),
          X.text({ path: path.concat("line"), label: "سطر الوصف", hint: "جملة واحدة عن البرنامج.", limit: LIMITS.programLine }),
          X.photo({ path: path.concat("photo"), label: "صورة البرنامج", hint: "صورة من هذا البرنامج.", frameKey: "programs.items." + index + ".photo", aspect: ASPECT.program }),
        ],
      }),
    ];
  }

  function eventTab() {
    const viewed = viewedEvent();
    if (viewed) return [eventIdentity(viewed.index), eventPage(viewed.index), jumps(jump("كل بيانات الفعالية", "events", viewed.event.id))];
    const hasUpcoming = M.upcomingEvents(project()).length > 0;
    return [
      X.section("عن الفعالية", X.note(hasUpcoming ? "هذه الصفحة تظهر في مقترح الفعالية فقط. اختاروا فعالية من «نوع المقترح» فوق المعاينة." : "لا توجد فعالية قادمة. أضيفوا واحدة ليصير لها مقترح خاص.")),
      jumps(jump("إلى الفعاليات", "events")),
    ];
  }

  function whyTab() {
    return [
      X.section(
        "لماذا دال؟",
        X.text({ path: ["why", "headline"], label: "عنوان الصفحة", hint: "لماذا تختار الجهة دعم دال، في جملة.", wide: true }),
        X.photo({ path: ["why", "photo"], label: "صورة الصفحة", hint: "صورة واسعة تُظهر الحضور والتفاعل.", frameKey: "why.photo", aspect: ASPECT.wide })
      ),
      X.list({
        path: ["why", "reasons"],
        title: "الأسباب",
        hint: "من سببين إلى 4.",
        min: LIMITS.reasons[0],
        max: LIMITS.reasons[1],
        itemName: "السبب",
        addLabel: "إضافة سبب",
        blank: M.blank.reason,
        itemLabel: (item) => item.title,
        fields: (path) => [
          X.text({ path: path.concat("title"), label: "العنوان", hint: "كلمتان أو ثلاث." }),
          X.text({ path: path.concat("text"), label: "الشرح", hint: "سطر أو سطران.", multiline: true, rows: 2 }),
        ],
      }),
      X.note("شريط «جهات دعمت فعالياتنا» يُبنى تلقائيًا من رعاة الفعاليات السابقة المعلَّمين «إظهار علنًا»، ويختفي إن لم يوجد أحد."),
    ];
  }

  function supportTab() {
    const viewed = viewedEvent();
    const roleKind = (path) => X.select({ path: path.concat("kind"), label: "نوع الدعم", hint: "نقدي، أو عيني بمواد وخدمات.", options: [["cash", "دعم نقدي"], ["inkind", "رعاية عينية"]] });
    return [
      X.section(
        "كيف تدعم",
        X.text({ path: ["support", "headlineGeneral"], label: "العنوان في المقترح العام", hint: "عنوان صفحة «كيف تدعم دال؟»." }),
        X.text({ path: ["support", "headlineEvent"], label: "العنوان في مقترح الفعالية", hint: "اكتبوا {الفعالية} في موضع اسم الفعالية." }),
        X.text({ path: ["support", "lead"], label: "العبارة التعريفية", hint: "سطر واحد تحت العنوان في المقترحين.", wide: true })
      ),
      viewed ? [divider("أدوار «" + (viewed.event.name || NO_NAME) + "»"), eventSupport(viewed.index)] : null,
      divider("المقترح العام"),
      X.list({
        path: ["support", "ways"],
        title: "أدوار الدعم في المقترح العام",
        hint: "من دور إلى 6، وتظهر بلا مبالغ. أدوار كل فعالية ومبالغها مع بيانات الفعالية.",
        min: LIMITS.roles[0],
        max: LIMITS.roles[1],
        itemName: "الدور",
        addLabel: "إضافة دور",
        blank: M.blank.role,
        itemLabel: (item) => item.name,
        fields: (path) => [
          X.text({ path: path.concat("name"), label: "اسم الدور", hint: "مثل «راعي الجوائز»." }),
          roleKind(path),
          X.text({ path: path.concat("covers"), label: "ماذا يغطي", hint: "جملة واحدة عمّا يموّله هذا الدور.", wide: true }),
          X.perkTicks(path),
        ],
      }),
    ];
  }

  function contactTab() {
    const step = (index) =>
      h(
        "div",
        { class: "item" },
        h("div", { class: "item-head" }, h("span", { class: "item-title" }, "الخطوة " + (index + 1))),
        h(
          "div",
          { class: "item-body" },
          X.text({ path: ["contact", "steps", index, "title"], label: "العنوان", hint: "كلمتان أو ثلاث." }),
          X.text({ path: ["contact", "steps", index, "text"], label: "الشرح", hint: "سطر واحد." })
        )
      );
    return [
      X.section(
        "تواصل معنا",
        X.text({ path: ["contact", "headline"], label: "عنوان الصفحة", hint: "دعوة قصيرة للتواصل.", wide: true }),
        X.text({ path: ["contact", "leadGeneral"], label: "العبارة في المقترح العام", hint: "سطر أو سطران تحت العنوان.", multiline: true, rows: 2 }),
        X.text({ path: ["contact", "leadEvent"], label: "العبارة في مقترح الفعالية", hint: "اكتبوا {الفعالية} في موضع اسم الفعالية.", multiline: true, rows: 2 })
      ),
      h("section", { class: "list" }, h("div", { class: "list-head" }, h("h3", null, "خطوات البدء")), h("div", { class: "field-hint" }, "ثلاث خطوات تشرح للجهة كيف تبدأ."), [0, 1, 2].map(step)),
      X.list({
        path: ["contact", "contacts"],
        title: "جهات التواصل",
        hint: "من جهة إلى 4. البريد وإنستغرام يبقيان رابطين قابلين للضغط في ملف PDF.",
        min: LIMITS.contacts[0],
        max: LIMITS.contacts[1],
        itemName: "الجهة",
        addLabel: "إضافة جهة",
        blank: M.blank.contact,
        itemLabel: (item) => item.label,
        fields: (path, item) => [
          X.text({ path: path.concat("label"), label: "العنوان", hint: "مثل «البريد الإلكتروني»." }),
          X.select({ path: path.concat("kind"), label: "النوع", hint: "يحدّد شكل الرابط.", options: [["email", "بريد إلكتروني"], ["instagram", "إنستغرام"], ["phone", "هاتف"], ["text", "نص"]], rebuild: true }),
          X.text({ path: path.concat("value"), label: "القيمة", hint: item.kind === "instagram" ? "اسم الحساب بلا @." : "ما يظهر في البطاقة.", ltr: item.kind !== "text", wide: true }),
        ],
      }),
      jumps(jump("آخر موعد لتأكيد الرعاية (في الإعدادات)", "settings")),
    ];
  }

  function eventsTab() {
    const selectedId = editor().state.eventId;
    const chip = (ev) =>
      h(
        "button",
        { type: "button", class: "chip-btn" + (ev.id === selectedId ? " on" : ""), "data-event-chip": ev.id, onclick: () => editor().selectEvent(ev.id) },
        h("span", { class: "chip-name" }, ev.name || NO_NAME),
        h("span", { class: "chip-date" }, F.gregorian(M.eventSpan(ev)) || "بلا تاريخ"),
        M.countSample(ev) ? h("span", { class: "sample-dot", title: "فيها محتوى من المثال" }, "مثال") : null
      );
    const group = (title, events, empty, action, label) =>
      h("div", { class: "event-group" }, h("h3", null, title), events.length ? h("div", { class: "chips" }, events.map(chip)) : X.note(empty), h("button", { type: "button", class: "btn small add", "data-action": action, onclick: action === "add-past" ? () => editor().addPastEvent() : () => editor().addEvent() }, label));
    const index = project().events.findIndex((ev) => ev.id === selectedId);
    return [
      h(
        "section",
        { class: "group" },
        h("h2", null, "الفعاليات"),
        h(
          "div",
          { class: "event-groups" },
          group("القادمة", M.upcomingEvents(project()), "لا توجد فعالية قادمة.", "add-upcoming", "+ فعالية قادمة"),
          group("السابقة", M.doneEvents(project()), "لا توجد فعاليات سابقة.", "add-past", "+ فعالية سابقة")
        )
      ),
      index >= 0 ? eventEditor(index) : X.note("اختاروا فعالية لتعديلها، أو أضيفوا فعالية جديدة."),
    ];
  }

  function perksTab() {
    const forget = (perk, p) => {
      const drop = (role) => (role.perks = role.perks.filter((id) => id !== perk.id));
      p.support.ways.forEach(drop);
      p.events.forEach((ev) => ev.roles.forEach(drop));
    };
    return [
      X.list({
        path: ["perks"],
        title: "قائمة المزايا",
        hint: "ما يحصل عليه الراعي. تُعلَّم المزايا لكل دور من بطاقته في «كيف تدعم» أو «الفعاليات».",
        max: MAX_PERKS,
        itemName: "الميزة",
        addLabel: "إضافة ميزة",
        blank: M.blank.perk,
        itemLabel: (item) => item.text,
        onRemove: forget,
        fields: (path) => [X.text({ path: path.concat("text"), label: "نص الميزة", hint: "عبارة قصيرة عمّا يحصل عليه الراعي.", limit: LIMITS.perk, wide: true })],
      }),
    ];
  }

  function settingsTab() {
    return [
      X.section(
        "الإعدادات",
        X.text({ path: ["settings", "initiativeName"], label: "اسم المبادرة", hint: "يظهر على غلاف المقترح العام وفي أسفل الصفحات." }),
        X.text({ path: ["settings", "year"], label: "السنة", hint: "تظهر على الغلاف وفي اسم ملف PDF.", ltr: true, limit: 4 }),
        X.text({ path: ["settings", "universityName"], label: "اسم الجامعة", hint: "يظهر في أسفل الغلاف والصفحة الأخيرة." }),
        X.text({ path: ["settings", "city"], label: "المدينة", hint: "تُكتب بعد اسم الجامعة." }),
        X.text({ path: ["settings", "instagram"], label: "حساب إنستغرام", hint: "بلا @، مثل dal_htu. يظهر في أسفل الغلاف.", ltr: true }),
        X.date({ path: ["settings", "deadline"], label: "آخر موعد لتأكيد الرعاية", hint: "يظهر في صفحة «تواصل معنا». اتركوه فارغًا لإخفائه." }),
        X.toggle({ path: ["settings", "showHijri"], label: "إظهار التاريخ الهجري", hint: "يُحسب تلقائيًا بتقويم أم القرى، ويمكن تصحيح أي تاريخ من خانة «الهجري».", wide: true })
      ),
      X.section(
        "الشعارات",
        X.note("ملف SVG أو PNG بخلفية شفافة. إن تُرك الحقل فارغًا يُستخدم الشعار المرفق مع الأداة."),
        X.logo({ path: ["brand", "dalLogoOnLight"], label: "شعار دال للصفحات الفاتحة", hint: "يظهر في الصفحات الداخلية.", fallback: LOGO_FOLDER + "dal-on-light.svg" }),
        X.logo({ path: ["brand", "dalLogoOnDark"], label: "شعار دال للصفحات الداكنة", hint: "يظهر على الغلاف والصفحة الأخيرة.", dark: true, fallback: LOGO_FOLDER + "dal-on-dark.svg" }),
        X.logo({ path: ["brand", "htuLogoOnLight"], label: "شعار الجامعة للصفحات الفاتحة", hint: "يظهر في الصفحات الداخلية.", fallback: LOGO_FOLDER + "htu-on-light.svg" }),
        X.logo({ path: ["brand", "htuLogoOnDark"], label: "شعار الجامعة للصفحات الداكنة", hint: "يظهر على الغلاف والصفحة الأخيرة.", dark: true, fallback: LOGO_FOLDER + "htu-on-dark.svg" })
      ),
    ];
  }

  /** The «دليل سريع» panel. */
  function guide() {
    const steps = [
      ["ابدؤوا من المثال", "تفتح الأداة بمقترح كامل للتجربة. كل حقل من المثال يحمل علامة «مثال» حتى تعدّلوه، أو تضغطوا العلامة إن كان صحيحًا كما هو."],
      ["عدّلوا من التبويبات", "كل تبويب يقابل صفحة في المقترح، والمعاينة على اليسار تتحدّث فورًا. اضغطوا مصغّرة أي صفحة للانتقال إليها."],
      ["أضيفوا الفعاليات", "«فعالية قادمة» يصير لها مقترح خاص بمواعيدها وأدوار رعايتها. «فعالية سابقة» تظهر في صفحة «مسيرتنا» بعد كتابة نتيجتها وإضافة صورتها."],
      ["أضيفوا الصور", "اختاروا الصورة الأصلية بصيغة JPEG أو PNG أو HEIC، ثم اسحبوها داخل الإطار لضبط موضعها. التكبير حتى 1.2× فقط."],
      ["احفظوا المشروع", "«حفظ» يكتب ملف المشروع (ينتهي بـ ‎.dal.json) على جهازكم، وفيه النصوص والصور. تُحفظ نسخة احتياطية في المتصفح كل بضع ثوانٍ."],
      ["صدّروا ملف PDF", "اضغطوا «تصدير PDF» واختاروا نوع المقترح. تعرض النافذة ما يجب إصلاحه وما تنبّه إليه، وكل ملاحظة تنقلكم إلى حقلها. ثم اضغطوا «طباعة / حفظ PDF»، وفي نافذة الطباعة اختاروا «حفظ بتنسيق PDF»، وأوقفوا «الرؤوس والتذييلات»، وفعّلوا «رسومات الخلفية»."],
      ["ابدؤوا عامًا جديدًا", "«نسخة لعام جديد» تنشئ ملفًا جديدًا يُبقي كل شيء عدا الفعاليات القادمة، ويزيد السنة سنة."],
      ["تراجعوا عن خطأ", "Ctrl+Z أو ⌘+Z أو زر «تراجع» يعيد آخر تغيير."],
    ];
    return h("ol", { class: "guide" }, steps.map(([title, text]) => h("li", null, h("b", null, title), h("span", null, text))));
  }

  const TABS = [
    { id: "cover", label: "الغلاف", page: "cover", render: coverTab },
    { id: "about", label: "من نحن", page: "about", render: aboutTab },
    { id: "journey", label: "مسيرتنا", page: "journey", render: journeyTab },
    { id: "programs", label: "برامجنا", page: "programs", render: programsTab },
    { id: "event", label: "عن الفعالية", page: "event", render: eventTab },
    { id: "why", label: "لماذا دال؟", page: "why", render: whyTab },
    { id: "support", label: "كيف تدعم", page: "support", render: supportTab },
    { id: "contact", label: "تواصل معنا", page: "contact", render: contactTab },
    { id: "events", label: "الفعاليات", page: "", render: eventsTab, extra: true },
    { id: "perks", label: "المزايا", page: "support", render: perksTab, extra: true },
    { id: "settings", label: "الإعدادات", page: "cover", render: settingsTab, extra: true },
  ];

  Dal.tabs = { TABS, pastEventFields, guide };
})(typeof window !== "undefined" ? window : globalThis);
