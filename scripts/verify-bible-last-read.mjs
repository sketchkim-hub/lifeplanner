/**
 * Last-read Bible book/chapter: opening a chapter stores the place,
 * reload restores the book picker, and invalid saved values fall back.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const BibleLastRead = require(path.join(root, "bible-last-read.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "bible-last-read.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const html = await readFile(path.join(root, "index.html"), "utf8");
const sw = await readFile(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="bible-last-read\.js"><\/script>/);
assert.match(html, /rememberBibleLastRead/);
assert.match(html, /이어 읽기/);
assert.match(html, /bibleLastRead/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
assert.match(sw, /deungbul-cache-v44/);
assert.doesNotMatch(sw, /deungbul-cache-v43/);
assert.doesNotMatch(sw, /deungbul-cache-v42/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v39/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v36/);
assert.doesNotMatch(sw, /deungbul-cache-v35/);
assert.doesNotMatch(sw, /deungbul-cache-v34/);
assert.doesNotMatch(sw, /deungbul-cache-v33/);
assert.doesNotMatch(sw, /deungbul-cache-v32/);
assert.doesNotMatch(sw, /deungbul-cache-v30/);
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.match(sw, /\.\/bible-last-read\.js/);

function tuples(name) {
  const m = html.match(new RegExp("const " + name + " = \\[([\\s\\S]*?)\\];"));
  assert.ok(m, name);
  return [...m[1].matchAll(/\["([^"]+)",(\d+)\]/g)].map((x) => [x[1], Number(x[2])]);
}
const catalog = [...tuples("BOOKS"), ...tuples("NT_BOOKS")];
assert.equal(catalog.length, 66);

assert.equal(BibleLastRead.normalize(null, catalog), null);
assert.equal(BibleLastRead.normalize({ book: "없는책", chapter: 1, savedAt: 1 }, catalog), null);
assert.equal(BibleLastRead.normalize({ book: "요한복음", chapter: 0, savedAt: 1 }, catalog), null);
assert.equal(BibleLastRead.normalize({ book: "요한복음", chapter: 22, savedAt: 1 }, catalog), null);
assert.equal(BibleLastRead.normalize({ book: "디모데전서", chapter: 7, savedAt: 1 }, catalog), null);
assert.deepEqual(
  BibleLastRead.normalize({ book: " 요한복음 ", chapter: 3, savedAt: 9 }, catalog),
  { book: "요한복음", chapter: 3, savedAt: 9 }
);
assert.deepEqual(BibleLastRead.resolve({ book: "가짜", chapter: 1 }, catalog), BibleLastRead.fallback());
assert.equal(BibleLastRead.resolve(null, catalog).book, "디모데전서");

const older = { book: "창세기", chapter: 2, savedAt: 10 };
const newer = { book: "요한복음", chapter: 3, savedAt: 20 };
assert.deepEqual(BibleLastRead.pick(older, newer, catalog), { pack: newer, upload: true });
assert.deepEqual(BibleLastRead.pick(newer, older, catalog), { pack: newer, upload: false });
assert.deepEqual(BibleLastRead.pick({ book: "없는책", chapter: 1, savedAt: 99 }, newer, catalog), { pack: newer, upload: true });
assert.deepEqual(BibleLastRead.pick(null, null, catalog), { pack: null, upload: false });

const mem = {
  data: {},
  getItem(key) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null; },
  setItem(key, value) { this.data[key] = String(value); }
};
BibleLastRead.writeLocal(mem, "guest", { bibleLastRead: newer }, catalog);
assert.deepEqual(BibleLastRead.readLocal(mem, "guest", catalog).bibleLastRead, newer);
BibleLastRead.writeLocal(mem, "guest", { bibleLastRead: { book: "없는책", chapter: 1, savedAt: 3 } }, catalog);
assert.equal(BibleLastRead.readLocal(mem, "guest", catalog).bibleLastRead, null);
BibleLastRead.writeLocal(mem, "user-1", { bibleLastRead: older }, catalog);
assert.deepEqual(BibleLastRead.readLocal(mem, "user-1", catalog).bibleLastRead, older);
BibleLastRead.clearLocal(mem, "user-1");
assert.equal(BibleLastRead.readLocal(mem, "user-1", catalog).bibleLastRead, null);

console.log("verify-bible-last-read: rules ok");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "last-read check needs Chrome or Chromium");

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json"
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.normalize(path.join(root, pathname));
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const pageUrl = "http://127.0.0.1:" + server.address().port + "/index.html";
const profile = await mkdtemp(path.join(tmpdir(), "lp-lastread-"));
const chrome = spawn(chromeBin, [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--no-first-run",
  "--disable-extensions",
  "--disable-sync",
  "--remote-debugging-port=0",
  "--user-data-dir=" + profile,
  "about:blank"
], { stdio: ["ignore", "pipe", "pipe"] });

const errors = [];
let pageWs = null;

function track(kind, text) {
  const line = String(text || "").trim();
  if (!line) return;
  errors.push(kind + ": " + line);
}

try {
  const listen = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome did not open a DevTools port\n" + buf)), 15000);
    const onData = (chunk) => {
      buf += chunk.toString();
      const found = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (found) {
        clearTimeout(timer);
        resolve(found[1]);
      }
    };
    chrome.stdout.on("data", onData);
    chrome.stderr.on("data", onData);
    chrome.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("Chrome exited early (" + code + ")\n" + buf));
    });
  });
  const port = new URL(listen).port;
  const created = await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", { method: "PUT" });
  const tab = await created.json();
  assert.ok(tab.webSocketDebuggerUrl, "debugger page target");
  pageWs = new WebSocket(tab.webSocketDebuggerUrl);
  await onceOpen(pageWs);
  let id = 0;
  const pending = new Map();
  let loadFired = false;
  pageWs.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      return;
    }
    if (msg.method === "Page.loadEventFired") loadFired = true;
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails || {};
      track("exception", (d.exception && (d.exception.description || d.exception.value)) || d.text);
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      track("console", (msg.params.args || []).map((a) => a.value || a.description || a.type || "").join(" "));
    }
  });
  const send = (method, params) => new Promise((resolve, reject) => {
    const callId = ++id;
    const timer = setTimeout(() => {
      pending.delete(callId);
      reject(new Error("CDP timeout: " + method));
    }, 20000);
    pending.set(callId, (msg) => {
      clearTimeout(timer);
      if (msg.error) reject(new Error(method + " " + JSON.stringify(msg.error)));
      else resolve(msg.result);
    });
    pageWs.send(JSON.stringify({ id: callId, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      const d = result.exceptionDetails;
      throw new Error((d.exception && (d.exception.description || d.exception.value)) || d.text || "evaluate failed");
    }
    return result.result && result.result.value;
  };

  async function loadApp() {
    loadFired = false;
    await send("Page.navigate", { url: pageUrl });
    const loadDeadline = Date.now() + 15000;
    while (!loadFired) {
      if (Date.now() > loadDeadline) throw new Error("page load timed out");
      await delay(100);
    }
    await evaluate(`new Promise((resolve) => {
      const ready = () => {
        const loading = document.getElementById("authLoading");
        const auth = document.getElementById("authScreen");
        return (!loading || loading.style.display === "none") && auth && auth.style.display === "flex";
      };
      if (ready()) { resolve(true); return; }
      const timer = setInterval(() => { if (ready()) { clearInterval(timer); resolve(true); } }, 100);
      setTimeout(() => { clearInterval(timer); resolve(false); }, 12000);
    })`);
    await evaluate(`(() => {
      window.confirm = () => true;
      document.getElementById("authScreen").style.display = "none";
      document.getElementById("mainApp").style.display = "block";
      ui.tab = "bible";
      renderAll();
      return true;
    })()`);
  }

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true
  });

  await evaluate(`localStorage.removeItem("lp_bible_last_read")`).catch(() => {});
  await loadApp();
  await evaluate(`localStorage.removeItem("lp_bible_last_read")`);
  await loadApp();

  let snap = await evaluate(`(() => ({
    book: ui.bibleBook,
    select: document.getElementById("bibleBookSelect") ? document.getElementById("bibleBookSelect").value : "",
    lastChapter: ui.bibleLastChapter,
    continueHidden: document.getElementById("bibleContinue") ? document.getElementById("bibleContinue").hidden : true
  }))()`);
  assert.equal(snap.book, "디모데전서");
  assert.equal(snap.select, "디모데전서");
  assert.equal(snap.continueHidden, true);

  const opened = await evaluate(`(async () => openChapterViewModal("요한복음", 3))()`);
  assert.equal(opened, true);
  snap = await evaluate(`(() => {
    const stored = BibleLastRead.readLocal(localStorage, "guest", [...BOOKS, ...NT_BOOKS]).bibleLastRead;
    return {
      title: document.querySelector("#modalBody h3") ? document.querySelector("#modalBody h3").textContent : "",
      stored,
      book: ui.bibleBook,
      lastChapter: ui.bibleLastChapter,
      copy: !!document.getElementById("bibleCopyBtn") || !!document.querySelector("[data-verse]"),
      highlightHint: !!document.querySelector(".verse-hint"),
      med: !!document.getElementById("bibleMedBtn"),
      read: !!document.querySelector("#modalBody [data-viewread]"),
      next: !!document.getElementById("nextCh"),
      attr: document.querySelector("#modalBody .bible-attr") ? document.querySelector("#modalBody .bible-attr").textContent : ""
    };
  })()`);
  assert.match(snap.title, /요한복음 3장/);
  assert.equal(snap.stored.book, "요한복음");
  assert.equal(snap.stored.chapter, 3);
  assert.equal(snap.book, "요한복음");
  assert.equal(snap.lastChapter, 3);
  assert.equal(snap.highlightHint, true);
  assert.equal(snap.med, true);
  assert.equal(snap.read, true);
  assert.equal(snap.next, true);
  assert.match(snap.attr, /대한성서공회/);

  await evaluate(`document.getElementById("nextCh").click()`);
  await waitFor(async () => {
    const title = await evaluate(`document.querySelector("#modalBody h3") ? document.querySelector("#modalBody h3").textContent : ""`);
    return /요한복음 4장/.test(title) ? title : null;
  }, 8000);
  snap = await evaluate(`BibleLastRead.readLocal(localStorage, "guest", [...BOOKS, ...NT_BOOKS]).bibleLastRead`);
  assert.equal(snap.book, "요한복음");
  assert.equal(snap.chapter, 4);

  await evaluate(`document.getElementById("modalClose").click()`);
  await evaluate(`(() => { ui.tab = "bible"; renderAll(); return true; })()`);
  snap = await evaluate(`(() => ({
    select: document.getElementById("bibleBookSelect").value,
    last: !!document.querySelector('#chapterGrid [data-opench="4"].last-read'),
    continueText: document.getElementById("bibleContinueBtn") ? document.getElementById("bibleContinueBtn").textContent : "",
    search: !!document.getElementById("bibleSearchInput")
  }))()`);
  assert.equal(snap.select, "요한복음");
  assert.equal(snap.last, true);
  assert.match(snap.continueText, /이어 읽기 · 요한복음 4장/);
  assert.equal(snap.search, true);

  await evaluate(`(() => {
    const sel = document.getElementById("bibleBookSelect");
    sel.value = "창세기";
    sel.dispatchEvent(new Event("change"));
    return sel.value;
  })()`);
  snap = await evaluate(`BibleLastRead.readLocal(localStorage, "guest", [...BOOKS, ...NT_BOOKS]).bibleLastRead`);
  assert.equal(snap.book, "요한복음");
  assert.equal(snap.chapter, 4);

  await loadApp();
  snap = await evaluate(`(() => ({
    book: ui.bibleBook,
    select: document.getElementById("bibleBookSelect").value,
    last: !!document.querySelector('#chapterGrid [data-opench="4"].last-read'),
    continueText: document.getElementById("bibleContinueBtn") ? document.getElementById("bibleContinueBtn").textContent : ""
  }))()`);
  assert.equal(snap.book, "요한복음");
  assert.equal(snap.select, "요한복음");
  assert.equal(snap.last, true);
  assert.match(snap.continueText, /요한복음 4장/);

  await evaluate(`localStorage.setItem("lp_bible_last_read", JSON.stringify({ guest: { bibleLastRead: { book: "없는책", chapter: 99, savedAt: 1 } } }))`);
  await loadApp();
  snap = await evaluate(`(() => ({
    book: ui.bibleBook,
    select: document.getElementById("bibleBookSelect").value,
    continueHidden: document.getElementById("bibleContinue").hidden
  }))()`);
  assert.equal(snap.book, "디모데전서");
  assert.equal(snap.select, "디모데전서");
  assert.equal(snap.continueHidden, true);

  await evaluate(`localStorage.setItem("lp_bible_last_read", "{not-json")`);
  await loadApp();
  snap = await evaluate(`document.getElementById("bibleBookSelect").value`);
  assert.equal(snap, "디모데전서");

  const fromPlan = await evaluate(`(async () => openChapterViewModal("시편", 23))()`);
  assert.equal(fromPlan, true);
  snap = await evaluate(`BibleLastRead.readLocal(localStorage, "guest", [...BOOKS, ...NT_BOOKS]).bibleLastRead`);
  assert.equal(snap.book, "시편");
  assert.equal(snap.chapter, 23);

  assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
  console.log("verify-bible-last-read: page ok");
} finally {
  try { if (pageWs) pageWs.close(); } catch { /* already closed */ }
  chrome.kill("SIGKILL");
  server.close();
  await delay(200);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

function onceOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("devtools websocket failed")));
  });
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function waitFor(fn, timeout) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    last = await fn();
    if (last) return last;
    await delay(80);
  }
  throw new Error("timed out waiting for the page: " + JSON.stringify(last));
}
