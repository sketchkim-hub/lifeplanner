/* 100감사.
   Firestore users/{uid}.hundredThanks { rounds, current, categories } 와 hundredThanksSavedAt.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다.
   1년 목표와 같이, 더 나중에 저장된 묶음을 통째로 씁니다.
   로그인 전이거나 클라우드 저장이 실패해도 localStorage 에 남습니다.
   본문 문구는 저장만 하고, 화면에 넣을 때는 호출하는 쪽에서 이스케이프합니다.
   예전 기록에는 카테고리·순서 칸이 없어도 되고, 읽을 때 기본값으로 채웁니다.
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
  const MAX_CATEGORY = 20;
  const SOURCES = { direct: true, prayer: true, gratitude: true };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DEFAULT_CATEGORY_NAMES = [
    "가정", "건강", "신앙", "교회", "일·사업", "관계", "자연", "물질·공급", "배움", "기타"
  ];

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

  function cleanCategoryName(name) {
    if (typeof name !== "string") return "";
    const body = name.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
    if (!body) return "";
    return body.length > MAX_CATEGORY ? body.slice(0, MAX_CATEGORY) : body;
  }

  function dupKey(text) {
    return cleanText(text).toLowerCase();
  }

  function categoryKey(name) {
    return cleanCategoryName(name).toLowerCase();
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

  function defaultCategories() {
    return DEFAULT_CATEGORY_NAMES.map((name, i) => ({
      id: "c" + (i + 1),
      name: name
    }));
  }

  function normalizeCategory(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = cleanId(raw.id);
    const name = cleanCategoryName(raw.name);
    if (!id || !name) return null;
    return { id: id, name: name };
  }

  function normalizeCategories(raw, missingMeansDefault) {
    if (!Array.isArray(raw)) return missingMeansDefault ? defaultCategories() : [];
    const out = [];
    const seenId = {};
    const seenName = {};
    raw.forEach((row) => {
      if (out.length >= MAX_CATEGORIES) return;
      const cat = normalizeCategory(row);
      if (!cat || seenId[cat.id]) return;
      const key = categoryKey(cat.name);
      if (seenName[key]) return;
      seenId[cat.id] = true;
      seenName[key] = true;
      out.push(cat);
    });
    return out;
  }

  function categoryById(categories, id) {
    const want = cleanId(id);
    if (!want) return null;
    return (categories || []).find((cat) => cat.id === want) || null;
  }

  function categoryName(data, id) {
    const pack = data && Array.isArray(data.categories) ? data : normalize(data);
    const cat = categoryById(pack.categories, id);
    return cat ? cat.name : "";
  }

  function cleanCategoryId(id, categories) {
    const want = cleanId(id);
    if (!want) return "";
    return categoryById(categories, want) ? want : "";
  }

  function normalizeItem(raw, categories) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = cleanId(raw.id);
    const text = cleanText(raw.text);
    if (!id || !text) return null;
    const source = cleanSource(raw.source);
    const sourceId = source === "direct" ? "" : cleanId(raw.sourceId);
    const orderRaw = Number(raw.order);
    return {
      id: id,
      text: text,
      date: cleanDate(raw.date),
      addedAt: finiteNumber(raw.addedAt),
      source: source,
      sourceId: sourceId,
      sourceTitle: typeof raw.sourceTitle === "string" ? cleanText(raw.sourceTitle).slice(0, 80) : "",
      categoryId: cleanCategoryId(raw.categoryId, categories),
      order: Number.isInteger(orderRaw) && orderRaw > 0 ? orderRaw : 0
    };
  }

  function stampOrder(items) {
    items.forEach((item, i) => {
      item.order = i + 1;
    });
    return items;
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
    const numbered = out.filter((item) => item.order > 0);
    if (numbered.length === out.length && out.length > 1) {
      out.sort((a, b) => a.order - b.order || a.addedAt - b.addedAt);
    }
    return stampOrder(out);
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
    return { rounds: [emptyRound(1, 0)], current: 1, categories: defaultCategories() };
  }

  function normalize(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyData();
    const categories = normalizeCategories(raw.categories, !Object.prototype.hasOwnProperty.call(raw, "categories"));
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
      categoryId: raw && raw.categoryId,
      order: round.items.length + 1
    }, pack.categories);
    if (!item) return { data: pack, status: "empty", item: null };
    round.items.push(item);
    stampOrder(round.items);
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

  function updateItem(data, itemId, text, nowMs, extra) {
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
    const next = Object.assign({}, round.items[idx], { text: body });
    if (extra && Object.prototype.hasOwnProperty.call(extra, "categoryId")) {
      next.categoryId = cleanCategoryId(extra.categoryId, pack.categories);
    }
    round.items[idx] = next;
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function removeItem(data, itemId, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const nextItems = round.items.filter((item) => item.id !== id);
    if (nextItems.length === round.items.length) return pack;
    round.items = stampOrder(nextItems);
    return writeRound(pack, round, nowMs);
  }

  function moveItemTo(data, itemId, toIndex, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const dest = Number(toIndex);
    if (!id || !Number.isInteger(dest)) return { data: pack, status: "missing" };
    const idx = round.items.findIndex((item) => item.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    if (dest < 0 || dest >= round.items.length) return { data: pack, status: "edge" };
    if (dest === idx) return { data: pack, status: "ok" };
    const item = round.items.splice(idx, 1)[0];
    round.items.splice(dest, 0, item);
    stampOrder(round.items);
    return { data: writeRound(pack, round, nowMs), status: "ok" };
  }

  function moveItem(data, itemId, delta, nowMs) {
    const pack = clone(data);
    const round = currentRound(pack);
    const id = cleanId(itemId);
    const step = Number(delta);
    if (!id || (step !== -1 && step !== 1)) return { data: pack, status: "missing" };
    const idx = round.items.findIndex((item) => item.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    return moveItemTo(pack, id, idx + step, nowMs);
  }

  function addCategory(data, name, nowMs) {
    const pack = clone(data);
    const body = cleanCategoryName(name);
    if (!body) return { data: pack, status: "empty", category: null };
    if (pack.categories.length >= MAX_CATEGORIES) return { data: pack, status: "limit", category: null };
    if (pack.categories.some((cat) => categoryKey(cat.name) === categoryKey(body))) {
      return { data: pack, status: "duplicate", category: null };
    }
    const now = finiteNumber(nowMs) || Date.now();
    const category = { id: makeId("c", now), name: body };
    pack.categories.push(category);
    return { data: pack, status: "ok", category: category };
  }

  function renameCategory(data, categoryId, name, nowMs) {
    const pack = clone(data);
    const id = cleanId(categoryId);
    const body = cleanCategoryName(name);
    if (!id) return { data: pack, status: "missing" };
    if (!body) return { data: pack, status: "empty" };
    const idx = pack.categories.findIndex((cat) => cat.id === id);
    if (idx < 0) return { data: pack, status: "missing" };
    if (pack.categories.some((cat) => cat.id !== id && categoryKey(cat.name) === categoryKey(body))) {
      return { data: pack, status: "duplicate" };
    }
    pack.categories[idx] = { id: id, name: body };
    return { data: pack, status: "ok" };
  }

  function removeCategory(data, categoryId, nowMs) {
    const pack = clone(data);
    const id = cleanId(categoryId);
    if (!id) return { data: pack, status: "missing", cleared: 0 };
    const next = pack.categories.filter((cat) => cat.id !== id);
    if (next.length === pack.categories.length) return { data: pack, status: "missing", cleared: 0 };
    let cleared = 0;
    pack.categories = next;
    pack.rounds.forEach((round) => {
      round.items.forEach((item) => {
        if (item.categoryId === id) {
          item.categoryId = "";
          cleared += 1;
        }
      });
    });
    return { data: pack, status: "ok", cleared: cleared };
  }

  function categoryCounts(data, n) {
    const pack = normalize(data);
    const round = n ? roundByN(pack, n) : currentRound(pack);
    const counts = { all: round.items.length, none: 0 };
    pack.categories.forEach((cat) => {
      counts[cat.id] = 0;
    });
    round.items.forEach((item) => {
      if (item.categoryId && Object.prototype.hasOwnProperty.call(counts, item.categoryId)) {
        counts[item.categoryId] += 1;
      } else {
        counts.none += 1;
      }
    });
    return counts;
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
          categoryId: item.categoryId,
          category: categoryName(pack, item.categoryId)
        });
      });
    });
    return out;
  }

  function sameItem(a, b) {
    return a && b && a.id === b.id && a.text === b.text && a.date === b.date
      && a.addedAt === b.addedAt && a.source === b.source && a.sourceId === b.sourceId
      && a.sourceTitle === b.sourceTitle && a.categoryId === b.categoryId && a.order === b.order;
  }

  function sameRound(a, b) {
    if (!a || !b || a.n !== b.n || a.completedAt !== b.completedAt || a.updatedAt !== b.updatedAt) return false;
    if (a.items.length !== b.items.length) return false;
    return a.items.every((item, i) => sameItem(item, b.items[i]));
  }

  function sameCategories(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((cat, i) => cat && b[i] && cat.id === b[i].id && cat.name === b[i].name);
  }

  function sameData(a, b) {
    const left = normalize(a);
    const right = normalize(b);
    if (left.current !== right.current || left.rounds.length !== right.rounds.length) return false;
    if (!sameCategories(left.categories, right.categories)) return false;
    return left.rounds.every((round, i) => sameRound(round, right.rounds[i]));
  }

  function categoriesAreDefault(categories) {
    return sameCategories(categories, defaultCategories());
  }

  function isEmpty(data) {
    const pack = normalize(data);
    return pack.rounds.length === 1 && pack.rounds[0].items.length === 0 && pack.current === 1
      && categoriesAreDefault(pack.categories);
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
    DEFAULT_CATEGORY_NAMES,
    cleanText,
    cleanCategoryName,
    splitLines,
    sourceLabel,
    todayStamp,
    defaultCategories,
    categoryName,
    categoryCounts,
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
    moveItemTo,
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
