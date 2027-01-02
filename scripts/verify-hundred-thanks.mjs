/**
 * 100감사: add/edit/delete, duplicate guard, round completion, localStorage,
 * Firestore patch shape, HTML escaping, and the prayer-tab send sheet.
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
const Thanks = require(path.join(root, "hundred-thanks.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "hundred-thanks.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Thanks.STORAGE_KEY, "lp_hundred_thanks");
assert.equal(Thanks.GUEST_ID, "guest");
assert.equal(Thanks.ROUND_SIZE, 100);
assert.equal(Thanks.MAX_ITEM, 300);
assert.equal(Thanks.MAX_CATEGORIES, 10);
assert.deepEqual(Thanks.DEFAULT_CATEGORY_NAMES, ["가정", "건강", "신앙", "교회", "일·사업", "관계", "자연", "물질·공급", "배움", "기타"]);
assert.equal(Thanks.emptyData().categories.length, 10);

assert.deepEqual(Thanks.splitLines("첫째\n\n둘째\n첫째"), ["첫째", "둘째"]);
assert.equal(Thanks.sourceLabel("prayer"), "기도제목");
assert.equal(Thanks.sourceLabel("gratitude"), "감사 목록");
assert.equal(Thanks.sourceLabel("direct"), "직접");

const xss = "<script>alert(1)</script>";
let pack = Thanks.emptyData();
let added = Thanks.addItem(pack, { text: "  햇살  ", source: "direct", date: "2027-01-02" }, 1000, "ht-a");
assert.equal(added.status, "ok");
pack = added.data;
assert.equal(Thanks.progress(pack).count, 1);
assert.equal(Thanks.currentRound(pack).items[0].text, "햇살");

added = Thanks.addItem(pack, { text: xss, source: "prayer", sourceId: "p1", sourceTitle: "가족", date: "2027-01-02" }, 1100);
assert.equal(added.status, "ok");
pack = added.data;
assert.equal(Thanks.currentRound(pack).items[1].text, xss);
assert.equal(JSON.stringify(pack).includes("alert(1)"), true);

const dup = Thanks.addItem(pack, { text: "햇살", source: "direct" }, 1200);
assert.equal(dup.status, "duplicate");
assert.equal(Thanks.progress(dup.data).count, 2);

const empty = Thanks.addItem(pack, { text: "   " }, 1300);
assert.equal(empty.status, "empty");

const edited = Thanks.updateItem(pack, pack.rounds[0].items[0].id, "아침 햇살", 1400);
assert.equal(edited.status, "ok");
pack = edited.data;
assert.equal(Thanks.currentRound(pack).items[0].text, "아침 햇살");

const clash = Thanks.updateItem(pack, pack.rounds[0].items[0].id, xss, 1500);
assert.equal(clash.status, "duplicate");

pack = Thanks.removeItem(pack, pack.rounds[0].items[1].id, 1600);
assert.equal(Thanks.progress(pack).count, 1);

const long = "가".repeat(301);
pack = Thanks.addItem(Thanks.emptyData(), { text: long, date: "2027-01-02" }, 1700).data;
assert.equal(Thanks.currentRound(pack).items[0].text.length, 300);

let full = Thanks.emptyData();
for (let i = 0; i < 100; i++) {
  const row = Thanks.addItem(full, { text: "감사 " + i, date: "2027-01-02" }, 2000 + i);
  assert.equal(row.status, "ok");
  full = row.data;
}
assert.equal(Thanks.progress(full).complete, true);
assert.equal(Thanks.progress(full).count, 100);
const overflow = Thanks.addItem(full, { text: "백한 번째", date: "2027-01-03" }, 3000);
assert.equal(overflow.status, "full");
assert.equal(Thanks.progress(overflow.data).count, 100);
assert.equal(Thanks.currentRound(overflow.data).items.some((item) => item.text === "백한 번째"), false);

const next = Thanks.startNextRound(full, 3100);
assert.equal(next.status, "ok");
assert.equal(next.n, 2);
assert.equal(next.data.rounds.length, 2);
assert.equal(next.data.rounds[0].items.length, 100);
assert.equal(next.data.rounds[0].completedAt > 0, true);
assert.equal(Thanks.progress(next.data).count, 0);
assert.equal(Thanks.progress(next.data, 1).complete, true);

const early = Thanks.startNextRound(Thanks.emptyData(), 3200);
assert.equal(early.status, "incomplete");

const batch = Thanks.addItems(Thanks.emptyData(), [
  { text: "하나", date: "2027-01-02" },
  { text: "하나", date: "2027-01-02" },
  { text: "둘", date: "2027-01-02" }
], 3300);
assert.equal(batch.added.length, 2);
assert.equal(batch.duplicates.length, 1);

const booklet = Thanks.bookletItems(full, (date) => date === "2027-01-02");
assert.equal(booklet.length, 100);
assert.equal(booklet[0].number, 1);
assert.equal(booklet[99].number, 100);

assert.deepEqual(Thanks.normalize({
  rounds: [{ n: 1, items: [{ id: "ok", text: " 남김 ", date: "2027-01-02", source: "direct" }, { id: "bad id", text: "버림" }] }],
  current: 1
}).rounds[0].items.map((item) => item.text), ["남김"]);

const legacy = Thanks.normalize({
  rounds: [{ n: 1, items: [
    { id: "old-a", text: "옛 첫째", date: "2027-01-02", source: "direct" },
    { id: "old-b", text: "옛 둘째", date: "2027-01-02", source: "direct" }
  ] }],
  current: 1
});
assert.equal(legacy.categories.length, 10);
assert.equal(legacy.categories[0].name, "가정");
assert.equal(legacy.rounds[0].items[0].categoryId, "");
assert.equal(legacy.rounds[0].items[0].order, 1);
assert.equal(legacy.rounds[0].items[1].order, 2);
assert.deepEqual(legacy.rounds[0].items.map((item) => item.text), ["옛 첫째", "옛 둘째"]);

let ordered = Thanks.emptyData();
ordered = Thanks.addItem(ordered, { text: "하나", date: "2027-01-02", categoryId: "c1" }, 4000).data;
ordered = Thanks.addItem(ordered, { text: "둘", date: "2027-01-02", categoryId: "c2" }, 4001).data;
ordered = Thanks.addItem(ordered, { text: "셋", date: "2027-01-02" }, 4002).data;
assert.deepEqual(Thanks.currentRound(ordered).items.map((item) => item.text), ["하나", "둘", "셋"]);
const moved = Thanks.moveItem(ordered, Thanks.currentRound(ordered).items[2].id, -1, 4003);
assert.equal(moved.status, "ok");
ordered = moved.data;
assert.deepEqual(Thanks.currentRound(ordered).items.map((item) => item.text), ["하나", "셋", "둘"]);
assert.deepEqual(Thanks.currentRound(ordered).items.map((item) => item.order), [1, 2, 3]);
const edge = Thanks.moveItem(ordered, Thanks.currentRound(ordered).items[0].id, -1, 4004);
assert.equal(edge.status, "edge");
const jumped = Thanks.moveItemTo(ordered, Thanks.currentRound(ordered).items[2].id, 0, 4006);
assert.equal(jumped.status, "ok");
assert.deepEqual(Thanks.currentRound(jumped.data).items.map((item) => item.text), ["둘", "하나", "셋"]);
ordered = jumped.data;
ordered = Thanks.moveItemTo(ordered, Thanks.currentRound(ordered).items[0].id, 2, 4007).data;
assert.deepEqual(Thanks.currentRound(ordered).items.map((item) => item.text), ["하나", "셋", "둘"]);
assert.deepEqual(Thanks.bookletItems(ordered).map((item) => item.text), ["하나", "셋", "둘"]);
assert.equal(Thanks.bookletItems(ordered)[0].category, "가정");
assert.equal(Thanks.bookletItems(ordered)[1].category, "");
assert.equal(Thanks.categoryCounts(ordered).c1, 1);
assert.equal(Thanks.categoryCounts(ordered).none, 1);

const recategorized = Thanks.updateItem(ordered, Thanks.currentRound(ordered).items[1].id, "셋", 4005, { categoryId: "c3" });
assert.equal(recategorized.status, "ok");
ordered = recategorized.data;
assert.equal(Thanks.currentRound(ordered).items[1].categoryId, "c3");

let cats = Thanks.emptyData();
for (let i = 0; i < 10; i++) {
  const removed = Thanks.removeCategory(cats, cats.categories[0].id, 4100 + i);
  assert.equal(removed.status, "ok");
  cats = removed.data;
}
assert.equal(cats.categories.length, 0);
const eleventh = Thanks.addCategory(cats, "새영역", 4200);
assert.equal(eleventh.status, "ok");
cats = eleventh.data;
assert.equal(cats.categories[0].name, "새영역");
const renamed = Thanks.renameCategory(cats, cats.categories[0].id, "바꾼영역", 4201);
assert.equal(renamed.status, "ok");
cats = renamed.data;
assert.equal(cats.categories[0].name, "바꾼영역");
let xssCats = Thanks.removeCategory(Thanks.emptyData(), "c10", 4202).data;
const xssCat = Thanks.addCategory(xssCats, "<b>가정</b>", 4203);
assert.equal(xssCat.status, "ok");
assert.equal(xssCat.category.name, "<b>가정</b>");
let fullCats = Thanks.emptyData();
const blocked = Thanks.addCategory(fullCats, "열한번째", 4204);
assert.equal(blocked.status, "limit");
fullCats = Thanks.addItem(fullCats, { text: "가정 감사", date: "2027-01-02", categoryId: "c1" }, 4205).data;
const dropped = Thanks.removeCategory(fullCats, "c1", 4206);
assert.equal(dropped.status, "ok");
assert.equal(dropped.cleared, 1);
assert.equal(Thanks.currentRound(dropped.data).items[0].categoryId, "");
assert.equal(dropped.data.categories.some((cat) => cat.id === "c1"), false);

const orderedByField = Thanks.normalize({
  categories: [{ id: "c1", name: "가정" }],
  rounds: [{ n: 1, items: [
    { id: "b", text: "둘째", date: "2027-01-02", source: "direct", order: 2, categoryId: "c1" },
    { id: "a", text: "첫째", date: "2027-01-02", source: "direct", order: 1, categoryId: "gone" }
  ] }],
  current: 1
});
assert.deepEqual(orderedByField.rounds[0].items.map((item) => item.text), ["첫째", "둘째"]);
assert.equal(orderedByField.rounds[0].items[0].categoryId, "");
assert.equal(orderedByField.rounds[0].items[1].categoryId, "c1");

const newerLocal = Thanks.pick(
  { rounds: [{ n: 1, items: [{ id: "r1", text: "클라우드", date: "2027-01-01", source: "direct" }] }], current: 1 },
  10,
  { rounds: [{ n: 1, items: [{ id: "l1", text: "기기", date: "2027-01-02", source: "direct" }] }], current: 1 },
  20,
  9999
);
assert.equal(newerLocal.upload, true);
assert.equal(newerLocal.data.rounds[0].items[0].text, "기기");

const newerRemote = Thanks.pick(
  { rounds: [{ n: 1, items: [{ id: "r1", text: "클라우드", date: "2027-01-01", source: "direct" }] }], current: 1 },
  50,
  { rounds: [{ n: 1, items: [{ id: "l1", text: "기기", date: "2027-01-02", source: "direct" }] }], current: 1 },
  10,
  9999
);
assert.equal(newerRemote.upload, false);
assert.equal(newerRemote.data.rounds[0].items[0].text, "클라우드");

function memoryStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

const storage = memoryStorage();
Thanks.writeLocal(storage, null, {
  hundredThanks: Thanks.addItem(Thanks.emptyData(), { text: "손님", date: "2027-01-02" }, 7).data,
  hundredThanksSavedAt: 7
});
assert.equal(Thanks.readLocal(storage, null).hundredThanks.rounds[0].items[0].text, "손님");
assert.equal(Thanks.readLocal(storage, "").hundredThanks.rounds[0].items[0].text, "손님");
assert.equal(Thanks.readLocal(storage, "uid-a").hundredThanks.rounds[0].items.length, 0);

Thanks.writeLocal(storage, "uid-a", {
  hundredThanks: Thanks.addItem(Thanks.emptyData(), { text: "가계", date: "2027-01-02" }, 8).data,
  hundredThanksSavedAt: 8
});
assert.equal(Thanks.readLocal(storage, "uid-a").hundredThanks.rounds[0].items[0].text, "가계");
assert.equal(Thanks.readLocal(storage, null).hundredThanks.rounds[0].items[0].text, "손님");
Thanks.clearLocal(storage, "uid-a");
assert.equal(Thanks.readLocal(storage, "uid-a").hundredThanks.rounds[0].items.length, 0);
assert.equal(Thanks.readLocal(storage, null).hundredThanks.rounds[0].items[0].text, "손님");

const patch = Thanks.userPatch("hundredThanks", {
  hundredThanks: Thanks.addItem(Thanks.emptyData(), { text: "목표", date: "2027-01-02" }, 4).data,
  hundredThanksSavedAt: 60,
  journal: [{ qt: "묵상" }]
});
assert.deepEqual(Object.keys(patch).sort(), ["hundredThanks", "hundredThanksSavedAt"]);
assert.equal(patch.hundredThanks.rounds[0].items[0].text, "목표");
assert.equal(patch.hundredThanksSavedAt, 60);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="hundred-thanks\.js"><\/script>/);
assert.match(html, /💯 100감사/);
assert.match(html, /100감사로 보내기/);
assert.match(html, /이미 100감사에 있어요/);
assert.match(html, /100감사에서 보기/);
assert.match(html, /htEsc\(item\.text\)/);
assert.match(html, /hundredThanks/);
assert.match(html, /hundredThanksSavedAt/);
assert.match(html, /HundredThanks\.addItem/);
assert.match(html, /bindImeSafeEnter\(addInput, addDirect\)/);
assert.match(html, /keepFocusOnPress\(addBtn\)/);
assert.match(html, /HundredThanks\.moveItemTo/);
assert.match(html, /data-ht-up/);
assert.match(html, /id="htCatManager"/);
assert.match(html, /id="htNewCat"/);
assert.match(html, /id="htPickCat"/);
assert.match(html, /htEsc\(cat\.name\)/);
assert.match(html, /bookletText\(item && item\.category\)/);
assert.match(html, /htCatNewName/);
assert.match(html, /bindImeSafeEnter\(catAddInput, addCategory\)/);
assert.match(html, /keepFocusOnPress\(catAddBtn\)/);
assert.match(html, /capturePanelDrafts\(/);
assert.match(html, /HundredThanks\.writeLocal/);
assert.match(html, /HundredThanks\.pick/);
assert.match(html, /id="hundredThanksSection"|hundredThanksSection/);
assert.match(html, /ebk_incHundredThanks/);
assert.match(html, /function hundredThanksEntryHTML/);
assert.match(html, /bookletText\(item && item\.text\)/);
assert.match(sw, /deungbul-cache-v44/);
assert.doesNotMatch(sw, /deungbul-cache-v43/);
assert.doesNotMatch(sw, /deungbul-cache-v42/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v39/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v36/);
assert.doesNotMatch(sw, /deungbul-cache-v33/);
assert.doesNotMatch(sw, /deungbul-cache-v35/);
assert.doesNotMatch(sw, /deungbul-cache-v34/);
assert.match(sw, /\.\/hundred-thanks\.js/);
assert.doesNotMatch(html, /innerHTML\s*=\s*[^;\n]*hundredThanks\[/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다/);

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "hundred thanks page check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-ht-chrome-"));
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

  async function openPrayer() {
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
      ui.tab = "prayer";
      ui.prayerPane = "hundred";
      renderAll();
      return {
        hasSection: !!document.getElementById("hundredThanksSection"),
        heading: document.querySelector("#hundredThanksSection .section-title") ? document.querySelector("#hundredThanksSection .section-title").textContent : "",
        progress: document.getElementById("htProgress") ? document.getElementById("htProgress").innerText : ""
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

  const opened = await openPrayer();
  assert.equal(opened.hasSection, true);
  assert.match(opened.heading, /100감사/);
  assert.match(opened.progress, /0 \/ 100/);

  await evaluate(`(() => {
    document.getElementById("htNewItem").value = "따뜻한 차 한 잔";
    document.getElementById("htAddItem").click();
    return true;
  })()`);
  await evaluate(`(() => {
    document.getElementById("htNewItem").value = ${JSON.stringify(xss)};
    document.getElementById("htAddItem").click();
    return true;
  })()`);

  const listed = await evaluate(`(() => {
    const card = document.getElementById("hundredThanksSection");
    return {
      progress: document.getElementById("htProgress").innerText,
      html: card.innerHTML,
      texts: [...card.querySelectorAll(".ht-text")].map((el) => el.textContent),
      scripts: card.querySelectorAll("script").length,
      fill: document.getElementById("htProgressFill") ? document.getElementById("htProgressFill").style.width : ""
    };
  })()`);
  assert.match(listed.progress, /2 \/ 100/);
  assert.deepEqual(listed.texts, ["따뜻한 차 한 잔", xss]);
  assert.equal(listed.scripts, 0);
  assert.match(listed.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(listed.html.includes("<script>alert(1)</script>"), false);
  assert.equal(listed.fill, "2%");

  await evaluate(`document.querySelector("[data-ht-edit]").click()`);
  await evaluate(`(() => {
    const input = document.getElementById("htEditInput");
    input.value = "따뜻한 차와 쉼";
    document.querySelector("[data-ht-save]").click();
    return true;
  })()`);
  const editedUi = await evaluate(`[...document.querySelectorAll(".ht-text")].map((el) => el.textContent)`);
  assert.equal(editedUi[0], "따뜻한 차와 쉼");

  await evaluate(`(() => {
    ui.prayerPane = "notes";
    state.prayers = [{
      id: "pray1",
      date: "2027-01-02",
      title: "가족의 건강",
      request: "",
      prayerText: "",
      status: "praying",
      answer: "",
      answeredDate: "",
      thanks: "함께한 저녁\\n아이의 웃음"
    }];
    state.gratitudes = [{ id: "gr1", date: "2027-01-02", content: "맑은 하늘" }];
    renderAll();
    return true;
  })()`);

  const sendButtons = await evaluate(`({
    prayer: !!document.querySelector("[data-ht-from-prayer='pray1']"),
    gratitude: !!document.querySelector("[data-ht-from-gratitude='gr1']")
  })`);
  assert.equal(sendButtons.prayer, true);
  assert.equal(sendButtons.gratitude, true);

  await delay(4300);
  await evaluate(`document.querySelector("[data-ht-from-prayer='pray1']").click()`);
  const sheet = await evaluate(`(() => {
    const box = document.getElementById("htPickSheet");
    return {
      open: !!box,
      lines: box ? [...box.querySelectorAll("span")].map((el) => el.textContent) : [],
      checked: box ? [...box.querySelectorAll("input")].every((el) => el.checked) : false
    };
  })()`);
  assert.equal(sheet.open, true);
  assert.deepEqual(sheet.lines, ["함께한 저녁", "아이의 웃음"]);
  assert.equal(sheet.checked, true);

  await evaluate(`(() => {
    const el = document.getElementById("htPickSheet");
    if (el) el.scrollIntoView({ block: "center" });
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "hundred-thanks-send-sheet.png");

  await evaluate(`document.getElementById("htPickSend").click()`);
  const afterSend = await evaluate(`HundredThanks.progress(state.hundredThanks).count`);
  assert.equal(afterSend, 4);

  await evaluate(`document.querySelector("[data-ht-from-gratitude='gr1']").click()`);
  const afterGratitude = await evaluate(`HundredThanks.currentRound(state.hundredThanks).items.map((item) => item.text)`);
  assert.equal(afterGratitude.includes("맑은 하늘"), true);

  await evaluate(`document.querySelector("[data-ht-from-gratitude='gr1']").click()`);
  const toastText = await evaluate(`document.getElementById("toast").innerText`);
  assert.match(toastText, /이미 100감사에 있어요/);
  assert.match(toastText, /100감사에서 보기/);

  await evaluate(`document.querySelector("#toast .toast-action-btn").click()`);
  const jumped = await evaluate(`({
    pane: ui.prayerPane,
    hasSection: !!document.getElementById("hundredThanksSection"),
    texts: [...document.querySelectorAll(".ht-text")].map((el) => el.textContent)
  })`);
  assert.equal(jumped.pane, "hundred");
  assert.equal(jumped.hasSection, true);
  assert.equal(jumped.texts.includes("함께한 저녁"), true);
  assert.equal(jumped.texts.includes("아이의 웃음"), true);
  assert.equal(jumped.texts.includes("맑은 하늘"), true);

  await delay(4300);
  await evaluate(`(() => {
    const el = document.getElementById("hundredThanksSection");
    if (!el) return false;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "hundred-thanks-section.png");

  await evaluate(`document.querySelectorAll("[data-ht-del]")[0].click()`);
  const deleted = await evaluate(`document.getElementById("htProgress").innerText`);
  assert.match(deleted, /4 \/ 100/);

  const stored = await evaluate(`HundredThanks.readLocal(localStorage, null)`);
  assert.equal(stored.hundredThanks.rounds[0].items.some((item) => item.text === "맑은 하늘"), true);

  const bookletHtml = await evaluate(`(() => {
    const items = HundredThanks.bookletItems(state.hundredThanks);
    return items.map((item) => hundredThanksEntryHTML(item)).join("");
  })()`);
  assert.match(bookletHtml, /1회차 1/);
  assert.doesNotMatch(bookletHtml, /\n\n\n/);
  assert.equal(bookletHtml.includes("<script>alert(1)</script>"), false);

  const htDraft = await evaluate(`(() => {
    const input = document.getElementById("htNewItem");
    input.value = "다시 그려도 남는 감사";
    input.focus();
    renderAll();
    return {
      input: document.getElementById("htNewItem").value,
      focused: document.activeElement && document.activeElement.id
    };
  })()`);
  assert.equal(htDraft.input, "다시 그려도 남는 감사");
  assert.equal(htDraft.focused, "htNewItem");
  await evaluate(`document.getElementById("htAddItem").click()`);
  await delay(20);
  const htAfter = await evaluate(`[...document.querySelectorAll(".ht-text")].map((el) => el.textContent)`);
  assert.equal(htAfter.includes("다시 그려도 남는 감사"), true);

  const htIme = await evaluate(`(() => {
    const input = document.getElementById("htNewItem");
    input.focus();
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    input.value = "저녁 노을";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true, keyCode: 229 }));
    const mid = [...document.querySelectorAll(".ht-text")].map((el) => el.textContent);
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "저녁 노을" }));
    return {
      midHas: mid.includes("저녁 노을"),
      texts: [...document.querySelectorAll(".ht-text")].map((el) => el.textContent)
    };
  })()`);
  assert.equal(htIme.midHas, false);
  assert.equal(htIme.texts.filter((text) => text === "저녁 노을").length, 1);

  await evaluate(`(() => {
    const input = document.getElementById("htNewItem");
    const cat = document.getElementById("htNewCat");
    input.value = "가족 식사";
    cat.value = "c1";
    document.getElementById("htAddItem").click();
    return true;
  })()`);
  await evaluate(`(() => {
    const input = document.getElementById("htNewItem");
    const cat = document.getElementById("htNewCat");
    input.value = "아침 운동";
    cat.value = "c2";
    document.getElementById("htAddItem").click();
    return true;
  })()`);

  const beforeMove = await evaluate(`[...document.querySelectorAll(".ht-text")].map((el) => el.textContent)`);
  const familyIdx = beforeMove.indexOf("가족 식사");
  assert.ok(familyIdx > 0);
  await evaluate(`document.querySelectorAll("[data-ht-up]")[${familyIdx}].click()`);
  const afterMove = await evaluate(`({
    texts: [...document.querySelectorAll(".ht-text")].map((el) => el.textContent),
    nums: [...document.querySelectorAll(".ht-num")].map((el) => el.textContent),
    chips: [...document.querySelectorAll(".ht-chip")].map((el) => el.textContent)
  })`);
  assert.equal(afterMove.texts[familyIdx - 1], "가족 식사");
  assert.deepEqual(afterMove.nums, afterMove.nums.map((_, i) => String(i + 1)));
  assert.equal(afterMove.chips.includes("가정"), true);

  await evaluate(`document.getElementById("htCatManageBtn").click()`);
  const manager = await evaluate(`(() => {
    const box = document.getElementById("htCatManager");
    return {
      open: !!box,
      names: box ? [...box.querySelectorAll(".ht-cat-name")].map((el) => el.textContent) : [],
      html: box ? box.innerHTML : ""
    };
  })()`);
  assert.equal(manager.open, true);
  assert.equal(manager.names[0], "가정");
  assert.equal(manager.names.length, 10);
  await delay(4300);
  await evaluate(`(() => {
    const toast = document.getElementById("toast");
    if (toast) toast.style.display = "none";
    const el = document.getElementById("htCatManageBtn") || document.getElementById("htCatManager");
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo(0, Math.max(0, top));
    }
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "hundred-thanks-category-manager.png");

  await evaluate(`document.querySelector("[data-ht-cat-edit='c1']").click()`);
  await evaluate(`(() => {
    const input = document.getElementById("htCatRename");
    input.value = "우리 가정";
    document.querySelector("[data-ht-cat-save='c1']").click();
    return true;
  })()`);
  const renamedUi = await evaluate(`HundredThanks.normalize(state.hundredThanks).categories[0].name`);
  assert.equal(renamedUi, "우리 가정");

  await evaluate(`document.getElementById("htCatManageBtn").click()`);
  await evaluate(`document.querySelector("[data-ht-filter='c2']").click()`);
  const filtered = await evaluate(`({
    texts: [...document.querySelectorAll(".ht-text")].map((el) => el.textContent),
    nums: [...document.querySelectorAll(".ht-num")].map((el) => el.textContent),
    active: document.querySelector("[data-ht-filter].active") ? document.querySelector("[data-ht-filter].active").textContent : ""
  })`);
  assert.deepEqual(filtered.texts, ["아침 운동"]);
  assert.match(filtered.active, /건강/);
  await evaluate(`document.querySelector("[data-ht-filter='all']").click()`);
  await evaluate(`(() => {
    const input = document.getElementById("htNewItem");
    const cat = document.getElementById("htNewCat");
    input.value = "아이와 산책";
    cat.value = "c1";
    document.getElementById("htAddItem").click();
    return true;
  })()`);
  await evaluate(`document.querySelector("[data-ht-filter='c1']").click()`);
  const familyBefore = await evaluate(`[...document.querySelectorAll(".ht-text")].map((el) => el.textContent)`);
  assert.deepEqual(familyBefore, ["가족 식사", "아이와 산책"]);
  await evaluate(`document.querySelectorAll("[data-ht-up]")[1].click()`);
  const familyAfter = await evaluate(`[...document.querySelectorAll(".ht-text")].map((el) => el.textContent)`);
  assert.deepEqual(familyAfter, ["아이와 산책", "가족 식사"]);
  await evaluate(`document.querySelector("[data-ht-filter='c1']").click()`);
  await delay(4300);
  await evaluate(`(() => {
    const toast = document.getElementById("toast");
    if (toast) toast.style.display = "none";
    const el = document.getElementById("htCatFilters") || document.getElementById("hundredThanksSection");
    if (!el) return false;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo(0, Math.max(0, top));
    return true;
  })()`);
  await delay(150);
  await saveShot(send, "hundred-thanks-reordered-filter.png");

  const bookletCat = await evaluate(`(() => {
    const items = HundredThanks.bookletItems(state.hundredThanks);
    return items.map((item) => hundredThanksEntryHTML(item)).join("");
  })()`);
  assert.match(bookletCat, /감사의 영역/);
  assert.match(bookletCat, /우리 가정/);
  assert.equal(bookletCat.includes("<b>가정</b>"), false);

  const storedOrder = await evaluate(`HundredThanks.currentRound(state.hundredThanks).items.map((item) => item.text)`);
  assert.equal(storedOrder[storedOrder.indexOf("가족 식사")] , "가족 식사");
  const localOrder = await evaluate(`HundredThanks.readLocal(localStorage, null).hundredThanks.rounds[0].items.map((item) => item.text)`);
  assert.deepEqual(localOrder, storedOrder);

  const noisy = errors.filter((line) => !/firebase|Failed to load resource|net::ERR_/i.test(line));
  assert.deepEqual(noisy, [], "console errors:\n" + noisy.join("\n"));
  console.log("verify-hundred-thanks: ok");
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
