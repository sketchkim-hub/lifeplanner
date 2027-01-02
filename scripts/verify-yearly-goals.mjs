/**
 * Yearly goals: year switch, add/edit/check/delete, localStorage persistence,
 * Firestore patch shape, and HTML escaping of user text.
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
const Goals = require(path.join(root, "yearly-goals.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "yearly-goals.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Goals.STORAGE_KEY, "lp_yearly_goals");
assert.equal(Goals.GUEST_ID, "guest");
assert.equal(Goals.YEAR_MIN, 2000);
assert.equal(Goals.YEAR_MAX, 2100);
assert.equal(Goals.MAX_MOTTO, 500);
assert.equal(Goals.MAX_ITEM, 200);
assert.equal(Goals.MAX_ITEMS, 40);

assert.equal(Goals.cleanYear(2026), "2026");
assert.equal(Goals.cleanYear("2026"), "2026");
assert.equal(Goals.cleanYear("1999"), "");
assert.equal(Goals.cleanYear("2101"), "");
assert.equal(Goals.cleanYear("26"), "");
assert.equal(Goals.cleanYear("2026-01"), "");
assert.equal(Goals.currentYear(new Date(2026, 11, 27)), "2026");
assert.equal(Goals.currentYear(new Date(2027, 0, 2)), "2027");
assert.equal(Goals.shiftYear("2026", 1), "2027");
assert.equal(Goals.cleanYear(2027), "2027");
assert.equal(Goals.shiftYear("2026", -1), "2025");
assert.equal(Goals.shiftYear("2000", -1), "2000");
assert.equal(Goals.shiftYear("2100", 1), "2100");

const xss = "<script>alert(1)</script>";
let map = Goals.applyMotto({}, "2026", "  말씀과 기도  ", 1000);
assert.equal(map["2026"].motto, "말씀과 기도");
assert.equal(map["2026"].updatedAt, 1000);
assert.deepEqual(Goals.entryFor(map, "2025").items, []);

map = Goals.addItem(map, "2026", "  성경 1독  ", 1100, "goal-a");
map = Goals.addItem(map, "2026", xss, 1200, "goal-b");
assert.equal(map["2026"].items.length, 2);
assert.equal(map["2026"].items[0].text, "성경 1독");
assert.equal(map["2026"].items[1].text, xss);
assert.equal(JSON.stringify(map).includes("alert(1)"), true);
assert.equal(Goals.addItem(map, "2026", "   ", 1300)["2026"].items.length, 2);

const original = map;
map = Goals.updateItem(map, "2026", "goal-a", "성경 1독 + 암송", 1400);
assert.equal(original["2026"].items[0].text, "성경 1독");
assert.equal(map["2026"].items[0].text, "성경 1독 + 암송");
map = Goals.toggleItem(map, "2026", "goal-a", 1500);
assert.equal(map["2026"].items[0].done, true);
assert.deepEqual(Goals.progress(map, "2026"), { done: 1, total: 2, percent: 50, motto: "말씀과 기도" });
map = Goals.toggleItem(map, "2026", "goal-a", 1600);
assert.equal(map["2026"].items[0].done, false);

map = Goals.addItem(map, "2027", "내년 목표", 1700, "goal-c");
assert.equal(Goals.entryFor(map, "2026").items.length, 2);
assert.equal(Goals.entryFor(map, "2027").items[0].text, "내년 목표");
assert.equal(Goals.progress(map, "2027").total, 1);
const year2027 = Goals.addItem(Goals.applyMotto({}, 2027, "2027 Preach the Word.\n기도와 말씀", 2027), 2027, "  아침 QT  ", 2028, "goal-2027");
assert.equal(year2027["2027"].motto, "2027 Preach the Word.\n기도와 말씀");
assert.equal(year2027["2027"].items[0].text, "아침 QT");
assert.equal(Goals.addItem(year2027, "2027", "   ", 2029)["2027"].items.length, 1);

map = Goals.removeItem(map, "2026", "goal-b", 1800);
assert.equal(map["2026"].items.length, 1);
assert.equal(map["2026"].items[0].id, "goal-a");
map = Goals.updateItem(map, "2026", "goal-a", "   ", 1900);
assert.equal(map["2026"].motto, "말씀과 기도");
assert.equal(map["2026"].items.length, 0);
assert.equal(map["2027"].items[0].text, "내년 목표");
const dropped = Goals.applyMotto(map, "2026", "", 1950);
assert.equal(dropped["2026"], undefined);
assert.equal(dropped["2027"].items[0].text, "내년 목표");

assert.deepEqual(Goals.normalize({
  "2026": { motto: " 남김 ", items: [{ id: "ok", text: " 목표 ", done: true, updatedAt: 3 }, { id: "bad id", text: "버림" }], updatedAt: 3 },
  "1999": { motto: "버림", items: [], updatedAt: 3 },
  nope: { motto: "버림", items: [], updatedAt: 3 },
  "2027": { motto: "   ", items: [], updatedAt: 3 },
  "2028": "문자열"
}), { "2026": { motto: "남김", items: [{ id: "ok", text: "목표", done: true, updatedAt: 3 }], updatedAt: 3 } });

const longMotto = "가".repeat(501);
assert.equal(Goals.applyMotto({}, "2026", longMotto, 9)["2026"].motto.length, 500);
const longItem = "나".repeat(201);
assert.equal(Goals.addItem({}, "2026", longItem, 9, "long")["2026"].items[0].text.length, 200);

let many = {};
for (let i = 0; i < 41; i++) many = Goals.addItem(many, "2026", "목표 " + i, 10 + i, "id" + i);
assert.equal(many["2026"].items.length, 40);

const newerLocal = Goals.pick(
  { "2026": { motto: "클라우드", items: [], updatedAt: 1 } },
  10,
  { "2027": { motto: "기기", items: [], updatedAt: 2 } },
  20,
  9999
);
assert.equal(newerLocal.upload, true);
assert.equal(newerLocal.map["2026"], undefined);
assert.equal(newerLocal.map["2027"].motto, "기기");
assert.equal(newerLocal.savedAt, 20);

const newerRemote = Goals.pick(
  { "2026": { motto: "클라우드", items: [{ id: "r1", text: "원격", done: false, updatedAt: 5 }], updatedAt: 5 } },
  50,
  { "2026": { motto: "예전", items: [], updatedAt: 1 } },
  10,
  9999
);
assert.equal(newerRemote.upload, false);
assert.equal(newerRemote.map["2026"].motto, "클라우드");
assert.equal(newerRemote.savedAt, 50);

const removedOnDevice = Goals.pick(
  {
    "2026": { motto: "남음", items: [], updatedAt: 1 },
    "2027": { motto: "지울 해", items: [], updatedAt: 1 }
  },
  10,
  { "2026": { motto: "남음", items: [], updatedAt: 1 } },
  40,
  9999
);
assert.equal(removedOnDevice.upload, true);
assert.equal(removedOnDevice.map["2027"], undefined);

function memoryStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

const storage = memoryStorage();
Goals.writeLocal(storage, null, {
  yearlyGoals: { "2026": { motto: "손님", items: [], updatedAt: 7 } },
  yearlyGoalsSavedAt: 7
});
assert.equal(Goals.readLocal(storage, null).yearlyGoals["2026"].motto, "손님");
assert.equal(Goals.readLocal(storage, "").yearlyGoals["2026"].motto, "손님");
assert.deepEqual(Goals.readLocal(storage, "uid-a").yearlyGoals, {});

Goals.writeLocal(storage, "uid-a", {
  yearlyGoals: { "2026": { motto: "가계", items: [{ id: "a1", text: "기도", done: false, updatedAt: 8 }], updatedAt: 8 } },
  yearlyGoalsSavedAt: 8
});
assert.equal(Goals.readLocal(storage, "uid-a").yearlyGoals["2026"].motto, "가계");
assert.equal(Goals.readLocal(storage, null).yearlyGoals["2026"].motto, "손님");
Goals.clearLocal(storage, "uid-a");
assert.deepEqual(Goals.readLocal(storage, "uid-a").yearlyGoals, {});
assert.equal(Goals.readLocal(storage, null).yearlyGoals["2026"].motto, "손님");

const offline = memoryStorage();
const saved = Goals.addItem(Goals.applyMotto({}, "2026", "오프라인", 11), "2026", "저장", 11, "off1");
Goals.writeLocal(offline, "uid-b", { yearlyGoals: saved, yearlyGoalsSavedAt: 11 });
const loaded = Goals.readLocal(offline, "uid-b");
assert.equal(loaded.yearlyGoals["2026"].motto, "오프라인");
assert.equal(loaded.yearlyGoals["2026"].items[0].text, "저장");
assert.equal(loaded.yearlyGoalsSavedAt, 11);
const cleared = Goals.removeItem(loaded.yearlyGoals, "2026", "off1", 12);
const emptied = Goals.applyMotto(cleared, "2026", "", 12);
Goals.writeLocal(offline, "uid-b", { yearlyGoals: emptied, yearlyGoalsSavedAt: 12 });
assert.equal(Goals.readLocal(offline, "uid-b").yearlyGoals["2026"], undefined);

const patch = Goals.userPatch("yearlyGoals", {
  yearlyGoals: {
    "2026": { motto: "목표", items: [{ id: "p1", text: "읽기", done: false, updatedAt: 4 }], updatedAt: 4 },
    bad: { motto: "x", items: [], updatedAt: 1 }
  },
  yearlyGoalsSavedAt: 60,
  journal: [{ qt: "묵상" }]
});
assert.deepEqual(Object.keys(patch).sort(), ["yearlyGoals", "yearlyGoalsSavedAt"]);
assert.deepEqual(patch.yearlyGoals, {
  "2026": { motto: "목표", items: [{ id: "p1", text: "읽기", done: false, updatedAt: 4 }], updatedAt: 4 }
});
assert.equal(patch.yearlyGoalsSavedAt, 60);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="yearly-goals\.js"><\/script>/);
assert.match(html, /1년 목표/);
assert.match(html, /올해의 방향 · 다짐/);
assert.match(html, /완료 \$\{prog\.done\} \/ \$\{prog\.total\}/);
assert.match(html, /escapeHtml\(item\.text\)/);
assert.match(html, /escapeHtml\(entry\.motto\)/);
assert.match(html, /yearlyGoals/);
assert.match(html, /yearlyGoalsSavedAt/);
assert.match(html, /YearlyGoals\.addItem/);
assert.match(html, /YearlyGoals\.writeLocal/);
assert.match(html, /YearlyGoals\.pick/);
assert.match(html, /id="yearlyGoalsCard"/);
assert.match(html, /id="ygPrevYear"/);
assert.match(html, /id="ygNextYear"/);
assert.match(html, /id="ygMotto" rows="4"/);
assert.match(html, /\.yg-motto textarea\{[\s\S]*?min-height:calc\(1\.6em \* 4 \+ 18px \+ 2px\)/);
assert.match(html, /\.yg-motto textarea\{[\s\S]*?resize:vertical/);
assert.match(html, /\.yg-motto textarea\{[\s\S]*?overflow-y:auto/);
assert.match(html, /function fitYearlyMottoArea\(/);
assert.match(html, /line \* 8 \+ pad \+ border/);
const mottoFn = html.match(/function commitYearlyMotto\(\)\{[\s\S]*?\n\}/);
assert.ok(mottoFn, "commitYearlyMotto should stay in index.html");
assert.match(mottoFn[0], /saveYearlyGoals\(\)/);
assert.doesNotMatch(mottoFn[0], /renderAll\(/);
assert.match(html, /bindImeSafeEnter\(addInput, addGoal\)/);
assert.match(html, /keepFocusOnPress\(addBtn\)/);
assert.match(html, /capturePanelDrafts\(/);
assert.match(html, /restorePanelDrafts\(/);
assert.match(html, /PANEL_DRAFT_IDS/);
assert.match(html, /isComposing \|\| e\.keyCode===229/);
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
assert.match(sw, /\.\/yearly-goals\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v24/);
assert.doesNotMatch(html, /innerHTML\s*=\s*[^;\n]*yearlyGoals\[/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다/);

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "yearly goals page check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-yg-chrome-"));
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

  async function openHome() {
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
      ui.tab = "home";
      renderAll();
      const year = document.getElementById("ygYearLabel");
      return {
        hasCard: !!document.getElementById("yearlyGoalsCard"),
        year: year ? year.textContent : "",
        progress: document.getElementById("ygProgress") ? document.getElementById("ygProgress").innerText : "",
        currentYear: new Date().getFullYear()
      };
    })()`);
  }

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });

  const opened = await openHome();
  assert.equal(opened.hasCard, true);
  assert.equal(opened.year, opened.currentYear + "년");
  assert.match(opened.progress, /완료 0 \/ 0/);

  const mottoBox = await evaluate(`(() => {
    const ta = document.getElementById("ygMotto");
    const cs = getComputedStyle(ta);
    const line = parseFloat(cs.lineHeight);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    return {
      rows: ta.rows,
      height: ta.getBoundingClientRect().height,
      fourLines: line * 4 + pad + border,
      twoLines: line * 2 + pad + border,
      resize: cs.resize,
      overflowY: cs.overflowY
    };
  })()`);
  assert.equal(mottoBox.rows, 4);
  assert.ok(mottoBox.height + 1 >= mottoBox.fourLines, "motto textarea should show about 4 lines by default");
  assert.ok(mottoBox.height > mottoBox.twoLines + 20, "motto textarea should be taller than the old ~2 line box");
  assert.equal(mottoBox.resize, "vertical");
  assert.match(mottoBox.overflowY, /auto|scroll/);

  const afterMotto = await evaluate(`(() => {
    const ta = document.getElementById("ygMotto");
    ta.value = "말씀과 기도로 하루를 여는 한 해";
    ta.dispatchEvent(new Event("input"));
    ta.dispatchEvent(new Event("blur"));
    return YearlyGoals.entryFor(state.yearlyGoals, String(ui.goalYear)).motto;
  })()`);
  assert.equal(afterMotto, "말씀과 기도로 하루를 여는 한 해");

  await evaluate(`(() => {
    document.getElementById("ygNewItem").value = "성경 1독";
    document.getElementById("ygAddItem").click();
    return true;
  })()`);
  await evaluate(`(() => {
    document.getElementById("ygNewItem").value = ${JSON.stringify(xss)};
    document.getElementById("ygAddItem").click();
    return true;
  })()`);

  const listed = await evaluate(`(() => {
    const card = document.getElementById("yearlyGoalsCard");
    return {
      progress: document.getElementById("ygProgress").innerText,
      html: card.innerHTML,
      texts: [...card.querySelectorAll(".yg-text")].map((el) => el.textContent),
      scripts: card.querySelectorAll("script").length,
      imgs: card.querySelectorAll("img").length
    };
  })()`);
  assert.match(listed.progress, /완료 0 \/ 2/);
  assert.deepEqual(listed.texts, ["성경 1독", xss]);
  assert.equal(listed.scripts, 0);
  assert.equal(listed.imgs, 0);
  assert.match(listed.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(listed.html.includes("<script>alert(1)</script>"), false);

  await evaluate(`document.querySelector("[data-yg-toggle]").click()`);
  const checkedUi = await evaluate(`document.getElementById("ygProgress").innerText`);
  assert.match(checkedUi, /완료 1 \/ 2/);

  await evaluate(`document.querySelector("[data-yg-edit]").click()`);
  await evaluate(`(() => {
    const input = document.getElementById("ygEditInput");
    input.value = "성경 1독 완주";
    input.dispatchEvent(new Event("blur"));
    return true;
  })()`);
  const edited = await evaluate(`[...document.querySelectorAll(".yg-text")].map((el) => el.textContent)`);
  assert.equal(edited[0], "성경 1독 완주");

  await evaluate(`document.getElementById("ygNextYear").click()`);
  const nextYear = await evaluate(`(() => ({
    year: document.getElementById("ygYearLabel").textContent,
    progress: document.getElementById("ygProgress").innerText,
    motto: document.getElementById("ygMotto").value,
    thisYearBtn: !!document.getElementById("ygThisYear")
  }))()`);
  assert.equal(nextYear.year, (opened.currentYear + 1) + "년");
  assert.match(nextYear.progress, /완료 0 \/ 0/);
  assert.equal(nextYear.motto, "");
  assert.equal(nextYear.thisYearBtn, true);

  await evaluate(`(() => {
    document.getElementById("ygNewItem").value = "내년 첫 목표";
    document.getElementById("ygAddItem").click();
    return true;
  })()`);
  await evaluate(`document.getElementById("ygThisYear").click()`);
  const back = await evaluate(`(() => ({
    year: document.getElementById("ygYearLabel").textContent,
    progress: document.getElementById("ygProgress").innerText,
    texts: [...document.querySelectorAll(".yg-text")].map((el) => el.textContent),
    motto: document.getElementById("ygMotto").value
  }))()`);
  assert.equal(back.year, opened.currentYear + "년");
  assert.match(back.progress, /완료 1 \/ 2/);
  assert.deepEqual(back.texts, ["성경 1독 완주", xss]);
  assert.equal(back.motto, "말씀과 기도로 하루를 여는 한 해");

  await evaluate(`document.querySelectorAll("[data-yg-del]")[1].click()`);
  const deleted = await evaluate(`(() => ({
    progress: document.getElementById("ygProgress").innerText,
    texts: [...document.querySelectorAll(".yg-text")].map((el) => el.textContent)
  }))()`);
  assert.match(deleted.progress, /완료 1 \/ 1/);
  assert.deepEqual(deleted.texts, ["성경 1독 완주"]);

  const stored = await evaluate(`YearlyGoals.readLocal(localStorage, null)`);
  assert.equal(stored.yearlyGoals[String(opened.currentYear)].motto, "말씀과 기도로 하루를 여는 한 해");
  assert.equal(stored.yearlyGoals[String(opened.currentYear)].items[0].text, "성경 1독 완주");
  assert.equal(stored.yearlyGoals[String(opened.currentYear)].items[0].done, true);
  assert.equal(stored.yearlyGoals[String(opened.currentYear + 1)].items[0].text, "내년 첫 목표");

  await evaluate(`(() => {
    const el = document.getElementById("yearlyGoalsCard");
    if (el) el.scrollIntoView({ block: "start" });
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "yearly-goals-home.png");

  const reopened = await openHome();
  assert.equal(reopened.hasCard, true);
  const restored = await evaluate(`(() => ({
    year: document.getElementById("ygYearLabel").textContent,
    progress: document.getElementById("ygProgress").innerText,
    texts: [...document.querySelectorAll(".yg-text")].map((el) => el.textContent),
    motto: document.getElementById("ygMotto").value
  }))()`);
  assert.equal(restored.year, opened.currentYear + "년");
  assert.match(restored.progress, /완료 1 \/ 1/);
  assert.deepEqual(restored.texts, ["성경 1독 완주"]);
  assert.equal(restored.motto, "말씀과 기도로 하루를 여는 한 해");

  await evaluate(`document.getElementById("ygNextYear").click()`);
  const nextRestored = await evaluate(`[...document.querySelectorAll(".yg-text")].map((el) => el.textContent)`);
  assert.deepEqual(nextRestored, ["내년 첫 목표"]);

  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false
  });
  await evaluate(`document.getElementById("ygThisYear").click()`);
  const desktopMotto = await evaluate(`(() => {
    const ta = document.getElementById("ygMotto");
    const cs = getComputedStyle(ta);
    const line = parseFloat(cs.lineHeight);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    return {
      height: ta.getBoundingClientRect().height,
      fourLines: line * 4 + pad + border
    };
  })()`);
  assert.ok(desktopMotto.height + 1 >= desktopMotto.fourLines, "desktop motto textarea should also show about 4 lines");
  await evaluate(`(() => {
    const el = document.getElementById("yearlyGoalsCard");
    if (el) el.scrollIntoView({ block: "start" });
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "yearly-goals-desktop.png");

  const draftKept = await evaluate(`(() => {
    const input = document.getElementById("ygNewItem");
    const motto = document.getElementById("ygMotto");
    input.value = "다시 그려도 남아야 하는 목표";
    motto.value = "2027 Preach the Word.\\n기도와 말씀";
    input.focus();
    renderAll();
    return {
      input: document.getElementById("ygNewItem").value,
      motto: document.getElementById("ygMotto").value,
      focused: document.activeElement && document.activeElement.id
    };
  })()`);
  assert.equal(draftKept.input, "다시 그려도 남아야 하는 목표");
  assert.equal(draftKept.motto, "2027 Preach the Word.\n기도와 말씀");
  assert.equal(draftKept.focused, "ygNewItem");

  await evaluate(`document.getElementById("ygAddItem").click()`);
  await delay(20);
  const afterDraftAdd = await evaluate(`(() => ({
    texts: [...document.querySelectorAll(".yg-text")].map((el) => el.textContent),
    input: document.getElementById("ygNewItem").value,
    motto: YearlyGoals.entryFor(state.yearlyGoals, String(ui.goalYear)).motto
  }))()`);
  assert.equal(afterDraftAdd.texts.includes("다시 그려도 남아야 하는 목표"), true);
  assert.equal(afterDraftAdd.input, "");
  assert.equal(afterDraftAdd.motto, "2027 Preach the Word.\n기도와 말씀");

  const afterBlurAdd = await evaluate(`(() => {
    const motto = document.getElementById("ygMotto");
    const input = document.getElementById("ygNewItem");
    motto.focus();
    motto.dispatchEvent(new Event("blur"));
    input.value = "블러 뒤에도 추가되는 목표";
    input.focus();
    input.dispatchEvent(new Event("blur"));
    document.getElementById("ygAddItem").click();
    return [...document.querySelectorAll(".yg-text")].map((el) => el.textContent);
  })()`);
  assert.equal(afterBlurAdd.includes("블러 뒤에도 추가되는 목표"), true);

  const stashAdd = await evaluate(`(() => {
    const input = document.getElementById("ygNewItem");
    const btn = document.getElementById("ygAddItem");
    input.value = "조합이 지워져도 남는 목표";
    btn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    input.value = "";
    btn.click();
    return [...document.querySelectorAll(".yg-text")].map((el) => el.textContent);
  })()`);
  assert.equal(stashAdd.includes("조합이 지워져도 남는 목표"), true);

  const ime = await evaluate(`(() => {
    const input = document.getElementById("ygNewItem");
    input.focus();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.value = "저녁 기도";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true, keyCode: 229 }));
    const mid = [...document.querySelectorAll(".yg-text")].map((el) => el.textContent);
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "저녁 기도" }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return {
      midHas: mid.includes("저녁 기도"),
      texts: [...document.querySelectorAll(".yg-text")].map((el) => el.textContent)
    };
  })()`);
  assert.equal(ime.midHas, false);
  assert.equal(ime.texts.filter((text) => text === "저녁 기도").length, 1);

  const grown = await evaluate(`(() => {
    const ta = document.getElementById("ygMotto");
    const cs = getComputedStyle(ta);
    const line = parseFloat(cs.lineHeight);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const four = line * 4 + pad + border;
    const eight = line * 8 + pad + border;
    ta.value = ["한 줄", "두 줄", "세 줄", "네 줄", "다섯 줄", "여섯 줄"].join("\\n");
    ta.dispatchEvent(new Event("input"));
    const six = ta.getBoundingClientRect().height;
    ta.value = ["1","2","3","4","5","6","7","8","9","10"].join("\\n");
    ta.dispatchEvent(new Event("input"));
    return {
      six,
      ten: ta.getBoundingClientRect().height,
      four,
      eight,
      overflowY: getComputedStyle(ta).overflowY,
      scrollable: ta.scrollHeight > ta.clientHeight + 1
    };
  })()`);
  assert.ok(grown.six > grown.four + 8, "motto textarea should grow past 4 lines when the text is longer");
  assert.ok(grown.ten <= grown.eight + 2, "motto textarea should stop growing around 8 lines");
  assert.equal(grown.scrollable, true);
  assert.match(grown.overflowY, /auto|scroll/);

  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await evaluate(`(() => {
    const ta = document.getElementById("ygMotto");
    ta.value = "말씀과 기도로 하루를 여는 한 해\\n가족과 이웃을 사랑으로 섬기며\\n맡은 일을 성실히 감당하고\\n작은 순종을 기쁘게 이어 가겠습니다";
    ta.dispatchEvent(new Event("input"));
    const el = document.getElementById("yearlyGoalsCard");
    if (el) el.scrollIntoView({ block: "start" });
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "yearly_goals_motto_mobile_390.png");

  const yearNow = await evaluate(`document.getElementById("ygYearLabel").textContent`);
  assert.equal(yearNow, new Date().getFullYear() + "년");

  const noisy = errors.filter((line) => !/firebase|Failed to load resource|net::ERR_/i.test(line));
  assert.deepEqual(noisy, [], "console errors:\n" + noisy.join("\n"));
  console.log("verify-yearly-goals: ok");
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
