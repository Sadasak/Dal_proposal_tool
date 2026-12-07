/*
 * Dal.ui: small DOM helpers of the editor: an element builder, modal dialogs and toasts.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});
  const TOAST_MS = 4000;

  function append(parent, children) {
    children.flat(Infinity).forEach((child) => {
      if (child == null || child === false) return;
      parent.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return parent;
  }

  /**
   * h("div", { class: "x", onclick: fn, disabled: true }, child, "text", [more children])
   * "on..." attributes are event listeners; true and false set and leave out boolean attributes.
   */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([name, value]) => {
      if (value == null || value === false) return;
      if (name.startsWith("on") && typeof value === "function") el.addEventListener(name.slice(2), value);
      else if (name === "class") el.className = value;
      else el.setAttribute(name, value === true ? "" : String(value));
    });
    return append(el, children);
  }

  /**
   * Opens a modal dialog and resolves with the value of the pressed action (null for Escape).
   * options: {
   *   title, wide,
   *   body: a node, a string, a list of them, or a function that returns one (called again by rerender),
   *   actions: [{ label, value, primary, danger, check }]   check() may return a message that keeps the dialog open
   *   onOpen({ rerender, close, setDisabled })   close(value) resolves the dialog; setDisabled(value, bool) greys an action
   * }
   */
  function dialog(options) {
    return new Promise((resolve) => {
      const body = h("div", { class: "dialog-body" });
      const problem = h("div", { class: "dialog-problem", role: "alert" });
      const fill = () => {
        body.replaceChildren();
        append(body, [typeof options.body === "function" ? options.body() : options.body]);
      };
      const finish = (value) => {
        el.close();
        el.remove();
        resolve(value);
      };
      const actions = options.actions || [{ label: "حسنًا", value: true, primary: true }];
      const el = h(
        "dialog",
        { class: "dialog" + (options.wide ? " wide" : "") },
        h("h2", { class: "dialog-title" }, options.title),
        body,
        problem,
        h(
          "div",
          { class: "dialog-actions" },
          actions.map((action) =>
            h(
              "button",
              {
                type: "button",
                class: "btn" + (action.primary ? " primary" : "") + (action.danger ? " danger" : ""),
                "data-action": String(action.value),
                onclick: () => {
                  const message = action.check ? action.check() : "";
                  problem.textContent = message || "";
                  if (!message) finish(action.value);
                },
              },
              action.label
            )
          )
        )
      );
      el.addEventListener("cancel", (event) => {
        event.preventDefault();
        finish(null);
      });
      body.addEventListener("input", () => (problem.textContent = ""));
      const setDisabled = (value, disabled) => {
        const button = el.querySelector('.dialog-actions [data-action="' + value + '"]');
        if (button) button.disabled = Boolean(disabled);
      };
      document.body.append(el);
      fill();
      el.showModal();
      if (options.onOpen) options.onOpen({ rerender: fill, close: finish, setDisabled });
    });
  }

  /** A yes/no question. Resolves with true only for the yes button. */
  function confirm(options) {
    return dialog({
      title: options.title,
      body: h("p", null, options.text),
      actions: [
        { label: options.yes || "نعم", value: true, primary: !options.danger, danger: options.danger },
        { label: options.no || "إلغاء", value: false },
      ],
    }).then((value) => value === true);
  }

  function alert(title, text) {
    return dialog({ title, body: h("p", null, text) });
  }

  /** Asks for one line of text. Resolves with the text, or null when cancelled. */
  function prompt(options) {
    const input = h("input", { type: "text", class: "dialog-input", id: "dialog-input" });
    input.value = options.value || "";
    return dialog({
      title: options.title,
      body: [options.text ? h("p", null, options.text) : null, h("label", { class: "field-label", for: "dialog-input" }, options.label), input, options.hint ? h("div", { class: "field-hint" }, options.hint) : null],
      actions: [
        { label: options.yes || "حفظ", value: true, primary: true, check: () => (input.value.trim() ? "" : "اكتبوا اسمًا أولًا.") },
        { label: "إلغاء", value: false },
      ],
    }).then((value) => (value === true ? input.value.trim() : null));
  }

  /** A short message at the bottom of the window that goes away by itself. */
  function toast(text, kind) {
    let host = document.getElementById("toasts");
    if (!host) {
      host = h("div", { id: "toasts", role: "status", "aria-live": "polite" });
      document.body.append(host);
    }
    const item = h("div", { class: "toast" + (kind ? " " + kind : "") }, text);
    host.append(item);
    setTimeout(() => item.remove(), TOAST_MS);
  }

  Dal.ui = { h, append, dialog, confirm, alert, prompt, toast };
})(typeof window !== "undefined" ? window : globalThis);
