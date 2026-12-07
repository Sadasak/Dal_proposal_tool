/*
 * Ink check: looks for text lines that touch the line below them.
 *
 *   node tests/typography.test.js
 *
 * It opens the print view of the stress project (every text at its limit, names that wrap to two
 * lines), of the sample and of the one-day lecture in headless Chrome. For every text line it draws
 * the same text with the same font on a canvas and reads the pixels to find where the ink really
 * starts and ends (the tails and dots Thmanyah draws below a line, the hamza and tall letters above
 * it). Two lines of the same block or card must keep MIN_GAP_MM of clear space between the lowest
 * ink of the upper line and the highest ink of the lower one.
 *
 * Writes tests/out/typography-results.json.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { launch } = require("./tools/chrome.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "tests/out");
const PRINT_URL = "file://" + encodeURI(ROOT) + "/app/print.html";
const MIN_GAP_MM = 0.1;

const STRESS = "tests/stress.dal.json";
const SAMPLE = "app/sample/sample.dal.json";
const LECTURE = "tests/one-day-lecture.dal.json";
const WRAPPED_NAMES = [".cover h1", ".inner h2", ".journey h4", ".prog h4", ".reason h4", ".role h4", ".highlight .hk", ".steps h4"];
// worstCase: every text of the project is replaced by words with the deepest tails and the tallest marks.
const CASES = [
  { name: "stress, event", project: STRESS, type: "event", wraps: WRAPPED_NAMES },
  { name: "stress, event, worst-case letters", project: STRESS, type: "event", wraps: WRAPPED_NAMES, worstCase: true },
  { name: "stress, general", project: STRESS, type: "general", wraps: [".cover h1", ".role h4"] },
  { name: "stress, general, worst-case letters", project: STRESS, type: "general", wraps: [".cover h1", ".role h4"], worstCase: true },
  { name: "sample, event", project: SAMPLE, type: "event", wraps: [] },
  { name: "sample, event, worst-case letters", project: SAMPLE, type: "event", wraps: [], worstCase: true },
  { name: "sample, general", project: SAMPLE, type: "general", wraps: [] },
  { name: "lecture, event", project: LECTURE, type: "event", wraps: [] },
  { name: "lecture, event, worst-case letters", project: LECTURE, type: "event", wraps: [], worstCase: true },
];
const VERBOSE = process.env.DAL_INK_VERBOSE === "1";

// Words whose letters reach furthest below the line (ي ج ع ق ى) and above it (أ إ آ ل ط ك, لأ).
// Names, which are set in Thmanyah, must also clear a shadda or a tanween on a tall letter (زكّاها, أهلًا).
const TAILS_AND_TALL = ["راعي", "لأهل", "على", "الطالب", "يجمع", "القرآن", "في", "لأولي", "الحجّ", "إلى"];
const WITH_MARKS = ["راعي", "لأهل", "على", "أهلًا", "يجمع", "زكّاها", "في", "القرآن", "الحجّ", "إلى"];
const NAME_KEYS = ["name", "headline", "headlineGeneral", "headlineEvent", "universityTitle", "initiativeName"];
const NAME_TITLES = /\.(reasons|steps|highlights)\.\d+\.title$/;
const EVENT_TOKEN = "{الفعالية}";
const SHORTEST_REPLACED = 9;

const NOT_TEXT = ["id", "src", "logo", "value", "kind", "status", "start", "end", "hijri", "asOf", "instagram", "year"];
const NAME_GROWTH = 6;

/** The same amount of text in worst-case words. A name grows a little, so it still wraps; other texts never grow. */
function worstText(text, isName) {
  if (text.length < SHORTEST_REPLACED || !/[\u0621-\u064A]/.test(text)) return text;
  const words = isName ? WITH_MARKS : TAILS_AND_TALL;
  let out = words[0];
  for (let i = 1; isName ? out.length < text.length + NAME_GROWTH : out.length + 1 + words[i % words.length].length <= text.length; i += 1) out += " " + words[i % words.length];
  return out;
}

/** Replaces every text of a project in place. Photos, ids, dates and contact values stay. */
function worstProject(node, trail) {
  Object.keys(node).forEach((key) => {
    const value = node[key];
    const here = trail + "." + key;
    if (value && typeof value === "object") {
      worstProject(value, here);
    } else if (typeof value === "string" && key !== "_sample" && !NOT_TEXT.includes(key)) {
      // A sponsor's name is set in Alexandria. A lead is too, so it drops the event name, which is a Thmanyah name.
      const isName = (NAME_KEYS.includes(key) && !/\.sponsors\.\d+\.name$/.test(here)) || NAME_TITLES.test(here);
      const parts = /^lead/.test(key) ? [value.split(EVENT_TOKEN).join(" ")] : value.split(EVENT_TOKEN);
      node[key] = parts.map((part) => worstText(part.trim(), isName)).join(" " + EVENT_TOKEN + " ").trim();
    }
  });
  return node;
}

