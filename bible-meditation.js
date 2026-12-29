/* 성경 본문을 보면서 묵상노트를 쓸 때 쓰는 본문 표기·임시 저장·기록 캐시.
   성경 본문 파일은 읽기만 하고, 절 문구는 파일에 있는 그대로 인용합니다.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.BibleMeditation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const GUEST_ID = "guest";
  const JOURNAL_PREFIX = "lp_journal:";
  const DRAFT_PREFIX = "lp_bible_med:";
  const DESKTOP_MIN = 900;

  function finitePositive(n) {
    const x = Number(n);
    return Number.isInteger(x) && x > 0 ? x : 0;
  }

  function cleanName(book) {
    return typeof book === "string" ? book.trim() : "";
  }

  function cleanText(text) {
    return typeof text === "string" ? text : "";
  }

  function ownerId(uid) {
    const id = typeof uid === "string" ? uid.trim() : "";
    return id || GUEST_ID;
  }

  function journalKey(uid) {
    return JOURNAL_PREFIX + ownerId(uid);
  }

  function draftKey(uid) {
    return DRAFT_PREFIX + ownerId(uid);
  }

  function chapterRef(book, chapter) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    if (!name || !ch) return "";
    return name + " " + ch + "장";
  }

  function verseRef(book, chapter, verses, formatRef) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    if (!name || !ch) return "";
    if (typeof formatRef === "function") {
      const ref = formatRef(name, ch, verses);
      if (ref) return ref;
    }
    return chapterRef(name, ch);
  }

  function passagePreset(book, chapter, verses, formatRef) {
    const qtChapter = chapterRef(book, chapter);
    const selected = Array.isArray(verses) ? verses.filter((n) => finitePositive(n)) : [];
    if (selected.length) {
      const ref = verseRef(book, chapter, selected, formatRef);
      return { qt: ref || qtChapter, verse: ref || "", selected: true };
    }
    return { qt: qtChapter, verse: "", selected: false };
  }

  function quoteLines(book, chapter, items) {
    const name = cleanName(book);
    const ch = finitePositive(chapter);
    const rows = [];
    (Array.isArray(items) ? items : []).forEach((item) => {
      if (!item || typeof item !== "object") return;
      const vs = finitePositive(item.verse);
      const text = cleanText(item.text);
      if (!vs || !text) return;
      rows.push({ verse: vs, text: text });
    });
    rows.sort((a, b) => a.verse - b.verse);
    if (!name || !ch || !rows.length) return "";
    return rows.map((row) => name + " " + ch + ":" + row.verse + " " + row.text).join("\n");
  }

  function emptyDraft() {
    return {
      date: "",
      qt: "",
      verse: "",
      grace: "",
      application: "",
      prayer: "",
      autoQt: "",
      autoVerse: "",
      quote: "",
      book: "",
      chapter: 0,
      open: false,
      collapsed: false,
      t: 0
    };
  }

  function normalizeDraft(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const draft = emptyDraft();
    draft.date = cleanText(src.date);
    draft.qt = cleanText(src.qt);
    draft.verse = cleanText(src.verse);
    draft.grace = cleanText(src.grace);
    draft.application = cleanText(src.application);
    draft.prayer = cleanText(src.prayer);
    draft.autoQt = cleanText(src.autoQt);
    draft.autoVerse = cleanText(src.autoVerse);
    draft.quote = cleanText(src.quote);
    draft.book = cleanName(src.book);
    draft.chapter = finitePositive(src.chapter);
    draft.open = !!src.open;
    draft.collapsed = !!src.collapsed;
    draft.t = Number(src.t) || 0;
    return draft;
  }

  function applyAutoPassage(draft, preset, quote) {
    const next = normalizeDraft(draft);
    const fill = preset && typeof preset === "object" ? preset : { qt: "", verse: "" };
    const qt = cleanText(fill.qt);
    const verse = cleanText(fill.verse);
    if (!next.qt || next.qt === next.autoQt) next.qt = qt;
    if (!next.verse || next.verse === next.autoVerse) next.verse = verse;
    next.autoQt = qt;
    next.autoVerse = verse;
    if (typeof quote === "string") next.quote = quote;
    return next;
  }

  function draftHasContent(draft) {
    const d = normalizeDraft(draft);
    return !!(d.grace.trim() || d.application.trim() || d.prayer.trim() || d.quote.trim()
      || (d.qt && d.qt !== d.autoQt) || (d.verse && d.verse !== d.autoVerse));
  }

  function readJson(storage, key) {
    if (!storage || typeof storage.getItem !== "function" || !key) return null;
    try {
      return JSON.parse(storage.getItem(key) || "null");
    } catch (e) {
      return null;
    }
  }

  function writeJson(storage, key, value) {
    if (!storage || typeof storage.setItem !== "function" || !key) return false;
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function removeKey(storage, key) {
    if (!storage || typeof storage.removeItem !== "function" || !key) return;
    try { storage.removeItem(key); } catch (e) {}
  }

  function readJournal(storage, uid) {
    const raw = readJson(storage, journalKey(uid));
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.journal)) return raw.journal;
    return null;
  }

  function writeJournal(storage, uid, journal) {
    const list = Array.isArray(journal) ? journal : [];
    return writeJson(storage, journalKey(uid), { journal: list, savedAt: Date.now() });
  }

  function readDraft(storage, uid) {
    const raw = readJson(storage, draftKey(uid));
    return raw ? normalizeDraft(raw) : null;
  }

  function writeDraft(storage, uid, draft) {
    const next = normalizeDraft(draft);
    next.t = Date.now();
    return writeJson(storage, draftKey(uid), next);
  }

  function clearDraft(storage, uid) {
    removeKey(storage, draftKey(uid));
  }

  function isDesktopWidth(width) {
    return Number(width) >= DESKTOP_MIN;
  }

  function scrollMetrics(el) {
    const src = el && typeof el === "object" ? el : {};
    return {
      scrollTop: Number(src.scrollTop) || 0,
      clientHeight: Number(src.clientHeight) || 0,
      scrollHeight: Number(src.scrollHeight) || 0
    };
  }

  /* deltaY > 0: 손가락이 아래로 움직여 내용이 위로 올라감. */
  function canScrollBy(el, deltaY) {
    const m = scrollMetrics(el);
    if (m.scrollHeight <= m.clientHeight + 1) return false;
    if (deltaY > 0) return m.scrollTop > 0;
    if (deltaY < 0) return m.scrollTop + m.clientHeight < m.scrollHeight - 1;
    return false;
  }

  function closestTextarea(node) {
    let cur = node;
    while (cur) {
      if (cur.tagName === "TEXTAREA") return cur;
      cur = cur.parentElement || cur.parentNode || null;
    }
    return null;
  }

  const MOVE_LOCK_PX = 8;

  function areaHasInternalScroll(area) {
    if (!area) return false;
    const m = scrollMetrics(area);
    return m.scrollHeight > m.clientHeight + 1;
  }

  function fitTextareaHeight(area, minHeight) {
    if (!area || !area.style) return 0;
    const min = Number(minHeight) > 0 ? Number(minHeight) : 110;
    area.style.height = "0px";
    const borders = Math.max(0, (Number(area.offsetHeight) || 0) - (Number(area.clientHeight) || 0));
    let next = Math.max((Number(area.scrollHeight) || 0) + borders, min);
    area.style.height = next + "px";
    if (areaHasInternalScroll(area)) {
      next += (Number(area.scrollHeight) || 0) - (Number(area.clientHeight) || 0);
      area.style.height = next + "px";
    }
    return next;
  }

  function bindScrollLock(panel, opts) {
    if (!panel || panel.__bibleMedScrollLock) return false;
    const options = opts && typeof opts === "object" ? opts : {};
    const getScroller = typeof options.getScroller === "function"
      ? options.getScroller
      : function () { return panel.querySelector ? panel.querySelector(".bible-med-body") : null; };
    const getBackground = typeof options.getBackground === "function"
      ? options.getBackground
      : function () { return null; };
    let startY = 0;
    let startX = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;
    let tracking = false;
    let moved = false;
    let manual = false;
    let lockedBackground = null;
    let lockedOverflow = "";
    let momentumFrame = 0;

    function lockBackground() {
      const bg = getBackground();
      if (!bg || lockedBackground === bg) return;
      lockedBackground = bg;
      lockedOverflow = bg.style && typeof bg.style.overflow === "string" ? bg.style.overflow : "";
      if (bg.style) bg.style.overflow = "hidden";
    }

    function unlockBackground() {
      if (!lockedBackground) return;
      if (lockedBackground.style) lockedBackground.style.overflow = lockedOverflow;
      lockedBackground = null;
      lockedOverflow = "";
    }

    function stopMomentum() {
      if (!momentumFrame) return;
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(momentumFrame);
      momentumFrame = 0;
    }

    function startMomentum() {
      const scroller = getScroller();
      if (!scroller || !manual) return;
      stopMomentum();
      let speed = velocity * 16;
      const step = function () {
        if (!scroller || Math.abs(speed) < 0.35) {
          momentumFrame = 0;
          return;
        }
        const before = scroller.scrollTop;
        scroller.scrollTop -= speed;
        if (scroller.scrollTop === before) {
          momentumFrame = 0;
          return;
        }
        speed *= 0.95;
        if (typeof requestAnimationFrame === "function") momentumFrame = requestAnimationFrame(step);
        else momentumFrame = 0;
      };
      if (typeof requestAnimationFrame === "function") momentumFrame = requestAnimationFrame(step);
    }

    function onStart(e) {
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      stopMomentum();
      tracking = true;
      moved = false;
      manual = false;
      startY = lastY = touch.clientY;
      startX = touch.clientX;
      lastT = Date.now();
      velocity = 0;
      lockBackground();
    }

    function onMove(e) {
      if (!tracking) return;
      const touch = e.touches && e.touches[0];
      if (!touch) return;
      const y = touch.clientY;
      const x = touch.clientX;
      const fromStartY = y - startY;
      const fromStartX = x - startX;
      const step = y - lastY;
      const now = Date.now();
      if (now > lastT) velocity = step / (now - lastT);
      lastY = y;
      lastT = now;
      if (!moved) {
        if (Math.abs(fromStartY) < MOVE_LOCK_PX && Math.abs(fromStartX) < MOVE_LOCK_PX) return;
        if (Math.abs(fromStartY) <= Math.abs(fromStartX)) return;
        moved = true;
      }
      if (!step) return;
      const scroller = getScroller();
      if (!scroller || panel.hidden || (panel.classList && panel.classList.contains("collapsed"))) return;
      const area = closestTextarea(e.target);
      const direction = fromStartY;
      if (area) {
        if (canScrollBy(scroller, direction) || canScrollBy(scroller, step)) {
          if (e.cancelable) e.preventDefault();
          scroller.scrollTop -= step;
          manual = true;
        } else if (e.cancelable) {
          e.preventDefault();
        }
        return;
      }
      if (!canScrollBy(scroller, direction) && !canScrollBy(scroller, step) && e.cancelable) {
        e.preventDefault();
      }
    }

    function onEnd() {
      tracking = false;
      startMomentum();
      unlockBackground();
    }

    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd, { passive: true });
    panel.addEventListener("touchcancel", onEnd, { passive: true });
    panel.__bibleMedScrollLock = true;
    return true;
  }

  return {
    GUEST_ID,
    JOURNAL_PREFIX,
    DRAFT_PREFIX,
    DESKTOP_MIN,
    journalKey,
    draftKey,
    chapterRef,
    verseRef,
    passagePreset,
    quoteLines,
    emptyDraft,
    normalizeDraft,
    applyAutoPassage,
    draftHasContent,
    readJournal,
    writeJournal,
    readDraft,
    writeDraft,
    clearDraft,
    isDesktopWidth,
    scrollMetrics,
    canScrollBy,
    closestTextarea,
    areaHasInternalScroll,
    fitTextareaHeight,
    bindScrollLock,
    MOVE_LOCK_PX
  };
});
