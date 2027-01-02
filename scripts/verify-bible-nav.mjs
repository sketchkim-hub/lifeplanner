/**
 * Chapter navigation at the bottom of the reader.
 * Previous / next share the top buttons' neighbor step, including
 * crossing from the last chapter of a book into the next book.
 * Genesis 1 has no previous chapter. Revelation 22 has no next chapter.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const BibleNav = require(path.join(root, "bible-nav.js"));
const BibleSearch = require(path.join(root, "bible-search.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "bible-nav.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const html = await readFile(path.join(root, "index.html"), "utf8");
const sw = await readFile(path.join(root, "sw.js"), "utf8");

assert.match(html, /<script src="bible-nav\.js"><\/script>/);
assert.match(html, /BibleNav\.step/);
assert.match(html, /function neighborChapter/);
assert.match(html, /function goNeighborChapter/);
assert.match(html, /function scrollChapterViewToTop/);
assert.match(html, /scrollTo\(\{top:0, behavior:"smooth"\}\)/);
assert.match(html, /Number\(btn\.getAttribute\("data-chapternav"\)\)/);
assert.match(html, /paintChapter\(bookName, chapterNum, focusVerse\);[\s\S]*?return true;/);
assert.equal((html.match(/\[data-chapternav\]/g) || []).length, 1);
assert.equal((html.match(/data-chapternav="-1"/g) || []).length, 2);
assert.equal((html.match(/data-chapternav="1"/g) || []).length, 2);
assert.equal((html.match(/← 이전 장/g) || []).length, 2);
assert.equal((html.match(/다음 장 →/g) || []).length, 2);
assert.equal((html.match(/본문 처음으로/g) || []).length, 1);
assert.match(html, /id="prevCh"/);
assert.match(html, /id="nextCh"/);
assert.match(html, /id="prevChEnd"/);
assert.match(html, /id="nextChEnd"/);
assert.match(html, /id="chapterToStart"/);
assert.match(html, /class="chapter-read-nav"/);
assert.doesNotMatch(html, /if\(chapterNum>1\) openChapterViewModal/);
assert.doesNotMatch(html, /if\(chapterNum<maxCh\) openChapterViewModal/);

const endBox = html.slice(html.indexOf('class="chapter-read-end"'), html.indexOf('class="bible-note"'));
assert.match(endBox, /이 장 읽음/);
assert.match(endBox, /id="prevChEnd"[^>]*>← 이전 장/);
assert.match(endBox, /id="nextChEnd"[^>]*>다음 장 →/);
assert.match(endBox, /id="chapterToStart"[^>]*>본문 처음으로/);
assert.match(endBox, /btn outline small/);
assert.ok(endBox.indexOf("이 장 읽음") < endBox.indexOf("chapter-read-nav"));
assert.match(html, /내 메모 · 붙여넣기/);
assert.match(html, /id="bibleNote"/);
assert.match(html, /id="ttsBtn"/);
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
assert.doesNotMatch(sw, /deungbul-cache-v28/);
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.doesNotMatch(sw, /deungbul-cache-v13/);
assert.match(sw, /\.\/bible-nav\.js/);
assert.equal((sw.match(/bible-nav\.js/g) || []).length, 1);

function tuples(name) {
  const m = html.match(new RegExp("const " + name + " = \\[([\\s\\S]*?)\\];"));
  assert.ok(m, name);
  return [...m[1].matchAll(/\["([^"]+)",(\d+)\]/g)].map((x) => [x[1], Number(x[2])]);
}
const pageBooks = [...tuples("BOOKS"), ...tuples("NT_BOOKS")];
assert.equal(pageBooks.length, 66);
assert.equal(pageBooks[0][0], "창세기");
assert.equal(pageBooks[0][1], 50);
assert.equal(pageBooks[pageBooks.length - 1][0], "요한계시록");
assert.equal(pageBooks[pageBooks.length - 1][1], 22);

function at(catalog, book, chapter, delta) {
  return BibleNav.step(catalog, book, chapter, delta);
}

assert.equal(at(pageBooks, "창세기", 1, -1), null);
assert.deepEqual(at(pageBooks, "창세기", 1, 1), { book: "창세기", chapter: 2 });
assert.deepEqual(at(pageBooks, "창세기", "2", 1), { book: "창세기", chapter: 3 });
assert.deepEqual(at(pageBooks, "창세기", 50, 1), { book: "출애굽기", chapter: 1 });
assert.deepEqual(at(pageBooks, "출애굽기", 1, -1), { book: "창세기", chapter: 50 });
assert.deepEqual(at(pageBooks, "말라기", 4, 1), { book: "마태복음", chapter: 1 });
assert.deepEqual(at(pageBooks, "마태복음", 1, -1), { book: "말라기", chapter: 4 });
assert.deepEqual(at(pageBooks, "오바댜", 1, -1), { book: "아모스", chapter: 9 });
assert.deepEqual(at(pageBooks, "오바댜", 1, 1), { book: "요나", chapter: 1 });
assert.deepEqual(at(pageBooks, "시편", 150, 1), { book: "잠언", chapter: 1 });
assert.deepEqual(at(pageBooks, "빌레몬서", 1, 1), { book: "히브리서", chapter: 1 });
assert.deepEqual(at(pageBooks, "유다서", 1, 1), { book: "요한계시록", chapter: 1 });
assert.deepEqual(at(pageBooks, "요한계시록", 1, -1), { book: "유다서", chapter: 1 });
assert.deepEqual(at(pageBooks, "요한계시록", 22, -1), { book: "요한계시록", chapter: 21 });
assert.equal(at(pageBooks, "요한계시록", 22, 1), null);
assert.equal(at(pageBooks, "없는책", 1, 1), null);
assert.equal(at(pageBooks, "창세기", 0, 1), null);
assert.equal(at(pageBooks, "창세기", 51, 1), null);
assert.equal(at(pageBooks, "창세기", 1, 0), null);
assert.equal(at(pageBooks, "창세기", 1, 2), null);
assert.equal(at(pageBooks, "창세기", 1.5, 1), null);

const frozen = pageBooks.map((row) => Object.freeze([...row]));
Object.freeze(frozen);
assert.deepEqual(at(frozen, "요나", 4, 1), { book: "미가", chapter: 1 });
assert.equal(frozen.length, 66);
assert.equal(frozen[0][1], 50);

function walkForward(catalog) {
  const nameOf = (entry) => (Array.isArray(entry) ? entry[0] : entry.name);
  const steps = [];
  let cursor = { book: nameOf(catalog[0]), chapter: 1 };
  while (cursor && steps.length < 2000) {
    steps.push(cursor.book + ":" + cursor.chapter);
    cursor = BibleNav.step(catalog, cursor.book, cursor.chapter, 1);
  }
  return steps;
}
const forward = walkForward(pageBooks);
const forwardObjects = walkForward(BibleSearch.books);
assert.deepEqual(forward, forwardObjects);
const chapterTotal = pageBooks.reduce((sum, row) => sum + row[1], 0);
assert.equal(forward.length, chapterTotal);
assert.equal(forward[0], "창세기:1");
assert.equal(forward[forward.length - 1], "요한계시록:22");

const backward = [];
let cursor = { book: "요한계시록", chapter: 22 };
while (cursor && backward.length < 2000) {
  backward.push(cursor.book + ":" + cursor.chapter);
  cursor = BibleNav.step(pageBooks, cursor.book, cursor.chapter, -1);
}
assert.deepEqual(backward, [...forward].reverse());

console.log("verify-bible-nav: rules ok", chapterTotal, "chapters");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "chapter nav check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-nav-"));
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

const SNAPSHOT = `(() => {
  const modal = document.getElementById("modalBody");
  const box = modal.querySelector(".chapter-read-end");
  const nav = modal.querySelector(".chapter-read-nav");
  const label = box ? box.querySelector(".ch-read-check") : null;
  const boxRect = box ? box.getBoundingClientRect() : null;
  const buttons = nav ? [...nav.querySelectorAll("button")].map((b) => {
    const r = b.getBoundingClientRect();
    return {
      id: b.id,
      text: b.textContent,
      className: b.className,
      disabled: !!b.disabled,
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom
    };
  }) : [];
  const labelRect = label ? label.getBoundingClientRect() : null;
  const navRect = nav ? nav.getBoundingClientRect() : null;
  const modalRect = modal.getBoundingClientRect();
  return {
    title: modal.querySelector("h3") ? modal.querySelector("h3").textContent : "",
    book: ui.bibleBook,
    select: document.getElementById("bibleBookSelect") ? document.getElementById("bibleBookSelect").value : "",
    scrollTop: modal.scrollTop,
    scrollHeight: modal.scrollHeight,
    clientHeight: modal.clientHeight,
    prevDisabled: !!(document.getElementById("prevCh") && document.getElementById("prevCh").disabled),
    nextDisabled: !!(document.getElementById("nextCh") && document.getElementById("nextCh").disabled),
    prevEndDisabled: !!(document.getElementById("prevChEnd") && document.getElementById("prevChEnd").disabled),
    nextEndDisabled: !!(document.getElementById("nextChEnd") && document.getElementById("nextChEnd").disabled),
    hasNav: !!document.getElementById("prevCh") && !!document.getElementById("prevChEnd") && !!document.getElementById("chapterToStart"),
    start: document.getElementById("chapterToStart") ? document.getElementById("chapterToStart").textContent : "",
    reads: [...modal.querySelectorAll("[data-viewread]")].map((el) => el.checked),
    note: !!document.getElementById("bibleNote"),
    save: !!document.getElementById("saveNoteBtn"),
    tts: !!document.getElementById("ttsBtn"),
    attr: modal.querySelector(".bible-attr") ? modal.querySelector(".bible-attr").textContent : "",
    verses: !!modal.querySelector(".reader-verses"),
    verseBook: modal.querySelector(".reader-verses") ? modal.querySelector(".reader-verses").dataset.book : "",
    verseCh: modal.querySelector(".reader-verses") ? modal.querySelector(".reader-verses").dataset.ch : "",
    boxOverflow: box ? box.scrollWidth - box.clientWidth : 999,
    modalOverflow: modalRect.right - window.innerWidth,
    labelTop: labelRect ? labelRect.top : 0,
    labelRight: labelRect ? labelRect.right : 0,
    labelBottom: labelRect ? labelRect.bottom : 0,
    navTop: navRect ? navRect.top : 0,
    navLeft: navRect ? navRect.left : 0,
    boxLeft: boxRect ? boxRect.left : 0,
    boxRight: boxRect ? boxRect.right : 0,
    buttons
  };
})()`;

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
    if (msg.method === "Log.entryAdded" && msg.params.entry && msg.params.entry.level === "error") {
      track("log", msg.params.entry.text);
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
  const setViewport = (width, height, mobile) => send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile
  });
  const shot = async (name) => {
    const dir = "/opt/cursor/artifacts";
    await mkdir(dir, { recursive: true });
    const image = await send("Page.captureScreenshot", { format: "png" });
    if (!image || !image.data) return;
    const file = path.join(dir, name);
    await writeFile(file, Buffer.from(image.data, "base64"));
    console.log("screenshot:", file);
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await setViewport(360, 740, true);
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

  async function openChapter(book, chapter) {
    const opened = await evaluate(`(async () => {
      ui.bibleBook = ${JSON.stringify(book)};
      const sel = document.getElementById("bibleBookSelect");
      if (sel) sel.value = ui.bibleBook;
      renderBibleChapters();
      return openChapterViewModal(${JSON.stringify(book)}, ${chapter});
    })()`);
    assert.equal(opened, true, book + " " + chapter);
    const snap = await evaluate(SNAPSHOT);
    assert.equal(snap.verseBook, book, snap.title);
    assert.equal(snap.verseCh, String(chapter), snap.title);
    assert.equal(snap.reads.length, 2, "top and bottom read checkboxes");
    assert.equal(snap.note, true);
    assert.equal(snap.save, true);
    assert.equal(snap.tts, true);
    assert.match(snap.attr, /대한성서공회/);
    assert.equal(snap.start, "본문 처음으로");
    assert.equal(snap.buttons.length, 3);
    snap.buttons.forEach((b) => assert.match(b.className, /btn outline small/));
    assert.equal(snap.prevDisabled, snap.prevEndDisabled);
    assert.equal(snap.nextDisabled, snap.nextEndDisabled);
    return snap;
  }

  function assertFits(snap, where) {
    assert.ok(snap.boxOverflow <= 1, where + " box overflow " + snap.boxOverflow);
    assert.ok(snap.modalOverflow <= 1, where + " modal overflow " + snap.modalOverflow);
    const wrapped = snap.navTop >= snap.labelBottom - 4;
    const beside = Math.abs(snap.navTop - snap.labelTop) < 16 && snap.navLeft >= snap.labelRight - 2;
    assert.ok(wrapped || beside, where + " nav placement " + JSON.stringify({
      labelTop: snap.labelTop, labelBottom: snap.labelBottom, navTop: snap.navTop, navLeft: snap.navLeft, labelRight: snap.labelRight
    }));
    snap.buttons.forEach((b) => {
      assert.ok(b.left >= snap.boxLeft - 1, where + " " + b.id + " left");
      assert.ok(b.right <= snap.boxRight + 1, where + " " + b.id + " right " + b.right + " > " + snap.boxRight);
    });
    return { wrapped, beside };
  }

  let snap = await openChapter("창세기", 1);
  assert.equal(snap.prevDisabled, true);
  assert.equal(snap.nextDisabled, false);
  assert.equal(snap.prevEndDisabled, true);
  assert.equal(snap.nextEndDisabled, false);
  assert.deepEqual(snap.reads, [false, false]);
  const mobilePlace = assertFits(snap, "360 genesis");
  assert.equal(mobilePlace.wrapped, true, "360px should wrap the buttons under the checkbox");

  const scrolled = await evaluate(`(() => {
    const modal = document.getElementById("modalBody");
    modal.scrollTop = modal.scrollHeight;
    return modal.scrollTop;
  })()`);
  assert.ok(scrolled > 80, "genesis 1 should scroll, got " + scrolled);
  await shot("bible-nav-mobile-end.png");
  await evaluate(`document.getElementById("chapterToStart").click()`);
  const backToTop = await waitScroll(evaluate, 2, 4000);
  assert.ok(backToTop <= 2, "scroll to chapter start, got " + backToTop);
  snap = await evaluate(SNAPSHOT);
  assert.match(snap.title, /창세기 1장/);
  assert.equal(snap.verseCh, "1");
  await shot("bible-nav-mobile-top.png");

  await evaluate(`document.getElementById("prevChEnd").click()`);
  await delay(200);
  snap = await evaluate(SNAPSHOT);
  assert.equal(snap.verseCh, "1", "disabled previous button must stay on Genesis 1");

  await evaluate(`document.getElementById("nextChEnd").click()`);
  snap = await waitChapter(evaluate, "창세기", "2");
  const afterBottomNext = await waitScroll(evaluate, 4, 4000);
  assert.ok(afterBottomNext <= 4, "bottom next should show the top of the new chapter, got " + afterBottomNext);
  assert.equal(snap.book, "창세기");

  await evaluate(`document.getElementById("nextCh").click()`);
  snap = await waitChapter(evaluate, "창세기", "3");
  assert.equal(snap.book, "창세기");

  snap = await openChapter("오바댜", 1);
  assert.equal(snap.prevDisabled, false, "Obadiah should cross back to Amos");
  assert.equal(snap.nextDisabled, false, "Obadiah should cross forward to Jonah");
  assertFits(snap, "360 obadiah");
  await evaluate(`(() => { document.getElementById("modalBody").scrollTop = document.getElementById("modalBody").scrollHeight; return true; })()`);
  await shot("bible-nav-mobile-obadiah.png");
  await evaluate(`document.getElementById("prevCh").click()`);
  snap = await waitChapter(evaluate, "아모스", "9");
  assert.equal(snap.book, "아모스");
  assert.equal(snap.select, "아모스");

  snap = await openChapter("오바댜", 1);
  await evaluate(`document.getElementById("nextChEnd").click()`);
  snap = await waitChapter(evaluate, "요나", "1");
  assert.equal(snap.book, "요나");
  const jonahTop = await waitScroll(evaluate, 4, 4000);
  assert.ok(jonahTop <= 4, "crossing books from the bottom should scroll to the top, got " + jonahTop);

  await setViewport(1100, 900, false);
  await delay(100);
  snap = await openChapter("말라기", 4);
  const wide = assertFits(snap, "1100 malachi");
  assert.equal(wide.beside, true, "wide layout should keep the buttons to the right of the checkbox");
  assert.equal(wide.wrapped, false, "wide layout should stay on one row");
  await evaluate(`(() => { document.getElementById("modalBody").scrollTop = document.getElementById("modalBody").scrollHeight; return true; })()`);
  await shot("bible-nav-desktop-end.png");
  await evaluate(`document.getElementById("nextChEnd").click()`);
  snap = await waitChapter(evaluate, "마태복음", "1");
  assert.equal(snap.book, "마태복음");
  assert.equal(snap.select, "마태복음");
  const matthewTop = await waitScroll(evaluate, 4, 4000);
  assert.ok(matthewTop <= 4, "Matthew 1 should open at the top, got " + matthewTop);

  snap = await openChapter("요한계시록", 22);
  assert.equal(snap.nextDisabled, true);
  assert.equal(snap.nextEndDisabled, true);
  assert.equal(snap.prevDisabled, false);
  assert.equal(snap.prevEndDisabled, false);
  await evaluate(`document.getElementById("nextChEnd").click()`);
  await delay(250);
  snap = await evaluate(SNAPSHOT);
  assert.equal(snap.verseBook, "요한계시록");
  assert.equal(snap.verseCh, "22");
  await evaluate(`document.getElementById("prevChEnd").click()`);
  snap = await waitChapter(evaluate, "요한계시록", "21");
  assert.equal(snap.nextDisabled, false);

  await evaluate(`document.querySelector(".chapter-read-end [data-viewread]").click()`);
  snap = await evaluate(SNAPSHOT);
  assert.deepEqual(snap.reads, [true, true]);
  await evaluate(`document.querySelector("#modalBody [data-viewread]").click()`);
  snap = await evaluate(SNAPSHOT);
  assert.deepEqual(snap.reads, [false, false]);

  assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
  console.log("verify-bible-nav: page ok");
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
async function waitChapter(evaluate, book, chapter) {
  return waitFor(async () => {
    const snap = await evaluate(SNAPSHOT);
    if (snap.verseBook === book && snap.verseCh === String(chapter) && snap.verses && snap.hasNav) return snap;
    return null;
  }, 8000);
}
async function waitScroll(evaluate, max, timeout) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    last = await evaluate(`document.getElementById("modalBody").scrollTop`);
    if (last <= max) return last;
    await delay(50);
  }
  return last;
}
