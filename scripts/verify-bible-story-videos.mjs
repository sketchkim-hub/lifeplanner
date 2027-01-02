/**
 * 비전 영상 고정 목록: 15개 유효 ID, 묶음 순서, 지연 iframe, 이스케이프.
 *
 * Run: node scripts/verify-bible-story-videos.mjs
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

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Videos = require(path.join(root, "bible-story-videos.js"));

const EXPECTED = [
  { heading: "추천 · 도슨 트로트맨", category: "featured", videos: [
    { id: "VQ_dVYTjLb0", title: "Born to Reproduce - Early History of The Navigators", channel: "The Navigators", duration: "5:15", lang: "en", koreanAudio: true },
    { id: "cqW_TjjddFU", title: "한 영혼 살리는 비전 / 도슨 트로트맨", channel: "lnck", duration: "4:59", lang: "ko" },
    { id: "AzQXZ4YOzRU", title: "Born to Reproduce | Dawson Trotman", channel: "The Navigators", duration: "48:22", lang: "en", koreanAudio: true },
    { id: "-NyCzlF2nY0", title: "The Need of the Hour | Dawson Trotman", channel: "The Navigators", duration: "53:53", lang: "en", koreanAudio: true }
  ]},
  { heading: "네비게이토 비전·훈련", category: "navigators", videos: [
    { id: "u59vUOR74UI", title: "The Wheel Illustration", channel: "The Navigators", duration: "2:43", lang: "en" },
    { id: "gPvpEnHHeEA", title: "The Bridge to Life Illustration", channel: "The Navigators", duration: "2:55", lang: "en" },
    { id: "2m10fUWF-B8", title: "The Prayer Hand Illustration", channel: "The Navigators", duration: "3:06", lang: "en" },
    { id: "3B3GXMi4wZw", title: "The Word Hand Illustration", channel: "The Navigators", duration: "3:26", lang: "en" },
    { id: "LBkmZ8JXp10", title: "Casting the Vision of Discipleship | Harvest Episode 01", channel: "The Navigators", duration: "7:37", lang: "en", koreanAudio: true },
    { id: "Nt2UheYv02o", title: "2:7 Series - A Proven Tool for Making Disciples", channel: "NavPress", duration: "4:34", lang: "en" }
  ]},
  { heading: "세계비전 훈련", category: "world", videos: [
    { id: "jSXkTFkLP2c", title: "Navigators | World Missions", channel: "The Navigators", duration: "2:05", lang: "en" },
    { id: "igSmmd01z4g", title: "To the Ends of the Earth (The Archer Illustration) | Harvest Episode 02", channel: "The Navigators", duration: "5:45", lang: "en" },
    { id: "uMJdMT7aD0Y", title: "네비게이토 242구절 - 8. 세계비전", channel: "knowdobeㅡ말씀과 기도", duration: "6:01", lang: "ko" },
    { id: "1BDXGVNS6W0", title: "역사가 증명합니다! 선교하시는 하나님을!", channel: "퍼스펙티브스 PERSPECTIVES", duration: "1:35", lang: "ko" },
    { id: "SOmmws_Lj7s", title: "선교를 향한 하나님의 시대적 부르심 | KMS 카이로스선교학교", channel: "Kairos TV", duration: "3:09", lang: "ko" }
  ]}
];

const checked = spawnSync(process.execPath, ["--check", path.join(root, "bible-story-videos.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Videos.VIDEO_ID_RE.source, "^[A-Za-z0-9_-]{11}$");
assert.equal(Videos.isValidId("VQ_dVYTjLb0"), true);
assert.equal(Videos.isValidId("-NyCzlF2nY0"), true);
assert.equal(Videos.isValidId("short"), false);
assert.equal(Videos.isValidId("VQ_dVYTjLb0!"), false);
assert.equal(Videos.isValidId("<script>xx"), false);
assert.equal(Videos.thumbnailUrl("-NyCzlF2nY0"), "https://i.ytimg.com/vi/-NyCzlF2nY0/hqdefault.jpg");
assert.equal(Videos.embedUrl("-NyCzlF2nY0", true), "https://www.youtube-nocookie.com/embed/-NyCzlF2nY0?autoplay=1");
assert.equal(Videos.watchUrl("-NyCzlF2nY0"), "https://www.youtube.com/watch?v=-NyCzlF2nY0");
assert.equal(Videos.embedUrl("bad id!!!!"), "");

const groups = Videos.grouped();
assert.equal(groups.length, 3);
assert.deepEqual(groups.map((g) => g.heading), EXPECTED.map((g) => g.heading));
assert.deepEqual(Videos.SECTIONS.map((s) => s.heading), EXPECTED.map((g) => g.heading));

const all = Videos.videos();
assert.equal(all.length, 15, "expected 15 curated videos");
const ids = all.map((v) => v.id);
assert.equal(new Set(ids).size, 15, "video IDs must be unique");
assert.equal(ids.includes("GAKyLSjkI8s"), false, "older Word Hand upload must stay out");
for (const removed of ["6hDd74K4Hxs", "Jgfi8sVBNmM", "xHqIY0L5Sfw"]) {
  assert.equal(ids.includes(removed), false, "removed video must stay out: " + removed);
  assert.equal(Videos.findVideo(removed), null);
}
for (const video of all) {
  assert.equal(Videos.isValidId(video.id), true, "invalid id " + video.id);
  for (const field of ["id", "title", "channel", "category", "lang", "duration"]) {
    assert.equal(typeof video[field], "string", video.id + " " + field + " must be a string");
    assert.ok(video[field].trim(), video.id + " " + field + " must be non-empty");
  }
}

for (let i = 0; i < EXPECTED.length; i++) {
  assert.equal(groups[i].videos.length, EXPECTED[i].videos.length, EXPECTED[i].heading);
  for (let j = 0; j < EXPECTED[i].videos.length; j++) {
    const got = groups[i].videos[j];
    const want = EXPECTED[i].videos[j];
    assert.equal(got.id, want.id);
    assert.equal(got.title, want.title);
    assert.equal(got.channel, want.channel);
    assert.equal(got.duration, want.duration);
    assert.equal(got.lang, want.lang);
    assert.equal(got.category, EXPECTED[i].category);
    assert.equal(!!got.koreanAudio, !!want.koreanAudio);
  }
}

assert.deepEqual(Videos.langBadges(Videos.findVideo("VQ_dVYTjLb0")), ["영어", "한국어 오디오 트랙"]);
assert.deepEqual(Videos.langBadges(Videos.findVideo("u59vUOR74UI")), ["영어"]);
assert.deepEqual(Videos.langBadges(Videos.findVideo("gPvpEnHHeEA")), ["영어"]);
assert.deepEqual(Videos.langBadges(Videos.findVideo("2m10fUWF-B8")), ["영어"]);
assert.deepEqual(Videos.langBadges(Videos.findVideo("3B3GXMi4wZw")), ["영어"]);
assert.equal(Videos.findVideo("gPvpEnHHeEA").koreanAudio, false);
assert.equal(Videos.findVideo("2m10fUWF-B8").koreanAudio, false);
assert.equal(Videos.findVideo("3B3GXMi4wZw").koreanAudio, false);
assert.equal(Videos.findVideo("3B3GXMi4wZw").title, "The Word Hand Illustration");
assert.deepEqual(Videos.langBadges(Videos.findVideo("cqW_TjjddFU")), []);
assert.equal(Videos.COPYRIGHT_NOTE, "영상의 저작권은 각 채널에 있으며, 유튜브 임베드로만 제공합니다.");

const feed = Videos.renderFeed();
assert.match(feed, /추천 · 도슨 트로트맨/);
assert.match(feed, /네비게이토 비전·훈련/);
assert.match(feed, /세계비전 훈련/);
assert.equal((feed.match(/<iframe/g) || []).length, 0, "feed must not insert iframes before play");
assert.equal((feed.match(/class="shorts-card"/g) || []).length, 15);
assert.doesNotMatch(feed, /6hDd74K4Hxs/);
assert.doesNotMatch(feed, /Jgfi8sVBNmM/);
assert.doesNotMatch(feed, /xHqIY0L5Sfw/);
assert.match(feed, /https:\/\/i\.ytimg\.com\/vi\/VQ_dVYTjLb0\/hqdefault\.jpg/);
assert.match(feed, /https:\/\/i\.ytimg\.com\/vi\/-NyCzlF2nY0\/hqdefault\.jpg/);
assert.match(feed, /YouTube에서 보기/);
assert.match(feed, /한국어 오디오 트랙/);
assert.doesNotMatch(feed, /referrerpolicy/);
assert.doesNotMatch(feed, /준비 중/);

const xssTitle = `<img src=x onerror=alert(1)>"'&`;
const xssCard = Videos.renderCard({
  id: "VQ_dVYTjLb0",
  title: xssTitle,
  channel: `<script>alert(1)</script>`,
  category: "featured",
  lang: "en",
  duration: `5:15"><script>`,
  koreanAudio: true
});
assert.match(xssCard, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.match(xssCard, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.equal(xssCard.includes("<img src=x"), false);
assert.equal(xssCard.includes("<script>alert(1)</script>"), false);
assert.equal(Videos.renderCard({ id: "not-valid", title: "x", channel: "y", duration: "1:00" }), "");
assert.equal(Videos.playerHtml({ id: "<bad>", title: "x" }), "");

const player = Videos.playerHtml(Videos.findVideo("-NyCzlF2nY0"));
assert.match(player, /youtube-nocookie\.com\/embed\/-NyCzlF2nY0\?autoplay=1/);
assert.match(player, /allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"/);
assert.match(player, /allowfullscreen/);
assert.doesNotMatch(player, /referrerpolicy/);
assert.match(player, /<iframe /);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
const readme = readFileSync(path.join(root, "README_배포가이드.md"), "utf8");
const privacy = readFileSync(path.join(root, "privacy-policy.html"), "utf8");
assert.match(html, /<script src="bible-story-videos\.js"><\/script>/);
assert.doesNotMatch(html, /YOUTUBE_CONFIG/);
assert.doesNotMatch(html, /YOUR_YOUTUBE_API_KEY/);
assert.doesNotMatch(html, /googleapis\.com\/youtube/);
assert.match(html, /function renderShorts\(/);
assert.match(html, /function bindShorts\(/);
assert.match(html, /function renderShortsFeed\(/);
assert.match(html, /function playBibleStory\(/);
assert.match(html, /BibleStoryVideos\.renderFeed\(/);
assert.match(html, /영상의 저작권은 각 채널에 있으며, 유튜브 임베드로만 제공합니다/);
assert.match(html, /\{id:"shorts", label:"비전 영상"\}/);
assert.match(html, /🎬 비전 영상/);
assert.doesNotMatch(html, /성경이야기/);
assert.doesNotMatch(html, /📖 성경이야기/);
assert.match(html, /aspect-ratio:16\/9/);
assert.doesNotMatch(html, /aspect-ratio:9\/16/);
assert.doesNotMatch(html, /referrerpolicy\s*=\s*["']no-referrer["']/);
const videosJs = readFileSync(path.join(root, "bible-story-videos.js"), "utf8");
assert.match(videosJs, /youtube-nocookie\.com\/embed\//);
assert.doesNotMatch(videosJs, /referrerpolicy/);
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
assert.match(sw, /\.\/bible-story-videos\.js/);
assert.doesNotMatch(readme, /YOUTUBE_CONFIG/);
assert.match(readme, /bible-story-videos\.js/);
assert.match(readme, /비전 영상/);
assert.doesNotMatch(readme, /성경이야기/);
assert.match(privacy, /YouTube \(Google\)/);
assert.match(privacy, /비전 영상/);
assert.doesNotMatch(privacy, /성경이야기/);
assert.match(privacy, /개인정보 보호 강화 모드/);
assert.doesNotMatch(videosJs, /성경이야기/);
assert.doesNotMatch(videosJs, /6hDd74K4Hxs/);
assert.doesNotMatch(videosJs, /Jgfi8sVBNmM/);
assert.doesNotMatch(videosJs, /xHqIY0L5Sfw/);

console.log("verify-bible-story-videos: list ok (15 unique IDs, grouping, escaping)");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const which = spawnSync("bash", ["-lc", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
  if (which.status !== 0) return "";
  return which.stdout.trim().split("\n")[0];
}

const chromeBin = findChrome();
assert.ok(chromeBin, "bible story page check needs Chrome or Chromium");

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
const profile = await mkdtemp(path.join(tmpdir(), "lp-shorts-chrome-"));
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
      reject(new Error(method + " timed out"));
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

  const opened = await evaluate(`(() => {
    window.confirm = () => true;
    document.getElementById("authScreen").style.display = "none";
    document.getElementById("mainApp").style.display = "block";
    ui.tab = "shorts";
    renderAll();
    const tab = document.querySelector('[data-tab="shorts"]');
    if (tab) tab.scrollIntoView({ inline: "center", block: "nearest" });
    const headings = [...document.querySelectorAll(".shorts-heading")].map((el) => el.textContent);
    const cards = [...document.querySelectorAll(".shorts-card")];
    const first = cards[0];
    const dash = document.querySelector('[data-shorts-id="-NyCzlF2nY0"]');
    return {
      headings,
      cardCount: cards.length,
      iframeCount: document.querySelectorAll("#shortsFeed iframe").length,
      playCount: document.querySelectorAll("[data-shorts-play]").length,
      intro: document.querySelector(".section-desc") ? document.querySelector(".section-desc").textContent : "",
      note: document.querySelector(".shorts-copy") ? document.querySelector(".shorts-copy").textContent : "",
      tabLabel: tab ? tab.textContent : "",
      sectionTitle: document.querySelector(".section-title") ? document.querySelector(".section-title").textContent : "",
      firstId: first ? first.getAttribute("data-shorts-id") : "",
      firstTitle: first ? first.querySelector(".shorts-title").textContent : "",
      firstThumb: first ? first.querySelector("img") && first.querySelector("img").getAttribute("src") : "",
      firstWatch: first ? first.querySelector(".shorts-yt") && first.querySelector(".shorts-yt").getAttribute("href") : "",
      dashId: dash ? dash.getAttribute("data-shorts-id") : "",
      dashThumb: dash ? dash.querySelector("img") && dash.querySelector("img").getAttribute("src") : "",
      empty: document.getElementById("shortsFeed") ? document.getElementById("shortsFeed").innerText : "",
      aspect: first ? getComputedStyle(first.querySelector(".shorts-embed")).aspectRatio : ""
    };
  })()`);

  assert.deepEqual(opened.headings, ["추천 · 도슨 트로트맨", "네비게이토 비전·훈련", "세계비전 훈련"]);
  assert.equal(opened.tabLabel, "비전 영상");
  assert.equal(opened.sectionTitle, "🎬 비전 영상");
  assert.equal(opened.cardCount, 15);
  assert.equal(opened.iframeCount, 0);
  assert.equal(opened.playCount, 15);
  assert.match(opened.intro, /네비게이토/);
  assert.match(opened.intro, /도슨 트로트맨/);
  assert.match(opened.intro, /세계비전/);
  assert.equal(opened.note, "영상의 저작권은 각 채널에 있으며, 유튜브 임베드로만 제공합니다.");
  assert.equal(opened.firstId, "VQ_dVYTjLb0");
  assert.equal(opened.firstTitle, "Born to Reproduce - Early History of The Navigators");
  assert.equal(opened.firstThumb, "https://i.ytimg.com/vi/VQ_dVYTjLb0/hqdefault.jpg");
  assert.equal(opened.firstWatch, "https://www.youtube.com/watch?v=VQ_dVYTjLb0");
  assert.equal(opened.dashId, "-NyCzlF2nY0");
  assert.equal(opened.dashThumb, "https://i.ytimg.com/vi/-NyCzlF2nY0/hqdefault.jpg");
  assert.doesNotMatch(opened.empty, /준비 중/);
  assert.match(String(opened.aspect), /16\s*\/\s*9|1\.777/);

  await evaluate(`(() => {
    const el = document.querySelector(".section-title");
    if (el) el.scrollIntoView({ block: "start" });
    window.scrollTo(0, 0);
    return true;
  })()`);
  await delay(400);
  await saveShot(send, "vision-videos-tab-mobile.png");

  await evaluate(`document.querySelector('[data-shorts-play="VQ_dVYTjLb0"]').click()`);
  const played = await evaluate(`(() => {
    const embed = document.querySelector('[data-shorts-embed="VQ_dVYTjLb0"]');
    const iframe = embed ? embed.querySelector("iframe") : null;
    const others = [...document.querySelectorAll("#shortsFeed iframe")];
    return {
      iframeCount: others.length,
      src: iframe ? iframe.getAttribute("src") : "",
      allow: iframe ? iframe.getAttribute("allow") : "",
      allowfullscreen: iframe ? iframe.hasAttribute("allowfullscreen") : false,
      referrerpolicy: iframe ? iframe.getAttribute("referrerpolicy") : null,
      title: iframe ? iframe.getAttribute("title") : "",
      playLeft: document.querySelectorAll("[data-shorts-play]").length,
      otherEmbedsHaveIframe: [...document.querySelectorAll("[data-shorts-embed]")].filter((el) => el.getAttribute("data-shorts-embed") !== "VQ_dVYTjLb0" && el.querySelector("iframe")).length
    };
  })()`);
  assert.equal(played.iframeCount, 1);
  assert.equal(played.src, "https://www.youtube-nocookie.com/embed/VQ_dVYTjLb0?autoplay=1");
  assert.equal(played.allow, "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture");
  assert.equal(played.allowfullscreen, true);
  assert.equal(played.referrerpolicy, null);
  assert.equal(played.title, "Born to Reproduce - Early History of The Navigators");
  assert.equal(played.playLeft, 14);
  assert.equal(played.otherEmbedsHaveIframe, 0);

  await evaluate(`document.querySelector('[data-shorts-play="-NyCzlF2nY0"]').click()`);
  const dashPlayed = await evaluate(`(() => {
    const iframe = document.querySelector('[data-shorts-embed="-NyCzlF2nY0"] iframe');
    return iframe ? iframe.getAttribute("src") : "";
  })()`);
  assert.equal(dashPlayed, "https://www.youtube-nocookie.com/embed/-NyCzlF2nY0?autoplay=1");

  const escaped = await evaluate(`(() => {
    const html = BibleStoryVideos.renderCard({
      id: "VQ_dVYTjLb0",
      title: "<img src=x onerror=alert(1)>",
      channel: "<script>alert(1)</script>",
      category: "featured",
      lang: "ko",
      duration: "5:15"
    });
    const box = document.createElement("div");
    box.innerHTML = html;
    return {
      html,
      scripts: box.querySelectorAll("script").length,
      badImgs: [...box.querySelectorAll("img")].filter((img) => img.getAttribute("src") === "x").length,
      title: box.querySelector(".shorts-title") ? box.querySelector(".shorts-title").textContent : ""
    };
  })()`);
  assert.equal(escaped.scripts, 0);
  assert.equal(escaped.badImgs, 0);
  assert.equal(escaped.title, "<img src=x onerror=alert(1)>");
  assert.match(escaped.html, /&lt;img src=x onerror=alert\(1\)&gt;/);

  await evaluate(`(() => {
    const el = document.querySelector('[data-shorts-embed="VQ_dVYTjLb0"]');
    if (el) el.scrollIntoView({ block: "center" });
    return true;
  })()`);
  await delay(2000);
  await saveShot(send, "shorts-tab-after-play-mobile.png");

  const noisy = errors.filter((line) => !/firebase|Failed to load resource|net::ERR_|youtube|ytimg|googleapis|gstatic/i.test(line));
  assert.deepEqual(noisy, [], "console errors:\n" + noisy.join("\n"));
  console.log("verify-bible-story-videos: ui ok");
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
