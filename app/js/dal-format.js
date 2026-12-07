/*
 * Dal.format: the text rules that apply on every page.
 * Western digits, thousands separators, Arabic month names, Hijri dates (Umm al-Qura through Intl)
 * and bidi isolation of Latin runs and numbers inside Arabic lines.
 * Pure functions with no DOM access, so they also run under Node for the unit tests.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});

  const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  const EVENT_TOKEN = "{الفعالية}";
  const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function str(value) {
    return value == null ? "" : String(value);
  }

  /** Arabic-Indic and Persian digits become 0-9; their separators become "," and "." between digits. */
  function toWesternDigits(value) {
    return str(value)
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/(\d)\u066C(?=\d)/g, "$1,")
      .replace(/(\d)\u066B(?=\d)/g, "$1.");
  }

  function escapeHtml(value) {
    return str(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
  }

  /** 1500 -> "1,500". Returns "" for anything that is not a finite number. */
  function groupThousands(value) {
    const n = typeof value === "number" ? value : Number(toWesternDigits(value).replace(/,/g, ""));
    if (value === "" || value == null || !Number.isFinite(n)) return "";
    return n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  }

  /** A typed head count: "1200+" -> "1,200+". Anything that is not just digits and a plus stays as typed. */
  function formatCount(value) {
    const text = toWesternDigits(value).trim();
    const m = /^(\+?)(\d{4,})(\+?)$/.exec(text);
    return m ? m[1] + groupThousands(Number(m[2])) + m[3] : text;
  }

  function twoDigits(n) {
    return String(n).padStart(2, "0");
  }

  /* ---------- dates ---------- */

  function parseIsoDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toWesternDigits(iso).trim());
    if (!m) return null;
    const parts = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
    const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12));
    const real = date.getUTCFullYear() === parts.y && date.getUTCMonth() === parts.m - 1 && date.getUTCDate() === parts.d;
    return real ? parts : null;
  }

  function toIso(parts) {
    return parts.y + "-" + twoDigits(parts.m) + "-" + twoDigits(parts.d);
  }

  function utcNoon(parts) {
    return new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12));
  }

  /** Reads a stored date value ({start, end?, hijri?} or a bare ISO string) as {a, b}; b is null for one day. */
  function dateSpan(value) {
    const v = typeof value === "string" ? { start: value } : value || {};
    const a = parseIsoDate(v.start);
    let b = parseIsoDate(v.end);
    if (!a) return { a: null, b: null };
    if (b && toIso(b) <= toIso(a)) b = null;
    return { a, b };
  }

  function dayMonth(parts, withYear) {
    return parts.d + " " + MONTHS[parts.m - 1] + (withYear ? " " + parts.y : "");
  }

  /**
   * "4 ديسمبر 2025", "9–10 ديسمبر", "28 نوفمبر – 2 ديسمبر 2026".
   * opts.year === false leaves the year out, unless the range crosses a year.
   */
  function gregorian(value, opts) {
    const withYear = !opts || opts.year !== false;
    const { a, b } = dateSpan(value);
    if (!a) return "";
    if (!b) return dayMonth(a, withYear);
    if (a.y !== b.y) return dayMonth(a, true) + " – " + dayMonth(b, true);
    if (a.m !== b.m) return dayMonth(a, false) + " – " + dayMonth(b, withYear);
    return a.d + "–" + b.d + " " + MONTHS[a.m - 1] + (withYear ? " " + a.y : "");
  }

  /** "2026-12" -> "ديسمبر 2026". */
  function monthYear(value) {
    const m = /^(\d{4})-(\d{2})/.exec(toWesternDigits(value).trim());
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return "";
    return MONTHS[Number(m[2]) - 1] + " " + Number(m[1]);
  }

  let hijriFormatter = null;

  /** Hijri text for a date value: the hand-typed override when there is one, else Umm al-Qura from Intl. */
  function hijri(value) {
    const override = toWesternDigits(value && typeof value === "object" ? value.hijri : "").trim();
    if (override) return override;
    const { a, b } = dateSpan(value);
    if (!a) return "";
    if (!hijriFormatter) {
      hijriFormatter = new Intl.DateTimeFormat("ar-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    }
    const text = b ? hijriFormatter.formatRange(utcNoon(a), utcNoon(b)) : hijriFormatter.format(utcNoon(a));
    return text.replace(/[\u200e\u200f\u061c]/g, "");
  }

  /* ---------- bidi isolation ---------- */

  const LATIN = "A-Za-z\\u00C0-\\u024F";
  const HAS_LATIN = new RegExp("[" + LATIN + "]");
  const TOKEN = new RegExp("[@#+\\-]?[" + LATIN + "0-9][" + LATIN + "0-9_.,@:/?=&%#~+'\\-]*", "g");
  const TRAILING_PUNCTUATION = /[.,:;!?'\-]+$/;
  const LATIN_JOINER = /^(?:[ \u00A0]|[ \u00A0][\-–—&\/|·][ \u00A0]|[,:][ \u00A0])$/;
  const SPACE = /^[ \u00A0]$/;
  const PHONE_LIKE_DIGITS = 7;

  /**
   * Finds the left-to-right runs of a text: Latin phrases, emails, URLs, handles and numbers.
   * A Latin phrase keeps its following words and numbers ("Al Hussein Technical University", "Web 3.0").
   * Numbers separated by spaces stay separate (so "9 – 10" keeps the Arabic order) unless together
   * they look like a phone number.
   */
  function ltrRuns(text) {
    const runs = [];
    let current = null;
    const flush = () => {
      if (!current) return;
      const digits = text.slice(current.start, current.end).replace(/\D/g, "").length;
      if (current.hasLatin || current.parts.length === 1 || digits >= PHONE_LIKE_DIGITS) {
        runs.push({ start: current.start, end: current.end });
      } else {
        current.parts.forEach((part) => runs.push(part));
      }
      current = null;
    };
    TOKEN.lastIndex = 0;
    let match;
    while ((match = TOKEN.exec(text))) {
      const token = match[0].replace(TRAILING_PUNCTUATION, "");
      const start = match.index;
      const end = start + token.length;
      TOKEN.lastIndex = Math.max(end, start + 1);
      if (!token || !/[A-Za-z0-9\u00C0-\u024F]/.test(token)) continue;
      const hasLatin = HAS_LATIN.test(token);
      const gap = current ? text.slice(current.end, start) : "";
      const joins = current && (current.hasLatin ? (hasLatin ? LATIN_JOINER.test(gap) : SPACE.test(gap)) : !hasLatin && SPACE.test(gap));
      if (joins) {
        current.end = end;
        current.parts.push({ start, end });
      } else {
        flush();
        current = { start, end, hasLatin, parts: [{ start, end }] };
      }
    }
    flush();
    return runs;
  }

  function ltr(value) {
    const text = toWesternDigits(value);
    return text ? '<bdi dir="ltr">' + escapeHtml(text) + "</bdi>" : "";
  }

  function rtl(value) {
    const text = toWesternDigits(value);
    return text ? '<bdi dir="rtl">' + escapeHtml(text) + "</bdi>" : "";
  }

  /** Free text typed by the team -> safe HTML with Western digits and every left-to-right run isolated. */
  function text(value) {
    const source = toWesternDigits(value);
    let html = "";
    let cursor = 0;
    ltrRuns(source).forEach((run) => {
      html += escapeHtml(source.slice(cursor, run.start)) + '<bdi dir="ltr">' + escapeHtml(source.slice(run.start, run.end)) + "</bdi>";
      cursor = run.end;
    });
    html += escapeHtml(source.slice(cursor));
    return html.replace(/\r?\n/g, "<br>");
  }

  /** Puts the event name where a text says {الفعالية}. */
  function fillEvent(template, eventName) {
    return str(template).split(EVENT_TOKEN).join(str(eventName));
  }

  Dal.format = {
    MONTHS,
    EVENT_TOKEN,
    toWesternDigits,
    escapeHtml,
    groupThousands,
    formatCount,
    twoDigits,
    parseIsoDate,
    dateSpan,
    gregorian,
    monthYear,
    hijri,
    ltrRuns,
    ltr,
    rtl,
    text,
    fillEvent,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Dal.format;
})(typeof window !== "undefined" ? window : globalThis);
