/**
 * Long-press on a memo textarea or saved note block selects all of it.
 * A short tap, a move past 10px, scroll, keydown, or pointercancel does not.
 * Bible verse nodes keep their own long-press (highlight) path.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const checked = spawnSync(process.execPath, ["--check", path.join(root, "memo-select.js")], { encoding: "utf8" });
assert.equal(checked.status, 0, checked.stderr);

const MemoSelect = require(path.join(root, "memo-select.js"));
assert.equal(MemoSelect.LONG_PRESS_MS, 500);
assert.equal(MemoSelect.MOVE_CANCEL_PX, 10);
assert.equal(MemoSelect.TOAST_MS, 2500);

const selectedNodes = [];
globalThis.getSelection = () => ({
  removeAllRanges() {},
  selectAllChildren(el) { selectedNodes.push(el); }
});

function createNode(tag) {
  const el = {
    nodeType: 1,
    tagName: String(tag || "").toUpperCase(),
    children: [],
    parentNode: null,
    ownerDocument: null,
    id: "",
    value: "",
    textContent: "",
    selectionStart: 0,
    selectionEnd: 0,
    selectCalls: 0,
    rangeCalls: [],
    style: {},
    attrs: {},
    _classes: new Set(),
    _listeners: {}
  };
  el.classList = {
    add(...names) { names.forEach((name) => el._classes.add(name)); },
    remove(...names) { names.forEach((name) => el._classes.delete(name)); },
    contains(name) { return el._classes.has(name); }
  };
  Object.defineProperty(el, "className", {
    get() { return [...el._classes].join(" "); },
    set(value) {
      el._classes.clear();
      String(value || "").split(/\s+/).filter(Boolean).forEach((name) => el._classes.add(name));
    }
  });
  Object.defineProperty(el, "parentElement", {
    get() {
      const parent = el.parentNode;
      return parent && parent.nodeType === 1 ? parent : null;
    }
  });
  Object.defineProperty(el, "isConnected", {
    get() {
      let node = el;
      while (node) {
        if (node.nodeType === 9) return true;
        node = node.parentNode;
      }
      return false;
    }
  });
  el.setAttribute = (key, value) => {
    el.attrs[key] = String(value);
    if (key === "id") el.id = String(value);
    if (key === "class") el.className = String(value);
  };
  el.getAttribute = (key) => (Object.prototype.hasOwnProperty.call(el.attrs, key) ? el.attrs[key] : null);
  el.appendChild = function appendChild(child) {
    if (child.parentNode && child.parentNode !== this) {
      const index = child.parentNode.children.indexOf(child);
      if (index >= 0) child.parentNode.children.splice(index, 1);
    }
    if (!this.children.includes(child)) this.children.push(child);
    child.parentNode = this;
    return child;
  };
  el.remove = function remove() {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
  };
  el.closest = function closest(selector) {
    let node = this;
    while (node) {
      if (node.nodeType === 1 && matchSel(node, selector)) return node;
      node = node.parentElement;
    }
    return null;
  };
  el.addEventListener = function addEventListener(type, fn, options) {
    const capture = options === true || !!(options && options.capture);
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push({ fn, capture });
  };
  el.removeEventListener = function removeEventListener(type, fn) {
    const list = this._listeners[type] || [];
    this._listeners[type] = list.filter((item) => item.fn !== fn);
  };
  el.querySelector = function querySelector(selector) {
    const walk = (node) => {
      for (const child of node.children) {
        if (child.nodeType === 1 && matchSel(child, selector)) return child;
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(this);
  };
  el.focus = function focus() { this.focused = true; };
  el.select = function select() {
    this.selectCalls += 1;
    this.selectionStart = 0;
    this.selectionEnd = String(this.value || "").length;
  };
  el.setSelectionRange = function setSelectionRange(start, end) {
    this.rangeCalls.push([start, end]);
    this.selectionStart = start;
    this.selectionEnd = end;
  };
  return el;
}

function matchSel(el, selector) {
  return String(selector || "").split(",").some((part) => matchOne(el, part.trim()));
}

function matchOne(el, selector) {
  if (!selector) return false;
  if (selector.startsWith(".")) return el.classList.contains(selector.slice(1));
  if (selector.startsWith("#")) return el.id === selector.slice(1);
  if (selector.startsWith("[") && selector.endsWith("]")) {
    const body = selector.slice(1, -1);
    const eq = body.indexOf("=");
    if (eq === -1) return el.getAttribute(body) != null;
    const name = body.slice(0, eq);
    let value = body.slice(eq + 1);
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    return el.getAttribute(name) === value;
  }
  return String(el.tagName || "").toLowerCase() === selector.toLowerCase();
}

function createHarness() {
  const doc = createNode("#document");
  doc.nodeType = 9;
  doc.documentElement = createNode("html");
  doc.head = createNode("head");
  doc.body = createNode("body");
  doc.documentElement.parentNode = doc;
  doc.head.parentNode = doc.documentElement;
  doc.body.parentNode = doc.documentElement;
  doc.documentElement.children.push(doc.head, doc.body);
  doc.createElement = (tag) => {
    const el = createNode(tag);
    el.ownerDocument = doc;
    return el;
  };
  doc.getElementById = (id) => {
    const walk = (node) => {
      if (node && node.id === id) return node;
      for (const child of (node && node.children) || []) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(doc.documentElement);
  };
  doc.execCommand = () => false;
  return doc;
}

function dispatch(target, type, init) {
  const props = init || {};
  const ev = {
    type,
    target,
    currentTarget: null,
    clientX: props.clientX,
    clientY: props.clientY,
    pointerId: props.pointerId,
    pointerType: props.pointerType,
    button: props.button,
    touches: props.touches,
    changedTouches: props.changedTouches,
    key: props.key,
    defaultPrevented: false,
    returnValue: true,
    cancelable: true,
    preventDefault() {
      this.defaultPrevented = true;
      this.returnValue = false;
    },
    stopPropagation() { this.stopped = true; }
  };
  const path = [];
  let node = target;
  while (node) {
    path.push(node);
    node = node.parentNode;
  }
  const call = (current, capture) => {
    ev.currentTarget = current;
    const list = current._listeners && current._listeners[type] ? current._listeners[type].slice() : [];
    for (const item of list) {
      if (!!item.capture !== !!capture) continue;
      item.fn.call(current, ev);
    }
  };
  for (let i = path.length - 1; i >= 1; i--) call(path[i], true);
  call(target, true);
  call(target, false);
  for (let i = 1; i < path.length; i++) call(path[i], false);
  return ev;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const doc = createHarness();
MemoSelect.install(doc);
MemoSelect.install(doc);

const WAIT = MemoSelect.LONG_PRESS_MS + 220;
const memo = "오늘 받은 은혜를 적어둡니다";

const area = doc.createElement("textarea");
area.id = "bibleNote";
area.setAttribute("data-book", "요한복음");
area.setAttribute("data-ch", "3");
area.value = memo;
doc.body.appendChild(area);

function toastMessage() {
  const toast = doc.getElementById("memoSelectToast");
  if (!toast) return "";
  const msg = toast.querySelector("[data-memo-toast-msg]");
  return msg ? msg.textContent : "";
}

async function begin(value) {
  await sleep(50);
  resetArea(value);
}

function resetArea(value) {
  area.value = value;
  area.selectionStart = 0;
  area.selectionEnd = 0;
  area.selectCalls = 0;
  area.rangeCalls = [];
  area.focused = false;
  const toast = doc.getElementById("memoSelectToast");
  if (toast) {
    toast.classList.remove("show");
    const msg = toast.querySelector("[data-memo-toast-msg]");
    if (msg) msg.textContent = "";
  }
}

function selectedAll(el) {
  return el.selectionStart === 0 && el.selectionEnd === String(el.value || "").length && String(el.value || "").length > 0;
}

function pointerDown(el, x, y, extra) {
  dispatch(el, "pointerdown", Object.assign({
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: "mouse",
    button: 0
  }, extra || {}));
}

function pointerMove(el, x, y) {
  dispatch(el, "pointermove", {
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: "mouse",
    button: 0
  });
}

function pointerUp(el, x, y, extra) {
  dispatch(el, "pointerup", Object.assign({
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: "mouse",
    button: 0
  }, extra || {}));
}

await begin(memo);
pointerDown(area, 12, 18);
await sleep(WAIT);
assert.equal(area.focused, true);
assert.equal(area.selectCalls, 1);
assert.ok(area.rangeCalls.some((pair) => pair[0] === 0 && pair[1] === memo.length));
assert.ok(selectedAll(area));
assert.equal(toastMessage(), "전체 선택됨");
const copyBtn = doc.getElementById("memoSelectToast").querySelector("[data-memo-toast-copy]");
assert.equal(copyBtn.textContent, "복사");

const copied = [];
navigator.clipboard = {
  writeText: async (text) => { copied.push(text); }
};
doc.execCommand = () => { throw new Error("clipboard fallback should wait until writeText fails"); };
dispatch(copyBtn, "click", {});
await sleep(40);
assert.deepEqual(copied, [memo]);
assert.equal(toastMessage(), "복사됨");

let fallbackCmd = "";
navigator.clipboard = {
  writeText: async () => { throw new Error("denied"); }
};
doc.execCommand = (cmd) => { fallbackCmd = cmd; return true; };
dispatch(copyBtn, "click", {});
await sleep(40);
assert.equal(fallbackCmd, "copy");
assert.equal(toastMessage(), "복사됨");
assert.ok(selectedAll(area));

await begin(memo);
pointerDown(area, 0, 0);
pointerMove(area, 10, 0);
await sleep(WAIT);
assert.ok(selectedAll(area), "a 10px shift stays inside the cancel threshold");
pointerUp(area, 10, 0);

await begin(memo);
pointerDown(area, 0, 0);
pointerMove(area, 11, 0);
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);
assert.notEqual(toastMessage(), "전체 선택됨");
pointerUp(area, 11, 0);

await begin(memo);
pointerDown(area, 4, 4);
await sleep(120);
pointerUp(area, 4, 4);
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);
assert.notEqual(toastMessage(), "전체 선택됨");

await begin("");
pointerDown(area, 4, 4);
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(area.focused, false);
assert.notEqual(toastMessage(), "전체 선택됨");
pointerUp(area, 4, 4);

await begin(memo);
pointerDown(area, 3, 3, { button: 2, pointerType: "mouse" });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);

const beforeVerse = selectedNodes.length;
const reader = doc.createElement("div");
reader.className = "reader-verses";
reader.setAttribute("data-book", "요한복음");
reader.setAttribute("data-ch", "3");
const verse = doc.createElement("div");
verse.className = "verse";
verse.setAttribute("data-verse", "16");
verse.textContent = "하나님이 세상을 이처럼 사랑하사";
const verseBody = doc.createElement("span");
verseBody.className = "verse-body";
verseBody.textContent = verse.textContent;
verse.appendChild(verseBody);
reader.appendChild(verse);
doc.body.appendChild(reader);
assert.equal(MemoSelect.isMemoTarget(verse), null);
assert.equal(MemoSelect.isMemoTarget(verseBody), null);
assert.equal(MemoSelect.isMemoTarget(reader), null);
pointerDown(verseBody, 8, 8);
await sleep(WAIT);
const verseMenu = dispatch(verse, "contextmenu", { pointerType: "touch" });
assert.equal(verseMenu.defaultPrevented, false);
assert.equal(selectedNodes.length, beforeVerse);
assert.notEqual(toastMessage(), "전체 선택됨");
pointerUp(verseBody, 8, 8);

const verseArea = doc.createElement("textarea");
verseArea.value = "본문 칸이 아니어야 합니다";
verse.appendChild(verseArea);
assert.equal(MemoSelect.isMemoTarget(verseArea), null);
verseArea.selectCalls = 0;
pointerDown(verseArea, 6, 6);
await sleep(WAIT);
assert.equal(verseArea.selectCalls, 0);
assert.equal(verseArea.selectionEnd, 0);
pointerUp(verseArea, 6, 6);

const hit = doc.createElement("button");
hit.className = "bible-search-hit";
hit.setAttribute("data-verse", "16");
hit.textContent = "요한복음 3:16";
doc.body.appendChild(hit);
assert.equal(MemoSelect.isMemoTarget(hit), null);

await begin(memo);
pointerDown(area, 5, 5);
dispatch(doc, "scroll", {});
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);

await begin(memo);
pointerDown(area, 5, 5);
dispatch(area, "keydown", { key: "a" });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);

await begin(memo);
pointerDown(area, 5, 5);
await sleep(160);
dispatch(area, "pointercancel", { clientX: 5, clientY: 5, pointerId: 1, pointerType: "mouse", button: 0 });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);

await begin(memo);
pointerDown(area, 9, 9, { pointerType: "touch" });
await sleep(180);
dispatch(area, "pointercancel", { clientX: 9, clientY: 9, pointerId: 1, pointerType: "touch", button: 0 });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);
assert.notEqual(toastMessage(), "전체 선택됨");

await begin(memo);
dispatch(area, "touchstart", { touches: [{ identifier: 4, clientX: 14, clientY: 22 }] });
dispatch(area, "pointerdown", { clientX: 14, clientY: 22, pointerId: 7, pointerType: "touch", button: 0 });
await sleep(MemoSelect.LONG_PRESS_MS - 50);
const menu = dispatch(area, "contextmenu", { pointerType: "touch" });
assert.equal(menu.defaultPrevented, true);
assert.equal(area.selectCalls, 1);
assert.ok(selectedAll(area));
assert.equal(toastMessage(), "전체 선택됨");
const callsAfterMenu = area.selectCalls;
await sleep(250);
assert.equal(area.selectCalls, callsAfterMenu);
dispatch(area, "touchend", { changedTouches: [{ identifier: 4, clientX: 14, clientY: 22 }] });
await sleep(60);
assert.ok(selectedAll(area));

await begin(memo);
dispatch(area, "touchstart", { touches: [{ identifier: 5, clientX: 2, clientY: 2 }] });
await sleep(80);
const earlyMenu = dispatch(area, "contextmenu", { pointerType: "touch" });
assert.equal(earlyMenu.defaultPrevented, false);
dispatch(area, "touchend", { changedTouches: [{ identifier: 5, clientX: 2, clientY: 2 }] });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);

await begin(memo);
dispatch(area, "touchstart", { touches: [{ identifier: 6, clientX: 1, clientY: 1 }] });
dispatch(area, "touchmove", { touches: [{ identifier: 6, clientX: 1, clientY: 28 }] });
await sleep(WAIT);
assert.equal(area.selectCalls, 0);
assert.equal(selectedAll(area), false);
dispatch(area, "touchend", { changedTouches: [{ identifier: 6, clientX: 1, clientY: 28 }] });

await begin(memo);
pointerDown(area, 20, 20, { pointerType: "touch" });
await sleep(MemoSelect.LONG_PRESS_MS - 40);
dispatch(area, "pointercancel", { clientX: 20, clientY: 20, pointerId: 1, pointerType: "touch", button: 0 });
const raced = dispatch(area, "contextmenu", { pointerType: "touch" });
assert.equal(raced.defaultPrevented, true);
assert.ok(selectedAll(area));
assert.equal(toastMessage(), "전체 선택됨");
pointerUp(area, 20, 20, { pointerType: "touch" });
await sleep(60);
assert.ok(selectedAll(area));

const note = doc.createElement("div");
note.className = "jr-val";
note.setAttribute("data-memo-text", "");
note.textContent = "저장된 묵상 메모";
const edit = doc.createElement("button");
edit.textContent = "편집";
note.appendChild(edit);
doc.body.appendChild(note);
assert.equal(MemoSelect.isMemoTarget(note), note);
assert.equal(MemoSelect.isMemoTarget(edit), null);
await begin(memo);
const verseCount = selectedNodes.length;
pointerDown(edit, 2, 2);
await sleep(WAIT);
assert.equal(selectedNodes.length, verseCount);
assert.notEqual(toastMessage(), "전체 선택됨");
pointerUp(edit, 2, 2);

pointerDown(note, 6, 6);
await sleep(WAIT);
assert.ok(selectedNodes.includes(note));
assert.equal(toastMessage(), "전체 선택됨");
pointerUp(note, 6, 6);
await sleep(50);

const emptyNote = doc.createElement("div");
emptyNote.className = "prayer-body";
emptyNote.textContent = "   ";
doc.body.appendChild(emptyNote);
const beforeEmptyNote = selectedNodes.length;
pointerDown(emptyNote, 3, 3);
await sleep(WAIT);
assert.equal(selectedNodes.length, beforeEmptyNote);
pointerUp(emptyNote, 3, 3);

assert.equal(MemoSelect.isMemoTarget(area), area);
const opted = doc.createElement("textarea");
opted.value = "숨김";
opted.setAttribute("data-memo-select", "off");
doc.body.appendChild(opted);
assert.equal(MemoSelect.isMemoTarget(opted), null);

const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");
const source = readFileSync(path.join(root, "memo-select.js"), "utf8");
assert.match(html, /<script src="memo-select\.js"><\/script>/);
assert.match(html, /data-memo-text/);
assert.match(html, /class="jr-val" data-memo-text/);
assert.match(html, /class="prayer-body" data-memo-text/);
assert.match(html, /class="fel-body" data-memo-text/);
assert.match(sw, /deungbul-cache-v44/);
assert.doesNotMatch(sw, /deungbul-cache-v43/);
assert.doesNotMatch(sw, /deungbul-cache-v42/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v39/);
assert.doesNotMatch(sw, /deungbul-cache-v41/);
assert.doesNotMatch(sw, /deungbul-cache-v40/);
assert.doesNotMatch(sw, /deungbul-cache-v36/);
assert.doesNotMatch(sw, /deungbul-cache-v35/);
assert.doesNotMatch(sw, /deungbul-cache-v34/);
assert.doesNotMatch(sw, /deungbul-cache-v33/);
assert.doesNotMatch(sw, /deungbul-cache-v32/);
assert.doesNotMatch(sw, /deungbul-cache-v30/);
assert.doesNotMatch(sw, /deungbul-cache-v28/);
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.doesNotMatch(sw, /deungbul-cache-v16/);
assert.match(sw, /\.\/memo-select\.js/);
assert.match(source, /setSelectionRange/);
assert.match(source, /selectAllChildren/);
assert.match(source, /contextmenu/);
assert.match(source, /전체 선택됨/);
assert.match(source, /복사/);
assert.match(source, /\.verse/);
assert.match(source, /\[data-verse\]/);
assert.doesNotMatch(source, /bible\/.+\.json/);
assert.doesNotMatch(source, /bibleHighlights/);
assert.doesNotMatch(source, /대한성서공회/);

console.log("verify-memo-select: ok");
