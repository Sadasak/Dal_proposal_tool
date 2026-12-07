#!/usr/bin/env node
/*
 * Puts the HEIC decoder (libheif-js, LGPL-3.0) into app/vendor/libheif/.
 *
 *   npm pack libheif-js@1.23.7 && tar -xzf libheif-js-1.23.7.tgz    # gives ./package
 *   node tests/tools/build-vendor.js ./package
 *
 * The tool itself never touches the network: this is a one-time build step.
 *
 * The decoder must run in a Web Worker so that a large photo does not freeze the editor, and Chrome
 * cannot start a worker from a file:// script. So libheif-wasm/libheif-bundle.js is copied, unchanged,
 * into the body of a function that is never called. The photo importer reads the source text of that
 * function and runs it in a worker made from a Blob.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const TARGET = path.join(ROOT, "app/vendor/libheif");
const source = process.argv[2] && path.resolve(process.argv[2]);

if (!source || !fs.existsSync(path.join(source, "libheif-wasm/libheif-bundle.js"))) {
  console.error("Usage: node tests/tools/build-vendor.js <folder of the unpacked libheif-js npm package>");
  process.exit(2);
}

const info = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8"));
const bundle = fs.readFileSync(path.join(source, "libheif-wasm/libheif-bundle.js"), "utf8");
const today = new Date().toISOString().slice(0, 10);
const header = [
  "/*",
  " * " + info.name + " " + info.version + " (" + info.homepage + "), licence " + info.license + ".",
  " * See LICENSE and LICENSE-libheif in this folder.",
  " *",
  " * Modified on " + today + " by tests/tools/build-vendor.js: the file libheif-wasm/libheif-bundle.js of the",
  " * npm package sits, unchanged, inside the function below. The function is never called. The photo",
  " * importer (app/js/dal-import.js) reads its source text and runs it in a Web Worker.",
  " */",
].join("\n");

fs.mkdirSync(TARGET, { recursive: true });
fs.writeFileSync(path.join(TARGET, "libheif-bundle.wrapped.js"), header + "\nwindow.DAL_LIBHEIF_SOURCE = function () {\n" + bundle + "\n};\n");
fs.copyFileSync(path.join(source, "LICENSE"), path.join(TARGET, "LICENSE"));
fs.copyFileSync(path.join(source, "libheif-wasm/LICENSE"), path.join(TARGET, "LICENSE-libheif"));
fs.writeFileSync(
  path.join(TARGET, "README.md"),
  [
    "# libheif-js " + info.version,
    "",
    "HEIC/HEIF decoder used by the photo importer. It is an Emscripten build of libheif.",
    "",
    "- Source: " + info.homepage + " (npm package `" + info.name + "@" + info.version + "`, file `libheif-wasm/libheif-bundle.js`).",
    "- Licence: " + info.license + ". `LICENSE` is the licence of the npm package, `LICENSE-libheif` the one shipped with the wasm build.",
    "- Change: `libheif-bundle.wrapped.js` holds the original file, unchanged, inside a function (`window.DAL_LIBHEIF_SOURCE`).",
    "  Made on " + today + " by `tests/tools/build-vendor.js`. To use another version, run that script on the new package.",
    "",
  ].join("\n")
);
console.log("app/vendor/libheif: " + info.name + " " + info.version + ", " + (bundle.length / 1024 / 1024).toFixed(2) + " MB");
