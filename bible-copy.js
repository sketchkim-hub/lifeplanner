/* 성경 구절 탭 복사.
   성경 본문 파일은 읽기만 하고, 절 문구는 파일에 있는 그대로 복사합니다.
   짧게 누르면 복사하고, 길게 누르기(형광펜)·본문 선택·스크롤과는 겹치지 않게 가립니다.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleCopy = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MOVE_CANCEL_PX = 10;
  const FLASH_CLASS = "verse-flash";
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

  function formatPayload(book, chapter, verse, text) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const vs = finitePositive(verse);
    const body = cleanText(text);
    if (!name || !ch || !vs || !body) return "";
    return name + " " + ch + ":" + vs + " " + body;
  }

  function toastText(book, chapter, verse) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const vs = finitePositive(verse);
    if (!name || !ch || !vs) return "구절을 복사했어요";
    return name + " " + ch + ":" + vs + " 구절을 복사했어요";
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
    INTERACTIVE_SELECTOR,
    formatPayload,
    toastText,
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
