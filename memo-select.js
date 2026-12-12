/* 메모·노트 길게 누르기 → 전체 선택.
   캘린더 메모, 성경 장 메모, 묵상/기도/교제 노트, 펩노트 글칸처럼
   화면에 나중에 생기는 textarea 도 document 위임으로 잡습니다.
   성경 구절 길게 누르기(형광펜, bible-marks.js)는 여기서 건드리지 않아요.
   브라우저 스크립트와 Node 테스트가 같은 함수를 씁니다. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MemoSelect = api;
  if (typeof document !== "undefined") {
    const start = function () { api.install(document); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LONG_PRESS_MS = 500;
  const MOVE_CANCEL_PX = 10;
  const TOAST_MS = 2500;
  const MENU_GRACE_MS = 80;
  const READONLY_SELECTOR = [
    ".jr-val",
    ".prayer-body",
    ".prayer-text",
    ".prayer-answer",
    ".fel-body",
    ".fel-lesson",
    ".pep-event-text",
    "[data-memo-text]"
  ].join(", ");
  const VERSE_SELECTOR = ".verse, .verse-body, .verse-num, .reader-verses, [data-verse]";
  const STYLE_ID = "memoSelectStyle";

  const installed = new WeakSet();
  let press = null;
  let lastSelect = null;
  let copyPayload = "";
  let toastEl = null;
  let toastMsg = null;
  let toastTimer = null;
  let toastDoc = null;

  function isTextarea(el) {
    return !!(el && el.tagName === "TEXTAREA");
  }

  function asElement(node) {
    if (!node) return null;
    if (node.nodeType === 3) return node.parentElement || null;
    if (node.nodeType === 1 || node.tagName) return node;
    return null;
  }

  function isVerseRelated(el) {
    if (!el || typeof el.closest !== "function") return false;
    return !!el.closest(VERSE_SELECTOR);
  }

  function optedOut(el) {
    return !!(el && typeof el.getAttribute === "function" && el.getAttribute("data-memo-select") === "off");
  }

  /* 메모 textarea, 또는 저장된 노트 본문. 구절·버튼·링크는 null. */
  function resolveTarget(node) {
    const start = asElement(node);
    if (!start || typeof start.closest !== "function") return null;
    if (isVerseRelated(start)) return null;
    const area = start.tagName === "TEXTAREA" ? start : start.closest("textarea");
    if (area) {
      if (isVerseRelated(area) || optedOut(area)) return null;
      return area;
    }
    if (start.closest("button, a, input, select, label, summary")) return null;
    const block = start.closest(READONLY_SELECTOR);
    if (!block || isVerseRelated(block) || optedOut(block)) return null;
    if (typeof block.closest === "function" && block.closest("#hlPop, #memoSelectToast, .memo-select-toast")) return null;
    return block;
  }

  function rawText(el) {
    if (!el) return "";
    if (isTextarea(el)) return el.value == null ? "" : String(el.value);
    return el.textContent == null ? "" : String(el.textContent);
  }

  function hasText(el) {
    if (isTextarea(el)) return rawText(el).length > 0;
    return rawText(el).trim().length > 0;
  }

  function view() {
    if (typeof window !== "undefined") return window;
    if (typeof globalThis !== "undefined") return globalThis;
    return null;
  }

  function currentSelection() {
    const v = view();
    if (!v || typeof v.getSelection !== "function") return null;
    try { return v.getSelection(); } catch (e) { return null; }
  }

  function later(fn, ms) {
    const timer = setTimeout(fn, ms);
    if (timer && typeof timer.unref === "function") timer.unref();
    return timer;
  }

  function applySelection(el, focus) {
    if (!el || el.isConnected === false) return;
    if (isTextarea(el)) {
      const len = rawText(el).length;
      if (focus) {
        try { el.focus({ preventScroll: true }); }
        catch (e1) { try { el.focus(); } catch (e2) {} }
        try { if (typeof el.select === "function") el.select(); } catch (e3) {}
      }
      try { if (typeof el.setSelectionRange === "function") el.setSelectionRange(0, len); } catch (e4) {}
      return;
    }
    const sel = currentSelection();
    if (!sel || typeof sel.selectAllChildren !== "function") return;
    try { if (typeof sel.removeAllRanges === "function") sel.removeAllRanges(); } catch (e5) {}
    try { sel.selectAllChildren(el); } catch (e6) {}
  }

  function reapplySoon(el) {
    const run = function () { applySelection(el, false); };
    const v = view();
    if (v && typeof v.requestAnimationFrame === "function") v.requestAnimationFrame(run);
    later(run, 0);
    later(run, 40);
  }

  /* 길게 누른 직후 브라우저가 한 단어만 잡는 경우를 잠깐 다시 덮습니다. */
  function watchTextarea(doc, el) {
    if (!doc || typeof doc.addEventListener !== "function" || !isTextarea(el)) return;
    const until = Date.now() + 220;
    let fixing = false;
    function fix() {
      if (fixing) return;
      if (Date.now() > until || el.isConnected === false) {
        doc.removeEventListener("selectionchange", fix);
        return;
      }
      const len = rawText(el).length;
      if (!len) return;
      if (el.selectionStart === 0 && el.selectionEnd === len) return;
      fixing = true;
      try { el.setSelectionRange(0, len); } catch (e) {}
      fixing = false;
    }
    doc.addEventListener("selectionchange", fix);
    later(function () { doc.removeEventListener("selectionchange", fix); }, 240);
  }

  function hold(el) {
    if (el && el.classList) el.classList.add("memo-select-holding");
  }

  function releaseHold(el) {
    if (el && el.classList) el.classList.remove("memo-select-holding");
  }

  function clearPressTimers(rec) {
    if (!rec) return;
    if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
    if (rec.menuTimer) { clearTimeout(rec.menuTimer); rec.menuTimer = null; }
  }

  function cancelPress() {
    if (!press) return;
    const el = press.el;
    clearPressTimers(press);
    press = null;
    releaseHold(el);
  }

  function scheduleHide(doc, ms) {
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = later(function () {
      toastTimer = null;
      if (!toastEl) return;
      toastEl.classList.remove("show");
      toastEl.setAttribute("aria-hidden", "true");
    }, ms);
    if (toastDoc !== doc) toastDoc = doc;
  }

  function setToastMessage(text) {
    if (toastMsg) toastMsg.textContent = text;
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
    area.setAttribute("data-memo-select", "off");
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
    const nav = clipboardOwner();
    const clip = nav && nav.clipboard;
    if (clip && typeof clip.writeText === "function") {
      return Promise.resolve()
        .then(function () { return clip.writeText(text); })
        .then(function () { return true; })
        .catch(function () { return fallbackCopy(doc, text); });
    }
    return Promise.resolve(fallbackCopy(doc, text));
  }

  function ensureStyle(doc) {
    if (!doc || typeof doc.getElementById !== "function" || typeof doc.createElement !== "function") return;
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".jr-val,.prayer-body,.prayer-text,.prayer-answer,.fel-body,.fel-lesson,.pep-event-text,[data-memo-text]{",
      "-webkit-user-select:text;user-select:text;}",
      ".memo-select-holding{-webkit-touch-callout:none;}",
      ".memo-select-toast{",
      "position:fixed;z-index:85;left:50%;bottom:calc(22px + env(safe-area-inset-bottom, 0px));",
      "transform:translateX(-50%) translateY(10px);display:flex;align-items:center;gap:8px;",
      "max-width:calc(100% - 24px);padding:6px 6px 6px 14px;border-radius:999px;",
      "background:var(--navy,#212B42);color:var(--on-navy,#F5F0E4);",
      "font-size:13px;font-weight:600;line-height:1.3;box-shadow:0 8px 24px rgba(0,0,0,.18);",
      "opacity:0;pointer-events:none;transition:opacity .2s ease,transform .2s ease;}",
      ".memo-select-toast.show{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto;}",
      ".memo-select-toast button{",
      "border:0;background:rgba(255,255,255,.16);color:inherit;font:inherit;font-weight:700;",
      "border-radius:999px;padding:6px 12px;cursor:pointer;}"
    ].join("");
    const parent = doc.head || doc.documentElement || doc.body;
    if (parent && typeof parent.appendChild === "function") parent.appendChild(style);
  }

  function onCopyClick(e, doc) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    const text = copyPayload;
    writeClipboard(doc, text).then(function (ok) {
      setToastMessage(ok ? "복사됨" : "복사하지 못했어요");
      scheduleHide(doc, ok ? 1200 : 1800);
    }).catch(function () {
      setToastMessage("복사하지 못했어요");
      scheduleHide(doc, 1800);
    });
  }

  function ensureToast(doc) {
    if (toastEl && toastDoc === doc) return;
    toastDoc = doc;
    const msg = doc.createElement("span");
    msg.setAttribute("data-memo-toast-msg", "");
    const btn = doc.createElement("button");
    btn.type = "button";
    btn.textContent = "복사";
    btn.setAttribute("data-memo-toast-copy", "");
    btn.addEventListener("click", function (e) { onCopyClick(e, doc); });
    const wrap = doc.createElement("div");
    wrap.id = "memoSelectToast";
    wrap.className = "memo-select-toast";
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-hidden", "true");
    wrap.appendChild(msg);
    wrap.appendChild(btn);
    const parent = doc.body || doc.documentElement;
    if (parent && typeof parent.appendChild === "function") parent.appendChild(wrap);
    toastEl = wrap;
    toastMsg = msg;
  }

  function showToast(doc, text) {
    if (!doc || typeof doc.createElement !== "function") return;
    try {
      ensureStyle(doc);
      ensureToast(doc);
      copyPayload = text;
      setToastMessage("전체 선택됨");
      toastEl.classList.add("show");
      toastEl.setAttribute("aria-hidden", "false");
      scheduleHide(doc, TOAST_MS);
    } catch (e) {}
  }

  function commit(rec) {
    if (!rec || rec.fired) return;
    if (rec.el && rec.el.isConnected === false) {
      if (press === rec) cancelPress();
      return;
    }
    if (!hasText(rec.el)) {
      if (press === rec) cancelPress();
      return;
    }
    clearPressTimers(rec);
    rec.fired = true;
    if (press === rec) press = null;
    lastSelect = { el: rec.el, at: Date.now(), touch: !!rec.touch };
    applySelection(rec.el, true);
    reapplySoon(rec.el);
    if (isTextarea(rec.el)) watchTextarea(rec.doc, rec.el);
    showToast(rec.doc, rawText(rec.el));
    later(function () { releaseHold(rec.el); }, 350);
  }

  function isTouchLike(e) {
    if (!e) return false;
    if (e.touches || e.changedTouches) return true;
    return e.pointerType === "touch" || e.pointerType === "pen";
  }

  function isPrimaryDown(e) {
    if (e.type && e.type.indexOf("touch") === 0) return true;
    if ((e.pointerType === "mouse" || !e.pointerType) && e.button != null && e.button !== 0) return false;
    return true;
  }

  function touchList(e) {
    if (e.type === "touchend" || e.type === "touchcancel") {
      if (e.changedTouches && e.changedTouches.length) return e.changedTouches;
    }
    if (e.touches && e.touches.length) return e.touches;
    if (e.changedTouches && e.changedTouches.length) return e.changedTouches;
    return null;
  }

  function pointOf(e) {
    if (e.type && e.type.indexOf("touch") === 0) {
      const list = touchList(e);
      if (!list || !list.length) return null;
      const t = list[0];
      if (typeof t.clientX !== "number" || typeof t.clientY !== "number") return null;
      return { x: t.clientX, y: t.clientY };
    }
    if (typeof e.clientX !== "number" || typeof e.clientY !== "number") return null;
    return { x: e.clientX, y: e.clientY };
  }

  function eventIds(e) {
    const ids = [];
    if (e.type && e.type.indexOf("pointer") === 0 && e.pointerId != null) ids.push("p" + e.pointerId);
    const list = touchList(e);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].identifier != null) ids.push("t" + list[i].identifier);
      }
    }
    if (!ids.length) ids.push("anon");
    return ids;
  }

  function matchesPress(e) {
    if (!press) return false;
    const ids = eventIds(e);
    for (let i = 0; i < ids.length; i++) {
      if (press.ids.has(ids[i])) return true;
    }
    return false;
  }

  function movedPast(rec, pt) {
    const dx = pt.x - rec.x;
    const dy = pt.y - rec.y;
    return dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX;
  }

  function arm(doc, el, pt, ids, e) {
    const rec = {
      doc: doc,
      el: el,
      x: pt.x,
      y: pt.y,
      ids: new Set(ids),
      moved: false,
      fired: false,
      touch: isTouchLike(e),
      startedAt: Date.now(),
      timer: null,
      menuTimer: null
    };
    hold(el);
    rec.timer = setTimeout(function () {
      rec.timer = null;
      if (press !== rec || rec.moved || rec.fired) return;
      commit(rec);
    }, LONG_PRESS_MS);
    press = rec;
  }

  function absorbDuplicate(el, pt, ids, e) {
    if (!press || press.fired || press.el !== el || press.moved) return false;
    let known = false;
    for (let i = 0; i < ids.length; i++) {
      if (press.ids.has(ids[i])) known = true;
    }
    const dx = pt.x - press.x;
    const dy = pt.y - press.y;
    const age = Date.now() - press.startedAt;
    const samePoint = dx * dx + dy * dy <= 4 && age <= MENU_GRACE_MS;
    if (!known && !samePoint) return false;
    ids.forEach(function (id) { press.ids.add(id); });
    if (isTouchLike(e)) press.touch = true;
    return true;
  }

  function onDown(e) {
    if (!isPrimaryDown(e)) return;
    const el = resolveTarget(e.target);
    if (!el || !hasText(el)) return;
    const pt = pointOf(e);
    if (!pt) return;
    const ids = eventIds(e);
    const doc = e.currentTarget && e.currentTarget.nodeType === 9 ? e.currentTarget : (el.ownerDocument || toastDoc);
    if (absorbDuplicate(el, pt, ids, e)) return;
    if (lastSelect) lastSelect.closed = true;
    if (press && !press.fired) cancelPress();
    arm(doc || (typeof document !== "undefined" ? document : null), el, pt, ids, e);
  }

  function onMove(e) {
    if (!press || press.fired || press.moved) return;
    if (!matchesPress(e)) return;
    const pt = pointOf(e);
    if (!pt) return;
    if (movedPast(press, pt)) {
      press.moved = true;
      cancelPress();
    }
  }

  function finishRelease(e, kind) {
    if (!press || !matchesPress(e)) {
      const el = resolveTarget(e.target);
      if (kind === "up" && el && lastSelect && !lastSelect.closed && lastSelect.el === el && Date.now() - lastSelect.at < 800) {
        reapplySoon(el);
      }
      return;
    }
    const rec = press;
    if (kind === "cancel" && !rec.moved && !rec.fired && rec.touch) {
      clearPressTimers(rec);
      rec.menuTimer = later(function () {
        rec.menuTimer = null;
        if (press === rec && !rec.fired) {
          press = null;
          releaseHold(rec.el);
        }
      }, MENU_GRACE_MS);
      return;
    }
    const fired = rec.fired;
    const el = rec.el;
    clearPressTimers(rec);
    press = null;
    if (!fired) releaseHold(el);
    if (fired) reapplySoon(el);
  }

  function onUp(e) {
    finishRelease(e, "up");
  }

  function onCancel(e) {
    finishRelease(e, "cancel");
  }

  function onScroll() {
    if (!press || press.fired) return;
    press.moved = true;
    cancelPress();
  }

  function onKeyDown() {
    if (!press || press.fired) return;
    cancelPress();
  }

  function blockMenu(e) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (e) e.returnValue = false;
  }

  function onContextMenu(e) {
    const el = resolveTarget(e.target);
    if (!el || !hasText(el)) return;
    const active = press && press.el === el && !press.moved && press.touch;
    const just = lastSelect && lastSelect.el === el && lastSelect.touch && (Date.now() - lastSelect.at) < 800;
    if (!active && !just) return;
    if (active && !press.fired) {
      if (Date.now() - press.startedAt < LONG_PRESS_MS - 100) return;
      blockMenu(e);
      commit(press);
      return;
    }
    blockMenu(e);
    reapplySoon(el);
  }

  function install(doc) {
    const rootDoc = doc || (typeof document !== "undefined" ? document : null);
    if (!rootDoc || typeof rootDoc.addEventListener !== "function" || installed.has(rootDoc)) return api;
    installed.add(rootDoc);
    rootDoc.addEventListener("pointerdown", onDown);
    rootDoc.addEventListener("pointermove", onMove);
    rootDoc.addEventListener("pointerup", onUp);
    rootDoc.addEventListener("pointercancel", onCancel);
    rootDoc.addEventListener("touchstart", onDown, { passive: true });
    rootDoc.addEventListener("touchmove", onMove, { passive: true });
    rootDoc.addEventListener("touchend", onUp, { passive: true });
    rootDoc.addEventListener("touchcancel", onCancel, { passive: true });
    rootDoc.addEventListener("scroll", onScroll, true);
    rootDoc.addEventListener("keydown", onKeyDown);
    rootDoc.addEventListener("contextmenu", onContextMenu);
    ensureStyle(rootDoc);
    return api;
  }

  const api = {
    LONG_PRESS_MS: LONG_PRESS_MS,
    MOVE_CANCEL_PX: MOVE_CANCEL_PX,
    TOAST_MS: TOAST_MS,
    isMemoTarget: resolveTarget,
    install: install
  };
  return api;
});
