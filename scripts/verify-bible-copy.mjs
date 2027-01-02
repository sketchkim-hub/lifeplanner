/**
 * Tap Bible verses to select them, then copy one or more verses.
 * Long-press still opens the highlight palette, and selection or drag
 * must not toggle copy selection. Verse strings are only read from bible/*.json.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const BibleCopy = require(path.join(root, "bible-copy.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "bible-copy.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const genesis = JSON.parse(readFileSync(path.join(root, "bible", "gn.json"), "utf8"));
const verse11 = genesis.chapters[0][0];
const verse12 = genesis.chapters[0][1];
const verse13 = genesis.chapters[0][2];
const verse15 = genesis.chapters[0][4];
assert.equal(verse11, "태초에 하나님이 천지를 창조하시니라");
assert.equal(
  BibleCopy.formatPayload("창세기", 1, 1, verse11),
  "창세기 1:1 태초에 하나님이 천지를 창조하시니라"
);
assert.equal(BibleCopy.formatPayload("창세기", 1, 1, verse11).includes(verse11), true);
assert.equal(BibleCopy.toastText("창세기", 1, 1), "창세기 1:1 구절을 복사했어요");
assert.equal(BibleCopy.formatPayload("", 1, 1, verse11), "");
assert.equal(BibleCopy.formatPayload("창세기", 0, 1, verse11), "");
assert.equal(BibleCopy.formatVerseRanges([3, 1, 2]), "1-3");
assert.equal(BibleCopy.formatVerseRanges([5, 1, 3]), "1, 3, 5");
assert.equal(BibleCopy.formatVerseRanges([8, 1, 5, 3, 4]), "1, 3-5, 8");
assert.equal(BibleCopy.formatRef("창세기", 1, [1]), "창세기 1:1");
assert.equal(BibleCopy.formatRef("창세기", 1, [1, 2, 3]), "창세기 1:1-3");
assert.equal(BibleCopy.formatRef("창세기", 1, [5, 1, 3]), "창세기 1:1, 3, 5");
assert.equal(BibleCopy.barLabel("창세기", 1, [1]), "창세기 1:1 (1구절)");
assert.equal(BibleCopy.barLabel("창세기", 1, [1, 2, 3]), "창세기 1:1-3 (3구절)");
assert.equal(BibleCopy.barLabel("창세기", 1, [5, 1, 3]), "창세기 1:1, 3, 5 (3구절)");
assert.equal(
  BibleCopy.formatSelectionPayload("창세기", 1, [{ verse: 1, text: verse11 }]),
  "창세기 1:1 태초에 하나님이 천지를 창조하시니라"
);
assert.equal(
  BibleCopy.formatSelectionPayload("창세기", 1, [
    { verse: 3, text: verse13 },
    { verse: 1, text: verse11 },
    { verse: 2, text: verse12 }
  ]),
  ["창세기 1:1-3", "1 " + verse11, "2 " + verse12, "3 " + verse13].join("\n")
);
assert.equal(
  BibleCopy.formatSelectionPayload("창세기", 1, [
    { verse: 5, text: verse15 },
    { verse: 1, text: verse11 },
    { verse: 3, text: verse13 }
  ]),
  ["창세기 1:1, 3, 5", "1 " + verse11, "3 " + verse13, "5 " + verse15].join("\n")
);
assert.equal(BibleCopy.toastSelectionText("창세기", 1, [1]), "창세기 1:1 구절을 복사했어요");
assert.equal(BibleCopy.toastSelectionText("창세기", 1, [3, 1, 2]), "창세기 1:1-3 (3구절)을 복사했어요");
assert.equal(BibleCopy.toastSelectionText("창세기", 1, [5, 1, 3]), "창세기 1:1, 3, 5 (3구절)을 복사했어요");
assert.equal(BibleCopy.MOVE_CANCEL_PX, 10);
assert.equal(BibleCopy.movedBeyond(10, 0, 10), false);
assert.equal(BibleCopy.movedBeyond(11, 0, 10), true);
assert.equal(BibleCopy.shouldSkipCopy({ moved: true }), true);
assert.equal(BibleCopy.shouldSkipCopy({ longPress: true }), true);
assert.equal(BibleCopy.shouldSkipCopy({ popupOpen: true }), true);
assert.equal(BibleCopy.shouldSkipCopy({ selectedText: "태초에" }), true);
assert.equal(BibleCopy.shouldSkipCopy({ selectedText: "   " }), false);
assert.equal(BibleCopy.shouldSkipCopy({ interactive: true }), true);
assert.equal(BibleCopy.shouldSkipCopy({}), false);

const source = readFileSync(path.join(root, "bible-copy.js"), "utf8");
assert.match(source, /nav\.clipboard/);
assert.match(source, /writeText/);
assert.match(source, /execCommand\("copy"\)/);
assert.match(source, /createElement\("textarea"\)/);
assert.doesNotMatch(source, /bible\/.+\.json/);
assert.doesNotMatch(source, /대한성서공회/);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="bible-copy\.js"><\/script>/);
assert.match(html, /BibleCopy\.formatSelectionPayload/);
assert.match(html, /BibleCopy\.writeClipboard/);
assert.match(html, /BibleCopy\.hasNonEmptySelection/);
assert.match(html, /구절을 탭해 여러 구절을 골라 복사할 수 있고, 길게 누르면 형광펜을 칠할 수 있어요/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
assert.match(html, /openHighlightPopup/);
assert.match(html, /BibleMarks\.LONG_PRESS_MS/);
assert.match(html, /id="bibleCopyBar"|bibleCopyBar/);
assert.match(html, /선택 해제/);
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
assert.doesNotMatch(sw, /deungbul-cache-v28/);
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.doesNotMatch(sw, /deungbul-cache-v21/);
assert.match(sw, /\.\/bible-copy\.js/);

const copied = [];
const previousClipboard = globalThis.navigator && globalThis.navigator.clipboard;
Object.defineProperty(globalThis.navigator, "clipboard", {
  configurable: true,
  value: {
    writeText: async (text) => { copied.push(text); }
  }
});
assert.equal(await BibleCopy.writeClipboard({ body: {} }, "창세기 1:1 " + verse11), true);
assert.deepEqual(copied, ["창세기 1:1 " + verse11]);

let fallbackCmd = "";
Object.defineProperty(globalThis.navigator, "clipboard", {
  configurable: true,
  value: {
    writeText: async () => { throw new Error("denied"); }
  }
});
function fakeDoc() {
  const kids = [];
  const body = {
    appendChild(el) { kids.push(el); el.parentNode = body; },
    removeChild(el) {
      const i = kids.indexOf(el);
      if (i >= 0) kids.splice(i, 1);
      el.parentNode = null;
    }
  };
  return {
    body,
    createElement() {
      return {
        value: "",
        style: {},
        parentNode: null,
        setAttribute() {},
        focus() {},
        select() {},
        setSelectionRange() {},
        remove() { if (this.parentNode) this.parentNode.removeChild(this); }
      };
    },
    execCommand(cmd) { fallbackCmd = cmd; return true; }
  };
}
assert.equal(await BibleCopy.writeClipboard(fakeDoc(), "fallback-copy"), true);
assert.equal(fallbackCmd, "copy");
Object.defineProperty(globalThis.navigator, "clipboard", {
  configurable: true,
  value: previousClipboard
});

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "headless bible-copy check needs Chrome or Chromium");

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
const pageOrigin = new URL(pageUrl).origin;
const profile = await mkdtemp(path.join(tmpdir(), "lp-bible-copy-"));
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

let pageWs = null;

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
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await delay(80);
  }
  throw new Error("timed out waiting for the page");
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

  await send("Page.enable");
  await send("Runtime.enable");
  try {
    await send("Browser.grantPermissions", {
      origin: pageOrigin,
      permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"]
    });
  } catch {
    // Headless Chrome may still allow the in-page clipboard spy below.
  }
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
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

  const opened = await evaluate(`(async () => {
    window.confirm = () => true;
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    ui.tab = "bible";
    renderAll();
    window.__bibleCopied = [];
    const clip = navigator.clipboard;
    if (clip && typeof clip.writeText === "function") {
      const orig = clip.writeText.bind(clip);
      clip.writeText = async (text) => {
        window.__bibleCopied.push(String(text));
        try { return await orig(text); } catch (e) { return undefined; }
      };
    }
    const ok = await openChapterViewModal("창세기", 1);
    const hint = document.querySelector("#modalBody .verse-hint");
    const verse = document.querySelector('#modalBody .verse[data-verse="1"] .verse-body');
    return {
      ok,
      hint: hint ? hint.textContent : "",
      verse: verse ? verse.textContent : "",
      desc: document.querySelector("#panels .section-desc") ? document.querySelector("#panels .section-desc").textContent : ""
    };
  })()`);
  assert.equal(opened.ok, true);
  assert.equal(opened.verse, verse11);
  assert.match(opened.hint, /여러 구절을 골라 복사/);
  assert.match(opened.desc, /여러 구절을 골라 복사/);
  await waitFor(async () => {
    const ready = await evaluate(`(() => {
      const el = document.querySelector('#modalBody .verse[data-verse="1"]');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 10;
    })()`);
    return ready;
  }, 4000);

  async function versePoint(n) {
    return evaluate(`(() => {
      const el = document.querySelector('#modalBody .verse[data-verse="${n}"]');
      if (!el) return null;
      const before = el.getBoundingClientRect();
      const visible = before.top >= 8 && before.bottom <= (window.innerHeight - 8) && before.height > 8;
      if (!visible) el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + Math.min(48, r.width / 2)), y: Math.round(r.top + r.height / 2) };
    })()`);
  }
  async function pointer(type, x, y) {
    await send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      clickCount: 1
    });
  }
  async function tapVerse(n) {
    const pt = await versePoint(n);
    assert.ok(pt, "verse " + n + " should be on screen");
    await pointer("mouseMoved", pt.x, pt.y);
    await pointer("mousePressed", pt.x, pt.y);
    await delay(40);
    await pointer("mouseReleased", pt.x, pt.y);
    await delay(40);
  }
  async function clickSelector(selector) {
    const pt = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const bar = el.closest("#bibleCopyBar");
      if (bar && bar.hidden) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return null;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert.ok(pt, selector + " should be clickable");
    await pointer("mouseMoved", pt.x, pt.y);
    await pointer("mousePressed", pt.x, pt.y);
    await delay(40);
    await pointer("mouseReleased", pt.x, pt.y);
  }
  async function snapshot() {
    return evaluate(`(() => {
      const toast = document.getElementById("toast");
      const pop = document.getElementById("hlPop");
      const bar = document.getElementById("bibleCopyBar");
      const label = document.getElementById("bibleCopyBarLabel");
      const selected = [...document.querySelectorAll("#modalBody .verse.verse-copy-selected")]
        .map((el) => el.getAttribute("data-verse"));
      return {
        copied: window.__bibleCopied.slice(),
        toast: toast ? toast.textContent : "",
        toastShow: !!(toast && toast.classList.contains("show")),
        popup: !!(pop && !pop.hidden),
        barHidden: !bar || bar.hidden,
        barLabel: label ? label.textContent : "",
        selected,
        chapter: document.querySelector("#modalBody .reader-verses")
          ? document.querySelector("#modalBody .reader-verses").getAttribute("data-ch")
          : "",
        textSelected: (window.getSelection() && window.getSelection().toString()) || ""
      };
    })()`);
  }
  async function clearCopySpy() {
    await evaluate(`(() => { window.__bibleCopied = []; return true; })()`);
  }

  await tapVerse(1);
  const afterTap = await waitFor(async () => {
    const snap = await snapshot();
    return !snap.barHidden && snap.selected.includes("1") ? snap : null;
  }, 4000);
  assert.deepEqual(afterTap.selected, ["1"]);
  assert.equal(afterTap.barHidden, false);
  assert.equal(afterTap.barLabel, "창세기 1:1 (1구절)");
  assert.deepEqual(afterTap.copied, []);
  assert.equal(afterTap.popup, false);

  await clickSelector("#bibleCopyBtn");
  const afterCopyOne = await waitFor(async () => {
    const snap = await snapshot();
    return snap.copied.length && snap.toast === "창세기 1:1 구절을 복사했어요" ? snap : null;
  }, 4000);
  assert.deepEqual(afterCopyOne.copied, ["창세기 1:1 " + verse11]);
  assert.equal(afterCopyOne.toast, "창세기 1:1 구절을 복사했어요");
  assert.equal(afterCopyOne.toastShow, true);
  assert.deepEqual(afterCopyOne.selected, []);
  assert.equal(afterCopyOne.barHidden, true);

  await clearCopySpy();
  await tapVerse(1);
  await tapVerse(2);
  await tapVerse(3);
  const afterContig = await snapshot();
  assert.deepEqual(afterContig.selected, ["1", "2", "3"]);
  assert.equal(afterContig.barLabel, "창세기 1:1-3 (3구절)");
  await clickSelector("#bibleCopyBtn");
  const contigPayload = ["창세기 1:1-3", "1 " + verse11, "2 " + verse12, "3 " + verse13].join("\n");
  const afterCopyContig = await waitFor(async () => {
    const snap = await snapshot();
    return snap.copied.length && snap.toast === "창세기 1:1-3 (3구절)을 복사했어요" ? snap : null;
  }, 4000);
  assert.deepEqual(afterCopyContig.copied, [contigPayload]);
  assert.equal(afterCopyContig.toast, "창세기 1:1-3 (3구절)을 복사했어요");
  assert.deepEqual(afterCopyContig.selected, []);
  assert.equal(afterCopyContig.barHidden, true);

  await clearCopySpy();
  await tapVerse(5);
  await tapVerse(1);
  await tapVerse(3);
  const afterSkip = await snapshot();
  assert.deepEqual(afterSkip.selected.sort((a, b) => Number(a) - Number(b)), ["1", "3", "5"]);
  assert.equal(afterSkip.barLabel, "창세기 1:1, 3, 5 (3구절)");
  await clickSelector("#bibleCopyBtn");
  const skipPayload = ["창세기 1:1, 3, 5", "1 " + verse11, "3 " + verse13, "5 " + verse15].join("\n");
  const afterCopySkip = await waitFor(async () => {
    const snap = await snapshot();
    return snap.copied.length && snap.toast === "창세기 1:1, 3, 5 (3구절)을 복사했어요" ? snap : null;
  }, 4000);
  assert.deepEqual(afterCopySkip.copied, [skipPayload]);
  assert.equal(afterCopySkip.toast, "창세기 1:1, 3, 5 (3구절)을 복사했어요");
  assert.deepEqual(afterCopySkip.selected, []);
  assert.equal(afterCopySkip.barHidden, true);

  await tapVerse(1);
  await tapVerse(2);
  const beforeDeselect = await snapshot();
  assert.deepEqual(beforeDeselect.selected, ["1", "2"]);
  await tapVerse(1);
  const afterDeselect = await snapshot();
  assert.deepEqual(afterDeselect.selected, ["2"]);
  assert.equal(afterDeselect.barLabel, "창세기 1:2 (1구절)");
  await clickSelector("#bibleCopyClearBtn");
  const afterClear = await snapshot();
  assert.deepEqual(afterClear.selected, []);
  assert.equal(afterClear.barHidden, true);

  await tapVerse(1);
  await tapVerse(3);
  const beforeChapter = await snapshot();
  assert.equal(beforeChapter.barHidden, false);
  await clickSelector("#nextCh");
  const afterChapter = await waitFor(async () => {
    const snap = await snapshot();
    return snap.chapter === "2" ? snap : null;
  }, 6000);
  assert.deepEqual(afterChapter.selected, []);
  assert.equal(afterChapter.barHidden, true);

  const reopened = await evaluate(`(async () => openChapterViewModal("창세기", 1))()`);
  assert.equal(reopened, true);
  await waitFor(async () => {
    const ready = await evaluate(`(() => {
      const el = document.querySelector('#modalBody .verse[data-verse="1"]');
      const root = document.querySelector("#modalBody .reader-verses");
      return !!(el && root && root.getAttribute("data-ch") === "1");
    })()`);
    return ready;
  }, 4000);

  await tapVerse(1);
  const pt2 = await versePoint(2);
  await pointer("mouseMoved", pt2.x, pt2.y);
  await pointer("mousePressed", pt2.x, pt2.y);
  await delay(650);
  const duringLong = await snapshot();
  assert.equal(duringLong.popup, true, "long-press should open the highlight palette");
  await pointer("mouseReleased", pt2.x, pt2.y);
  await delay(80);
  const afterLong = await snapshot();
  assert.equal(afterLong.popup, true);
  assert.deepEqual(afterLong.selected, ["1"], "long-press must not toggle copy selection");
  assert.equal(afterLong.selected.includes("2"), false);

  const dismissPoint = await versePoint(3);
  const popupStillOpen = await evaluate(`(() => {
    const pop = document.getElementById("hlPop");
    return !!(pop && !pop.hidden);
  })()`);
  assert.equal(popupStillOpen, true, "highlight palette should stay open until the dismiss tap");
  await pointer("mouseMoved", dismissPoint.x, dismissPoint.y);
  await pointer("mousePressed", dismissPoint.x, dismissPoint.y);
  await delay(40);
  await pointer("mouseReleased", dismissPoint.x, dismissPoint.y);
  await delay(80);
  const afterDismiss = await snapshot();
  assert.equal(afterDismiss.popup, false, "tap should dismiss the highlight palette");
  assert.deepEqual(afterDismiss.selected, ["1"], "dismiss tap must not toggle selection");

  await evaluate(`(() => {
    const body = document.querySelector('#modalBody .verse[data-verse="1"] .verse-body');
    const range = document.createRange();
    range.selectNodeContents(body);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  })()`);
  const selectedBefore = await snapshot();
  assert.ok(selectedBefore.textSelected.trim(), "verse text should be selected");
  await tapVerse(1);
  await delay(80);
  const afterSelect = await snapshot();
  assert.deepEqual(afterSelect.selected, ["1"], "text selection must not toggle copy selection");

  await evaluate(`(() => { const sel = window.getSelection(); if (sel) sel.removeAllRanges(); return true; })()`);
  const ptDrag = await versePoint(4);
  await pointer("mouseMoved", ptDrag.x, ptDrag.y);
  await pointer("mousePressed", ptDrag.x, ptDrag.y);
  await pointer("mouseMoved", ptDrag.x + 24, ptDrag.y + 2);
  await delay(40);
  await pointer("mouseReleased", ptDrag.x + 24, ptDrag.y + 2);
  await delay(80);
  const afterDrag = await snapshot();
  assert.deepEqual(afterDrag.selected, ["1"], "pointer drag must not toggle selection");
  assert.equal(afterDrag.selected.includes("4"), false);

  console.log("verify-bible-copy: ok");
} finally {
  try { if (pageWs) pageWs.close(); } catch { /* already closed */ }
  chrome.kill("SIGKILL");
  server.close();
  await delay(200);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
