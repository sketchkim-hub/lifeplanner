/* 성경 암송 테스트: 구절별 답안 저장과 일괄 채점.
   화면 그리기는 index.html이 맡고, 이 파일은 세션 상태만 다룹니다.
   성경 본문 문자열은 바꾸지 않고, 채점할 때 읽기만 합니다. */
(function (root) {
  "use strict";

  const PASS_PCT = 85;

  function emptyDraft() {
    return { mode: "text", text: "", transcript: "", touched: false };
  }

  function createSession(queueLength) {
    const n = Math.max(0, Number(queueLength) || 0);
    return {
      idx: 0,
      answers: Array.from({ length: n }, function () { return null; }),
      drafts: Array.from({ length: n }, emptyDraft),
      graded: false,
      results: null
    };
  }

  function inRange(session, idx) {
    return !!(session && Array.isArray(session.answers) && idx >= 0 && idx < session.answers.length);
  }

  function isSaved(session, idx) {
    return inRange(session, idx) && !!(session.answers[idx] && session.answers[idx].saved);
  }

  function savedCount(session) {
    if (!session || !Array.isArray(session.answers)) return 0;
    return session.answers.filter(function (a) { return a && a.saved; }).length;
  }

  function allSaved(session) {
    return !!(session && session.answers.length && savedCount(session) === session.answers.length);
  }

  function normalizeMode(mode) {
    return mode === "audio" ? "audio" : "text";
  }

  function payloadOf(answer) {
    if (!answer) return "";
    return normalizeMode(answer.mode) === "audio"
      ? String(answer.transcript || "").trim()
      : String(answer.text || "").trim();
  }

  function saveAnswer(session, idx, answer) {
    if (!inRange(session, idx)) return { ok: false, reason: "range" };
    const mode = normalizeMode(answer && answer.mode);
    const text = String((answer && answer.text) || "");
    const transcript = String((answer && answer.transcript) || "");
    const stored = { saved: true, mode: mode, text: text, transcript: transcript };
    if (!payloadOf(stored)) return { ok: false, reason: "empty" };
    session.answers[idx] = stored;
    session.drafts[idx] = { mode: mode, text: text, transcript: transcript, touched: true };
    session.graded = false;
    session.results = null;
    return { ok: true, answer: stored };
  }

  function writeDraft(session, idx, draft) {
    if (!inRange(session, idx)) return;
    session.drafts[idx] = {
      mode: normalizeMode(draft && draft.mode),
      text: String((draft && draft.text) || ""),
      transcript: String((draft && draft.transcript) || ""),
      touched: true
    };
  }

  function restoreView(session, idx) {
    if (!inRange(session, idx)) return emptyDraft();
    const saved = session.answers[idx];
    const draft = session.drafts[idx] || emptyDraft();
    if (draft.touched) {
      return {
        mode: normalizeMode(draft.mode),
        text: draft.text || "",
        transcript: draft.transcript || "",
        saved: !!(saved && saved.saved)
      };
    }
    if (saved && saved.saved) {
      return { mode: normalizeMode(saved.mode), text: saved.text || "", transcript: saved.transcript || "", saved: true };
    }
    return { mode: normalizeMode(draft.mode), text: draft.text || "", transcript: draft.transcript || "", saved: false };
  }

  function nextUnsaved(session, fromIdx) {
    if (!session || !session.answers.length) return 0;
    const n = session.answers.length;
    const start = Math.max(0, Math.min(n - 1, Number(fromIdx) || 0));
    for (let step = 1; step <= n; step++) {
      const idx = (start + step) % n;
      if (!isSaved(session, idx)) return idx;
    }
    return start;
  }

  function nextIndexAfterSave(session, fromIdx) {
    if (!session || session.answers.length <= 1) return 0;
    if (allSaved(session)) return Math.max(0, Math.min(session.answers.length - 1, fromIdx));
    return nextUnsaved(session, fromIdx);
  }

  function isolateVoiceState() {
    return { recording: false, transcriptFinal: "", transcriptInterim: "" };
  }

  function expectedText(card, cat, mode) {
    const body = (card && card.text) || "";
    if (normalizeMode(mode) === "audio") {
      const title = (card && card.title) || (cat && cat.title) || "";
      const ref = (card && card.ref) || "";
      return (title + " " + ref + " " + body).trim();
    }
    return body;
  }

  function gradeSession(session, cards, cat, diffScore) {
    const list = Array.isArray(cards) ? cards : [];
    const items = [];
    let totalPct = 0;
    let passed = 0;
    let graded = 0;
    for (let i = 0; i < list.length; i++) {
      const card = list[i] || {};
      const ans = session && session.answers ? session.answers[i] : null;
      if (!ans || !ans.saved) {
        items.push({
          idx: i,
          saved: false,
          pct: 0,
          html: "",
          answer: "",
          expected: card.text || "",
          mode: "text",
          card: card,
          missingText: !card.text
        });
        continue;
      }
      const mode = normalizeMode(ans.mode);
      const typed = payloadOf(ans);
      const expected = expectedText(card, cat, mode);
      let pct = 0;
      let html = "";
      if (card.text && typeof diffScore === "function") {
        const scored = diffScore(expected, typed) || {};
        pct = Number(scored.pct) || 0;
        html = scored.html || "";
      }
      if (pct >= PASS_PCT) passed += 1;
      totalPct += pct;
      graded += 1;
      items.push({
        idx: i,
        saved: true,
        pct: pct,
        html: html,
        answer: typed,
        expected: expected,
        mode: mode,
        card: card,
        missingText: !card.text
      });
    }
    const avg = graded ? Math.round(totalPct / graded) : 0;
    const results = {
      items: items,
      avg: avg,
      passed: passed,
      graded: graded,
      total: list.length,
      saved: savedCount(session)
    };
    if (session) {
      session.graded = true;
      session.results = results;
    }
    return results;
  }

  const api = {
    PASS_PCT: PASS_PCT,
    createSession: createSession,
    isSaved: isSaved,
    savedCount: savedCount,
    allSaved: allSaved,
    saveAnswer: saveAnswer,
    writeDraft: writeDraft,
    restoreView: restoreView,
    nextUnsaved: nextUnsaved,
    nextIndexAfterSave: nextIndexAfterSave,
    isolateVoiceState: isolateVoiceState,
    expectedText: expectedText,
    gradeSession: gradeSession,
    payloadOf: payloadOf
  };

  root.ReciteTest = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
