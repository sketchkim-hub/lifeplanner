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

  const SIXTY_PARTS = [
    { id: "A", group: "A 새로운 삶", title: "A 새로운 삶" },
    { id: "B", group: "B 그리스도를 전파함", title: "B 그리스도를 전파함" },
    { id: "C", group: "C 하나님을 의뢰함", title: "C 하나님을 의뢰함" },
    { id: "D", group: "D 그리스도 제자의 자격", title: "D 그리스도 제자의 자격" },
    { id: "E", group: "E 그리스도를 닮아 감", title: "E 그리스도를 닮아 감" }
  ];

  const ONE_EIGHTY_SERIES = [
    { id: "knowGod", title: "하나님을 알아감", groups: ["예수 그리스도", "성령", "하나님"] },
    { id: "growLove", title: "사랑 안에서 자라감", groups: ["사랑으로 말함", "사랑으로 대함", "사랑으로 행함"] },
    { id: "growFaith", title: "믿음 안에서 자라감", groups: ["약속", "말씀", "믿음"] },
    { id: "walkVictory", title: "승리 안에서 행함", groups: ["승리", "순결", "기도"] },
    { id: "witnessChrist", title: "그리스도를 증거함", groups: ["전도", "변명", "신자의 위치"] }
  ];

  const ONE_EIGHTY_GROUPS = ONE_EIGHTY_SERIES.reduce(function (list, series) {
    return list.concat(series.groups);
  }, []);

  function uniqueNames(list) {
    const names = [];
    (Array.isArray(list) ? list : []).forEach(function (name) {
      const value = String(name || "").trim();
      if (value && names.indexOf(value) < 0) names.push(value);
    });
    return names;
  }

  function groupsFromCards(cards) {
    const names = [];
    (Array.isArray(cards) ? cards : []).forEach(function (card) {
      if (card && card.group && names.indexOf(card.group) < 0) names.push(card.group);
    });
    return names;
  }

  function cardsInGroups(cards, groups) {
    const wanted = uniqueNames(groups);
    if (!wanted.length) return [];
    return (Array.isArray(cards) ? cards : []).filter(function (card) {
      return card && card.group && wanted.indexOf(card.group) >= 0;
    });
  }

  function cardsInNumberRange(cards, from, to) {
    const list = Array.isArray(cards) ? cards : [];
    const start = Math.max(1, Number(from) || 1);
    const end = Math.max(start, Number(to) || start);
    return list.slice(start - 1, end);
  }

  function shuffleCards(cards) {
    const list = Array.isArray(cards) ? cards.slice() : [];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function orderQueue(cards, shuffle) {
    const list = Array.isArray(cards) ? cards.slice() : [];
    return shuffle ? shuffleCards(list) : list;
  }

  function partLetter(groupName) {
    const match = String(groupName || "").match(/^([A-E])\b/);
    return match ? match[1] : "";
  }

  function fullyCoveredSeries(groups) {
    const wanted = uniqueNames(groups);
    return ONE_EIGHTY_SERIES.filter(function (series) {
      return series.groups.every(function (name) { return wanted.indexOf(name) >= 0; });
    });
  }

  function leftoverGroups(groups) {
    const covered = {};
    fullyCoveredSeries(groups).forEach(function (series) {
      series.groups.forEach(function (name) { covered[name] = true; });
    });
    return uniqueNames(groups).filter(function (name) { return !covered[name]; });
  }

  function describeSelection(catId, selectedGroups, cards, opts) {
    const list = Array.isArray(cards) ? cards : [];
    const allGroups = catId === "sixty"
      ? SIXTY_PARTS.map(function (part) { return part.group; })
      : (catId === "oneEighty" ? ONE_EIGHTY_GROUPS.slice() : groupsFromCards(list));
    const mode = opts && opts.mode ? opts.mode : "all";
    if (mode === "range") {
      const ranged = cardsInNumberRange(list, opts.from, opts.to);
      const from = Math.max(1, Number(opts.from) || 1);
      const to = Math.max(from, Number(opts.to) || from);
      return {
        mode: "range",
        groups: [],
        cards: ranged,
        count: ranged.length,
        label: from + "–" + to + " · " + ranged.length + "구절"
      };
    }
    const picked = uniqueNames(selectedGroups).filter(function (name) {
      return allGroups.indexOf(name) >= 0 || groupsFromCards(list).indexOf(name) >= 0;
    });
    if (mode === "all" || picked.length === allGroups.length) {
      return {
        mode: "all",
        groups: allGroups.slice(),
        cards: list.slice(),
        count: list.length,
        label: "전체 · " + list.length + "구절"
      };
    }
    if (!picked.length) {
      return {
        mode: "groups",
        groups: [],
        cards: [],
        count: 0,
        label: catId === "sixty" ? "파트를 선택해 주세요" : "시리즈를 선택해 주세요"
      };
    }
    const chosen = cardsInGroups(list, picked);
    let label = "";
    if (catId === "sixty") {
      const letters = picked.map(partLetter).filter(Boolean);
      if (letters.length === 1) label = letters[0] + " 파트 · " + chosen.length + "구절";
      else label = letters.join("·") + " 파트 · " + chosen.length + "구절";
    } else if (catId === "oneEighty") {
      const seriesHits = fullyCoveredSeries(picked);
      const extras = leftoverGroups(picked);
      if (seriesHits.length === 1 && !extras.length) {
        label = seriesHits[0].title + " · " + chosen.length + "구절";
      } else if (!seriesHits.length && extras.length === 1) {
        label = extras[0] + " · " + chosen.length + "구절";
      } else if (seriesHits.length && !extras.length) {
        label = seriesHits.map(function (series) { return series.title; }).join(" · ") + " · " + chosen.length + "구절";
      } else {
        label = "선택 " + chosen.length + "구절";
      }
    } else {
      label = "선택 " + chosen.length + "구절";
    }
    return {
      mode: "groups",
      groups: picked,
      cards: chosen,
      count: chosen.length,
      label: label
    };
  }

  function toggleGroupSelection(currentGroups, groupName, allGroups) {
    const all = uniqueNames(allGroups);
    const name = String(groupName || "").trim();
    let next = uniqueNames(currentGroups);
    const idx = next.indexOf(name);
    if (idx >= 0) next.splice(idx, 1);
    else if (name) next.push(name);
    next = all.filter(function (item) { return next.indexOf(item) >= 0; });
    if (next.length === all.length) return { mode: "all", groups: all.slice() };
    return { mode: "groups", groups: next };
  }

  function toggleSeriesSelection(currentGroups, seriesId, allGroups) {
    const series = ONE_EIGHTY_SERIES.find(function (item) { return item.id === seriesId; });
    if (!series) return { mode: "groups", groups: uniqueNames(currentGroups) };
    const all = uniqueNames(allGroups);
    let next = uniqueNames(currentGroups);
    const fullyOn = series.groups.every(function (name) { return next.indexOf(name) >= 0; });
    if (fullyOn) {
      next = next.filter(function (name) { return series.groups.indexOf(name) < 0; });
    } else {
      series.groups.forEach(function (name) {
        if (next.indexOf(name) < 0) next.push(name);
      });
    }
    next = all.filter(function (item) { return next.indexOf(item) >= 0; });
    if (next.length === all.length) return { mode: "all", groups: all.slice() };
    return { mode: "groups", groups: next };
  }

  const api = {
    PASS_PCT: PASS_PCT,
    SIXTY_PARTS: SIXTY_PARTS,
    ONE_EIGHTY_SERIES: ONE_EIGHTY_SERIES,
    ONE_EIGHTY_GROUPS: ONE_EIGHTY_GROUPS,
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
    payloadOf: payloadOf,
    groupsFromCards: groupsFromCards,
    cardsInGroups: cardsInGroups,
    cardsInNumberRange: cardsInNumberRange,
    shuffleCards: shuffleCards,
    orderQueue: orderQueue,
    describeSelection: describeSelection,
    toggleGroupSelection: toggleGroupSelection,
    toggleSeriesSelection: toggleSeriesSelection,
    partLetter: partLetter
  };

  root.ReciteTest = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
