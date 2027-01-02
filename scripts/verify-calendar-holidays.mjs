/**
 * Korean public holidays on the calendar.
 * Lunar dates come from the bundled table (KASI / 월력요항). Years outside
 * that table keep fixed solar holidays and do not invent 설날 or 추석.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Holidays = require(path.join(root, "calendar-holidays.js"));

for (const file of ["calendar-holidays.js", "calendar-holidays-data.js"]) {
  const checked = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  assert.equal(checked.status, 0, checked.stderr);
}

function label(iso) {
  return Holidays.names(iso);
}
function has(iso, name) {
  assert.ok(Holidays.on(iso).some((entry) => entry.name === name || entry.name.includes(name)), iso + " missing " + name + " got " + label(iso));
}
function absent(iso) {
  assert.deepEqual(Holidays.on(iso), [], iso + " should not be a holiday, got " + label(iso));
}

assert.equal(Holidays.weekday("2026-01-01"), 4);
assert.equal(Holidays.isSunday("2026-03-01"), true);
assert.equal(Holidays.isSaturday("2026-06-06"), true);
assert.equal(Holidays.hasLunarData(2026), true);
assert.equal(Holidays.hasLunarData(2031), false);

has("2025-01-01", "신정");
has("2025-01-27", "임시공휴일");
has("2025-01-28", "설날 연휴");
has("2025-01-29", "설날");
has("2025-01-30", "설날 연휴");
absent("2025-01-31");
has("2025-03-01", "삼일절");
absent("2025-03-02");
has("2025-03-03", "대체공휴일(삼일절)");
has("2025-05-01", "근로자의 날");
absent("2025-05-02");
assert.deepEqual(Holidays.on("2025-05-05").map((entry) => entry.name), ["어린이날", "부처님오신날"]);
has("2025-05-06", "대체공휴일(어린이날·부처님오신날)");
absent("2025-05-07");
has("2025-06-03", "제21대 대통령선거");
has("2025-06-06", "현충일");
absent("2025-07-17");
has("2025-08-15", "광복절");
has("2025-10-03", "개천절");
has("2025-10-05", "추석 연휴");
has("2025-10-06", "추석");
has("2025-10-07", "추석 연휴");
has("2025-10-08", "대체공휴일(추석)");
has("2025-10-09", "한글날");
has("2025-12-25", "기독탄신일");

const year2026 = [
  ["2026-01-01", "신정"],
  ["2026-02-16", "설날 연휴"],
  ["2026-02-17", "설날"],
  ["2026-02-18", "설날 연휴"],
  ["2026-03-01", "삼일절"],
  ["2026-03-02", "대체공휴일(삼일절)"],
  ["2026-05-01", "노동절"],
  ["2026-05-05", "어린이날"],
  ["2026-05-24", "부처님오신날"],
  ["2026-05-25", "대체공휴일(부처님오신날)"],
  ["2026-06-03", "제9회 전국동시지방선거"],
  ["2026-06-06", "현충일"],
  ["2026-07-17", "제헌절"],
  ["2026-08-15", "광복절"],
  ["2026-08-17", "대체공휴일(광복절)"],
  ["2026-09-24", "추석 연휴"],
  ["2026-09-25", "추석"],
  ["2026-09-26", "추석 연휴"],
  ["2026-10-03", "개천절"],
  ["2026-10-05", "대체공휴일(개천절)"],
  ["2026-10-09", "한글날"],
  ["2026-12-25", "기독탄신일"]
];
assert.deepEqual(
  Holidays.yearEntries(2026).map((entry) => [entry.date, entry.label]),
  year2026
);
absent("2026-08-16");
assert.equal(Holidays.isSunday("2026-08-16"), true);
absent("2026-09-27");
absent("2026-06-07");
absent("2026-06-08");

has("2024-02-09", "설날 연휴");
has("2024-02-10", "설날");
has("2024-02-11", "설날 연휴");
has("2024-02-12", "대체공휴일(설날)");
has("2024-04-10", "제22대 국회의원선거");
has("2024-05-05", "어린이날");
has("2024-05-06", "대체공휴일(어린이날)");
has("2024-05-15", "부처님오신날");
has("2024-09-16", "추석 연휴");
has("2024-09-17", "추석");
has("2024-09-18", "추석 연휴");
absent("2024-09-19");
has("2024-10-01", "임시공휴일");
absent("2024-07-17");
has("2024-05-01", "근로자의 날");

has("2027-02-06", "설날 연휴");
has("2027-02-07", "설날");
has("2027-02-08", "설날 연휴");
has("2027-02-09", "대체공휴일(설날)");
has("2027-03-01", "삼일절");
absent("2027-03-02");
has("2027-05-01", "노동절");
has("2027-05-03", "대체공휴일(노동절)");
has("2027-05-05", "어린이날");
has("2027-05-13", "부처님오신날");
has("2027-06-06", "현충일");
absent("2027-06-07");
has("2027-07-17", "제헌절");
has("2027-07-19", "대체공휴일(제헌절)");
has("2027-08-15", "광복절");
has("2027-08-16", "대체공휴일(광복절)");
has("2027-09-14", "추석 연휴");
has("2027-09-15", "추석");
has("2027-09-16", "추석 연휴");
absent("2027-09-17");
has("2027-10-03", "개천절");
has("2027-10-04", "대체공휴일(개천절)");
has("2027-10-09", "한글날");
has("2027-10-11", "대체공휴일(한글날)");
has("2027-12-25", "기독탄신일");
has("2027-12-27", "대체공휴일(기독탄신일)");

has("2028-01-26", "설날 연휴");
has("2028-01-27", "설날");
has("2028-10-03", "개천절");
has("2028-10-03", "추석");
has("2028-10-05", "대체공휴일(개천절·추석)");
absent("2028-10-06");
has("2028-04-12", "제23대 국회의원선거");
has("2029-05-05", "어린이날");
has("2029-05-07", "대체공휴일(어린이날)");
has("2029-05-20", "부처님오신날");
has("2029-05-21", "대체공휴일(부처님오신날)");
has("2029-09-24", "대체공휴일(추석)");
has("2030-02-03", "설날");
has("2030-02-05", "대체공휴일(설날)");
has("2030-05-06", "대체공휴일(어린이날)");

has("2007-07-17", "제헌절");
absent("2008-07-17");
absent("2015-07-17");

const outside = Holidays.yearEntries(2031);
assert.equal(outside.some((entry) => entry.names.some((name) => /설|추석|부처님/.test(name))), false);
has("2031-01-01", "신정");
has("2031-03-01", "삼일절");
has("2031-05-01", "노동절");
has("2031-07-17", "제헌절");
absent("2031-01-23");

const stacked = Holidays.assignSubstitutes(
  [
    { date: "2026-08-15", name: "광복절" },
    { date: "2026-08-16", name: "다른날" }
  ],
  (date) => date === "2026-08-16"
);
assert.deepEqual(stacked.map((row) => row.date), ["2026-08-17", "2026-08-18"]);

const data = readFileSync(path.join(root, "calendar-holidays-data.js"), "utf8");
const logic = readFileSync(path.join(root, "calendar-holidays.js"), "utf8");
assert.match(data, /임시공휴일/);
assert.match(data, /직접 추가/);
assert.match(data, /astro\.kasi\.re\.kr/);
assert.match(data, /관공서의 공휴일/);
assert.match(logic, /임시공휴일/);
assert.match(logic, /추정하지 않/);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
assert.match(html, /<script src="calendar-holidays-data\.js"><\/script>/);
assert.match(html, /<script src="calendar-holidays\.js"><\/script>/);
assert.match(html, /cal-legend-hol">공휴일/);
assert.match(html, /CalendarHolidays\.on/);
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
assert.match(sw, /\.\/calendar-holidays\.js/);
assert.match(sw, /\.\/calendar-holidays-data\.js/);
assert.doesNotMatch(sw, /deungbul-cache-v13/);

console.log("verify-calendar-holidays: ok");
console.log("2026", year2026.map((row) => row.join(" ")).join(" | "));
