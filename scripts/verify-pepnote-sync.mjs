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
assert.match(sw, /deungbul-cache-v31/);
assert.doesNotMatch(sw, /deungbul-cache-v30/);
assert.doesNotMatch(sw, /deungbul-cache-v28/);
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.match(sw, /pepnote-sync\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v15/);

console.log("verify-pepnote-sync: ok");
