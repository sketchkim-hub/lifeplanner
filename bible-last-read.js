/* 성경 본문에서 마지막으로 연 책·장.
   장을 실제로 열었을 때만 기록하고, 책 선택창만 바꾼 것은 저장하지 않아요.
   기기는 localStorage, 로그인 사용자는 Firestore users/{uid}.bibleLastRead 와 맞춰요.
   저장된 값이 없거나 책·장이 목록에 없으면 기본값(디모데전서)으로 돌아가요.
   성경 본문(bible/*.json)은 읽지도 바꾸지도 않아요. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleLastRead = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "lp_bible_last_read";
  const GUEST_ID = "guest";
  const DEFAULT_BOOK = "디모데전서";

  function finiteNumber(n) {
    const x = Number(n);
    return Number.isFinite(x) && x > 0 ? x : 0;
  }

  function catalogMap(catalog) {
    const map = {};
    if (!Array.isArray(catalog)) return map;
    catalog.forEach((entry) => {
      if (Array.isArray(entry) && typeof entry[0] === "string" && entry[0]) {
        const chapters = Number(entry[1]);
        if (Number.isInteger(chapters) && chapters > 0) map[entry[0]] = chapters;
        return;
      }
      if (entry && typeof entry.name === "string" && entry.name) {
        const chapters = Number(entry.chapters);
        if (Number.isInteger(chapters) && chapters > 0) map[entry.name] = chapters;
      }
    });
    return map;
  }

  function fallback() {
    return { book: DEFAULT_BOOK, chapter: 0, savedAt: 0 };
  }

  function normalize(raw, catalog) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const book = typeof raw.book === "string" ? raw.book.trim() : "";
    const chapter = Number(raw.chapter);
    const books = catalogMap(catalog);
    const max = books[book];
    if (!book || !max) return null;
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > max) return null;
    return { book: book, chapter: chapter, savedAt: finiteNumber(raw.savedAt) };
  }

  function resolve(raw, catalog) {
    return normalize(raw, catalog) || fallback();
  }

  function pick(remote, local, catalog) {
    const r = normalize(remote, catalog);
    const l = normalize(local, catalog);
    if (l && r) {
      if (l.savedAt > r.savedAt) return { pack: l, upload: true };
      return { pack: r, upload: false };
    }
    if (l) return { pack: l, upload: true };
    if (r) return { pack: r, upload: false };
    return { pack: null, upload: false };
  }

  function emptyPack() {
    return { bibleLastRead: null };
  }

  function packFrom(raw, catalog) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyPack();
    const src = raw.bibleLastRead !== undefined ? raw.bibleLastRead : raw;
    return { bibleLastRead: normalize(src, catalog) };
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

  function readLocal(storage, uid, catalog) {
    const all = readAll(storage);
    return packFrom(all[bucketId(uid)], catalog);
  }

  function writeLocal(storage, uid, pack, catalog) {
    if (!storage || typeof storage.setItem !== "function") return;
    const all = readAll(storage);
    all[bucketId(uid)] = packFrom(pack, catalog);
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
    if (prop === "bibleLastRead") {
      return { bibleLastRead: src.bibleLastRead || null };
    }
    return { [prop]: src[prop] };
  }

  return {
    STORAGE_KEY,
    GUEST_ID,
    DEFAULT_BOOK,
    fallback,
    normalize,
    resolve,
    pick,
    emptyPack,
    packFrom,
    readLocal,
    writeLocal,
    clearLocal,
    userPatch
  };
});
