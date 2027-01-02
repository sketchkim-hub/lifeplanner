/**
 * Read a Bible chapter and write a meditation note without leaving the text.
 * Saving uses the existing journal store, and verse copy / chapter nav / search stay intact.
 * Verse strings are only read from bible/*.json.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const BibleMeditation = require(path.join(root, "bible-meditation.js"));
const BibleCopy = require(path.join(root, "bible-copy.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "bible-meditation.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const genesis = JSON.parse(readFileSync(path.join(root, "bible", "gn.json"), "utf8"));
const verse11 = genesis.chapters[0][0];
const verse12 = genesis.chapters[0][1];
const verse13 = genesis.chapters[0][2];
assert.equal(verse11, "태초에 하나님이 천지를 창조하시니라");

assert.equal(BibleMeditation.chapterRef("창세기", 1), "창세기 1장");
assert.equal(BibleMeditation.chapterRef("", 1), "");
assert.deepEqual(
  BibleMeditation.passagePreset("창세기", 1, [], BibleCopy.formatRef),
  { qt: "창세기 1장", verse: "", selected: false }
);
assert.deepEqual(
  BibleMeditation.passagePreset("창세기", 1, [1, 2, 3], BibleCopy.formatRef),
  { qt: "창세기 1:1-3", verse: "창세기 1:1-3", selected: true }
);
assert.equal(
  BibleMeditation.quoteLines("창세기", 1, [
    { verse: 2, text: verse12 },
    { verse: 1, text: verse11 }
  ]),
  "창세기 1:1 " + verse11 + "\n창세기 1:2 " + verse12
);

const kept = BibleMeditation.applyAutoPassage(
  { qt: "창세기 1장", verse: "", autoQt: "창세기 1장", autoVerse: "", grace: "은혜" },
  { qt: "창세기 2장", verse: "" },
  ""
);
assert.equal(kept.qt, "창세기 2장");
assert.equal(kept.grace, "은혜");
const edited = BibleMeditation.applyAutoPassage(
  { qt: "내가 고친 본문", verse: "", autoQt: "창세기 1장", autoVerse: "", grace: "유지" },
  { qt: "창세기 2장", verse: "" },
  ""
);
assert.equal(edited.qt, "내가 고친 본문");
assert.equal(BibleMeditation.draftHasContent({ grace: "기록" }), true);
assert.equal(BibleMeditation.draftHasContent({ qt: "창세기 1장", autoQt: "창세기 1장" }), false);
assert.equal(BibleMeditation.isDesktopWidth(900), true);
assert.equal(BibleMeditation.isDesktopWidth(899), false);
assert.equal(BibleMeditation.journalKey(""), "lp_journal:guest");
assert.equal(BibleMeditation.draftKey("u1"), "lp_bible_med:u1");
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 0, clientHeight: 100, scrollHeight: 400 }, 12), false);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 0, clientHeight: 100, scrollHeight: 400 }, -12), true);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 300, clientHeight: 100, scrollHeight: 400 }, -12), false);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 300, clientHeight: 100, scrollHeight: 400 }, 12), true);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 40, clientHeight: 100, scrollHeight: 400 }, -12), true);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 0, clientHeight: 200, scrollHeight: 200 }, -12), false);
assert.equal(BibleMeditation.canScrollBy({ scrollTop: 40, clientHeight: 100, scrollHeight: 400 }, 0), false);
assert.equal(BibleMeditation.MOVE_LOCK_PX, 8);
assert.equal(BibleMeditation.areaHasInternalScroll({ scrollTop: 0, clientHeight: 110, scrollHeight: 112 }), true);
assert.equal(BibleMeditation.areaHasInternalScroll({ scrollTop: 0, clientHeight: 110, scrollHeight: 110 }), false);

const mem = {
  store: {},
  getItem(key) { return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null; },
  setItem(key, value) { this.store[key] = String(value); },
  removeItem(key) { delete this.store[key]; }
};
assert.equal(BibleMeditation.writeJournal(mem, "guest", [{ id: "j1", qt: "창세기 1장" }]), true);
assert.equal(BibleMeditation.readJournal(mem, "guest")[0].id, "j1");
assert.equal(BibleMeditation.writeDraft(mem, "guest", { grace: "임시", qt: "창세기 1장" }), true);
assert.equal(BibleMeditation.readDraft(mem, "guest").grace, "임시");
BibleMeditation.clearDraft(mem, "guest");
assert.equal(BibleMeditation.readDraft(mem, "guest"), null);

const source = readFileSync(path.join(root, "bible-meditation.js"), "utf8");
assert.doesNotMatch(source, /bible\/.+\.json/);
assert.doesNotMatch(source, /대한성서공회/);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="bible-meditation\.js"><\/script>/);
assert.match(html, /id="bibleMedPanel"/);
assert.match(html, /묵상노트 기록하기/);
assert.match(html, /id="bibleMedBtn"/);
assert.match(html, /id="bibleMedBtnEnd"/);
assert.match(html, /id="bibleCopyMedBtn"/);
assert.match(html, /묵상노트에서 보기/);
assert.match(html, /persist\("journal"\)/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
assert.match(html, /id="bibleCopyBtn"/);
assert.match(html, /id="prevChEnd"/);
assert.match(html, /id="bibleSearchInput"/);
assert.match(html, /overscroll-behavior:contain/);
assert.match(html, /BibleMeditation\.bindScrollLock/);
assert.match(html, /-webkit-overflow-scrolling:touch/);
assert.match(source, /bindScrollLock/);
assert.match(source, /canScrollBy/);
assert.match(source, /fitTextareaHeight/);
assert.match(html, /fitBibleMeditationAreas/);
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
assert.doesNotMatch(sw, /deungbul-cache-v26/);
assert.doesNotMatch(sw, /deungbul-cache-v25/);
assert.match(sw, /\.\/bible-meditation\.js/);

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "headless bible-meditation check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-bible-med-"));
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
  const shot = async (name) => {
    const dir = "/opt/cursor/artifacts";
    await mkdir(dir, { recursive: true });
    const image = await send("Page.captureScreenshot", { format: "png" });
    if (!image || !image.data) return;
    await writeFile(path.join(dir, name), Buffer.from(image.data, "base64"));
  };

  async function waitForApp() {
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
  }

  async function enterBible() {
    await evaluate(`(() => {
      window.confirm = () => true;
      document.getElementById("authScreen").style.display = "none";
      document.getElementById("mainApp").style.display = "block";
      ui.tab = "bible";
      ui.bibleBook = "창세기";
      renderAll();
      return true;
    })()`);
  }

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  });
  loadFired = false;
  await send("Page.navigate", { url: pageUrl });
  const loadDeadline = Date.now() + 15000;
  while (!loadFired) {
    if (Date.now() > loadDeadline) throw new Error("page load timed out");
    await delay(100);
  }
  await waitForApp();
  await enterBible();

  const opened = await evaluate(`(async () => {
    const ok = await openChapterViewModal("창세기", 1);
    const verse = document.querySelector('#modalBody .verse[data-verse="1"] .verse-body');
    return {
      ok,
      verse: verse ? verse.textContent : "",
      topBtn: !!document.getElementById("bibleMedBtn"),
      endBtn: !!document.getElementById("bibleMedBtnEnd"),
      attr: document.querySelector("#modalBody .bible-attr") ? document.querySelector("#modalBody .bible-attr").textContent : ""
    };
  })()`);
  assert.equal(opened.ok, true);
  assert.equal(opened.verse, verse11);
  assert.equal(opened.topBtn, true);
  assert.equal(opened.endBtn, true);
  assert.match(opened.attr, /대한성서공회/);

  const panel = await evaluate(`(() => {
    document.getElementById("bibleMedBtn").click();
    const verse = document.querySelector('#modalBody .verse[data-verse="1"] .verse-body');
    const panelEl = document.getElementById("bibleMedPanel");
    const verseRect = verse ? verse.getBoundingClientRect() : null;
    return {
      hidden: panelEl.hidden,
      qt: document.getElementById("bm_qt") ? document.getElementById("bm_qt").value : "",
      verseField: document.getElementById("bm_verse") ? document.getElementById("bm_verse").value : "",
      date: document.getElementById("bm_date") ? document.getElementById("bm_date").value : "",
      grace: !!document.getElementById("bm_grace"),
      application: !!document.getElementById("bm_app"),
      prayer: !!document.getElementById("bm_prayer"),
      mic: document.querySelectorAll('#bibleMedPanel [data-mic]').length,
      verseVisible: !!(verseRect && verseRect.width > 0 && verseRect.height > 0 && verseRect.bottom > 0 && verseRect.top < window.innerHeight),
      verseText: verse ? verse.textContent : "",
      modalOpen: document.getElementById("modalBackdrop").classList.contains("open"),
      tab: ui.tab
    };
  })()`);
  assert.equal(panel.hidden, false);
  assert.equal(panel.qt, "창세기 1장");
  assert.equal(panel.verseField, "");
  assert.ok(panel.date);
  assert.equal(panel.grace, true);
  assert.equal(panel.application, true);
  assert.equal(panel.prayer, true);
  assert.equal(panel.mic, 3);
  assert.equal(panel.verseVisible, true);
  assert.equal(panel.verseText, verse11);
  assert.equal(panel.modalOpen, true);
  assert.equal(panel.tab, "bible");
  await shot("bible-meditation-desktop.png");

  const drafted = await evaluate(`(() => {
    document.getElementById("bm_grace").value = "천지를 창조하신 하나님을 묵상합니다.";
    document.getElementById("bm_grace").dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("bmClose").click();
    const closed = document.getElementById("bibleMedPanel").hidden;
    document.getElementById("bibleMedBtnEnd").click();
    return {
      closed,
      grace: document.getElementById("bm_grace").value,
      verseVisible: !!document.querySelector('#modalBody .verse[data-verse="1"]')
    };
  })()`);
  assert.equal(drafted.closed, true);
  assert.equal(drafted.grace, "천지를 창조하신 하나님을 묵상합니다.");
  assert.equal(drafted.verseVisible, true);

  const moved = await evaluate(`(async () => {
    const ok = await openChapterViewModal("창세기", 2);
    return {
      ok,
      title: document.querySelector("#modalBody h3") ? document.querySelector("#modalBody h3").textContent : "",
      grace: document.getElementById("bm_grace") ? document.getElementById("bm_grace").value : "",
      qt: document.getElementById("bm_qt") ? document.getElementById("bm_qt").value : "",
      panelOpen: !document.getElementById("bibleMedPanel").hidden,
      verse: document.querySelector('#modalBody .verse[data-verse="1"] .verse-body')
        ? document.querySelector('#modalBody .verse[data-verse="1"] .verse-body').textContent
        : ""
    };
  })()`);
  assert.equal(moved.ok, true);
  assert.match(moved.title, /창세기 2장/);
  assert.equal(moved.grace, "천지를 창조하신 하나님을 묵상합니다.");
  assert.equal(moved.qt, "창세기 2장");
  assert.equal(moved.panelOpen, true);
  assert.ok(moved.verse);

  await evaluate(`(async () => {
    await openChapterViewModal("창세기", 1);
    const close = document.getElementById("bmClose");
    if (close) close.click();
    return true;
  })()`);
  await tapVerse(1);
  await tapVerse(2);
  await tapVerse(3);
  const selected = await evaluate(`(() => {
    const bar = document.getElementById("bibleCopyBar");
    const copyBtn = document.getElementById("bibleCopyBtn");
    const medBtn = document.getElementById("bibleCopyMedBtn");
    medBtn.click();
    return {
      barHidden: bar.hidden,
      copyLabel: copyBtn ? copyBtn.textContent : "",
      qt: document.getElementById("bm_qt").value,
      verseField: document.getElementById("bm_verse").value,
      quote: document.getElementById("bmQuote") ? document.getElementById("bmQuote").textContent : "",
      selected: document.querySelectorAll("#modalBody .verse-copy-selected").length,
      verse1: document.querySelector('#modalBody .verse[data-verse="1"] .verse-body').textContent
    };
  })()`);
  assert.equal(selected.copyLabel, "복사");
  assert.equal(selected.qt, "창세기 1:1-3");
  assert.equal(selected.verseField, "창세기 1:1-3");
  assert.match(selected.quote, /창세기 1:1 /);
  assert.equal(selected.quote.includes(verse11), true);
  assert.equal(selected.quote.includes(verse13), true);
  assert.equal(selected.selected, 3);
  assert.equal(selected.verse1, verse11);

  const saved = await evaluate(`(async () => {
    document.getElementById("bm_grace").value = "선택 구절로 묵상합니다.";
    document.getElementById("bm_app").value = "말씀을 붙들겠습니다.";
    document.getElementById("bm_prayer").value = "오늘도 말씀을 따라 살게 하소서.";
    document.getElementById("bmSave").click();
    await new Promise((r) => setTimeout(r, 50));
    const toast = document.getElementById("toast");
    return {
      journalCount: state.journal.length,
      qt: state.journal[0] ? state.journal[0].qt : "",
      verse: state.journal[0] ? state.journal[0].verse : "",
      grace: state.journal[0] ? state.journal[0].grace : "",
      application: state.journal[0] ? state.journal[0].application : "",
      prayer: state.journal[0] ? state.journal[0].prayer : "",
      panelHidden: document.getElementById("bibleMedPanel").hidden,
      modalOpen: document.getElementById("modalBackdrop").classList.contains("open"),
      toast: toast ? toast.textContent : "",
      cached: JSON.parse(localStorage.getItem("lp_journal:guest") || "null")
    };
  })()`);
  assert.equal(saved.journalCount, 1);
  assert.equal(saved.qt, "창세기 1:1-3");
  assert.equal(saved.verse, "창세기 1:1-3");
  assert.equal(saved.grace, "선택 구절로 묵상합니다.");
  assert.equal(saved.application, "말씀을 붙들겠습니다.");
  assert.equal(saved.prayer, "오늘도 말씀을 따라 살게 하소서.");
  assert.equal(saved.panelHidden, true);
  assert.equal(saved.modalOpen, true);
  assert.match(saved.toast, /묵상노트/);
  assert.equal(saved.cached.journal[0].grace, "선택 구절로 묵상합니다.");

  const listed = await evaluate(`(() => {
    ui.tab = "journal";
    renderAll();
    const card = document.querySelector(".journal-entry");
    return {
      text: card ? card.textContent : "",
      edit: !!document.querySelector("[data-edit]"),
      empty: !!document.querySelector("#journalList .empty")
    };
  })()`);
  assert.match(listed.text, /창세기 1:1-3/);
  assert.match(listed.text, /선택 구절로 묵상합니다/);
  assert.equal(listed.edit, true);
  assert.equal(listed.empty, false);
  await evaluate(`(() => {
    closeModal();
    ui.tab = "journal";
    renderAll();
    return true;
  })()`);
  await shot("bible-meditation-journal.png");

  loadFired = false;
  await send("Page.navigate", { url: pageUrl });
  const reloadDeadline = Date.now() + 15000;
  while (!loadFired) {
    if (Date.now() > reloadDeadline) throw new Error("reload timed out");
    await delay(100);
  }
  await waitForApp();
  const restored = await evaluate(`(() => {
    window.confirm = () => true;
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    ui.tab = "journal";
    renderAll();
    const card = document.querySelector(".journal-entry");
    return {
      count: state.journal.length,
      text: card ? card.textContent : ""
    };
  })()`);
  assert.equal(restored.count, 1);
  assert.match(restored.text, /선택 구절로 묵상합니다/);

  await enterBible();
  const openedAgain = await evaluate(`(async () => openChapterViewModal("창세기", 1))()`);
  assert.equal(openedAgain, true);
  await tapVerse(1);
  const compat = await evaluate(`(async () => {
    const selected = document.querySelectorAll("#modalBody .verse-copy-selected").length;
    const copyVisible = !document.getElementById("bibleCopyBar").hidden;
    document.getElementById("nextCh").click();
    await new Promise((r) => setTimeout(r, 250));
    const afterNext = document.querySelector("#modalBody h3") ? document.querySelector("#modalBody h3").textContent : "";
    document.getElementById("modalClose").click();
    document.getElementById("bibleSearchInput").value = "태초";
    document.getElementById("bibleSearchBtn").click();
    return { selected, copyVisible, afterNext };
  })()`);
  assert.equal(compat.selected, 1);
  assert.equal(compat.copyVisible, true);
  assert.match(compat.afterNext, /창세기 2장/);

  const searchHit = await waitFor(async () => {
    return evaluate(`(() => {
      const html = document.getElementById("bibleSearchResults") ? document.getElementById("bibleSearchResults").innerHTML : "";
      return html.includes("창세기 1:1") ? html : "";
    })()`);
  }, 20000);
  assert.match(searchHit, /창세기 1:1/);

  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  const mobileOpen = await evaluate(`(async () => {
    const ok = await openChapterViewModal("창세기", 1);
    document.getElementById("bibleMedBtn").click();
    const verse = document.querySelector('#modalBody .verse[data-verse="1"]');
    const verseRect = verse.getBoundingClientRect();
    const panelEl = document.getElementById("bibleMedPanel");
    return {
      ok,
      qt: document.getElementById("bm_qt").value,
      verseVisible: verseRect.top < window.innerHeight && verseRect.bottom > 0,
      expanded: !panelEl.classList.contains("collapsed") && !!document.getElementById("bm_grace")
    };
  })()`);
  assert.equal(mobileOpen.ok, true);
  assert.equal(mobileOpen.qt, "창세기 1장");
  assert.equal(mobileOpen.verseVisible, true);
  assert.equal(mobileOpen.expanded, true);
  await shot("bible-meditation-mobile.png");

  try {
    await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  } catch {
    // Headless Chrome can still accept touch events without this toggle.
  }
  async function touchDrag(x, y, dy) {
    await send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }]
    });
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      await send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: Math.round(y + (dy * i) / steps) }]
      });
      await delay(16);
    }
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await delay(80);
  }
  async function pointIn(selector) {
    return evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return null;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(28, r.height / 2)) };
    })()`);
  }

  const fitted = await evaluate(`(() => {
    const grace = document.getElementById("bm_grace");
    grace.value = Array.from({ length: 12 }, (_, i) => "긴 묵상 초안 " + (i + 1)).join("\\n");
    grace.dispatchEvent(new Event("input", { bubbles: true }));
    grace.scrollIntoView({ block: "center" });
    return {
      overflow: getComputedStyle(grace).overflowY,
      clientHeight: grace.clientHeight,
      scrollHeight: grace.scrollHeight,
      internal: grace.scrollHeight > grace.clientHeight + 1,
      height: grace.getBoundingClientRect().height
    };
  })()`);
  assert.equal(fitted.overflow, "hidden");
  assert.equal(fitted.internal, false);
  assert.ok(fitted.height > 140, "long draft textarea should grow instead of clipping");

  const beforeTextareaSwipe = await evaluate(`(() => {
    const modal = document.getElementById("modalBody");
    const body = document.querySelector("#bibleMedPanel .bible-med-body");
    const grace = document.getElementById("bm_grace");
    modal.scrollTop = 180;
    grace.scrollIntoView({ block: "center" });
    return { drawer: body.scrollTop, modal: modal.scrollTop };
  })()`);
  const gracePoint = await pointIn("#bm_grace");
  assert.ok(gracePoint, "grace textarea should be on screen");
  await touchDrag(gracePoint.x, gracePoint.y, -90);
  const afterTextareaSwipe = await evaluate(`(() => {
    const body = document.querySelector("#bibleMedPanel .bible-med-body");
    const modal = document.getElementById("modalBody");
    const grace = document.getElementById("bm_grace");
    return {
      drawer: body.scrollTop,
      modal: modal.scrollTop,
      internal: grace.scrollHeight > grace.clientHeight + 1
    };
  })()`);
  assert.ok(afterTextareaSwipe.drawer > beforeTextareaSwipe.drawer + 20, "textarea swipe should scroll the drawer");
  assert.equal(afterTextareaSwipe.modal, beforeTextareaSwipe.modal);
  assert.equal(afterTextareaSwipe.internal, false);

  await evaluate(`(() => {
    const body = document.querySelector("#bibleMedPanel .bible-med-body");
    body.scrollTop = body.scrollHeight;
    return body.scrollTop;
  })()`);
  const bottomBefore = await evaluate(`document.querySelector("#bibleMedPanel .bible-med-body").scrollTop`);
  assert.ok(bottomBefore > 40, "drawer should be able to reach the bottom");
  const drawerPoint = await pointIn("#bibleMedPanel .bible-med-body");
  assert.ok(drawerPoint, "drawer body should be on screen");
  await touchDrag(drawerPoint.x, drawerPoint.y + 40, 110);
  const afterScrollUp = await evaluate(`(() => {
    const body = document.querySelector("#bibleMedPanel .bible-med-body");
    const modal = document.getElementById("modalBody");
    return { drawer: body.scrollTop, modal: modal.scrollTop };
  })()`);
  assert.ok(afterScrollUp.drawer < bottomBefore - 20, "upward gesture from the bottom should scroll the drawer back up");
  assert.equal(afterScrollUp.modal, beforeTextareaSwipe.modal);

  const biblePoint = await evaluate(`(() => {
    const verse = document.querySelector('#modalBody .verse[data-verse="2"]');
    const r = verse.getBoundingClientRect();
    return { x: Math.round(r.left + 24), y: Math.round(r.top + r.height / 2) };
  })()`);
  const bibleBefore = await evaluate(`document.getElementById("modalBody").scrollTop`);
  await touchDrag(biblePoint.x, biblePoint.y, -70);
  const bibleAfter = await evaluate(`document.getElementById("modalBody").scrollTop`);
  assert.notEqual(bibleAfter, bibleBefore);

  const collapsedRestore = await evaluate(`(async () => {
    const long = Array.from({ length: 16 }, (_, i) => "접힌 초안 줄 " + (i + 1)).join("\\n");
    const closeBtn = document.getElementById("bmClose");
    if (closeBtn) closeBtn.click();
    if (document.getElementById("modalBackdrop").classList.contains("open")) closeModal();
    BibleMeditation.writeDraft(localStorage, "guest", {
      date: "2026-12-29",
      qt: "창세기 1장",
      verse: "",
      grace: long,
      application: "",
      prayer: "",
      autoQt: "창세기 1장",
      autoVerse: "",
      quote: "",
      book: "창세기",
      chapter: 1,
      open: true,
      collapsed: true
    });
    await openChapterViewModal("창세기", 1);
    const panel = document.getElementById("bibleMedPanel");
    const collapsed = panel.classList.contains("collapsed");
    const expandBtn = document.getElementById("bmCollapse");
    if (expandBtn) expandBtn.click();
    const grace = document.getElementById("bm_grace");
    return {
      collapsed,
      expanded: !panel.classList.contains("collapsed"),
      value: grace.value,
      clientHeight: grace.clientHeight,
      scrollHeight: grace.scrollHeight,
      clipped: grace.scrollHeight > grace.clientHeight + 1,
      height: grace.getBoundingClientRect().height
    };
  })()`);
  assert.equal(collapsedRestore.collapsed, true);
  assert.equal(collapsedRestore.expanded, true);
  assert.match(collapsedRestore.value, /접힌 초안 줄 16/);
  assert.equal(collapsedRestore.clipped, false);
  assert.ok(collapsedRestore.height > 160, "expanded draft textarea should show the restored long text");

  const mobile = await evaluate(`(() => {
    const panelEl = document.getElementById("bibleMedPanel");
    document.getElementById("bmCollapse").click();
    const collapsed = panelEl.classList.contains("collapsed");
    const verseAfter = document.querySelector('#modalBody .verse[data-verse="1"]').getBoundingClientRect();
    return {
      collapsed,
      verseAfterVisible: verseAfter.top < window.innerHeight && verseAfter.height > 0
    };
  })()`);
  assert.equal(mobile.collapsed, true);
  assert.equal(mobile.verseAfterVisible, true);
  await shot("bible-meditation-mobile-collapsed.png");

  console.log("verify-bible-meditation: ok");
} finally {
  try { if (pageWs) pageWs.close(); } catch { /* already closed */ }
  chrome.kill("SIGKILL");
  server.close();
  await delay(200);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
