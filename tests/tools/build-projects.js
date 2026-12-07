#!/usr/bin/env node
/*
 * Builds the bundled sample project and the one-day-lecture test project from tests/fixtures/*.src.json.
 *
 * A fixture is a project file whose photos are written as "placeholder:<file>", a file in
 * design/placeholders/. This script embeds those files as data URLs, runs the result through
 * Dal.model.load (so the output has the exact shape the tool saves) and writes two files per project:
 *   <name>.dal.json  the project file
 *   <name>.dal.js    the same project as `window.DAL_PROJECT_FILE = {...};`, loadable from file://
 *
 * Usage: node tests/tools/build-projects.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
require(path.join(ROOT, "app/js/dal-format.js"));
const model = require(path.join(ROOT, "app/js/dal-model.js"));

const PLACEHOLDER_PREFIX = "placeholder:";
const PLACEHOLDER_DIR = path.join(ROOT, "design/placeholders");
const MIME_TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };
const SAMPLE_SOURCE = "tests/fixtures/sample.src.json";
// markSample: every filled field of the bundled sample carries the «مثال» tag in the editor.
// A .js source exports a function (sample fixture, limits) that returns the fixture.
const TARGETS = [
  { source: SAMPLE_SOURCE, output: "app/sample/sample.dal", markSample: true },
  { source: "tests/fixtures/one-day-lecture.src.json", output: "tests/one-day-lecture.dal", markSample: false },
  { source: "tests/fixtures/stress.js", output: "tests/stress.dal", markSample: false },
];

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));

function dataUrl(fileName) {
  const mime = MIME_TYPES[path.extname(fileName).toLowerCase()];
  if (!mime || path.basename(fileName) !== fileName) throw new Error("Unsupported placeholder: " + fileName);
  return "data:" + mime + ";base64," + fs.readFileSync(path.join(PLACEHOLDER_DIR, fileName)).toString("base64");
}

/** Replaces every "placeholder:<file>" string in place and returns how many were embedded. */
function embedPlaceholders(node) {
  let count = 0;
  Object.keys(node).forEach((key) => {
    const value = node[key];
    if (typeof value === "string" && value.startsWith(PLACEHOLDER_PREFIX)) {
      node[key] = dataUrl(value.slice(PLACEHOLDER_PREFIX.length));
      count += 1;
    } else if (value && typeof value === "object") {
      count += embedPlaceholders(value);
    }
  });
  return count;
}

TARGETS.forEach(({ source, output, markSample }) => {
  const fixture = source.endsWith(".js") ? require(path.join(ROOT, source))(readJson(SAMPLE_SOURCE), model.LIMITS) : readJson(source);
  const photos = embedPlaceholders(fixture);
  const project = model.load(fixture);
  const json = JSON.stringify(markSample ? model.markSample(project) : project, null, 2);
  fs.mkdirSync(path.dirname(path.join(ROOT, output)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, output + ".json"), json + "\n");
  fs.writeFileSync(path.join(ROOT, output + ".js"), "/* Generated from " + source + " by tests/tools/build-projects.js. Do not edit. */\nwindow.DAL_PROJECT_FILE = " + json + ";\n");
  console.log(output + ".json: " + photos + " photos, " + (Buffer.byteLength(json) / 1024 / 1024).toFixed(2) + " MB");
});
