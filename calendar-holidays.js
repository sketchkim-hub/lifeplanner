/* 한국 공휴일.
   설날·부처님오신날·추석 양력 날짜는 calendar-holidays-data.js 에만 있다.
   그 표에 없는 해는 음력 명절을 추정하지 않고, 양력 공휴일과 그 해 법령의 대체공휴일만 보여 준다.
   임시공휴일은 정부가 지정한 뒤에 데이터 파일 announced 에 직접 넣어야 한다. 여기서 만들지 않는다.

   대체공휴일 (관공서의 공휴일에 관한 규정 제3조)
   - 2021-08-04 전문개정: 삼일절·광복절·개천절·한글날·어린이날이 토·일이면,
     설·추석 연휴가 일요일이거나 다른 공휴일과 겹치면 다음 첫 비공휴일.
   - 2023-05-04 개정: 부처님오신날·기독탄신일도 토·일·겹침 대체. (인사혁신처 2023-03-15 보도)
   - 2026-05-01 이후 (대통령령 제36290호): 노동절·제헌절도 같은 대체. 신정·현충일·선거일·임시공휴일은 대체 대상이 아님.
   - 설·추석은 토요일과 겹치는 것만으로는 대체가 생기지 않고, 일요일 또는 평일의 다른 공휴일과 겹칠 때 생긴다.
   - 같은 날의 공휴일 둘은 대체공휴일 하루다 (2025-05-05 어린이날·부처님오신날 → 05-06).
   - 서로 다른 날이 같은 대체일로 모이면 그 다음 비공휴일까지 쉰다 (제3조 제2항).
   - 2021-08-04 이전 날짜는 대체공휴일을 계산하지 않는다.

   제헌절은 2008년부터 공휴일에서 빠졌고, 2026-05-11부터 다시 공휴일이다.
   5월 1일은 2026-04-30까지 근로자의 날 제정에 관한 법률의 근로자 유급휴일(관공서 공휴일 아님, 대체 없음)이고,
   2026-05-01부터 관공서 공휴일인 노동절이다.
*/
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CalendarHolidays = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const RULE_2021 = "2021-08-04";
  const RULE_2023 = "2023-05-04";
  const LABOUR_PUBLIC = "2026-05-01";
  const CONSTITUTION_PUBLIC = "2026-05-11";

  const WEEKEND_2021 = ["independence", "liberation", "foundation", "hangul", "children"];
  const WEEKEND_2023 = WEEKEND_2021.concat(["buddha", "christmas"]);
  const WEEKEND_2026 = WEEKEND_2023.concat(["constitution", "labour"]);
  const SUNDAY_ONLY = ["seollal", "chuseok"];

  function setOf(list) {
    const out = {};
    list.forEach((id) => { out[id] = true; });
    return out;
  }

  function rulesFor(date) {
    if (date < RULE_2021) return null;
    const weekend = date >= LABOUR_PUBLIC ? WEEKEND_2026 : date >= RULE_2023 ? WEEKEND_2023 : WEEKEND_2021;
    const overlap = weekend.concat(SUNDAY_ONLY);
    return {
      weekend: setOf(weekend),
      sundayOnly: setOf(SUNDAY_ONLY),
      overlap: setOf(overlap)
    };
  }

  function dataPack() {
    if (root.CalendarHolidayData) return root.CalendarHolidayData;
    if (typeof require === "function") {
      try {
        const loaded = require("./calendar-holidays-data.js");
        root.CalendarHolidayData = loaded;
        return loaded;
      } catch (e) { /* 브라우저에서는 require 가 없다 */ }
    }
    return { lunar: {}, announced: [], lunarFrom: 0, lunarTo: 0 };
  }

  function parseISO(iso) {
    const parts = String(iso || "").split("-");
    if (parts.length !== 3) return NaN;
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return NaN;
    return Date.UTC(y, m - 1, d);
  }

  function formatUTC(ms) {
    const date = new Date(ms);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, "0");
    const d = String(date.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function addDays(iso, n) {
    const ms = parseISO(iso);
    if (!Number.isFinite(ms)) return "";
    return formatUTC(ms + n * 86400000);
  }

  function weekday(iso) {
    const ms = parseISO(iso);
    if (!Number.isFinite(ms)) return -1;
    return new Date(ms).getUTCDay();
  }

  function isSaturday(iso) {
    return weekday(iso) === 6;
  }

  function isSunday(iso) {
    return weekday(iso) === 0;
  }

  function item(date, rule, name, short, kind) {
    return { date: date, rule: rule, name: name, short: short || name, kind: kind };
  }

  function solarItems(year) {
    const y = String(year);
    const list = [
      item(y + "-01-01", "newyear", "신정", "신정", "public"),
      item(y + "-03-01", "independence", "삼일절", "삼일절", "public"),
      item(y + "-05-05", "children", "어린이날", "어린이날", "public"),
      item(y + "-06-06", "memorial", "현충일", "현충일", "public"),
      item(y + "-08-15", "liberation", "광복절", "광복절", "public"),
      item(y + "-10-03", "foundation", "개천절", "개천절", "public"),
      item(y + "-10-09", "hangul", "한글날", "한글날", "public"),
      item(y + "-12-25", "christmas", "기독탄신일", "기독탄신일", "public")
    ];
    const constitution = y + "-07-17";
    if ((year >= 1949 && year <= 2007) || constitution >= CONSTITUTION_PUBLIC) {
      list.push(item(constitution, "constitution", "제헌절", "제헌절", "public"));
    }
    const labour = y + "-05-01";
    if (labour >= LABOUR_PUBLIC) {
      list.push(item(labour, "labour", "노동절", "노동절", "public"));
    } else if (labour >= "1994-05-01") {
      list.push(item(labour, "", "근로자의 날", "근로자의 날", "worker"));
    }
    return list;
  }

  function lunarItems(year) {
    const pack = dataPack();
    const row = pack.lunar && pack.lunar[year];
    if (!row || !row.seollal || !row.buddha || !row.chuseok) return [];
    return [
      item(addDays(row.seollal, -1), "seollal", "설날 연휴", "설연휴", "lunar"),
      item(row.seollal, "seollal", "설날", "설날", "lunar"),
      item(addDays(row.seollal, 1), "seollal", "설날 연휴", "설연휴", "lunar"),
      item(row.buddha, "buddha", "부처님오신날", "부처님오신날", "lunar"),
      item(addDays(row.chuseok, -1), "chuseok", "추석 연휴", "추석연휴", "lunar"),
      item(row.chuseok, "chuseok", "추석", "추석", "lunar"),
      item(addDays(row.chuseok, 1), "chuseok", "추석 연휴", "추석연휴", "lunar")
    ];
  }

  function announcedItems(year) {
    const pack = dataPack();
    const rows = Array.isArray(pack.announced) ? pack.announced : [];
    const prefix = String(year) + "-";
    const list = [];
    rows.forEach((row) => {
      if (!row || typeof row.date !== "string" || row.date.indexOf(prefix) !== 0) return;
      list.push(item(row.date, "", row.name, row.short || row.name, row.kind || "temporary"));
    });
    return list;
  }

  /* 대체공휴일이 같은 날로 겹치면 그 다음 비공휴일까지 포함한다.
     triggers: [{date, name}] 이미 '날짜당 하나'로 묶인 목록.
     isBlocked(date) 는 일요일과 원래 공휴일. */
  function assignSubstitutes(triggers, isBlocked) {
    const grouped = {};
    triggers.forEach((trigger) => {
      let cursor = addDays(trigger.date, 1);
      while (cursor && (isSaturday(cursor) || isBlocked(cursor))) cursor = addDays(cursor, 1);
      if (!cursor) return;
      if (!grouped[cursor]) grouped[cursor] = [];
      grouped[cursor].push(trigger);
    });
    const out = [];
    Object.keys(grouped).sort().forEach((date) => {
      const group = grouped[date];
      const reason = uniqueNames(group);
      out.push({ date: date, reason: reason, names: group.map((g) => g.name) });
      if (group.length > 1) {
        let extra = addDays(date, 1);
        while (extra && (isSaturday(extra) || isBlocked(extra))) extra = addDays(extra, 1);
        if (extra) out.push({ date: extra, reason: reason, names: group.map((g) => g.name) });
      }
    });
    return out;
  }

  function uniqueNames(group) {
    const seen = {};
    const names = [];
    group.forEach((trigger) => {
      String(trigger.name || "").split("·").forEach((part) => {
        if (!part || seen[part]) return;
        seen[part] = true;
        names.push(part);
      });
    });
    return names.join("·");
  }

  const yearCache = {};

  function buildYear(year) {
    const y = Number(year);
    if (!Number.isInteger(y)) return {};
    if (yearCache[y]) return yearCache[y];
    const base = solarItems(y).concat(lunarItems(y)).concat(announcedItems(y));
    const blocked = {};
    base.forEach((entry) => {
      if (entry.kind === "worker") return;
      blocked[entry.date] = true;
    });
    function isBlocked(date) {
      return isSunday(date) || !!blocked[date];
    }

    function reasonName(entry) {
      if (entry.rule === "seollal") return "설날";
      if (entry.rule === "chuseok") return "추석";
      return entry.name;
    }
    const byDate = {};
    base.forEach((entry) => {
      const rules = rulesFor(entry.date);
      if (!rules || !entry.rule) return;
      const day = weekday(entry.date);
      let hit = false;
      if ((day === 6 || day === 0) && rules.weekend[entry.rule]) hit = true;
      if (day === 0 && rules.sundayOnly[entry.rule]) hit = true;
      if (day !== 0 && day !== 6 && rules.overlap[entry.rule]) {
        const others = base.filter((other) => other !== entry && other.date === entry.date && other.kind !== "worker");
        if (others.length) hit = true;
      }
      if (!hit) return;
      if (!byDate[entry.date]) byDate[entry.date] = [];
      byDate[entry.date].push(reasonName(entry));
    });
    const triggers = Object.keys(byDate).sort().map((date) => ({
      date: date,
      name: uniqueNames(byDate[date].map((name) => ({ name: name })))
    }));
    const substitutes = assignSubstitutes(triggers, isBlocked);

    const map = {};
    function push(entry) {
      if (!entry.date) return;
      if (!map[entry.date]) map[entry.date] = [];
      map[entry.date].push({
        name: entry.name,
        short: entry.short,
        kind: entry.kind
      });
    }
    base.forEach(push);
    substitutes.forEach((sub) => {
      const name = "대체공휴일(" + sub.reason + ")";
      const already = map[sub.date] && map[sub.date].some((entry) => entry.kind === "substitute" && entry.name === name);
      if (already) return;
      push({
        date: sub.date,
        name: name,
        short: "대체공휴일",
        kind: "substitute"
      });
    });
    yearCache[y] = map;
    return map;
  }

  function on(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return [];
    const map = buildYear(Number(iso.slice(0, 4)));
    return (map[iso] || []).slice();
  }

  function names(iso) {
    return on(iso).map((entry) => entry.name).join(" · ");
  }

  function yearEntries(year) {
    const map = buildYear(Number(year));
    return Object.keys(map).sort().map((date) => ({
      date: date,
      names: map[date].map((entry) => entry.name),
      label: map[date].map((entry) => entry.name).join(" · "),
      kinds: map[date].map((entry) => entry.kind)
    }));
  }

  function hasLunarData(year) {
    const pack = dataPack();
    return !!(pack.lunar && pack.lunar[Number(year)]);
  }

  return {
    RULE_2021,
    RULE_2023,
    LABOUR_PUBLIC,
    CONSTITUTION_PUBLIC,
    addDays,
    weekday,
    isSaturday,
    isSunday,
    assignSubstitutes,
    on,
    names,
    yearEntries,
    hasLunarData,
    buildYear
  };
});
