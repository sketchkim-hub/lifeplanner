/**
 * 일일 보고서: 머문 시간 일시정지, 날짜별 집계, 공유 글 형식,
 * 기기 합치기 때 같은 기록이 두 번 더해지지 않는지 확인합니다.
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
const Report = require(path.join(root, "daily-report.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "daily-report.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Report.KEEP_DAYS, 400);
assert.equal(Report.IDLE_MS, 3 * 60 * 1000);
assert.equal(Report.formatDuration(0), "0분");
assert.equal(Report.formatDuration(65000), "1분 5초");
assert.equal(Report.shiftDate("2027-01-02", -1), "2027-01-01");

const tracker = Report.createDwellTracker({ idleMs: 3000, sessionCapMs: 10000 });
assert.equal(tracker.openChapter("요한복음", 3, 1000), 0);
assert.equal(tracker.tick(2500), 1500);
assert.equal(tracker.setVisible(false, 3000), 500);
assert.equal(tracker.tick(5000), 0, "hidden document must pause dwell");
assert.equal(tracker.setVisible(true, 5200), 0);
assert.equal(tracker.tick(6200), 1000);
assert.equal(tracker.setFocused(false, 6500), 300);
assert.equal(tracker.tick(8000), 0, "blur must pause dwell");
assert.equal(tracker.setFocused(true, 8100), 0);
assert.equal(tracker.activity(8200), 100);
assert.equal(tracker.tick(12000), 0, "idle timeout must pause dwell");
assert.equal(tracker.activity(12100), 0);
assert.equal(tracker.tick(13100), 1000);
assert.equal(tracker.close(14000), 900);
assert.equal(tracker.snapshot().open, false);

const capped = Report.createDwellTracker({ idleMs: 60000, sessionCapMs: 2000 });
capped.openChapter("창세기", 1, 0);
capped.activity(0);
assert.equal(capped.tick(1500), 1500);
assert.equal(capped.tick(4000), 500, "session cap must stop extra dwell");
assert.equal(capped.tick(8000), 0);

let log = {};
log = Report.addDwell(log, "2027-01-02", "phone", 120000, 10);
log = Report.addDwell(log, "2027-01-02", "phone", 30000, 11);
log = Report.recordChapter(log, "2027-01-02", "요한복음", 3, 12);
log = Report.recordChapter(log, "2027-01-02", "요한복음", 3, 13);
log = Report.recordReciteCheck(log, "2027-01-02", "card-a", 14);
log = Report.recordReciteCheck(log, "2027-01-02", "card-a", 15);
assert.equal(Report.dwellTotal(log["2027-01-02"]), 150000);
assert.deepEqual(log["2027-01-02"].chaptersOpened, ["요한복음|3"]);
assert.deepEqual(log["2027-01-02"].reciteCheckIds, ["card-a"]);

const remote = Report.addDwell({}, "2027-01-02", "phone", 150000, 20);
const local = Report.addDwell(Report.recordChapter({}, "2027-01-02", "마태복음", 1, 21), "2027-01-02", "tablet", 60000, 22);
const merged = Report.mergeLogs(remote, local, "2027-01-02");
assert.equal(merged["2027-01-02"].dwellByDevice.phone, 150000);
assert.equal(merged["2027-01-02"].dwellByDevice.tablet, 60000);
assert.equal(Report.dwellTotal(merged["2027-01-02"]), 210000);
const mergedAgain = Report.mergeLogs(merged, remote, "2027-01-02");
assert.equal(Report.dwellTotal(mergedAgain["2027-01-02"]), 210000, "same device dwell must take max, not sum");
assert.deepEqual(mergedAgain["2027-01-02"].chaptersOpened.sort(), ["마태복음|1"]);
const chapterUnion = Report.mergeLogs(
  Report.recordChapter({}, "2027-01-02", "요한복음", 3, 23),
  Report.recordChapter({}, "2027-01-02", "마태복음", 1, 24),
  "2027-01-02"
);
assert.deepEqual(chapterUnion["2027-01-02"].chaptersOpened.sort(), ["마태복음|1", "요한복음|3"]);

const sameDeviceA = Report.addDwell({}, "2027-01-02", "phone", 90000, 30);
const sameDeviceB = Report.addDwell({}, "2027-01-02", "phone", 90000, 31);
assert.equal(Report.dwellTotal(Report.mergeLogs(sameDeviceA, sameDeviceB, "2027-01-02")["2027-01-02"]), 90000);

const state = {
  readingProgress: { "창세기_1": "2027-01-02", "창세기_2": "2027-01-01", "요한복음_3": "2027-01-02" },
  journal: [
    { date: "2027-01-02", qt: "오늘 묵상", verse: "태초에 하나님이 천지를 창조하시니라", grace: "은혜" },
    { date: "2027-01-01", qt: "어제" }
  ],
  prayers: [
    { date: "2027-01-02", title: "가족", status: "praying" },
    { date: "2027-01-01", title: "건강", status: "answered", answeredDate: "2027-01-02" }
  ],
  gratitudes: [{ date: "2027-01-02", content: "맑은 날" }],
  hundredThanks: { rounds: [{ items: [{ date: "2027-01-02", text: "친구" }, { date: "2027-01-01", text: "어제" }] }] },
  fellowship: [{ date: "2027-01-02", lessons: "경청" }, { date: "2027-01-02", lessons: "" }],
  dailyEntries: { "2027-01-02": { todos: [{ status: "done" }, { status: "todo" }] } },
  testLog: [
    { date: "2027-01-02", mode: "text", score: 80 },
    { date: "2027-01-02", mode: "audio", score: 90 }
  ],
  activityLog: mergedAgain
};
const day = Report.aggregateDay(state, "2027-01-02");
assert.equal(day.planChapters.length, 2);
assert.equal(day.chaptersOpened.length, 1);
assert.equal(day.journalCount, 1);
assert.equal(day.prayersWritten, 1);
assert.equal(day.prayersAnswered, 1);
assert.equal(day.gratitudeCount, 1);
assert.equal(day.hundredThanksCount, 1);
assert.equal(day.fellowshipCount, 2);
assert.equal(day.todosDone, 1);
assert.equal(day.reciteTests, 2);
assert.equal(day.reciteAvgScore, 85);
assert.equal(day.dwellMs, 210000);
assert.ok(day.points > 0);

const text = Report.formatShareText(day, Report.defaultShareInclude());
assert.match(text, /라이프플래너 일일 보고서/);
assert.match(text, /2027년 1월 2일/);
assert.match(text, /성경 본문에 머문 시간/);
assert.match(text, /창세기 1장/);
assert.match(text, /요한복음 3장/);
assert.match(text, /암송 체크·시험: 체크 0회 · 시험 2회/);
assert.match(text, /기도제목·응답: 제목 1건 · 응답 1건/);
assert.doesNotMatch(text, /기능이 더해진 뒤부터/);
assert.doesNotMatch(text, /기록 시작 이후/);
assert.doesNotMatch(text, /태초에 하나님이 천지를 창조하시니라/);
assert.equal(Report.containsVerseLeak(text, ["태초에 하나님이 천지를 창조하시니라"]), false);
assert.equal(Report.defaultShareInclude().includeZeros, false);

const sparse = {
  date: "2027-01-02",
  dwellMs: 0,
  chaptersOpened: [],
  planChapters: [{ book: "창세기", chapter: 1 }],
  reciteChecks: 0,
  reciteTests: 0,
  reciteAvgScore: 0,
  journalCount: 0,
  prayersWritten: 0,
  prayersAnswered: 0,
  gratitudeCount: 0,
  hundredThanksCount: 0,
  fellowshipCount: 0,
  todosDone: 0,
  points: 5,
  memo: ""
};
const sparseText = Report.formatShareText(sparse, Report.defaultShareInclude());
assert.match(sparseText, /성경읽기표 완료: 1장/);
assert.match(sparseText, /오늘 포인트: 5P/);
assert.doesNotMatch(sparseText, /0건/);
assert.doesNotMatch(sparseText, /0회/);
assert.doesNotMatch(sparseText, /0분/);
const withZeros = Report.formatShareText(sparse, Object.assign(Report.defaultShareInclude(), { includeZeros: true }));
assert.match(withZeros, /묵상노트: 0건/);
assert.match(withZeros, /성경 본문에 머문 시간: 0분/);

const xss = Report.setMemo({}, "2027-01-02", "<script>alert(1)</script>", 40);
assert.equal(xss["2027-01-02"].memo.includes("<script>"), true);
assert.equal(Report.escapeHtml(xss["2027-01-02"].memo).includes("&lt;script&gt;"), true);

const pruned = Report.pruneLog({
  "2025-01-01": { dwellByDevice: { phone: 1000 } },
  "2027-01-02": { dwellByDevice: { phone: 1000 } }
}, "2027-01-02", 400);
assert.equal(pruned["2025-01-01"], undefined);
assert.ok(pruned["2027-01-02"]);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="daily-report\.js"><\/script>/);
assert.match(html, /📊 일일 보고서/);
assert.match(html, /DailyReport\.onChapterOpen/);
assert.match(html, /DailyReport\.onReciteCheck/);
assert.match(html, /activityLog/);
assert.match(sw, /deungbul-cache-v44/);
assert.doesNotMatch(sw, /deungbul-cache-v43/);
assert.doesNotMatch(sw, /deungbul-cache-v42/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
const reportJs = readFileSync(path.join(root, "daily-report.js"), "utf8");
assert.match(reportJs, /0건 항목도 포함/);
assert.match(reportJs, /이 기능 이후부터 기록/);
assert.doesNotMatch(reportJs, /기능이 더해진 뒤부터 기록돼요/);
assert.match(sw, /\.\/daily-report\.js/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다/);

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "daily report page check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-daily-"));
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

  await send("Page.enable");
  await send("Runtime.enable");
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

  const opened = await evaluate(`(() => {
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    const today = dstr(TODAY);
    state.readingProgress = { "창세기_1": today, "요한복음_3": today };
    state.journal = [{ id: "j1", date: today, qt: "묵상", verse: "태초에 하나님이 천지를 창조하시니라", grace: "은혜" }];
    state.prayers = [{ id: "p1", date: today, title: "가족", status: "praying" }];
    state.gratitudes = [{ id: "g1", date: today, content: "맑은 하늘" }];
    state.activityLog = DailyReport.recordChapter(
      DailyReport.addDwell({}, today, "phone", 125000, Date.now()),
      today, "요한복음", 3, Date.now()
    );
    ui.tab = "home";
    renderAll();
    const btn = document.getElementById("goDailyReport");
    btn.click();
    const view = document.getElementById("dailyReportView");
    const memo = document.getElementById("drMemo");
    memo.value = "<b>한 줄</b>";
    memo.dispatchEvent(new Event("change"));
    DailyReport.open();
    return {
      hasBtn: !!btn,
      open: DailyReport.isOpen(),
      title: document.getElementById("dailyReportView").innerText,
      memoHtml: document.getElementById("dailyReportView").innerHTML,
      memoValue: document.getElementById("drMemo").value
    };
  })()`);
  assert.equal(opened.hasBtn, true);
  assert.equal(opened.open, true);
  assert.match(opened.title, /일일 보고서/);
  assert.match(opened.title, /창세기 1장/);
  assert.match(opened.title, /요한복음 3장/);
  assert.doesNotMatch(opened.title, /태초에 하나님이 천지를 창조하시니라/);
  assert.equal(opened.memoValue, "<b>한 줄</b>");
  assert.match(opened.memoHtml, /&lt;b&gt;한 줄&lt;\/b&gt;/);
  assert.doesNotMatch(opened.memoHtml, /<b>한 줄<\/b>/);
  await saveShot(send, "daily-report-mobile.png");

  const png = await evaluate(`(async () => {
    const canvas = DailyReport.drawReportCard(
      DailyReport.aggregateDay(state, dstr(TODAY), state.activityLog),
      DailyReport.defaultShareInclude()
    );
    document.getElementById("drShareImage").click();
    await new Promise((r) => setTimeout(r, 200));
    const preview = document.getElementById("drPreviewImg");
    return {
      width: canvas.width,
      height: canvas.height,
      preview: preview && preview.src ? preview.src.slice(0, 22) : "",
      hidden: document.getElementById("drPreview").hidden
    };
  })()`);
  assert.equal(png.width, 720);
  assert.ok(png.height > 280 && png.height < 980, "canvas height should fit the card content");
  await delay(300);
  const pngAfter = await evaluate(`(() => {
    DailyReport.close();
    const canvas = DailyReport.drawReportCard(
      DailyReport.aggregateDay(state, dstr(TODAY), state.activityLog),
      DailyReport.defaultShareInclude()
    );
    canvas.id = "dailyReportPngShot";
    canvas.style.cssText = "display:block;width:100%;max-width:390px;background:#fff;";
    document.body.style.background = "#F5F0E4";
    document.getElementById("mainApp").style.display = "none";
    const toastEl = document.getElementById("toast");
    if (toastEl) toastEl.style.display = "none";
    document.body.appendChild(canvas);
    return canvas.toDataURL("image/png");
  })()`);
  if (typeof pngAfter === "string" && pngAfter.startsWith("data:image/png;base64,")) {
    const dir = "/opt/cursor/artifacts";
    await mkdir(dir, { recursive: true });
    const buf = Buffer.from(pngAfter.split(",")[1], "base64");
    await writeFile(path.join(dir, "daily-report-png-after.png"), buf);
    await writeFile(path.join(dir, "daily-report-png.png"), buf);
    console.log("screenshot:", path.join(dir, "daily-report-png-after.png"));
  }

  const noisy = errors.filter((line) => !/firebase|Failed to load resource|net::ERR_/i.test(line));
  assert.deepEqual(noisy, [], "console errors:\n" + noisy.join("\n"));
  console.log("verify-daily-report: ok");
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
