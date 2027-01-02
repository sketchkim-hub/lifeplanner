/* 100감사.
   Firestore users/{uid}.hundredThanks { rounds, current } 와 hundredThanksSavedAt.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
   1년 목표와 같이, 더 나중에 저장된 묶음을 통째로 씁니다.
   로그인 전이거나 클라우드 저장이 실패해도 localStorage 에 남습니다.
   본문 문구는 저장만 하고, 화면에 넣을 때는 호출하는 쪽에서 이스케이프합니다.
*/
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.HundredThanks = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "lp_hundred_thanks";
  const GUEST_ID = "guest";
  const ROUND_SIZE = 100;
  const MAX_ITEM = 300;
  const MAX_ROUNDS = 40;
  const MAX_CATEGORIES = 10;
  const MAX_CATEGORY = 24;
  const SOURCES = { direct: true, prayer: true, gratitude: true };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function finiteNumber(n) {
    const x = Number(n);
    return Number.isFinite(x) && x > 0 ? x : 0;
  }

  function cleanId(id) {
    if (typeof id !== "string") return "";
    const body = id.trim();
    if (!body || body.length > 64) return "";
    if (!/^[A-Za-z0-9_-]+$/.test(body)) return "";
    return body;
  }

  function makeId(prefix, nowMs) {
    const t = finiteNumber(nowMs) || Date.now();
    const rand = Math.random().toString(36).slice(2, 8);
    return String(prefix || "h") + t.toString(36) + rand;
  }

  function cleanText(text) {
    if (typeof text !== "string") return "";
    const body = text.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
    if (!body) return "";
    return body.length > MAX_ITEM ? body.slice(0, MAX_ITEM) : body;
  }

  function dupKey(text) {
    return cleanText(text).toLowerCase();
  }

  function cleanCategory(name) {
    if (typeof name !== "string") return "";
    const body = name.replace(/\s+/g, " ").trim();
    if (!body) return "";
    return body.length > MAX_CATEGORY ? body.slice(0, MAX_CATEGORY) : body;
  }

  function categoryKey(name) {
    return cleanCategory(name).toLowerCase();
  }

  function normalizeCategories(raw) {
    const out = [];
    const seen = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach((name) => {
      if (out.length >= MAX_CATEGORIES) return;
      const value = cleanCategory(name);
      if (!value) return;
      const key = categoryKey(value);
      if (seen[key]) return;
      seen[key] = true;
      out.push(value);
    });
    return out;
  }

  function matchCategory(categories, name) {
    const key = categoryKey(name);
    if (!key) return "";
    const list = Array.isArray(categories) ? categories : [];
    return list.find((item) => categoryKey(item) === key) || "";
  }

  function cleanDate(date) {
    if (typeof date !== "string") return "";
    const body = date.trim();
    return DATE_RE.test(body) ? body : "";
  }

  function todayStamp(now) {
    const d = now instanceof Date ? now : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function cleanSource(source) {
    return SOURCES[source] ? source : "direct";
  }

  function sourceLabel(source) {
    if (source === "prayer") return "기도제목";
    if (source === "gratitude") return "감사 목록";
    return "직접";
  }

  function splitLines(text) {
    if (typeof text !== "string") return [];
    const out = [];
    const seen = {};
    text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").forEach((line) => {
      const body = cleanText(line);
      if (!body) return;
      const key = dupKey(body);
      if (seen[key]) return;
      seen[key] = true;
      out.push(body);
    });
    return out;
  }

  function normalizeItem(raw, categories) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = cleanId(raw.id);
    const text = cleanText(raw.text);
    if (!id || !text) return null;
    const source = cleanSource(raw.source);
    const sourceId = source === "direct" ? "" : cleanId(raw.sourceId);
    return {
      id: id,
      text: text,
      date: cleanDate(raw.date),
      addedAt: finiteNumber(raw.addedAt),
      source: source,
      sourceId: sourceId,
      sourceTitle: typeof raw.sourceTitle === "string" ? cleanText(raw.sourceTitle).slice(0, 80) : "",
      category: matchCategory(categories, raw.category)
    };
  }

  function normalizeItems(raw, categories) {
    const out = [];
    const seenId = {};
    const seenText = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach((row) => {
      if (out.length >= ROUND_SIZE) return;
      const item = normalizeItem(row, categories);
      if (!item || seenId[item.id]) return;
      const key = dupKey(item.text);
      if (seenText[key]) return;
      seenId[item.id] = true;
      seenText[key] = true;
      out.push(item);
    });
    return out;
  }

  function emptyRound(n, nowMs) {
    const num = Number(n);
    const roundNo = Number.isInteger(num) && num > 0 ? num : 1;
    return {
      id: "r" + roundNo,
      n: roundNo,
      items: [],
      completedAt: 0,
      updatedAt: finiteNumber(nowMs)
    };
  }

  function normalizeRound(raw, fallbackN, categories) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const nRaw = Number(raw.n);
    const n = Number.isInteger(nRaw) && nRaw > 0 ? nRaw : fallbackN;
    const items = normalizeItems(raw.items, categories);
    const completedAt = items.length >= ROUND_SIZE ? (finiteNumber(raw.completedAt) || finiteNumber(raw.updatedAt)) : 0;
    return {
      id: cleanId(raw.id) || ("r" + n),
      n: n,
      items: items,
      completedAt: completedAt,
      updatedAt: finiteNumber(raw.updatedAt)
    };
  }

  function emptyData() {
    return { rounds: [emptyRound(1, 0)], current: 1, categories: [] };
  }

  function normalize(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyData();
    const categories = normalizeCategories(raw.categories);
    const rounds = [];
    const seenN = {};
    const src = Array.isArray(raw.rounds) ? raw.rounds : [];
    src.forEach((row, i) => {
      if (rounds.length >= MAX_ROUNDS) return;
      const round = normalizeRound(row, i + 1, categories);
      if (!round || seenN[round.n]) return;
      seenN[round.n] = true;
      rounds.push(round);
    });
    rounds.sort((a, b) => a.n - b.n);
    if (!rounds.length) rounds.push(emptyRound(1, 0));
    let current = Number(raw.current);
    if (!Number.isInteger(current) || current < 1) current = rounds[rounds.length - 1].n;
    if (!rounds.some((r) => r.n === current)) current = rounds[rounds.length - 1].n;
    return { rounds: rounds, current: current, categories: categories };
  }

  function clone(data) {
    return normalize(JSON.parse(JSON.stringify(normalize(data))));
  }

  function roundByN(data, n) {
    const pack = normalize(data);
    const want = Number(n);
    return pack.rounds.find((r) => r.n === want) || pack.rounds[pack.rounds.length - 1];
  }

  function currentRound(data) {
    const pack = normalize(data);
    return roundByN(pack, pack.current);
  }

  function progress(data, n) {
    const round = n ? roundByN(data, n) : currentRound(data);
    const count = round.items.length;
    return {
      n: round.n,
      count: count,
      total: ROUND_SIZE,
      percent: Math.round((count / ROUND_SIZE) * 100),
      complete: count >= ROUND_SIZE,
      completedAt: round.completedAt
    };
  }

  function findDuplicate(data, text, n) {
    const key = dupKey(text);
    if (!key) return null;
    const round = n ? roundByN(data, n) : currentRound(data);
    return round.items.find((item) => dupKey(item.text) === key) || null;
  }

  function writeRound(data, round, nowMs) {
    const pack = clone(data);
    const idx = pack.rounds.findIndex((r) => r.n === round.n);
    const next = normalizeRound(round, round.n, pack.categories);
    next.updatedAt = finiteNumber(nowMs) || Date.now();
    if (next.items.length >= ROUND_SIZE && !next.completedAt) next.completedAt = next.updatedAt;
    if (next.items.length < ROUND_SIZE) next.completedAt = 0;
    if (idx >= 0) pack.rounds[idx] = next;
    else pack.rounds.push(next);
    pack.rounds.sort((a, b) => a.n - b.n);
    return pack;
  }

  function addItem(data, raw, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const text = cleanText(raw && raw.text);
    if (!text) return { data: pack, status: "empty", item: null };
    if (findDuplicate(pack, text)) return { data: pack, status: "duplicate", item: findDuplicate(pack, text) };
    if (round.items.length >= ROUND_SIZE) return { data: pack, status: "full", item: null };
    const now = finiteNumber(nowMs) || Date.now();
    const item = normalizeItem({
      id: cleanId(raw && raw.id) || makeId("h", now),
      text: text,
      date: cleanDate(raw && raw.date) || todayStamp(new Date(now)),
      addedAt: now,
      source: raw && raw.source,
      sourceId: raw && raw.sourceId,
      sourceTitle: raw && raw.sourceTitle,
      category: raw && raw.category
    }, pack.categories);
    if (!item) return { data: pack, status: "empty", item: null };
    round.items.push(item);
    return { data: writeRound(pack, round, now), status: "ok", item: item };
  }

  function addItems(data, list, nowMs) {
    let pack = clone(data);
    const added = [];
    const duplicates = [];
    const overflow = [];
    const rows = Array.isArray(list) ? list : [];
    rows.forEach((raw) => {
      const result = addItem(pack, raw, nowMs);
      pack = result.data;
      if (result.status === "ok") added.push(result.item);
      else if (result.status === "duplicate") duplicates.push(raw);
      else if (result.status === "full") overflow.push(raw);
    });
    return { data: pack, added: added, duplicates: duplicates, overflow: overflow };
  }

  function updateItem(data, itemId, text, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const body = cleanText(text);
    if (!id) return { data: pack, status: "missing" };
    if (!body) return { data: pack, status: "empty" };
    const idx = round.items.findIndex((item) => item.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    const other = round.items.find((item) => item.id !== id && dupKey(item.text) === dupKey(body));
    if (other) return { data: pack, status: "duplicate" };
    round.items[idx] = Object.assign({}, round.items[idx], { text: body });
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function removeItem(data, itemId, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const nextItems = round.items.filter((item) => item.id !== id);
    if (nextItems.length === round.items.length) return pack;
    round.items = nextItems;
    return writeRound(pack, round, nowMs);
  }

  function moveItem(data, itemId, delta, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const step = Number(delta);
    if (!id || !Number.isInteger(step) || !step) return { data: pack, status: "missing" };
    const idx = round.items.findIndex((item) => item.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    const next = idx + step;
    if (next < 0 || next >= round.items.length) return { data: pack, status: "edge" };
    const swap = round.items[idx];
    round.items[idx] = round.items[next];
    round.items[next] = swap;
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function setItemCategory(data, itemId, category, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    if (!id) return { data: pack, status: "missing" };
    const idx = round.items.findIndex((item) => item.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    const next = matchCategory(pack.categories, category);
    if (cleanCategory(category) && !next) return { data: pack, status: "unknown" };
    round.items[idx] = Object.assign({}, round.items[idx], { category: next });
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function addCategory(data, name, nowMs) {
    const pack = clone(data);
    const value = cleanCategory(name);
    if (!value) return { data: pack, status: "empty" };
    if (matchCategory(pack.categories, value)) return { data: pack, status: "duplicate" };
    if (pack.categories.length >= MAX_CATEGORIES) return { data: pack, status: "full" };
    pack.categories.push(value);
    const round = currentRound(pack);
    return { data: writeRound(pack, round, nowMs), status: "ok", category: value };
  }

  function renameCategory(data, oldName, newName, nowMs) {
    const pack = clone(data);
    const from = matchCategory(pack.categories, oldName);
    const to = cleanCategory(newName);
    if (!from) return { data: pack, status: "missing" };
    if (!to) return { data: pack, status: "empty" };
    const clash = matchCategory(pack.categories, to);
    if (clash && categoryKey(clash) !== categoryKey(from)) return { data: pack, status: "duplicate" };
    pack.categories = pack.categories.map((name) => categoryKey(name) === categoryKey(from) ? to : name);
    pack.rounds.forEach((round) => {
      round.items = round.items.map((item) => item.category === from ? Object.assign({}, item, { category: to }) : item);
    });
    const round = currentRound(pack);
    return { data: writeRound(pack, round, nowMs), status: "ok", category: to };
  }

  function removeCategory(data, name, nowMs) {
    const pack = clone(data);
    const value = matchCategory(pack.categories, name);
    if (!value) return { data: pack, status: "missing" };
    pack.categories = pack.categories.filter((item) => item !== value);
    pack.rounds.forEach((round) => {
      round.items = round.items.map((item) => item.category === value ? Object.assign({}, item, { category: "" }) : item);
    });
    const round = currentRound(pack);
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function startNextRound(data, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    if (round.items.length < ROUND_SIZE) return { data: pack, status: "incomplete" };
    if (pack.rounds.length >= MAX_ROUNDS) return { data: pack, status: "limit" };
    const now = finiteNumber(nowMs) || Date.now();
    if (!round.completedAt) {
      round.completedAt = now;
      const written = writeRound(pack, round, now);
      pack.rounds = written.rounds;
    }
    const nextN = pack.rounds.reduce((max, r) => Math.max(max, r.n), 0) + 1;
    pack.rounds.push(emptyRound(nextN, now));
    pack.current = nextN;
    return { data: pack, status: "ok", n: nextN };
  }

  function bookletItems(data, inRange) {
    const pack = normalize(data);
    const out = [];
    pack.rounds.forEach((round) => {
      round.items.forEach((item, i) => {
        if (typeof inRange === "function" && item.date && !inRange(item.date)) return;
        if (typeof inRange === "function" && !item.date) return;
        out.push({
          round: round.n,
          number: i + 1,
          text: item.text,
          date: item.date,
          source: item.source,
          category: item.category || ""
        });
      });
    });
    return out;
  }

  function sameItem(a, b) {
    return a && b && a.id === b.id && a.text === b.text && a.date === b.date
      && a.addedAt === b.addedAt && a.source === b.source && a.sourceId === b.sourceId
      && a.sourceTitle === b.sourceTitle && (a.category || "") === (b.category || "");
  }

  function sameRound(a, b) {
    if (!a || !b || a.n !== b.n || a.completedAt !== b.completedAt || a.updatedAt !== b.updatedAt) return false;
    if (a.items.length !== b.items.length) return false;
    return a.items.every((item, i) => sameItem(item, b.items[i]));
  }

  function sameData(a, b) {
    const left = normalize(a);
    const right = normalize(b);
    if (left.current !== right.current || left.rounds.length !== right.rounds.length) return false;
    if (left.categories.length !== right.categories.length) return false;
    if (!left.categories.every((name, i) => name === right.categories[i])) return false;
    return left.rounds.every((round, i) => sameRound(round, right.rounds[i]));
  }

  function isEmpty(data) {
    const pack = normalize(data);
    return pack.rounds.length === 1 && pack.rounds[0].items.length === 0 && pack.current === 1
      && pack.categories.length === 0;
  }

  function pick(remoteData, remoteAt, localData, localAt, nowMs) {
    const remote = normalize(remoteData);
    const local = normalize(localData);
    const rAt = finiteNumber(remoteAt);
    const lAt = finiteNumber(localAt);
    const now = finiteNumber(nowMs) || Date.now();

    if (lAt > rAt) {
      return { data: local, savedAt: lAt, upload: !sameData(remote, local) };
    }
    if (rAt > lAt) {
      return { data: remote, savedAt: rAt, upload: false };
    }
    if (isEmpty(remote) && isEmpty(local)) {
      return { data: emptyData(), savedAt: 0, upload: false };
    }
    if (isEmpty(local)) {
      return { data: remote, savedAt: rAt, upload: false };
    }
    if (isEmpty(remote)) {
      return { data: local, savedAt: lAt || now, upload: true };
    }
    if (sameData(remote, local)) {
      return { data: remote, savedAt: rAt || lAt, upload: false };
    }
    return { data: local, savedAt: now, upload: true };
  }

  function emptyPack() {
    return { hundredThanks: emptyData(), hundredThanksSavedAt: 0 };
  }

  function packFrom(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyPack();
    return {
      hundredThanks: normalize(raw.hundredThanks),
      hundredThanksSavedAt: finiteNumber(raw.hundredThanksSavedAt)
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
    if (prop === "hundredThanks") {
      return {
        hundredThanks: normalize(src.hundredThanks),
        hundredThanksSavedAt: finiteNumber(src.hundredThanksSavedAt)
      };
    }
    return { [prop]: src[prop] };
  }

  return {
    STORAGE_KEY,
    GUEST_ID,
    ROUND_SIZE,
    MAX_ITEM,
    MAX_ROUNDS,
    MAX_CATEGORIES,
    MAX_CATEGORY,
    cleanText,
    cleanCategory,
    splitLines,
    sourceLabel,
    todayStamp,
    normalize,
    emptyData,
    currentRound,
    roundByN,
    progress,
    findDuplicate,
    addItem,
    addItems,
    updateItem,
    removeItem,
    moveItem,
    setItemCategory,
    addCategory,
    renameCategory,
    removeCategory,
    startNextRound,
    bookletItems,
    pick,
    emptyPack,
    readLocal,
    writeLocal,
    clearLocal,
    userPatch
  };
});
