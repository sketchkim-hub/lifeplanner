/* 캘린더 날짜 메모.
   Firestore users/{uid}.dayMemos (YYYY-MM-DD → {text, updatedAt}) 와 dayMemosSavedAt.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
   bible-marks.js 와 같이, 더 나중에 저장된 맵을 통째로 씁니다.
   로그인 전이거나 클라우드 저장이 실패해도 localStorage 에 남습니다.
   본문 문구는 저장만 하고, 화면에 넣을 때는 호출하는 쪽에서 이스케이프합니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CalendarMemo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "lp_day_memos";
  const GUEST_ID = "guest";
  const MAX_TEXT = 4000;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function finiteNumber(n) {
    const x = Number(n);
    return Number.isFinite(x) && x > 0 ? x : 0;
  }

  function cleanDate(date) {
    if (typeof date !== "string" || !DATE_RE.test(date)) return "";
    const parts = date.split("-").map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];
    if (m < 1 || m > 12 || d < 1 || d > 31) return "";
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) return "";
    return date;
  }

  function cleanText(text) {
    if (typeof text !== "string") return "";
    const body = text.replace(/\r\n/g, "\n").trim();
    if (!body) return "";
    return body.length > MAX_TEXT ? body.slice(0, MAX_TEXT) : body;
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const text = cleanText(raw.text);
    if (!text) return null;
    return { text: text, updatedAt: finiteNumber(raw.updatedAt) };
  }

  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((key) => {
      const date = cleanDate(key);
      if (!date) return;
      const entry = normalizeEntry(raw[key]);
      if (entry) out[date] = entry;
    });
    return out;
  }

  function applyMemo(memos, date, text, nowMs) {
    const next = normalize(memos);
    const key = cleanDate(date);
    if (!key) return next;
    const body = cleanText(text);
    if (!body) {
      delete next[key];
      return next;
    }
    next[key] = { text: body, updatedAt: finiteNumber(nowMs) || Date.now() };
    return next;
  }

  function textFor(memos, date) {
    const map = normalize(memos);
    const key = cleanDate(date);
    if (!key || !map[key]) return "";
    return map[key].text;
  }

  function hasMemo(memos, date) {
    return textFor(memos, date).length > 0;
  }

  function sameMap(a, b) {
    const ak = Object.keys(a);
    if (ak.length !== Object.keys(b).length) return false;
    return ak.every((key) => {
      const left = a[key];
      const right = b[key];
      return left && right && left.text === right.text && left.updatedAt === right.updatedAt;
    });
  }

  function countKeys(map) {
    return Object.keys(map).length;
  }

  /* bible-marks.js pickMap 과 같은 규칙. 시각이 더 큰 쪽 맵을 통째로 쓴다. */
  function pick(remoteMap, remoteAt, localMap, localAt, nowMs) {
    const remote = normalize(remoteMap);
    const local = normalize(localMap);
    const rAt = finiteNumber(remoteAt);
    const lAt = finiteNumber(localAt);
    const now = finiteNumber(nowMs) || Date.now();

    if (lAt > rAt) {
      return { map: local, savedAt: lAt, upload: !sameMap(remote, local) };
    }
    if (rAt > lAt) {
      return { map: remote, savedAt: rAt, upload: false };
    }
    if (!countKeys(remote) && !countKeys(local)) {
      return { map: {}, savedAt: 0, upload: false };
    }
    if (!countKeys(local)) {
      return { map: remote, savedAt: rAt, upload: false };
    }
    if (!countKeys(remote)) {
      return { map: local, savedAt: lAt || now, upload: true };
    }
    if (sameMap(remote, local)) {
      return { map: remote, savedAt: rAt || lAt, upload: false };
    }
    const merged = {};
    Object.keys(local).forEach((key) => { merged[key] = local[key]; });
    Object.keys(remote).forEach((key) => { merged[key] = remote[key]; });
    return { map: merged, savedAt: now, upload: true };
  }

  function emptyPack() {
    return { dayMemos: {}, dayMemosSavedAt: 0 };
  }

  function packFrom(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyPack();
    return {
      dayMemos: normalize(raw.dayMemos),
      dayMemosSavedAt: finiteNumber(raw.dayMemosSavedAt)
    };
  }

  function bucketId(uid) {
    return uid ? String(uid) : GUEST_ID;
  }

  function readAll(storage) {
    if (!storage || typeof storage.getItem !== "function") return {};
    try {
      const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed;
    } catch (e) {
      return {};
    }
  }

  function readLocal(storage, uid) {
    const all = readAll(storage);
    return packFrom(all[bucketId(uid)]);
  }

  function writeLocal(storage, uid, pack) {
    if (!storage || typeof storage.setItem !== "function") return;
    const all = readAll(storage);
    all[bucketId(uid)] = packFrom(pack);
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  }

  function clearLocal(storage, uid) {
    if (!storage || typeof storage.setItem !== "function") return;
    const all = readAll(storage);
    delete all[bucketId(uid)];
    storage.setItem(STORAGE_KEY, JSON.stringify(all));
  }

  function userPatch(prop, state) {
    const src = state && typeof state === "object" ? state : {};
    if (prop === "dayMemos") {
      return {
        dayMemos: normalize(src.dayMemos),
        dayMemosSavedAt: finiteNumber(src.dayMemosSavedAt)
      };
    }
    return { [prop]: src[prop] };
  }

  return {
    STORAGE_KEY,
    GUEST_ID,
    MAX_TEXT,
    normalize,
    applyMemo,
    textFor,
    hasMemo,
    pick,
    emptyPack,
    readLocal,
    writeLocal,
    clearLocal,
    userPatch
  };
});
