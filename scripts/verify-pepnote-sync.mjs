/**
 * PEP Note one-way sync: Sunday week ids, [LP] merges, lp_ events, payload shape.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Sync = require(path.join(root, "pepnote-sync.js"));

const checked = spawnSync(process.execPath, ["--check", path.join(root, "pepnote-sync.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

assert.equal(Sync.LP_PREFIX, "[LP] ");
assert.equal(Sync.EVENT_COLOR, "#5c6f52");
assert.equal(Sync.MAX_DATA_BYTES, 100000);
assert.equal(Sync.YEAR_MIN, 2020);
assert.equal(Sync.YEAR_MAX, 2039);
assert.equal(Sync.PEP_CONFIG.projectId, "pepnote-jsq");
assert.equal(Sync.PEP_CONFIG.apiKey, "AIzaSyDFGYoUlLIbQoE7mREJk6vF2wcAya1zOM4");
assert.deepEqual(Sync.DAY_KEYS, ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);

function localWeekday(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

assert.equal(Sync.sundayWeekId("2024-02-29"), "2024-02-25");
assert.equal(Sync.sundayWeekId("2024-03-01"), "2024-02-25");
assert.equal(Sync.sundayWeekId("2025-01-01"), "2024-12-29");
assert.equal(Sync.sundayWeekId("2024-12-31"), "2024-12-29");
assert.equal(Sync.sundayWeekId("2020-02-29"), "2020-02-23");
assert.equal(Sync.sundayWeekId("2020-01-01"), "2019-12-29");
assert.equal(Sync.sundayWeekId("2020-01-05"), "2020-01-05");
assert.equal(Sync.sundayWeekId("2032-02-29"), "2032-02-29");
assert.equal(Sync.sundayWeekId("2024-02-30"), "");
assert.equal(Sync.dayKey("2024-02-29"), "thu");
assert.equal(Sync.dayKey("2024-03-01"), "fri");
assert.equal(Sync.monthId("2024-02-29"), "2024-02");
assert.equal(Sync.datesInMonth(2024, 1).length, 29);
assert.equal(Sync.datesInMonth(2023, 1).length, 28);
assert.equal(Sync.datesInMonth(2024, 1).at(-1), "2024-02-29");

const start = Date.UTC(2019, 11, 1);
const end = Date.UTC(2040, 1, 1);
for (let t = start; t <= end; t += 86400000) {
  const id = new Date(t).toISOString().slice(0, 10);
  const week = Sync.sundayWeekId(id);
  assert.ok(week, id);
  assert.equal(Sync.jsWeekday(week), 0, week + " from " + id);
  assert.equal(Sync.firestoreWeekday(week), 7, week);
  assert.equal(localWeekday(week), 0, week);
  assert.ok(week <= id, week + " after " + id);
  const gap = (Date.parse(id + "T00:00:00Z") - Date.parse(week + "T00:00:00Z")) / 86400000;
  assert.ok(gap >= 0 && gap <= 6, id + " gap " + gap);
  assert.equal(Sync.DAY_KEYS[Sync.jsWeekday(id)], Sync.dayKey(id));
}

const grouped = Sync.groupSyncDates(["2020-01-01", "2020-01-05", "2019-12-31", "2040-01-01", "2020-01-01"]);
assert.deepEqual(grouped.months, { "2020-01": ["2020-01-01", "2020-01-05"] });
assert.deepEqual(grouped.weeks, { "2020-01-05": ["2020-01-05"] });
assert.equal(Sync.groupSyncDates(["2024-03-01"]).weeks["2024-02-25"][0], "2024-03-01");

assert.equal(Sync.plusOneHour("09:30"), "10:30");
assert.equal(Sync.plusOneHour("9:05"), "10:05");
assert.equal(Sync.plusOneHour("22:15"), "23:15");
assert.equal(Sync.plusOneHour("23:00"), "23:59");
assert.equal(Sync.plusOneHour("23:30"), "23:59");
assert.equal(Sync.plusOneHour("23:59"), "23:59");
assert.equal(Sync.plusOneHour(""), "");
assert.equal(Sync.plusOneHour("25:00"), "");
assert.equal(Sync.normalizeTime("9:05"), "09:05");

const keptMonth = "교회 행사\n[LP] 09:00 옛 일정\n개인 메모";
const monthLines = ["[LP] 19:00 청년부 예배", "[LP] 메모: 저녁 모임"];
const mergedMonth = Sync.mergeMarkedText(keptMonth, monthLines);
assert.equal(mergedMonth, "교회 행사\n개인 메모\n[LP] 19:00 청년부 예배\n[LP] 메모: 저녁 모임");
const changedMonth = Sync.mergeMarkedText(mergedMonth, ["[LP] 20:00 청년부 예배"]);
assert.equal(changedMonth, "교회 행사\n개인 메모\n[LP] 20:00 청년부 예배");
assert.equal(Sync.mergeMarkedText(changedMonth, []), "교회 행사\n개인 메모");
assert.equal(Sync.mergeMarkedText("[LP] 09:00 옛 일정", []), "");
assert.equal(Sync.mergeMarkedText("", []), "");
assert.equal(Sync.mergeMarkedText("   \n[LP] 만 있던 줄\n  ", []), "");

const originalMonth = {
  goals: "stay",
  days: { "4": "직접 쓴 줄\n[LP] 09:00 옛 일정", "5": "다른 날" }
};
const month1 = Sync.applyMonthDay(originalMonth, "2026-05-04", {
  events: [
    { id: "b", time: "19:00", title: "청년부 예배" },
    { id: "c", time: "", title: "시간 없는 일정" }
  ],
  todos: [{ id: "t", title: "할 일", status: "todo" }],
  memo: "저녁 모임\n둘째 줄"
});
assert.equal(originalMonth.days["4"], "직접 쓴 줄\n[LP] 09:00 옛 일정");
assert.equal(month1.goals, "stay");
assert.equal(month1.days["5"], "다른 날");
assert.equal(month1.days["4"], "직접 쓴 줄\n[LP] 19:00 청년부 예배\n[LP] 시간 없는 일정\n[LP] 메모: 저녁 모임\n[LP] 메모: 둘째 줄");
assert.equal(month1.days["4"].includes("할 일"), false);
const month2 = Sync.applyMonthDay(month1, "2026-05-04", { events: [], todos: [], memo: "" });
assert.equal(month2.days["4"], "직접 쓴 줄");
assert.equal(month2.days["5"], "다른 날");

const keptList = "장보기\n[LP] ☐ 옛 할일\n[LP] ☑ 끝";
const list1 = Sync.mergeMarkedText(keptList, ["[LP] ☐ 새 일", "[LP] ☑ 완료"]);
assert.equal(list1, "장보기\n[LP] ☐ 새 일\n[LP] ☑ 완료");
assert.equal(Sync.mergeMarkedText(list1, []), "장보기");
assert.equal(Sync.todoLines([
  { title: "진행", status: "doing" },
  { title: "대기", status: "todo" },
  { title: "끝", status: "done" }
]).join("\n"), "[LP] ☐ 진행\n[LP] ☐ 대기\n[LP] ☑ 끝");

const own = { id: "e_user", day: "mon", start: "08:00", end: "09:00", text: "내 일정", color: "" };
const oldLp = { id: "lp_2026-05-04_a", day: "mon", start: "09:00", end: "10:00", text: "옛", color: "#5c6f52" };
const otherDay = { id: "lp_2026-05-05_z", day: "tue", start: "11:00", end: "12:00", text: "화요일", color: "#5c6f52" };
const originalWeek = {
  schedule: { sun: { "09": "keep me" } },
  check: { "GET UP": { sun: "✓" } },
  events: [own, oldLp, otherDay],
  dolist: { mon: keptList, tue: "화요일 메모" }
};
const week1 = Sync.applyWeekDay(originalWeek, "2026-05-04", {
  events: [
    { id: "b", time: "19:00", title: "청년부 예배" },
    { id: "late", time: "23:30", title: "늦은 기도" },
    { id: "c", time: "", title: "시간없음" }
  ],
  todos: [
    { id: "t1", title: "새 일", status: "doing" },
    { id: "t2", title: "완료", status: "done" }
  ],
  memo: "메모는 주간 할일 칸에 넣지 않아요"
});
assert.equal(originalWeek.events.length, 3);
assert.equal(originalWeek.dolist.mon, keptList);
assert.deepEqual(week1.schedule, originalWeek.schedule);
assert.deepEqual(week1.check, originalWeek.check);
assert.equal(week1.dolist.tue, "화요일 메모");
assert.equal(week1.dolist.mon, "장보기\n[LP] ☐ 새 일\n[LP] ☑ 완료");
assert.ok(week1.events.some((ev) => ev.id === "e_user" && ev.text === "내 일정"));
assert.ok(!week1.events.some((ev) => ev.id === "lp_2026-05-04_a"));
assert.ok(week1.events.some((ev) => ev.id === "lp_2026-05-05_z" && ev.text === "화요일"));
assert.ok(!week1.events.some((ev) => ev.id === "lp_2026-05-04_c"));
const added = week1.events.find((ev) => ev.id === "lp_2026-05-04_b");
assert.ok(added);
assert.equal(added.day, "mon");
assert.equal(Sync.dayKey("2026-05-04"), "mon");
assert.equal(added.start, "19:00");
assert.equal(added.end, "20:00");
assert.equal(added.text, "청년부 예배");
assert.equal(added.color, "#5c6f52");
assert.deepEqual(Object.keys(added).sort(), ["color", "day", "end", "id", "start", "text"]);
const late = week1.events.find((ev) => ev.id === "lp_2026-05-04_late");
assert.equal(late.start, "23:30");
assert.equal(late.end, "23:59");

const week2 = Sync.applyWeekDay(week1, "2026-05-04", {
  events: [{ id: "b", time: "18:00", title: "청년부 예배 수정" }],
  todos: [],
  memo: ""
});
assert.ok(!week2.events.some((ev) => ev.id === "lp_2026-05-04_late"));
const edited = week2.events.find((ev) => ev.id === "lp_2026-05-04_b");
assert.equal(edited.start, "18:00");
assert.equal(edited.end, "19:00");
assert.equal(edited.text, "청년부 예배 수정");
assert.equal(week2.dolist.mon, "장보기");
assert.ok(week2.events.some((ev) => ev.id === "e_user"));
assert.ok(week2.events.some((ev) => ev.id === "lp_2026-05-05_z"));

const week3 = Sync.applyWeekDay(week2, "2026-05-04", { events: [], todos: [], memo: "" });
assert.ok(!week3.events.some((ev) => String(ev.id).startsWith("lp_2026-05-04_")));
assert.ok(week3.events.some((ev) => ev.id === "e_user"));
assert.ok(week3.events.some((ev) => ev.id === "lp_2026-05-05_z"));
assert.equal(week3.dolist.mon, "장보기");

const payload = Sync.buildPayload(month1, 1700000000000);
assert.deepEqual(Object.keys(payload).sort(), ["data", "updatedAt"]);
assert.equal(typeof payload.data, "string");
assert.equal(typeof payload.updatedAt, "number");
assert.equal(payload.updatedAt, 1700000000000);
assert.ok(Buffer.byteLength(payload.data, "utf8") <= Sync.MAX_DATA_BYTES);
const round = JSON.parse(payload.data);
assert.equal(round.updatedAt, undefined);
assert.equal(round.days["4"].includes("[LP] 19:00 청년부 예배"), true);
assert.equal(Sync.buildPayload({ days: { "1": "가".repeat(40000) } }, 1), null);

const bad = Sync.parseStored({ data: "{", updatedAt: 1 });
assert.equal(bad.ok, false);
const empty = Sync.parseStored({});
assert.equal(empty.ok, true);
assert.deepEqual(empty.value, {});

assert.match(Sync.explainError({ code: "auth/unauthorized-domain" }, "pep"), /sketchkim-hub\.github\.io/);
assert.match(Sync.explainError({ code: "auth/unauthorized-domain" }, "pep"), /pepnote-jsq/);
assert.match(Sync.explainError({ code: "auth/operation-not-allowed" }, "life"), /deungbul-app/);
assert.match(Sync.explainError({ code: "auth/operation-not-allowed" }, "pep"), /pepnote-jsq/);
assert.match(Sync.explainError({ code: "auth/popup-blocked" }), /팝업/);
assert.match(Sync.explainError({ code: "permission-denied" }), /App Check|보안 규칙/);
assert.match(Sync.NATIVE_NOTE, /웹 버전/);
assert.match(Sync.statusHtml(), /Google로 펩노트 연결/);
assert.match(Sync.statusHtml(), /펩노트 연결 \(Google\)/);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="pepnote-sync\.js"><\/script>/);
assert.match(html, /href="https:\/\/pepnote-jsq\.web\.app"/);
assert.match(html, /target="_blank"/);
assert.match(html, /rel="noopener noreferrer"/);
assert.match(html, /펩노트/);
assert.match(html, /id="googleSignIn"/);
assert.match(html, /Google로 로그인/);
assert.match(html, /GoogleAuthProvider|PepnoteSync\.install/);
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
assert.match(sw, /pepnote-sync\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v15/);

assert.equal(Sync.dateFromWeekDay("2024-02-25", "sun"), "2024-02-25");
assert.equal(Sync.dateFromWeekDay("2024-02-25", "fri"), "2024-03-01");
assert.equal(Sync.dateFromWeekDay("2024-02-25", "sat"), "2024-03-02");
assert.equal(Sync.dateFromWeekDay("2024-12-29", "sun"), "2024-12-29");
assert.equal(Sync.dateFromWeekDay("2024-12-29", "wed"), "2025-01-01");
assert.deepEqual(Sync.weekIdsForDates(["2024-03-01", "2024-03-02", "2024-03-03"]), ["2024-02-25", "2024-03-03"]);
assert.equal(Sync.sundayWeekId("2024-03-01"), "2024-02-25");

assert.equal(Sync.isDoneDolistLine("✓ 기도"), true);
assert.equal(Sync.isDoneDolistLine("  ✔ 심방"), true);
assert.equal(Sync.isDoneDolistLine("☑ 완료"), true);
assert.equal(Sync.isDoneDolistLine("[x] 체크"), true);
assert.equal(Sync.isDoneDolistLine("[X] 대문자"), true);
assert.equal(Sync.isDoneDolistLine("v 영어표시"), true);
assert.equal(Sync.isDoneDolistLine("V 대문자브이"), true);
assert.equal(Sync.isDoneDolistLine("기도"), false);
assert.equal(Sync.isDoneDolistLine("victory"), false);
assert.equal(Sync.isDoneDolistLine("[LP] ☑ 라이프플래너"), false);
assert.equal(Sync.dolistTitle("✓ 기도"), "기도");
assert.equal(Sync.dolistTitle("[x] 체크"), "체크");
assert.equal(Sync.dolistTitle("장보기"), "장보기");

const boundaryWeek = {
  data: JSON.stringify({
    schedule: { sun: { "09": "다른 칸은 무시" } },
    dolist: {
      sun: "주일 준비\n[LP] ☐ 라이프 할일\n\n✓ 주일 마침",
      fri: "  [LP] ☑ 공백 있는 LP는 사용자 줄\n3월 심방\n[x] 3월 완료",
      sat: "[LP] ☐ 토요일 LP만"
    }
  }),
  updatedAt: 1
};
const extracted = Sync.extractPepDolist(boundaryWeek, "2024-02-25");
assert.deepEqual(Object.keys(extracted).sort(), ["2024-02-25", "2024-03-01"]);
assert.equal(extracted["2024-02-25"].length, 2);
assert.equal(extracted["2024-02-25"][0].title, "주일 준비");
assert.equal(extracted["2024-02-25"][0].done, false);
assert.equal(extracted["2024-02-25"][0].line, "주일 준비");
assert.equal(extracted["2024-02-25"][0].occurrence, 0);
assert.equal(extracted["2024-02-25"][1].title, "주일 마침");
assert.equal(extracted["2024-02-25"][1].done, true);
assert.equal(extracted["2024-02-25"][1].line, "✓ 주일 마침");
assert.equal(extracted["2024-02-25"][1].occurrence, 0);
assert.equal(extracted["2024-03-01"].length, 3);
assert.equal(extracted["2024-03-01"][0].title, "[LP] ☑ 공백 있는 LP는 사용자 줄");
assert.equal(extracted["2024-03-01"][1].title, "3월 심방");
assert.equal(extracted["2024-03-01"][2].done, true);
assert.equal(extracted["2024-03-02"], undefined);
assert.equal(JSON.stringify(extracted).includes("다른 칸은 무시"), false);
assert.deepEqual(Sync.extractPepDolist(boundaryWeek, "2024-02-26"), {});

Sync.clearPepDolist();
const session = Sync.pepDolistSession();
assert.equal(Sync.applyPepWeekDoc("2024-02-25", boundaryWeek, session), true);
assert.equal(Sync.getPepDolist("2024-03-01").length, 3);
assert.equal(Sync.pepHasDolist("2024-03-01"), true);
assert.equal(Sync.pepHasDolist("2024-03-02"), false);

const editedWeek = {
  dolist: {
    sun: "주일 준비 수정",
    fri: "3월 심방"
  }
};
assert.equal(Sync.applyPepWeekDoc("2024-02-25", editedWeek, session), true);
assert.equal(Sync.getPepDolist("2024-02-25").length, 1);
assert.equal(Sync.getPepDolist("2024-02-25")[0].title, "주일 준비 수정");
assert.equal(Sync.getPepDolist("2024-03-01").length, 1);
assert.equal(Sync.getPepDolist("2024-03-01")[0].title, "3월 심방");

assert.equal(Sync.applyPepWeekDoc("2024-02-25", { dolist: { sun: "", fri: "" } }, session), true);
assert.equal(Sync.getPepDolist("2024-02-25").length, 0);
assert.equal(Sync.getPepDolist("2024-03-01").length, 0);

Sync.applyPepWeekDoc("2024-02-25", editedWeek, session);
assert.equal(Sync.pepHasDolist("2024-03-01"), true);
const stale = Sync.pepDolistSession();
Sync.clearPepDolist();
assert.equal(Sync.getPepDolist("2024-03-01").length, 0);
assert.equal(Sync.pepHasDolist("2024-02-25"), false);
assert.equal(Sync.applyPepWeekDoc("2024-02-25", editedWeek, stale), false);
assert.equal(Sync.getPepDolist("2024-03-01").length, 0);

const hostile = Sync.pepDolistGroupHtml("2024-03-01", [
  { title: '<script>alert(1)</script>', done: false },
  { title: '심방 "방문" & 기도', done: true }
]);
assert.equal(hostile.includes("<script>"), false);
assert.match(hostile, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.match(hostile, /심방 &quot;방문&quot; &amp; 기도/);
assert.match(hostile, /펩노트/);
assert.match(hostile, /펩노트에서 해 주세요/);
assert.match(hostile, /done-text2/);
assert.equal(Sync.pepDolistGroupHtml("2024-03-01", []), "");

assert.match(html, /pepHasTodo/);
assert.match(html, /pepDolistModal/);
assert.match(html, /refreshPepCalendarUi/);
assert.match(html, /clearPepDolist/);
assert.match(html, /stopPepWatch/);
assert.match(html, /watchPepWeeks/);
assert.match(html, /bindPepDolistUi/);
assert.match(html, /pepCanEditDolist/);
assert.match(html, /onPepPro/);
assert.match(readFileSync(path.join(root, "pepnote-sync.js"), "utf8"), /onSnapshot/);
assert.match(readFileSync(path.join(root, "pepnote-sync.js"), "utf8"), /profile/);
assert.match(readFileSync(path.join(root, "pepnote-sync.js"), "utf8"), /runTransaction/);
assert.match(Sync.statusHtml(), /캘린더에서 함께 볼 수 있어요/);

assert.equal(Sync.toggleDolistLine("기도"), "✓ 기도");
assert.equal(Sync.toggleDolistLine("✓ 기도"), "기도");
assert.equal(Sync.toggleDolistLine("  ✔ 심방"), "심방");
assert.equal(Sync.toggleDolistLine("☑ 완료"), "완료");
assert.equal(Sync.toggleDolistLine("[x] 체크"), "체크");
assert.equal(Sync.toggleDolistLine("[X] 대문자"), "대문자");
assert.equal(Sync.toggleDolistLine("v 영어표시"), "영어표시");
assert.equal(Sync.toggleDolistLine("[LP] ☐ 라이프"), "[LP] ☐ 라이프");
assert.equal(Sync.rewriteDolistLine("기도", "저녁 기도"), "저녁 기도");
assert.equal(Sync.rewriteDolistLine("✓ 기도", "저녁 기도"), "✓ 저녁 기도");
assert.equal(Sync.rewriteDolistLine("기도", "   "), null);
assert.equal(Sync.rewriteDolistLine("기도", "[LP] 가로채기"), null);
assert.equal(Sync.normalizePepDolistTitle("[LP] 안 됨"), "");
assert.equal(Sync.findDolistOccurrence("장보기\n기도\n장보기", "장보기", 0), 0);
assert.equal(Sync.findDolistOccurrence("장보기\n기도\n장보기", "장보기", 1), 2);
assert.equal(Sync.findDolistOccurrence("장보기\n기도\n장보기", "장보기", 2), -1);
assert.equal(Sync.findDolistOccurrence("장보기", "없는 줄", 0), -1);

const weekBase = {
  schedule: { sun: { "09": "keep me" } },
  check: { "GET UP": { sun: "✓" } },
  highlight: "그대로",
  events: [{ id: "e_user", day: "mon", start: "08:00", end: "09:00", text: "내 일정", color: "" }],
  dolist: {
    sun: "주일 준비\n[LP] ☐ 라이프 할일\n주일 준비\n✓ 주일 마침",
    fri: "3월 심방"
  }
};
const weekBefore = JSON.stringify(weekBase);

const toggled = Sync.applyPepDolistOp(weekBase, "2024-02-25", {
  type: "toggle",
  line: "주일 준비",
  occurrence: 1
});
assert.equal(toggled.ok, true);
assert.equal(JSON.stringify(weekBase), weekBefore);
assert.equal(toggled.obj.dolist.sun, "주일 준비\n[LP] ☐ 라이프 할일\n✓ 주일 준비\n✓ 주일 마침");
assert.equal(toggled.obj.dolist.fri, "3월 심방");
assert.deepEqual(toggled.obj.schedule, weekBase.schedule);
assert.deepEqual(toggled.obj.check, weekBase.check);
assert.equal(toggled.obj.highlight, "그대로");
assert.deepEqual(toggled.obj.events, weekBase.events);

const unchecked = Sync.applyPepDolistOp(toggled.obj, "2024-02-25", {
  type: "toggle",
  line: "✓ 주일 마침",
  occurrence: 0
});
assert.equal(unchecked.ok, true);
assert.equal(unchecked.obj.dolist.sun, "주일 준비\n[LP] ☐ 라이프 할일\n✓ 주일 준비\n주일 마침");

const editedLine = Sync.applyPepDolistOp(weekBase, "2024-02-25", {
  type: "edit",
  line: "주일 준비",
  occurrence: 0,
  title: "주일 준비 수정"
});
assert.equal(editedLine.ok, true);
assert.equal(editedLine.obj.dolist.sun, "주일 준비 수정\n[LP] ☐ 라이프 할일\n주일 준비\n✓ 주일 마침");
assert.equal(editedLine.obj.highlight, "그대로");

const deleted = Sync.applyPepDolistOp(weekBase, "2024-02-25", {
  type: "delete",
  line: "주일 준비",
  occurrence: 0
});
assert.equal(deleted.ok, true);
assert.equal(deleted.obj.dolist.sun, "[LP] ☐ 라이프 할일\n주일 준비\n✓ 주일 마침");
assert.equal(deleted.obj.dolist.sun.includes("[LP] ☐ 라이프 할일"), true);

const addedLine = Sync.applyPepDolistOp(weekBase, "2024-03-01", {
  type: "add",
  title: "금요일 추가"
});
assert.equal(addedLine.ok, true);
assert.equal(addedLine.obj.dolist.fri, "3월 심방\n금요일 추가");
assert.equal(addedLine.obj.dolist.sun, weekBase.dolist.sun);
assert.equal(addedLine.obj.highlight, "그대로");

const missing = Sync.applyPepDolistOp(weekBase, "2024-02-25", {
  type: "toggle",
  line: "주일 준비",
  occurrence: 5
});
assert.equal(missing.ok, false);
assert.equal(missing.reason, "not-found");
assert.equal(missing.obj, weekBase);

const staleText = Sync.applyPepDolistOp({
  dolist: { sun: "다른 내용" },
  highlight: "그대로"
}, "2024-02-25", {
  type: "edit",
  line: "주일 준비",
  occurrence: 0,
  title: "바꾸면 안 됨"
});
assert.equal(staleText.ok, false);
assert.equal(staleText.reason, "not-found");

const lpBlocked = Sync.applyPepDolistOp(weekBase, "2024-02-25", {
  type: "delete",
  line: "[LP] ☐ 라이프 할일",
  occurrence: 0
});
assert.equal(lpBlocked.ok, false);
assert.equal(lpBlocked.reason, "not-found");
assert.equal(weekBase.dolist.sun.includes("[LP] ☐ 라이프 할일"), true);

const created = Sync.applyPepDolistOp({}, "2024-03-02", { type: "add", title: "토요일 첫 줄" });
assert.equal(created.ok, true);
assert.deepEqual(Sync.newWeekDolistDoc("sat", created.line), { dolist: { sat: "토요일 첫 줄" } });
assert.deepEqual(created.obj, { dolist: { sat: "토요일 첫 줄" } });

const locked = Sync.applyPepDolistOp({ dolist: ["배열"] }, "2024-02-25", { type: "add", title: "안 됨" });
assert.equal(locked.ok, false);
assert.equal(locked.reason, "locked");

assert.equal(Sync.isPepPro(null, null), false);
assert.equal(Sync.isPepPro({}, null), false);
assert.equal(Sync.isPepPro({ data: "", updatedAt: 1 }, null), false);
assert.equal(Sync.isPepPro({ updatedAt: 1 }, null), false);
assert.equal(Sync.isPepPro({ data: JSON.stringify({ name: "없음" }), updatedAt: 1 }, null), false);
assert.equal(Sync.isPepPro({ data: JSON.stringify({ pro: { active: false, source: "play", updatedAt: 1 } }), updatedAt: 1 }, null), false);
assert.equal(Sync.isPepPro({ data: JSON.stringify({ pro: { active: true, source: "play", updatedAt: 1 } }), updatedAt: 1 }, null), true);
assert.equal(Sync.isPepPro({ data: JSON.stringify({ pro: { active: true, source: "webtest", updatedAt: 2 } }), updatedAt: 2 }, { email: "other@gmail.com", emailVerified: true }), true);
assert.equal(Sync.pepMetaIsPro({ data: "{", updatedAt: 1 }), false);
assert.equal(Sync.isPepPro(null, { email: "sketchkim@gmail.com", emailVerified: true }), true);
assert.equal(Sync.isPepPro({ data: JSON.stringify({}), updatedAt: 1 }, { email: "SketchKim@gmail.com", emailVerified: true }), true);
assert.equal(Sync.isPepPro(null, { email: "sketchkim@gmail.com", emailVerified: false }), false);
assert.equal(Sync.isPepPro(null, { email: "other@gmail.com", emailVerified: true }), false);
assert.equal(Sync.pepUserIsWebTestPro({ email: "sketchkim@gmail.com", emailVerified: true }), true);
assert.equal(Sync.STALE_DOLIST_TOAST, "펩노트에서 바뀐 내용이 있어 다시 불러왔어요");
assert.equal(Sync.isPepProNow(), false);
assert.equal(Sync.pepCanEdit(), false);

const dupWeek = {
  data: JSON.stringify({ dolist: { sun: "같은 줄\n같은 줄" } }),
  updatedAt: 1
};
const dups = Sync.extractPepDolist(dupWeek, "2024-02-25")["2024-02-25"];
assert.equal(dups.length, 2);
assert.equal(dups[0].occurrence, 0);
assert.equal(dups[1].occurrence, 1);
assert.equal(dups[0].line, "같은 줄");

const proHtml = Sync.pepDolistGroupHtml("2024-03-01", [
  { title: "심방", done: false, line: "심방", occurrence: 0 }
], { pro: true });
assert.match(proHtml, /data-pep-toggle/);
assert.match(proHtml, /data-pep-edit/);
assert.match(proHtml, /data-pep-del/);
assert.match(proHtml, /data-pep-add/);
assert.match(proHtml, /여기서 체크하고 고칠 수 있어요/);
assert.equal(proHtml.includes("읽기만 할 수 있어요"), false);
assert.match(hostile, /펩노트 Pro 기능이에요/);
assert.equal(Sync.pepDolistGroupHtml("2024-03-01", [], { pro: true }).includes("data-pep-add"), true);
assert.equal(Sync.pepDolistGroupHtml("2024-03-01", [], { pro: false }), "");

console.log("verify-pepnote-sync: ok");
