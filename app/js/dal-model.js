/*
 * Dal.model: the project file format (.dal.json) and the values computed from it.
 * load() upgrades an older file (migration hook) and fills every missing field, so the renderer
 * and the editor never have to guard against partial data.
 * No DOM access: it also runs under Node for the unit tests.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});

  const FORMAT = "dal-proposal";
  const VERSION = 1;
  const MAX_ZOOM = 1.2;
  const MAX_JOURNEY_EVENTS = 4;

  /** Text lengths and list sizes from the brief. Lists are [min, max]. */
  const LIMITS = {
    eventName: 30,
    tagline: 70,
    description: 300,
    numberValue: 8,
    numberLabel: 30,
    programLine: 90,
    perk: 40,
    numbers: [3, 4],
    journeyEvents: [0, MAX_JOURNEY_EVENTS],
    programs: [2, 6],
    reasons: [2, 4],
    steps: [3, 3],
    contacts: [1, 4],
    phases: [0, 3],
    programme: [1, 8],
    highlights: [0, 3],
    roles: [1, 6],
    budget: [0, 8],
    zoom: [1, MAX_ZOOM],
  };

  /**
   * Migration hook. MIGRATIONS[n] upgrades a project from version n to n + 1.
   * Add an entry here whenever VERSION goes up; load() runs the chain.
   */
  const MIGRATIONS = {};

  function migrate(project) {
    let version = Number(project.version) || 1;
    if (version > VERSION) {
      const error = new Error("Project file version " + version + " is newer than this tool (" + VERSION + ").");
      error.code = "newer-version";
      throw error;
    }
    let current = project;
    while (version < VERSION) {
      const upgrade = MIGRATIONS[version];
      if (!upgrade) throw new Error("No migration from project version " + version + ".");
      current = upgrade(current);
      version += 1;
    }
    current.version = VERSION;
    return current;
  }

  /* ---------- normalisation ---------- */

  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const arr = (v) => (Array.isArray(v) ? v : []);
  const text = (v) => (v == null ? "" : String(v).trim());
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function number(v, fallback) {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  /** A JOD amount: a number, or null when it was left empty. */
  function amount(v) {
    if (v == null || v === "") return null;
    const digits = Dal.format ? Dal.format.toWesternDigits(v) : String(v);
    const n = typeof v === "number" ? v : Number(digits.replace(/[,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function dateValue(v) {
    const d = typeof v === "string" ? { start: v } : obj(v);
    return { start: text(d.start), end: text(d.end), hijri: text(d.hijri) };
  }

  /** A photo with its crop. x and y say where the frame sits in the spare part of the photo (0-1); zoom is 1-1.2. */
  function photo(v) {
    const p = obj(v);
    const src = text(p.src);
    if (!src) return null;
    const crop = obj(p.crop);
    return {
      src,
      crop: {
        x: clamp(number(crop.x, 0.5), 0, 1),
        y: clamp(number(crop.y, 0.5), 0, 1),
        zoom: clamp(number(crop.zoom, 1), 1, MAX_ZOOM),
      },
    };
  }

  function role(v, index) {
    const r = obj(v);
    return {
      id: text(r.id) || "role-" + (index + 1),
      name: text(r.name),
      covers: text(r.covers),
      kind: r.kind === "inkind" ? "inkind" : "cash",
      amount: amount(r.amount),
      perks: arr(r.perks).map(text).filter(Boolean),
      status: r.status === "taken" ? "taken" : "available",
    };
  }

  function event(v, index) {
    const e = obj(v);
    const after = obj(e.after);
    return {
      id: text(e.id) || "evt-" + (index + 1),
      status: e.status === "done" ? "done" : "upcoming",
      name: text(e.name),
      date: dateValue(e.date),
      tagline: text(e.tagline),
      lead: text(e.lead),
      description: text(e.description),
      place: text(e.place),
      audience: text(e.audience),
      expectedAttendance: text(e.expectedAttendance),
      phases: arr(e.phases).map((p) => ({ label: text(obj(p).label), date: dateValue(obj(p).date) })),
      programme: arr(e.programme).map((p) => ({ date: dateValue(obj(p).date), title: text(obj(p).title), note: text(obj(p).note) })),
      highlights: arr(e.highlights).map((h) => ({ title: text(obj(h).title), text: text(obj(h).text) })),
      photo: photo(e.photo),
      roles: arr(e.roles).map(role),
      budget: arr(e.budget).map((b) => ({ item: text(obj(b).item), amount: amount(obj(b).amount) })),
      after: {
        attendance: text(after.attendance),
        result: text(after.result),
        photo: photo(after.photo),
        sponsors: arr(after.sponsors).map((s) => ({ name: text(obj(s).name), logo: text(obj(s).logo), public: obj(s).public === true })),
        showInJourney: after.showInJourney === true,
      },
    };
  }

  function shape(raw) {
    const p = obj(raw);
    const settings = obj(p.settings);
    const brand = obj(p.brand);
    const about = obj(p.about);
    const programs = obj(p.programs);
    const why = obj(p.why);
    const support = obj(p.support);
    const contact = obj(p.contact);
    const exportChoice = obj(p.export);
    const titled = (v) => ({ title: text(obj(v).title), text: text(obj(v).text) });
    return {
      format: FORMAT,
      version: VERSION,
      settings: {
        initiativeName: text(settings.initiativeName),
        universityName: text(settings.universityName),
        city: text(settings.city),
        instagram: text(settings.instagram),
        year: text(settings.year),
        deadline: dateValue(settings.deadline),
        showHijri: settings.showHijri !== false,
      },
      brand: {
        dalLogoOnLight: text(brand.dalLogoOnLight),
        dalLogoOnDark: text(brand.dalLogoOnDark),
        htuLogoOnLight: text(brand.htuLogoOnLight),
        htuLogoOnDark: text(brand.htuLogoOnDark),
        coverPhoto: photo(brand.coverPhoto),
      },
      about: {
        headline: text(about.headline),
        lead: text(about.lead),
        description: text(about.description),
        photo: photo(about.photo),
        numbers: arr(about.numbers).map((n) => ({ value: text(obj(n).value), label: text(obj(n).label) })),
        asOf: text(about.asOf),
        universityTitle: text(about.universityTitle),
        universityText: text(about.universityText),
      },
      journey: { headline: text(obj(p.journey).headline) },
      programs: {
        headline: text(programs.headline),
        lead: text(programs.lead),
        items: arr(programs.items).map((it) => ({ name: text(obj(it).name), line: text(obj(it).line), photo: photo(obj(it).photo) })),
      },
      why: {
        headline: text(why.headline),
        photo: photo(why.photo),
        reasons: arr(why.reasons).map(titled),
      },
      support: {
        headlineGeneral: text(support.headlineGeneral),
        headlineEvent: text(support.headlineEvent),
        lead: text(support.lead),
        ways: arr(support.ways).map(role),
      },
      perks: arr(p.perks).map((k, i) => ({ id: text(obj(k).id) || "perk-" + (i + 1), text: text(obj(k).text) })),
      contact: {
        headline: text(contact.headline),
        leadGeneral: text(contact.leadGeneral),
        leadEvent: text(contact.leadEvent),
        steps: arr(contact.steps).map(titled),
        contacts: arr(contact.contacts).map((c) => {
          const kind = text(obj(c).kind);
          return { label: text(obj(c).label), value: text(obj(c).value), kind: ["email", "instagram", "phone"].includes(kind) ? kind : "text" };
        }),
      },
      events: arr(p.events).map(event),
      export: {
        type: exportChoice.type === "general" ? "general" : "event",
        eventId: text(exportChoice.eventId),
        preparedFor: text(exportChoice.preparedFor),
      },
    };
  }

  /* ---------- sample flags ---------- */

  /*
   * Any object of a project may carry `_sample`: the names of its own fields that still hold
   * sample content. The editor shows «مثال» on them and removes a name once its field is edited.
   * A date value and a photo count as one field each.
   */
  const SAMPLE_KEY = "_sample";
  const NOT_CONTENT = new Set(["id", "status", "kind", "format", "version", "type", "eventId"]);

  const isValueObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v) && ("src" in v || "start" in v);

  function isContent(owner, key) {
    if (NOT_CONTENT.has(key) || key === SAMPLE_KEY) return false;
    const value = owner[key];
    if (typeof value === "string") return value !== "";
    if (typeof value === "number") return true;
    return isValueObject(value) && Boolean(value.src || value.start);
  }

  function copySampleFlags(raw, out) {
    if (!raw || typeof raw !== "object" || !out || typeof out !== "object" || isValueObject(out)) return;
    if (Array.isArray(out)) {
      if (Array.isArray(raw)) out.forEach((item, i) => copySampleFlags(raw[i], item));
      return;
    }
    if (Array.isArray(raw[SAMPLE_KEY])) {
      const flags = raw[SAMPLE_KEY].filter((key, i, all) => typeof key === "string" && all.indexOf(key) === i && isContent(out, key));
      if (flags.length) out[SAMPLE_KEY] = flags;
    }
    Object.keys(out).forEach((key) => {
      if (key !== SAMPLE_KEY) copySampleFlags(raw[key], out[key]);
    });
  }

  /** Marks every filled content field under node as sample content. Used to build the bundled sample. */
  function markSample(node) {
    if (Array.isArray(node)) {
      node.forEach(markSample);
    } else if (node && typeof node === "object" && !isValueObject(node)) {
      const flags = Object.keys(node).filter((key) => isContent(node, key));
      if (flags.length) node[SAMPLE_KEY] = flags;
      else delete node[SAMPLE_KEY];
      Object.keys(node).forEach((key) => {
        if (key !== SAMPLE_KEY) markSample(node[key]);
      });
    }
    return node;
  }

  function isSample(owner, key) {
    return Boolean(owner) && Array.isArray(owner[SAMPLE_KEY]) && owner[SAMPLE_KEY].includes(key);
  }

  function clearSample(owner, key) {
    if (!isSample(owner, key)) return;
    owner[SAMPLE_KEY] = owner[SAMPLE_KEY].filter((name) => name !== key);
    if (!owner[SAMPLE_KEY].length) delete owner[SAMPLE_KEY];
  }

  /** How many fields under node still hold sample content. */
  function countSample(node) {
    if (Array.isArray(node)) return node.reduce((sum, item) => sum + countSample(item), 0);
    if (!node || typeof node !== "object" || isValueObject(node)) return 0;
    const own = Array.isArray(node[SAMPLE_KEY]) ? node[SAMPLE_KEY].length : 0;
    return Object.keys(node).reduce((sum, key) => (key === SAMPLE_KEY ? sum : sum + countSample(node[key])), own);
  }

  /* ---------- loading and copying ---------- */

  /** Deep copy of plain data. Strings (the embedded photos) are shared, so it is cheap. */
  function clone(value) {
    if (Array.isArray(value)) return value.map(clone);
    if (value && typeof value === "object") {
      const copy = {};
      Object.keys(value).forEach((key) => {
        copy[key] = clone(value[key]);
      });
      return copy;
    }
    return value;
  }

  /** Any project-like object -> a complete project. Missing fields get defaults; sample flags are kept. */
  function normalize(raw) {
    const project = shape(raw);
    copySampleFlags(raw, project);
    return project;
  }

  /** Raw file content (object or JSON text) -> a complete, current-version project. */
  function load(raw) {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("A project file must be a JSON object.");
    return normalize(migrate(clone(parsed)));
  }

  let uidCount = 0;

  /** A new id that no item of this session has. */
  function uid(prefix) {
    uidCount += 1;
    return prefix + "-" + Date.now().toString(36) + uidCount.toString(36);
  }

  /** Empty items for the lists of a project, in the shape normalize() produces. */
  const blank = {
    event: (status) => event({ id: uid("evt"), status }, 0),
    role: () => role({ id: uid("role") }, 0),
    perk: () => ({ id: uid("perk"), text: "" }),
    number: () => ({ value: "", label: "" }),
    program: () => ({ name: "", line: "", photo: null }),
    reason: () => ({ title: "", text: "" }),
    contact: () => ({ label: "", value: "", kind: "text" }),
    phase: () => ({ label: "", date: dateValue() }),
    programmeItem: () => ({ date: dateValue(), title: "", note: "" }),
    highlight: () => ({ title: "", text: "" }),
    budgetItem: () => ({ item: "", amount: null }),
    sponsor: () => ({ name: "", logo: "", public: false }),
  };

  /**
   * «نسخة لعام جديد»: a copy for the next year. Everything stays except the upcoming events;
   * the year goes up by one and the export choice is reset.
   */
  function newYearCopy(project) {
    const copy = normalize(clone(project));
    copy.events = copy.events.filter((ev) => ev.status === "done");
    if (/^\d{4}$/.test(copy.settings.year)) {
      copy.settings.year = String(Number(copy.settings.year) + 1);
      clearSample(copy.settings, "year");
    }
    copy.export = { type: "general", eventId: "", preparedFor: "" };
    return copy;
  }

  /* ---------- computed values ---------- */

  const startOf = (ev) => ev.date.start || "";

  function upcomingEvents(project) {
    return project.events.filter((ev) => ev.status === "upcoming");
  }

  function doneEvents(project) {
    return project.events.filter((ev) => ev.status === "done").sort((a, b) => startOf(a).localeCompare(startOf(b)));
  }

  function findEvent(project, id) {
    return project.events.find((ev) => ev.id === id) || null;
  }

  /** Cash need of an event: the amounts of its cash roles, taken ones included. */
  function cashTotal(ev) {
    return ev.roles.filter((r) => r.kind === "cash").reduce((sum, r) => sum + (r.amount || 0), 0);
  }

  function budgetTotal(ev) {
    return ev.budget.reduce((sum, b) => sum + (b.amount || 0), 0);
  }

  /** First and last day of the programme of an event, or null when no item has a date. */
  function programmeSpan(ev) {
    const days = [];
    ev.programme.forEach((item) => {
      if (item.date.start) days.push(item.date.start);
      if (item.date.end) days.push(item.date.end);
    });
    days.sort();
    if (!days.length) return null;
    return { start: days[0], end: days[days.length - 1] === days[0] ? "" : days[days.length - 1], hijri: "" };
  }

  /** The first and last day of an event: its own date, or the span of its programme when the date is empty. */
  function eventSpan(ev) {
    if (ev.date.start) return ev.date;
    return programmeSpan(ev) || { start: "", end: "", hijri: "" };
  }

  /** Marks an event upcoming or done. A finished event takes its date range from its programme. */
  function setEventStatus(ev, status) {
    ev.status = status === "done" ? "done" : "upcoming";
    const span = ev.status === "done" ? programmeSpan(ev) : null;
    if (span && (span.start !== ev.date.start || span.end !== ev.date.end)) ev.date = span;
    return ev;
  }

  /** A done event can go on the journey page once it has a date, a result line and a photo. */
  function journeyReady(ev) {
    return ev.status === "done" && Boolean(ev.date.start && ev.after.result && ev.after.photo);
  }

  /** How many done events are ticked «إظهار في مسيرتنا». */
  function journeyTicked(project) {
    return project.events.filter((ev) => ev.status === "done" && ev.after.showInJourney).length;
  }

  /** Date pills of the cover: the phases, else the first programme item, else the event date. */
  function coverPills(ev) {
    const phases = ev.phases.filter((p) => p.date.start).slice(0, LIMITS.phases[1]);
    if (phases.length) return phases;
    const first = ev.programme.find((item) => item.date.start);
    if (first) return [{ label: first.title, date: first.date }];
    const span = eventSpan(ev);
    return span.start ? [{ label: "", date: span }] : [];
  }

  /**
   * Perks ticked on every role are shown once as common; the rest stay on their role card.
   * With a single role every perk stays on its card. Order follows the shared perk list.
   */
  function splitPerks(roles, perks) {
    const ticked = roles.map((r) => new Set(r.perks));
    const common = roles.length > 1 ? perks.filter((k) => k.text && ticked.every((set) => set.has(k.id))) : [];
    const commonIds = new Set(common.map((k) => k.id));
    return {
      common: common.map((k) => k.text),
      byRole: ticked.map((set) => perks.filter((k) => k.text && set.has(k.id) && !commonIds.has(k.id)).map((k) => k.text)),
    };
  }

  /** Done events shown on the journey page, oldest first: ticked, with a result line and a photo. At most 4 (the latest). */
  function journeyEvents(project) {
    const shown = doneEvents(project).filter((ev) => ev.after.showInJourney && ev.after.result && ev.after.photo && ev.date.start);
    return shown.slice(Math.max(0, shown.length - MAX_JOURNEY_EVENTS));
  }

  function publicSponsorsOf(ev) {
    return ev.after.sponsors.filter((s) => s.public && s.name);
  }

  /** Every public sponsor of a done event, once each (by name), oldest event first. */
  function publicSponsors(project) {
    const byName = new Map();
    doneEvents(project).forEach((ev) => {
      publicSponsorsOf(ev).forEach((s) => {
        const key = s.name.toLocaleLowerCase();
        const known = byName.get(key);
        if (!known) byName.set(key, { name: s.name, logo: s.logo });
        else if (!known.logo && s.logo) known.logo = s.logo;
      });
    });
    return Array.from(byName.values());
  }

  Dal.model = {
    FORMAT,
    VERSION,
    LIMITS,
    MIGRATIONS,
    MAX_ZOOM,
    MAX_JOURNEY_EVENTS,
    SAMPLE_KEY,
    migrate,
    normalize,
    load,
    clone,
    uid,
    blank,
    newYearCopy,
    markSample,
    isSample,
    clearSample,
    countSample,
    programmeSpan,
    setEventStatus,
    journeyReady,
    journeyTicked,
    upcomingEvents,
    doneEvents,
    findEvent,
    cashTotal,
    budgetTotal,
    eventSpan,
    coverPills,
    splitPerks,
    journeyEvents,
    publicSponsorsOf,
    publicSponsors,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Dal.model;
})(typeof window !== "undefined" ? window : globalThis);
