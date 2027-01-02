/**
 * Period PDF booklet notes: empty fields drop out, extra blank lines collapse,
 * and user paragraph breaks stay.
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
const BookletNote = require(path.join(root, "booklet-note.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "booklet-note.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const html = await readFile(path.join(root, "index.html"), "utf8");
const sw = await readFile(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="booklet-note\.js"><\/script>/);
assert.match(html, /BookletNote\.normalizeText|bookletText\(/);
assert.match(html, /function journalEntryHTML/);
assert.match(html, /PDF 책자로 만들기/);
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
assert.match(sw, /\.\/booklet-note\.js/);

assert.equal(BookletNote.normalizeText(null), "");
assert.equal(BookletNote.normalizeText("   "), "");
assert.equal(BookletNote.normalizeText("\n\n"), "");
assert.equal(BookletNote.normalizeText("  창세기 1장\n"), "창세기 1장");
assert.equal(BookletNote.normalizeText("첫째 줄\n둘째 줄"), "첫째 줄\n둘째 줄");
assert.equal(BookletNote.normalizeText("첫째 줄\n\n둘째 줄"), "첫째 줄\n\n둘째 줄");
assert.equal(BookletNote.normalizeText("첫째 줄\n\n\n둘째 줄"), "첫째 줄\n\n둘째 줄");
assert.equal(BookletNote.normalizeText("앞\r\n\r\n\r\n뒤"), "앞\n\n뒤");
assert.equal(BookletNote.normalizeText("\n\n오늘 말씀을 붙들겠습니다."), "오늘 말씀을 붙들겠습니다.");
assert.equal(BookletNote.joinParts(["창세기 1장\n", "창 1:1"], " · "), "창세기 1장 · 창 1:1");
assert.equal(BookletNote.joinParts(["", "  ", "딤전 4:8"]), "딤전 4:8");
assert.equal(BookletNote.hasText("  \n"), false);
assert.equal(BookletNote.journalHasContent({ qt: "  ", grace: "\n\n" }), false);
assert.equal(BookletNote.journalHasContent({ prayer: "기도" }), true);
assert.equal(BookletNote.rowHtml("삶의 적용", "   "), "");
assert.match(BookletNote.rowHtml("받은 은혜", "은혜\n\n\n발견"), /은혜\n\n발견/);
assert.doesNotMatch(BookletNote.rowHtml("받은 은혜", "<b>x</b>"), /<b>/);

console.log("verify-booklet-note: rules ok");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "booklet note check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-booklet-"));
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
    }, 30000);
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
  await send("Emulation.setDeviceMetricsOverride", {
    width: 900, height: 1400, deviceScaleFactor: 1, mobile: false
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

  const measured = await evaluate(`(async () => {
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const journal = [
      {
        date: "2026-12-28",
        qt: "창세기 1장\\n",
        verse: "창 1:1",
        grace: "태초에 하나님이 천지를 창조하셨습니다.\\n\\n\\n그 안에서 안식을 얻었습니다.\\n\\n",
        application: "   ",
        prayer: "믿음을 더하여 주세요.\\n"
      },
      {
        date: "2026-12-29",
        qt: "시편 23편",
        verse: "",
        grace: "여호와는 나의 목자시니\\n내게 부족함이 없습니다.",
        application: "\\n\\n오늘 말씀을 붙들겠습니다.",
        prayer: ""
      }
    ];
    state.journal = journal;
    const picked = getBookletEntries({ range: "all" });
    const html = journal.map(journalEntryHTML);
    const flow = makeFlowNode(html);
    document.body.appendChild(flow);
    const rows = [...flow.querySelectorAll(".booklet-row")].map((row) => {
      const val = row.querySelector(".br-val");
      const r = row.getBoundingClientRect();
      return {
        label: row.querySelector(".br-label") ? row.querySelector(".br-label").textContent : "",
        text: val ? val.textContent : "",
        h: Math.round(r.height),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom)
      };
    });
    const gaps = [];
    [...flow.querySelectorAll(".flow-entry")].forEach((entry) => {
      const entryRows = [...entry.querySelectorAll(".booklet-row")];
      for (let i = 1; i < entryRows.length; i++) {
        gaps.push(Math.round(entryRows[i].getBoundingClientRect().top - entryRows[i-1].getBoundingClientRect().bottom));
      }
    });
    const totalH = Math.ceil(flow.getBoundingClientRect().height);
    const pages = paginateFlow(flowBreakPoints(flow), totalH);
    const page = makeFlowPage(flow, pages[0][0], pages[0][1]);
    page.style.position = "static";
    page.style.left = "0";
    document.body.appendChild(page);
    const canvas = window.html2canvas
      ? await html2canvas(page, { scale: 2, backgroundColor: "#ffffff", useCORS: true })
      : null;
    const fonts = getComputedStyle(flow).fontFamily;
    return {
      picked: picked.journal.length,
      html,
      rows,
      gaps,
      totalH,
      fonts,
      pageH: page.getBoundingClientRect().height,
      shot: canvas ? canvas.toDataURL("image/png") : ""
    };
  })()`);

  assert.equal(measured.picked, 2);
  assert.equal(measured.rows.some((row) => row.label === "삶의 적용" && row.text.trim() === ""), false);
  assert.equal(measured.rows.filter((row) => row.label === "삶의 적용").length, 1);
  const qt = measured.rows.find((row) => row.text.includes("창세기 1장"));
  assert.ok(qt);
  assert.equal(qt.text, "창세기 1장 · 창 1:1");
  assert.ok(qt.h < 50, "QT row should stay one line, got " + qt.h);
  const grace = measured.rows.find((row) => row.text.includes("천지를 창조"));
  assert.ok(grace);
  assert.equal(grace.text, "태초에 하나님이 천지를 창조하셨습니다.\n\n그 안에서 안식을 얻었습니다.");
  assert.ok(!grace.text.includes("\n\n\n"));
  const app = measured.rows.find((row) => row.label === "삶의 적용");
  assert.equal(app.text, "오늘 말씀을 붙들겠습니다.");
  measured.gaps.forEach((gap) => {
    assert.ok(gap <= 28, "row gap too large: " + gap);
  });
  assert.match(measured.fonts, /Noto Sans KR/);
  assert.ok(measured.pageH >= 1123);
  assert.ok(measured.totalH < 724, "collapsed booklet should be shorter than the blank-line version, got " + measured.totalH);

  if (measured.shot) {
    const dir = "/opt/cursor/artifacts";
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "pdf_note_after.png"), Buffer.from(measured.shot.split(",")[1], "base64"));
  }

  console.log("verify-booklet-note: page ok", measured.totalH);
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
