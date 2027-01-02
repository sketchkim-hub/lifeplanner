/**
 * Spiritual quotes: the JSON is the source of truth, quotes-data.js matches it,
 * and the quotes tab shows the merged list with theme filters.
 *
 * Run: node scripts/verify-quotes.mjs
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { renderQuotesModule } from "./build-quotes.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const THEMES = ["말씀", "기도", "헌신", "훈련", "세계비전"];
const FIELDS = ["theme", "a", "t", "en", "source", "url"];

const json = JSON.parse(readFileSync(path.join(root, "data", "spiritual-quotes-100.json"), "utf8"));
assert.ok(Array.isArray(json), "quotes JSON must be an array");
assert.equal(json.length, 100, "expected 100 quotes");

const byTheme = Object.fromEntries(THEMES.map((theme) => [theme, 0]));
const seenT = new Set();
const seenEn = new Set();
for (const [i, quote] of json.entries()) {
  for (const field of FIELDS) {
    assert.equal(typeof quote[field], "string", `#${i} ${field} must be a string`);
    assert.ok(quote[field].trim(), `#${i} ${field} must be non-empty`);
  }
  assert.ok(THEMES.includes(quote.theme), `#${i} unknown theme ${quote.theme}`);
  byTheme[quote.theme] += 1;
  assert.ok(!seenT.has(quote.t), `duplicate Korean text #${i}`);
  assert.ok(!seenEn.has(quote.en), `duplicate English text #${i}`);
  seenT.add(quote.t);
  seenEn.add(quote.en);
}
for (const theme of THEMES) {
  assert.equal(byTheme[theme], 20, `${theme} should have 20 quotes, got ${byTheme[theme]}`);
}

const jsPath = path.join(root, "quotes-data.js");
const actualJs = readFileSync(jsPath, "utf8");
const expectedJs = renderQuotesModule(json);
assert.equal(actualJs, expectedJs, "quotes-data.js does not match the JSON. Run: node scripts/build-quotes.mjs");

const checked = spawnSync(process.execPath, ["--check", jsPath], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(actualJs + "\nglobalThis.__quotes = SPIRITUAL_QUOTES;", sandbox);
const loadedQuotes = JSON.parse(JSON.stringify(sandbox.__quotes));
assert.deepEqual(
  loadedQuotes,
  json.map((q) => ({ theme: q.theme, a: q.a, t: q.t, source: q.source }))
);
for (const quote of loadedQuotes) {
  assert.deepEqual(Object.keys(quote), ["theme", "a", "t", "source"]);
}

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
const scriptAt = html.indexOf('<script src="quotes-data.js"></script>');
const mainAt = html.indexOf("<script>\n/* =========================================================\n   Firebase");
assert.ok(scriptAt > 0, "index.html must load quotes-data.js");
assert.ok(mainAt > scriptAt, "quotes-data.js must load before the main script");
assert.match(html, /function getAllQuotes\(\)/);
assert.match(html, /SPIRITUAL_QUOTES/);
assert.match(html, /data-qtheme/);
assert.match(html, /id="qa_theme"/);
assert.match(html, /주제별 기본 명언 100개/);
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
assert.match(sw, /\.\/quotes-data\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v16/);
assert.doesNotMatch(sw, /deungbul-cache-v17/);

console.log("verify-quotes: data ok (100, 20 per theme, quotes-data.js matches)");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "headless quotes check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-quotes-"));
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

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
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
  const ready = await evaluate(`new Promise((resolve) => {
    const done = () => {
      const loading = document.getElementById("authLoading");
      const auth = document.getElementById("authScreen");
      return typeof SPIRITUAL_QUOTES !== "undefined"
        && (!loading || loading.style.display === "none")
        && auth && auth.style.display === "flex";
    };
    if (done()) { resolve(true); return; }
    const timer = setInterval(() => { if (done()) { clearInterval(timer); resolve(true); } }, 100);
    setTimeout(() => { clearInterval(timer); resolve(false); }, 12000);
  })`);
  assert.equal(ready, true, "app did not reach the signed-out screen with quotes loaded");

  const fallback = await evaluate(`(() => {
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    adminQuotes = [];
    ui.tab = "quotes";
    ui.quoteTheme = "all";
    renderAll();
    const texts = getAllQuotes().map((q) => q.t);
    const seen = new Set();
    const expected = [];
    QUOTES.concat(SPIRITUAL_QUOTES).forEach((q) => {
      const key = String(q.t || "").trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      expected.push(q.t);
    });
    const chips = [...document.querySelectorAll("[data-qtheme]")].map((b) => ({
      id: b.dataset.qtheme,
      label: b.textContent.trim(),
      active: b.classList.contains("active")
    }));
    const cards = [...document.querySelectorAll(".quote-card")].map((card) => ({
      text: card.querySelector("p") ? card.querySelector("p").textContent : "",
      author: card.querySelector("span") ? card.querySelector("span").textContent : "",
      source: card.querySelector(".quote-source") ? card.querySelector(".quote-source").textContent : ""
    }));
    const sample = SPIRITUAL_QUOTES.find((q) => q.theme === "기도" && q.source);
    const chipBox = document.getElementById("quoteThemeTabs").getBoundingClientRect();
    const chipRects = [...document.querySelectorAll("[data-qtheme]")].map((b) => {
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width };
    });
    const cardRects = [...document.querySelectorAll(".quote-card")].slice(0, 2).map((card) => {
      const r = card.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    });
    const sourceEl = document.querySelector(".quote-card .quote-source");
    const authorEl = document.querySelector(".quote-card span");
    const sourceStyle = sourceEl ? getComputedStyle(sourceEl) : null;
    const authorStyle = authorEl ? getComputedStyle(authorEl) : null;
    return {
      spiritual: SPIRITUAL_QUOTES.length,
      texts,
      expected,
      chips,
      cardCount: cards.length,
      sampleFound: cards.some((c) => c.text.includes(sample.t) && c.author.includes(sample.a) && c.source === sample.source),
      builtinFound: cards.some((c) => c.text.includes(QUOTES[0].t)),
      viewW: window.innerWidth,
      chipBoxRight: chipBox.right,
      chipRects,
      cardRects,
      sourceSize: sourceStyle ? sourceStyle.fontSize : "",
      sourceColor: sourceStyle ? sourceStyle.color : "",
      authorColor: authorStyle ? authorStyle.color : "",
      themes: QUOTE_THEMES.slice()
    };
  })()`);

  assert.equal(fallback.spiritual, 100);
  assert.deepEqual(fallback.texts, fallback.expected);
  assert.equal(fallback.cardCount, fallback.expected.length);
  assert.ok(fallback.cardCount > 100, "fallback view should include the old built-in quotes plus 100");
  assert.deepEqual(fallback.chips.map((c) => c.id), ["all", ...THEMES]);
  assert.deepEqual(fallback.chips.map((c) => c.label), ["전체", ...THEMES]);
  assert.equal(fallback.chips[0].active, true);
  assert.equal(fallback.sampleFound, true, "prayer quote should show author and source");
  assert.equal(fallback.builtinFound, true, "old built-in quotes show when there are no admin quotes");
  assert.ok(fallback.chipRects.every((r) => r.left >= -1 && r.right <= fallback.viewW + 1), "theme chips overflow the mobile viewport");
  assert.ok(fallback.cardRects.length === 2 && fallback.cardRects[1].top >= fallback.cardRects[0].bottom - 2, "quote cards should stack on a phone");
  assert.ok(parseFloat(fallback.sourceSize) <= 12, "source title should be small, got " + fallback.sourceSize);
  assert.notEqual(fallback.sourceColor, fallback.authorColor, "source title should be muted, distinct from the author");
  await saveShot(send, "quotes-mobile-all.png");

  const filters = await evaluate(`(() => {
    const out = {};
    for (const theme of QUOTE_THEMES) {
      document.querySelector('[data-qtheme="' + theme + '"]').click();
      const cards = [...document.querySelectorAll(".quote-card")];
      const active = document.querySelector("[data-qtheme].active");
      out[theme] = {
        active: active ? active.dataset.qtheme : "",
        count: cards.length,
        texts: cards.map((card) => card.querySelector("p").textContent),
        unthemed: getAllQuotes().filter((q) => !q.theme).map((q) => q.t)
      };
    }
    document.querySelector('[data-qtheme="all"]').click();
    return out;
  })()`);
  for (const theme of THEMES) {
    const row = filters[theme];
    assert.equal(row.active, theme);
    assert.equal(row.count, 20, theme + " filter count");
    const wanted = new Set(json.filter((q) => q.theme === theme).map((q) => q.t));
    assert.equal(row.texts.length, 20);
    for (const text of row.texts) {
      const bare = text.replace(/^"|"$/g, "");
      assert.ok(wanted.has(bare), theme + " filter showed an unexpected quote");
    }
    for (const builtin of row.unthemed) {
      assert.ok(!row.texts.some((text) => text.includes(builtin)), "unthemed quote leaked into " + theme);
    }
  }
  await evaluate(`document.querySelector('[data-qtheme="기도"]').click()`);
  await saveShot(send, "quotes-mobile-prayer.png");

  const merged = await evaluate(`(() => {
    const dup = SPIRITUAL_QUOTES[0];
    const builtin = QUOTES[0].t;
    adminQuotes = [
      { id: "plain", text: "관리자만의 고유 문장", author: "관리자", theme: "" },
      { id: "pray", text: "관리자가 고른 기도 문장", author: "관리자", theme: "기도" },
      { id: "dup", text: dup.t, author: "다른 저자", theme: "" },
      { id: "xss", text: "<img src=x onerror=alert(1)>", author: "<b>저자</b>", theme: "" }
    ];
    ui.quoteTheme = "all";
    ui.tab = "quotes";
    renderAll();
    const list = getAllQuotes();
    const html = document.querySelector(".quote-grid").innerHTML;
    document.querySelector('[data-qtheme="기도"]').click();
    const prayerTexts = [...document.querySelectorAll(".quote-card p")].map((p) => p.textContent);
    document.querySelector('[data-qtheme="말씀"]').click();
    const wordTexts = [...document.querySelectorAll(".quote-card p")].map((p) => p.textContent);
    document.querySelector('[data-qtheme="all"]').click();
    const dupRow = list.find((q) => q.t.trim() === dup.t.trim());
    ui.tab = "home";
    homeQuoteShift = 0;
    renderAll();
    const home0 = document.querySelector("#homeFlip .card-text").textContent;
    homeQuoteShift = 3;
    renderAll();
    const home3 = document.querySelector("#homeFlip .card-text").textContent;
    document.getElementById("shuffleQuote").click();
    const shuffled = document.querySelector("#homeFlip .card-text").textContent;
    const homePool = getAllQuotes().map((q) => q.t);
    currentUser = { uid: "quote-test", email: ADMIN_EMAIL };
    shopProducts = [];
    quoteAdminEditId = null;
    ui.tab = "account";
    renderAll();
    const note = document.body.innerText;
    const addOptions = [...document.querySelectorAll("#qa_theme option")].map((o) => o.value);
    quoteAdminEditId = "pray";
    renderAll();
    const edit = {
      theme: document.getElementById("qa_theme").value,
      text: document.getElementById("qa_text").value,
      author: document.getElementById("qa_author").value
    };
    return {
      count: list.length,
      hasBuiltin: list.some((q) => q.t === builtin),
      hasPlain: list.some((q) => q.t === "관리자만의 고유 문장" && !q.theme),
      hasPray: list.some((q) => q.t === "관리자가 고른 기도 문장" && q.theme === "기도"),
      dupCount: list.filter((q) => q.t.trim() === dup.t.trim()).length,
      dupAuthor: dupRow ? dupRow.a : "",
      dupTheme: dupRow ? dupRow.theme : "",
      dupSource: dupRow ? dupRow.source : "",
      escaped: html.includes("&lt;img") && !html.includes("<img"),
      prayerHasAdmin: prayerTexts.some((t) => t.includes("관리자가 고른 기도 문장")),
      prayerHasPlain: prayerTexts.some((t) => t.includes("관리자만의 고유 문장")),
      wordHasPlain: wordTexts.some((t) => t.includes("관리자만의 고유 문장")),
      home0,
      home3,
      shuffled,
      home0ok: home0.includes(pickQuote(0).t),
      home3ok: home3.includes(pickQuote(3).t),
      shuffleOk: homePool.some((t) => shuffled.includes(t)),
      note: note.includes("주제별 기본 명언 100개"),
      addOptions,
      edit
    };
  })()`);

  assert.equal(merged.count, 103, "100 spiritual + 3 unique admin quotes (duplicate collapsed)");
  assert.equal(merged.hasBuiltin, false, "old 18 quotes are hidden once admin quotes exist");
  assert.equal(merged.hasPlain, true);
  assert.equal(merged.hasPray, true);
  assert.equal(merged.dupCount, 1);
  assert.equal(merged.dupAuthor, json[0].a);
  assert.equal(merged.dupTheme, json[0].theme);
  assert.equal(merged.dupSource, json[0].source);
  assert.equal(merged.escaped, true, "quote text must be escaped");
  assert.equal(merged.prayerHasAdmin, true);
  assert.equal(merged.prayerHasPlain, false, "admin quote without a theme stays out of 기도");
  assert.equal(merged.wordHasPlain, false, "admin quote without a theme stays out of 말씀");
  assert.equal(merged.home0ok, true);
  assert.equal(merged.home3ok, true);
  assert.notEqual(merged.home0, merged.home3);
  assert.equal(merged.shuffleOk, true);
  assert.equal(merged.note, true);
  assert.deepEqual(merged.addOptions, ["", ...THEMES]);
  assert.equal(merged.edit.theme, "기도");
  assert.equal(merged.edit.text, "관리자가 고른 기도 문장");
  assert.equal(merged.edit.author, "관리자");

  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  });
  const desktop = await evaluate(`(() => {
    adminQuotes = [];
    currentUser = null;
    ui.tab = "quotes";
    ui.quoteTheme = "all";
    renderAll();
    const cards = [...document.querySelectorAll(".quote-card")].slice(0, 2).map((card) => {
      const r = card.getBoundingClientRect();
      return { top: r.top, left: r.left, right: r.right };
    });
    return { sideBySide: cards.length === 2 && Math.abs(cards[0].top - cards[1].top) < 2 && cards[1].left >= cards[0].right - 2 };
  })()`);
  assert.equal(desktop.sideBySide, true, "quote cards should sit side by side on a wide screen");
  await saveShot(send, "quotes-desktop-all.png");

  assert.deepEqual(errors, [], "console errors:\n" + errors.join("\n"));
  console.log("verify-quotes: ui ok");
  console.log("fallback cards:", fallback.cardCount, "merged cards:", merged.count);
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
