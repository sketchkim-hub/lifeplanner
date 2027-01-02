/* 일일 보고서.
   Firestore users/{uid}.activityLog 와 activityLogSavedAt.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
   날짜가 있는 기존 기록(읽기표, 묵상, 기도, 감사, 교제, 할 일, 암송 시험)은
   보고서에서 바로 세고, 성경 본문에 머문 시간과 암송 체크는 이 기능 이후부터 쌓입니다.
   기기끼리 합칠 때는 기기별 머문 시간은 큰 값, 장·체크 목록은 합집합으로 맞춰
   같은 기록이 두 번 더해지지 않게 합니다.
   보고서에는 성경 구절 본문을 넣지 않고 책 이름과 장만 적습니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DailyReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "lp_activity_log";
  const SHARE_KEY = "lp_daily_report_share";
  const DEVICE_KEY = "lp_activity_device";
  const GUEST_ID = "guest";
  const KEEP_DAYS = 400;
  const IDLE_MS = 3 * 60 * 1000;
  const SESSION_CAP_MS = 2 * 60 * 60 * 1000;
  const DAY_CAP_MS = 8 * 60 * 60 * 1000;
  const TICK_MS = 5000;
  const DEBOUNCE_MS = 1500;
  const MAX_MEMO = 80;
  const MAX_LIST = 200;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const APP_TITLE = "라이프플래너";
  const APP_SUB = "경건에 이르는 훈련";

  const SHARE_ITEMS = [
    { id: "dwell", label: "성경 본문에 머문 시간" },
    { id: "opened", label: "열어 본 장" },
    { id: "plan", label: "성경읽기표 완료" },
    { id: "recite", label: "암송 체크·시험" },
    { id: "journal", label: "묵상노트" },
    { id: "prayer", label: "기도제목·응답" },
    { id: "gratitude", label: "감사 목록" },
    { id: "hundred", label: "100감사" },
    { id: "fellowship", label: "교제 기록" },
    { id: "todos", label: "할 일 완료" },
    { id: "points", label: "오늘 포인트" },
    { id: "memo", label: "오늘의 한 줄" }
  ];

  function finiteNumber(n) {
    const x = Number(n);
    return Number.isFinite(x) && x > 0 ? x : 0;
  }

  function cleanDate(date) {
    if (typeof date !== "string") return "";
    const body = date.trim();
    return DATE_RE.test(body) ? body : "";
  }

  function cleanId(id) {
    if (typeof id !== "string") return "";
    const body = id.trim();
    if (!body || body.length > 80) return "";
    if (!/^[A-Za-z0-9_.:-]+$/.test(body)) return "";
    return body;
  }

  function cleanMemo(text) {
    if (typeof text !== "string") return "";
    const body = text.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
    if (!body) return "";
    return body.length > MAX_MEMO ? body.slice(0, MAX_MEMO) : body;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m];
    });
  }

  function todayStamp(now, tzOffsetMinutes) {
    const d = now instanceof Date ? now : new Date(typeof now === "number" ? now : Date.now());
    const offset = typeof tzOffsetMinutes === "number" ? tzOffsetMinutes : 540;
    const shifted = new Date(d.getTime() + offset * 60000);
    return shifted.toISOString().slice(0, 10);
  }

  function shiftDate(iso, deltaDays) {
    const date = cleanDate(iso);
    if (!date) return "";
    const parts = date.split("-").map(Number);
    const utc = Date.UTC(parts[0], parts[1] - 1, parts[2] + Number(deltaDays || 0));
    return new Date(utc).toISOString().slice(0, 10);
  }

  function fmtDateKor(iso) {
    const date = cleanDate(iso);
    if (!date) return "";
    const parts = date.split("-").map(Number);
    return parts[0] + "년 " + parts[1] + "월 " + parts[2] + "일";
  }

  function chapterToken(book, chapter) {
    const name = typeof book === "string" ? book.trim() : "";
    const ch = Number(chapter);
    if (!name || name.length > 20 || !Number.isInteger(ch) || ch < 1 || ch > 200) return "";
    if (/[|<>]/.test(name)) return "";
    return name + "|" + ch;
  }

  function parseChapterToken(token) {
    if (typeof token !== "string") return null;
    const cut = token.lastIndexOf("|");
    if (cut < 1) return null;
    const book = token.slice(0, cut);
    const chapter = Number(token.slice(cut + 1));
    const clean = chapterToken(book, chapter);
    return clean ? { book: book, chapter: chapter, token: clean } : null;
  }

  function chapterLabel(book, chapter) {
    return String(book) + " " + chapter + "장";
  }

  function uniqueTokens(list) {
    const out = [];
    const seen = {};
    if (!Array.isArray(list)) return out;
    list.forEach(function (row) {
      let token = "";
      if (typeof row === "string") token = parseChapterToken(row) ? row : "";
      else if (row && typeof row === "object") token = chapterToken(row.book, row.chapter);
      if (!token || seen[token] || out.length >= MAX_LIST) return;
      seen[token] = true;
      out.push(token);
    });
    return out;
  }

  function uniqueIds(list) {
    const out = [];
    const seen = {};
    if (!Array.isArray(list)) return out;
    list.forEach(function (id) {
      const clean = cleanId(String(id || ""));
      if (!clean || seen[clean] || out.length >= MAX_LIST) return;
      seen[clean] = true;
      out.push(clean);
    });
    return out;
  }

  function normalizeDwell(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      const id = cleanId(key);
      const ms = Math.min(DAY_CAP_MS, Math.round(finiteNumber(raw[key])));
      if (!id || !ms) return;
      out[id] = ms;
    });
    return out;
  }

  function emptyDay() {
    return {
      dwellByDevice: {},
      chaptersOpened: [],
      reciteCheckIds: [],
      memo: "",
      memoAt: 0,
      updatedAt: 0
    };
  }

  function normalizeDay(raw) {
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      dwellByDevice: normalizeDwell(src.dwellByDevice),
      chaptersOpened: uniqueTokens(src.chaptersOpened),
      reciteCheckIds: uniqueIds(src.reciteCheckIds),
      memo: cleanMemo(src.memo),
      memoAt: finiteNumber(src.memoAt),
      updatedAt: finiteNumber(src.updatedAt)
    };
  }

  function pruneLog(log, today, keepDays) {
    const src = log && typeof log === "object" && !Array.isArray(log) ? log : {};
    const end = cleanDate(today) || todayStamp();
    const keep = Number.isInteger(keepDays) && keepDays > 0 ? keepDays : KEEP_DAYS;
    const min = shiftDate(end, 1 - keep);
    const out = {};
    Object.keys(src).forEach(function (key) {
      const date = cleanDate(key);
      if (!date || date < min || date > end) return;
      out[date] = normalizeDay(src[key]);
    });
    return out;
  }

  function normalizeLog(raw, today) {
    return pruneLog(raw, today, KEEP_DAYS);
  }

  function dwellTotal(day) {
    const map = day && day.dwellByDevice ? day.dwellByDevice : {};
    return Object.keys(map).reduce(function (sum, key) {
      return sum + finiteNumber(map[key]);
    }, 0);
  }

  function mergeDay(a, b) {
    const left = normalizeDay(a);
    const right = normalizeDay(b);
    const dwell = {};
    Object.keys(left.dwellByDevice).concat(Object.keys(right.dwellByDevice)).forEach(function (id) {
      dwell[id] = Math.max(finiteNumber(left.dwellByDevice[id]), finiteNumber(right.dwellByDevice[id]));
    });
    const memoFromRight = right.memoAt > left.memoAt || (right.memoAt === left.memoAt && right.updatedAt > left.updatedAt);
    return {
      dwellByDevice: dwell,
      chaptersOpened: uniqueTokens(left.chaptersOpened.concat(right.chaptersOpened)),
      reciteCheckIds: uniqueIds(left.reciteCheckIds.concat(right.reciteCheckIds)),
      memo: memoFromRight ? right.memo : left.memo,
      memoAt: Math.max(left.memoAt, right.memoAt),
      updatedAt: Math.max(left.updatedAt, right.updatedAt)
    };
  }

  function mergeLogs(a, b, today) {
    const left = normalizeLog(a, today);
    const right = normalizeLog(b, today);
    const out = {};
    Object.keys(left).concat(Object.keys(right)).forEach(function (date) {
      if (out[date]) return;
      if (left[date] && right[date]) out[date] = mergeDay(left[date], right[date]);
      else out[date] = normalizeDay(left[date] || right[date]);
    });
    return pruneLog(out, today, KEEP_DAYS);
  }

  function sameLog(a, b) {
    return JSON.stringify(normalizeLog(a)) === JSON.stringify(normalizeLog(b));
  }

  function pick(remoteLog, remoteAt, localLog, localAt, today) {
    const remote = normalizeLog(remoteLog, today);
    const local = normalizeLog(localLog, today);
    const merged = mergeLogs(remote, local, today);
    const savedAt = Math.max(finiteNumber(remoteAt), finiteNumber(localAt));
    return {
      log: merged,
      savedAt: savedAt,
      upload: !sameLog(merged, remote)
    };
  }

  function ensureDay(log, date) {
    const key = cleanDate(date);
    if (!key) return emptyDay();
    if (!log[key]) log[key] = emptyDay();
    else log[key] = normalizeDay(log[key]);
    return log[key];
  }

  function addDwell(log, date, deviceId, ms, nowMs) {
    const next = normalizeLog(log);
    const day = ensureDay(next, date);
    const id = cleanId(deviceId) || "local";
    const add = Math.max(0, Math.round(Number(ms) || 0));
    if (!add) return next;
    const prev = finiteNumber(day.dwellByDevice[id]);
    day.dwellByDevice[id] = Math.min(DAY_CAP_MS, prev + add);
    day.updatedAt = finiteNumber(nowMs) || Date.now();
    next[cleanDate(date)] = day;
    return next;
  }

  function recordChapter(log, date, book, chapter, nowMs) {
    const next = normalizeLog(log);
    const token = chapterToken(book, chapter);
    if (!token) return next;
    const day = ensureDay(next, date);
    if (day.chaptersOpened.indexOf(token) === -1) day.chaptersOpened.push(token);
    day.updatedAt = finiteNumber(nowMs) || Date.now();
    next[cleanDate(date)] = day;
    return next;
  }

  function recordReciteCheck(log, date, cardId, nowMs) {
    const next = normalizeLog(log);
    const id = cleanId(String(cardId || ""));
    if (!id) return next;
    const day = ensureDay(next, date);
    if (day.reciteCheckIds.indexOf(id) === -1) day.reciteCheckIds.push(id);
    day.updatedAt = finiteNumber(nowMs) || Date.now();
    next[cleanDate(date)] = day;
    return next;
  }

  function setMemo(log, date, memo, nowMs) {
    const next = normalizeLog(log);
    const day = ensureDay(next, date);
    const at = finiteNumber(nowMs) || Date.now();
    day.memo = cleanMemo(memo);
    day.memoAt = at;
    day.updatedAt = at;
    next[cleanDate(date)] = day;
    return next;
  }

  function createDwellTracker(opts) {
    const options = opts || {};
    const idleMs = finiteNumber(options.idleMs) || IDLE_MS;
    const sessionCapMs = finiteNumber(options.sessionCapMs) || SESSION_CAP_MS;
    const state = {
      open: false,
      visible: true,
      focused: true,
      lastActiveAt: 0,
      lastTickAt: null,
      sessionMs: 0,
      book: "",
      chapter: 0
    };

    function nowOf(now) {
      return typeof now === "number" && Number.isFinite(now) ? now : Date.now();
    }

    function canCount(now) {
      if (!state.open || !state.visible || !state.focused) return false;
      if (state.sessionMs >= sessionCapMs) return false;
      if (now - state.lastActiveAt > idleMs) return false;
      return true;
    }

    function flush(now) {
      const t = nowOf(now);
      let added = 0;
      if (state.lastTickAt != null && canCount(t)) {
        added = Math.max(0, t - state.lastTickAt);
        const room = sessionCapMs - state.sessionMs;
        if (added > room) added = room;
        state.sessionMs += added;
      }
      state.lastTickAt = t;
      return added;
    }

    return {
      snapshot: function () {
        return {
          open: state.open,
          visible: state.visible,
          focused: state.focused,
          sessionMs: state.sessionMs,
          book: state.book,
          chapter: state.chapter,
          counting: canCount(nowOf())
        };
      },
      openChapter: function (book, chapter, now) {
        const t = nowOf(now);
        const added = state.open ? flush(t) : 0;
        if (!state.open) {
          state.sessionMs = 0;
          state.lastActiveAt = t;
        }
        state.open = true;
        state.book = typeof book === "string" ? book : "";
        state.chapter = Number(chapter) || 0;
        state.lastTickAt = t;
        if (!state.lastActiveAt) state.lastActiveAt = t;
        return added;
      },
      close: function (now) {
        const added = flush(now);
        state.open = false;
        state.book = "";
        state.chapter = 0;
        state.lastTickAt = null;
        return added;
      },
      activity: function (now) {
        const t = nowOf(now);
        const added = flush(t);
        state.lastActiveAt = t;
        return added;
      },
      setVisible: function (visible, now) {
        const added = flush(now);
        state.visible = !!visible;
        if (state.visible) state.lastActiveAt = nowOf(now);
        return added;
      },
      setFocused: function (focused, now) {
        const added = flush(now);
        state.focused = !!focused;
        if (state.focused) state.lastActiveAt = nowOf(now);
        return added;
      },
      tick: function (now) {
        return flush(now);
      },
      isCounting: function (now) {
        return canCount(nowOf(now));
      }
    };
  }

  function parseProgressKey(key) {
    if (typeof key !== "string") return null;
    const cut = key.lastIndexOf("_");
    if (cut < 1) return null;
    const book = key.slice(0, cut);
    const chapter = Number(key.slice(cut + 1));
    return chapterToken(book, chapter) ? { book: book, chapter: chapter } : null;
  }

  function chaptersFromProgress(progress, date) {
    const out = [];
    const src = progress && typeof progress === "object" ? progress : {};
    Object.keys(src).forEach(function (key) {
      if (src[key] !== date) return;
      const parsed = parseProgressKey(key);
      if (parsed) out.push(parsed);
    });
    out.sort(function (a, b) {
      if (a.book === b.book) return a.chapter - b.chapter;
      return a.book < b.book ? -1 : 1;
    });
    return out;
  }

  function journalHasContent(entry) {
    if (!entry || typeof entry !== "object") return false;
    return !!(entry.grace || entry.application || entry.qt || entry.verse || entry.prayer);
  }

  function hundredThanksOnDate(data, date) {
    let count = 0;
    const rounds = data && Array.isArray(data.rounds) ? data.rounds : [];
    rounds.forEach(function (round) {
      const items = round && Array.isArray(round.items) ? round.items : [];
      items.forEach(function (item) {
        if (item && item.date === date) count += 1;
      });
    });
    return count;
  }

  function pointsForDay(parts) {
    const p = parts || {};
    return (p.planCount || 0) * 5
      + (p.journalCount || 0) * 10
      + (p.reciteChecks || 0) * 8
      + (p.reciteTests || 0) * 3
      + (p.audioGood || 0) * 5
      + (p.fellowshipLessons || 0) * 8
      + (p.todosDone || 0) * 2
      + (p.prayersWritten || 0) * 4
      + (p.prayersAnswered || 0) * 10
      + (p.gratitudeCount || 0) * 3;
  }

  function aggregateDay(appState, date, log) {
    const dayKey = cleanDate(date);
    const state = appState && typeof appState === "object" ? appState : {};
    const dayLog = normalizeDay((log || state.activityLog || {})[dayKey]);
    const planChapters = chaptersFromProgress(state.readingProgress, dayKey);
    const opened = dayLog.chaptersOpened.map(parseChapterToken).filter(Boolean);
    const tests = Array.isArray(state.testLog) ? state.testLog.filter(function (row) { return row && row.date === dayKey; }) : [];
    const scores = tests.map(function (row) { return Number(row.score); }).filter(function (n) { return Number.isFinite(n); });
    const audioGood = tests.filter(function (row) {
      return row && row.mode === "audio" && Number(row.score) >= 80;
    }).length;
    const journal = Array.isArray(state.journal) ? state.journal.filter(function (row) {
      return row && row.date === dayKey && journalHasContent(row);
    }) : [];
    const prayers = Array.isArray(state.prayers) ? state.prayers : [];
    const prayersWritten = prayers.filter(function (row) { return row && row.date === dayKey; }).length;
    const prayersAnswered = prayers.filter(function (row) {
      return row && row.status === "answered" && row.answeredDate === dayKey;
    }).length;
    const gratitudeCount = Array.isArray(state.gratitudes)
      ? state.gratitudes.filter(function (row) { return row && row.date === dayKey && String(row.content || "").trim(); }).length
      : 0;
    const fellowship = Array.isArray(state.fellowship) ? state.fellowship.filter(function (row) { return row && row.date === dayKey; }) : [];
    const fellowshipLessons = fellowship.filter(function (row) { return row.lessons && String(row.lessons).trim(); }).length;
    const entry = state.dailyEntries && state.dailyEntries[dayKey];
    const todosDone = entry && Array.isArray(entry.todos)
      ? entry.todos.filter(function (todo) { return todo && todo.status === "done"; }).length
      : 0;
    const hundred = hundredThanksOnDate(state.hundredThanks, dayKey);
    const reciteChecks = dayLog.reciteCheckIds.length;
    const parts = {
      planCount: planChapters.length,
      journalCount: journal.length,
      reciteChecks: reciteChecks,
      reciteTests: tests.length,
      audioGood: audioGood,
      fellowshipLessons: fellowshipLessons,
      todosDone: todosDone,
      prayersWritten: prayersWritten,
      prayersAnswered: prayersAnswered,
      gratitudeCount: gratitudeCount
    };
    return {
      date: dayKey,
      dwellMs: dwellTotal(dayLog),
      dwellTracked: dwellTotal(dayLog) > 0 || opened.length > 0,
      chaptersOpened: opened,
      planChapters: planChapters,
      reciteChecks: reciteChecks,
      reciteTests: tests.length,
      reciteAvgScore: scores.length ? Math.round(scores.reduce(function (s, n) { return s + n; }, 0) / scores.length) : 0,
      journalCount: journal.length,
      prayersWritten: prayersWritten,
      prayersAnswered: prayersAnswered,
      gratitudeCount: gratitudeCount,
      hundredThanksCount: hundred,
      fellowshipCount: fellowship.length,
      todosDone: todosDone,
      points: pointsForDay(parts),
      memo: dayLog.memo
    };
  }

  function aggregateWeek(appState, endDate, log) {
    const end = cleanDate(endDate);
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(aggregateDay(appState, shiftDate(end, -i), log));
    const sum = {
      dwellMs: 0, opened: 0, plan: 0, reciteChecks: 0, reciteTests: 0,
      journal: 0, prayers: 0, answered: 0, gratitude: 0, hundred: 0,
      fellowship: 0, todos: 0, points: 0
    };
    days.forEach(function (day) {
      sum.dwellMs += day.dwellMs;
      sum.opened += day.chaptersOpened.length;
      sum.plan += day.planChapters.length;
      sum.reciteChecks += day.reciteChecks;
      sum.reciteTests += day.reciteTests;
      sum.journal += day.journalCount;
      sum.prayers += day.prayersWritten;
      sum.answered += day.prayersAnswered;
      sum.gratitude += day.gratitudeCount;
      sum.hundred += day.hundredThanksCount;
      sum.fellowship += day.fellowshipCount;
      sum.todos += day.todosDone;
      sum.points += day.points;
    });
    return { end: end, start: shiftDate(end, -6), days: days, sum: sum };
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.round(Number(ms) || 0) / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = Math.floor(total % 60);
    if (hours) return hours + "시간 " + minutes + "분";
    if (minutes) return minutes + "분" + (seconds ? " " + seconds + "초" : "");
    if (seconds) return seconds + "초";
    return "0분";
  }

  function defaultShareInclude() {
    const out = {};
    SHARE_ITEMS.forEach(function (item) { out[item.id] = true; });
    out.includeZeros = false;
    return out;
  }

  function normalizeShareInclude(raw) {
    const base = defaultShareInclude();
    if (!raw || typeof raw !== "object") return base;
    SHARE_ITEMS.forEach(function (item) {
      if (typeof raw[item.id] === "boolean") base[item.id] = raw[item.id];
    });
    if (typeof raw.includeZeros === "boolean") base.includeZeros = raw.includeZeros;
    return base;
  }

  function keepShareCount(count, include) {
    return !!(include && include.includeZeros) || Number(count) > 0;
  }

  function chapterLines(list) {
    return (list || []).map(function (row) {
      return chapterLabel(row.book, row.chapter);
    });
  }

  function shareMetrics(report, include, weekly) {
    const inc = normalizeShareInclude(include);
    const r = report || {};
    const rows = [];
    function add(id, emoji, label, value, count, details) {
      if (!inc[id] || !keepShareCount(count, inc)) return;
      rows.push({ id: id, emoji: emoji, label: label, value: value, details: details || [] });
    }
    if (weekly && weekly.sum) {
      const s = weekly.sum;
      add("dwell", "📖", "성경 본문에 머문 시간", formatDuration(s.dwellMs), s.dwellMs);
      add("opened", "👀", "열어 본 장", s.opened + "장", s.opened);
      add("plan", "📚", "성경읽기표 완료", s.plan + "장", s.plan);
      add("recite", "✅", "암송 체크·시험", "체크 " + s.reciteChecks + "회 · 시험 " + s.reciteTests + "회", s.reciteChecks + s.reciteTests);
      add("journal", "📔", "묵상노트", s.journal + "건", s.journal);
      add("prayer", "🙏", "기도제목·응답", "제목 " + s.prayers + "건 · 응답 " + s.answered + "건", s.prayers + s.answered);
      add("gratitude", "🌾", "감사 목록", s.gratitude + "건", s.gratitude);
      add("hundred", "💯", "100감사", s.hundred + "건", s.hundred);
      add("fellowship", "🤝", "교제 기록", s.fellowship + "건", s.fellowship);
      add("todos", "☑️", "할 일 완료", s.todos + "건", s.todos);
      add("points", "🕯️", "포인트", s.points + "P", s.points);
    } else {
      add("dwell", "📖", "성경 본문에 머문 시간", formatDuration(r.dwellMs), r.dwellMs);
      add("opened", "👀", "열어 본 장", ((r.chaptersOpened || []).length) + "장", (r.chaptersOpened || []).length, chapterLines(r.chaptersOpened));
      add("plan", "📚", "성경읽기표 완료", ((r.planChapters || []).length) + "장", (r.planChapters || []).length, chapterLines(r.planChapters));
      add("recite", "✅", "암송 체크·시험", "체크 " + (r.reciteChecks || 0) + "회 · 시험 " + (r.reciteTests || 0) + "회" + (r.reciteTests ? " (평균 " + r.reciteAvgScore + "점)" : ""), (r.reciteChecks || 0) + (r.reciteTests || 0));
      add("journal", "📔", "묵상노트", (r.journalCount || 0) + "건", r.journalCount);
      add("prayer", "🙏", "기도제목·응답", "제목 " + (r.prayersWritten || 0) + "건 · 응답 " + (r.prayersAnswered || 0) + "건", (r.prayersWritten || 0) + (r.prayersAnswered || 0));
      add("gratitude", "🌾", "감사 목록", (r.gratitudeCount || 0) + "건", r.gratitudeCount);
      add("hundred", "💯", "100감사", (r.hundredThanksCount || 0) + "건", r.hundredThanksCount);
      add("fellowship", "🤝", "교제 기록", (r.fellowshipCount || 0) + "건", r.fellowshipCount);
      add("todos", "☑️", "할 일 완료", (r.todosDone || 0) + "건", r.todosDone);
      add("points", "🕯️", "오늘 포인트", (r.points || 0) + "P", r.points);
      if (inc.memo && r.memo) rows.push({ id: "memo", emoji: "✏️", label: "오늘의 한 줄", value: r.memo, details: [] });
    }
    return rows;
  }

  function formatShareText(report, include, weekly) {
    const r = report || {};
    const lines = [];
    lines.push("📊 " + APP_TITLE + " 일일 보고서");
    if (weekly && weekly.sum) {
      lines.push(fmtDateKor(weekly.start) + " ~ " + fmtDateKor(weekly.end));
    } else {
      lines.push(fmtDateKor(r.date));
    }
    lines.push("");
    shareMetrics(r, include, weekly).forEach(function (row) {
      lines.push(row.emoji + " " + row.label + ": " + row.value);
      (row.details || []).forEach(function (label) { lines.push("   · " + label); });
    });
    lines.push("");
    lines.push(APP_TITLE + " · " + APP_SUB);
    return lines.join("\n");
  }

  function containsVerseLeak(text, verseSnippets) {
    const body = String(text || "");
    return (verseSnippets || []).some(function (snip) {
      return snip && body.indexOf(snip) !== -1;
    });
  }

  function readAll(storage) {
    if (!storage || typeof storage.getItem !== "function") return {};
    try {
      const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function bucketId(uid) {
    return uid && typeof uid === "string" ? uid : GUEST_ID;
  }

  function readLocal(storage, uid) {
    const all = readAll(storage);
    const pack = all[bucketId(uid)] || {};
    return {
      activityLog: normalizeLog(pack.activityLog),
      activityLogSavedAt: finiteNumber(pack.activityLogSavedAt)
    };
  }

  function writeLocal(storage, uid, pack) {
    if (!storage || typeof storage.setItem !== "function") return;
    const all = readAll(storage);
    all[bucketId(uid)] = {
      activityLog: normalizeLog(pack && pack.activityLog),
      activityLogSavedAt: finiteNumber(pack && pack.activityLogSavedAt)
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  }

  function clearLocal(storage, uid) {
    if (!storage || typeof storage.setItem !== "function") return;
    const all = readAll(storage);
    delete all[bucketId(uid)];
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  }

  function readShareInclude(storage) {
    if (!storage || typeof storage.getItem !== "function") return defaultShareInclude();
    try {
      return normalizeShareInclude(JSON.parse(storage.getItem(SHARE_KEY) || "null"));
    } catch (e) {
      return defaultShareInclude();
    }
  }

  function writeShareInclude(storage, include) {
    if (!storage || typeof storage.setItem !== "function") return;
    storage.setItem(SHARE_KEY, JSON.stringify(normalizeShareInclude(include)));
  }

  function deviceId(storage) {
    if (!storage || typeof storage.getItem !== "function") return "local";
    let id = "";
    try { id = cleanId(storage.getItem(DEVICE_KEY) || ""); } catch (e) { id = ""; }
    if (id) return id;
    id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try { storage.setItem(DEVICE_KEY, id); } catch (e) {}
    return id;
  }

  function userPatch(prop, state) {
    const src = state && typeof state === "object" ? state : {};
    if (prop === "activityLog") {
      return {
        activityLog: normalizeLog(src.activityLog),
        activityLogSavedAt: finiteNumber(src.activityLogSavedAt)
      };
    }
    return { [prop]: src[prop] };
  }

  function emptyPack() {
    return { activityLog: {}, activityLogSavedAt: 0 };
  }

  /* ---------- 브라우저 UI / 추적 ---------- */
  const runtime = {
    host: null,
    tracker: null,
    tickTimer: null,
    saveTimer: null,
    bound: false,
    open: false,
    date: "",
    weekly: false,
    include: defaultShareInclude(),
    pngUrl: ""
  };

  function hostGet(name) {
    return runtime.host && typeof runtime.host[name] === "function" ? runtime.host[name] : null;
  }

  function appState() {
    const getState = hostGet("getState");
    return getState ? getState() : {};
  }

  function appToday() {
    const getToday = hostGet("getToday");
    if (getToday) return getToday();
    const state = appState();
    const tz = state.settings && typeof state.settings.tzOffsetMinutes === "number" ? state.settings.tzOffsetMinutes : 540;
    return todayStamp(new Date(), tz);
  }

  function toast(msg) {
    const fn = hostGet("showToast");
    if (fn) fn(msg);
  }

  function persistLog() {
    const persist = hostGet("persist");
    const state = appState();
    if (!state) return;
    state.activityLogSavedAt = Date.now();
    const storage = typeof localStorage !== "undefined" ? localStorage : null;
    const uidFn = hostGet("ownerId");
    if (storage) writeLocal(storage, uidFn ? uidFn() : GUEST_ID, state);
    if (persist) persist("activityLog");
  }

  function scheduleSave() {
    if (runtime.saveTimer) clearTimeout(runtime.saveTimer);
    runtime.saveTimer = setTimeout(function () {
      runtime.saveTimer = null;
      persistLog();
    }, DEBOUNCE_MS);
  }

  function applyLog(next) {
    const state = appState();
    if (!state) return;
    state.activityLog = pruneLog(next, appToday(), KEEP_DAYS);
    scheduleSave();
  }

  function currentLog() {
    const state = appState();
    return normalizeLog(state && state.activityLog, appToday());
  }

  function addTrackedDwell(ms) {
    if (!ms) return;
    const storage = typeof localStorage !== "undefined" ? localStorage : null;
    applyLog(addDwell(currentLog(), appToday(), deviceId(storage), ms, Date.now()));
  }

  function ttsActive() {
    try {
      return !!(runtime.host && runtime.host.ttsPlaying && runtime.host.ttsPlaying());
    } catch (e) {
      return false;
    }
  }

  function onTick() {
    if (!runtime.tracker) return;
    if (ttsActive()) runtime.tracker.activity(Date.now());
    addTrackedDwell(runtime.tracker.tick(Date.now()));
  }

  function markActivity() {
    if (!runtime.tracker || !runtime.tracker.snapshot().open) return;
    addTrackedDwell(runtime.tracker.activity(Date.now()));
  }

  function bindTracking() {
    if (runtime.bound || typeof document === "undefined") return;
    runtime.bound = true;
    runtime.tracker = createDwellTracker();
    const bump = function () { markActivity(); };
    ["scroll", "touchstart", "pointerdown", "keydown", "wheel"].forEach(function (type) {
      document.addEventListener(type, bump, { capture: true, passive: true });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && runtime.open) close();
    });
    document.addEventListener("visibilitychange", function () {
      if (!runtime.tracker) return;
      addTrackedDwell(runtime.tracker.setVisible(document.visibilityState !== "hidden", Date.now()));
    });
    window.addEventListener("blur", function () {
      if (!runtime.tracker) return;
      addTrackedDwell(runtime.tracker.setFocused(false, Date.now()));
    });
    window.addEventListener("focus", function () {
      if (!runtime.tracker) return;
      addTrackedDwell(runtime.tracker.setFocused(true, Date.now()));
    });
    window.addEventListener("pagehide", function () {
      if (runtime.tracker) addTrackedDwell(runtime.tracker.close(Date.now()));
      if (runtime.saveTimer) {
        clearTimeout(runtime.saveTimer);
        runtime.saveTimer = null;
        persistLog();
      }
    });
    runtime.tickTimer = setInterval(onTick, TICK_MS);
  }

  function onChapterOpen(book, chapter) {
    bindTracking();
    const added = runtime.tracker.openChapter(book, chapter, Date.now());
    addTrackedDwell(added);
    applyLog(recordChapter(currentLog(), appToday(), book, chapter, Date.now()));
  }

  function onChapterClose() {
    if (!runtime.tracker) return;
    addTrackedDwell(runtime.tracker.close(Date.now()));
  }

  function onReciteCheck(cardId) {
    applyLog(recordReciteCheck(currentLog(), appToday(), cardId, Date.now()));
  }

  function metricCard(label, value, hint) {
    return '<div class="dr-metric"><b>' + escapeHtml(value) + "</b><span>" + escapeHtml(label) + "</span>"
      + (hint ? '<em>' + escapeHtml(hint) + "</em>" : "") + "</div>";
  }

  function chapterListHtml(list, emptyText) {
    if (!list || !list.length) return '<p class="dr-empty">' + escapeHtml(emptyText) + "</p>";
    return '<ul class="dr-chapters">' + list.map(function (row) {
      return "<li>" + escapeHtml(chapterLabel(row.book, row.chapter)) + "</li>";
    }).join("") + "</ul>";
  }

  function renderView() {
    const date = runtime.date || appToday();
    const report = aggregateDay(appState(), date, currentLog());
    const week = aggregateWeek(appState(), date, currentLog());
    const include = runtime.include;
    const checks = SHARE_ITEMS.map(function (item) {
      return '<label class="dr-check"><input type="checkbox" data-dr-inc="' + item.id + '"'
        + (include[item.id] ? " checked" : "") + "> " + escapeHtml(item.label) + "</label>";
    }).join("");
    const weekHtml = runtime.weekly ? (
      '<div class="card dr-week">'
      + '<div class="section-title">이번 주 요약</div>'
      + '<p class="section-desc">' + escapeHtml(fmtDateKor(week.start) + " ~ " + fmtDateKor(week.end)) + "</p>"
      + '<div class="dr-metrics">'
      + metricCard("머문 시간", formatDuration(week.sum.dwellMs), "기록 시작 이후")
      + metricCard("읽기표 완료", week.sum.plan + "장")
      + metricCard("암송 체크", week.sum.reciteChecks + "회")
      + metricCard("묵상노트", week.sum.journal + "건")
      + metricCard("기도제목", week.sum.prayers + "건")
      + metricCard("포인트", week.sum.points + "P")
      + "</div></div>"
    ) : "";
    return ''
      + '<div class="dr-view" id="dailyReportView" role="dialog" aria-modal="true" aria-label="일일 보고서">'
      + '<div class="dr-sheet">'
      + '<div class="dr-head"><h2>📊 일일 보고서</h2><button type="button" class="close-x" id="drClose" aria-label="닫기">✕</button></div>'
      + '<div class="dr-nav">'
      + '<button type="button" class="btn outline small" id="drPrev">‹ 이전</button>'
      + '<input type="date" id="drDate" value="' + escapeHtml(date) + '">'
      + '<button type="button" class="btn outline small" id="drNext">다음 ›</button>'
      + "</div>"
      + '<p class="dr-datekor">' + escapeHtml(fmtDateKor(date)) + "</p>"
      + '<div class="dr-toggle"><button type="button" class="btn ' + (runtime.weekly ? "" : "outline") + ' small" id="drWeekly">'
      + (runtime.weekly ? "하루 보기" : "주간 요약") + "</button></div>"
      + weekHtml
      + '<div class="dr-metrics">'
      + metricCard("본문에 머문 시간", formatDuration(report.dwellMs), "이 기능 이후부터 기록")
      + metricCard("읽기표 완료", report.planChapters.length + "장")
      + metricCard("열어 본 장", report.chaptersOpened.length + "장")
      + metricCard("암송 체크", report.reciteChecks + "회")
      + metricCard("암송 시험", report.reciteTests + "회")
      + metricCard("묵상노트", report.journalCount + "건")
      + metricCard("기도제목", report.prayersWritten + "건")
      + metricCard("기도 응답", report.prayersAnswered + "건")
      + metricCard("감사 목록", report.gratitudeCount + "건")
      + metricCard("100감사", report.hundredThanksCount + "건")
      + metricCard("교제 기록", report.fellowshipCount + "건")
      + metricCard("할 일 완료", report.todosDone + "건")
      + metricCard("오늘 포인트", report.points + "P")
      + "</div>"
      + '<div class="card"><div class="section-title">오늘 읽은 장</div>'
      + '<p class="section-desc">성경읽기표에서 완료로 표시한 장이에요. 구절 본문은 넣지 않아요.</p>'
      + chapterListHtml(report.planChapters, "이 날짜에 완료한 장이 없어요.")
      + "</div>"
      + '<div class="card"><div class="section-title">열어 본 장</div>'
      + chapterListHtml(report.chaptersOpened, "이 날짜에 열어 본 장 기록이 없어요.")
      + "</div>"
      + '<div class="card"><label class="dr-memo-label" for="drMemo">오늘의 한 줄</label>'
      + '<input type="text" id="drMemo" maxlength="' + MAX_MEMO + '" value="' + escapeHtml(report.memo) + '" placeholder="오늘을 한 줄로 남겨 보세요">'
      + "</div>"
      + '<div class="card"><div class="section-title">공유할 항목</div><div class="dr-checks">' + checks + "</div>"
      + '<label class="dr-check dr-zeros"><input type="checkbox" id="drIncludeZeros"'
      + (include.includeZeros ? " checked" : "") + "> 0건 항목도 포함</label>"
      + '<div class="dr-share">'
      + '<button type="button" class="btn gold" id="drShareText">텍스트 공유</button>'
      + '<button type="button" class="btn sage" id="drShareImage">이미지 공유/저장</button>'
      + "</div>"
      + '<div class="dr-preview" id="drPreview" hidden><img id="drPreviewImg" alt="일일 보고서 이미지"><p>이미지가 바로 저장되지 않으면 그림을 길게 눌러 저장해 주세요.</p></div>'
      + "</div>"
      + '<p class="dr-attr">' + escapeHtml(APP_TITLE + " · " + APP_SUB) + "</p>"
      + "</div></div>";
  }

  function currentReport() {
    return aggregateDay(appState(), runtime.date || appToday(), currentLog());
  }

  function currentWeekly() {
    return runtime.weekly ? aggregateWeek(appState(), runtime.date || appToday(), currentLog()) : null;
  }

  async function shareText() {
    const text = formatShareText(currentReport(), runtime.include, currentWeekly());
    try {
      if (navigator.share) {
        await navigator.share({ title: APP_TITLE + " 일일 보고서", text: text });
        return;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        toast("보고서 글을 복사했어요.");
        return;
      }
    } catch (e) {}
    toast("공유를 지원하지 않아 글을 복사하지 못했어요.");
  }

  function wrapText(ctx, text, maxWidth) {
    const chars = String(text || "").split("");
    const lines = [];
    let line = "";
    chars.forEach(function (ch) {
      const next = line + ch;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawReportCard(report, include, weekly) {
    const width = 720;
    const outer = 28;
    const pad = 52;
    const rows = shareMetrics(report, include, weekly);
    const metricRows = rows.filter(function (row) { return row.id !== "memo"; });
    const memoRow = rows.filter(function (row) { return row.id === "memo"; })[0];
    const detailLines = [];
    metricRows.forEach(function (row) {
      (row.details || []).forEach(function (label) {
        detailLines.push(row.label + " · " + label);
      });
    });
    const gridRows = Math.ceil(metricRows.length / 2) || 0;
    const headerH = 118;
    const gridH = gridRows * 62;
    const detailH = detailLines.length ? 28 + detailLines.length * 28 : 0;
    const memoH = memoRow ? 64 : 0;
    const footerH = 78;
    const height = outer * 2 + headerH + gridH + detailH + memoH + footerH;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    const paper = dark ? "#14181F" : "#F5F0E4";
    const card = dark ? "#212733" : "#FFFDF7";
    const ink = dark ? "#E9E6E0" : "#22271F";
    const muted = dark ? "#AEB3BE" : "#5B5A4E";
    const navy = dark ? "#DCE3F1" : "#212B42";
    const gold = dark ? "#D9AE6E" : "#8F6A2E";
    const line = dark ? "#353D4D" : "#DED2B4";
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = card;
    roundRect(ctx, outer, outer, width - outer * 2, height - outer * 2, 22);
    ctx.fill();
    let y = outer + 46;
    ctx.fillStyle = navy;
    ctx.font = "700 32px 'Noto Serif KR', serif";
    ctx.fillText("일일 보고서", pad, y);
    y += 34;
    ctx.fillStyle = gold;
    ctx.font = "500 20px 'Noto Sans KR', sans-serif";
    const heading = weekly && weekly.sum
      ? fmtDateKor(weekly.start) + " ~ " + fmtDateKor(weekly.end)
      : fmtDateKor(report && report.date);
    ctx.fillText(heading, pad, y);
    y += 26;
    ctx.fillStyle = muted;
    ctx.font = "400 15px 'Noto Sans KR', sans-serif";
    ctx.fillText(APP_TITLE + " · " + APP_SUB, pad, y);
    y += 28;
    const colW = (width - pad * 2 - 16) / 2;
    metricRows.forEach(function (row, idx) {
      const col = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const x = pad + col * (colW + 16);
      const top = y + rowIdx * 62;
      ctx.fillStyle = muted;
      ctx.font = "500 14px 'Noto Sans KR', sans-serif";
      ctx.fillText(row.emoji + " " + row.label, x, top);
      ctx.fillStyle = ink;
      ctx.font = "700 20px 'Noto Sans KR', sans-serif";
      ctx.fillText(row.value, x, top + 28);
      if (col === 1 || idx === metricRows.length - 1) {
        ctx.strokeStyle = line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad, top + 42);
        ctx.lineTo(width - pad, top + 42);
        ctx.stroke();
      }
    });
    y += gridH + 8;
    if (detailLines.length) {
      ctx.fillStyle = muted;
      ctx.font = "500 14px 'Noto Sans KR', sans-serif";
      ctx.fillText("읽은 장", pad, y);
      y += 24;
      ctx.fillStyle = ink;
      ctx.font = "400 18px 'Noto Sans KR', sans-serif";
      detailLines.forEach(function (label) {
        wrapText(ctx, "· " + label, width - pad * 2).forEach(function (part) {
          ctx.fillText(part, pad, y);
          y += 28;
        });
      });
    }
    if (memoRow) {
      ctx.fillStyle = muted;
      ctx.font = "500 14px 'Noto Sans KR', sans-serif";
      ctx.fillText("오늘의 한 줄", pad, y + 8);
      ctx.fillStyle = ink;
      ctx.font = "400 18px 'Noto Sans KR', sans-serif";
      wrapText(ctx, memoRow.value, width - pad * 2).slice(0, 2).forEach(function (part, i) {
        ctx.fillText(part, pad, y + 34 + i * 24);
      });
      y += memoH;
    }
    const footerY = height - outer - 36;
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(pad, footerY - 22);
    ctx.lineTo(width - pad, footerY - 22);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.font = "400 14px 'Noto Sans KR', sans-serif";
    ctx.fillText(APP_TITLE + " · " + APP_SUB, pad, footerY);
    ctx.fillText("성경 구절 본문은 넣지 않고 책과 장만 적습니다.", pad, footerY + 20);
    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      if (canvas.toBlob) canvas.toBlob(function (blob) { resolve(blob); }, "image/png");
      else resolve(null);
    });
  }

  async function shareImage() {
    const canvas = drawReportCard(currentReport(), runtime.include, currentWeekly());
    const blob = await canvasToBlob(canvas);
    if (!blob) {
      toast("이미지를 만들지 못했어요.");
      return canvas;
    }
    const file = new File([blob], "라이프플래너_일일보고서_" + (runtime.date || appToday()) + ".png", { type: "image/png" });
    const preview = document.getElementById("drPreview");
    const img = document.getElementById("drPreviewImg");
    if (runtime.pngUrl) URL.revokeObjectURL(runtime.pngUrl);
    runtime.pngUrl = URL.createObjectURL(blob);
    if (preview && img) {
      img.src = runtime.pngUrl;
      preview.hidden = false;
    }
    try {
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: APP_TITLE + " 일일 보고서" });
        return canvas;
      }
    } catch (e) {
      if (e && e.name === "AbortError") return canvas;
    }
    try {
      const a = document.createElement("a");
      a.href = runtime.pngUrl;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast("이미지를 저장했어요. 바로 받아지지 않으면 아래 그림을 길게 눌러 주세요.");
    } catch (e) {
      toast("이미지를 저장하지 못했어요. 아래 그림을 길게 눌러 저장해 주세요.");
    }
    return canvas;
  }

  function paint() {
    const rootEl = document.getElementById("dailyReportRoot");
    if (!rootEl) return;
    if (!runtime.open) {
      rootEl.innerHTML = "";
      rootEl.hidden = true;
      document.body.classList.remove("daily-report-open");
      return;
    }
    rootEl.hidden = false;
    document.body.classList.add("daily-report-open");
    rootEl.innerHTML = renderView();
    bindView();
  }

  function bindView() {
    const closeBtn = document.getElementById("drClose");
    if (closeBtn) closeBtn.addEventListener("click", close);
    const prev = document.getElementById("drPrev");
    const next = document.getElementById("drNext");
    const dateEl = document.getElementById("drDate");
    if (prev) prev.addEventListener("click", function () { runtime.date = shiftDate(runtime.date, -1); paint(); });
    if (next) next.addEventListener("click", function () { runtime.date = shiftDate(runtime.date, 1); paint(); });
    if (dateEl) dateEl.addEventListener("change", function () {
      const nextDate = cleanDate(dateEl.value);
      if (nextDate) { runtime.date = nextDate; paint(); }
    });
    const weekly = document.getElementById("drWeekly");
    if (weekly) weekly.addEventListener("click", function () { runtime.weekly = !runtime.weekly; paint(); });
    document.querySelectorAll("[data-dr-inc]").forEach(function (box) {
      box.addEventListener("change", function () {
        runtime.include[box.getAttribute("data-dr-inc")] = !!box.checked;
        writeShareInclude(typeof localStorage !== "undefined" ? localStorage : null, runtime.include);
      });
    });
    const zeros = document.getElementById("drIncludeZeros");
    if (zeros) zeros.addEventListener("change", function () {
      runtime.include.includeZeros = !!zeros.checked;
      writeShareInclude(typeof localStorage !== "undefined" ? localStorage : null, runtime.include);
    });
    const memo = document.getElementById("drMemo");
    if (memo) memo.addEventListener("change", function () {
      applyLog(setMemo(currentLog(), runtime.date, memo.value, Date.now()));
    });
    const shareTextBtn = document.getElementById("drShareText");
    if (shareTextBtn) shareTextBtn.addEventListener("click", function () { shareText(); });
    const shareImageBtn = document.getElementById("drShareImage");
    if (shareImageBtn) shareImageBtn.addEventListener("click", function () { shareImage(); });
  }

  function open(date) {
    runtime.open = true;
    runtime.date = cleanDate(date) || appToday();
    runtime.include = readShareInclude(typeof localStorage !== "undefined" ? localStorage : null);
    paint();
  }

  function close() {
    runtime.open = false;
    paint();
  }

  function isOpen() {
    return !!runtime.open;
  }

  function install(host) {
    runtime.host = host || {};
    bindTracking();
    if (typeof document !== "undefined" && !document.getElementById("dailyReportRoot")) {
      const rootEl = document.createElement("div");
      rootEl.id = "dailyReportRoot";
      rootEl.hidden = true;
      document.body.appendChild(rootEl);
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    SHARE_KEY: SHARE_KEY,
    GUEST_ID: GUEST_ID,
    KEEP_DAYS: KEEP_DAYS,
    IDLE_MS: IDLE_MS,
    SESSION_CAP_MS: SESSION_CAP_MS,
    DAY_CAP_MS: DAY_CAP_MS,
    SHARE_ITEMS: SHARE_ITEMS,
    APP_TITLE: APP_TITLE,
    cleanDate: cleanDate,
    todayStamp: todayStamp,
    shiftDate: shiftDate,
    formatDuration: formatDuration,
    chapterToken: chapterToken,
    normalizeLog: normalizeLog,
    mergeLogs: mergeLogs,
    mergeDay: mergeDay,
    pick: pick,
    addDwell: addDwell,
    recordChapter: recordChapter,
    recordReciteCheck: recordReciteCheck,
    setMemo: setMemo,
    createDwellTracker: createDwellTracker,
    aggregateDay: aggregateDay,
    aggregateWeek: aggregateWeek,
    formatShareText: formatShareText,
    shareMetrics: shareMetrics,
    containsVerseLeak: containsVerseLeak,
    defaultShareInclude: defaultShareInclude,
    normalizeShareInclude: normalizeShareInclude,
    readLocal: readLocal,
    writeLocal: writeLocal,
    clearLocal: clearLocal,
    readShareInclude: readShareInclude,
    writeShareInclude: writeShareInclude,
    deviceId: deviceId,
    userPatch: userPatch,
    emptyPack: emptyPack,
    pruneLog: pruneLog,
    dwellTotal: dwellTotal,
    escapeHtml: escapeHtml,
    install: install,
    open: open,
    close: close,
    isOpen: isOpen,
    onChapterOpen: onChapterOpen,
    onChapterClose: onChapterClose,
    onReciteCheck: onReciteCheck,
    drawReportCard: drawReportCard,
    persistNow: persistLog
  };
});
