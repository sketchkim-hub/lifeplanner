/* 펩노트(pepnote-jsq)로 캘린더를 한 방향 전송하고,
   앱 안 펩노트 화면이 같은 월간·주간 문서에 칸을 저장할 수 있게 해요.
   라이프플래너 일정·할 일·메모는 펩노트로만 보내고,
   월간 days / 주간 events·dolist 안에서 [LP] 줄과 lp_ 일정만 갈아끼웁니다.
   캘린더는 펩노트 DO LIST를 보여 주고, 라이프플래너 기록에는 넣지 않아요.
   펩노트 Pro만 캘린더에서 DO LIST를 체크·수정·추가·삭제할 수 있고,
   무료 사용자는 읽기만 합니다. [LP] 줄은 이 기능으로 고치지 않아요.
   문서 모양은 { data: JSON 문자열, updatedAt: 밀리초 } 두 칸만 허용해요.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PepnoteSync = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PEP_CONFIG = {
    apiKey: "AIzaSyDFGYoUlLIbQoE7mREJk6vF2wcAya1zOM4",
    authDomain: "pepnote-jsq.firebaseapp.com",
    projectId: "pepnote-jsq",
    storageBucket: "pepnote-jsq.firebasestorage.app",
    messagingSenderId: "691022123397",
    appId: "1:691022123397:web:a24e276d69ab00539334ec"
  };
  const PEP_URL = "https://pepnote-jsq.web.app";
  const LP_PREFIX = "[LP] ";
  const EVENT_COLOR = "#5c6f52";
  const YEAR_MIN = 2020;
  const YEAR_MAX = 2039;
  const MAX_DATA_BYTES = 100000;
  const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const DEBOUNCE_MS = 700;
  const NATIVE_NOTE = "Google 연동은 지금 웹 버전에서만 지원해요. 브라우저에서 라이프플래너를 열어 주세요. 펩노트 메뉴는 앱에서도 열 수 있어요.";
  /* 펩노트 doneDolist와 같아요. 줄 앞 공백 뒤에 ✓ ✔ ☑ [x] 또는 v+공백이면 완료예요. */
  const DONE_DOLIST_RE = /^\s*(✓|✔|☑|\[x\]|v\s)/i;
  const WEBTEST_PRO_EMAIL = "sketchkim@gmail.com";
  const STALE_DOLIST_TOAST = "펩노트에서 바뀐 내용이 있어 다시 불러왔어요";
  const FREE_DOLIST_HINT = "읽기만 할 수 있어요. 고치거나 체크하려면 펩노트에서 해 주세요.";
  const FREE_PRO_HINT = "여기서 체크하거나 고치는 것은 펩노트 Pro 기능이에요.";
  const PRO_DOLIST_HINT = "펩노트 Pro라서 여기서 체크하고 고칠 수 있어요.";

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function parseDate(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const y = Number(dateStr.slice(0, 4));
    const m = Number(dateStr.slice(5, 7));
    const d = Number(dateStr.slice(8, 10));
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) return null;
    return { y: y, m: m, d: d, utc: utc };
  }

  function formatUtc(dt) {
    return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
  }

  /* YYYY-MM-DD 달력 날짜로만 계산해요. new Date("YYYY-MM-DD")는 UTC라
     시간대에 따라 하루가 밀릴 수 있어서 쓰지 않아요. */
  function sundayWeekId(dateStr) {
    const p = parseDate(dateStr);
    if (!p) return "";
    const sun = new Date(p.utc.getTime());
    sun.setUTCDate(sun.getUTCDate() - sun.getUTCDay());
    return formatUtc(sun);
  }

  function jsWeekday(dateStr) {
    const p = parseDate(dateStr);
    if (!p) return -1;
    return p.utc.getUTCDay();
  }

  /* JS getDay()의 일요일 0을, 보안 규칙에서 쓰는 일요일 7로 맞춰요.
     월~토는 1~6으로 같아요. */
  function firestoreWeekday(dateStr) {
    const js = jsWeekday(dateStr);
    if (js < 0) return -1;
    return js === 0 ? 7 : js;
  }

  function dayKey(dateStr) {
    const js = jsWeekday(dateStr);
    return js < 0 ? "" : DAY_KEYS[js];
  }

  function monthId(dateStr) {
    return parseDate(dateStr) ? dateStr.slice(0, 7) : "";
  }

  function yearInRange(year) {
    return year >= YEAR_MIN && year <= YEAR_MAX;
  }

  function datesInMonth(year, monthIndex) {
    const y = Number(year);
    const m = Number(monthIndex);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 0 || m > 11) return [];
    const n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const out = [];
    const mm = pad2(m + 1);
    for (let d = 1; d <= n; d++) out.push(y + "-" + mm + "-" + pad2(d));
    return out;
  }

  function toMinutes(time) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(typeof time === "string" ? time.trim() : "");
    if (!m) return -1;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return -1;
    return h * 60 + min;
  }

  function fmtMinutes(mins) {
    return pad2(Math.floor(mins / 60)) + ":" + pad2(mins % 60);
  }

  function normalizeTime(time) {
    const mins = toMinutes(time);
    return mins < 0 ? "" : fmtMinutes(mins);
  }

  function plusOneHour(time) {
    const mins = toMinutes(time);
    if (mins < 0) return "";
    const end = mins + 60;
    if (end >= 24 * 60) return "23:59";
    return fmtMinutes(end);
  }

  function oneLine(text) {
    if (typeof text !== "string") return "";
    return text.replace(/\s+/g, " ").trim();
  }

  function utf8Length(s) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }

  function clone(obj) {
    if (obj == null) return {};
    return JSON.parse(JSON.stringify(obj));
  }

  function mergeMarkedText(existing, lpLines) {
    if (existing != null && typeof existing !== "string") return existing;
    const raw = typeof existing === "string" ? existing.replace(/\r\n/g, "\n") : "";
    const kept = raw === "" ? [] : raw.split("\n").filter(function (line) {
      return line.indexOf(LP_PREFIX) !== 0;
    });
    const next = kept.slice();
    (lpLines || []).forEach(function (line) {
      if (typeof line === "string" && line.indexOf(LP_PREFIX) === 0 && line.trim() !== LP_PREFIX.trim()) next.push(line);
    });
    while (next.length && next[0].trim() === "") next.shift();
    while (next.length && next[next.length - 1].trim() === "") next.pop();
    if (!next.some(function (line) { return line.trim() !== ""; })) return "";
    return next.join("\n");
  }

  function eventLines(events) {
    const list = (events || []).slice().sort(function (a, b) {
      const ta = normalizeTime(a && a.time) || "99:99";
      const tb = normalizeTime(b && b.time) || "99:99";
      if (ta !== tb) return ta < tb ? -1 : 1;
      return oneLine(a && a.title).localeCompare(oneLine(b && b.title), "ko");
    });
    const lines = [];
    list.forEach(function (ev) {
      const title = oneLine(ev && ev.title);
      if (!title) return;
      const time = normalizeTime(ev && ev.time);
      lines.push(time ? LP_PREFIX + time + " " + title : LP_PREFIX + title);
    });
    return lines;
  }

  function memoLines(memo) {
    const body = typeof memo === "string" ? memo.replace(/\r\n/g, "\n") : "";
    const out = [];
    body.split("\n").forEach(function (line) {
      const t = line.trim();
      if (!t) return;
      out.push(LP_PREFIX + "메모: " + t.replace(/\s+/g, " "));
    });
    return out;
  }

  function monthLines(source) {
    return eventLines(source && source.events).concat(memoLines(source && source.memo));
  }

  function todoLines(todos) {
    const out = [];
    (todos || []).forEach(function (t) {
      const title = oneLine(t && t.title);
      if (!title) return;
      const box = t && t.status === "done" ? "☑" : "☐";
      out.push(LP_PREFIX + box + " " + title);
    });
    return out;
  }

  function timedEvents(source, dateStr) {
    const day = dayKey(dateStr);
    if (!day) return [];
    const out = [];
    (source && source.events || []).forEach(function (ev) {
      const title = oneLine(ev && ev.title);
      const start = normalizeTime(ev && ev.time);
      if (!title || !start || !ev || ev.id == null || String(ev.id) === "") return;
      const end = plusOneHour(start);
      if (!end || toMinutes(end) <= toMinutes(start)) return;
      out.push({
        id: "lp_" + dateStr + "_" + String(ev.id),
        day: day,
        start: start,
        end: end,
        text: title.slice(0, 200),
        color: EVENT_COLOR
      });
    });
    return out;
  }

  function upsertWeekEvents(existing, dateStr, incoming) {
    const prefix = "lp_" + dateStr + "_";
    const list = Array.isArray(existing) ? existing : [];
    const byId = {};
    (incoming || []).forEach(function (ev) { byId[ev.id] = ev; });
    const seen = {};
    const out = [];
    list.forEach(function (ev) {
      const id = ev && typeof ev.id === "string" ? ev.id : "";
      if (id.indexOf(prefix) !== 0) {
        out.push(ev);
        return;
      }
      if (byId[id]) {
        out.push(byId[id]);
        seen[id] = true;
      }
    });
    (incoming || []).forEach(function (ev) {
      if (!seen[ev.id]) out.push(ev);
    });
    return out;
  }

  function readSource(state, dateStr) {
    const entries = state && state.dailyEntries ? state.dailyEntries : {};
    const entry = entries[dateStr] || {};
    const memos = state && state.dayMemos ? state.dayMemos : {};
    const memoRaw = memos[dateStr];
    let memo = "";
    if (typeof memoRaw === "string") memo = memoRaw;
    else if (memoRaw && typeof memoRaw.text === "string") memo = memoRaw.text;
    return {
      events: Array.isArray(entry.events) ? entry.events : [],
      todos: Array.isArray(entry.todos) ? entry.todos : [],
      memo: memo
    };
  }

  function stateFromSource(dateStr, source) {
    const src = source || {};
    return {
      dailyEntries: {
        [dateStr]: {
          events: src.events || [],
          todos: src.todos || []
        }
      },
      dayMemos: { [dateStr]: { text: src.memo || "" } }
    };
  }

  function applyDatesToMonth(obj, dates, state) {
    if (!obj.days || typeof obj.days !== "object" || Array.isArray(obj.days)) obj.days = {};
    dates.forEach(function (dateStr) {
      const day = String(Number(dateStr.slice(8, 10)));
      const prev = obj.days[day];
      if (prev != null && typeof prev !== "string") return;
      const merged = mergeMarkedText(typeof prev === "string" ? prev : "", monthLines(readSource(state, dateStr)));
      if (merged === "" && (prev == null || prev === "")) {
        if (prev === undefined) return;
        obj.days[day] = "";
        return;
      }
      obj.days[day] = merged;
    });
    return obj;
  }

  function applyDatesToWeek(obj, dates, state) {
    dates.forEach(function (dateStr) {
      const src = readSource(state, dateStr);
      const incoming = timedEvents(src, dateStr);
      const prefix = "lp_" + dateStr + "_";
      const had = Array.isArray(obj.events);
      const hadLp = had && obj.events.some(function (ev) {
        return ev && typeof ev.id === "string" && ev.id.indexOf(prefix) === 0;
      });
      if (had || incoming.length || hadLp) {
        obj.events = upsertWeekEvents(had ? obj.events : [], dateStr, incoming);
      }
      const lines = todoLines(src.todos);
      const key = dayKey(dateStr);
      if (!key) return;
      const dolistOk = obj.dolist && typeof obj.dolist === "object" && !Array.isArray(obj.dolist);
      if (dolistOk && obj.dolist[key] != null && typeof obj.dolist[key] !== "string") return;
      const prev = dolistOk && typeof obj.dolist[key] === "string" ? obj.dolist[key] : "";
      const hadText = dolistOk && typeof obj.dolist[key] === "string";
      if (!lines.length && !hadText) return;
      if (!dolistOk) obj.dolist = {};
      obj.dolist[key] = mergeMarkedText(prev, lines);
    });
    return obj;
  }

  function applyMonthDay(monthObj, dateStr, source) {
    const obj = clone(monthObj);
    applyDatesToMonth(obj, [dateStr], stateFromSource(dateStr, source));
    return obj;
  }

  function applyWeekDay(weekObj, dateStr, source) {
    const obj = clone(weekObj);
    applyDatesToWeek(obj, [dateStr], stateFromSource(dateStr, source));
    return obj;
  }

  function groupSyncDates(dates) {
    const months = {};
    const weeks = {};
    const seen = {};
    (dates || []).forEach(function (dateStr) {
      if (seen[dateStr]) return;
      const p = parseDate(dateStr);
      if (!p) return;
      seen[dateStr] = true;
      if (yearInRange(p.y)) {
        const mid = dateStr.slice(0, 7);
        if (!months[mid]) months[mid] = [];
        months[mid].push(dateStr);
      }
      const wid = sundayWeekId(dateStr);
      const wy = Number(wid.slice(0, 4));
      if (yearInRange(wy) && jsWeekday(wid) === 0 && firestoreWeekday(wid) === 7) {
        if (!weeks[wid]) weeks[wid] = [];
        weeks[wid].push(dateStr);
      }
    });
    return { months: months, weeks: weeks };
  }

  function isDoneDolistLine(line) {
    return DONE_DOLIST_RE.test(String(line == null ? "" : line));
  }

  function dolistTitle(line) {
    const raw = String(line == null ? "" : line);
    const trimmed = raw.trim();
    if (!isDoneDolistLine(raw)) return trimmed;
    const stripped = trimmed.replace(/^(✓|✔|☑|\[x\]|v)\s*/i, "").trim();
    return stripped || trimmed;
  }

  function dateFromWeekDay(weekId, key) {
    const idx = DAY_KEYS.indexOf(key);
    const p = parseDate(weekId);
    if (idx < 0 || !p) return "";
    const dt = new Date(p.utc.getTime());
    dt.setUTCDate(dt.getUTCDate() + idx);
    return formatUtc(dt);
  }

  function datesForWeek(weekId) {
    const out = [];
    for (let i = 0; i < DAY_KEYS.length; i++) {
      const dateStr = dateFromWeekDay(weekId, DAY_KEYS[i]);
      if (dateStr) out.push(dateStr);
    }
    return out;
  }

  function weekObjectFromDoc(weekDoc) {
    if (weekDoc == null) return {};
    if (typeof weekDoc === "string") {
      const parsed = parseStored({ data: weekDoc });
      return parsed.ok ? parsed.value : {};
    }
    if (typeof weekDoc !== "object" || Array.isArray(weekDoc)) return {};
    if (typeof weekDoc.data === "string" || (weekDoc.data == null && Object.prototype.hasOwnProperty.call(weekDoc, "updatedAt"))) {
      const parsed = parseStored(weekDoc);
      return parsed.ok ? parsed.value : {};
    }
    return weekDoc;
  }

  /* 주간 문서에서 DO LIST만 날짜별로 꺼내요. [LP] 줄은 라이프플래너가 보낸 것이라 빼요. */
  function extractPepDolist(weekDoc, weekId) {
    const out = {};
    if (checkWeekId(weekId)) return out;
    const obj = weekObjectFromDoc(weekDoc);
    const dolist = obj && obj.dolist && typeof obj.dolist === "object" && !Array.isArray(obj.dolist) ? obj.dolist : {};
    DAY_KEYS.forEach(function (key) {
      const dateStr = dateFromWeekDay(weekId, key);
      if (!dateStr) return;
      const raw = typeof dolist[key] === "string" ? dolist[key].replace(/\r\n/g, "\n") : "";
      if (!raw) return;
      const items = [];
      const seen = {};
      raw.split("\n").forEach(function (line, idx) {
        if (typeof line !== "string") return;
        if (line.indexOf(LP_PREFIX) === 0) return;
        if (line.trim() === "") return;
        const occurrence = seen[line] || 0;
        seen[line] = occurrence + 1;
        items.push({
          id: "pep_" + dateStr + "_" + idx,
          title: dolistTitle(line),
          done: isDoneDolistLine(line),
          line: line,
          occurrence: occurrence
        });
      });
      if (items.length) out[dateStr] = items;
    });
    return out;
  }

  function weekIdsForDates(dates) {
    const seen = {};
    const out = [];
    (dates || []).forEach(function (dateStr) {
      const wid = sundayWeekId(dateStr);
      if (!wid || seen[wid] || checkWeekId(wid)) return;
      seen[wid] = true;
      out.push(wid);
    });
    return out;
  }

  function splitDolistText(raw) {
    const text = typeof raw === "string" ? raw.replace(/\r\n/g, "\n") : "";
    if (text === "") return [];
    return text.split("\n");
  }

  function joinDolistLines(lines) {
    if (!lines || !lines.length) return "";
    return lines.join("\n");
  }

  function isLpDolistLine(line) {
    return String(line == null ? "" : line).indexOf(LP_PREFIX) === 0;
  }

  function stripDoneDolistLine(line) {
    return String(line == null ? "" : line).replace(/^\s*(?:✓|✔|☑|\[x\]|v)\s*/i, "");
  }

  function toggleDolistLine(line) {
    const raw = String(line == null ? "" : line);
    if (isLpDolistLine(raw)) return raw;
    if (isDoneDolistLine(raw)) return stripDoneDolistLine(raw);
    return "✓ " + raw;
  }

  function normalizePepDolistTitle(title) {
    if (typeof title !== "string") return "";
    const text = title.replace(/\r\n/g, "\n").replace(/\n+/g, " ").trim();
    if (!text) return "";
    if (text.indexOf(LP_PREFIX) === 0) return "";
    return text;
  }

  function rewriteDolistLine(oldLine, newTitle) {
    const title = normalizePepDolistTitle(newTitle);
    if (!title) return null;
    if (isLpDolistLine(oldLine)) return null;
    return isDoneDolistLine(oldLine) ? "✓ " + title : title;
  }

  function findDolistOccurrence(raw, originalLine, occurrence) {
    const want = String(originalLine == null ? "" : originalLine);
    const nth = Number(occurrence);
    if (!Number.isInteger(nth) || nth < 0) return -1;
    const lines = splitDolistText(raw);
    let seen = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] !== want) continue;
      if (seen === nth) return i;
      seen += 1;
    }
    return -1;
  }

  function dolistTextForDay(weekObj, day) {
    const obj = weekObj && typeof weekObj === "object" && !Array.isArray(weekObj) ? weekObj : {};
    const dolist = obj.dolist && typeof obj.dolist === "object" && !Array.isArray(obj.dolist) ? obj.dolist : null;
    if (!dolist) return { ok: true, text: "", locked: false };
    if (dolist[day] == null) return { ok: true, text: "", locked: false };
    if (typeof dolist[day] !== "string") return { ok: false, text: "", locked: true };
    return { ok: true, text: dolist[day].replace(/\r\n/g, "\n"), locked: false };
  }

  function withDayDolist(weekObj, day, nextText) {
    const obj = clone(weekObj && typeof weekObj === "object" && !Array.isArray(weekObj) ? weekObj : {});
    if (!obj.dolist || typeof obj.dolist !== "object" || Array.isArray(obj.dolist)) obj.dolist = {};
    obj.dolist[day] = nextText;
    return obj;
  }

  function applyPepDolistOp(weekObj, dateStr, op) {
    const day = dayKey(dateStr);
    const weekId = sundayWeekId(dateStr);
    if (!day || !weekId || checkWeekId(weekId)) {
      return { ok: false, reason: "bad-id", obj: weekObj };
    }
    if (weekObj && weekObj.dolist != null && (typeof weekObj.dolist !== "object" || Array.isArray(weekObj.dolist))) {
      return { ok: false, reason: "locked", obj: weekObj };
    }
    const kind = op && op.type;
    const current = dolistTextForDay(weekObj, day);
    if (!current.ok) return { ok: false, reason: "locked", obj: weekObj };

    if (kind === "add") {
      const line = normalizePepDolistTitle(op && op.title);
      if (!line) return { ok: false, reason: "empty", obj: weekObj };
      const next = current.text === "" ? line : current.text.replace(/\n$/, "") + "\n" + line;
      return { ok: true, obj: withDayDolist(weekObj, day, next), line: line };
    }

    const originalLine = op && typeof op.line === "string" ? op.line : "";
    if (!originalLine || isLpDolistLine(originalLine)) {
      return { ok: false, reason: "not-found", obj: weekObj };
    }
    const idx = findDolistOccurrence(current.text, originalLine, op && op.occurrence);
    if (idx < 0) return { ok: false, reason: "not-found", obj: weekObj };
    const lines = splitDolistText(current.text);
    if (kind === "toggle") {
      lines[idx] = toggleDolistLine(lines[idx]);
    } else if (kind === "edit") {
      const rewritten = rewriteDolistLine(lines[idx], op && op.title);
      if (rewritten == null) return { ok: false, reason: "empty", obj: weekObj };
      lines[idx] = rewritten;
    } else if (kind === "delete") {
      lines.splice(idx, 1);
    } else {
      return { ok: false, reason: "bad-op", obj: weekObj };
    }
    return { ok: true, obj: withDayDolist(weekObj, day, joinDolistLines(lines)) };
  }

  function newWeekDolistDoc(day, line) {
    const dolist = {};
    dolist[day] = line;
    return { dolist: dolist };
  }

  function pepMetaObject(metaDoc) {
    if (metaDoc == null) return {};
    if (typeof metaDoc === "string") {
      const parsed = parseStored({ data: metaDoc });
      return parsed.ok ? parsed.value : {};
    }
    if (typeof metaDoc !== "object" || Array.isArray(metaDoc)) return {};
    if (typeof metaDoc.data === "string" || (metaDoc.data == null && Object.prototype.hasOwnProperty.call(metaDoc, "updatedAt"))) {
      const parsed = parseStored(metaDoc);
      return parsed.ok ? parsed.value : {};
    }
    return metaDoc;
  }

  function pepMetaIsPro(metaDoc) {
    const obj = pepMetaObject(metaDoc);
    return !!(obj && obj.pro && obj.pro.active === true);
  }

  function pepUserIsWebTestPro(user) {
    if (!user || user.emailVerified !== true) return false;
    return String(user.email || "").toLowerCase() === WEBTEST_PRO_EMAIL;
  }

  function isPepPro(metaDoc, user) {
    return pepUserIsWebTestPro(user) || pepMetaIsPro(metaDoc);
  }

  function pepDolistGroupHtml(dateKey, items, opts) {
    opts = opts || {};
    const list = Array.isArray(items) ? items : [];
    const pro = opts.pro === true ? true : (opts.pro === false ? false : pepCanEdit());
    if (!list.length && !pro) return "";
    const rows = list.map(function (item) {
      const done = !!(item && item.done);
      const title = item && item.title != null ? item.title : "";
      const line = item && typeof item.line === "string" ? item.line : "";
      const occurrence = item && Number.isInteger(item.occurrence) ? item.occurrence : 0;
      if (!pro) {
        return '<div class="todo-row2 pep-todo-row">' +
          '<span class="todo-dot pep-todo-dot ' + (done ? "state-done" : "state-todo") + '" aria-hidden="true"></span>' +
          '<span class="todo-title2' + (done ? " done-text2" : "") + '">' + escapeHtml(title) + "</span>" +
          "</div>";
      }
      const dateAttr = escapeHtml(dateKey || "");
      const lineAttr = escapeHtml(line);
      return '<div class="todo-row2 pep-todo-row" data-pep-line="' + lineAttr + '" data-pep-occ="' + occurrence + '">' +
        '<button type="button" class="todo-dot pep-todo-dot ' + (done ? "state-done" : "state-todo") + '" data-pep-toggle="' + dateAttr + '" title="눌러서 완료 표시"></button>' +
        '<span class="todo-title2' + (done ? " done-text2" : "") + '">' + escapeHtml(title) + "</span>" +
        '<button type="button" class="icon-btn" data-pep-edit="' + dateAttr + '" title="수정">✎</button>' +
        '<button type="button" class="icon-btn" data-pep-del="' + dateAttr + '" title="삭제">✕</button>' +
        "</div>";
    }).join("");
    const hint = pro
      ? '<p class="pep-dolist-hint">' + escapeHtml(PRO_DOLIST_HINT) + "</p>"
      : '<p class="pep-dolist-hint">' + escapeHtml(FREE_DOLIST_HINT) + "</p>" +
        '<p class="pep-dolist-hint pep-dolist-pro-hint">' + escapeHtml(FREE_PRO_HINT) + "</p>";
    const add = pro
      ? '<div class="pep-dolist-add mini-add-row">' +
        '<input type="text" maxlength="200" data-pep-add-input="' + escapeHtml(dateKey || "") + '" placeholder="펩노트 할 일 추가">' +
        '<button type="button" class="btn gold small" data-pep-add="' + escapeHtml(dateKey || "") + '">추가</button>' +
        "</div>"
      : "";
    return '<div class="pep-dolist' + (pro ? " is-pro" : "") + '" data-pep-dolist-date="' + escapeHtml(dateKey || "") + '">' +
      '<div class="pep-dolist-head">펩노트</div>' +
      hint +
      rows +
      add +
      "</div>";
  }

  function parseStored(docData) {
    if (!docData || typeof docData !== "object") return { ok: true, value: {} };
    if (docData.data == null || docData.data === "") return { ok: true, value: {} };
    if (typeof docData.data !== "string") return { ok: false, value: null };
    try {
      const value = JSON.parse(docData.data);
      if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: true, value: {} };
      return { ok: true, value: value };
    } catch (e) {
      return { ok: false, value: null };
    }
  }

  function buildPayload(obj, nowMs) {
    let data;
    try {
      data = JSON.stringify(obj == null ? {} : obj);
    } catch (e) {
      return null;
    }
    if (typeof data !== "string" || utf8Length(data) > MAX_DATA_BYTES) return null;
    const updatedAt = typeof nowMs === "number" ? nowMs : Date.now();
    if (!Number.isFinite(updatedAt)) return null;
    return { data: data, updatedAt: updatedAt };
  }

  function explainError(err, where) {
    const code = (err && err.code) || "";
    const msg = (err && err.message) || "";
    const host = (typeof location !== "undefined" && location.hostname) ? location.hostname : "sketchkim-hub.github.io";
    if (code === "auth/unauthorized-domain") {
      const proj = where === "life" ? "deungbul-app" : "pepnote-jsq";
      return "이 주소(" + host + ")는 " + proj + "의 승인된 도메인이 아니에요. Firebase 콘솔 → Authentication → Settings → Authorized domains에 추가해 주세요. GitHub Pages는 sketchkim-hub.github.io 입니다.";
    }
    if (code === "auth/operation-not-allowed" && where === "pep") {
      return "펩노트(pepnote-jsq)에서 Google 로그인이 꺼져 있어요. Firebase 콘솔 → pepnote-jsq → Authentication → Sign-in method에서 Google을 켜 주세요.";
    }
    if (code === "auth/operation-not-allowed") {
      return "라이프플래너(deungbul-app)에서 Google 로그인이 꺼져 있어요. Firebase 콘솔 → deungbul-app → Authentication → Sign-in method에서 Google을 사용 설정해 주세요.";
    }
    if (code === "auth/popup-blocked") return "로그인 팝업이 차단됐어요. 브라우저 주소창에서 팝업을 허용한 뒤 다시 눌러 주세요.";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "로그인 창이 닫혀서 연결하지 않았어요.";
    if (code === "auth/network-request-failed") return "네트워크 연결을 확인해 주세요.";
    if (code === "auth/account-exists-with-different-credential" || code === "auth/email-already-in-use") {
      return "이 이메일은 라이프플래너에 비밀번호로 이미 가입되어 있어요. 이메일로 로그인해 주세요. 펩노트 Google 연결은 그대로 둘 수 있어요.";
    }
    if (code === "auth/operation-not-supported-in-this-environment" || code === "auth/web-storage-unsupported") {
      return NATIVE_NOTE;
    }
    if (code === "permission-denied" || /app\s*check/i.test(code) || /app\s*check/i.test(msg)) {
      return "펩노트에 저장하지 못했어요. Google 계정의 이메일이 인증됐는지 확인해 주세요. App Check나 보안 규칙에 막혔다면 pepnote-jsq 콘솔의 Firestore 설정을 확인해 주세요.";
    }
    if (code === "unauthenticated") return "펩노트에 연결되지 않았어요. Google로 펩노트 연결을 먼저 해 주세요.";
    if (code === "pep/not-verified") return "펩노트에 로그인됐지만 이메일이 인증되지 않았어요. Google 계정으로 다시 연결해 주세요.";
    if (code === "pep/too-large") return "기록이 너무 길어 펩노트에 넣지 못했어요. 한 문서는 10만 바이트를 넘길 수 없어요.";
    if (code === "pep/bad-json") return "펩노트에 있는 기록을 읽지 못해 덮어쓰지 않았어요.";
    if (code === "pep/not-pro") return FREE_PRO_HINT;
    if (code === "pep/stale-dolist") return STALE_DOLIST_TOAST;
    if (code === "pep/empty-line") return "할 일 내용을 입력해 주세요.";
    if (code === "pep/bad-id") return "2020년부터 2039년 사이의 날짜만 펩노트에 저장할 수 있어요. 주간 기록은 일요일로 시작하는 주만 가능해요.";
    if (code === "pep/no-sdk" || code === "pep/no-editor") return "펩노트 화면을 아직 준비하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.";
    if (code === "unavailable" || code === "deadline-exceeded") return "펩노트 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
    return "펩노트 연동 중 문제가 생겼어요" + (code ? " (" + code + ")" : "") + ". 잠시 후 다시 시도해 주세요.";
  }

  let hooks = null;
  let pepAuth = null;
  let pepDb = null;
  let pepListening = false;
  let baseline = null;
  let lifeWasIn = false;
  let dirty = new Set();
  let timer = null;
  let chain = Promise.resolve();
  let busy = false;
  let lastMessage = "";
  let editorApi = null;
  const authWatchers = [];
  const dolistWatchers = [];
  const proWatchers = [];
  let dolistCache = {};
  let weekUnsubs = {};
  let dolistSession = 0;
  let dolistUid = "";
  let lastWatchDates = [];
  let lastWatchCb = null;
  let watching = false;
  let pepMetaDoc = null;
  let pepPro = false;
  let metaUnsub = null;

  function isNative() {
    try {
      if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.indexOf("LifePlannerCapacitor") !== -1) return true;
      const cap = typeof window !== "undefined" ? window.Capacitor : null;
      if (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function lifeUser() {
    return hooks && hooks.lifeAuth ? hooks.lifeAuth.currentUser : null;
  }

  function canWrite() {
    const user = pepAuth && pepAuth.currentUser;
    return !!(user && user.emailVerified === true);
  }

  function fingerprint(state) {
    const out = {};
    const entries = state && state.dailyEntries ? state.dailyEntries : {};
    const memos = state && state.dayMemos ? state.dayMemos : {};
    const keys = Object.keys(entries).concat(Object.keys(memos));
    const seen = {};
    keys.forEach(function (date) {
      if (seen[date]) return;
      seen[date] = true;
      const e = entries[date] || {};
      const memoRaw = memos[date];
      const text = typeof memoRaw === "string" ? memoRaw : (memoRaw && typeof memoRaw.text === "string" ? memoRaw.text : "");
      out[date] = JSON.stringify({
        events: (e.events || []).map(function (ev) {
          return { id: ev && ev.id, time: ev && ev.time || "", title: ev && ev.title || "" };
        }),
        todos: (e.todos || []).map(function (t) {
          return { id: t && t.id, title: t && t.title || "", status: t && t.status || "" };
        }),
        memo: text || ""
      });
    });
    return out;
  }

  function showMessage(text) {
    lastMessage = text || "";
    if (typeof document === "undefined") return;
    const authScreen = document.getElementById("authScreen");
    const authErr = document.getElementById("authError");
    const onLogin = authScreen && authScreen.style.display !== "none";
    if (onLogin && authErr) {
      authErr.style.color = "";
      authErr.textContent = lastMessage;
    }
    document.querySelectorAll("[data-pep-msg]").forEach(function (el) {
      el.hidden = !lastMessage;
      el.textContent = lastMessage;
    });
    const note = document.getElementById("googleSignInNote");
    if (note && (isNative() || lastMessage)) {
      note.hidden = !lastMessage && !isNative();
      if (lastMessage) note.textContent = lastMessage;
    }
    if (!onLogin && hooks && typeof hooks.showToast === "function" && lastMessage) hooks.showToast(lastMessage);
  }

  function statusHtml(opts) {
    opts = opts || {};
    const native = isNative();
    const user = pepAuth && pepAuth.currentUser;
    const jumpAttr = opts.jump ? ' data-pep-jump-bar="1"' : "";
    const jumpBtn = opts.jump
      ? '<button type="button" class="btn outline small" data-pep-jump>펩노트 입력으로 전환</button>'
      : "";
    const msg = lastMessage
      ? '<div class="pep-sync-msg" data-pep-msg>' + escapeHtml(lastMessage) + "</div>"
      : '<div class="pep-sync-msg" data-pep-msg hidden></div>';
    if (!user) {
      const note = native
        ? '<p class="pep-sync-note">' + escapeHtml(NATIVE_NOTE) + "</p>"
        : '<p class="pep-sync-note">연결하면 펩노트 DO LIST를 캘린더에서 함께 볼 수 있어요.</p>';
      const connect = native
        ? ""
        : '<button type="button" class="btn outline small" data-pep-connect>Google로 펩노트 연결</button>';
      const actions = (connect || jumpBtn)
        ? '<div class="pep-sync-actions">' + jumpBtn + connect + "</div>"
        : "";
      return '<div class="pep-sync" data-pep-sync' + jumpAttr + '><div class="pep-sync-text">펩노트 연결 (Google)</div>' + actions + note + msg + "</div>";
    }
    const email = user.email || "Google 계정";
    const verified = user.emailVerified === true ? "" : " · 이메일 인증 필요";
    const life = lifeUser();
    const mismatch = life && life.email && user.email && life.email !== user.email
      ? '<p class="pep-sync-note">캘린더에는 연결된 펩노트 계정(' + escapeHtml(user.email) + ")의 DO LIST가 보여요.</p>"
      : (isPepProNow()
        ? '<p class="pep-sync-note">펩노트 Pro라서 캘린더에서 DO LIST를 체크하고 고칠 수 있어요.</p>'
        : '<p class="pep-sync-note">펩노트 DO LIST는 캘린더에 읽기 전용으로 보여요. 수정은 펩노트에서 해 주세요. 여기서 체크하거나 고치는 것은 펩노트 Pro 기능이에요.</p>');
    return '<div class="pep-sync" data-pep-sync' + jumpAttr + '>' +
      '<div class="pep-sync-text">펩노트 연결됨 (' + escapeHtml(email) + ")" + verified + "</div>" +
      mismatch +
      '<div class="pep-sync-actions">' +
      jumpBtn +
      '<button type="button" class="btn gold small" data-pep-sync-now>지금 동기화</button>' +
      '<button type="button" class="btn outline small" data-pep-month>이번 달 동기화</button>' +
      '<button type="button" class="btn ghost small" data-pep-disconnect>연결 해제</button>' +
      "</div>" + msg + "</div>";
  }

  function bindHost(root) {
    if (typeof document === "undefined") return;
    const scope = root || document;
    scope.querySelectorAll("[data-pep-sync]").forEach(function (box) {
      if (box.dataset.pepBound) return;
      box.dataset.pepBound = "1";
      const connect = box.querySelector("[data-pep-connect]");
      if (connect) connect.addEventListener("click", function () { connectGoogle(); });
      const now = box.querySelector("[data-pep-sync-now]");
      if (now) now.addEventListener("click", function () { syncVisibleMonth(); });
      const month = box.querySelector("[data-pep-month]");
      if (month) month.addEventListener("click", function () { syncVisibleMonth(); });
      const off = box.querySelector("[data-pep-disconnect]");
      if (off) off.addEventListener("click", function () { disconnect(); });
      const jump = box.querySelector("[data-pep-jump]");
      if (jump) jump.addEventListener("click", function () {
        if (hooks && typeof hooks.onOpenPepnote === "function") hooks.onOpenPepnote();
      });
    });
  }

  function refreshBars() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-pep-sync]").forEach(function (box) {
      const jump = box.getAttribute("data-pep-jump-bar") === "1";
      const holder = document.createElement("div");
      holder.innerHTML = statusHtml({ jump: jump });
      const next = holder.firstElementChild;
      if (next && box.parentNode) box.parentNode.replaceChild(next, box);
    });
    bindHost(document);
  }

  function ensure() {
    if (pepAuth) return Promise.resolve(pepAuth);
    const firebase = (hooks && hooks.firebase) || (typeof window !== "undefined" ? window.firebase : null);
    if (!firebase || typeof firebase.initializeApp !== "function") return Promise.resolve(null);
    const apps = firebase.apps || [];
    let app = null;
    for (let i = 0; i < apps.length; i++) {
      if (apps[i] && apps[i].name === "pep") { app = apps[i]; break; }
    }
    if (!app) app = firebase.initializeApp(PEP_CONFIG, "pep");
    pepAuth = app.auth();
    pepDb = app.firestore();
    try { pepAuth.languageCode = "ko"; } catch (e) { /* ignore */ }
    if (!pepListening) {
      pepListening = true;
      pepAuth.onAuthStateChanged(function () {
        refreshBars();
        emitAuth();
        if (canWrite() && dirty.size) flushDirty();
        resumePepWatch();
        resumePepMetaWatch();
      });
    }
    return Promise.resolve(pepAuth);
  }

  function enqueue(fn) {
    chain = chain.then(fn, fn);
    return chain;
  }

  function commitDoc(coll, id, mutate) {
    const user = pepAuth && pepAuth.currentUser;
    if (!user || user.emailVerified !== true) {
      const err = new Error("not-verified");
      err.code = user ? "pep/not-verified" : "unauthenticated";
      return Promise.reject(err);
    }
    const ref = pepDb.collection("users").doc(user.uid).collection(coll).doc(id);
    return pepDb.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        let obj = {};
        if (snap.exists) {
          const parsed = parseStored(snap.data() || {});
          if (!parsed.ok) {
            const err = new Error("bad-json");
            err.code = "pep/bad-json";
            throw err;
          }
          obj = parsed.value;
        }
        mutate(obj);
        const payload = buildPayload(obj, Date.now());
        if (!payload) {
          const err = new Error("too-large");
          err.code = "pep/too-large";
          throw err;
        }
        tx.set(ref, payload);
      });
    });
  }

  function syncDates(dateList, opts) {
    opts = opts || {};
    return enqueue(function () {
      if (!canWrite()) {
        const err = new Error("not-verified");
        err.code = pepAuth && pepAuth.currentUser ? "pep/not-verified" : "unauthenticated";
        if (opts.manual) showMessage(explainError(err));
        return Promise.resolve();
      }
      const state = hooks && hooks.getState ? hooks.getState() : { dailyEntries: {}, dayMemos: {} };
      const grouped = groupSyncDates(dateList);
      const jobs = [];
      Object.keys(grouped.months).forEach(function (id) {
        const dates = grouped.months[id];
        jobs.push(function () {
          return commitDoc("months", id, function (obj) { applyDatesToMonth(obj, dates, state); });
        });
      });
      Object.keys(grouped.weeks).forEach(function (id) {
        const dates = grouped.weeks[id];
        jobs.push(function () {
          return commitDoc("weeks", id, function (obj) { applyDatesToWeek(obj, dates, state); });
        });
      });
      if (!jobs.length) {
        if (opts.manual) showMessage("2020년부터 2039년 사이의 날짜만 펩노트로 보낼 수 있어요.");
        return Promise.resolve();
      }
      let p = Promise.resolve();
      jobs.forEach(function (job) { p = p.then(job); });
      return p.then(function () {
        lastMessage = "";
        refreshBars();
        if (opts.manual && hooks && typeof hooks.showToast === "function") hooks.showToast("펩노트로 일정을 보냈어요.");
      }, function (err) {
        showMessage(explainError(err));
      });
    });
  }

  function syncVisibleMonth() {
    const ui = hooks && hooks.getUi ? hooks.getUi() : {};
    return syncDates(datesInMonth(ui.calYear, ui.calMonth), { manual: true });
  }

  function connectGoogle() {
    if (busy) return Promise.resolve();
    if (isNative()) {
      showMessage(NATIVE_NOTE);
      refreshBars();
      return Promise.resolve();
    }
    busy = true;
    const already = !!lifeUser();
    return ensure().then(function () {
      if (!pepAuth || !hooks || !hooks.firebase) throw Object.assign(new Error("firebase"), { code: "pep/no-sdk" });
      const provider = new hooks.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return pepAuth.signInWithPopup(provider);
    }).then(function (pepResult) {
      if (already || !hooks.lifeAuth) return pepResult;
      const cred = pepResult && pepResult.credential;
      const lifeProvider = new hooks.firebase.auth.GoogleAuthProvider();
      lifeProvider.setCustomParameters({ prompt: "select_account" });
      const fallback = function (err) {
        const code = err && err.code;
        if (code === "auth/account-exists-with-different-credential" || code === "auth/email-already-in-use" || code === "auth/credential-already-in-use") {
          showMessage(explainError(err, "life"));
          return pepResult;
        }
        return hooks.lifeAuth.signInWithPopup(lifeProvider).catch(function (err2) {
          showMessage("펩노트에는 연결됐어요. 라이프플래너는 이메일로 로그인하거나 Google 로그인을 다시 눌러 주세요. " + explainError(err2, "life"));
          return pepResult;
        });
      };
      if (cred) return hooks.lifeAuth.signInWithCredential(cred).catch(fallback);
      return hooks.lifeAuth.signInWithPopup(lifeProvider).catch(fallback);
    }).then(function () {
      const user = pepAuth && pepAuth.currentUser;
      if (user && user.emailVerified === true) {
        if (!lastMessage && already && hooks && typeof hooks.showToast === "function") hooks.showToast("펩노트에 연결했어요.");
      } else if (user && !lastMessage) {
        showMessage(explainError({ code: "pep/not-verified" }));
      }
    }).catch(function (err) {
      if (err && err.code === "auth/popup-closed-by-user") {
        showMessage(explainError(err, "pep"));
        return;
      }
      showMessage(explainError(err, "pep"));
    }).then(function () {
      busy = false;
      refreshBars();
    }, function () {
      busy = false;
      refreshBars();
    });
  }

  function disconnect() {
    clearPepDolist();
    if (!pepAuth) {
      refreshBars();
      return Promise.resolve();
    }
    return pepAuth.signOut().then(function () {
      lastMessage = "";
      if (hooks && typeof hooks.showToast === "function") hooks.showToast("펩노트 연결을 해제했어요.");
      refreshBars();
    }, function (err) {
      showMessage(explainError(err, "pep"));
    });
  }

  function takeBaseline() {
    lifeWasIn = true;
    if (!hooks || typeof hooks.getState !== "function") {
      baseline = {};
      return baseline;
    }
    baseline = fingerprint(hooks.getState());
    return baseline;
  }

  function onSaved() {
    if (!baseline || !hooks || typeof hooks.getState !== "function") return;
    const next = fingerprint(hooks.getState());
    const dates = [];
    const seen = {};
    Object.keys(baseline).concat(Object.keys(next)).forEach(function (date) {
      if (seen[date]) return;
      seen[date] = true;
      if (baseline[date] !== next[date]) dates.push(date);
    });
    baseline = next;
    if (!dates.length) return;
    dates.forEach(function (d) { dirty.add(d); });
    clearTimeout(timer);
    timer = setTimeout(flushDirty, DEBOUNCE_MS);
  }

  function flushDirty() {
    if (!canWrite() || !dirty.size) return;
    const list = Array.from(dirty);
    dirty.clear();
    syncDates(list, { manual: false });
  }

  function onLifeSignedOut() {
    const shouldDropPep = lifeWasIn;
    lifeWasIn = false;
    baseline = null;
    dirty = new Set();
    clearTimeout(timer);
    clearPepDolist();
    if (!shouldDropPep || !pepAuth) return;
    pepAuth.signOut().catch(function () {});
  }

  function bindLoginButton() {
    if (typeof document === "undefined") return;
    const btn = document.getElementById("googleSignIn");
    if (btn && !btn.dataset.pepBound) {
      btn.dataset.pepBound = "1";
      btn.addEventListener("click", function () { connectGoogle(); });
    }
    const note = document.getElementById("googleSignInNote");
    if (note && isNative()) {
      note.hidden = false;
      note.textContent = NATIVE_NOTE;
    }
  }

  function emitAuth() {
    const user = (pepAuth && pepAuth.currentUser) || null;
    const uid = user && user.uid ? String(user.uid) : "";
    if (uid !== dolistUid) {
      const keepWatch = watching;
      const keepDates = lastWatchDates.slice();
      const keepCb = lastWatchCb;
      stopPepWatch();
      stopPepMetaWatch();
      dolistCache = {};
      pepMetaDoc = null;
      pepPro = pepUserIsWebTestPro(user);
      dolistSession += 1;
      dolistUid = uid;
      emitDolist();
      emitPro();
      if (keepWatch && keepDates.length && uid) watchPepWeeks(keepDates, keepCb);
      if (uid) watchPepMeta();
    } else {
      refreshPepPro();
    }
    authWatchers.forEach(function (fn) {
      try { fn(user); } catch (e) { /* ignore */ }
    });
  }

  function onPepAuth(fn) {
    if (typeof fn === "function") authWatchers.push(fn);
  }

  function registerEditor(api) {
    editorApi = api || null;
  }

  function getPepDb() {
    return pepDb || null;
  }

  function getPepUser() {
    return (pepAuth && pepAuth.currentUser) || null;
  }

  function badId() {
    const err = new Error("bad-id");
    err.code = "pep/bad-id";
    return err;
  }

  function checkMonthId(ym) {
    if (typeof ym !== "string" || !/^\d{4}-\d{2}$/.test(ym)) return badId();
    const y = Number(ym.slice(0, 4));
    const m = Number(ym.slice(5, 7));
    if (!yearInRange(y) || m < 1 || m > 12) return badId();
    return null;
  }

  function checkWeekId(id) {
    const parsed = parseDate(id);
    if (!parsed || jsWeekday(id) !== 0 || sundayWeekId(id) !== id) return badId();
    if (new Date(parsed.y, parsed.m - 1, parsed.d).getDay() !== 0) return badId();
    if (!yearInRange(parsed.y)) return badId();
    return null;
  }

  function rejectCode(code) {
    const err = new Error(code);
    err.code = code;
    return Promise.reject(err);
  }

  function readDoc(coll, id) {
    return ensure().then(function () {
      const user = pepAuth && pepAuth.currentUser;
      if (!user) return rejectCode("unauthenticated");
      if (!pepDb) return rejectCode("pep/no-sdk");
      const ref = pepDb.collection("users").doc(user.uid).collection(coll).doc(id);
      return ref.get().then(function (snap) {
        if (!snap.exists) return {};
        const parsed = parseStored(snap.data() || {});
        if (!parsed.ok) {
          const err = new Error("bad-json");
          err.code = "pep/bad-json";
          throw err;
        }
        return parsed.value;
      });
    });
  }

  function readMonthDoc(ym) {
    const bad = checkMonthId(ym);
    if (bad) return Promise.reject(bad);
    return readDoc("months", ym);
  }

  function readWeekDoc(sundayStr) {
    const bad = checkWeekId(sundayStr);
    if (bad) return Promise.reject(bad);
    return readDoc("weeks", sundayStr);
  }

  function saveWith(coll, id, applyName, patch) {
    if (!editorApi || typeof editorApi[applyName] !== "function") return rejectCode("pep/no-editor");
    return ensure().then(function () {
      if (!pepDb) return rejectCode("pep/no-sdk");
      return commitDoc(coll, id, function (obj) {
        editorApi[applyName](obj, patch || {});
      });
    });
  }

  function saveMonthFields(ym, patch) {
    const bad = checkMonthId(ym);
    if (bad) return Promise.reject(bad);
    return saveWith("months", ym, "applyMonthPatch", patch);
  }

  function saveWeekFields(sundayStr, patch) {
    const bad = checkWeekId(sundayStr);
    if (bad) return Promise.reject(bad);
    return saveWith("weeks", sundayStr, "applyWeekPatch", patch);
  }

  function emitDolist() {
    dolistWatchers.forEach(function (fn) {
      try { fn(); } catch (e) { /* ignore */ }
    });
    if (typeof lastWatchCb === "function") {
      try { lastWatchCb(); } catch (e) { /* ignore */ }
    }
  }

  function onPepDolist(fn) {
    if (typeof fn === "function") dolistWatchers.push(fn);
  }

  function unsubWeek(weekId) {
    const stop = weekUnsubs[weekId];
    if (typeof stop === "function") {
      try { stop(); } catch (e) { /* ignore */ }
    }
    delete weekUnsubs[weekId];
  }

  function stopPepWatch() {
    Object.keys(weekUnsubs).forEach(unsubWeek);
    weekUnsubs = {};
    watching = false;
  }

  function dropWeekCache(weekId) {
    datesForWeek(weekId).forEach(function (dateStr) {
      delete dolistCache[dateStr];
    });
  }

  function putWeekCache(weekId, weekDoc) {
    const extracted = extractPepDolist(weekDoc, weekId);
    datesForWeek(weekId).forEach(function (dateStr) {
      if (extracted[dateStr] && extracted[dateStr].length) dolistCache[dateStr] = extracted[dateStr];
      else delete dolistCache[dateStr];
    });
  }

  function applyPepWeekDoc(weekId, weekDoc, session, uid) {
    if (session != null && session !== dolistSession) return false;
    if (uid && dolistUid && uid !== dolistUid) return false;
    if (checkWeekId(weekId)) return false;
    putWeekCache(weekId, weekDoc);
    emitDolist();
    return true;
  }

  function getPepDolist(dateStr) {
    const list = dolistCache[dateStr];
    return Array.isArray(list) ? list.map(function (item) {
      return {
        id: item.id,
        title: item.title,
        done: !!item.done,
        line: typeof item.line === "string" ? item.line : "",
        occurrence: Number.isInteger(item.occurrence) ? item.occurrence : 0
      };
    }) : [];
  }

  function pepHasDolist(dateStr) {
    return getPepDolist(dateStr).length > 0;
  }

  function clearPepDolist() {
    stopPepWatch();
    stopPepMetaWatch();
    dolistCache = {};
    pepMetaDoc = null;
    pepPro = false;
    dolistSession += 1;
    dolistUid = "";
    lastWatchDates = [];
    lastWatchCb = null;
    emitDolist();
    emitPro();
  }

  function ingestWeekSnap(weekId, snap, session, uid) {
    if (session !== dolistSession) return;
    const user = pepAuth && pepAuth.currentUser;
    if (!user || String(user.uid) !== uid) return;
    if (!weekUnsubs[weekId]) return;
    let docData = {};
    if (snap && snap.exists) docData = snap.data() || {};
    const parsed = parseStored(docData);
    if (!parsed.ok) return;
    putWeekCache(weekId, parsed.value);
    emitDolist();
  }

  function subscribeWeek(weekId, session, uid) {
    if (weekUnsubs[weekId] || !pepDb) return;
    const ref = pepDb.collection("users").doc(uid).collection("weeks").doc(weekId);
    weekUnsubs[weekId] = ref.onSnapshot(function (snap) {
      ingestWeekSnap(weekId, snap, session, uid);
    }, function () { /* 읽기 실패 시 이전 목록을 유지해요 */ });
  }

  function watchPepWeeks(dates, callback) {
    lastWatchDates = Array.isArray(dates) ? dates.slice() : [];
    lastWatchCb = typeof callback === "function" ? callback : lastWatchCb;
    watching = true;
    const sessionAtStart = dolistSession;
    return ensure().then(function () {
      if (!watching || sessionAtStart !== dolistSession) return;
      const user = pepAuth && pepAuth.currentUser;
      if (!user) {
        Object.keys(weekUnsubs).forEach(unsubWeek);
        weekUnsubs = {};
        if (Object.keys(dolistCache).length) {
          dolistCache = {};
          emitDolist();
        }
        return;
      }
      const uid = String(user.uid);
      if (dolistUid && dolistUid !== uid) {
        dolistCache = {};
        dolistSession += 1;
      }
      dolistUid = uid;
      watchPepMeta();
      const session = dolistSession;
      const needed = {};
      weekIdsForDates(lastWatchDates).forEach(function (id) { needed[id] = true; });
      Object.keys(weekUnsubs).forEach(function (id) {
        if (!needed[id]) {
          unsubWeek(id);
          dropWeekCache(id);
        }
      });
      if (!pepDb) return;
      Object.keys(needed).forEach(function (weekId) {
        subscribeWeek(weekId, session, uid);
      });
    });
  }

  function resumePepWatch() {
    if (!watching || !lastWatchDates.length) return;
    watchPepWeeks(lastWatchDates, lastWatchCb);
  }

  function isPepProNow() {
    const user = pepAuth && pepAuth.currentUser;
    return isPepPro(pepMetaDoc, user);
  }

  function pepCanEdit() {
    return canWrite() && isPepProNow();
  }

  function emitPro() {
    proWatchers.forEach(function (fn) {
      try { fn(pepPro); } catch (e) { /* ignore */ }
    });
    refreshBars();
    emitDolist();
  }

  function onPepPro(fn) {
    if (typeof fn === "function") proWatchers.push(fn);
  }

  function refreshPepPro() {
    const next = isPepProNow();
    if (next === pepPro) return;
    pepPro = next;
    emitPro();
  }

  function stopPepMetaWatch() {
    if (typeof metaUnsub === "function") {
      try { metaUnsub(); } catch (e) { /* ignore */ }
    }
    metaUnsub = null;
  }

  function ingestMetaSnap(snap, session, uid) {
    if (session !== dolistSession) return;
    const user = pepAuth && pepAuth.currentUser;
    if (!user || String(user.uid) !== uid) return;
    pepMetaDoc = snap && snap.exists ? (snap.data() || {}) : null;
    refreshPepPro();
  }

  function watchPepMeta() {
    const sessionAtStart = dolistSession;
    return ensure().then(function () {
      if (sessionAtStart !== dolistSession) return;
      const user = pepAuth && pepAuth.currentUser;
      if (!user || !pepDb) {
        stopPepMetaWatch();
        pepMetaDoc = null;
        refreshPepPro();
        return;
      }
      const uid = String(user.uid);
      stopPepMetaWatch();
      const session = dolistSession;
      const ref = pepDb.collection("users").doc(uid).collection("profile").doc("meta");
      metaUnsub = ref.onSnapshot(function (snap) {
        ingestMetaSnap(snap, session, uid);
      }, function () { /* 읽기 실패 시 이전 Pro 상태를 유지해요 */ });
    });
  }

  function resumePepMetaWatch() {
    const user = pepAuth && pepAuth.currentUser;
    if (!user) {
      stopPepMetaWatch();
      pepMetaDoc = null;
      refreshPepPro();
      return;
    }
    watchPepMeta();
  }

  function staleDolistError() {
    const err = new Error("stale-dolist");
    err.code = "pep/stale-dolist";
    return err;
  }

  function writePepDolist(dateStr, op) {
    return enqueue(function () {
      if (!canWrite()) {
        const err = new Error("not-verified");
        err.code = pepAuth && pepAuth.currentUser ? "pep/not-verified" : "unauthenticated";
        showMessage(explainError(err));
        return Promise.resolve();
      }
      if (!isPepProNow()) {
        if (hooks && typeof hooks.showToast === "function") hooks.showToast(FREE_PRO_HINT);
        return Promise.resolve();
      }
      const day = dayKey(dateStr);
      const weekId = sundayWeekId(dateStr);
      if (!day || checkWeekId(weekId)) {
        const err = badId();
        showMessage(explainError(err));
        return Promise.resolve();
      }
      if (!pepDb) {
        const err = new Error("no-sdk");
        err.code = "pep/no-sdk";
        showMessage(explainError(err));
        return Promise.resolve();
      }
      const user = pepAuth.currentUser;
      const ref = pepDb.collection("users").doc(user.uid).collection("weeks").doc(weekId);
      return pepDb.runTransaction(function (tx) {
        return tx.get(ref).then(function (snap) {
          if (!snap.exists) {
            if (!op || op.type !== "add") throw staleDolistError();
            const created = applyPepDolistOp({}, dateStr, op);
            if (!created.ok) {
              const err = new Error(created.reason || "bad-op");
              err.code = created.reason === "empty" ? "pep/empty-line" : "pep/stale-dolist";
              throw err;
            }
            const payload = buildPayload(newWeekDolistDoc(day, created.line), Date.now());
            if (!payload) {
              const err = new Error("too-large");
              err.code = "pep/too-large";
              throw err;
            }
            tx.set(ref, payload);
            return created.obj;
          }
          const parsed = parseStored(snap.data() || {});
          if (!parsed.ok) {
            const err = new Error("bad-json");
            err.code = "pep/bad-json";
            throw err;
          }
          const applied = applyPepDolistOp(parsed.value, dateStr, op);
          if (!applied.ok) {
            if (applied.reason === "empty") {
              const err = new Error("empty-line");
              err.code = "pep/empty-line";
              throw err;
            }
            throw staleDolistError();
          }
          const payload = buildPayload(applied.obj, Date.now());
          if (!payload) {
            const err = new Error("too-large");
            err.code = "pep/too-large";
            throw err;
          }
          tx.set(ref, payload);
          return applied.obj;
        });
      }).then(function (obj) {
        putWeekCache(weekId, obj);
        emitDolist();
      }, function (err) {
        if (err && err.code === "pep/stale-dolist") {
          if (hooks && typeof hooks.showToast === "function") hooks.showToast(STALE_DOLIST_TOAST);
          return;
        }
        if (err && err.code === "pep/empty-line") {
          if (hooks && typeof hooks.showToast === "function") hooks.showToast("할 일 내용을 입력해 주세요.");
          return;
        }
        showMessage(explainError(err));
      });
    });
  }

  function pepRowTarget(btn) {
    const row = btn && btn.closest ? btn.closest(".pep-todo-row") : null;
    if (!row) return null;
    const line = row.getAttribute("data-pep-line") || "";
    const occurrence = Number(row.getAttribute("data-pep-occ"));
    return {
      line: line,
      occurrence: Number.isInteger(occurrence) ? occurrence : 0
    };
  }

  function beginPepEdit(row, dateStr) {
    if (!row || row.dataset.pepEditing === "1") return;
    const titleEl = row.querySelector(".todo-title2");
    if (!titleEl) return;
    row.dataset.pepEditing = "1";
    const current = titleEl.textContent || "";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "pep-edit-input";
    input.maxLength = 200;
    input.value = current;
    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn gold small";
    save.textContent = "저장";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn outline small";
    cancel.textContent = "취소";
    titleEl.replaceWith(input);
    row.querySelectorAll("[data-pep-edit], [data-pep-del]").forEach(function (el) { el.hidden = true; });
    row.appendChild(save);
    row.appendChild(cancel);
    input.focus();
    input.select();
    const finish = function (commit) {
      if (!commit) {
        const span = document.createElement("span");
        const done = !!(row.querySelector(".pep-todo-dot.state-done"));
        span.className = "todo-title2" + (done ? " done-text2" : "");
        span.textContent = current;
        if (input.parentNode) input.replaceWith(span);
        row.querySelectorAll("[data-pep-edit], [data-pep-del]").forEach(function (el) { el.hidden = false; });
        if (save.parentNode) save.remove();
        if (cancel.parentNode) cancel.remove();
        delete row.dataset.pepEditing;
        return;
      }
      const target = pepRowTarget(row);
      writePepDolist(dateStr, {
        type: "edit",
        line: target && target.line,
        occurrence: target && target.occurrence,
        title: input.value
      }).catch(function () {});
    };
    save.addEventListener("click", function () { finish(true); });
    cancel.addEventListener("click", function () { finish(false); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
      if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
    });
  }

  function bindPepDolistUi(root) {
    if (typeof document === "undefined") return;
    const scope = root || document;
    scope.querySelectorAll("[data-pep-toggle]").forEach(function (btn) {
      if (btn.dataset.pepBound) return;
      btn.dataset.pepBound = "1";
      btn.addEventListener("click", function () {
        const target = pepRowTarget(btn);
        if (!target) return;
        writePepDolist(btn.getAttribute("data-pep-toggle"), {
          type: "toggle",
          line: target.line,
          occurrence: target.occurrence
        }).catch(function () {});
      });
    });
    scope.querySelectorAll("[data-pep-edit]").forEach(function (btn) {
      if (btn.dataset.pepBound) return;
      btn.dataset.pepBound = "1";
      btn.addEventListener("click", function () {
        beginPepEdit(btn.closest(".pep-todo-row"), btn.getAttribute("data-pep-edit"));
      });
    });
    scope.querySelectorAll("[data-pep-del]").forEach(function (btn) {
      if (btn.dataset.pepBound) return;
      btn.dataset.pepBound = "1";
      btn.addEventListener("click", function () {
        const target = pepRowTarget(btn);
        if (!target) return;
        writePepDolist(btn.getAttribute("data-pep-del"), {
          type: "delete",
          line: target.line,
          occurrence: target.occurrence
        }).catch(function () {});
      });
    });
    scope.querySelectorAll("[data-pep-add]").forEach(function (btn) {
      if (btn.dataset.pepBound) return;
      btn.dataset.pepBound = "1";
      const dateStr = btn.getAttribute("data-pep-add");
      const box = btn.parentNode;
      const input = box ? box.querySelector("[data-pep-add-input]") : null;
      const submit = function () {
        const live = box ? box.querySelector("[data-pep-add-input]") : input;
        writePepDolist(dateStr, { type: "add", title: live ? live.value : "" }).catch(function () {});
      };
      btn.addEventListener("pointerdown", function (ev) { ev.preventDefault(); });
      btn.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
      btn.addEventListener("click", submit);
      if (input && !input.dataset.pepBound) {
        input.dataset.pepBound = "1";
        let composing = false;
        let enterWhileComposing = false;
        input.addEventListener("compositionstart", function () { composing = true; });
        input.addEventListener("compositionend", function () {
          composing = false;
          if (!enterWhileComposing) return;
          enterWhileComposing = false;
          submit();
        });
        input.addEventListener("keydown", function (ev) {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          if (composing || ev.isComposing || ev.keyCode === 229) {
            enterWhileComposing = true;
            return;
          }
          if (enterWhileComposing) return;
          submit();
        });
      }
    });
  }

  function install(nextHooks) {
    hooks = nextHooks || hooks || {};
    bindLoginButton();
  }

  return {
    PEP_CONFIG: PEP_CONFIG,
    PEP_URL: PEP_URL,
    LP_PREFIX: LP_PREFIX,
    EVENT_COLOR: EVENT_COLOR,
    YEAR_MIN: YEAR_MIN,
    YEAR_MAX: YEAR_MAX,
    MAX_DATA_BYTES: MAX_DATA_BYTES,
    DAY_KEYS: DAY_KEYS,
    NATIVE_NOTE: NATIVE_NOTE,
    sundayWeekId: sundayWeekId,
    jsWeekday: jsWeekday,
    firestoreWeekday: firestoreWeekday,
    dayKey: dayKey,
    monthId: monthId,
    datesInMonth: datesInMonth,
    normalizeTime: normalizeTime,
    plusOneHour: plusOneHour,
    mergeMarkedText: mergeMarkedText,
    monthLines: monthLines,
    todoLines: todoLines,
    timedEvents: timedEvents,
    upsertWeekEvents: upsertWeekEvents,
    applyMonthDay: applyMonthDay,
    applyWeekDay: applyWeekDay,
    groupSyncDates: groupSyncDates,
    parseStored: parseStored,
    isDoneDolistLine: isDoneDolistLine,
    dolistTitle: dolistTitle,
    dateFromWeekDay: dateFromWeekDay,
    datesForWeek: datesForWeek,
    extractPepDolist: extractPepDolist,
    weekIdsForDates: weekIdsForDates,
    pepDolistGroupHtml: pepDolistGroupHtml,
    splitDolistText: splitDolistText,
    toggleDolistLine: toggleDolistLine,
    stripDoneDolistLine: stripDoneDolistLine,
    rewriteDolistLine: rewriteDolistLine,
    normalizePepDolistTitle: normalizePepDolistTitle,
    findDolistOccurrence: findDolistOccurrence,
    applyPepDolistOp: applyPepDolistOp,
    newWeekDolistDoc: newWeekDolistDoc,
    pepMetaIsPro: pepMetaIsPro,
    pepUserIsWebTestPro: pepUserIsWebTestPro,
    isPepPro: isPepPro,
    isPepProNow: isPepProNow,
    pepCanEdit: pepCanEdit,
    STALE_DOLIST_TOAST: STALE_DOLIST_TOAST,
    WEBTEST_PRO_EMAIL: WEBTEST_PRO_EMAIL,
    getPepDolist: getPepDolist,
    pepHasDolist: pepHasDolist,
    watchPepWeeks: watchPepWeeks,
    watchPepMeta: watchPepMeta,
    stopPepWatch: stopPepWatch,
    clearPepDolist: clearPepDolist,
    onPepDolist: onPepDolist,
    onPepPro: onPepPro,
    writePepDolist: writePepDolist,
    bindPepDolistUi: bindPepDolistUi,
    applyPepWeekDoc: applyPepWeekDoc,
    pepDolistSession: function () { return dolistSession; },
    buildPayload: buildPayload,
    explainError: explainError,
    statusHtml: statusHtml,
    bindHost: bindHost,
    install: install,
    ensure: ensure,
    isNativeApp: isNative,
    getPepDb: getPepDb,
    getPepUser: getPepUser,
    readMonthDoc: readMonthDoc,
    saveMonthFields: saveMonthFields,
    readWeekDoc: readWeekDoc,
    saveWeekFields: saveWeekFields,
    checkMonthId: checkMonthId,
    checkWeekId: checkWeekId,
    onPepAuth: onPepAuth,
    registerEditor: registerEditor,
    baseline: takeBaseline,
    onSaved: onSaved,
    onLifeSignedOut: onLifeSignedOut,
    connectGoogle: connectGoogle,
    disconnect: disconnect,
    syncVisibleMonth: syncVisibleMonth
  };
});
