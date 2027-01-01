/* PDF 책자에 넣을 기록 문구를 다듬어요.
   앞뒤 빈칸·빈 줄은 빼고, 사용자가 쓴 줄바꿈은 남기되 연속된 빈 줄은 한 줄로 줄여요.
   내용이 없는 항목은 책자에서 빼요. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BookletNote = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function normalizeText(value) {
    if (value == null) return "";
    let text = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    text = text.replace(/[ \t]+\n/g, "\n");
    text = text.replace(/\n[ \t]+/g, "\n");
    text = text.replace(/\n{3,}/g, "\n\n");
    return text.trim();
  }

  function hasText(value) {
    return normalizeText(value).length > 0;
  }

  function joinParts(parts, sep) {
    const glue = typeof sep === "string" ? sep : " · ";
    return (Array.isArray(parts) ? parts : []).map(normalizeText).filter(Boolean).join(glue);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;"
    }[ch]));
  }

  function rowHtml(label, value) {
    const text = normalizeText(value);
    if (!text) return "";
    return `<div class="booklet-row"><div class="br-label">${escapeHtml(label)}</div><div class="br-val">${escapeHtml(text)}</div></div>`;
  }

  function journalHasContent(entry) {
    const e = entry && typeof entry === "object" ? entry : {};
    return hasText(e.qt) || hasText(e.verse) || hasText(e.grace) || hasText(e.application) || hasText(e.prayer);
  }

  return {
    normalizeText,
    hasText,
    joinParts,
    escapeHtml,
    rowHtml,
    journalHasContent
  };
});
