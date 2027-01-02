/**
 * Headless checks for Bible read-aloud sentence pauses.
 * The splitter never changes stored or displayed text; it only
 * describes the pieces handed to the speech engine.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadSplitter() {
  const source = readFileSync(path.join(root, "tts-speech.js"), "utf8");
  const context = createContext({ console });
  runInContext(source, context, { filename: "tts-speech.js" });
  return context;
}

const api = loadSplitter();
const {
  splitTextForSpeech,
  ttsEndsSentence,
  TTS_SENTENCE_PAUSE_MS,
  TTS_CONTINUE_PAUSE_MS,
  TTS_BREATH_PAUSE_MS,
  TTS_MAX_CHUNK_CHARS
} = api;

assert.ok(TTS_SENTENCE_PAUSE_MS >= 350 && TTS_SENTENCE_PAUSE_MS <= 450);
assert.ok(TTS_CONTINUE_PAUSE_MS >= 100 && TTS_CONTINUE_PAUSE_MS <= 150);
assert.ok(TTS_CONTINUE_PAUSE_MS < TTS_SENTENCE_PAUSE_MS);
assert.ok(TTS_BREATH_PAUSE_MS > 0 && TTS_BREATH_PAUSE_MS <= TTS_CONTINUE_PAUSE_MS);
assert.ok(TTS_MAX_CHUNK_CHARS >= 200 && TTS_MAX_CHUNK_CHARS <= 240);

function compact(s) {
  return String(s).replace(/\s+/g, "");
}
function assertPreserves(original, chunks) {
  assert.equal(chunks.map((c) => c.text).join("").replace(/\s+/g, ""), compact(original));
  chunks.forEach((c) => {
    assert.ok(c.text.trim().length > 0, "empty chunk");
    assert.ok([...c.text].length <= TTS_MAX_CHUNK_CHARS, c.text);
    assert.ok(
      c.pauseMs === TTS_SENTENCE_PAUSE_MS ||
      c.pauseMs === TTS_CONTINUE_PAUSE_MS ||
      c.pauseMs === TTS_BREATH_PAUSE_MS
    );
    assert.ok(c.pauseMs <= TTS_SENTENCE_PAUSE_MS, "verse gap must not exceed sentence gap");
  });
}
function verseText(file, chapterIndex, verseIndex) {
  const data = JSON.parse(readFileSync(path.join(root, "bible", file), "utf8"));
  return data.chapters[chapterIndex][verseIndex];
}
function chapterVerses(file, chapterIndex) {
  return JSON.parse(readFileSync(path.join(root, "bible", file), "utf8")).chapters[chapterIndex];
}
function assertNoMidSentenceSplit(chunks) {
  chunks.slice(0, -1).forEach((c) => {
    if (c.pauseMs === TTS_BREATH_PAUSE_MS) return;
    assert.equal(ttsEndsSentence(c.text), true, `mid-sentence split: ${c.text}`);
  });
}

const gn = [0, 1, 2].map((i) => verseText("gn.json", 0, i));
const gnChunks = splitTextForSpeech(gn.join("\n"));
console.log("창 1:1-3");
gnChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms) ${c.text}`));
assert.equal(gnChunks[0].text, gn[0]);
assert.equal(gnChunks[1].text, gn[1]);
assert.equal(gnChunks[0].pauseMs, TTS_SENTENCE_PAUSE_MS);
assert.equal(gnChunks[1].pauseMs, TTS_SENTENCE_PAUSE_MS);
assert.equal(gnChunks[gnChunks.length - 1].text, gn[2]);
assert.equal(ttsEndsSentence(gn[2]), false);
assert.equal(gnChunks[gnChunks.length - 1].pauseMs, TTS_CONTINUE_PAUSE_MS);
assertPreserves(gn.join("\n"), gnChunks);

const gnJoin = chapterVerses("gn.json", 0).slice(2, 5);
const gnJoinChunks = splitTextForSpeech(gnJoin.join("\n"));
console.log("창 1:3-5 절을 넘는 문장");
gnJoinChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms) ${c.text}`));
assert.ok(gnJoinChunks[0].text.includes("빛이 있었고"));
assert.ok(gnJoinChunks[0].text.includes("좋았더라"));
assert.equal(gnJoinChunks[0].text.includes("나누사"), false);
assert.ok(gnJoinChunks[1].text.includes("나누사"));
assert.ok(gnJoinChunks[1].text.includes("칭하시니라"));
gnJoinChunks.forEach((c) => assert.equal(c.pauseMs, TTS_SENTENCE_PAUSE_MS));
assertNoMidSentenceSplit(gnJoinChunks);
assertPreserves(gnJoin.join("\n"), gnJoinChunks);

const jn = verseText("jhn.json", 2, 15);
const jnChunks = splitTextForSpeech(jn);
console.log("요 3:16");
jnChunks.forEach((c) => console.log(`  (${c.pauseMs}ms) ${c.text}`));
assert.equal(jnChunks.length, 1);
assert.equal(jnChunks[0].text, jn);
assert.equal(jnChunks[0].pauseMs, TTS_SENTENCE_PAUSE_MS);
assert.ok(jn.includes("자마다"));

const ps = chapterVerses("ps.json", 22);
const psChunks = splitTextForSpeech(ps.join("\n"));
console.log("시 23편");
psChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms) ${c.text}`));
assert.ok(psChunks.length >= ps.length);
assert.ok(psChunks.some((c) => c.text.includes("하심이라")));
assert.ok(psChunks.some((c) => c.text.startsWith("주의 지팡이와")));
psChunks.forEach((c) => assert.equal(c.pauseMs, TTS_SENTENCE_PAUSE_MS));
assertNoMidSentenceSplit(psChunks);
assertPreserves(ps.join("\n"), psChunks);

const marked = "(없음)";
const markedChunks = splitTextForSpeech(marked);
assert.equal(markedChunks.length, 1);
assert.equal(markedChunks[0].text, "(없음)");
const included = "(12절에 포함되어 있음)";
assert.equal(splitTextForSpeech(included)[0].text, included);
const selah = "저를 하나님께 도움을 얻지 못한다 하나이다(셀라)";
assert.equal(splitTextForSpeech(selah)[0].text, selah);

const punctuated = "하나님이 가라사대 빛이 있으라. 빛이 있었고? 보시기에 좋았더라!";
const punctChunks = splitTextForSpeech(punctuated);
console.log("문장부호");
punctChunks.forEach((c) => console.log(`  (${c.pauseMs}ms) ${c.text}`));
assert.deepEqual(Array.from(punctChunks, (c) => c.text), [
  "하나님이 가라사대 빛이 있으라.",
  "빛이 있었고?",
  "보시기에 좋았더라!"
]);
punctChunks.forEach((c) => assert.equal(c.pauseMs, TTS_SENTENCE_PAUSE_MS));
assertPreserves(punctuated, punctChunks);

const quoted = "예수께서 가라사대 \"내가 곧 길이요 진리요 생명이니 나로 말미암지 않고는 아버지께로 올 자가 없느니라.\" 하시니라";
const quotedChunks = splitTextForSpeech(quoted);
console.log("따옴표");
quotedChunks.forEach((c) => console.log(`  (${c.pauseMs}ms) ${c.text}`));
assert.equal(quotedChunks.length, 1);
assert.ok(quotedChunks[0].text.includes("없느니라.\""));
assertPreserves(quoted, quotedChunks);

const question = verseText("gn.json", 21, 6);
const questionChunks = splitTextForSpeech(question);
console.log("질문");
questionChunks.forEach((c) => console.log(`  (${c.pauseMs}ms) ${c.text}`));
assert.ok(question.includes("있나이까"));
assert.ok(questionChunks.length >= 1);
assert.ok(questionChunks.some((c) => c.text.includes("어디 있나이까")));
assert.equal(questionChunks[questionChunks.length - 1].text.endsWith("있나이까"), true);
assert.equal(ttsEndsSentence(question), true);
assertNoMidSentenceSplit(questionChunks);
assertPreserves(question, questionChunks);

const commaVerse = verseText("jer.json", 32, 9);
const commaChunks = splitTextForSpeech(commaVerse);
console.log("쉼표가 있는 긴 절");
commaChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms) ${c.text}`));
assert.ok(commaVerse.includes("즐거워하는 소리, 기뻐하는 소리"));
assert.ok(commaChunks.some((c) => c.text.includes("즐거워하는 소리, 기뻐하는 소리, 신랑의 소리, 신부의 소리")));
commaChunks.forEach((c) => {
  assert.equal(c.text.startsWith(","), false);
  assert.ok([...c.text].length <= TTS_MAX_CHUNK_CHARS);
});
assertNoMidSentenceSplit(commaChunks);
assertPreserves(commaVerse, commaChunks);

const clause = "엘리야가 가로되; 큰 소리로 부르라: 저는 신인즉 묵상하고 있는지";
const clauseChunks = splitTextForSpeech(clause);
console.log("세미콜론·콜론");
clauseChunks.forEach((c) => console.log(`  (${c.pauseMs}ms) ${c.text}`));
assert.ok(clauseChunks.length >= 1);
assert.ok(clauseChunks.every((c) => c.pauseMs <= TTS_SENTENCE_PAUSE_MS));
assertPreserves(clause, clauseChunks);

const reference = "요한복음 3:16 은 이렇게 말합니다.";
const referenceChunks = splitTextForSpeech(reference);
assert.equal(referenceChunks.length, 1, "장절의 콜론에서는 쉬지 않아요");
assert.ok(referenceChunks[0].text.includes("3:16"));

const ellipsis = "내가 차라리 죽을찌언정…… 누구든지 내 자랑하는 것을 헛된 데로 돌리지 못하게 하리라";
const ellipsisChunks = splitTextForSpeech(ellipsis);
assert.ok(ellipsisChunks.length >= 2);
assert.ok(ellipsisChunks[0].text.endsWith("……"));
assert.equal(ellipsisChunks[0].pauseMs, TTS_SENTENCE_PAUSE_MS);
assertPreserves(ellipsis, ellipsisChunks);

const longSentence = "여호와께서 이스라엘 자손에게 이르시되 너희가 애굽 땅에서 종노릇하던 집에서 나온 후에 광야에서 여러 해를 지내는 동안 내가 너희와 함께하며 낮에는 구름 기둥으로 밤에는 불 기둥으로 인도하였고 반석에서 물을 내어 마시게 하였으며 하늘에서 만나를 내려 먹였고 옷이 해어지지 아니하며 발이 부를지 아니하게 하여 너희로 내가 여호와인 줄 알게 하려 하였고 또 내가 너희 앞에서 여러 민족을 쫓아내며 그들의 땅과 성읍을 너희에게 주어 너희로 거기 거하게 하였으며 광야의 길을 평탄하게 하여 넘어지지 않게 하였노라";
assert.ok([...longSentence].length > TTS_MAX_CHUNK_CHARS);
const longChunks = splitTextForSpeech(longSentence);
console.log(`긴 문장 (${[...longSentence].length}자) → ${longChunks.length}조각`);
longChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms, ${[...c.text].length}자) ${c.text.slice(0, 36)}…`));
assert.ok(longChunks.length > 1);
assert.equal(longChunks[longChunks.length - 1].pauseMs, TTS_SENTENCE_PAUSE_MS);
longChunks.slice(0, -1).forEach((c) => assert.equal(c.pauseMs, TTS_BREATH_PAUSE_MS));
assert.ok(longChunks[0].text.includes("하였고") || longChunks.some((c) => c.text.startsWith("또 ")));
assertPreserves(longSentence, longChunks);

const jer = JSON.parse(readFileSync(path.join(root, "bible", "jer.json"), "utf8"));
let longVerse = "";
jer.chapters.forEach((ch) => ch.forEach((t) => {
  if ([...t].length > [...longVerse].length) longVerse = t;
}));
const jerChunks = splitTextForSpeech(longVerse);
console.log(`긴 절 (${[...longVerse].length}자) → ${jerChunks.length}조각`);
jerChunks.forEach((c, i) => console.log(`  ${i + 1}. (${c.pauseMs}ms, ${[...c.text].length}자) ${c.text.slice(0, 36)}…`));
assert.ok([...longVerse].length > 80);
jerChunks.forEach((c) => assert.ok([...c.text].length <= TTS_MAX_CHUNK_CHARS));
assert.equal(jerChunks[jerChunks.length - 1].pauseMs, TTS_SENTENCE_PAUSE_MS);
assertNoMidSentenceSplit(jerChunks);
assertPreserves(longVerse, jerChunks);

assert.equal(splitTextForSpeech("").length, 0);
assert.equal(splitTextForSpeech("   \n  ").length, 0);

const html = readFileSync(path.join(root, "index.html"), "utf8");
assert.match(html, /<script src="tts-speech\.js"><\/script>/);
assert.match(html, /splitTextForSpeech\(cleaned\)/);
assert.match(html, /filter\(v=>!isVerseMarker\(v\.t\)\)/);
assert.match(html, /function stopTTS\(\)\{[\s\S]*?ttsGen\+\+;[\s\S]*?clearTtsTimers\(\)/);
assert.match(html, /function pauseTTS\(\)/);
assert.match(html, /function resumeTTS\(\)/);
assert.match(html, /function startTtsGap\(/);
assert.match(html, /ttsLater\(\(\)=>\{[\s\S]*after\(\);/);
assert.match(html, /startTtsKeepAlive/);
assert.match(html, /speechSynthesis\.resume\(\)/);
assert.doesNotMatch(html, /speechSynthesis\.pause\(/);
assert.match(html, /절이 이어지면 붙여 읽어요/);
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(sw, /deungbul-cache-v44/);
assert.doesNotMatch(sw, /deungbul-cache-v43/);
assert.doesNotMatch(sw, /deungbul-cache-v42/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v39/);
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
assert.match(sw, /\.\/tts-speech\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v8/);
assert.doesNotMatch(sw, /deungbul-cache-v9/);
assert.doesNotMatch(sw, /deungbul-cache-v10/);
assert.doesNotMatch(sw, /deungbul-cache-v11/);
assert.doesNotMatch(sw, /deungbul-cache-v12/);

const scripts = [];
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let match;
while ((match = re.exec(html))) scripts.push(match[1]);
assert.ok(scripts.length >= 2, "inline scripts");
const dir = mkdtempSync(path.join(tmpdir(), "tts-syntax-"));
scripts.forEach((src, i) => {
  const file = path.join(dir, `inline-${i}.js`);
  writeFileSync(file, src);
  const checked = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (checked.status !== 0) {
    console.error(checked.stderr);
    assert.fail(`inline script ${i} failed node --check`);
  }
});
const speechCheck = spawnSync(process.execPath, ["--check", path.join(root, "tts-speech.js")], { encoding: "utf8" });
assert.equal(speechCheck.status, 0, speechCheck.stderr);

console.log("syntax: ok");

const chromeBin = spawnSync("bash", ["-lc", "command -v google-chrome || command -v chromium || command -v chromium-browser"], { encoding: "utf8" });
if (chromeBin.status !== 0 || !chromeBin.stdout.trim()) {
  console.log("page load: chrome not installed, skipped");
} else {
  const pageErrors = await loadPageInChrome(path.join(root, "index.html"), chromeBin.stdout.trim());
  const interesting = pageErrors.filter((line) => /SyntaxError|ReferenceError|tts-speech|splitTextForSpeech|is not defined|Unexpected token/i.test(line));
  console.log("page load console errors:", pageErrors.length ? pageErrors : "(none)");
  if (interesting.length) {
    console.error(interesting.join("\n"));
    assert.fail("page load reported a script error");
  }
}
console.log("verify-tts-split: ok");

function loadPageInChrome(filePath, bin) {
  const url = "file://" + filePath;
  // Chrome 136+ refuses --remote-debugging-port on the default profile.
  const profile = mkdtempSync(path.join(tmpdir(), "lp-tts-chrome-"));
  return new Promise((resolve, reject) => {
    const port = 9333;
    const chrome = spawn(bin, [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${port}`,
      "--user-data-dir=" + profile,
      "about:blank"
    ], { stdio: "ignore" });
    let settled = false;
    let killer;
    const finish = (fn) => {
      if (settled) return;
      settled = true;
      clearTimeout(killer);
      try { chrome.kill("SIGKILL"); } catch { /* already exited */ }
      setTimeout(() => {
        try { rmSync(profile, { recursive: true, force: true }); } catch { /* already removed */ }
        fn();
      }, 200);
    };
    killer = setTimeout(() => {
      finish(() => reject(new Error("chrome timed out")));
    }, 25000);
    chrome.on("error", (err) => {
      finish(() => reject(err));
    });
    (async () => {
      try {
        let version = null;
        for (let i = 0; i < 40; i++) {
          try {
            const res = await fetch(`http://127.0.0.1:${port}/json/version`);
            if (res.ok) { version = await res.json(); break; }
          } catch (e) { /* chrome still starting */ }
          await new Promise((r) => setTimeout(r, 200));
        }
        if (!version || !version.webSocketDebuggerUrl) throw new Error("chrome debugger did not start");
        const browser = new WebSocket(version.webSocketDebuggerUrl);
        await onceOpen(browser);
        const errors = [];
        const pending = new Map();
        let nextId = 0;
        browser.addEventListener("message", (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg.result);
            pending.delete(msg.id);
          }
        });
        const send = (method, params) => new Promise((res) => {
          const id = ++nextId;
          pending.set(id, res);
          browser.send(JSON.stringify({ id, method, params }));
        });
        const target = await send("Target.createTarget", { url: "about:blank" });
        const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
        const page = targets.find((t) => t.id === target.targetId);
        if (!page) throw new Error("page target missing");
        const pageWs = new WebSocket(page.webSocketDebuggerUrl);
        await onceOpen(pageWs);
        const pagePending = new Map();
        let pageId = 0;
        const pageErrorsLocal = [];
        pageWs.addEventListener("message", (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pagePending.has(msg.id)) {
            pagePending.get(msg.id)(msg.result);
            pagePending.delete(msg.id);
          }
          if (msg.method === "Runtime.exceptionThrown") {
            const d = msg.params.exceptionDetails || {};
            const text = (d.exception && (d.exception.description || d.exception.value)) || d.text || "exception";
            pageErrorsLocal.push(String(text));
          }
          if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
            const text = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
            pageErrorsLocal.push(text);
          }
        });
        const pageSend = (method, params) => new Promise((res) => {
          const id = ++pageId;
          pagePending.set(id, res);
          pageWs.send(JSON.stringify({ id, method, params }));
        });
        await pageSend("Runtime.enable");
        await pageSend("Page.enable");
        await pageSend("Page.navigate", { url });
        await new Promise((r) => setTimeout(r, 3500));
        errors.push(...pageErrorsLocal);
        pageWs.close();
        browser.close();
        finish(() => resolve(errors));
      } catch (err) {
        finish(() => reject(err));
      }
    })();
  });
}

function onceOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (err) => reject(err));
  });
}
