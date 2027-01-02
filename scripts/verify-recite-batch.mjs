/**
 * Sequential recitation tests save each verse, keep voice state apart,
 * then grade the saved answers together.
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

const checked = spawnSync(process.execPath, ["--check", path.join(root, "recite-test.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const html = await readFile(path.join(root, "index.html"), "utf8");
const sw = await readFile(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="recite-test\.js"><\/script>/);
assert.match(html, /이 구절 저장/);
assert.match(html, /한꺼번에 채점/);
assert.match(html, /저장하고 채점하기/);
assert.match(html, /function isolateVerseVoice/);
assert.match(html, /function saveCurrentTestVerse/);
assert.match(html, /function gradeSavedVerses/);
assert.match(html, /function goToTestVerse/);
assert.match(html, /섞어서 출제/);
assert.doesNotMatch(html, /sort\(\(\)=>Math\.random\(\)-0\.5\)/);
assert.equal(typeof ReciteTest.orderQueue, "function");
assert.match(html, /id="transcriptInput"/);
assert.match(html, /function readTranscriptInput/);
assert.match(html, /인식이 틀리면 위 칸을 눌러 바로 고친 뒤 저장해 주세요/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
assert.doesNotMatch(html, /id="gradeBtn"/);
assert.doesNotMatch(html, /id="gradeAudioBtn"/);
assert.doesNotMatch(html, /id="transcriptBox"/);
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
assert.doesNotMatch(sw, /deungbul-cache-v26/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.doesNotMatch(sw, /deungbul-cache-v24/);
assert.doesNotMatch(sw, /deungbul-cache-v23/);
assert.doesNotMatch(sw, /deungbul-cache-v22/);
assert.match(sw, /\.\/recite-test\.js/);
assert.equal((sw.match(/recite-test\.js/g) || []).length, 1);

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

const session = ReciteTest.createSession(3);
assert.equal(ReciteTest.savedCount(session), 0);
assert.equal(ReciteTest.saveAnswer(session, 0, { mode: "text", text: "   " }).ok, false);
assert.equal(ReciteTest.saveAnswer(session, 0, { mode: "text", text: "첫째 답" }).ok, true);
assert.equal(ReciteTest.isSaved(session, 0), true);
assert.equal(ReciteTest.nextIndexAfterSave(session, 0), 1);
assert.equal(ReciteTest.saveAnswer(session, 1, { mode: "audio", transcript: "둘째 음성" }).ok, true);
ReciteTest.writeDraft(session, 0, { mode: "text", text: "고친 첫째 답", transcript: "" });
assert.equal(ReciteTest.restoreView(session, 0).text, "고친 첫째 답");
assert.equal(ReciteTest.saveAnswer(session, 0, { mode: "text", text: "고친 첫째 답" }).ok, true);
assert.deepEqual(ReciteTest.isolateVoiceState(), { recording: false, transcriptFinal: "", transcriptInterim: "" });

const cards = [
  { id: "a", title: "가", ref: "창 1:1", text: "태초에 하나님이 천지를 창조하시니라" },
  { id: "b", title: "나", ref: "창 1:2", text: "땅이 혼돈하고 공허하며" },
  { id: "c", title: "다", ref: "창 1:3", text: "빛이 있으라" }
];
const cat = { id: "oyo", title: "내 구절" };
assert.equal(ReciteTest.expectedText(cards[0], cat, "text"), cards[0].text);
assert.equal(ReciteTest.expectedText(cards[1], cat, "audio"), "나 창 1:2 땅이 혼돈하고 공허하며");
const gradedEmpty = ReciteTest.createSession(3);
ReciteTest.saveAnswer(gradedEmpty, 0, { mode: "text", text: cards[0].text });
ReciteTest.saveAnswer(gradedEmpty, 2, { mode: "audio", transcript: "다 창 1:3 빛이 있으라" });
const summary = ReciteTest.gradeSession(gradedEmpty, cards, cat, diffScore);
assert.equal(summary.graded, 2);
assert.equal(summary.saved, 2);
assert.equal(summary.passed, 2);
assert.equal(summary.avg, 100);
assert.equal(summary.items[1].saved, false);
assert.equal(summary.items[0].answer, cards[0].text);
assert.equal(summary.items[2].mode, "audio");

const copy = spawnSync(process.execPath, [path.join(root, "scripts", "copy-web.mjs")], {
  cwd: root,
  encoding: "utf8"
});
assert.equal(copy.status, 0, copy.stderr);
const copied = await readFile(path.join(root, "www", "recite-test.js"), "utf8");
assert.equal(copied, await readFile(path.join(root, "recite-test.js"), "utf8"));
await readFile(path.join(root, "www", "index.html"), "utf8");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "headless recitation check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-recite-"));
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

  const started = await evaluate(`(() => {
    window.confirm = () => true;
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    state.memoryCards.oyo = [
      {id:"oyo-1", title:"첫째", ref:"테스트 1:1", text:"첫째 구절 본문입니다", memorized:false},
      {id:"oyo-2", title:"둘째", ref:"테스트 1:2", text:"둘째 구절 본문입니다", memorized:false},
      {id:"oyo-3", title:"셋째", ref:"테스트 1:3", text:"셋째 구절 본문입니다", memorized:false}
    ];
    ui.tab = "memory";
    ui.memTab = "oyo";
    renderAll();
    startTest("oyo");
    return {
      queue: ui.testQueue.map(c => c.id),
      shuffle: document.getElementById("testShuffle") ? document.getElementById("testShuffle").checked : null,
      idx: ui.testIdx,
      progress: document.querySelector(".test-progress") ? document.querySelector(".test-progress").textContent : "",
      save: !!document.getElementById("saveVerseBtn"),
      batch: document.getElementById("batchGradeBtn") ? document.getElementById("batchGradeBtn").disabled : null,
      chips: document.querySelectorAll("[data-testjump]").length,
      attr: document.body.innerText.includes("성경전서 개역한글판의 저작권은 대한성서공회에 있습니다")
    };
  })()`);
  assert.equal(started.queue.length, 3);
  assert.deepEqual(started.queue, ["oyo-1", "oyo-2", "oyo-3"]);
  assert.equal(started.shuffle, false);
  assert.equal(started.save, true);
  assert.equal(started.batch, true);
  assert.equal(started.chips, 3);
  assert.equal(started.attr, true);
  assert.match(started.progress, /1 \/ 3/);
  assert.match(started.progress, /저장 0구절/);

  const afterFirst = await evaluate(`(() => {
    const card = ui.testQueue[0];
    document.getElementById("testInput").value = card.text;
    document.getElementById("saveVerseBtn").click();
    return {
      idx: ui.testIdx,
      saved: ReciteTest.savedCount(ui.testSession),
      progress: document.querySelector(".test-progress").textContent,
      input: document.getElementById("testInput") ? document.getElementById("testInput").value : "",
      results: !!document.getElementById("testResults"),
      log: state.testLog.length,
      batchDisabled: document.getElementById("batchGradeBtn").disabled
    };
  })()`);
  assert.equal(afterFirst.saved, 1);
  assert.equal(afterFirst.idx, 1);
  assert.equal(afterFirst.results, false);
  assert.equal(afterFirst.log, 0);
  assert.equal(afterFirst.batchDisabled, false);
  assert.equal(afterFirst.input, "");
  assert.match(afterFirst.progress, /2 \/ 3/);
  assert.match(afterFirst.progress, /저장 1구절/);

  const afterSecond = await evaluate(`(() => {
    const card = ui.testQueue[1];
    document.getElementById("testInput").value = card.text;
    document.getElementById("saveVerseBtn").click();
    return { idx: ui.testIdx, saved: ReciteTest.savedCount(ui.testSession), log: state.testLog.length };
  })()`);
  assert.equal(afterSecond.saved, 2);
  assert.equal(afterSecond.idx, 2);
  assert.equal(afterSecond.log, 0);

  const voiceSplit = await evaluate(`(() => {
    document.getElementById("modeAudioBtn").click();
    ui.transcriptFinal = "이전구절음성조각";
    ui.transcriptInterim = "중간";
    const live = document.getElementById("transcriptInput");
    if (live) live.value = "이전구절음성조각";
    captureTestDraft();
    const before = ui.transcriptFinal;
    document.querySelector('[data-testjump="0"]').click();
    const firstView = {
      idx: ui.testIdx,
      mode: ui.testMode,
      text: document.getElementById("testInput") ? document.getElementById("testInput").value : "",
      transcript: ui.transcriptFinal,
      box: document.getElementById("transcriptInput") ? document.getElementById("transcriptInput").value : ""
    };
    document.querySelector('[data-testjump="1"]').click();
    document.getElementById("modeAudioBtn").click();
    return {
      before,
      firstView,
      second: {
        idx: ui.testIdx,
        mode: ui.testMode,
        transcript: ui.transcriptFinal,
        interim: ui.transcriptInterim,
        box: document.getElementById("transcriptInput") ? document.getElementById("transcriptInput").value : "",
        editable: document.getElementById("transcriptInput") ? !document.getElementById("transcriptInput").readOnly : false
      }
    };
  })()`);
  assert.equal(voiceSplit.before, "이전구절음성조각");
  assert.equal(voiceSplit.firstView.idx, 0);
  assert.equal(voiceSplit.firstView.mode, "text");
  assert.equal(voiceSplit.firstView.text, started.queue[0] ? (await evaluate(`ui.testQueue[0].text`)) : "");
  assert.equal(voiceSplit.firstView.transcript, "");
  assert.equal(voiceSplit.second.idx, 1);
  assert.equal(voiceSplit.second.mode, "audio");
  assert.equal(voiceSplit.second.transcript, await evaluate(`ui.testQueue[1].text`));
  assert.equal(voiceSplit.second.interim, "");
  assert.equal(voiceSplit.second.editable, true);
  assert.equal(voiceSplit.second.box, await evaluate(`ui.testQueue[1].text`));
  assert.doesNotMatch(voiceSplit.second.box, /이전구절음성조각/);

  const edited = await evaluate(`(() => {
    document.querySelector('[data-testjump="0"]').click();
    const card = ui.testQueue[0];
    document.getElementById("testInput").value = card.text + " 수정";
    document.getElementById("saveVerseBtn").click();
    document.querySelector('[data-testjump="2"]').click();
    document.getElementById("modeAudioBtn").click();
    const card3 = ui.testQueue[2];
    const recognized = (card3.title || "") + " " + card3.ref + " 틀린인식";
    const corrected = (card3.title || "") + " " + card3.ref + " " + card3.text;
    ui.transcriptFinal = recognized;
    const box = document.getElementById("transcriptInput");
    box.value = recognized;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.value = corrected;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("modeTextBtn").click();
    const textAfterSwitch = document.getElementById("testInput") ? document.getElementById("testInput").value : "";
    document.getElementById("modeAudioBtn").click();
    const audioAfterSwitch = document.getElementById("transcriptInput") ? document.getElementById("transcriptInput").value : "";
    document.getElementById("saveVerseBtn").click();
    document.querySelector('[data-testjump="2"]').click();
    const restored = document.getElementById("transcriptInput") ? document.getElementById("transcriptInput").value : "";
    const again = restored + "";
    document.getElementById("transcriptInput").value = corrected;
    document.getElementById("transcriptInput").dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("saveVerseBtn").click();
    return {
      saved: ReciteTest.savedCount(ui.testSession),
      first: ReciteTest.restoreView(ui.testSession, 0).text,
      thirdMode: ReciteTest.restoreView(ui.testSession, 2).mode,
      thirdAnswer: ReciteTest.restoreView(ui.testSession, 2).transcript,
      textAfterSwitch,
      audioAfterSwitch,
      restored,
      again,
      corrected,
      log: state.testLog.length
    };
  })()`);
  assert.equal(edited.saved, 3);
  assert.match(edited.first, /수정/);
  assert.equal(edited.thirdMode, "audio");
  assert.equal(edited.textAfterSwitch, edited.corrected);
  assert.equal(edited.audioAfterSwitch, edited.corrected);
  assert.equal(edited.restored, edited.corrected);
  assert.equal(edited.thirdAnswer, edited.corrected);
  assert.equal(edited.log, 0);

  const graded = await evaluate(`(() => {
    document.getElementById("batchGradeBtn").click();
    const box = document.getElementById("testResults");
    return {
      shown: !!box,
      text: box ? box.innerText : "",
      log: state.testLog.length,
      resultIds: ui.testSession.results.items.map(item => item.card && item.card.id),
      scores: state.testLog.map(r => r.score),
      modes: state.testLog.map(r => r.mode),
      review: state.gamifyCounts.reviewCount,
      audioTests: state.gamifyCounts.audioTests
    };
  })()`);
  assert.equal(graded.shown, true);
  assert.match(graded.text, /한꺼번에 채점 결과/);
  assert.match(graded.text, /맞은 구절/);
  assert.match(graded.text, /평균/);
  assert.match(graded.text, /내 답안/);
  assert.match(graded.text, /정답 비교/);
  assert.match(graded.text, /수정/);
  assert.equal(graded.log, 3);
  assert.deepEqual(graded.resultIds, started.queue);
  assert.equal(graded.review, 3);
  assert.equal(graded.audioTests, 1);
  assert.ok(graded.modes.includes("audio"));
  assert.ok(graded.modes.includes("text"));
  const audioScore = await evaluate(`(state.testLog.find(r => r.mode==="audio") || {}).score`);
  assert.equal(audioScore, 100, "edited audio transcript should grade as the corrected text");
  assert.doesNotMatch(graded.text, /틀린인식/);

  const single = await evaluate(`(() => {
    state.memoryCards.oyo = [
      {id:"oyo-one", title:"하나", ref:"테스트 2:1", text:"한 구절만 본문입니다", memorized:false}
    ];
    ui.tab = "memory";
    ui.memTab = "oyo";
    renderAll();
    startTest("oyo");
    const saveLabel = document.getElementById("saveVerseBtn").textContent;
    document.getElementById("testInput").value = "한 구절만 본문입니다";
    document.getElementById("saveVerseBtn").click();
    const box = document.getElementById("testResults");
    return {
      saveLabel,
      shown: !!box,
      text: box ? box.innerText : "",
      chips: document.querySelectorAll("[data-testjump]").length
    };
  })()`);
  assert.equal(single.saveLabel, "저장하고 채점하기");
  assert.equal(single.shown, true);
  assert.equal(single.chips, 0);
  assert.match(single.text, /한꺼번에 채점 결과/);

  const fiveEight = await evaluate(`(async () => {
    await loadNavVerses();
    ui.tab = "memory";
    ui.memTab = "five";
    ui.testShuffle = false;
    renderAll();
    startBulkTest("five");
    const fiveNums = [...document.querySelectorAll(".bulk-slot-num")].map(el => el.textContent);
    const fiveFirst = memCards("five")[0];
    startBulkTest("eight");
    const eightCount = document.querySelectorAll(".bulk-slot").length;
    const eightFirst = memCards("eight")[0];
    ui.memTab = "sixty";
    renderAll();
    document.querySelector('[data-rangeall="sixty"]').click();
    document.querySelector('[data-testpicked="sixty"]').click();
    return {
      fiveNums,
      fiveFirst: fiveFirst && fiveFirst.ref,
      fiveNs: memCards("five").map(c => c.n),
      eightCount,
      eightFirst: eightFirst && eightFirst.ref,
      eightNs: memCards("eight").map(c => c.n),
      sixtyNs: ui.testQueue.map(c => c.n),
      sixtyFirst: ui.testQueue[0] && ui.testQueue[0].ref
    };
  })()`);
  assert.deepEqual(fiveEight.fiveNs, [1,2,3,4,5]);
  assert.equal(fiveEight.fiveNums.length, 5);
  assert.deepEqual(fiveEight.eightNs, [1,2,3,4,5,6,7,8]);
  assert.equal(fiveEight.eightCount, 8);
  assert.deepEqual(fiveEight.sixtyNs, Array.from({length:60}, (_,i)=>i+1));
  assert.equal(fiveEight.sixtyFirst, "고후 5:17");

  await evaluate(`(() => {
    const bar = document.querySelector(".tabbar");
    const el = document.getElementById("testArea");
    const offset = bar ? bar.getBoundingClientRect().height + 8 : 0;
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(200);
  await saveShot(send, "recite-batch-results.png");

  const recitationErrors = errors.filter((line) => !/recite-test\.js 를 불러오지 못했습니다/.test(line));
  assert.deepEqual(recitationErrors, [], "console errors:\n" + recitationErrors.join("\n"));
  console.log("verify-recite-batch: ok");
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
