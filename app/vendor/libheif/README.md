# libheif-js 1.23.7

HEIC/HEIF decoder used by the photo importer. It is an Emscripten build of libheif.

- Source: https://github.com/catdad-experiments/libheif-js#readme (npm package `libheif-js@1.23.7`, file `libheif-wasm/libheif-bundle.js`).
- Licence: LGPL-3.0. `LICENSE` is the licence of the npm package, `LICENSE-libheif` the one shipped with the wasm build.
- Change: `libheif-bundle.wrapped.js` holds the original file, unchanged, inside a function (`window.DAL_LIBHEIF_SOURCE`).
  Made on 2026-12-07 by `tests/tools/build-vendor.js`. To use another version, run that script on the new package.
