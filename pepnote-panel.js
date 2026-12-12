/* 라이프플래너 안의 펩노트 입력 화면.
   월간·주간 칸만 고치고, 문서에 이미 있는 다른 칸은 그대로 둡니다.
   저장은 pepnote-sync.js 의 트랜잭션을 통해 { data, updatedAt } 모양으로만 나갑니다.
   브라우저 스크립트와 Node 테스트가 같은 합치기 함수를 씁니다.
*/
(function (root, factory) {
  var Sync = null;
  if (typeof module === "object" && module.exports && typeof require === "function") {
    Sync = require("./pepnote-sync.js");
  } else if (root && root.PepnoteSync) {
    Sync = root.PepnoteSync;
  }
  var api = factory(Sync || {});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.PepnotePanel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Sync) {
  "use strict";

  var MONTH_FIELDS = [
    { key: "notes", label: "월간 메모" },
    { key: "basics", label: "BASICS · 기본 경건" },
    { key: "teamwork", label: "TEAMWORK · 동역" },
    { key: "ministry", label: "MINISTRY · 사역" },
    { key: "personal", label: "PERSONAL · 개인" },
    { key: "prayer", label: "PRAYER · 기도제목" }
  ];
  var WEEK_FIELDS = [
    { key: "highlight", label: "HIGHLIGHT" },
    { key: "lesson", label: "LESSON" },
    { key: "evaluate", label: "EVALUATE" }
  ];
  var DAY_LABEL = { sun: "일", mon: "월", tue: "화", wed: "수", thu: "목", fri: "금", sat: "토" };

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function oneLine(text) {
    if (typeof text !== "string") return "";
    return text.replace(/\s+/g, " ").trim();
  }

  function utf8Bytes(s) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }

  function clone(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    return JSON.parse(JSON.stringify(obj));
  }

  function addDays(dateStr, n) {
    var y = Number(dateStr.slice(0, 4));
    var m = Number(dateStr.slice(5, 7));
    var d = Number(dateStr.slice(8, 10));
    var dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
  }

  function cleanId(id) {
    if (typeof id !== "string") return "";
    if (id.indexOf("lp_") === 0) return "";
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return "";
    return id;
  }

  function newEventId() {
    return "e_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function normalizeEvent(raw) {
    if (!raw || typeof raw !== "object") return null;
    var day = typeof raw.day === "string" ? raw.day : "";
    if (!Sync.DAY_KEYS || Sync.DAY_KEYS.indexOf(day) < 0) return null;
    var start = Sync.normalizeTime(raw.start);
    var end = Sync.normalizeTime(raw.end);
    if (!start || !end || end <= start) return null;
    var text = oneLine(raw.text).slice(0, 200);
    if (!text) return null;
    var id = cleanId(raw.id) || newEventId();
    return { id: id, day: day, start: start, end: end, text: text, color: Sync.EVENT_COLOR };
  }

  function applyMonthPatch(obj, patch) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
    patch = patch || {};
    MONTH_FIELDS.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(patch, field.key) && typeof patch[field.key] === "string") {
        obj[field.key] = patch[field.key];
      }
    });
    if (patch.days && typeof patch.days === "object" && !Array.isArray(patch.days) && !Array.isArray(obj.days)) {
      if (!obj.days || typeof obj.days !== "object") obj.days = {};
      Object.keys(patch.days).forEach(function (day) {
        if (!/^(?:[1-9]|[12]\d|3[01])$/.test(day)) return;
        if (typeof patch.days[day] !== "string") return;
        obj.days[day] = patch.days[day];
      });
    }
    return obj;
  }

  function applyWeekPatch(obj, patch) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
    patch = patch || {};
    WEEK_FIELDS.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(patch, field.key) && typeof patch[field.key] === "string") {
        obj[field.key] = patch[field.key];
      }
    });
    if (patch.dolist && typeof patch.dolist === "object" && !Array.isArray(patch.dolist) && !Array.isArray(obj.dolist)) {
      if (!obj.dolist || typeof obj.dolist !== "object") obj.dolist = {};
      (Sync.DAY_KEYS || []).forEach(function (key) {
        if (Object.prototype.hasOwnProperty.call(patch.dolist, key) && typeof patch.dolist[key] === "string") {
          obj.dolist[key] = patch.dolist[key];
        }
      });
    }
    var delta = patch.events;
    if (delta && typeof delta === "object") {
      var adding = Array.isArray(delta.add) ? delta.add : [];
      var removing = Array.isArray(delta.remove) ? delta.remove : [];
      if ((adding.length || removing.length) && (obj.events == null || Array.isArray(obj.events))) {
        if (!(obj.events == null && !adding.length)) {
          var drop = {};
          removing.forEach(function (id) { drop[String(id)] = true; });
          var kept = (Array.isArray(obj.events) ? obj.events : []).filter(function (ev) {
            if (!ev || ev.id == null) return true;
            return !drop[String(ev.id)];
          });
          adding.forEach(function (raw) {
            var ev = normalizeEvent(raw);
            if (!ev) return;
            if (kept.some(function (item) { return item && String(item.id) === ev.id; })) return;
            kept.push(ev);
          });
          obj.events = kept;
        }
      }
    }
    return obj;
  }

  function mergeMonthPatch(existing, patch) {
    var obj = clone(existing);
    applyMonthPatch(obj, patch);
    return obj;
  }

  function mergeWeekPatch(existing, patch) {
    var obj = clone(existing);
    applyWeekPatch(obj, patch);
    return obj;
  }

  function buildDocPayload(obj, nowMs) {
    if (typeof Sync.buildPayload !== "function") return null;
    var payload = Sync.buildPayload(obj, nowMs);
    if (!payload || typeof payload.data !== "string" || typeof payload.updatedAt !== "number") return null;
    if (!Number.isFinite(payload.updatedAt)) return null;
    if (utf8Bytes(payload.data) > Sync.MAX_DATA_BYTES) return null;
    return { data: payload.data, updatedAt: payload.updatedAt };
  }

  function monthIdOf(dateStr) {
    return dateStr ? dateStr.slice(0, 7) : "";
  }

  function weekIdOf(dateStr) {
    return Sync.sundayWeekId ? Sync.sundayWeekId(dateStr) : "";
  }

  function formatKor(dateStr) {
    var y = Number(dateStr.slice(0, 4));
    var m = Number(dateStr.slice(5, 7));
    var d = Number(dateStr.slice(8, 10));
    return y + "년 " + m + "월 " + d + "일";
  }

  function copyEvents(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (ev) {
      if (!ev || typeof ev !== "object") return ev;
      var copy = {};
      Object.keys(ev).forEach(function (key) { copy[key] = ev[key]; });
      return copy;
    });
  }

  function draftFromMonth(doc) {
    var draft = { days: {}, locked: {}, daysLocked: {}, daysLockedAll: Array.isArray(doc.days) };
    MONTH_FIELDS.forEach(function (field) {
      var value = doc[field.key];
      if (typeof value === "string") draft[field.key] = value;
      else if (value == null) draft[field.key] = "";
      else { draft[field.key] = ""; draft.locked[field.key] = true; }
    });
    var days = doc.days && typeof doc.days === "object" && !Array.isArray(doc.days) ? doc.days : {};
    Object.keys(days).forEach(function (key) {
      if (typeof days[key] === "string") draft.days[key] = days[key];
      else draft.daysLocked[key] = true;
    });
    return draft;
  }

  function draftFromWeek(doc) {
    var draft = {
      locked: {},
      dolist: {},
      dolistLocked: {},
      dolistLockedAll: Array.isArray(doc.dolist),
      events: [],
      eventsLocked: doc.events != null && !Array.isArray(doc.events)
    };
    WEEK_FIELDS.forEach(function (field) {
      var value = doc[field.key];
      if (typeof value === "string") draft[field.key] = value;
      else if (value == null) draft[field.key] = "";
      else { draft[field.key] = ""; draft.locked[field.key] = true; }
    });
    var src = doc.dolist && typeof doc.dolist === "object" && !Array.isArray(doc.dolist) ? doc.dolist : null;
    (Sync.DAY_KEYS || []).forEach(function (key) {
      if (!src || src[key] == null) draft.dolist[key] = "";
      else if (typeof src[key] === "string") draft.dolist[key] = src[key];
      else { draft.dolist[key] = ""; draft.dolistLocked[key] = true; }
    });
    if (!draft.eventsLocked) draft.events = copyEvents(doc.events);
    return draft;
  }

  function collectMonthPatch(slot) {
    var doc = slot.doc || {};
    var draft = slot.draft || {};
    var patch = {};
    MONTH_FIELDS.forEach(function (field) {
      if (draft.locked && draft.locked[field.key]) return;
      var cur = typeof draft[field.key] === "string" ? draft[field.key] : "";
      var prev = typeof doc[field.key] === "string" ? doc[field.key] : (doc[field.key] == null ? "" : null);
      if (prev === null || cur === prev) return;
      patch[field.key] = cur;
    });
    if (!draft.daysLockedAll) {
      var orig = doc.days && typeof doc.days === "object" && !Array.isArray(doc.days) ? doc.days : {};
      var daysPatch = {};
      var days = draft.days || {};
      Object.keys(days).forEach(function (key) {
        if (draft.daysLocked && draft.daysLocked[key]) return;
        if (typeof days[key] !== "string") return;
        var prev = typeof orig[key] === "string" ? orig[key] : "";
        if (days[key] !== prev) daysPatch[key] = days[key];
      });
      if (Object.keys(daysPatch).length) patch.days = daysPatch;
    }
    return patch;
  }

  function eventsDelta(original, current) {
    var orig = Array.isArray(original) ? original : [];
    var cur = Array.isArray(current) ? current : [];
    var curIds = {};
    var add = [];
    cur.forEach(function (ev) {
      var id = ev && ev.id != null ? String(ev.id) : "";
      if (id) curIds[id] = true;
      var known = orig.some(function (item) { return item && String(item.id) === id; });
      if (!known) add.push(ev);
    });
    var remove = [];
    orig.forEach(function (ev) {
      if (!ev || ev.id == null) return;
      if (!curIds[String(ev.id)]) remove.push(ev.id);
    });
    return { add: add, remove: remove };
  }

  function collectWeekPatch(slot) {
    var doc = slot.doc || {};
    var draft = slot.draft || {};
    var patch = {};
    WEEK_FIELDS.forEach(function (field) {
      if (draft.locked && draft.locked[field.key]) return;
      var cur = typeof draft[field.key] === "string" ? draft[field.key] : "";
      var prev = typeof doc[field.key] === "string" ? doc[field.key] : (doc[field.key] == null ? "" : null);
      if (prev === null || cur === prev) return;
      patch[field.key] = cur;
    });
    if (!draft.dolistLockedAll) {
      var orig = doc.dolist && typeof doc.dolist === "object" && !Array.isArray(doc.dolist) ? doc.dolist : {};
      var dolist = {};
      var changed = false;
      (Sync.DAY_KEYS || []).forEach(function (key) {
        if (draft.dolistLocked && draft.dolistLocked[key]) return;
        var cur = draft.dolist && typeof draft.dolist[key] === "string" ? draft.dolist[key] : "";
        var prev = typeof orig[key] === "string" ? orig[key] : "";
        if (cur !== prev) { dolist[key] = cur; changed = true; }
      });
      if (changed) patch.dolist = dolist;
    }
    if (!draft.eventsLocked) {
      var delta = eventsDelta(doc.events, draft.events);
      if (delta.add.length || delta.remove.length) patch.events = delta;
    }
    return patch;
  }

  function emptySlot() {
    return { key: "", doc: null, draft: null, loading: false, error: "" };
  }

  var todayFn = null;
  var cursor = "";
  var subtab = "month";
  var dolistDay = "";
  var monthSlot = emptySlot();
  var weekSlot = emptySlot();
  var statusKind = "idle";
  var statusText = "";
  var dirty = false;
  var saving = false;
  var saveAgain = false;
  var saveChain = Promise.resolve();
  var autoTimer = null;
  var loadToken = 0;
  var seenUid = "";
  var authHooked = false;
  var bootStarted = false;

  function todayStr() {
    if (todayFn) {
      try {
        var value = todayFn();
        if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Sync.jsWeekday(value) >= 0) return value;
      } catch (e) { /* 앱 날짜를 못 구하면 기기 날짜를 써요 */ }
    }
    var now = new Date();
    return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
  }

  function ensureCursor() {
    if (!cursor || !Sync.jsWeekday || Sync.jsWeekday(cursor) < 0) cursor = todayStr();
    if (!dolistDay) dolistDay = (Sync.dayKey && Sync.dayKey(cursor)) || "sun";
    return cursor;
  }

  function setStatus(kind, text) {
    statusKind = kind || "idle";
    statusText = text || "";
    if (typeof document === "undefined") return;
    var el = document.querySelector("#pepnoteRoot [data-pep-status]");
    if (!el) return;
    el.textContent = statusText;
    el.className = "pep-status pep-status-" + statusKind;
  }

  function currentSlot() {
    return subtab === "week" ? weekSlot : monthSlot;
  }

  function currentId() {
    ensureCursor();
    return subtab === "week" ? weekIdOf(cursor) : monthIdOf(cursor);
  }

  function idError(which, id) {
    if (which === "week") return Sync.checkWeekId ? Sync.checkWeekId(id) : null;
    return Sync.checkMonthId ? Sync.checkMonthId(id) : null;
  }

  function resetSlots() {
    monthSlot = emptySlot();
    weekSlot = emptySlot();
  }

  function pullForm() {
    if (typeof document === "undefined") return;
    var root = document.getElementById("pepnoteRoot");
    var draft = currentSlot().draft;
    if (!root || !draft) return;
    root.querySelectorAll("[data-pep-field]").forEach(function (el) {
      var key = el.getAttribute("data-pep-field");
      if (!key || (draft.locked && draft.locked[key])) return;
      draft[key] = el.value;
    });
    var dayEl = root.querySelector("[data-pep-day]");
    if (dayEl && !draft.daysLockedAll) {
      var day = dayEl.getAttribute("data-pep-day");
      if (day && !(draft.daysLocked && draft.daysLocked[day])) {
        if (!draft.days) draft.days = {};
        draft.days[day] = dayEl.value;
      }
    }
    var listEl = root.querySelector("[data-pep-dolist]");
    if (listEl && draft.dolist && !draft.dolistLockedAll) {
      var listKey = listEl.getAttribute("data-pep-dolist");
      if (listKey && !(draft.dolistLocked && draft.dolistLocked[listKey])) draft.dolist[listKey] = listEl.value;
    }
  }

  function saveCurrent() {
    if (saving) {
      saveAgain = true;
      return saveChain;
    }
    pullForm();
    var which = subtab;
    var slot = which === "week" ? weekSlot : monthSlot;
    if (!slot.draft || !slot.doc) return Promise.resolve();
    var id = which === "week" ? weekIdOf(cursor) : monthIdOf(cursor);
    var keyAtSave = which + ":" + id;
    var patch = which === "week" ? collectWeekPatch(slot) : collectMonthPatch(slot);
    if (!Object.keys(patch).length) {
      dirty = false;
      setStatus("ok", "저장됨");
      return Promise.resolve();
    }
    var bad = idError(which, id);
    if (bad) {
      setStatus("err", Sync.explainError(bad));
      return Promise.resolve();
    }
    var user = Sync.getPepUser ? Sync.getPepUser() : null;
    if (!user || user.emailVerified !== true) {
      setStatus("err", Sync.explainError({ code: user ? "pep/not-verified" : "unauthenticated" }));
      return Promise.resolve();
    }
    saving = true;
    setStatus("busy", "저장 중…");
    var write = which === "week" ? Sync.saveWeekFields(id, patch) : Sync.saveMonthFields(id, patch);
    saveChain = write.then(function () {
      if (slot.key === keyAtSave && slot.doc) {
        slot.doc = which === "week" ? mergeWeekPatch(slot.doc, patch) : mergeMonthPatch(slot.doc, patch);
        if (which === "week" && slot.draft && !saveAgain && Array.isArray(slot.doc.events)) {
          slot.draft.events = copyEvents(slot.doc.events);
        }
      }
      if (slot.key === keyAtSave && !saveAgain) dirty = false;
      if (!saveAgain) setStatus("ok", "저장됨");
    }, function (err) {
      dirty = true;
      setStatus("err", Sync.explainError ? Sync.explainError(err) : "펩노트에 저장하지 못했어요.");
    }).then(function () {
      saving = false;
      if (saveAgain) {
        saveAgain = false;
        return saveCurrent();
      }
    });
    return saveChain;
  }

  function noteEdit() {
    dirty = true;
    if (saving) saveAgain = true;
    if (statusKind === "ok") setStatus("idle", "");
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      autoTimer = null;
      saveCurrent();
    }, 900);
  }

  function needLoad() {
    var user = Sync.getPepUser ? Sync.getPepUser() : null;
    if (!user || user.emailVerified !== true) return false;
    var which = subtab;
    var id = currentId();
    if (idError(which, id)) return false;
    var slot = which === "week" ? weekSlot : monthSlot;
    return !(slot.key === which + ":" + id && (slot.doc || slot.loading));
  }

  function ensureLoaded() {
    var user = Sync.getPepUser ? Sync.getPepUser() : null;
    if (!user || user.emailVerified !== true) return;
    var which = subtab;
    var id = currentId();
    var slot = which === "week" ? weekSlot : monthSlot;
    var bad = idError(which, id);
    var key = which + ":" + id;
    if (bad) {
      slot.key = key;
      slot.loading = false;
      slot.doc = null;
      slot.draft = null;
      slot.error = Sync.explainError(bad);
      return;
    }
    if (slot.key === key && (slot.doc || slot.loading)) return;
    var token = ++loadToken;
    slot.key = key;
    slot.loading = true;
    slot.error = "";
    slot.doc = null;
    slot.draft = null;
    var read = which === "week" ? Sync.readWeekDoc(id) : Sync.readMonthDoc(id);
    read.then(function (data) {
      if (token !== loadToken || slot.key !== key) return;
      slot.doc = data && typeof data === "object" && !Array.isArray(data) ? data : {};
      slot.draft = which === "week" ? draftFromWeek(slot.doc) : draftFromMonth(slot.doc);
      slot.loading = false;
      slot.error = "";
      if (!saving) dirty = false;
      if (typeof document !== "undefined" && document.getElementById("pepnoteRoot") && subtab === which) renderIntoRoot();
    }, function (err) {
      if (token !== loadToken || slot.key !== key) return;
      slot.loading = false;
      slot.doc = null;
      slot.draft = null;
      slot.error = Sync.explainError ? Sync.explainError(err) : "기록을 불러오지 못했어요.";
      if (typeof document !== "undefined" && document.getElementById("pepnoteRoot") && subtab === which) renderIntoRoot();
    });
  }

  function renderIntoRoot() {
    if (typeof document === "undefined") return;
    var root = document.getElementById("pepnoteRoot");
    if (!root) return;
    root.innerHTML = render();
    revealDay(root);
  }

  function revealDay(root) {
    var scroller = root.querySelector(".pep-days");
    var on = root.querySelector(".pep-day.on");
    if (!scroller || !on) return;
    var left = on.offsetLeft - (scroller.clientWidth - on.offsetWidth) / 2;
    scroller.scrollLeft = Math.max(0, left);
  }

  function shiftMonth(delta) {
    ensureCursor();
    var y = Number(cursor.slice(0, 4));
    var m = Number(cursor.slice(5, 7));
    var d = Number(cursor.slice(8, 10));
    var dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    var ny = dt.getUTCFullYear();
    var nm = dt.getUTCMonth() + 1;
    if (ny < Sync.YEAR_MIN || ny > Sync.YEAR_MAX) {
      setStatus("err", Sync.explainError({ code: "pep/bad-id" }));
      return false;
    }
    var dim = Sync.datesInMonth(ny, nm - 1).length || 28;
    var nd = Math.min(d, dim);
    cursor = ny + "-" + pad2(nm) + "-" + pad2(nd);
    return true;
  }

  function shiftWeek(delta) {
    ensureCursor();
    var moved = addDays(cursor, delta * 7);
    var wid = weekIdOf(moved);
    if (Sync.checkWeekId && Sync.checkWeekId(wid)) {
      setStatus("err", Sync.explainError({ code: "pep/bad-id" }));
      return false;
    }
    cursor = moved;
    return true;
  }

  function goToday() {
    var next = todayStr();
    var year = Number(next.slice(0, 4));
    if (year < Sync.YEAR_MIN || year > Sync.YEAR_MAX) {
      setStatus("err", Sync.explainError({ code: "pep/bad-id" }));
      return false;
    }
    cursor = next;
    var key = Sync.dayKey && Sync.dayKey(cursor);
    if (key) dolistDay = key;
    return true;
  }

  function afterMove() {
    if (statusKind === "err") setStatus("idle", "");
    ensureLoaded();
    renderIntoRoot();
  }

  function navigate(kind) {
    pullForm();
    var pending = dirty ? saveCurrent() : Promise.resolve();
    var moved = false;
    if (kind === "today") moved = goToday();
    else if (kind === "prev") moved = subtab === "week" ? shiftWeek(-1) : shiftMonth(-1);
    else moved = subtab === "week" ? shiftWeek(1) : shiftMonth(1);
    if (moved) afterMove();
    return pending;
  }

  function setSub(next) {
    if (next !== "month" && next !== "week") return;
    if (next === subtab) return;
    pullForm();
    var pending = dirty ? saveCurrent() : Promise.resolve();
    subtab = next;
    if (next === "week") {
      var key = Sync.dayKey && Sync.dayKey(ensureCursor());
      if (key) dolistDay = key;
    }
    ensureLoaded();
    renderIntoRoot();
    return pending;
  }

  function selectDay(dayNum) {
    if (!dayNum || dayNum < 1 || dayNum > 31) return;
    pullForm();
    var pending = dirty ? saveCurrent() : Promise.resolve();
    cursor = ensureCursor().slice(0, 7) + "-" + pad2(dayNum);
    var key = Sync.dayKey && Sync.dayKey(cursor);
    if (key) dolistDay = key;
    renderIntoRoot();
    return pending;
  }

  function selectDolist(key) {
    if (!Sync.DAY_KEYS || Sync.DAY_KEYS.indexOf(key) < 0) return;
    pullForm();
    var pending = dirty ? saveCurrent() : Promise.resolve();
    dolistDay = key;
    renderIntoRoot();
    return pending;
  }

  function eventError(day, start, end, text) {
    if (!Sync.DAY_KEYS || Sync.DAY_KEYS.indexOf(day) < 0) return "요일을 선택해 주세요.";
    if (!oneLine(text)) return "일정 내용을 입력해 주세요.";
    var startOk = Sync.normalizeTime(start);
    var endOk = Sync.normalizeTime(end);
    if (!startOk || !endOk) return "시작과 끝 시간을 확인해 주세요.";
    if (endOk <= startOk) return "끝나는 시간은 시작보다 뒤여야 해요.";
    return "일정을 추가하지 못했어요.";
  }

  function addEventFromForm(form) {
    if (subtab !== "week" || !weekSlot.draft || weekSlot.draft.eventsLocked) return;
    pullForm();
    var dayEl = form.querySelector('[data-pep-ev="day"]');
    var startEl = form.querySelector('[data-pep-ev="start"]');
    var endEl = form.querySelector('[data-pep-ev="end"]');
    var textEl = form.querySelector('[data-pep-ev="text"]');
    var day = dayEl ? dayEl.value : "";
    var start = startEl ? startEl.value : "";
    var end = endEl ? endEl.value : "";
    var text = textEl ? textEl.value : "";
    var ev = normalizeEvent({ day: day, start: start, end: end, text: text });
    if (!ev) {
      var errEl = form.querySelector("[data-pep-event-err]");
      if (errEl) errEl.textContent = eventError(day, start, end, text);
      return;
    }
    weekSlot.draft.events.push(ev);
    dirty = true;
    renderIntoRoot();
    saveCurrent();
  }

  function deleteEvent(id) {
    if (!weekSlot.draft || weekSlot.draft.eventsLocked) return;
    pullForm();
    weekSlot.draft.events = (weekSlot.draft.events || []).filter(function (ev) {
      return !ev || String(ev.id) !== String(id);
    });
    dirty = true;
    renderIntoRoot();
    saveCurrent();
  }

  function retryLoad() {
    var slot = currentSlot();
    slot.key = "";
    slot.doc = null;
    slot.draft = null;
    slot.error = "";
    ensureLoaded();
    renderIntoRoot();
  }

  function fieldBlock(field, draft) {
    var locked = draft.locked && draft.locked[field.key];
    var value = typeof draft[field.key] === "string" ? draft[field.key] : "";
    var html = '<div class="field"><label for="pep-f-' + field.key + '">' + escapeHtml(field.label) + "</label>";
    if (locked) {
      html += '<p class="pep-sync-note">이 칸은 글이 아니라서 여기서 바꾸지 않아요.</p>';
      html += '<textarea id="pep-f-' + field.key + '" rows="4" disabled></textarea></div>';
      return html;
    }
    html += '<textarea id="pep-f-' + field.key + '" data-pep-field="' + field.key + '" rows="4">' + escapeHtml(value) + "</textarea></div>";
    return html;
  }

  function renderEventRows(events) {
    var list = Array.isArray(events) ? events : [];
    if (!list.length) return '<div class="empty">이번 주 일정이 없어요.</div>';
    var html = '<ul class="pep-events">';
    list.forEach(function (ev) {
      if (!ev || typeof ev !== "object") return;
      var id = ev.id == null ? "" : String(ev.id);
      var day = DAY_LABEL[ev.day] || "";
      var start = typeof ev.start === "string" ? ev.start : "";
      var end = typeof ev.end === "string" ? ev.end : "";
      var text = typeof ev.text === "string" ? ev.text : "";
      html += '<li class="pep-event-row">' +
        '<span class="pep-event-when">' + escapeHtml((day ? day + " " : "") + start + "–" + end) + "</span>" +
        '<span class="pep-event-text" data-memo-text>' + escapeHtml(text) + "</span>" +
        '<button type="button" class="btn ghost small" data-pep-del="' + escapeHtml(id) + '">삭제</button>' +
        "</li>";
    });
    html += "</ul>";
    return html;
  }

  function renderEventForm() {
    var options = "";
    (Sync.DAY_KEYS || []).forEach(function (key) {
      options += '<option value="' + key + '"' + (key === dolistDay ? " selected" : "") + ">" + DAY_LABEL[key] + "</option>";
    });
    return '<form class="pep-event-form" data-pep-event-form>' +
      '<div class="field"><label for="pepEvDay">요일</label><select id="pepEvDay" data-pep-ev="day">' + options + "</select></div>" +
      '<div class="field"><label for="pepEvStart">시작</label><input id="pepEvStart" type="time" data-pep-ev="start"></div>' +
      '<div class="field"><label for="pepEvEnd">끝</label><input id="pepEvEnd" type="time" data-pep-ev="end"></div>' +
      '<div class="field pep-event-text-field"><label for="pepEvText">내용</label><input id="pepEvText" type="text" maxlength="200" data-pep-ev="text" placeholder="일정 내용"></div>' +
      '<div class="pep-event-submit"><button type="submit" class="btn sage small">일정 추가</button></div>' +
      '<p class="pep-event-err" data-pep-event-err></p>' +
      "</form>";
  }

  function renderMonth(draft) {
    var y = Number(cursor.slice(0, 4));
    var m = Number(cursor.slice(5, 7));
    var dim = Sync.datesInMonth(y, m - 1).length;
    var selected = Number(cursor.slice(8, 10));
    var today = todayStr();
    var chips = '<div class="pep-days" role="listbox" aria-label="날짜">';
    var d;
    for (d = 1; d <= dim; d++) {
      var on = d === selected ? " on" : "";
      var isToday = today.slice(0, 7) === cursor.slice(0, 7) && Number(today.slice(8, 10)) === d ? " today" : "";
      chips += '<button type="button" class="pep-day' + on + isToday + '" data-pep-pick-day="' + d + '" aria-pressed="' + (d === selected ? "true" : "false") + '">' + d + "</button>";
    }
    chips += "</div>";
    var dayKey = String(selected);
    var lockedDay = draft.daysLockedAll || (draft.daysLocked && draft.daysLocked[dayKey]);
    var dayVal = draft.days && typeof draft.days[dayKey] === "string" ? draft.days[dayKey] : "";
    var dayBox = '<div class="field"><label for="pepDayNote">선택한 날짜 메모 · ' + m + "월 " + selected + "일</label>";
    if (lockedDay) {
      dayBox += '<p class="pep-sync-note">이 날짜 메모는 글이 아니라서 여기서 바꾸지 않아요.</p>';
      dayBox += '<textarea id="pepDayNote" rows="4" disabled></textarea></div>';
    } else {
      dayBox += '<textarea id="pepDayNote" data-pep-day="' + dayKey + '" rows="4">' + escapeHtml(dayVal) + "</textarea></div>";
    }
    var fields = MONTH_FIELDS.map(function (field) { return fieldBlock(field, draft); }).join("");
    return chips + dayBox + fields;
  }

  function renderWeek(draft) {
    var html = '<div class="pep-h">주간 일정</div>';
    if (draft.eventsLocked) {
      html += '<p class="pep-sync-note">주간 일정 형식을 읽지 못해 여기서는 바꾸지 않아요.</p>';
    } else {
      html += renderEventRows(draft.events);
      html += renderEventForm();
    }
    html += '<div class="pep-h">요일별 DO LIST</div><div class="pep-pills">';
    (Sync.DAY_KEYS || []).forEach(function (key) {
      var on = key === dolistDay ? " on" : "";
      html += '<button type="button" class="pep-pill' + on + '" data-pep-pill="' + key + '" aria-pressed="' + (key === dolistDay ? "true" : "false") + '">' + DAY_LABEL[key] + "</button>";
    });
    html += "</div>";
    var locked = draft.dolistLockedAll || (draft.dolistLocked && draft.dolistLocked[dolistDay]);
    var value = draft.dolist && typeof draft.dolist[dolistDay] === "string" ? draft.dolist[dolistDay] : "";
    html += '<div class="field"><label for="pepDoList">' + DAY_LABEL[dolistDay] + "요일 DO LIST</label>";
    if (locked) {
      html += '<p class="pep-sync-note">이 요일의 목록은 글이 아니라서 여기서 바꾸지 않아요.</p><textarea id="pepDoList" rows="6" disabled></textarea></div>';
    } else {
      html += '<textarea id="pepDoList" data-pep-dolist="' + dolistDay + '" rows="6">' + escapeHtml(value) + "</textarea></div>";
    }
    html += '<div class="pep-h">주간 돌아보기</div>';
    WEEK_FIELDS.forEach(function (field) { html += fieldBlock(field, draft); });
    return html;
  }

  function renderToolbar() {
    return '<div class="pep-toolbar">' +
      '<div class="pep-nav">' +
      '<button type="button" class="btn outline small" data-pep-nav="prev">&lt; 이전</button>' +
      '<button type="button" class="btn outline small" data-pep-nav="today">오늘</button>' +
      '<button type="button" class="btn outline small" data-pep-nav="next">다음 &gt;</button>' +
      "</div>" +
      '<div class="pep-savebar">' +
      '<span class="pep-status pep-status-' + statusKind + '" data-pep-status aria-live="polite">' + escapeHtml(statusText) + "</span>" +
      '<button type="button" class="btn gold small" data-pep-save>저장</button>' +
      "</div></div>";
  }

  function renderPeriod() {
    if (subtab !== "week") {
      var y = Number(cursor.slice(0, 4));
      var m = Number(cursor.slice(5, 7));
      return '<div class="pep-period">' + y + "년 " + m + "월</div>";
    }
    var sun = weekIdOf(cursor);
    if (!sun || (Sync.checkWeekId && Sync.checkWeekId(sun))) return '<div class="pep-period">주간</div>';
    return '<div class="pep-period">' + escapeHtml(formatKor(sun) + " (일) ~ " + formatKor(addDays(sun, 6)) + " (토)") + "</div>";
  }

  function renderSubtabs() {
    return '<div class="pep-subtabs" role="tablist">' +
      '<button type="button" class="btn small' + (subtab === "month" ? "" : " outline") + '" role="tab" data-pep-sub="month" aria-selected="' + (subtab === "month") + '">월간</button>' +
      '<button type="button" class="btn small' + (subtab === "week" ? "" : " outline") + '" role="tab" data-pep-sub="week" aria-selected="' + (subtab === "week") + '">주간</button>' +
      "</div>";
  }

  function renderEditor() {
    ensureCursor();
    var user = Sync.getPepUser();
    var email = user && user.email ? user.email : "";
    var which = subtab;
    var blocked = idError(which, currentId());
    var slot = which === "week" ? weekSlot : monthSlot;
    var body = "";
    if (blocked) {
      body = '<p class="pep-sync-msg">' + escapeHtml(Sync.explainError(blocked)) + "</p>";
    } else if (slot.loading || (!slot.draft && !slot.error)) {
      body = '<div class="empty">기록을 불러오는 중…</div>';
    } else if (slot.error && !slot.draft) {
      body = '<p class="pep-sync-msg">' + escapeHtml(slot.error) + '</p><button type="button" class="btn outline small" data-pep-retry>다시 불러오기</button>';
    } else if (which === "week") {
      body = renderWeek(slot.draft);
    } else {
      body = renderMonth(slot.draft);
    }
    return '<div class="pepnote-editor">' +
      '<p class="pep-account">펩노트 연결됨' + (email ? " (" + escapeHtml(email) + ")" : "") + "</p>" +
      renderSubtabs() +
      renderToolbar() +
      renderPeriod() +
      body +
      "</div>";
  }

  function renderDisconnected() {
    var native = Sync.isNativeApp && Sync.isNativeApp();
    var actions;
    if (native) {
      actions = '<p class="pep-sync-note">' + escapeHtml(Sync.NATIVE_NOTE || "") + "</p>" +
        '<p class="pepnote-native-link"><a href="' + escapeHtml(Sync.PEP_URL || "https://pepnote-jsq.web.app") + '" target="_blank" rel="noopener noreferrer">펩노트 전체 열기 ↗</a></p>';
    } else {
      actions = '<div class="pep-sync-actions"><button type="button" class="btn gold" data-pep-connect>Google로 펩노트 연결</button></div>';
    }
    return '<div class="pepnote-connect">' +
      '<p class="section-desc">Google 계정으로 펩노트에 연결하면 이 화면에서 월간 메모와 주간 일정, DO LIST를 바로 적을 수 있어요.</p>' +
      actions +
      '<div class="pep-sync-msg" data-pep-msg hidden></div>' +
      "</div>";
  }

  function renderUnverified(user) {
    var email = user && user.email ? user.email : "";
    var native = Sync.isNativeApp && Sync.isNativeApp();
    var extra = native
      ? '<p class="pep-sync-note">' + escapeHtml(Sync.NATIVE_NOTE || "") + '</p><p class="pepnote-native-link"><a href="' + escapeHtml(Sync.PEP_URL || "https://pepnote-jsq.web.app") + '" target="_blank" rel="noopener noreferrer">펩노트 전체 열기 ↗</a></p>'
      : '<button type="button" class="btn outline small" data-pep-connect>Google로 펩노트 연결</button>';
    return '<div class="pepnote-connect">' +
      '<p class="section-desc">' + escapeHtml(Sync.explainError({ code: "pep/not-verified" })) + "</p>" +
      (email ? '<p class="pep-account">연결 계정: ' + escapeHtml(email) + "</p>" : "") +
      extra +
      '<div class="pep-sync-msg" data-pep-msg hidden></div>' +
      "</div>";
  }

  function render() {
    if (!Sync.getPepUser) return '<div class="empty">펩노트 화면을 불러오지 못했어요.</div>';
    ensureCursor();
    var user = Sync.getPepUser();
    if (!user) return renderDisconnected();
    if (user.emailVerified !== true) return renderUnverified(user);
    return renderEditor();
  }

  function closestAttr(node, name) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    while (el && el.nodeType === 1) {
      if (el.hasAttribute && el.hasAttribute(name)) return el;
      if (el.id === "pepnoteRoot") return null;
      el = el.parentElement;
    }
    return null;
  }

  function onClick(e) {
    var target = e.target;
    if (closestAttr(target, "data-pep-connect")) {
      if (Sync.connectGoogle) Sync.connectGoogle();
      return;
    }
    var sub = closestAttr(target, "data-pep-sub");
    if (sub) { setSub(sub.getAttribute("data-pep-sub")); return; }
    var nav = closestAttr(target, "data-pep-nav");
    if (nav) { navigate(nav.getAttribute("data-pep-nav")); return; }
    var day = closestAttr(target, "data-pep-pick-day");
    if (day) { selectDay(Number(day.getAttribute("data-pep-pick-day"))); return; }
    var pill = closestAttr(target, "data-pep-pill");
    if (pill) { selectDolist(pill.getAttribute("data-pep-pill")); return; }
    var del = closestAttr(target, "data-pep-del");
    if (del) { deleteEvent(del.getAttribute("data-pep-del")); return; }
    if (closestAttr(target, "data-pep-save")) { saveCurrent(); return; }
    if (closestAttr(target, "data-pep-retry")) { retryLoad(); }
  }

  function onInput(e) {
    var el = e.target;
    if (!el || !el.hasAttribute) return;
    if (el.hasAttribute("data-pep-field") || el.hasAttribute("data-pep-day") || el.hasAttribute("data-pep-dolist")) {
      pullForm();
      noteEdit();
    }
  }

  function onFocusOut(e) {
    var el = e.target;
    if (!el || !el.hasAttribute) return;
    if (!(el.hasAttribute("data-pep-field") || el.hasAttribute("data-pep-day") || el.hasAttribute("data-pep-dolist"))) return;
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    pullForm();
    if (dirty) saveCurrent();
  }

  function onSubmit(e) {
    var form = e.target;
    if (!form || !form.getAttribute || form.getAttribute("data-pep-event-form") == null) return;
    e.preventDefault();
    addEventFromForm(form);
  }

  function hookAuth() {
    if (authHooked || typeof Sync.onPepAuth !== "function") return;
    authHooked = true;
    Sync.onPepAuth(function (user) {
      var uid = user && user.uid ? user.uid : "";
      if (uid !== seenUid) {
        seenUid = uid;
        resetSlots();
        dirty = false;
        if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
      }
      if (typeof document === "undefined" || !document.getElementById("pepnoteRoot")) return;
      if (user && user.emailVerified === true) ensureLoaded();
      renderIntoRoot();
    });
  }

  function bind(root) {
    hookAuth();
    if (root && root.getAttribute("data-pep-bound") !== "1") {
      root.setAttribute("data-pep-bound", "1");
      root.addEventListener("click", onClick);
      root.addEventListener("input", onInput);
      root.addEventListener("focusout", onFocusOut);
      root.addEventListener("submit", onSubmit);
    }
    if (root) revealDay(root);
    if (!bootStarted) {
      bootStarted = true;
      var ready = Sync.ensure ? Sync.ensure() : Promise.resolve();
      ready.then(function () {
        var user = Sync.getPepUser ? Sync.getPepUser() : null;
        seenUid = user && user.uid ? user.uid : "";
        if (user && user.emailVerified === true) ensureLoaded();
        renderIntoRoot();
      }, function () {
        renderIntoRoot();
      });
    } else if (needLoad()) {
      ensureLoaded();
    }
  }

  function focusDate(dateStr) {
    if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    if (Sync.jsWeekday && Sync.jsWeekday(dateStr) < 0) return;
    cursor = dateStr;
    subtab = "month";
    var key = Sync.dayKey && Sync.dayKey(dateStr);
    if (key) dolistDay = key;
    var monthKey = "month:" + dateStr.slice(0, 7);
    if (monthSlot.key && monthSlot.key !== monthKey) monthSlot = emptySlot();
    var weekKey = "week:" + (weekIdOf(dateStr) || "");
    if (weekSlot.key && weekSlot.key !== weekKey) weekSlot = emptySlot();
  }

  function flush() {
    if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
    pullForm();
    if (!dirty) return Promise.resolve();
    return saveCurrent();
  }

  function setToday(fn) {
    todayFn = typeof fn === "function" ? fn : null;
  }

  function idMessage(check) {
    return check ? Sync.explainError(check) : "";
  }

  if (typeof Sync.registerEditor === "function") {
    Sync.registerEditor({ applyMonthPatch: applyMonthPatch, applyWeekPatch: applyWeekPatch });
  }

  return {
    MONTH_FIELDS: MONTH_FIELDS,
    WEEK_FIELDS: WEEK_FIELDS,
    MAX_DATA_BYTES: Sync.MAX_DATA_BYTES,
    escapeHtml: escapeHtml,
    normalizeEvent: normalizeEvent,
    applyMonthPatch: applyMonthPatch,
    applyWeekPatch: applyWeekPatch,
    mergeMonthPatch: mergeMonthPatch,
    mergeWeekPatch: mergeWeekPatch,
    buildDocPayload: buildDocPayload,
    renderEventRows: renderEventRows,
    monthIdError: function (ym) { return idMessage(Sync.checkMonthId && Sync.checkMonthId(ym)); },
    weekIdError: function (id) { return idMessage(Sync.checkWeekId && Sync.checkWeekId(id)); },
    render: render,
    bind: bind,
    focusDate: focusDate,
    flush: flush,
    setToday: setToday
  };
});
