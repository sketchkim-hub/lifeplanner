/**
 * Search and reference parsing against the real 개역한글 JSON.
 * The verse strings are only read. Nothing in bible/ is written.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const BibleSearch = require(path.join(root, "bible-search.js"));

const {
  books,
  prepareQuery,
  parseReference,
  findMatchRanges,
  highlightHtml,
  searchBooks,
  jumpHit,
  bookNamesForScope
} = BibleSearch;

function readJson(file) {
  return JSON.parse(readFileSync(path.join(root, "bible", file), "utf8"));
}

function unescapeHtml(html) {
  return html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

function plain(html) {
  return unescapeHtml(html.replace(/<mark class="bible-hit">/g, "").replace(/<\/mark>/g, ""));
}

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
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
assert.match(sw, /\.\/bible-search\.js/);
assert.match(html, /<script src="bible-search\.js"><\/script>/);
assert.match(html, /function stripVerseNumbersForTTS/);
assert.match(html, /function toggleTTS/);
assert.match(html, /function stopTTS/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);

const bibleBlock = html.slice(html.indexOf("function renderBible()"), html.indexOf("function getBookChapterCount"));
const noticeAt = bibleBlock.indexOf("BIBLE_ATTRIBUTION");
const pickerAt = bibleBlock.indexOf("어느 책을 읽으시겠어요");
const gridAt = bibleBlock.indexOf('id="chapterGrid"');
const searchAt = bibleBlock.indexOf(">본문 검색<");
assert.ok(noticeAt !== -1 && noticeAt < pickerAt, "copyright notice stays above the book picker");
assert.ok(pickerAt !== -1 && pickerAt < gridAt, "book picker stays above the chapter buttons");
assert.ok(gridAt !== -1 && gridAt < searchAt, "book/chapter picker stays above 본문 검색");
assert.match(bibleBlock, /id="bibleSearchPanel"/);
assert.match(bibleBlock, /id="bibleSearchClose"/);
assert.match(bibleBlock, /검색결과 닫기/);
assert.match(bibleBlock, /id="bibleSearchClear"/);
assert.match(bibleBlock, />지우기</);
assert.match(html, /function clearBibleSearch/);
assert.match(html, /function bibleSearchResultsOpen/);
assert.match(html, /else if\(e\.key==="Escape"\)\{ e\.preventDefault\(\); clearBibleSearch\(\); \}/);
assert.match(html, /openBibleSearchResult\(hit\.dataset\.book, chapter, verse\)/);
assert.match(html, /clearBibleSearch\(\);\s*openChapterViewModal/);

function tuples(name) {
  const m = html.match(new RegExp("const " + name + " = \\[([\\s\\S]*?)\\];"));
  assert.ok(m, name);
  return [...m[1].matchAll(/\["([^"]+)",(\d+)\]/g)].map((x) => [x[1], Number(x[2])]);
}
const appBooks = [...tuples("BOOKS"), ...tuples("NT_BOOKS")];
const ids = [...html.match(/const BIBLE_FILE_IDS = \[([\s\S]*?)\];/)[1].matchAll(/"([a-z0-9]+)"/g)].map((x) => x[1]);
assert.equal(appBooks.length, 66);
assert.equal(ids.length, 66);
assert.equal(books.length, 66);
books.forEach((book, i) => {
  assert.equal(book.name, appBooks[i][0], book.fileId);
  assert.equal(book.chapters, appBooks[i][1], book.name);
  assert.equal(book.fileId, ids[i], book.name);
  const data = readJson(book.fileId + ".json");
  assert.equal(data.id, book.fileId);
  assert.equal(data.chapters.length, book.chapters, book.name);
  if (book.fileId === "1jn") assert.equal(data.sourceName, "요한일서");
  else assert.equal(data.sourceName, book.name);
});

assert.equal(bookNamesForScope("ot").length, 39);
assert.equal(bookNamesForScope("nt").length, 27);
assert.equal(bookNamesForScope("all").length, 66);
assert.deepEqual(bookNamesForScope("요한복음"), ["요한복음"]);

const johnRef = parseReference("요 3:16");
assert.equal(johnRef.book, "요한복음");
assert.equal(johnRef.chapter, 3);
assert.equal(johnRef.verse, 16);
assert.deepEqual(parseReference("요한복음 3장 16절"), johnRef);
assert.deepEqual(parseReference("요한복음3:16"), johnRef);
assert.deepEqual(parseReference("  요  3 : 16절  "), johnRef);

const gen = parseReference("창 1");
assert.equal(gen.book, "창세기");
assert.equal(gen.chapter, 1);
assert.equal(gen.verse, null);
assert.deepEqual(parseReference("창세기 1장"), gen);

const ps = parseReference("시 23편 1절");
assert.equal(ps.book, "시편");
assert.equal(ps.chapter, 23);
assert.equal(ps.verse, 1);

assert.equal(parseReference("요일 1:1").book, "요한1서");
assert.equal(parseReference("요한일서 1장 1절").book, "요한1서");
assert.equal(parseReference("요한1서 1:1").book, "요한1서");
assert.equal(parseReference("욜 1:1").book, "요엘");
assert.equal(parseReference("욘 1:1").book, "요나");
assert.equal(parseReference("계 1:1").book, "요한계시록");
assert.equal(parseReference("고전 13:4").book, "고린도전서");
assert.equal(parseReference("요 99:1"), null);
assert.equal(parseReference("사랑"), null);
assert.equal(parseReference("하나님"), null);
assert.equal(parseReference("사랑하는"), null);
assert.equal(prepareQuery("  사랑  ").ok, true);
assert.equal(prepareQuery("   ").ok, false);
assert.equal(prepareQuery("abc").ok, false);
assert.equal(prepareQuery("ㄱ").ok, true);

const jhn = readJson("jhn.json");
const john316 = jhn.chapters[2][15];
assert.equal(john316, "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 이는 저를 믿는 자마다 멸망치 않고 영생을 얻게 하려 하심이니라");
const before = john316;
const johnHits = searchBooks([{ name: "요한복음", chapters: jhn.chapters }], "독생자");
const john316Hit = johnHits.find((h) => h.chapter === 3 && h.verse === 16);
assert.ok(john316Hit, "독생자 should find 요한복음 3:16");
assert.equal(jhn.chapters[2][15], before);
const highlighted = highlightHtml(john316Hit.text, john316Hit.ranges);
assert.match(highlighted, /<mark class="bible-hit">독생자<\/mark>/);
assert.equal(plain(highlighted), john316);
assert.equal(jumpHit(johnRef, jhn.chapters).label, "요한복음 3:16");
console.log("독생자 →", john316Hit.book, john316Hit.chapter + ":" + john316Hit.verse);
console.log(highlighted);

const psData = readJson("ps.json");
assert.equal(psData.chapters[22][0], "여호와는 나의 목자시니 내가 부족함이 없으리로다");
const shepherd = searchBooks([{ name: "시편", chapters: psData.chapters }], "목자");
const ps23 = shepherd.find((h) => h.chapter === 23 && h.verse === 1);
assert.ok(ps23);
assert.match(highlightHtml(ps23.text, ps23.ranges), /<mark class="bible-hit">목자<\/mark>/);
const spacedShepherd = searchBooks([{ name: "시편", chapters: psData.chapters }], "목 자");
assert.ok(spacedShepherd.some((h) => h.chapter === 23 && h.verse === 1));

const all = books.map((book) => ({
  name: book.name,
  chapters: readJson(book.fileId + ".json").chapters
}));
const fear = searchBooks(all, "두려워말라");
const fearHit = fear.find((h) => h.text.includes("두려워 말라"));
assert.ok(fearHit, "spacing-insensitive match");
const fearRange = fearHit.ranges.find((r) => fearHit.text.slice(r[0], r[1]).replace(/\s+/g, "") === "두려워말라");
assert.ok(fearRange);
assert.ok(fearHit.text.slice(fearRange[0], fearRange[1]).includes(" "));
const fearExact = searchBooks(all, "두려워 말라");
assert.ok(fearExact.some((h) => h.book === fearHit.book && h.chapter === fearHit.chapter && h.verse === fearHit.verse));
console.log("두려워 말라 →", fearHit.book, fearHit.chapter + ":" + fearHit.verse);

const onlySon = searchBooks(all, "독생자");
assert.ok(onlySon.some((h) => h.book === "요한복음" && h.chapter === 3 && h.verse === 16));
for (let i = 1; i < onlySon.length; i++) {
  const prev = books.findIndex((b) => b.name === onlySon[i - 1].book);
  const next = books.findIndex((b) => b.name === onlySon[i].book);
  assert.ok(prev < next || (prev === next && (onlySon[i - 1].chapter < onlySon[i].chapter || (onlySon[i - 1].chapter === onlySon[i].chapter && onlySon[i - 1].verse < onlySon[i].verse))));
}
console.log("독생자 전체", onlySon.length, "구절");

const mat = readJson("mat.json");
const markers = searchBooks([{ name: "마태복음", chapters: mat.chapters }], "없음");
assert.ok(markers.some((h) => h.chapter === 17 && h.verse === 21 && h.text === "(없음)"));

const nasty = '"><img src=x onerror=alert(1)> 사랑';
const nastyHtml = highlightHtml(nasty, findMatchRanges(nasty, "사랑"));
assert.equal(plain(nastyHtml), nasty);
assert.ok(!nastyHtml.includes("<img"));
assert.ok(nastyHtml.includes("&lt;img"));
assert.match(nastyHtml, /<mark class="bible-hit">사랑<\/mark>/);
const injectedQuery = '사랑<img src=x onerror=alert(1)>';
assert.equal(highlightHtml("사랑은 오래 참고", findMatchRanges("사랑은 오래 참고", injectedQuery)), "사랑은 오래 참고");

const started = Date.now();
const god = searchBooks(all, "하나님");
const elapsed = Date.now() - started;
console.log("하나님", god.length, "구절,", elapsed + "ms");
assert.ok(god.length > 200);
assert.ok(elapsed < 2000, "search took " + elapsed + "ms");
assert.equal(god[0].book, "창세기");
assert.equal(god[0].chapter, 1);
assert.equal(god[0].verse, 1);

const scripts = [];
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let match;
while ((match = re.exec(html))) scripts.push(match[1]);
const dir = mkdtempSync(path.join(tmpdir(), "bible-search-syntax-"));
scripts.forEach((src, i) => {
  const file = path.join(dir, "inline-" + i + ".js");
  writeFileSync(file, src);
  const checked = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (checked.status !== 0) {
    console.error(checked.stderr);
    assert.fail("inline script " + i + " failed node --check");
  }
});
const self = spawnSync(process.execPath, ["--check", path.join(root, "bible-search.js")], { encoding: "utf8" });
assert.equal(self.status, 0, self.stderr);

await verifySearchUi();

console.log("verify-bible-search: ok");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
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
    const value = await fn();
    if (value) return value;
    last = value;
    await delay(150);
  }
  throw new Error("timed out waiting for the page: " + JSON.stringify(last));
}

async function saveShot(send, name) {
  const dir = "/opt/cursor/artifacts";
  try {
    await mkdir(dir, { recursive: true });
  } catch {
    return;
  }
  const shot = await send("Page.captureScreenshot", { format: "png" });
  if (!shot || !shot.data) return;
  await writeFile(path.join(dir, name), Buffer.from(shot.data, "base64"));
  console.log("screenshot:", path.join(dir, name));
}

async function verifySearchUi() {
  const chromeBin = findChrome();
  assert.ok(chromeBin, "bible search UI check needs Chrome or Chromium");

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
  const profile = await mkdtemp(path.join(tmpdir(), "lp-bible-search-"));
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

    async function openBible(width, height, mobile) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile: !!mobile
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
      return evaluate(`(() => {
        window.confirm = () => true;
        document.getElementById("authScreen").style.display = "none";
        document.getElementById("mainApp").style.display = "block";
        ui.tab = "bible";
        renderAll();
        const card = document.querySelector("#panels .card");
        const notice = card.querySelector(".notice");
        const picker = card.querySelector(".book-select-box");
        const grid = document.getElementById("chapterGrid");
        const search = card.querySelector(".bible-search");
        const panel = document.getElementById("bibleSearchPanel");
        const results = document.getElementById("bibleSearchResults");
        const row = card.querySelector(".bible-search-row");
        const closeBtn = document.getElementById("bibleSearchClose");
        const clearBtn = document.getElementById("bibleSearchClear");
        const order = notice.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING
          && picker.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING
          && grid.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING;
        const nr = notice.getBoundingClientRect();
        const pr = picker.getBoundingClientRect();
        const gr = grid.getBoundingClientRect();
        const sr = search.getBoundingClientRect();
        return {
          order: !!order,
          noticeText: notice ? notice.textContent : "",
          stacked: nr.bottom <= pr.top + 1 && pr.bottom <= gr.top + 1 && gr.bottom <= sr.top + 1,
          gapPicker: Math.round(pr.top - nr.bottom),
          gapSearch: Math.round(sr.top - gr.bottom),
          panelHidden: !!(panel && panel.hidden),
          resultsEmpty: !!(results && results.innerHTML.trim() === ""),
          resultsDisplay: panel ? getComputedStyle(panel).display : "",
          closeText: closeBtn ? closeBtn.textContent : "",
          clearHidden: !!(clearBtn && clearBtn.hidden),
          cardOverflow: card.scrollWidth - card.clientWidth,
          rowOverflow: row.scrollWidth - row.clientWidth,
          searchLabel: card.querySelector("label[for='bibleSearchInput']") ? card.querySelector("label[for='bibleSearchInput']").textContent : "",
          pickerLabel: card.querySelector("label[for='bibleBookSelect']") ? card.querySelector("label[for='bibleBookSelect']").textContent : ""
        };
      })()`);
    }

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Log.enable");

    const mobileLayout = await openBible(390, 844, true);
    assert.equal(mobileLayout.order, true, "mobile DOM order");
    assert.match(mobileLayout.noticeText, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
    assert.equal(mobileLayout.pickerLabel.includes("어느 책을 읽으시겠어요"), true);
    assert.equal(mobileLayout.searchLabel, "본문 검색");
    assert.equal(mobileLayout.stacked, true, "mobile stack " + JSON.stringify(mobileLayout));
    assert.ok(mobileLayout.gapPicker >= 8 && mobileLayout.gapPicker <= 40, "mobile picker gap " + mobileLayout.gapPicker);
    assert.ok(mobileLayout.gapSearch >= 8 && mobileLayout.gapSearch <= 48, "mobile search gap " + mobileLayout.gapSearch);
    assert.equal(mobileLayout.panelHidden, true);
    assert.equal(mobileLayout.resultsEmpty, true);
    assert.equal(mobileLayout.resultsDisplay, "none");
    assert.equal(mobileLayout.clearHidden, true);
    assert.equal(mobileLayout.closeText, "검색결과 닫기");
    assert.ok(mobileLayout.cardOverflow <= 1, "mobile card overflow " + mobileLayout.cardOverflow);
    assert.ok(mobileLayout.rowOverflow <= 1, "mobile search row overflow " + mobileLayout.rowOverflow);
    await evaluate(`(() => {
      const el = document.querySelector(".bible-search");
      el.scrollIntoView({ block: "end" });
      return true;
    })()`);
    await delay(150);
    await saveShot(send, "bible-layout-mobile.png");

    const desktopLayout = await openBible(1280, 900, false);
    assert.equal(desktopLayout.order, true, "desktop DOM order");
    assert.equal(desktopLayout.stacked, true, "desktop stack " + JSON.stringify(desktopLayout));
    assert.equal(desktopLayout.panelHidden, true);
    assert.equal(desktopLayout.resultsEmpty, true);
    assert.ok(desktopLayout.cardOverflow <= 1, "desktop card overflow " + desktopLayout.cardOverflow);
    assert.ok(desktopLayout.rowOverflow <= 1, "desktop search row overflow " + desktopLayout.rowOverflow);
    assert.match(desktopLayout.noticeText, /대한성서공회/);
    await saveShot(send, "bible-layout-desktop.png");

    const started = await evaluate(`(() => {
      document.getElementById("bibleSearchInput").value = "독생자";
      document.getElementById("bibleSearchInput").dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("bibleSearchScope").value = "요한복음";
      document.getElementById("bibleSearchBtn").click();
      const panel = document.getElementById("bibleSearchPanel");
      const clearBtn = document.getElementById("bibleSearchClear");
      return {
        status: document.getElementById("bibleSearchStatus").textContent,
        panelHidden: panel.hidden,
        clearHidden: clearBtn.hidden,
        clearText: clearBtn.textContent
      };
    })()`);
    assert.equal(started.status, "검색 중… 0/1");
    assert.equal(started.panelHidden, false, "results panel opens while searching");
    assert.equal(started.clearHidden, false);
    assert.equal(started.clearText, "지우기");

    const found = await waitFor(async () => {
      const snap = await evaluate(`(() => {
        const status = document.getElementById("bibleSearchStatus");
        const panel = document.getElementById("bibleSearchPanel");
        const box = document.getElementById("bibleSearchResults");
        const closeBtn = document.getElementById("bibleSearchClose");
        const clearBtn = document.getElementById("bibleSearchClear");
        const running = !!(status && status.textContent.indexOf("검색 중") === 0);
        const hit = box ? box.querySelector('.bible-search-hit[data-book="요한복음"][data-ch="3"][data-verse="16"]') : null;
        return {
          running,
          status: status ? status.textContent : "",
          html: box ? box.innerHTML : "",
          panelHidden: !!(panel && panel.hidden),
          panelDisplay: panel ? getComputedStyle(panel).display : "",
          closeShown: !!(closeBtn && !panel.hidden && closeBtn.offsetParent),
          closeText: closeBtn ? closeBtn.textContent : "",
          closeHeight: closeBtn ? Math.round(closeBtn.getBoundingClientRect().height) : 0,
          clearShown: !!(clearBtn && clearBtn.offsetParent),
          hasHit: !!hit
        };
      })()`);
      if (snap.running || !snap.hasHit) return null;
      return snap;
    }, 20000);
    assert.match(found.status, /구절/);
    assert.match(found.html, /<mark class="bible-hit">독생자<\/mark>/);
    assert.equal(found.panelHidden, false);
    assert.notEqual(found.panelDisplay, "none");
    assert.equal(found.closeShown, true);
    assert.equal(found.closeText, "검색결과 닫기");
    assert.ok(found.closeHeight >= 40, "close button tap height " + found.closeHeight);
    assert.equal(found.clearShown, true);
    await evaluate(`document.querySelector(".bible-search").scrollIntoView({block:"center"})`);
    await delay(150);
    await saveShot(send, "bible-search-open-desktop.png");

    const closed = await evaluate(`(() => {
      document.getElementById("bibleSearchClose").click();
      const panel = document.getElementById("bibleSearchPanel");
      const box = document.getElementById("bibleSearchResults");
      const input = document.getElementById("bibleSearchInput");
      const clearBtn = document.getElementById("bibleSearchClear");
      return {
        panelHidden: panel.hidden,
        display: getComputedStyle(panel).display,
        html: box.innerHTML,
        query: input.value,
        status: document.getElementById("bibleSearchStatus").textContent,
        clearHidden: clearBtn.hidden,
        touched: bibleSearch.touched,
        hits: bibleSearch.hits.length,
        running: bibleSearch.running
      };
    })()`);
    assert.equal(closed.panelHidden, true);
    assert.equal(closed.display, "none");
    assert.equal(closed.html, "");
    assert.equal(closed.query, "");
    assert.equal(closed.status, "");
    assert.equal(closed.clearHidden, true);
    assert.equal(closed.touched, false);
    assert.equal(closed.hits, 0);
    assert.equal(closed.running, false);

    await evaluate(`(() => {
      document.getElementById("bibleSearchInput").value = "독생자";
      document.getElementById("bibleSearchScope").value = "요한복음";
      document.getElementById("bibleSearchBtn").click();
      return true;
    })()`);
    await waitFor(async () => {
      const ready = await evaluate(`(() => {
        const hit = document.querySelector('#bibleSearchResults .bible-search-hit[data-book="요한복음"][data-ch="3"][data-verse="16"]');
        const running = document.getElementById("bibleSearchStatus").textContent.indexOf("검색 중") === 0;
        return !running && !!hit;
      })()`);
      return ready || null;
    }, 20000);
    await evaluate(`document.querySelector('#bibleSearchResults .bible-search-hit[data-book="요한복음"][data-ch="3"][data-verse="16"]').click()`);
    const jumped = await waitFor(async () => {
      const text = await evaluate(`(() => {
        const el = document.querySelector("#modalBody .verse.verse-flash");
        const open = document.getElementById("modalBackdrop").classList.contains("open");
        const panel = document.getElementById("bibleSearchPanel");
        const box = document.getElementById("bibleSearchResults");
        return {
          open,
          text: el ? el.innerText : "",
          num: el ? el.getAttribute("data-verse") : "",
          panelHidden: !!(panel && panel.hidden),
          display: panel ? getComputedStyle(panel).display : "",
          html: box ? box.innerHTML : "",
          hits: bibleSearch.hits.length
        };
      })()`);
      return text && text.open && text.num === "16" ? text : null;
    }, 8000);
    assert.match(jumped.text, /독생자/);
    assert.equal(jumped.panelHidden, true);
    assert.equal(jumped.display, "none");
    assert.equal(jumped.html, "");
    assert.equal(jumped.hits, 0);

    await evaluate(`document.getElementById("modalClose").click()`);
    await evaluate(`(() => {
      const input = document.getElementById("bibleSearchInput");
      input.value = "독생자";
      document.getElementById("bibleSearchScope").value = "요한복음";
      document.getElementById("bibleSearchBtn").click();
      return true;
    })()`);
    await waitFor(async () => {
      const ready = await evaluate(`(() => {
        const hit = document.querySelector("#bibleSearchResults .bible-search-hit");
        const running = document.getElementById("bibleSearchStatus").textContent.indexOf("검색 중") === 0;
        return !running && !!hit;
      })()`);
      return ready || null;
    }, 20000);
    const escaped = await evaluate(`(() => {
      const input = document.getElementById("bibleSearchInput");
      input.focus();
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      const panel = document.getElementById("bibleSearchPanel");
      return {
        panelHidden: panel.hidden,
        display: getComputedStyle(panel).display,
        html: document.getElementById("bibleSearchResults").innerHTML,
        query: input.value
      };
    })()`);
    assert.equal(escaped.panelHidden, true);
    assert.equal(escaped.display, "none");
    assert.equal(escaped.html, "");
    assert.equal(escaped.query, "");

    await evaluate(`(() => {
      document.getElementById("bibleSearchInput").value = "독생자";
      document.getElementById("bibleSearchScope").value = "요한복음";
      document.getElementById("bibleSearchBtn").click();
      return true;
    })()`);
    await waitFor(async () => {
      const ready = await evaluate(`(() => {
        const hit = document.querySelector("#bibleSearchResults .bible-search-hit");
        const running = document.getElementById("bibleSearchStatus").textContent.indexOf("검색 중") === 0;
        return !running && !!hit;
      })()`);
      return ready || null;
    }, 20000);
    const cleared = await evaluate(`(() => {
      const input = document.getElementById("bibleSearchInput");
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const panel = document.getElementById("bibleSearchPanel");
      return {
        panelHidden: panel.hidden,
        display: getComputedStyle(panel).display,
        html: document.getElementById("bibleSearchResults").innerHTML,
        query: input.value,
        clearHidden: document.getElementById("bibleSearchClear").hidden
      };
    })()`);
    assert.equal(cleared.panelHidden, true);
    assert.equal(cleared.display, "none");
    assert.equal(cleared.html, "");
    assert.equal(cleared.query, "");
    assert.equal(cleared.clearHidden, true);

    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    await evaluate(`(() => {
      document.getElementById("bibleSearchInput").value = "사랑";
      document.getElementById("bibleSearchScope").value = "요한복음";
      document.getElementById("bibleSearchBtn").click();
      return true;
    })()`);
    await waitFor(async () => {
      const ready = await evaluate(`(() => {
        const running = document.getElementById("bibleSearchStatus").textContent.indexOf("검색 중") === 0;
        const closeBtn = document.getElementById("bibleSearchClose");
        return !running && closeBtn && closeBtn.offsetParent ? true : null;
      })()`);
      return ready;
    }, 20000);
    const mobileOpen = await evaluate(`(() => {
      document.querySelector(".bible-search").scrollIntoView({ block: "start" });
      const panel = document.getElementById("bibleSearchPanel");
      const closeBtn = document.getElementById("bibleSearchClose");
      const clearBtn = document.getElementById("bibleSearchClear");
      const searchBtn = document.getElementById("bibleSearchBtn");
      const card = document.querySelector("#panels .card");
      return {
        panelHidden: panel.hidden,
        closeHeight: Math.round(closeBtn.getBoundingClientRect().height),
        clearHeight: Math.round(clearBtn.getBoundingClientRect().height),
        searchHeight: Math.round(searchBtn.getBoundingClientRect().height),
        cardOverflow: card.scrollWidth - card.clientWidth,
        closeText: closeBtn.textContent
      };
    })()`);
    assert.equal(mobileOpen.panelHidden, false);
    assert.ok(mobileOpen.closeHeight >= 40, "mobile close height " + mobileOpen.closeHeight);
    assert.ok(mobileOpen.clearHeight >= 40, "mobile clear height " + mobileOpen.clearHeight);
    assert.ok(mobileOpen.searchHeight >= 40, "mobile search height " + mobileOpen.searchHeight);
    assert.ok(mobileOpen.cardOverflow <= 1, "mobile open overflow " + mobileOpen.cardOverflow);
    await delay(200);
    await saveShot(send, "bible-search-open-mobile.png");
    await evaluate(`document.getElementById("bibleSearchClear").click()`);
    const mobileCleared = await evaluate(`(() => {
      const panel = document.getElementById("bibleSearchPanel");
      return {
        panelHidden: panel.hidden,
        display: getComputedStyle(panel).display,
        html: document.getElementById("bibleSearchResults").innerHTML
      };
    })()`);
    assert.equal(mobileCleared.panelHidden, true);
    assert.equal(mobileCleared.display, "none");
    assert.equal(mobileCleared.html, "");
    await delay(100);
    await saveShot(send, "bible-search-closed-mobile.png");

    assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
    console.log("verify-bible-search: ui ok");
  } finally {
    try { if (pageWs) pageWs.close(); } catch { /* already closed */ }
    chrome.kill("SIGKILL");
    server.close();
    await delay(200);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}
