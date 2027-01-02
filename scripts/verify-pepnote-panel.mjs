/**
 * In-app PEP Note editor: month/week patches keep untouched fields,
 * the Firestore payload stays { data, updatedAt }, and the app shell wires the tab.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Panel = require(path.join(root, "pepnote-panel.js"));

for (const file of ["pepnote-panel.js", "pepnote-sync.js"]) {
  const checked = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  assert.equal(checked.status, 0, file + "\n" + checked.stderr);
}

assert.equal(Panel.MAX_DATA_BYTES, 100000);
assert.equal(Panel.monthIdError("2026-05"), "");
assert.equal(Panel.monthIdError("2020-01"), "");
assert.equal(Panel.monthIdError("2039-12"), "");
assert.match(Panel.monthIdError("2019-12"), /2020/);
assert.match(Panel.monthIdError("2040-01"), /2020/);
assert.match(Panel.monthIdError("2026-13"), /2020/);
assert.equal(Panel.weekIdError("2026-05-03"), "");
assert.equal(Panel.weekIdError("2020-01-05"), "");
assert.equal(Panel.weekIdError("2032-02-29"), "");
assert.match(Panel.weekIdError("2026-05-04"), /일요일/);
assert.match(Panel.weekIdError("2019-12-29"), /2020/);
assert.notEqual(Panel.weekIdError("2040-01-01"), "");

const originalMonth = {
  goals: "stay",
  schedule: { sun: { "09": "keep" } },
  management: { note: "월간 관리" },
  mevents: [{ id: "m1", text: "그대로" }],
  check: { "GET UP": { sun: "✓" } },
  notes: "예전 월간 메모",
  basics: "기존 경건",
  days: { "1": "하루", "4": "사일\n[LP] 09:00 옛 일정", "15": { rich: true } }
};
const monthBefore = JSON.stringify(originalMonth);
const monthNext = Panel.mergeMonthPatch(originalMonth, {
  notes: "새 월간 메모",
  basics: "새 경건",
  teamwork: "동역 메모",
  days: { "4": "사일 수정", "01": "무시", "8": "팔일", "32": "범위 밖" }
});
assert.equal(JSON.stringify(originalMonth), monthBefore);
assert.equal(monthNext.goals, "stay");
assert.deepEqual(monthNext.schedule, originalMonth.schedule);
assert.deepEqual(monthNext.management, originalMonth.management);
assert.deepEqual(monthNext.mevents, originalMonth.mevents);
assert.deepEqual(monthNext.check, originalMonth.check);
assert.equal(monthNext.notes, "새 월간 메모");
assert.equal(monthNext.basics, "새 경건");
assert.equal(monthNext.teamwork, "동역 메모");
assert.equal(monthNext.personal, undefined);
assert.equal(monthNext.days["1"], "하루");
assert.equal(monthNext.days["4"], "사일 수정");
assert.equal(monthNext.days["8"], "팔일");
assert.deepEqual(monthNext.days["15"], { rich: true });
assert.equal(monthNext.days["01"], undefined);
assert.equal(monthNext.days["32"], undefined);
assert.deepEqual(Panel.mergeMonthPatch({ days: ["그대로"] }, { days: { "1": "덮지 않음" } }).days, ["그대로"]);

const kept = { id: "keep", day: "mon", start: "08:00", end: "09:00", text: "유지", color: "#111111", extra: "stay" };
const gone = { id: "gone", day: "tue", start: "10:00", end: "11:00", text: "삭제", color: "#222222" };
const originalWeek = {
  schedule: { sun: { "09": "keep me" } },
  management: { owner: "인도자" },
  mevents: [{ id: "me1", text: "내 행사" }],
  check: { "GET UP": { sun: "✓" } },
  highlight: "옛 하이라이트",
  lesson: "옛 교훈",
  events: [kept, gone],
  dolist: { mon: "월요일 할 일", tue: "화요일 그대로", wed: "수요일" }
};
const weekBefore = JSON.stringify(originalWeek);
const weekNext = Panel.mergeWeekPatch(originalWeek, {
  highlight: "새 하이라이트",
  dolist: { mon: "월요일 수정" },
  events: {
    remove: ["gone"],
    add: [
      { id: "bad", day: "mon", start: "10:00", end: "09:00", text: "시간 역전", color: "#ffffff" },
      { id: "new1", day: "wed", start: "19:00", end: "20:30", text: "  수요 기도  ", color: "#ffffff" }
    ]
  }
});
assert.equal(JSON.stringify(originalWeek), weekBefore);
assert.deepEqual(weekNext.schedule, originalWeek.schedule);
assert.deepEqual(weekNext.management, originalWeek.management);
assert.deepEqual(weekNext.mevents, originalWeek.mevents);
assert.deepEqual(weekNext.check, originalWeek.check);
assert.equal(weekNext.lesson, "옛 교훈");
assert.equal(weekNext.evaluate, undefined);
assert.equal(weekNext.highlight, "새 하이라이트");
assert.equal(weekNext.dolist.mon, "월요일 수정");
assert.equal(weekNext.dolist.tue, "화요일 그대로");
assert.equal(weekNext.dolist.wed, "수요일");
assert.equal(weekNext.events.length, 2);
const stayed = weekNext.events.find((ev) => ev.id === "keep");
assert.ok(stayed);
assert.equal(stayed.color, "#111111");
assert.equal(stayed.extra, "stay");
assert.equal(stayed.text, "유지");
assert.ok(!weekNext.events.some((ev) => ev.id === "gone"));
const added = weekNext.events.find((ev) => ev.id === "new1");
assert.ok(added);
assert.equal(added.day, "wed");
assert.equal(added.start, "19:00");
assert.equal(added.end, "20:30");
assert.equal(added.text, "수요 기도");
assert.equal(added.color, "#5c6f52");
assert.deepEqual(Object.keys(added).sort(), ["color", "day", "end", "id", "start", "text"]);
assert.ok(!weekNext.events.some((ev) => ev.text === "시간 역전"));

const removedOnly = Panel.mergeWeekPatch(weekNext, { events: { remove: ["new1"], add: [] } });
assert.ok(!removedOnly.events.some((ev) => ev.id === "new1"));
assert.ok(removedOnly.events.some((ev) => ev.id === "keep"));
assert.deepEqual(removedOnly.schedule, originalWeek.schedule);
assert.equal(removedOnly.dolist.tue, "화요일 그대로");

const payload = Panel.buildDocPayload(monthNext, 1700000000000);
assert.deepEqual(Object.keys(payload).sort(), ["data", "updatedAt"]);
assert.equal(typeof payload.data, "string");
assert.equal(typeof payload.updatedAt, "number");
assert.equal(payload.updatedAt, 1700000000000);
assert.ok(Buffer.byteLength(payload.data, "utf8") <= 100000);
assert.ok(Buffer.byteLength(payload.data, "utf8") <= Panel.MAX_DATA_BYTES);
const round = JSON.parse(payload.data);
assert.equal(round.updatedAt, undefined);
assert.equal(round.goals, "stay");
assert.equal(round.days["1"], "하루");
assert.equal(round.days["4"], "사일 수정");
assert.deepEqual(round.schedule, originalMonth.schedule);
const weekPayload = Panel.buildDocPayload(weekNext, 1700000000001);
assert.deepEqual(Object.keys(weekPayload).sort(), ["data", "updatedAt"]);
assert.equal(JSON.parse(weekPayload.data).schedule.sun["09"], "keep me");
assert.equal(JSON.parse(weekPayload.data).management.owner, "인도자");
assert.equal(Panel.buildDocPayload({ notes: "가".repeat(40000) }, 1), null);

const hostile = Panel.renderEventRows([
  { id: 'x"><img src=a>', day: "mon", start: "09:00", end: "10:00", text: '<script>alert(1)</script>' }
]);
assert.equal(hostile.includes("<script>"), false);
assert.equal(hostile.includes("<img"), false);
assert.match(hostile, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.match(hostile, /data-pep-del="x&quot;&gt;&lt;img src=a&gt;"/);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
const sync = readFileSync(path.join(root, "pepnote-sync.js"), "utf8");
assert.match(html, /<script src="pepnote-panel\.js"><\/script>/);
assert.match(html, /id:"pepnote"/);
assert.match(html, /case "pepnote": html = renderPepnote\(\)/);
assert.match(html, /펩노트 전체 열기 ↗/);
assert.match(html, /href="https:\/\/pepnote-jsq\.web\.app"/);
assert.match(html, /target="_blank"/);
assert.match(html, /rel="noopener noreferrer"/);
assert.match(html, /statusHtml\(\{\s*jump:\s*true\s*\}\)/);
assert.match(html, /openPepnoteFromCalendar/);
assert.match(sync, /펩노트 입력으로 전환/);
assert.match(sync, /function getPepDb\(/);
assert.match(sync, /function getPepUser\(/);
assert.match(sync, /function readMonthDoc\(/);
assert.match(sync, /function saveMonthFields\(/);
assert.match(sync, /function readWeekDoc\(/);
assert.match(sync, /function saveWeekFields\(/);
assert.match(sync, /emailVerified !== true/);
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
assert.match(sw, /pepnote-panel\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v15/);

console.log("verify-pepnote-panel: ok");
