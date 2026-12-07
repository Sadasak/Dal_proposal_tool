/*
 * Print view controller (print.html): loads a project, renders the export, downscales the photos
 * and marks the document ready. Nothing here needs a click, so headless Chrome can print it.
 *
 * URL parameters, all optional:
 *   source   editor: take the project and the export choice from the editor window that opened this page.
 *   project  a .dal.json or .dal.js file, relative to print.html or absolute. Default: the bundled sample.
 *   type     event | general. Default: the choice saved in the project.
 *   event    id of the upcoming event. Default: the saved choice, else the first upcoming event.
 *   to       sponsor name for the «مقدّم إلى» line. Default: the saved one; an empty value hides the line.
 *   page     show one page only, by number or key (cover, about, journey, programs, event, why, support, contact).
 *   print    1 opens the browser print dialog once the pages are ready.
 *   bake     0 skips the photo downscale and keeps the CSS crops (for comparing; the PDF gets much bigger).
 *
 * Loading a .json file needs fetch-like access, which Chrome blocks on file:// pages unless it was
 * started with --allow-file-access-from-files. So when that fails, the same path with .js instead of
 * .json is tried as a script: a .dal.js file holds the project as `window.DAL_PROJECT_FILE = {...};`.
 */
(function () {
  "use strict";

  const SAMPLE_PROJECT = "sample/sample.dal.js";
  const HANDOFF_TIMEOUT_MS = 15000;
  const FONTS = ['900 10px "Thmanyah"', '400 10px "Alexandria"', '500 10px "Alexandria"', '600 10px "Alexandria"', '700 10px "Alexandria"'];
  const MESSAGES = {
    loading: "جارٍ تجهيز الصفحات…",
    "project-not-loaded": "تعذّر فتح ملف المشروع. افتحوا المشروع من الأداة نفسها، أو تأكّدوا من مسار الملف.",
    "newer-version": "هذا الملف محفوظ بإصدار أحدث من الأداة. حدّثوا الأداة ثم افتحوه من جديد.",
    "no-upcoming-event": "لا توجد فعالية قادمة في هذا المشروع. اختاروا المقترح العام، أو أضيفوا فعالية قادمة.",
    "event-not-found": "لم نجد الفعالية المطلوبة بين الفعاليات القادمة في هذا المشروع.",
    "no-editor": "هذه الصفحة تُفتح من زر «تصدير PDF» في الأداة. عودوا إلى الأداة واضغطوا الزر من جديد.",
    failed: "حدث خطأ أثناء تجهيز الصفحات.",
  };

  const params = new URLSearchParams(window.location.search);
  const root = document.getElementById("pages");
  const status = document.getElementById("status");

  function showStatus(code, detail) {
    status.hidden = false;
    status.classList.toggle("error", code !== "loading");
    status.textContent = MESSAGES[code] || MESSAGES.failed;
    if (detail) {
      const extra = document.createElement("code");
      extra.textContent = detail;
      status.append(document.createElement("br"), extra);
    }
  }

  function loadProjectScript(url) {
    return new Promise((resolve, reject) => {
      window.DAL_PROJECT_FILE = undefined;
      const script = document.createElement("script");
      script.src = url;
      script.onload = () => (window.DAL_PROJECT_FILE ? resolve(window.DAL_PROJECT_FILE) : reject(new Error("No project in " + url)));
      script.onerror = () => reject(new Error("Cannot load " + url));
      document.head.appendChild(script);
    });
  }

  function loadProjectJson(url) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("GET", url);
      request.onload = () => {
        // file:// answers with status 0 and the content
        if ((request.status === 200 || request.status === 0) && request.responseText) resolve(request.responseText);
        else reject(new Error("Cannot read " + url));
      };
      request.onerror = () => reject(new Error("Cannot read " + url));
      request.send();
    });
  }

  async function loadProject(path) {
    try {
      if (!path) return await loadProjectScript(SAMPLE_PROJECT);
      if (/\.js$/i.test(path)) return await loadProjectScript(path);
      try {
        return await loadProjectJson(path);
      } catch (blocked) {
        return await loadProjectScript(path.replace(/\.json$/i, ".js"));
      }
    } catch (error) {
      error.code = "project-not-loaded";
      throw error;
    }
  }

  async function fontsReady() {
    await Promise.all(FONTS.map((font) => document.fonts.load(font, "دال 0").catch(() => null)));
    await document.fonts.ready;
  }

  /**
   * source=editor: the editor opened this window and holds the project in memory. This page says
   * it is ready and the editor answers with the project. Messages work between file:// pages with
   * no browser flag, where reading the project file would not.
   */
  function projectFromEditor() {
    return new Promise((resolve, reject) => {
      const editor = window.opener;
      const refuse = () => {
        const error = new Error("The editor window did not send a project.");
        error.code = "no-editor";
        reject(error);
      };
      if (!editor) {
        refuse();
        return;
      }
      const timer = setTimeout(refuse, HANDOFF_TIMEOUT_MS);
      window.addEventListener("message", function onMessage(event) {
        if (event.source !== editor || !event.data || event.data.type !== "dal-print-project") return;
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        resolve(event.data);
      });
      editor.postMessage({ type: "dal-print-ready" }, window.location.protocol === "file:" ? "*" : window.location.origin);
    });
  }

  async function run() {
    showStatus("loading");
    let source;
    let options;
    if (params.get("source") === "editor") {
      const job = await projectFromEditor();
      source = job.project;
      options = job.options || {};
    } else {
      source = await loadProject(params.get("project"));
      options = { type: params.get("type") || undefined, eventId: params.get("event") || undefined, preparedFor: params.has("to") ? params.get("to") : undefined };
    }
    const project = Dal.model.load(source);
    const result = Dal.render.mount(root, project, {
      type: options.type,
      eventId: options.eventId,
      preparedFor: options.preparedFor,
      only: params.get("page") || undefined,
    });
    document.title = result.title;
    await fontsReady();
    const baked = params.get("bake") === "0" ? [] : await Dal.photo.bake(root);
    await Dal.photo.whenLoaded(root.querySelectorAll("img"));
    status.hidden = true;
    document.getElementById("print-button").addEventListener("click", () => window.print());
    document.getElementById("print-bar").hidden = false;
    document.documentElement.dataset.state = "ready";
    document.documentElement.dataset.pages = String(root.querySelectorAll(".page").length);
    document.documentElement.dataset.photoBytes = String(baked.reduce((sum, photo) => sum + photo.bytes, 0));
    if (params.get("print") === "1" || options.print === true) window.print();
    return { result, baked };
  }

  /** Other scripts (the editor, tests) can wait for DalPrint.ready. */
  window.DalPrint = {
    ready: run().catch((error) => {
      document.documentElement.dataset.state = "error";
      showStatus(error.code || "failed", error.message);
      throw error;
    }),
  };
  window.DalPrint.ready.catch(() => {});
})();
