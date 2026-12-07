/*
 * Dal.store: where projects live outside the editor's memory.
 *
 * - Project files (.dal.json): opened and saved with the File System Access API where the browser
 *   has it, else with a file input and a download.
 * - A backup copy in IndexedDB, written by the editor every few seconds and when the tab is hidden.
 */
(function (global) {
  "use strict";

  const Dal = (global.Dal = global.Dal || {});

  const EXTENSION = ".dal.json";
  const DEFAULT_NAME = "مشروع دال";
  const PICKER_TYPES = [{ description: "Dal project", accept: { "application/json": [".json"] } }];
  const DB_NAME = "dal-proposal-tool";
  const DB_STORE = "backup";
  const BACKUP_KEY = "last";

  function fail(code, cause) {
    const error = new Error(code);
    error.code = code;
    error.cause = cause;
    return error;
  }

  const hasPickers = () => typeof global.showOpenFilePicker === "function" && typeof global.showSaveFilePicker === "function";

  /** A safe file name that ends with .dal.json. */
  function fileName(name) {
    const base = String(name || "")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
      .replace(/(\.dal)?\.json$/i, "")
      .trim();
    return (base || DEFAULT_NAME) + EXTENSION;
  }

  /** The text of a project file. Normalising first keeps the file in one canonical shape. */
  function serialize(project) {
    return JSON.stringify(Dal.model.normalize(project), null, 2) + "\n";
  }

  function parse(text) {
    try {
      return Dal.model.load(text);
    } catch (error) {
      throw fail(error.code === "newer-version" ? "newer-version" : "bad-file", error);
    }
  }

  /** Lets the user pick one file through a file input. Resolves with the File, or null when cancelled. */
  function pickWithInput(input) {
    return new Promise((resolve) => {
      const done = (file) => {
        input.removeEventListener("change", onChange);
        input.removeEventListener("cancel", onCancel);
        resolve(file);
      };
      const onChange = () => done(input.files[0] || null);
      const onCancel = () => done(null);
      input.value = "";
      input.addEventListener("change", onChange);
      input.addEventListener("cancel", onCancel);
      input.click();
    });
  }

  /**
   * Opens a project file. input is the file input used when the browser has no file pickers.
   * Resolves with { project, name, handle, modified }, or null when the user cancelled.
   * Rejects with code "bad-file" or "newer-version".
   */
  async function open(input) {
    let handle = null;
    let file;
    if (hasPickers()) {
      try {
        [handle] = await global.showOpenFilePicker({ types: PICKER_TYPES, multiple: false });
      } catch (error) {
        if (error.name === "AbortError") return null;
        throw error;
      }
      file = await handle.getFile();
    } else {
      file = await pickWithInput(input);
      if (!file) return null;
    }
    return { project: parse(await file.text()), name: file.name, handle, modified: file.lastModified };
  }

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /**
   * Saves a project. options: { handle, name, saveAs }.
   * With file pickers it writes to handle, or asks where to save when there is none or saveAs is set.
   * Without them it downloads a file called name. Resolves with { name, handle }, or null when cancelled.
   */
  async function save(project, options) {
    const text = serialize(project);
    const name = fileName(options.name);
    if (!hasPickers()) {
      download(name, text);
      return { name, handle: null };
    }
    let handle = options.saveAs ? null : options.handle;
    if (!handle) {
      try {
        handle = await global.showSaveFilePicker({ suggestedName: name, types: PICKER_TYPES });
      } catch (error) {
        if (error.name === "AbortError") return null;
        throw error;
      }
    }
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return { name: handle.name, handle };
  }

  /* ---------- backup in IndexedDB ---------- */

  let database = null;

  function openDatabase() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = global.indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        database = null;
        throw error;
      });
    }
    return database;
  }

  async function withStore(mode, work) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(DB_STORE, mode);
      const request = work(transaction.objectStore(DB_STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  /** record: { project, name, savedAt, unsaved }. Resolves with true, or false when the browser refused. */
  function writeBackup(record) {
    return withStore("readwrite", (store) => store.put(record, BACKUP_KEY)).then(() => true, () => false);
  }

  /** The last backup, or null. */
  function readBackup() {
    return withStore("readonly", (store) => store.get(BACKUP_KEY)).then((record) => record || null, () => null);
  }

  function clearBackup() {
    return withStore("readwrite", (store) => store.delete(BACKUP_KEY)).then(() => true, () => false);
  }

  Dal.store = { EXTENSION, hasPickers, fileName, serialize, parse, open, save, writeBackup, readBackup, clearBackup };
})(typeof window !== "undefined" ? window : globalThis);
