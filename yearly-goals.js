/* 연도별 1년 목표.
   Firestore users/{uid}.yearlyGoals (YYYY → {motto, items, updatedAt}) 와 yearlyGoalsSavedAt.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
   캘린더 메모와 같이, 더 나중에 저장된 맵을 통째로 씁니다.
   로그인 전이거나 클라우드 저장이 실패해도 localStorage 에 남습니다.
   본문 문구는 저장만 하고, 화면에 넣을 때는 호출하는 쪽에서 이스케이프합니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.YearlyGoals = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "lp_yearly_goals";
  const GUEST_ID = "guest";
  const YEAR_MIN = 2000;
  const YEAR_MAX = 2100;
  const MAX_MOTTO = 500;
  const MAX_ITEM = 200;
  const MAX_ITEMS = 40;
  const YEAR_RE = /^\d{4}$/;

  function finiteNumber(n) {
    const x = Number(n);
    return Number.isFinite(x) && x > 0 ? x : 0;
  }

  function cleanYear(year) {
    const raw = typeof year === "number" && Number.isInteger(year) ? String(year) : year;
    if (typeof raw !== "string" || !YEAR_RE.test(raw)) return "";
    const n = Number(raw);
    if (n < YEAR_MIN || n > YEAR_MAX) return "";
    return raw;
  }

  function currentYear(now) {
    const d = now instanceof Date ? now : new Date();
    const y = d.getFullYear();
    if (y < YEAR_MIN) return String(YEAR_MIN);
    if (y > YEAR_MAX) return String(YEAR_MAX);
    return String(y);
  }

  function shiftYear(year, delta) {
    const key = cleanYear(year) || currentYear();
    const next = Number(key) + (Number(delta) || 0);
    if (next < YEAR_MIN) return String(YEAR_MIN);
    if (next > YEAR_MAX) return String(YEAR_MAX);
    return String(next);
  }

  function cleanMotto(text) {
    if (typeof text !== "string") return "";
    const body = text.replace(/\r\n/g, "\n").trim();
    if (!body) return "";
    return body.length > MAX_MOTTO ? body.slice(0, MAX_MOTTO) : body;
  }

  function cleanItemText(text) {
    if (typeof text !== "string") return "";
    const body = text.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
    if (!body) return "";
    return body.length > MAX_ITEM ? body.slice(0, MAX_ITEM) : body;
  }

  function cleanId(id) {
    if (typeof id !== "string") return "";
    const body = id.trim();
    if (!body || body.length > 64) return "";
    if (!/^[A-Za-z0-9_-]+$/.test(body)) return "";
    return body;
  }

  function makeId(nowMs) {
    const t = finiteNumber(nowMs) || Date.now();
    const rand = Math.random().toString(36).slice(2, 8);
    return "g" + t.toString(36) + rand;
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = cleanId(raw.id);
    const text = cleanItemText(raw.text);
    if (!id || !text) return null;
    return {
      id: id,
      text: text,
      done: raw.done === true,
      updatedAt: finiteNumber(raw.updatedAt)
    };
  }

  function normalizeItems(raw) {
    const out = [];
    const seen = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach((row) => {
      if (out.length >= MAX_ITEMS) return;
      const item = normalizeItem(row);
      if (!item || seen[item.id]) return;
      seen[item.id] = true;
      out.push(item);
    });
    return out;
  }

  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const motto = cleanMotto(raw.motto);
    const items = normalizeItems(raw.items);
    if (!motto && !items.length) return null;
    return {
      motto: motto,
      items: items,
      updatedAt: finiteNumber(raw.updatedAt)
    };
  }

  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((key) => {
      const year = cleanYear(key);
      if (!year) return;
      const entry = normalizeEntry(raw[key]);
      if (entry) out[year] = entry;
    });
    return out;
  }

  function emptyEntry() {
    return { motto: "", items: [], updatedAt: 0 };
  }

  function entryFor(map, year) {
    const data = normalize(map);
    const key = cleanYear(year);
    if (!key || !data[key]) return emptyEntry();
    return {
      motto: data[key].motto,
      items: data[key].items.map((item) => ({
        id: item.id,
        text: item.text,
        done: item.done,
        updatedAt: item.updatedAt
      })),
      updatedAt: data[key].updatedAt
    };
  }

  function writeEntry(map, year, entry, nowMs) {
    const next = normalize(map);
    const key = cleanYear(year);
    if (!key) return next;
    const motto = cleanMotto(entry && entry.motto);
    const items = normalizeItems(entry && entry.items);
    if (!motto && !items.length) {
      delete next[key];
      return next;
    }
    next[key] = {
      motto: motto,
      items: items,
      updatedAt: finiteNumber(nowMs) || Date.now()
    };
    return next;
  }

  function applyMotto(map, year, motto, nowMs) {
    const current = entryFor(map, year);
    current.motto = motto;
    return writeEntry(map, year, current, nowMs);
  }

  function addItem(map, year, text, nowMs, id) {
    const body = cleanItemText(text);
    if (!body) return normalize(map);
    const current = entryFor(map, year);
    if (current.items.length >= MAX_ITEMS) return normalize(map);
    const itemId = cleanId(id) || makeId(nowMs);
    if (current.items.some((item) => item.id === itemId)) return normalize(map);
    current.items.push({
      id: itemId,
      text: body,
      done: false,
      updatedAt: finiteNumber(nowMs) || Date.now()
    });
    return writeEntry(map, year, current, nowMs);
  }

  function updateItem(map, year, id, text, nowMs) {
    const itemId = cleanId(id);
    const body = cleanItemText(text);
    if (!itemId) return normalize(map);
    const current = entryFor(map, year);
    const idx = current.items.findIndex((item) => item.id === itemId);
    if (idx < 0) return normalize(map);
    if (!body) {
      current.items.splice(idx, 1);
      return writeEntry(map, year, current, nowMs);
    }
    current.items[idx] = {
      id: itemId,
      text: body,
      done: current.items[idx].done,
      updatedAt: finiteNumber(nowMs) || Date.now()
    };
    return writeEntry(map, year, current, nowMs);
  }

  function toggleItem(map, year, id, nowMs) {
    const itemId = cleanId(id);
    if (!itemId) return normalize(map);
    const current = entryFor(map, year);
    const idx = current.items.findIndex((item) => item.id === itemId);
    if (idx < 0) return normalize(map);
    current.items[idx] = {
      id: itemId,
      text: current.items[idx].text,
      done: !current.items[idx].done,
      updatedAt: finiteNumber(nowMs) || Date.now()
    };
    return writeEntry(map, year, current, nowMs);
  }

  function removeItem(map, year, id, nowMs) {
    const itemId = cleanId(id);
    if (!itemId) return normalize(map);
    const current = entryFor(map, year);
    const nextItems = current.items.filter((item) => item.id !== itemId);
    if (nextItems.length === current.items.length) return normalize(map);
    current.items = nextItems;
    return writeEntry(map, year, current, nowMs);
  }

  function progress(map, year) {
    const entry = entryFor(map, year);
    const total = entry.items.length;
    const done = entry.items.filter((item) => item.done).length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    return { done: done, total: total, percent: percent, motto: entry.motto };
  }

  function sameItems(a, b) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => {
      const other = b[i];
      return other && item.id === other.id && item.text === other.text
        && item.done === other.done && item.updatedAt === other.updatedAt;
    });
  }

  function sameMap(a, b) {
    const ak = Object.keys(a);
    if (ak.length !== Object.keys(b).length) return false;
    return ak.every((key) => {
      const left = a[key];
      const right = b[key];
      return left && right && left.motto === right.motto
        && left.updatedAt === right.updatedAt && sameItems(left.items, right.items);
    });
  }

  function countKeys(map) {
    return Object.keys(map).length;
  }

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
    return { yearlyGoals: {}, yearlyGoalsSavedAt: 0 };
  }

  function packFrom(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyPack();
    return {
      yearlyGoals: normalize(raw.yearlyGoals),
      yearlyGoalsSavedAt: finiteNumber(raw.yearlyGoalsSavedAt)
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
    if (prop === "yearlyGoals") {
      return {
        yearlyGoals: normalize(src.yearlyGoals),
        yearlyGoalsSavedAt: finiteNumber(src.yearlyGoalsSavedAt)
      };
    }
    return { [prop]: src[prop] };
  }

  return {
    STORAGE_KEY,
    GUEST_ID,
    YEAR_MIN,
    YEAR_MAX,
    MAX_MOTTO,
    MAX_ITEM,
    MAX_ITEMS,
    cleanYear,
    currentYear,
    shiftYear,
    normalize,
    entryFor,
    applyMotto,
    addItem,
    updateItem,
    toggleItem,
    removeItem,
    progress,
    pick,
    emptyPack,
    readLocal,
    writeLocal,
    clearLocal,
    userPatch
  };
});
