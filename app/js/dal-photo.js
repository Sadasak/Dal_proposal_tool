/*
 * Dal.photo: crop maths and the export-time downscale.
 *
 * A crop is {x, y, zoom}. zoom 1 means the photo just covers its frame (1.2 is the most allowed).
 * x and y (0-1) say where the frame sits inside the part of the photo that does not fit, exactly
 * like CSS object-position, so a crop can never leave the photo and works for any frame shape.
 *
 * On screen a frame shows the full photo cropped with CSS (cropStyle). For export, bake() redraws
 * each frame's photo on a canvas at frame size x 2 and swaps in that JPEG, which keeps the PDF small.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});

  const MAX_ZOOM = 1.2;
  const EXPORT_SCALE = 2;
  const EXPORT_QUALITY = 0.82;

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function cleanCrop(crop) {
    const c = crop || {};
    const value = (v, fallback) => (Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : fallback);
    return { x: clamp(value(c.x, 0.5), 0, 1), y: clamp(value(c.y, 0.5), 0, 1), zoom: clamp(value(c.zoom, 1), 1, MAX_ZOOM) };
  }

  /** The part of the photo (in photo pixels) that shows through a frame of the given size. */
  function sourceRect(photoWidth, photoHeight, frameWidth, frameHeight, crop) {
    const c = cleanCrop(crop);
    const scale = Math.max(frameWidth / photoWidth, frameHeight / photoHeight) * c.zoom;
    const width = Math.min(photoWidth, frameWidth / scale);
    const height = Math.min(photoHeight, frameHeight / scale);
    return { x: (photoWidth - width) * c.x, y: (photoHeight - height) * c.y, width, height };
  }

  /**
   * Inline CSS that shows the same crop on an <img> with object-fit: cover inside a .ph frame.
   * A zoomed photo is an image box larger than its frame, shifted so x and y keep their meaning.
   */
  function cropStyle(crop) {
    const c = cleanCrop(crop);
    const pct = (v) => Math.round(v * 10000) / 100 + "%";
    const position = "object-position:" + pct(c.x) + " " + pct(c.y);
    if (c.zoom === 1) return position;
    return position + ";position:absolute;width:" + pct(c.zoom) + ";height:" + pct(c.zoom) + ";left:" + pct((1 - c.zoom) * c.x) + ";top:" + pct((1 - c.zoom) * c.y);
  }

  function whenLoaded(images) {
    return Promise.all(
      Array.from(images).map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        });
      })
    );
  }

  /**
   * Replaces the photo of one frame with a JPEG of exactly what the frame shows.
   * Returns {key, width, height, bytes}, or null when the frame was left as it is
   * (photo not loaded, or a photo the canvas may not read back, which keeps its CSS crop).
   */
  function bakeFrame(frame, options) {
    const img = frame.querySelector("img");
    const box = frame.getBoundingClientRect();
    if (!img || !img.naturalWidth || !box.width || !box.height) return null;
    const scale = (options && options.scale) || EXPORT_SCALE;
    const quality = (options && options.quality) || EXPORT_QUALITY;
    const [x, y, zoom] = String(frame.dataset.crop || "").split(",").map(Number);
    const rect = sourceRect(img.naturalWidth, img.naturalHeight, box.width, box.height, { x, y, zoom });
    const width = Math.max(1, Math.round(Math.min(box.width * scale, rect.width)));
    const height = Math.max(1, Math.round((width * box.height) / box.width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    let url;
    try {
      context.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
      url = canvas.toDataURL("image/jpeg", quality);
    } catch (error) {
      return null;
    }
    img.removeAttribute("style");
    img.src = url;
    frame.dataset.baked = width + "x" + height;
    return { key: frame.dataset.photo || "", width, height, bytes: Math.round(((url.length - url.indexOf(",") - 1) * 3) / 4) };
  }

  /**
   * Downscales every photo frame under root for export. Run it after fonts have loaded and layout
   * is final, on pages shown at their real size (no CSS scaling), because it measures the frames.
   */
  async function bake(root, options) {
    const frames = Array.from(root.querySelectorAll(".ph[data-photo]"));
    const images = frames.map((frame) => frame.querySelector("img")).filter(Boolean);
    await whenLoaded(images);
    const baked = frames.map((frame) => bakeFrame(frame, options)).filter(Boolean);
    await whenLoaded(images);
    return baked;
  }

  Dal.photo = { MAX_ZOOM, EXPORT_SCALE, EXPORT_QUALITY, cleanCrop, sourceRect, cropStyle, whenLoaded, bakeFrame, bake };

  if (typeof module !== "undefined" && module.exports) module.exports = Dal.photo;
})(typeof window !== "undefined" ? window : globalThis);
