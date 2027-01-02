/**
 * Recitation tests can start from 60-verse parts (A–E) and 180-verse series.
 * Selected groups must be the only cards in the queue, then save-and-grade still works.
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
const ReciteTest = require(path.join(root, "recite-test.js"));
const pack = JSON.parse(await readFile(path.join(root, "navigator-verses.json"), "utf8"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "recite-test.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const html = await readFile(path.join(root, "index.html"), "utf8");
const sw = await readFile(path.join(root, "sw.js"), "utf8");
assert.match(html, /선택한 범위로 시작/);
assert.match(html, /data-rangegroup/);
assert.match(html, /data-rangeseries/);
assert.match(html, /rangeFrom/);
assert.match(html, /rangeFrom180/);
assert.match(html, /function startPickedTest/);
assert.match(html, /섞어서 출제/);
assert.match(html, /id="testShuffle"/);
assert.doesNotMatch(html, /sort\(\(\)=>Math\.random\(\)-0\.5\)/);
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
assert.doesNotMatch(sw, /deungbul-cache-v26/);
assert.match(sw, /\.\/recite-test\.js/);

function cardsOf(seriesId) {
  const series = pack.series.find((item) => item.id === seriesId);
  return series.verses.map((verse) => ({
    id: verse.id,
    n: verse.n,
    group: verse.group,
    title: verse.topic,
    ref: verse.ref,
    text: verse.text,
    preset: true
  }));
}

const sixtyCards = cardsOf("sixty");
const oneEightyCards = cardsOf("oneEighty");
assert.equal(sixtyCards.length, 60);
assert.equal(oneEightyCards.length, 180);
assert.deepEqual(ReciteTest.SIXTY_PARTS.map((part) => part.group), [
  "A 새로운 삶",
  "B 그리스도를 전파함",
  "C 하나님을 의뢰함",
  "D 그리스도 제자의 자격",
  "E 그리스도를 닮아 감"
]);
assert.equal(ReciteTest.ONE_EIGHTY_SERIES.length, 5);
assert.equal(ReciteTest.ONE_EIGHTY_GROUPS.length, 15);
assert.deepEqual(sixtyCards.map((card) => card.n), Array.from({ length: 60 }, (_, i) => i + 1));
assert.deepEqual(oneEightyCards.map((card) => card.n), Array.from({ length: 180 }, (_, i) => i + 1));
assert.deepEqual(sixtyCards.slice(0, 12).map((card) => card.group), Array(12).fill("A 새로운 삶"));
assert.equal(sixtyCards[0].ref, "고후 5:17");
assert.equal(sixtyCards[12].ref, "롬 3:23");
assert.equal(sixtyCards[24].ref, "고전 3:16");
assert.equal(oneEightyCards[0].ref, "요 1:1,14");
assert.equal(oneEightyCards[36].ref, "엡 4:15");
assert.deepEqual(ReciteTest.orderQueue(sixtyCards, false).map((card) => card.n), sixtyCards.map((card) => card.n));

for (const part of ReciteTest.SIXTY_PARTS) {
  const picked = ReciteTest.describeSelection("sixty", [part.group], sixtyCards, { mode: "groups" });
  assert.equal(picked.count, 12, part.group);
  assert.equal(picked.label, part.id + " 파트 · 12구절");
  assert.ok(picked.cards.every((card) => card.group === part.group), part.group);
  const expectedNs = sixtyCards.filter((card) => card.group === part.group).map((card) => card.n);
  assert.deepEqual(picked.cards.map((card) => card.n), expectedNs, part.group + " source order");
}

const ab = ReciteTest.describeSelection("sixty", ["A 새로운 삶", "B 그리스도를 전파함"], sixtyCards, { mode: "groups" });
assert.equal(ab.count, 24);
assert.equal(ab.label, "A·B 파트 · 24구절");
assert.ok(ab.cards.every((card) => card.group === "A 새로운 삶" || card.group === "B 그리스도를 전파함"));
assert.equal(ab.cards.filter((card) => card.group === "C 하나님을 의뢰함").length, 0);
assert.deepEqual(ab.cards.map((card) => card.n), Array.from({ length: 24 }, (_, i) => i + 1));

const acClickOrder = ReciteTest.describeSelection("sixty", ["C 하나님을 의뢰함", "A 새로운 삶"], sixtyCards, { mode: "groups" });
assert.equal(acClickOrder.count, 24);
assert.deepEqual(acClickOrder.cards.map((card) => card.n), [
  ...Array.from({ length: 12 }, (_, i) => i + 1),
  ...Array.from({ length: 12 }, (_, i) => i + 25)
]);
assert.deepEqual(acClickOrder.cards.map((card) => card.group), [
  ...Array(12).fill("A 새로운 삶"),
  ...Array(12).fill("C 하나님을 의뢰함")
]);

const sixtyAll = ReciteTest.describeSelection("sixty", [], sixtyCards, { mode: "all" });
assert.equal(sixtyAll.count, 60);
assert.equal(sixtyAll.label, "전체 · 60구절");
assert.deepEqual(sixtyAll.cards.map((card) => card.n), Array.from({ length: 60 }, (_, i) => i + 1));

const sixtyRange = ReciteTest.describeSelection("sixty", [], sixtyCards, { mode: "range", from: 13, to: 24 });
assert.equal(sixtyRange.count, 12);
assert.ok(sixtyRange.cards.every((card) => card.group === "B 그리스도를 전파함"));

for (const group of ReciteTest.ONE_EIGHTY_GROUPS) {
  const picked = ReciteTest.describeSelection("oneEighty", [group], oneEightyCards, { mode: "groups" });
  assert.equal(picked.count, 12, group);
  assert.equal(picked.label, group + " · 12구절");
  assert.ok(picked.cards.every((card) => card.group === group), group);
}

for (const series of ReciteTest.ONE_EIGHTY_SERIES) {
  const picked = ReciteTest.describeSelection("oneEighty", series.groups, oneEightyCards, { mode: "groups" });
  assert.equal(picked.count, 36, series.title);
  assert.equal(picked.label, series.title + " · 36구절");
  assert.ok(picked.cards.every((card) => series.groups.includes(card.group)), series.title);
  const expectedNs = oneEightyCards.filter((card) => series.groups.includes(card.group)).map((card) => card.n);
  assert.deepEqual(picked.cards.map((card) => card.n), expectedNs, series.title + " source order");
}

const twoSeries = ReciteTest.describeSelection(
  "oneEighty",
  ReciteTest.ONE_EIGHTY_SERIES[0].groups.concat(ReciteTest.ONE_EIGHTY_SERIES[1].groups),
  oneEightyCards,
  { mode: "groups" }
);
assert.equal(twoSeries.count, 72);
assert.match(twoSeries.label, /72구절/);
assert.ok(twoSeries.cards.every((card) =>
  ReciteTest.ONE_EIGHTY_SERIES[0].groups.includes(card.group) ||
  ReciteTest.ONE_EIGHTY_SERIES[1].groups.includes(card.group)
));
assert.deepEqual(twoSeries.cards.map((card) => card.n), Array.from({ length: 72 }, (_, i) => i + 1));

const reverseSeries = ReciteTest.describeSelection(
  "oneEighty",
  ReciteTest.ONE_EIGHTY_SERIES[1].groups.concat(ReciteTest.ONE_EIGHTY_SERIES[0].groups),
  oneEightyCards,
  { mode: "groups" }
);
assert.deepEqual(reverseSeries.cards.map((card) => card.n), Array.from({ length: 72 }, (_, i) => i + 1));

const mixed = ReciteTest.describeSelection("oneEighty", ["예수 그리스도", "기도"], oneEightyCards, { mode: "groups" });
assert.equal(mixed.count, 24);
assert.equal(mixed.label, "선택 24구절");

const oneEightyRange = ReciteTest.cardsInNumberRange(oneEightyCards, 1, 12);
assert.equal(oneEightyRange.length, 12);
assert.ok(oneEightyRange.every((card) => card.group === "예수 그리스도"));

const firstTap = ReciteTest.toggleGroupSelection([], "A 새로운 삶", ReciteTest.SIXTY_PARTS.map((part) => part.group));
assert.deepEqual(firstTap, { mode: "groups", groups: ["A 새로운 삶"] });
const addB = ReciteTest.toggleGroupSelection(firstTap.groups, "B 그리스도를 전파함", ReciteTest.SIXTY_PARTS.map((part) => part.group));
assert.deepEqual(addB.groups, ["A 새로운 삶", "B 그리스도를 전파함"]);

const seriesTap = ReciteTest.toggleSeriesSelection([], "knowGod", ReciteTest.ONE_EIGHTY_GROUPS);
assert.deepEqual(seriesTap.groups, ["예수 그리스도", "성령", "하나님"]);

function diffScore(original, typed) {
  const oWords = original.trim().split(/\s+/).filter(Boolean);
  const tWords = typed.trim().split(/\s+/).filter(Boolean);
  const m = oWords.length, n = tWords.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    dp[i][j] = oWords[i - 1] === tWords[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  }
  const matched = dp[m][n];
  const pct = oWords.length ? Math.round((matched / oWords.length) * 100) : 0;
  return { pct, html: oWords.join(" ") };
}

const gradeCards = ab.cards.slice(0, 2);
const session = ReciteTest.createSession(gradeCards.length);
assert.equal(ReciteTest.saveAnswer(session, 0, { mode: "text", text: gradeCards[0].text }).ok, true);
assert.equal(ReciteTest.saveAnswer(session, 1, { mode: "text", text: gradeCards[1].text }).ok, true);
const graded = ReciteTest.gradeSession(session, gradeCards, { id: "sixty", title: "60구절" }, diffScore);
assert.equal(graded.graded, 2);
assert.equal(graded.avg, 100);

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "headless recitation range check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-recite-range-"));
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
    await loadNavVerses();
    ui.tab = "memory";
    ui.memTab = "sixty";
    renderAll();
    return {
      sixtyBoard: !!document.getElementById("sixtyRangeBoard"),
      oneEightyBoard: !!document.getElementById("oneEightyRangeBoard"),
      shuffle: document.getElementById("testShuffle") ? document.getElementById("testShuffle").checked : null,
      sixtySummary: document.getElementById("sixtyRangeSummary") ? document.getElementById("sixtyRangeSummary").textContent : "",
      oneEightySummary: document.getElementById("oneEightyRangeSummary") ? document.getElementById("oneEightyRangeSummary").textContent : "",
      partChips: document.querySelectorAll('#sixtyRangeBoard [data-rangegroup]').length,
      seriesChips: document.querySelectorAll('#oneEightyRangeBoard [data-rangeseries]').length,
      groupChips: document.querySelectorAll('#oneEightyRangeBoard [data-rangegroup]').length,
      rangeFrom: !!document.getElementById("rangeFrom"),
      rangeFrom180: !!document.getElementById("rangeFrom180"),
      attr: document.body.innerText.includes("성경전서 개역한글판의 저작권은 대한성서공회에 있습니다")
    };
  })()`);
  assert.equal(opened.sixtyBoard, true);
  assert.equal(opened.oneEightyBoard, true);
  assert.equal(opened.shuffle, false);
  assert.equal(opened.partChips, 5);
  assert.equal(opened.seriesChips, 5);
  assert.equal(opened.groupChips, 15);
  assert.equal(opened.rangeFrom, true);
  assert.equal(opened.rangeFrom180, true);
  assert.equal(opened.attr, true);
  assert.match(opened.sixtySummary, /전체 · 60구절/);
  assert.match(opened.oneEightySummary, /전체 · 180구절/);

  await evaluate(`(() => {
    const board = document.getElementById("sixtyRangeBoard");
    const top = board.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(200);
  await saveShot(send, "recite-range-sixty-picker.png");

  const partA = await evaluate(`(() => {
    document.querySelector('#sixtyRangeBoard [data-group="A 새로운 삶"]').click();
    const summary = document.getElementById("sixtyRangeSummary").textContent;
    document.querySelector('[data-testpicked="sixty"]').click();
    return {
      summary,
      count: ui.testQueue.length,
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      ns: ui.testQueue.map(c => c.n),
      refs: ui.testQueue.map(c => c.ref),
      label: ui.testRangeLabel,
      progress: document.querySelector(".test-progress") ? document.querySelector(".test-progress").textContent : ""
    };
  })()`);
  assert.equal(partA.summary, "A 파트 · 12구절");
  assert.equal(partA.count, 12);
  assert.deepEqual(partA.groups, ["A 새로운 삶"]);
  assert.deepEqual(partA.ns, [1,2,3,4,5,6,7,8,9,10,11,12]);
  assert.equal(partA.refs[0], "고후 5:17");
  assert.equal(partA.refs[11], "롬 1:16");
  assert.equal(partA.label, "A 파트 · 12구절");
  assert.match(partA.progress, /A 파트 · 12구절/);

  const gradedA = await evaluate(`(() => {
    for (let i = 0; i < ui.testQueue.length; i++) {
      document.querySelector('[data-testjump="' + i + '"]').click();
      document.getElementById("testInput").value = ui.testQueue[i].text;
      document.getElementById("saveVerseBtn").click();
    }
    document.getElementById("batchGradeBtn").click();
    const box = document.getElementById("testResults");
    return {
      saved: ReciteTest.savedCount(ui.testSession),
      shown: !!box,
      text: box ? box.innerText : "",
      log: state.testLog.length,
      labels: [...new Set(state.testLog.map(r => r.rangeLabel))],
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      resultNs: ui.testSession.results.items.map(item => item.card && item.card.n),
      resultHeads: [...box.querySelectorAll(".test-result-head b")].map(el => el.textContent)
    };
  })()`);
  assert.equal(gradedA.saved, 12);
  assert.equal(gradedA.shown, true);
  assert.match(gradedA.text, /한꺼번에 채점 결과/);
  assert.match(gradedA.text, /A 파트 · 12구절/);
  assert.equal(gradedA.log, 12);
  assert.deepEqual(gradedA.labels, ["A 파트 · 12구절"]);
  assert.deepEqual(gradedA.groups, ["A 새로운 삶"]);
  assert.deepEqual(gradedA.resultNs, [1,2,3,4,5,6,7,8,9,10,11,12]);
  assert.match(gradedA.resultHeads[0], /1구절/);
  assert.match(gradedA.resultHeads[0], /고후 5:17/);
  assert.match(gradedA.resultHeads[11], /12구절/);

  await evaluate(`(() => {
    const toast = document.querySelector(".toast, #toast, .gamify-toast");
    if (toast) toast.style.display = "none";
    const el = document.getElementById("testResults");
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo(0, Math.max(0, top));
    }
    return el ? el.innerText.slice(0, 120) : "";
  })()`);
  await delay(400);
  await saveShot(send, "recite-range-sixty-a-results.png");

  const partAB = await evaluate(`(() => {
    document.getElementById("closeTestBtn").click();
    document.querySelector('[data-rangeall="sixty"]').click();
    document.querySelector('#sixtyRangeBoard [data-group="A 새로운 삶"]').click();
    document.querySelector('#sixtyRangeBoard [data-group="B 그리스도를 전파함"]').click();
    const summary = document.getElementById("sixtyRangeSummary").textContent;
    document.querySelector('[data-testpicked="sixty"]').click();
    return {
      summary,
      count: ui.testQueue.length,
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      ns: ui.testQueue.map(c => c.n),
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(partAB.summary, "A·B 파트 · 24구절");
  assert.equal(partAB.count, 24);
  assert.deepEqual(partAB.groups, ["A 새로운 삶", "B 그리스도를 전파함"]);
  assert.deepEqual(partAB.ns, [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24]);
  assert.equal(partAB.label, "A·B 파트 · 24구절");

  const partCA = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.querySelector('[data-rangeall="sixty"]').click();
    document.querySelector('#sixtyRangeBoard [data-group="C 하나님을 의뢰함"]').click();
    document.querySelector('#sixtyRangeBoard [data-group="A 새로운 삶"]').click();
    const summary = document.getElementById("sixtyRangeSummary").textContent;
    document.querySelector('[data-testpicked="sixty"]').click();
    return {
      summary,
      count: ui.testQueue.length,
      ns: ui.testQueue.map(c => c.n),
      groups: ui.testQueue.map(c => c.group),
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(partCA.summary, "A·C 파트 · 24구절");
  assert.equal(partCA.count, 24);
  assert.deepEqual(partCA.ns, [1,2,3,4,5,6,7,8,9,10,11,12,25,26,27,28,29,30,31,32,33,34,35,36]);
  assert.deepEqual(partCA.groups.slice(0, 12), Array(12).fill("A 새로운 삶"));
  assert.deepEqual(partCA.groups.slice(12), Array(12).fill("C 하나님을 의뢰함"));
  assert.equal(partCA.label, "A·C 파트 · 24구절");

  const sixtyAllUi = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.querySelector('[data-rangeall="sixty"]').click();
    document.querySelector('[data-testpicked="sixty"]').click();
    return {
      count: ui.testQueue.length,
      ns: ui.testQueue.map(c => c.n),
      first: ui.testQueue[0] && ui.testQueue[0].ref,
      last: ui.testQueue[59] && ui.testQueue[59].ref,
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(sixtyAllUi.count, 60);
  assert.deepEqual(sixtyAllUi.ns, Array.from({length:60}, (_,i)=>i+1));
  assert.equal(sixtyAllUi.first, "고후 5:17");
  assert.equal(sixtyAllUi.last, "마 5:16");
  assert.equal(sixtyAllUi.label, "전체 · 60구절");

  const rangeSixty = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.getElementById("rangeFrom").value = "13";
    document.getElementById("rangeTo").value = "24";
    document.querySelector('[data-testrange="sixty"]').click();
    return {
      count: ui.testQueue.length,
      ns: ui.testQueue.map(c => c.n),
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(rangeSixty.count, 12);
  assert.deepEqual(rangeSixty.ns, [13,14,15,16,17,18,19,20,21,22,23,24]);
  assert.deepEqual(rangeSixty.groups, ["B 그리스도를 전파함"]);
  assert.equal(rangeSixty.label, "13–24 · 12구절");

  const seriesGroup = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    ui.memTab = "oneEighty";
    renderAll();
    document.querySelector('#oneEightyRangeBoard [data-group="예수 그리스도"]').click();
    const summary = document.getElementById("oneEightyRangeSummary").textContent;
    document.querySelector('[data-testpicked="oneEighty"]').click();
    return {
      summary,
      count: ui.testQueue.length,
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      ns: ui.testQueue.map(c => c.n),
      first: ui.testQueue[0] && ui.testQueue[0].ref,
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(seriesGroup.summary, "예수 그리스도 · 12구절");
  assert.equal(seriesGroup.count, 12);
  assert.deepEqual(seriesGroup.groups, ["예수 그리스도"]);
  assert.deepEqual(seriesGroup.ns, [1,2,3,4,5,6,7,8,9,10,11,12]);
  assert.equal(seriesGroup.first, "요 1:1,14");
  assert.equal(seriesGroup.label, "예수 그리스도 · 12구절");

  const seriesFull = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.querySelector('[data-rangeall="oneEighty"]').click();
    document.querySelector('[data-rangeseries="knowGod"]').click();
    const summary = document.getElementById("oneEightyRangeSummary").textContent;
    document.querySelector('[data-testpicked="oneEighty"]').click();
    return {
      summary,
      count: ui.testQueue.length,
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      ns: ui.testQueue.map(c => c.n),
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(seriesFull.summary, "하나님을 알아감 · 36구절");
  assert.equal(seriesFull.count, 36);
  assert.deepEqual(seriesFull.groups, ["예수 그리스도", "성령", "하나님"]);
  assert.deepEqual(seriesFull.ns, Array.from({length:36}, (_,i)=>i+1));
  assert.equal(seriesFull.label, "하나님을 알아감 · 36구절");

  const twoSeriesUi = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.querySelector('[data-rangeall="oneEighty"]').click();
    document.querySelector('[data-rangeseries="growLove"]').click();
    document.querySelector('[data-rangeseries="knowGod"]').click();
    const summary = document.getElementById("oneEightyRangeSummary").textContent;
    document.querySelector('[data-testpicked="oneEighty"]').click();
    const groups = [...new Set(ui.testQueue.map(c => c.group))];
    return {
      summary,
      count: ui.testQueue.length,
      groups,
      ns: ui.testQueue.map(c => c.n),
      label: ui.testRangeLabel
    };
  })()`);
  assert.equal(twoSeriesUi.count, 72);
  assert.match(twoSeriesUi.summary, /72구절/);
  assert.equal(twoSeriesUi.groups.length, 6);
  assert.deepEqual(twoSeriesUi.groups, ["예수 그리스도", "성령", "하나님", "사랑으로 말함", "사랑으로 대함", "사랑으로 행함"]);
  assert.deepEqual(twoSeriesUi.ns, Array.from({length:72}, (_,i)=>i+1));
  assert.ok(twoSeriesUi.groups.every((name) =>
    ["예수 그리스도", "성령", "하나님", "사랑으로 말함", "사랑으로 대함", "사랑으로 행함"].includes(name)
  ));

  const gradedSeries = await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    document.querySelector('[data-rangeall="oneEighty"]').click();
    document.querySelector('#oneEightyRangeBoard [data-group="기도"]').click();
    document.querySelector('[data-testpicked="oneEighty"]').click();
    for (let i = 0; i < ui.testQueue.length; i++) {
      document.querySelector('[data-testjump="' + i + '"]').click();
      document.getElementById("testInput").value = ui.testQueue[i].text;
      document.getElementById("saveVerseBtn").click();
    }
    document.getElementById("batchGradeBtn").click();
    const box = document.getElementById("testResults");
    return {
      count: ui.testQueue.length,
      groups: [...new Set(ui.testQueue.map(c => c.group))],
      saved: ReciteTest.savedCount(ui.testSession),
      shown: !!box,
      text: box ? box.innerText : "",
      lastLabel: state.testLog[state.testLog.length - 1].rangeLabel
    };
  })()`);
  assert.equal(gradedSeries.count, 12);
  assert.deepEqual(gradedSeries.groups, ["기도"]);
  assert.equal(gradedSeries.saved, 12);
  assert.equal(gradedSeries.shown, true);
  assert.match(gradedSeries.text, /기도 · 12구절/);
  assert.equal(gradedSeries.lastLabel, "기도 · 12구절");

  await evaluate(`(() => {
    ui.testCat = null; ui.testQueue = []; ui.testSession = null; ui.testShowResults = false; ui.testRangeLabel = "";
    renderAll();
    const board = document.getElementById("oneEightyRangeBoard");
    const top = board.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(200);
  await saveShot(send, "recite-range-180-picker.png");

  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await evaluate(`(() => {
    ui.testRangePick.sixty = { mode: "all", groups: [], from: 1, to: 60 };
    ui.testRangePick.oneEighty = { mode: "all", groups: [], from: 1, to: 180 };
    renderAll();
    const board = document.getElementById("sixtyRangeBoard");
    const top = board.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(200);
  await saveShot(send, "recite-range-desktop-picker.png");

  const recitationErrors = errors.filter((line) => !/recite-test\.js 를 불러오지 못했습니다/.test(line));
  assert.deepEqual(recitationErrors, [], "console errors:\n" + recitationErrors.join("\n"));
  console.log("verify-recite-range: ok");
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
