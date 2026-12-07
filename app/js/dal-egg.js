/*
 * The «67» easter egg (the "six seven" meme). Editor only: index.html loads this file, print.html
 * does not, and its styles are in editor.css.
 *
 * It fires when a number field becomes exactly 67 or 67+ (٦٧ counts), or when 6 then 7 are pressed
 * within a second while no field has focus. A badge with a big 6 and 7 pops up over the preview,
 * the digits bob in turn and the page tilts with them. It only watches: it never changes a value,
 * never stops an event, plays no sound, and shows at most once every 10 seconds.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const COOLDOWN_MS = 10000;
  const KEY_WINDOW_MS = 1000;
  const VISIBLE_MS = 2300;
  const SIX_KEYS = ["Digit6", "Numpad6"];
  const SEVEN_KEYS = ["Digit7", "Numpad7"];

  let lastShownAt = -Infinity;
  let sixPressedAt = -Infinity;

  /** Shows the badge. Returns false while the 10-second pause is running. */
  function show() {
    const area = document.getElementById("preview-area");
    const now = performance.now();
    if (!area || now - lastShownAt < COOLDOWN_MS) return false;
    lastShownAt = now;
    const badge = document.createElement("div");
    badge.className = "sixseven";
    badge.dir = "ltr";
    badge.setAttribute("aria-hidden", "true");
    ["6", "7"].forEach((digit) => {
      const span = document.createElement("span");
      span.textContent = digit;
      badge.append(span);
    });
    area.append(badge);
    area.classList.add("sixseven-on");
    setTimeout(() => {
      badge.remove();
      area.classList.remove("sixseven-on");
    }, VISIBLE_MS);
    return true;
  }

  document.addEventListener("input", (event) => {
    const field = event.target;
    if (!field || !field.dataset || field.dataset.number == null) return;
    const value = Dal.format.toWesternDigits(field.value).trim();
    if (value === "67" || value === "67+") show();
  });

  document.addEventListener("keydown", (event) => {
    const active = document.activeElement;
    const inField = active && (active.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName));
    if (inField || event.ctrlKey || event.metaKey || event.altKey) return;
    const now = performance.now();
    if (SIX_KEYS.includes(event.code)) {
      sixPressedAt = now;
    } else {
      if (SEVEN_KEYS.includes(event.code) && now - sixPressedAt <= KEY_WINDOW_MS) show();
      sixPressedAt = -Infinity;
    }
  });

  Dal.sixSeven = { show };
})(window);
