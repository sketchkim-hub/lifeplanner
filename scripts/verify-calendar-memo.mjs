/**
 * Per-day calendar memos: save, load, delete, and the local mirror.
 * User text is stored as text. The page escapes it before putting it in HTML.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Memo = require(path.join(root, "calendar-memo.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "calendar-memo.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Memo.MAX_TEXT, 4000);
assert.equal(Memo.GUEST_ID, "guest");

const raw = "<script>alert(1)</script>\n모임";
let memos = Memo.applyMemo({}, "2026-05-05", "  " + raw + "  ", 1000);
assert.equal(memos["2026-05-05"].text, raw);
assert.equal(memos["2026-05-05"].updatedAt, 1000);
assert.equal(Memo.hasMemo(memos, "2026-05-05"), true);
assert.equal(Memo.textFor(memos, "2026-05-05"), raw);
assert.equal(JSON.stringify(memos).includes("alert(1)"), true);

const original = memos;
const updated = Memo.applyMemo(memos, "2026-05-05", "고친 메모", 2000);
assert.equal(original["2026-05-05"].text, raw);
assert.equal(updated["2026-05-05"].text, "고친 메모");
const added = Memo.applyMemo(updated, "2026-12-25", "성탄", 3000);
assert.equal(added["2026-05-05"].text, "고친 메모");
assert.equal(added["2026-12-25"].text, "성탄");

const deleted = Memo.applyMemo(added, "2026-05-05", "   \n  ", 4000);
assert.equal(deleted["2026-05-05"], undefined);
assert.equal(Memo.hasMemo(deleted, "2026-05-05"), false);
assert.equal(deleted["2026-12-25"].text, "성탄");
assert.equal(Memo.applyMemo(deleted, "2026-02-31", "없는 날", 5000)["2026-02-31"], undefined);
assert.equal(Memo.applyMemo(deleted, "bad", "x", 5000)["bad"], undefined);

const long = "가".repeat(4001);
const clipped = Memo.applyMemo({}, "2026-08-15", long, 9);
assert.equal(clipped["2026-08-15"].text.length, 4000);

assert.deepEqual(Memo.normalize({
  "2026-01-01": { text: " 남김 ", updatedAt: 3 },
  "2026-02-31": { text: "버림", updatedAt: 3 },
  "nope": { text: "버림", updatedAt: 3 },
  "2026-03-01": { text: "   ", updatedAt: 3 },
  "2026-03-02": "문자열"
}), { "2026-01-01": { text: "남김", updatedAt: 3 } });

const newerLocal = Memo.pick(
  { "2026-05-05": { text: "클라우드", updatedAt: 1 } },
  10,
  { "2026-12-25": { text: "기기", updatedAt: 2 } },
  20,
  9999
);
assert.equal(newerLocal.upload, true);
assert.equal(newerLocal.map["2026-05-05"], undefined);
assert.equal(newerLocal.map["2026-12-25"].text, "기기");
assert.equal(newerLocal.savedAt, 20);

const newerRemote = Memo.pick(
  { "2026-05-05": { text: "클라우드", updatedAt: 5 } },
  50,
  { "2026-05-05": { text: "예전", updatedAt: 1 } },
  10,
  9999
);
assert.equal(newerRemote.upload, false);
assert.equal(newerRemote.map["2026-05-05"].text, "클라우드");
assert.equal(newerRemote.savedAt, 50);

const removedOnDevice = Memo.pick(
  { "2026-05-05": { text: "남음", updatedAt: 1 }, "2026-06-06": { text: "지울 글", updatedAt: 1 } },
  10,
  { "2026-05-05": { text: "남음", updatedAt: 1 } },
  40,
  9999
);
assert.equal(removedOnDevice.upload, true);
assert.equal(removedOnDevice.map["2026-06-06"], undefined);

function memoryStorage(initial) {
  const data = Object.assign({}, initial);
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

const storage = memoryStorage();
Memo.writeLocal(storage, null, { dayMemos: { "2026-05-05": { text: "손님", updatedAt: 7 } }, dayMemosSavedAt: 7 });
assert.equal(Memo.readLocal(storage, null).dayMemos["2026-05-05"].text, "손님");
assert.equal(Memo.readLocal(storage, "").dayMemos["2026-05-05"].text, "손님");
assert.deepEqual(Memo.readLocal(storage, "uid-a").dayMemos, {});

Memo.writeLocal(storage, "uid-a", {
  dayMemos: { "2026-01-01": { text: "가계", updatedAt: 8 } },
  dayMemosSavedAt: 8
});
assert.equal(Memo.readLocal(storage, "uid-a").dayMemos["2026-01-01"].text, "가계");
assert.equal(Memo.readLocal(storage, null).dayMemos["2026-05-05"].text, "손님");
Memo.clearLocal(storage, "uid-a");
assert.deepEqual(Memo.readLocal(storage, "uid-a").dayMemos, {});
assert.equal(Memo.readLocal(storage, null).dayMemos["2026-05-05"].text, "손님");

const offline = memoryStorage();
const saved = Memo.applyMemo({}, "2026-03-01", "오프라인", 11);
Memo.writeLocal(offline, "uid-b", { dayMemos: saved, dayMemosSavedAt: 11 });
const loaded = Memo.readLocal(offline, "uid-b");
assert.equal(loaded.dayMemos["2026-03-01"].text, "오프라인");
assert.equal(loaded.dayMemosSavedAt, 11);
const cleared = Memo.applyMemo(loaded.dayMemos, "2026-03-01", "", 12);
Memo.writeLocal(offline, "uid-b", { dayMemos: cleared, dayMemosSavedAt: 12 });
assert.equal(Memo.readLocal(offline, "uid-b").dayMemos["2026-03-01"], undefined);

const patch = Memo.userPatch("dayMemos", {
  dayMemos: { "2026-05-05": { text: "메모", updatedAt: 4 }, bad: { text: "x", updatedAt: 1 } },
  dayMemosSavedAt: 60,
  journal: [{ qt: "묵상" }]
});
assert.deepEqual(Object.keys(patch).sort(), ["dayMemos", "dayMemosSavedAt"]);
assert.deepEqual(patch.dayMemos, { "2026-05-05": { text: "메모", updatedAt: 4 } });
assert.equal(patch.dayMemosSavedAt, 60);
assert.equal(JSON.stringify(patch).includes("<"), false);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="calendar-memo\.js"><\/script>/);
assert.match(html, /오늘의 메모/);
assert.match(html, /그날 있었던 일/);
assert.match(html, /escapeHtml\(dayMemoText\(dateKey\)\)/);
assert.match(html, /dayMemos/);
assert.match(html, /dayMemosSavedAt/);
assert.match(html, /CalendarMemo\.applyMemo/);
assert.match(html, /CalendarMemo\.writeLocal/);
assert.match(html, /CalendarMemo\.pick/);
assert.match(html, /cal-memo-mark/);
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
assert.match(sw, /\.\/calendar-memo\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v13/);
assert.doesNotMatch(html, /innerHTML\s*=\s*[^;\n]*dayMemos\[/);

console.log("verify-calendar-memo: ok");
