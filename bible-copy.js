/* 성경 구절 선택·복사.
   성경 본문 파일은 읽기만 하고, 절 문구는 파일에 있는 그대로 복사합니다.
   짧게 누르면 구절을 고르고, 길게 누르기(형광펜)·본문 선택·스크롤과는 겹치지 않게 가립니다.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleCopy = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MOVE_CANCEL_PX = 10;
  const FLASH_CLASS = "verse-flash";
  const SELECT_CLASS = "verse-copy-selected";
  const INTERACTIVE_SELECTOR = [
    "a",
    "button",
    "input",
    "select",
    "textarea",
    "label",
    "summary",
    "[role='button']",
    "[role='link']",
    "[contenteditable='true']",
    "[contenteditable='']"
  ].join(", ");

  function finitePositive(n) {
    const x = Number(n);
    return Number.isInteger(x) && x > 0 ? x : 0;
  }

  function cleanName(book) {
    const name = typeof book === "string" ? book.trim() : "";
    if (!name) return "";
    return name;
  }

  function cleanText(text) {
    return typeof text === "string" ? text : "";
  }

  function sortedVerses(list) {
    const seen = {};
    const out = [];
    (Array.isArray(list) ? list : []).forEach((n) => {
      const vs = finitePositive(n);
      if (!vs || seen[vs]) return;
      seen[vs] = true;
      out.push(vs);
    });
    out.sort((a, b) => a - b);
    return out;
  }

  function formatVerseRanges(list) {
    const nums = sortedVerses(list);
    if (!nums.length) return "";
    const parts = [];
    let start = nums[0];
    let prev = nums[0];
    for (let i = 1; i <= nums.length; i++) {
      const n = nums[i];
      if (n === prev + 1) {
        prev = n;
        continue;
      }
      if (start === prev) parts.push(String(start));
      else parts.push(start + "-" + prev);
      start = prev = n;
    }
    return parts.join(", ");
  }

  function formatRef(book, chapter, verses) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const ranges = formatVerseRanges(verses);
    if (!name || !ch || !ranges) return "";
    return name + " " + ch + ":" + ranges;
  }

  function countLabel(verses) {
    const n = sortedVerses(verses).length;
    if (!n) return "";
    return n + "구절";
  }

  function barLabel(book, chapter, verses) {
    const ref = formatRef(book, chapter, verses);
    const count = countLabel(verses);
    if (!ref || !count) return "";
    return ref + " (" + count + ")";
  }

  function formatPayload(book, chapter, verse, text) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const vs = finitePositive(verse);
    const body = cleanText(text);
    if (!name || !ch || !vs || !body) return "";
    return name + " " + ch + ":" + vs + " " + body;
  }

  function normalizeItems(items) {
    const seen = {};
    const rows = [];
    (Array.isArray(items) ? items : []).forEach((item) => {
      if (!item || typeof item !== "object") return;
      const vs = finitePositive(item.verse);
      const text = cleanText(item.text);
      if (!vs || !text || seen[vs]) return;
      seen[vs] = true;
      rows.push({ verse: vs, text: text });
    });
    rows.sort((a, b) => a.verse - b.verse);
    return rows;
  }

  function formatSelectionPayload(book, chapter, items) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const rows = normalizeItems(items);
    if (!name || !ch || !rows.length) return "";
    if (rows.length === 1) return formatPayload(name, ch, rows[0].verse, rows[0].text);
    const header = formatRef(name, ch, rows.map((row) => row.verse));
    if (!header) return "";
    return header + "\n" + rows.map((row) => row.verse + " " + row.text).join("\n");
  }

  function toastText(book, chapter, verse) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const vs = finitePositive(verse);
    if (!name || !ch || !vs) return "구절을 복사했어요";
    return name + " " + ch + ":" + vs + " 구절을 복사했어요";
  }

  function toastSelectionText(book, chapter, verses) {
    const nums = sortedVerses(verses);
    if (nums.length === 1) return toastText(book, chapter, nums[0]);
    const label = barLabel(book, chapter, nums);
    if (!label) return "구절을 복사했어요";
    return label + "을 복사했어요";
  }

  function failToastText() {
    return "구절을 복사하지 못했어요.";
  }

  function verseBodyText(verseEl) {
    if (!verseEl || typeof verseEl.querySelector !== "function") return "";
    const body = verseEl.querySelector(".verse-body");
    if (!body) return "";
    return typeof body.textContent === "string" ? body.textContent : "";
  }

  function asElement(node) {
    if (!node) return null;
    if (node.nodeType === 3) return node.parentElement || node.parentNode || null;
    return node;
  }

  function isInteractiveTarget(target) {
    const el = asElement(target);
    if (!el || typeof el.closest !== "function") return false;
    try {
      return !!el.closest(INTERACTIVE_SELECTOR);
    } catch (e) {
      return false;
    }
  }

  function selectedText(win) {
    const view = win || (typeof window !== "undefined" ? window : null);
    if (!view || typeof view.getSelection !== "function") return "";
    try {
      const sel = view.getSelection();
      if (!sel || typeof sel.toString !== "function") return "";
      return String(sel.toString() || "").trim();
    } catch (e) {
      return "";
    }
  }

  function hasNonEmptySelection(win) {
    return selectedText(win).length > 0;
  }

  function movedBeyond(dx, dy, limit) {
    const max = Number(limit);
    const px = Number.isFinite(max) && max > 0 ? max : MOVE_CANCEL_PX;
    const x = Number(dx) || 0;
    const y = Number(dy) || 0;
    return x * x + y * y > px * px;
  }

  function highlightPopupOpen(doc) {
    const rootDoc = doc || (typeof document !== "undefined" ? document : null);
    if (!rootDoc || typeof rootDoc.getElementById !== "function") return false;
    const pop = rootDoc.getElementById("hlPop");
    return !!(pop && pop.hidden === false);
  }

  function shouldSkipCopy(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    if (o.moved) return true;
    if (o.longPress) return true;
    if (o.popupOpen) return true;
    if (o.placeholder) return true;
    if (o.interactive) return true;
    if (typeof o.selectedText === "string" && o.selectedText.trim()) return true;
    if (o.hasSelection) return true;
    return false;
  }

  function clipboardOwner() {
    if (typeof navigator !== "undefined") return navigator;
    return null;
  }

  function fallbackCopy(doc, text) {
    const body = doc && (doc.body || doc.documentElement);
    if (!body || typeof doc.createElement !== "function") return false;
    const area = doc.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("data-bible-copy", "off");
    if (area.style) {
      area.style.position = "fixed";
      area.style.left = "-9999px";
      area.style.top = "0";
    }
    body.appendChild(area);
    let ok = false;
    try {
      try { area.focus({ preventScroll: true }); } catch (e1) { try { area.focus(); } catch (e2) {} }
      if (typeof area.select === "function") area.select();
      if (typeof area.setSelectionRange === "function") area.setSelectionRange(0, text.length);
      ok = typeof doc.execCommand === "function" && doc.execCommand("copy") !== false;
    } catch (e3) {
      ok = false;
    }
    if (typeof area.remove === "function") area.remove();
    else if (area.parentNode && typeof area.parentNode.removeChild === "function") area.parentNode.removeChild(area);
    return !!ok;
  }

  function writeClipboard(doc, text) {
    const payload = typeof text === "string" ? text : "";
    if (!payload) return Promise.resolve(false);
    const nav = clipboardOwner();
    const clip = nav && nav.clipboard;
    if (clip && typeof clip.writeText === "function") {
      return Promise.resolve()
        .then(function () { return clip.writeText(payload); })
        .then(function () { return true; })
        .catch(function () { return fallbackCopy(doc, payload); });
    }
    return Promise.resolve(fallbackCopy(doc, payload));
  }

  function flashVerse(verseEl) {
    if (!verseEl || !verseEl.classList) return;
    verseEl.classList.remove(FLASH_CLASS);
    if (typeof verseEl.offsetWidth === "number") void verseEl.offsetWidth;
    verseEl.classList.add(FLASH_CLASS);
  }

  return {
    MOVE_CANCEL_PX,
    FLASH_CLASS,
    SELECT_CLASS,
    INTERACTIVE_SELECTOR,
    sortedVerses,
    formatVerseRanges,
    formatRef,
    barLabel,
    formatPayload,
    formatSelectionPayload,
    toastText,
    toastSelectionText,
    failToastText,
    verseBodyText,
    isInteractiveTarget,
    selectedText,
    hasNonEmptySelection,
    movedBeyond,
    highlightPopupOpen,
    shouldSkipCopy,
    fallbackCopy,
    writeClipboard,
    flashVerse
  };
});
