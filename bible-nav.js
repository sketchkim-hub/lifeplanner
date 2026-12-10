/* 성경 장 이동.
   위·아래 '이전 장'/'다음 장'이 같은 규칙을 씁니다.
   한 책의 마지막 장 다음은 다음 책 1장, 1장 이전은 앞 책의 마지막 장입니다.
   창세기 1장 이전과 요한계시록 22장 다음은 없어요.
   성경 본문(bible/*.json)은 읽지도 바꾸지도 않아요. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleNav = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function bookEntry(entry) {
    if (Array.isArray(entry)) {
      const name = entry[0];
      const chapters = entry[1];
      if (typeof name !== "string" || !name || !Number.isInteger(chapters) || chapters < 1) return null;
      return { name: name, chapters: chapters };
    }
    if (!entry || typeof entry.name !== "string" || !entry.name) return null;
    if (!Number.isInteger(entry.chapters) || entry.chapters < 1) return null;
    return { name: entry.name, chapters: entry.chapters };
  }

  function step(catalog, bookName, chapterNum, delta) {
    const dir = delta === -1 ? -1 : delta === 1 ? 1 : 0;
    if (!dir || !Array.isArray(catalog)) return null;
    const books = [];
    for (let i = 0; i < catalog.length; i++) {
      const book = bookEntry(catalog[i]);
      if (book) books.push(book);
    }
    const index = books.findIndex((book) => book.name === bookName);
    if (index < 0) return null;
    const chapter = Number(chapterNum);
    const max = books[index].chapters;
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > max) return null;
    if (dir < 0) {
      if (chapter > 1) return { book: books[index].name, chapter: chapter - 1 };
      if (index === 0) return null;
      return { book: books[index - 1].name, chapter: books[index - 1].chapters };
    }
    if (chapter < max) return { book: books[index].name, chapter: chapter + 1 };
    if (index >= books.length - 1) return null;
    return { book: books[index + 1].name, chapter: 1 };
  }

  return { step: step };
});
