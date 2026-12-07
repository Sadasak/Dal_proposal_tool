/*
 * Dal.render: turns a project into the proposal pages (HTML strings styled by css/pages.css).
 * It knows nothing about the editor or about printing: build() is a pure function of the project
 * and the export choice, and mount() only writes the result into a container.
 * Needs Dal.format, Dal.model and Dal.photo to be loaded first.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const F = Dal.format;
  const M = Dal.model;
  const P = Dal.photo;
  const t = F.text;
  const esc = F.escapeHtml;

  /** Fixed wording of the template. Everything else on a page comes from the project. */
  const LABELS = {
    proposal: "مقترح شراكة ورعاية",
    proposalShort: "مقترح رعاية",
    preparedFor: "مقدّم إلى",
    hijriPrefix: "الموافق",
    about: "من نحن",
    journey: "مسيرتنا",
    programs: "برامجنا",
    event: "عن الفعالية",
    why: "لماذا دال؟",
    supportGeneral: "كيف تدعم دال؟",
    supportEvent: "كيف تدعم الفعالية؟",
    contact: "تواصل معنا",
    asOf: "الأرقام حتى",
    attendance: "حضور",
    supportedBy: "بدعم من",
    expected: "حضور متوقع",
    place: "المكان",
    audience: "الفئة المستهدفة",
    programme: "البرنامج",
    oneDate: "الموعد",
    sponsorsStrip: "جهات دعمت فعالياتنا",
    cashTotal: "إجمالي الدعم النقدي المطلوب",
    budget: "أين يذهب الدعم",
    currency: "دينار",
    everySponsor: "يحصل كل راعٍ على:",
    cash: "دعم نقدي",
    inkind: "رعاية عينية",
    taken: "محجوز",
    closingBefore: "الـ",
    closingLogoAlt: "دال",
    closingAfter: "كفاعله",
    deadline: "آخر موعد لتأكيد الرعاية",
    thanks: "شكرًا لاهتمامكم",
  };

  const DEFAULT_LOGOS = {
    dalLogoOnLight: "logos/dal-on-light.svg",
    dalLogoOnDark: "logos/dal-on-dark.svg",
    htuLogoOnLight: "logos/htu-on-light.svg",
    htuLogoOnDark: "logos/htu-on-dark.svg",
  };
  const MAX_SPONSOR_CELLS = 10;
  const LIST_SEPARATOR = "، ";
  const NOT_IN_FILE_NAMES = /[\\/:*?"<>|\u0000-\u001f]+/g;

  /*
   * Letters that need more room around a name set in Thmanyah (css/pages.css, "line spacing").
   * A word that ends in ي ى ئ, or carries a kasratan, reaches half an em below the line. On the
   * cover, where the title is largest, the tails of ج ح خ ع غ م count too.
   * A hamza, a madda or a mark on a tall letter reaches a full em above the line.
   */
  const MARKS = "[\\u064B-\\u0652\\u0670]";
  const WORD_END = "(?![\\u0621-\\u064A\\u0640])";
  const DEEP_TAIL = new RegExp("[يىئ]" + MARKS + "*" + WORD_END + "|\\u064D");
  const COVER_TAIL = new RegExp("[يىئجحخعغم]" + MARKS + "*" + WORD_END + "|\\u064D");
  const HIGH_MARK = new RegExp("[أآ]|[اإلطظك]" + MARKS);

  /* ---------- small pieces ---------- */

  const when = (condition, html) => (condition ? html : "");
  const columns = (n) => ' style="grid-template-columns:repeat(' + n + ',1fr)"';
  /** Names the project field an element shows, so a check on the rendered page can point at that field. */
  const f = (path) => ' data-f="' + path + '"';
  /** The items of a stored list that pass `keep`, at most `max`, each with its index in the stored list. */
  const kept = (list, keep, max) => list.map((item, index) => ({ item, index })).filter((entry) => keep(entry.item)).slice(0, max);

  function logo(ctx, key) {
    return esc(ctx.p.brand[key] ? ctx.url(ctx.p.brand[key]) : ctx.assetBase + DEFAULT_LOGOS[key]);
  }

  /** A photo frame. The crop is kept on the element so Dal.photo.bake() can redraw it for export. */
  function frame(ctx, photo, cls, key) {
    if (!photo) return "";
    const c = P.cleanCrop(photo.crop);
    return (
      '<div class="' + (cls ? cls + " " : "") + 'ph" data-photo="' + esc(key) + '" data-crop="' + c.x + "," + c.y + "," + c.zoom + '">' +
      '<img src="' + esc(ctx.url(photo.src)) + '" alt="" style="' + P.cropStyle(c) + '"></div>'
    );
  }

  /** The headline of an inner page. */
  function headline(text, path) {
    return "<h2" + when(DEEP_TAIL.test(text), ' class="tail"') + f(path) + ">" + t(text) + "</h2>";
  }

  function place(settings) {
    const where = [settings.universityName, settings.city].filter(Boolean).join(LIST_SEPARATOR);
    return [settings.initiativeName, where].filter(Boolean).map(t).join(" · ");
  }

  function hijriLine(ctx, dateValue, prefixed) {
    if (!ctx.showHijri) return "";
    const text = F.hijri(dateValue);
    return text ? (prefixed ? LABELS.hijriPrefix + " " : "") + F.rtl(text) : "";
  }

  function innerPage(ctx, no, page) {
    const tone = page.dark ? "OnDark" : "OnLight";
    const footText = page.dark ? place(ctx.p.settings) : [t(ctx.p.settings.initiativeName), LABELS.proposal].filter(Boolean).join(" · ");
    return (
      '<section class="page inner' + when(page.cls, " " + page.cls) + when(page.dark, " dark") + '" data-page="' + page.key + '">' +
      '<div class="pattern"></div>' +
      '<div class="page-head"><img class="dal" src="' + logo(ctx, "dalLogo" + tone) + '" alt=""><img class="htu" src="' + logo(ctx, "htuLogo" + tone) + '" alt=""></div>' +
      '<div class="content"><div class="eyebrow">' + page.eyebrow + "</div>" + page.body + "</div>" +
      '<div class="foot"><span>' + footText + '</span><span class="no">' + F.ltr(F.twoDigits(no)) + "</span></div>" +
      "</section>"
    );
  }

  /* ---------- 1 cover ---------- */

  function coverPage(ctx) {
    const { p, ev } = ctx;
    const s = p.settings;
    const title = ev ? ev.name : s.initiativeName;
    const letters = title.replace(/[\u064B-\u065F\u0670\u0640]/g, "").length;
    const classes = [letters > 22 ? "len-l" : letters > 17 ? "len-m" : "", COVER_TAIL.test(title) ? "tail" : "", HIGH_MARK.test(title) ? "high" : ""].filter(Boolean).join(" ");
    const handle = instagramHandle(s.instagram);
    let eventLines = "";
    if (ev) {
      const pills = M.coverPills(ev)
        .map((pill) => '<div class="pill">' + when(pill.label, "<span>" + t(pill.label) + "</span>") + "<b>" + F.rtl(F.gregorian(pill.date, { year: false })) + "</b></div>")
        .join("");
      const hijri = hijriLine(ctx, M.eventSpan(ev), true);
      eventLines =
        when(ev.tagline, '<p class="tagline"' + f(ctx.evPath + ".tagline") + ">" + t(ev.tagline) + "</p>") +
        when(pills, '<div class="dates"' + f(ctx.evPath + ".phases") + ">" + pills + "</div>") +
        when(hijri, '<div class="hijri">' + hijri + "</div>");
    }
    return (
      '<section class="page cover dark' + when(!p.brand.coverPhoto, " no-photo") + '" data-page="cover">' +
      '<div class="pattern"></div>' +
      frame(ctx, p.brand.coverPhoto, "hero", "brand.coverPhoto") +
      '<div class="logos"><img class="dal" src="' + logo(ctx, "dalLogoOnDark") + '" alt=""><img class="htu" src="' + logo(ctx, "htuLogoOnDark") + '" alt=""></div>' +
      '<div class="head"><div class="eyebrow">' + LABELS.proposal + when(s.year, " · " + F.ltr(s.year)) + "</div>" +
      "<h1" + when(classes, ' class="' + classes + '"') + f(ev ? ctx.evPath + ".name" : "settings.initiativeName") + ">" + t(title) + "</h1>" + eventLines + "</div>" +
      when(ctx.preparedFor, '<div class="prepared"' + f("export.preparedFor") + ">" + LABELS.preparedFor + ' <span class="name">' + t(ctx.preparedFor) + "</span></div>") +
      '<div class="foot"><span>' + place(s) + "</span>" + when(handle, F.ltr("@" + handle)) + "</div>" +
      "</section>"
    );
  }

  /* ---------- 2 about ---------- */

  function aboutPage(ctx, no) {
    const a = ctx.p.about;
    const numbers = kept(a.numbers, (n) => n.value, M.LIMITS.numbers[1]);
    const stats = numbers
      .map(({ item, index }, i) => {
        // A value of 6 characters or more is set smaller, so it stays inside its box.
        const size = item.value.length > 6 ? " longer" : item.value.length > 5 ? " long" : "";
        return '<div class="stat' + when(i === 0, " big") + '"' + f("about.numbers." + index + ".value") + '><div class="num' + size + '">' + F.ltr(item.value) + '</div><div class="k">' + t(item.label) + "</div></div>";
      })
      .join("");
    const asOf = F.monthYear(a.asOf);
    const body =
      headline(a.headline, "about.headline") +
      when(a.lead, '<div class="lead"' + f("about.lead") + ">" + t(a.lead) + "</div>") +
      when(a.description, '<p class="desc"' + f("about.description") + ">" + t(a.description) + "</p>") +
      frame(ctx, a.photo, "photo", "about.photo") +
      when(stats, '<div class="stats"' + f("about.numbers") + when(numbers.length !== 4, columns(numbers.length)) + ">" + stats + "</div>") +
      when(stats && asOf, '<div class="asof">' + LABELS.asOf + " " + F.rtl(asOf) + "</div>") +
      when(
        a.universityTitle || a.universityText,
        '<div class="uni"><div class="acc"></div><div>' +
          when(a.universityTitle, '<div class="t"' + f("about.universityTitle") + ">" + t(a.universityTitle) + "</div>") +
          when(a.universityText, '<div class="d"' + f("about.universityText") + ">" + t(a.universityText) + "</div>") +
          "</div></div>"
      );
    return innerPage(ctx, no, { key: "about", cls: "about", eyebrow: LABELS.about, body });
  }

  /* ---------- 3 journey ---------- */

  function journeyPage(ctx, no) {
    const events = M.journeyEvents(ctx.p);
    const rows = events
      .map((ev) => {
        const path = ctx.eventPath(ev);
        const hijri = hijriLine(ctx, ev.date, false);
        const sponsors = M.publicSponsorsOf(ev).map((s) => t(s.name)).join(LIST_SEPARATOR);
        const meta =
          when(ev.after.attendance, '<span><span class="num">' + F.ltr(F.formatCount(ev.after.attendance)) + "</span>" + LABELS.attendance + "</span>") +
          when(sponsors, '<span class="by">' + LABELS.supportedBy + " <b>" + sponsors + "</b></span>");
        return (
          "<li" + f(path + ".after.result") + '><div class="node"></div><div class="txt">' +
          '<div class="when">' + F.rtl(F.gregorian(ev.date)) + when(hijri, '<span class="hj">' + hijri + "</span>") + "</div>" +
          "<h4" + f(path + ".name") + ">" + t(ev.name) + "</h4><p" + f(path + ".after.result") + ">" + t(ev.after.result) + "</p>" +
          when(meta, '<div class="meta">' + meta + "</div>") +
          "</div>" + frame(ctx, ev.after.photo, "", "events." + ev.id + ".after.photo") + "</li>"
        );
      })
      .join("");
    const body = headline(ctx.p.journey.headline, "journey.headline") + '<ol class="journey n' + events.length + '"' + f(ctx.eventPath(events[0]) + ".after.result") + ">" + rows + "</ol>";
    return innerPage(ctx, no, { key: "journey", eyebrow: LABELS.journey, body });
  }

  /* ---------- 4 programs ---------- */

  function programsPage(ctx, no) {
    const pr = ctx.p.programs;
    const items = kept(pr.items, (it) => it.name || it.line || it.photo, M.LIMITS.programs[1]);
    const cards = items
      .map(({ item, index }) => {
        const path = "programs.items." + index;
        return '<div class="prog">' + frame(ctx, item.photo, "", path + ".photo") + "<h4" + f(path + ".name") + ">" + t(item.name) + "</h4>" + when(item.line, "<p" + f(path + ".line") + ">" + t(item.line) + "</p>") + "</div>";
      })
      .join("");
    const body =
      headline(pr.headline, "programs.headline") +
      when(pr.lead, '<div class="lead"' + f("programs.lead") + ">" + t(pr.lead) + "</div>") +
      '<div class="programs' + when(items.length > 4, " cols3") + '"' + f("programs.items") + ">" + cards + "</div>";
    return innerPage(ctx, no, { key: "programs", eyebrow: LABELS.programs, body });
  }

  /* ---------- 5 event ---------- */

  function timelineRow(ctx, items, offset) {
    const cells = items
      .map(({ item, index }, i) => "<li" + f(ctx.evPath + ".programme." + index + ".title") + '><div class="dot">' + (offset + i + 1) + '</div><div class="d">' + F.rtl(F.gregorian(item.date, { year: false })) + '</div><div class="t">' + t(item.title) + "</div>" + when(item.note, '<div class="nt">' + t(item.note) + "</div>") + "</li>")
      .join("");
    return '<ol class="timeline" style="--n:' + items.length + '"' + f(ctx.evPath + ".programme") + ">" + cells + "</ol>";
  }

  /** One item is a single date card, up to 5 are one row of dots, 6-8 are two rows. */
  function programmeBlock(ctx, ev) {
    const items = kept(ev.programme, (item) => item.date.start || item.title, M.LIMITS.programme[1]);
    const path = ctx.evPath + ".programme";
    if (!items.length) return "";
    if (items.length === 1) {
      const { item, index } = items[0];
      const hijri = hijriLine(ctx, item.date, true);
      return (
        '<h3 class="sec"' + f(path) + ">" + LABELS.oneDate + '</h3><div class="datecard"' + f(path + "." + index + ".title") + '><span class="d">' + F.rtl(F.gregorian(item.date)) + "</span>" +
        when(item.title, '<span class="t">' + t(item.title) + "</span>") + when(hijri, '<span class="hj">' + hijri + "</span>") + when(item.note, '<span class="nt">' + t(item.note) + "</span>") + "</div>"
      );
    }
    const firstRow = items.length > 5 ? Math.ceil(items.length / 2) : items.length;
    return '<h3 class="sec"' + f(path) + ">" + LABELS.programme + "</h3>" + timelineRow(ctx, items.slice(0, firstRow), 0) + when(firstRow < items.length, timelineRow(ctx, items.slice(firstRow), firstRow));
  }

  function eventPage(ctx, no) {
    const ev = ctx.ev;
    const path = ctx.evPath;
    const facts = [
      when(ev.expectedAttendance, '<div class="fact big"' + f(path + ".expectedAttendance") + '><div class="num">' + F.ltr(F.formatCount(ev.expectedAttendance)) + '</div><div class="k">' + LABELS.expected + "</div></div>"),
      when(ev.place, '<div class="fact"' + f(path + ".place") + '><div class="k">' + LABELS.place + '</div><div class="v">' + t(ev.place) + "</div></div>"),
      when(ev.audience, '<div class="fact"' + f(path + ".audience") + '><div class="k">' + LABELS.audience + '</div><div class="v">' + t(ev.audience) + "</div></div>"),
    ].filter(Boolean);
    const highlights = kept(ev.highlights, (h) => h.title || h.text, M.LIMITS.highlights[1]);
    const body =
      headline(ev.name, path + ".name") +
      when(ev.lead, '<div class="lead"' + f(path + ".lead") + ">" + t(ev.lead) + "</div>") +
      when(ev.description, '<p class="desc"' + f(path + ".description") + ">" + t(ev.description) + "</p>") +
      when(facts.length, '<div class="facts"' + f(path + ".place") + when(facts.length !== 3, columns(facts.length)) + ">" + facts.join("") + "</div>") +
      frame(ctx, ev.photo, "photo", "events." + ev.id + ".photo") +
      programmeBlock(ctx, ev) +
      when(
        highlights.length,
        '<div class="highlights' + when(highlights.length > 1, " multi") + '"' + f(path + ".highlights") + ">" +
          highlights
            .map(({ item, index }) => {
              const own = path + ".highlights." + index;
              return '<div class="highlight"' + f(own + ".title") + ">" + when(item.title, '<div class="hk"' + f(own + ".title") + ">" + t(item.title) + "</div>") + when(item.text, '<div class="hv"' + f(own + ".text") + ">" + t(item.text) + "</div>") + "</div>";
            })
            .join("") +
          "</div>"
      );
    return innerPage(ctx, no, { key: "event", cls: "event", eyebrow: LABELS.event, body });
  }

  /* ---------- 6 why ---------- */

  /** Where the first public sponsor with this name is stored. */
  function sponsorPath(project, name) {
    const key = name.toLocaleLowerCase();
    for (let i = 0; i < project.events.length; i += 1) {
      const ev = project.events[i];
      const index = ev.status === "done" ? ev.after.sponsors.findIndex((s) => s.public && s.name.toLocaleLowerCase() === key) : -1;
      if (index >= 0) return "events." + i + ".after.sponsors." + index + ".name";
    }
    return "why.reasons";
  }

  function whyPage(ctx, no) {
    const w = ctx.p.why;
    const reasons = kept(w.reasons, (r) => r.title || r.text, M.LIMITS.reasons[1]);
    const sponsors = M.publicSponsors(ctx.p).slice(0, MAX_SPONSOR_CELLS);
    const cells = sponsors
      .map((s) => '<div class="logo-cell"' + f(sponsorPath(ctx.p, s.name)) + ">" + (s.logo ? '<img src="' + esc(ctx.url(s.logo)) + '" alt="' + esc(s.name) + '">' : t(s.name)) + "</div>")
      .join("");
    const body =
      headline(w.headline, "why.headline") +
      frame(ctx, w.photo, "photo", "why.photo") +
      when(
        reasons.length,
        '<div class="reasons' + when(reasons.length === 3, " n3") + '"' + f("why.reasons") + ">" +
          reasons
            .map(({ item, index }, i) => {
              const path = "why.reasons." + index;
              return '<div class="reason"><div class="n">' + F.ltr(F.twoDigits(i + 1)) + "</div><h4" + f(path + ".title") + ">" + t(item.title) + "</h4>" + when(item.text, "<p" + f(path + ".text") + ">" + t(item.text) + "</p>") + "</div>";
            })
            .join("") +
          "</div>"
      ) +
      when(cells, '<div class="sponsors"' + f("why.reasons") + '><div class="st">' + LABELS.sponsorsStrip + '</div><div class="logo-row">' + cells + "</div></div>");
    return innerPage(ctx, no, { key: "why", cls: "why", eyebrow: LABELS.why, body });
  }

  /* ---------- 7 support ---------- */

  function money(value) {
    return F.ltr(F.groupThousands(value));
  }

  /** Cash total and money split. Only in the event export; either box is left out when it has nothing to show. */
  function needBlock(ctx, ev) {
    const total = M.cashTotal(ev);
    const budget = kept(ev.budget, (b) => b.item && b.amount > 0, M.LIMITS.budget[1]).map((entry) => entry.item);
    const totalBox = when(total > 0, '<div class="total"' + f(ctx.evPath + ".roles") + '><div class="num">' + money(total) + "<small>" + LABELS.currency + '</small></div><div class="k">' + LABELS.cashTotal + "</div></div>");
    const splitBox = when(
      budget.length,
      '<div class="split"' + f(ctx.evPath + ".budget") + '><div class="k">' + LABELS.budget + '</div><div class="bar">' + budget.map((b, i) => '<span class="c' + (i + 1) + '" style="flex:' + b.amount + '"></span>').join("") + "</div>" +
        '<ul class="legend' + when(budget.length > 4, " cols2") + '">' + budget.map((b, i) => '<li><i class="c' + (i + 1) + '"></i>' + t(b.item) + "<b>" + money(b.amount) + "</b></li>").join("") + "</ul></div>"
    );
    return when(totalBox || splitBox, '<div class="need' + when(!(totalBox && splitBox), " solo") + '"' + f(ctx.evPath + ".budget") + ">" + totalBox + splitBox + "</div>");
  }

  function roleCard(role, path, perks, withAmounts) {
    const taken = withAmounts && role.status === "taken";
    const side = taken ? '<span class="badge">' + LABELS.taken + "</span>" : when(withAmounts && role.amount > 0, '<span class="amt">' + money(role.amount) + "<small>" + LABELS.currency + "</small></span>");
    return (
      '<div class="role' + when(taken, " taken") + '"><div class="top"><h4' + f(path + ".name") + ">" + t(role.name) + "</h4>" + side + "</div>" +
      '<div class="type">' + (role.kind === "cash" ? LABELS.cash : LABELS.inkind) + "</div>" +
      when(role.covers, '<p class="covers"' + f(path + ".covers") + ">" + t(role.covers) + "</p>") +
      when(perks.length, '<ul class="perks">' + perks.map((perk) => "<li>" + t(perk) + "</li>").join("") + "</ul>") +
      "</div>"
    );
  }

  function supportPage(ctx, no) {
    const { p, ev } = ctx;
    const rolesPath = ev ? ctx.evPath + ".roles" : "support.ways";
    const roles = kept(ev ? ev.roles : p.support.ways, (r) => r.name, M.LIMITS.roles[1]);
    const perks = M.splitPerks(roles.map((entry) => entry.item), p.perks);
    const headlineText = ev ? F.fillEvent(p.support.headlineEvent, ev.name) : p.support.headlineGeneral;
    const layout = roles.length > 4 ? " dense n" + roles.length : " n" + roles.length;
    const body =
      headline(headlineText, ev ? "support.headlineEvent" : "support.headlineGeneral") +
      when(p.support.lead, '<div class="lead"' + f("support.lead") + ">" + t(p.support.lead) + "</div>") +
      (ev ? needBlock(ctx, ev) : "") +
      when(perks.common.length, '<div class="common"' + f("perks") + '><span class="k">' + LABELS.everySponsor + "</span>" + perks.common.map((perk) => '<span class="chip">' + t(perk) + "</span>").join("") + "</div>") +
      when(roles.length, '<div class="roles' + layout + '"' + f(rolesPath) + ">" + roles.map(({ item, index }, i) => roleCard(item, rolesPath + "." + index, perks.byRole[i], Boolean(ev))).join("") + "</div>") +
      '<div class="closing"' + f(rolesPath) + "><span>" + LABELS.closingBefore + '</span><img src="' + logo(ctx, "dalLogoOnLight") + '" alt="' + LABELS.closingLogoAlt + '"><span>' + LABELS.closingAfter + "</span></div>";
    return innerPage(ctx, no, { key: "support", cls: "support", eyebrow: ev ? LABELS.supportEvent : LABELS.supportGeneral, body });
  }

  /* ---------- 8 contact ---------- */

  /** "@dal_htu", "dal_htu" or a profile URL -> "dal_htu"; "" when it is not a handle. */
  function instagramHandle(value) {
    const handle = F.toWesternDigits(value).trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
    return /^[A-Za-z0-9._]+$/.test(handle) ? handle : "";
  }

  /** The link of a contact, or "" when its value is not a usable address for its kind. */
  function contactLink(contact) {
    const value = F.toWesternDigits(contact.value).trim();
    if (contact.kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? "mailto:" + encodeURI(value) : "";
    if (contact.kind === "instagram") return instagramHandle(value) ? "https://www.instagram.com/" + instagramHandle(value) + "/" : "";
    if (contact.kind === "phone") return value.replace(/\D/g, "").length >= 6 ? "tel:" + value.replace(/[^\d+]/g, "") : "";
    return "";
  }

  /** Email, Instagram and phone contacts are links, so they stay clickable in the PDF. */
  function contactCard(contact, path) {
    const label = '<span class="k">' + t(contact.label) + "</span>";
    const value = F.toWesternDigits(contact.value);
    const href = contactLink(contact);
    const shown = href && contact.kind === "instagram" ? "@" + instagramHandle(value) : value;
    if (href) return '<a class="c" href="' + esc(href) + '"' + f(path) + ">" + label + '<bdi class="v" dir="ltr">' + esc(shown) + "</bdi></a>";
    return '<div class="c"' + f(path) + ">" + label + '<span class="v">' + t(value) + "</span></div>";
  }

  function contactPage(ctx, no) {
    const { p, ev } = ctx;
    const c = p.contact;
    const lead = ev ? F.fillEvent(c.leadEvent || c.leadGeneral, ev.name) : c.leadGeneral;
    const steps = kept(c.steps, (s) => s.title || s.text, M.LIMITS.steps[1]);
    const contacts = kept(c.contacts, (x) => x.value, M.LIMITS.contacts[1]);
    const deadline = F.gregorian(p.settings.deadline);
    const hijri = hijriLine(ctx, p.settings.deadline, true);
    const grid = contacts.length === 4 ? "1fr 1fr" : contacts.length === 1 ? "minmax(0,100mm)" : contacts.map((x) => (x.item.kind === "email" ? "1.5fr" : "1fr")).join(" ");
    const body =
      headline(c.headline, "contact.headline") +
      when(lead, '<p class="lead"' + f(ev && c.leadEvent ? "contact.leadEvent" : "contact.leadGeneral") + ">" + t(lead) + "</p>") +
      when(
        steps.length,
        '<ol class="steps"' + f("contact.steps.0.title") + when(steps.length !== 3, columns(steps.length)) + ">" +
          steps
            .map(({ item, index }, i) => {
              const path = "contact.steps." + index;
              return '<li><div class="n">' + (i + 1) + "</div><h4" + f(path + ".title") + ">" + t(item.title) + "</h4>" + when(item.text, "<p" + f(path + ".text") + ">" + t(item.text) + "</p>") + "</li>";
            })
            .join("") +
          "</ol>"
      ) +
      when(deadline, '<div class="deadline"' + f("settings.deadline") + '><span class="k">' + LABELS.deadline + "</span><b>" + F.rtl(deadline) + "</b>" + when(hijri, '<span class="hj">' + hijri + "</span>") + "</div>") +
      when(contacts.length, '<div class="contacts"' + f("contact.contacts") + ' style="grid-template-columns:' + grid + '">' + contacts.map(({ item, index }) => contactCard(item, "contact.contacts." + index + ".value")).join("") + "</div>") +
      '<div class="bye"' + f("contact.contacts") + '><img src="' + logo(ctx, "dalLogoOnDark") + '" alt=""><div class="t">' + LABELS.thanks + "</div></div>";
    return innerPage(ctx, no, { key: "contact", cls: "contact", dark: true, eyebrow: LABELS.contact, body });
  }

  /* ---------- public API ---------- */

  function renderError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  /** «مبادرة دال - <event name> - مقترح رعاية <year>»: the print view's title, so the name Chrome offers for the PDF. */
  function fileTitle(project, ev) {
    const clean = (value) => F.toWesternDigits(value).replace(NOT_IN_FILE_NAMES, " ").replace(/\s+/g, " ").trim();
    const year = clean(project.settings.year);
    return [clean(project.settings.initiativeName), ev ? clean(ev.name) : "", LABELS.proposalShort + when(year, " " + year)].filter(Boolean).join(" - ");
  }

  /**
   * Builds the pages of one export.
   * options: { type: "event" | "general", eventId, preparedFor, assetBase, resolveUrl }
   *   type        defaults to the project's last export choice
   *   eventId     an upcoming event; defaults to the saved choice, else the first upcoming event
   *   preparedFor sponsor name for the cover; defaults to the saved one, "" hides the line
   *   assetBase   where the bundled logos live, relative to the HTML page (default "assets/")
   *   resolveUrl  maps a stored photo or logo URL to the one to show (the editor passes blob URLs)
   * Returns { type, event, title, pages: [{ key, number, html }] }. Page numbers follow the pages
   * that are really there: no event page in the general export, no journey page without ticked events.
   */
  function build(project, options) {
    const p = M.normalize(project);
    const o = options || {};
    const type = o.type === "general" || o.type === "event" ? o.type : p.export.type;
    let ev = null;
    if (type === "event") {
      const upcoming = M.upcomingEvents(p);
      if (!upcoming.length) throw renderError("no-upcoming-event", "The project has no upcoming event to export.");
      const wanted = o.eventId || (upcoming.some((e) => e.id === p.export.eventId) ? p.export.eventId : upcoming[0].id);
      ev = upcoming.find((e) => e.id === wanted);
      if (!ev) throw renderError("event-not-found", 'No upcoming event with id "' + wanted + '".');
    }
    const eventPath = (event) => "events." + p.events.indexOf(event);
    const ctx = {
      p,
      ev,
      evPath: ev ? eventPath(ev) : "",
      eventPath,
      preparedFor: o.preparedFor != null ? String(o.preparedFor).trim() : p.export.preparedFor,
      assetBase: o.assetBase != null ? o.assetBase : "assets/",
      url: typeof o.resolveUrl === "function" ? o.resolveUrl : (src) => src,
      showHijri: p.settings.showHijri,
    };
    const builders = [["cover", coverPage], ["about", aboutPage]];
    if (M.journeyEvents(p).length) builders.push(["journey", journeyPage]);
    builders.push(["programs", programsPage]);
    if (ev) builders.push(["event", eventPage]);
    builders.push(["why", whyPage], ["support", supportPage], ["contact", contactPage]);
    const pages = builders.map(([key, builder], i) => ({ key, number: i + 1, html: builder(ctx, i + 1) }));
    return { type, event: ev, title: fileTitle(p, ev), pages };
  }

  /** Writes the pages into container (which becomes the .dal-doc root). options.only keeps one page, by key or number. */
  function mount(container, project, options) {
    const result = build(project, options);
    const only = options && options.only;
    const shown = only ? result.pages.filter((page) => page.key === only || String(page.number) === String(only)) : result.pages;
    container.classList.add("dal-doc");
    container.innerHTML = shown.map((page) => page.html).join("");
    return result;
  }

  Dal.render = { LABELS, build, mount, instagramHandle, contactLink };

  if (typeof module !== "undefined" && module.exports) module.exports = Dal.render;
})(typeof window !== "undefined" ? window : globalThis);
