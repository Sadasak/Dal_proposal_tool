/*
 * Drives headless Chrome from Node over --remote-debugging-pipe (no debugging port, no listening socket).
 * Chrome is started with no file-access flag, so pages behave as they do after a double-click.
 *
 *   const browser = await launch();
 *   const page = await browser.newPage("file:///.../app/index.html");
 *   await page.evaluate("document.title");
 *   await browser.close();
 *
 * Environment: CHROME (browser binary), DAL_CHROME_PROFILE (profile folder to reuse and keep).
 */
"use strict";

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DEFAULT_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const COMMAND_TIMEOUT_MS = 120000;
const EXIT_TIMEOUT_MS = 10000;
const POLL_MS = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function chromePath() {
  const candidate = process.env.CHROME || DEFAULT_CHROME;
  if (!fs.existsSync(candidate)) throw new Error("Chrome was not found. Set CHROME to the browser binary.");
  return candidate;
}

async function launch(options) {
  const { width = 1440, height = 900 } = options || {};
  const keepProfile = Boolean(process.env.DAL_CHROME_PROFILE);
  const profile = keepProfile ? process.env.DAL_CHROME_PROFILE : fs.mkdtempSync(path.join(os.tmpdir(), "dal-chrome-"));
  fs.mkdirSync(profile, { recursive: true });
  const args = [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
    "--user-data-dir=" + profile, "--window-size=" + width + "," + height, "--remote-debugging-pipe", "about:blank",
  ];
  const child = spawn(chromePath(), args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const pending = new Map();
  const listeners = new Set();
  let nextId = 1;
  let tail = Buffer.alloc(0);

  child.stdio[4].on("data", (chunk) => {
    tail = Buffer.concat([tail, chunk]);
    let end = tail.indexOf(0);
    while (end !== -1) {
      const message = JSON.parse(tail.subarray(0, end).toString("utf8"));
      tail = tail.subarray(end + 1);
      end = tail.indexOf(0);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject, method, timer } = pending.get(message.id);
        pending.delete(message.id);
        clearTimeout(timer);
        if (message.error) reject(new Error(method + ": " + message.error.message));
        else resolve(message.result);
      } else if (message.method) {
        listeners.forEach((listener) => listener(message));
      }
    }
  });

  function send(method, params, sessionId) {
    const id = nextId;
    nextId += 1;
    const message = { id, method, params: params || {} };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(method + ": no answer after " + COMMAND_TIMEOUT_MS + " ms"));
      }, COMMAND_TIMEOUT_MS);
      pending.set(id, { resolve, reject, method, timer });
      child.stdio[3].write(JSON.stringify(message) + "\0");
    });
  }

  /** Resolves with the first event that matches; rejects after timeoutMs. */
  function waitForEvent(matches, timeoutMs, label) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        listeners.delete(listener);
        reject(new Error("Timed out waiting for " + (label || "an event")));
      }, timeoutMs || COMMAND_TIMEOUT_MS);
      const listener = (message) => {
        if (!matches(message)) return;
        clearTimeout(timer);
        listeners.delete(listener);
        resolve(message);
      };
      listeners.add(listener);
    });
  }

  async function attach(targetId) {
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const errors = [];
    const call = (method, params) => send(method, params, sessionId);
    listeners.add((message) => {
      if (message.sessionId !== sessionId) return;
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        errors.push((details.exception && details.exception.description) || details.text);
      } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        errors.push("console.error: " + message.params.args.map((arg) => arg.value || arg.description || "").join(" "));
      }
    });
    await call("Page.enable");
    await call("Runtime.enable");

    /** Runs an expression in the page (as a user gesture), awaits a promise result and returns its value. */
    async function evaluate(expression) {
      const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error("In page: " + ((exceptionDetails.exception && exceptionDetails.exception.description) || exceptionDetails.text));
      return result.value;
    }

    async function waitFor(expression, timeoutMs, label) {
      const deadline = Date.now() + (timeoutMs || 15000);
      for (;;) {
        const value = await evaluate(expression);
        if (value) return value;
        if (Date.now() > deadline) throw new Error("Timed out waiting for " + (label || expression));
        await sleep(POLL_MS);
      }
    }

    async function goto(url) {
      const loaded = waitForEvent((m) => m.sessionId === sessionId && m.method === "Page.loadEventFired", 30000, "load of " + url);
      await call("Page.navigate", { url });
      await loaded;
    }

    async function screenshot(file, clip) {
      const { data } = await call("Page.captureScreenshot", clip ? { format: "png", clip: Object.assign({ scale: 1 }, clip) } : { format: "png" });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
    }

    async function pdf(file) {
      const { data } = await call("Page.printToPDF", { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
    }

    /** Puts local files into a file input, as if the user had picked them. */
    async function setFiles(selector, files) {
      const { root } = await call("DOM.getDocument", { depth: 0 });
      const { nodeId } = await call("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error("No element matches " + selector);
      await call("DOM.setFileInputFiles", { nodeId, files });
    }

    /** Calls handler(params) for every event of this page with the given method name. */
    function on(method, handler) {
      listeners.add((message) => {
        if (message.sessionId === sessionId && message.method === method) handler(message.params);
      });
    }

    /** A real mouse drag from one viewport point to another, in a few moves. */
    async function drag(from, to) {
      const mouse = (type, point, buttons) => call("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", buttons, clickCount: 1 });
      await mouse("mousePressed", from, 1);
      for (let i = 1; i <= 4; i += 1) await mouse("mouseMoved", { x: from.x + ((to.x - from.x) * i) / 4, y: from.y + ((to.y - from.y) * i) / 4 }, 1);
      await mouse("mouseReleased", to, 0);
    }

    return { targetId, sessionId, errors, send: call, evaluate, waitFor, goto, screenshot, pdf, setFiles, on, drag, close: () => send("Target.closeTarget", { targetId }) };
  }

  await send("Target.setDiscoverTargets", { discover: true });

  async function newPage(url) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const page = await attach(targetId);
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    if (url) await page.goto(url);
    return page;
  }

  /** Waits for a window opened by a page (window.open) and attaches to it. Call it before the click. */
  function waitForPopup(timeoutMs) {
    return waitForEvent((m) => m.method === "Target.targetCreated" && m.params.targetInfo.type === "page" && Boolean(m.params.targetInfo.openerId), timeoutMs || 15000, "a new window").then((m) =>
      attach(m.params.targetInfo.targetId)
    );
  }

  /** Saves downloads into folder under their suggested names; resolves each waitForDownload() with the file path. */
  async function allowDownloads(folder) {
    fs.mkdirSync(folder, { recursive: true });
    await send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: folder, eventsEnabled: true });
    return async function waitForDownload(timeoutMs) {
      const begin = await waitForEvent((m) => m.method === "Browser.downloadWillBegin", timeoutMs || 15000, "a download");
      const guid = begin.params.guid;
      await waitForEvent((m) => m.method === "Browser.downloadProgress" && m.params.guid === guid && m.params.state === "completed", timeoutMs || 15000, "the download to finish");
      return { file: path.join(folder, guid), name: begin.params.suggestedFilename };
    };
  }

  async function close() {
    send("Browser.close").catch(() => {});
    await Promise.race([exited, sleep(EXIT_TIMEOUT_MS)]);
    child.stdio[3].destroy();
    child.stdio[4].destroy();
    if (keepProfile) return;
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch (error) {
      // A browser that is slow to exit can still hold files; a leftover temporary profile is harmless.
    }
  }

  return { newPage, waitForPopup, allowDownloads, send, close };
}

module.exports = { launch, sleep };