/**
 * Runs inside the page. Returns { pairs, tight, lines }:
 *   pairs  how many pairs of adjacent lines were measured
 *   tight  the pairs with less than minGapMm between their ink, smallest gap first
 *   kinds  the smallest gap of every kind of pair ("h4 > p" ...), smallest first
 *   lines  for each selector in wrapSelectors, the largest number of lines one such element has
 */
function inkScan(minGapMm, wrapSelectors) {
  const SCALE = 3; // canvas pixels per CSS pixel, so ink edges are found to a third of a pixel
  const ALPHA = 48;
  const CARDS = ".role, .reason, .prog, .journey > li, .stat, .fact, .steps > li, .contacts .c, .highlight, .uni, .total, .split, .deadline, .datecard, .timeline > li, .pill, .chip, .legend > li, .logo-cell, .prepared, .foot, .bye, .closing, .common";
  const pxPerMm = document.querySelector(".page").getBoundingClientRect().width / 210;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const baselines = new Map();
  const inks = new Map();
  const fontOf = (style) => style.fontStyle + " " + style.fontWeight + " " + style.fontSize + " " + style.fontFamily;

  /** Distance from the top of a text box to its baseline, as Chrome lays out this font. */
  function baselineOffset(style) {
    const font = fontOf(style);
    if (!baselines.has(font)) {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;line-height:normal;font:" + font;
      probe.innerHTML = '<span>س</span><span style="display:inline-block;width:0;height:0"></span>';
      document.body.append(probe);
      baselines.set(font, probe.lastChild.getBoundingClientRect().bottom - probe.firstChild.getClientRects()[0].top);
      probe.remove();
    }
    return baselines.get(font);
  }

  /** How far the ink of this text reaches above and below its baseline, read from drawn pixels. */
  function inkOf(text, style) {
    const font = fontOf(style);
    const key = font + "|" + style.direction + "|" + text;
    if (inks.has(key)) return inks.get(key);
    const size = parseFloat(style.fontSize);
    context.font = font;
    const pad = Math.ceil(size * 1.5);
    canvas.width = Math.ceil((context.measureText(text).width + 2 * pad) * SCALE);
    canvas.height = Math.ceil(size * 4.4 * SCALE);
    context.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    context.font = font;
    context.direction = style.direction;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    const baseline = size * 2.4;
    context.fillText(text, pad, baseline);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let top = -1;
    let bottom = -1;
    for (let y = 0; y < canvas.height; y += 1) {
      const rowEnd = (y + 1) * canvas.width * 4;
      for (let i = y * canvas.width * 4 + 3; i < rowEnd; i += 4) {
        if (data[i] > ALPHA) {
          if (top < 0) top = y;
          bottom = y;
          break;
        }
      }
    }
    const ink = top < 0 ? null : { ascent: baseline - top / SCALE, descent: (bottom + 1) / SCALE - baseline };
    inks.set(key, ink);
    return ink;
  }

  function nameOf(element) {
    const own = element.tagName.toLowerCase() + (element.classList.length ? "." + element.classList[0] : "");
    const parent = element.parentElement;
    const plain = ["bdi", "span", "b", "small"].includes(element.tagName.toLowerCase()) && !element.classList.length;
    return plain && parent ? nameOf(parent) + " " + own : own;
  }

  /** Every piece of text that sits on one line, with the top and bottom of its ink. */
  function linesOf(page) {
    const lines = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      const parent = node.parentElement;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden") continue;
      let current = null;
      for (const word of node.data.matchAll(/\S+/g)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const rect = range.getClientRects()[0];
        if (!rect || !rect.width) continue;
        if (current && Math.abs(rect.top - current.top) < 1) {
          current.end = word.index + word[0].length;
          current.left = Math.min(current.left, rect.left);
          current.right = Math.max(current.right, rect.right);
        } else {
          current = { node, parent, style, start: word.index, end: word.index + word[0].length, top: rect.top, left: rect.left, right: rect.right };
          lines.push(current);
        }
      }
    }
    return lines
      .map((line) => {
        const text = line.node.data.slice(line.start, line.end);
        const ink = inkOf(text, line.style);
        if (!ink) return null;
        const baseline = line.top + baselineOffset(line.style);
        return {
          text,
          parent: line.parent,
          card: line.parent.closest(CARDS) || line.parent.closest(".head, .content, .page"),
          name: nameOf(line.parent),
          size: parseFloat(line.style.fontSize),
          left: line.left,
          right: line.right,
          baseline,
          inkTop: baseline - ink.ascent,
          inkBottom: baseline + ink.descent,
        };
      })
      .filter(Boolean);
  }

  const tight = [];
  const kinds = new Map();
  let pairs = 0;
  document.querySelectorAll(".page").forEach((page) => {
    const lines = linesOf(page);
    lines.forEach((upper) => {
      const below = lines.filter((lower) => lower.card === upper.card && lower.baseline > upper.baseline + 0.3 * Math.min(upper.size, lower.size) && Math.min(upper.right, lower.right) - Math.max(upper.left, lower.left) > 0);
      if (!below.length) return;
      const nearest = Math.min(...below.map((lower) => lower.baseline));
      const next = below.filter((lower) => lower.baseline - nearest < 1).sort((a, b) => a.inkTop - b.inkTop)[0];
      const gapMm = (next.inkTop - upper.inkBottom) / pxPerMm;
      const kind = upper.parent === next.parent ? upper.name + " (wrapped)" : upper.name + " > " + next.name;
      pairs += 1;
      if (!kinds.has(kind) || kinds.get(kind) > gapMm) kinds.set(kind, gapMm);
      if (gapMm < minGapMm) tight.push({ page: page.dataset.page, kind, gapMm: Math.round(gapMm * 100) / 100, upper: upper.text.slice(0, 40), lower: next.text.slice(0, 40) });
    });
  });

  const lineCounts = {};
  wrapSelectors.forEach((selector) => {
    lineCounts[selector] = 0;
    document.querySelectorAll(selector).forEach((element) => {
      const tops = new Set();
      const range = document.createRange();
      range.selectNodeContents(element);
      Array.from(range.getClientRects()).forEach((rect) => rect.width && tops.add(Math.round(rect.top)));
      lineCounts[selector] = Math.max(lineCounts[selector], tops.size);
    });
  });

  tight.sort((a, b) => a.gapMm - b.gapMm);
  const smallest = Array.from(kinds, ([kind, gapMm]) => ({ kind, gapMm: Math.round(gapMm * 100) / 100 })).sort((a, b) => a.gapMm - b.gapMm);
  return JSON.stringify({ pairs, tight, kinds: smallest, lines: lineCounts });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launch({ width: 1000, height: 1200 });
  const results = [];
  let failed = 0;
  try {
    for (const item of CASES) {
      // print.html loads a project as a script (window.DAL_PROJECT_FILE = ...), which needs no browser flag.
      let file = item.project.replace(/\.json$/, ".js");
      if (item.worstCase) {
        const project = worstProject(JSON.parse(fs.readFileSync(path.join(ROOT, item.project), "utf8")), "");
        file = "tests/out/" + path.basename(item.project, ".dal.json") + "-worst.dal.js";
        fs.writeFileSync(path.join(ROOT, file), "window.DAL_PROJECT_FILE = " + JSON.stringify(project) + ";\n");
      }
      const page = await browser.newPage(PRINT_URL + "?project=" + encodeURIComponent(path.relative(path.join(ROOT, "app"), path.join(ROOT, file))) + "&type=" + item.type);
      await page.waitFor("document.documentElement.dataset.state === 'ready' || document.documentElement.dataset.state === 'error'", 30000, "the print view of " + item.name);
      const state = await page.evaluate("document.documentElement.dataset.state");
      const scan = state === "ready" ? JSON.parse(await page.evaluate("(" + inkScan.toString() + ")(" + MIN_GAP_MM + ", " + JSON.stringify(item.wraps) + ")")) : { pairs: 0, tight: [], kinds: [], lines: {} };
      await page.close();
      const unwrapped = item.wraps.filter((selector) => !(scan.lines[selector] >= 2));
      const ok = state === "ready" && scan.pairs > 0 && scan.tight.length === 0 && unwrapped.length === 0;
      failed += ok ? 0 : 1;
      results.push({ name: item.name, ok, pairs: scan.pairs, tight: scan.tight, smallest: scan.kinds.slice(0, 12), lines: scan.lines });
      const closest = scan.kinds[0] ? "closest: " + scan.kinds[0].kind + " " + scan.kinds[0].gapMm + " mm" : "no pairs";
      console.log("  " + (ok ? "ok  " : "FAIL") + " " + item.name + ": " + scan.pairs + " pairs of adjacent lines, " + scan.tight.length + " closer than " + MIN_GAP_MM + " mm; " + closest);
      if (state !== "ready") console.log("       the print view did not render");
      if (unwrapped.length) console.log("       expected two lines but found one in: " + unwrapped.join(", "));
      scan.tight.slice(0, VERBOSE ? 0 : 25).forEach((pair) => console.log("       " + pair.gapMm + " mm  page " + pair.page + "  " + pair.kind + "  «" + pair.upper + "» / «" + pair.lower + "»"));
      if (VERBOSE) scan.kinds.forEach((kind) => console.log("       " + String(kind.gapMm).padStart(6) + " mm  " + kind.kind));
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, "typography-results.json"), JSON.stringify({ minGapMm: MIN_GAP_MM, results }, null, 2) + "\n");
  console.log(results.length - failed + " of " + results.length + " ink checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("ink checks could not run: " + error.message);
  process.exit(1);
});
