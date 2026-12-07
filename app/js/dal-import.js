/*
 * Dal.importer: turns a photo file picked by the user into a small JPEG data URL.
 *
 * - Accepts JPEG, PNG and HEIC/HEIF. HEIC is decoded by libheif (app/vendor/libheif).
 * - The photo is decoded straight to a reduced size, so even a 200-megapixel photo never has to be
 *   drawn at full size, and the long edge of the result is at most 2400 px.
 * - The result is re-encoded as JPEG from a canvas. That applies the EXIF orientation first and
 *   leaves no EXIF behind (no GPS position, no camera data).
 * - The work runs in a Web Worker so the editor stays responsive. Chrome cannot start a worker from
 *   a file:// script, so the worker is made from a Blob that holds the source of photoTools() below
 *   (and of libheif for HEIC files). Without workers, JPEG and PNG fall back to the main thread.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});

  const MAX_EDGE = 2400;
  const JPEG_QUALITY = 0.85;
  const JOB_TIMEOUT_MS = 180000;
  const WORKER_URL_LIFE_MS = 30000; // long enough for the worker to have loaded its script
  const MAX_LOGO_BYTES = 1500 * 1024;
  const HEIC_SCRIPT = "vendor/libheif/libheif-bundle.wrapped.js";
  const HEIC_BRANDS = ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "heif"];
  const PHOTO_ACCEPT = "image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif";
  const LOGO_TYPES = { "image/svg+xml": true, "image/png": true, "image/jpeg": true };

  /**
   * Everything that touches pixels. It is self-contained on purpose: its source text is what runs
   * inside the worker, so it must not use anything from the scope around it.
   */
  function photoTools() {
    const HEADER_BYTES = 512 * 1024;
    const MAX_HEIC_PIXELS = 120e6;

    function fail(code) {
      const error = new Error(code);
      error.code = code;
      return error;
    }

    function exifOrientation(view, tiff) {
      if (tiff + 8 > view.byteLength) return 0;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      if (ifd + 2 > view.byteLength) return 0;
      const count = view.getUint16(ifd, little);
      for (let i = 0; i < count; i += 1) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little);
      }
      return 0;
    }

    /** Pixel size and EXIF orientation of a JPEG, read from its header segments. */
    function jpegInfo(view) {
      let offset = 2;
      let orientation = 1;
      while (offset + 9 <= view.byteLength && view.getUint8(offset) === 0xff) {
        const marker = view.getUint8(offset + 1);
        if (marker === 0xff) {
          offset += 1;
          continue;
        }
        const size = view.getUint16(offset + 2);
        const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isFrameHeader) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5), orientation };
        if (marker === 0xda) break;
        if (marker === 0xe1 && size >= 14 && view.getUint32(offset + 4) === 0x45786966) orientation = exifOrientation(view, offset + 10) || orientation;
        offset += 2 + size;
      }
      return null;
    }

    /** Size of the photo as it should be seen (after the EXIF orientation), or null when unknown. */
    async function displaySize(blob) {
      const view = new DataView(await blob.slice(0, HEADER_BYTES).arrayBuffer());
      if (view.byteLength < 24) return null;
      if (view.getUint16(0) === 0xffd8) {
        const info = jpegInfo(view);
        if (!info || !info.width || !info.height) return null;
        const turned = info.orientation >= 5 && info.orientation <= 8;
        return { width: turned ? info.height : info.width, height: turned ? info.width : info.height };
      }
      if (view.getUint32(0) === 0x89504e47) return { width: view.getUint32(16), height: view.getUint32(20) };
      return null;
    }

    /**
     * Decodes source (a Blob or ImageData) at reduced size and returns a JPEG whose long edge is at
     * most maxEdge. size is the display size of the source when it is known. Only one resize
     * dimension is given to the decoder, so the aspect ratio is always the decoder's own.
     */
    async function shrink(source, size, maxEdge, quality) {
      const options = { imageOrientation: "from-image" };
      if (size && Math.max(size.width, size.height) > maxEdge) {
        if (size.width >= size.height) options.resizeWidth = maxEdge;
        else options.resizeHeight = maxEdge;
        options.resizeQuality = "high";
      }
      let bitmap;
      try {
        bitmap = await createImageBitmap(source, options);
      } catch (error) {
        throw fail("decode-failed");
      }
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
      return { blob, width, height };
    }

    let heif = null;

    /** Decodes the main image of a HEIC/HEIF file to pixels. libheif applies the rotation stored in the file. */
    async function decodeHeic(blob) {
      if (typeof libheif !== "function") throw fail("heic-unavailable");
      if (!heif) heif = libheif(); // the libheif source is placed before this code in the HEIC worker
      const images = new heif.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
      if (!images || !images.length) throw fail("decode-failed");
      const image = images.find((item) => item.is_primary()) || images[0];
      const width = image.get_width();
      const height = image.get_height();
      if (!width || !height) throw fail("decode-failed");
      if (width * height > MAX_HEIC_PIXELS) throw fail("too-large");
      const pixels = await new Promise((resolve, reject) => {
        image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (shown) => (shown ? resolve(shown.data) : reject(fail("decode-failed"))));
      });
      images.forEach((item) => item.free && item.free());
      return new ImageData(pixels, width, height);
    }

    /** job: { file, heic, maxEdge, quality } -> { blob, width, height, sourceWidth, sourceHeight } */
    async function process(job) {
      let source = job.file;
      let size;
      if (job.heic) {
        source = await decodeHeic(job.file);
        size = { width: source.width, height: source.height };
      } else {
        size = await displaySize(job.file);
      }
      const result = await shrink(source, size, job.maxEdge, job.quality);
      return Object.assign(result, { sourceWidth: size ? size.width : 0, sourceHeight: size ? size.height : 0 });
    }

    /** Worker side: answers each job message with { id, ok, result | code }. */
    function listen(scope) {
      scope.onmessage = (event) => {
        const id = event.data.id;
        process(event.data.job).then(
          (result) => scope.postMessage({ id, ok: true, result }),
          (error) => scope.postMessage({ id, ok: false, code: (error && error.code) || "decode-failed" })
        );
      };
    }

    return { process, listen, displaySize };
  }

  /* ---------- main thread ---------- */

  function fail(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  /** "jpeg", "png", "heic" or "" from the first bytes of the file (the name and type can lie). */
  async function sniff(file) {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (head[0] === 0xff && head[1] === 0xd8) return "jpeg";
    if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
    const word = (from) => String.fromCharCode(head[from], head[from + 1], head[from + 2], head[from + 3]);
    if (head.length >= 12 && word(4) === "ftyp" && HEIC_BRANDS.includes(word(8))) return "heic";
    return "";
  }

  let heicSource = null;

  /** Loads the libheif source once (a script tag works from file://) and returns it as text. */
  function loadHeicSource() {
    if (!heicSource) {
      heicSource = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = HEIC_SCRIPT;
        script.onload = () => {
          const wrapper = typeof global.DAL_LIBHEIF_SOURCE === "function" ? String(global.DAL_LIBHEIF_SOURCE) : "";
          const body = wrapper.slice(wrapper.indexOf("{") + 1, wrapper.lastIndexOf("}"));
          if (body.trim()) resolve(body);
          else reject(fail("heic-unavailable"));
        };
        script.onerror = () => reject(fail("heic-unavailable"));
        document.head.appendChild(script);
      }).catch((error) => {
        heicSource = null;
        throw error;
      });
    }
    return heicSource;
  }

  const workers = { plain: null, heic: null };
  let nextJobId = 1;

  function startWorker(librarySource) {
    const code = (librarySource ? librarySource + "\n" : "") + "(" + photoTools.toString() + ")().listen(self);";
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    const worker = new Worker(url);
    setTimeout(() => URL.revokeObjectURL(url), WORKER_URL_LIFE_MS);
    return worker;
  }

  function runInWorker(worker, job) {
    return new Promise((resolve, reject) => {
      const id = nextJobId;
      nextJobId += 1;
      const done = (settle, value) => {
        clearTimeout(timer);
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        settle(value);
      };
      const onMessage = (event) => {
        if (event.data.id !== id) return;
        if (event.data.ok) done(resolve, event.data.result);
        else done(reject, fail(event.data.code));
      };
      const onError = () => done(reject, fail("worker-failed"));
      const timer = setTimeout(() => done(reject, fail("worker-failed")), JOB_TIMEOUT_MS);
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.postMessage({ id, job });
    });
  }

  async function processPhoto(job) {
    if (job.heic) {
      // A fresh worker per HEIC file: the decoder's memory only goes back when its worker ends.
      const worker = startWorker(await loadHeicSource());
      try {
        return await runInWorker(worker, job);
      } finally {
        worker.terminate();
      }
    }
    try {
      if (!workers.plain) workers.plain = startWorker("");
      return await runInWorker(workers.plain, job);
    } catch (error) {
      if (error.code !== "worker-failed") throw error;
      if (workers.plain) workers.plain.terminate();
      workers.plain = null;
      return photoTools().process(job);
    }
  }

  function toDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(fail("read-failed"));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Imports one photo. Resolves with { src, width, height, sourceWidth, sourceHeight, kind, ms }.
   * Rejects with an Error whose code is one of: unsupported, decode-failed, too-large,
   * heic-unavailable, read-failed.
   */
  async function importPhoto(file) {
    const started = performance.now();
    const kind = await sniff(file);
    if (!kind) throw fail("unsupported");
    const result = await processPhoto({ file, heic: kind === "heic", maxEdge: MAX_EDGE, quality: JPEG_QUALITY });
    const src = await toDataUrl(result.blob);
    return {
      src,
      width: result.width,
      height: result.height,
      sourceWidth: result.sourceWidth,
      sourceHeight: result.sourceHeight,
      kind,
      ms: Math.round(performance.now() - started),
    };
  }

  /** Reads a logo (SVG, PNG or JPEG) as a data URL, unchanged. */
  async function readLogo(file) {
    const type = file.type || (/\.svg$/i.test(file.name) ? "image/svg+xml" : "");
    if (!LOGO_TYPES[type]) throw fail("unsupported");
    if (file.size > MAX_LOGO_BYTES) throw fail("too-large");
    const url = await toDataUrl(file);
    return url.replace(/^data:[^;,]*/, "data:" + type);
  }

  Dal.importer = { MAX_EDGE, JPEG_QUALITY, PHOTO_ACCEPT, importPhoto, readLogo };
})(typeof window !== "undefined" ? window : globalThis);
