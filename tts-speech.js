/* 성경 본문을 음성으로 읽을 때, 화면에 보이는 글은 그대로 두고
   음성 엔진에 넘길 조각만 나눕니다.
   개역한글은 마침표가 거의 없고 문장이 절을 넘어가기도 해서,
   문장이 끝날 때만 쉬고 절 경계에서는 따로 더 쉬지 않습니다.
   한 문장이 너무 길 때만 쉼표·접속 자리처럼 숨 쉬기 좋은 곳에서 나눕니다. */
const TTS_SENTENCE_PAUSE_MS = 400;
const TTS_CONTINUE_PAUSE_MS = 120;
const TTS_BREATH_PAUSE_MS = 120;
const TTS_CLAUSE_PAUSE_MS = 120;
const TTS_MAX_CHUNK_CHARS = 220;
const TTS_KEEPALIVE_MS = 10000;

const SENTENCE_PUNCT = new Set([".", "?", "!", "…", "。", "？", "！"]);
const CLAUSE_PUNCT = new Set([",", ";", ":", "，", "；", "："]);
const CLOSE_AFTER_PUNCT = new Set(["\"", "'", "”", "’", "」", "』", ")", "）", "]", "》"]);
const KO_SENTENCE_ENDINGS = [
  "이니이다", "로소이다", "나이까", "니이까", "리이까", "리로다", "느니라", "시니라",
  "하니라", "하노라", "니이다", "나이다", "리이다", "찌어다", "지어다", "소이다",
  "더이다", "니라", "리라", "도다", "로다", "소서", "찌라", "로라", "더라",
  "지라", "느냐", "더냐", "이까", "으냐", "이라", "하라", "으라", "어라",
  "아라", "말라", "노라", "뇨"
];
const KO_DA_RA_DENY = new Set(["유다", "바다", "나라", "마다", "보다", "고라", "따라"]);
const CONTINUE_FOLLOW = /^(하고|하며|하여|하니|하매|하되|하시고|하시며|하시니|하시매|하시되|하셨고|하셨으며|하셨더니|하였고|하였으며|하였더니|하는|하던|한지|한즉|함을|함이라|칭하|부르|이름)/;
const CONJUNCTION_HEAD = /^(그리고|그러나|그런데|그러면|그러므로|그래서|또는|혹은|또한|및|곧|이는|또|즉)(?:\s|$)/;

function ttsIsDigit(ch){
  return !!ch && ch >= "0" && ch <= "9";
}
function ttsIsSpace(ch){
  return !!ch && /\s/.test(ch);
}
function ttsIsSentencePunct(ch, prev, next){
  if(!SENTENCE_PUNCT.has(ch)) return false;
  if((ch === "." || ch === "。") && ttsIsDigit(prev) && ttsIsDigit(next)) return false;
  return true;
}
function ttsIsClausePunct(ch, prev, next){
  if(!CLAUSE_PUNCT.has(ch)) return false;
  if((ch === ":" || ch === "：") && ttsIsDigit(prev) && ttsIsDigit(next)) return false;
  return true;
}
function ttsCharLen(text){
  return [...String(text || "")].length;
}
function ttsSkipSpaces(chars, i){
  while(i < chars.length && ttsIsSpace(chars[i])) i++;
  return i;
}
function ttsReadWord(chars, i){
  let end = i;
  while(end < chars.length && !ttsIsSpace(chars[end])) end++;
  return chars.slice(i, end).join("");
}
function ttsWordStart(chars, i){
  let start = i;
  while(start > 0 && !ttsIsSpace(chars[start - 1]) && !SENTENCE_PUNCT.has(chars[start - 1]) && !CLAUSE_PUNCT.has(chars[start - 1])) start--;
  return start;
}
function ttsIsContinuationFollow(word){
  return !!word && CONTINUE_FOLLOW.test(word);
}
function ttsConsumeClosers(chars, i){
  let end = i;
  while(end < chars.length && CLOSE_AFTER_PUNCT.has(chars[end])) end++;
  return end;
}
function ttsStripTrailers(text){
  return String(text || "").trim().replace(/\([^)]*\)$/g, "").replace(/["'”’」』)）\]》]+$/g, "").trim();
}
function ttsWordLooksLikeSentenceEnd(word){
  const clean = ttsStripTrailers(word).replace(/[,;:，；：]+$/g, "");
  if(clean.length < 2) return false;
  if(KO_DA_RA_DENY.has(clean) || /마다$|보다$|따라$|아니라$/.test(clean)) return false;
  if(KO_SENTENCE_ENDINGS.some(ending => clean.endsWith(ending))) return true;
  return /[다라]$/.test(clean);
}
function ttsEndsSentence(text){
  const trimmed = String(text || "").trim();
  if(!trimmed) return false;
  const stripped = ttsStripTrailers(trimmed);
  const last = stripped[stripped.length - 1];
  if(last && SENTENCE_PUNCT.has(last)){
    const prev = stripped.length > 1 ? stripped[stripped.length - 2] : "";
    if(!((last === "." || last === "。") && ttsIsDigit(prev))) return true;
  }
  const chars = [...stripped];
  if(!chars.length) return false;
  const wordStart = ttsWordStart(chars, chars.length - 1);
  return ttsWordLooksLikeSentenceEnd(chars.slice(wordStart).join(""));
}
function ttsSentenceEndAt(chars, i){
  const ch = chars[i];
  const prev = i > 0 ? chars[i - 1] : "";
  const next = i + 1 < chars.length ? chars[i + 1] : "";
  if(ttsIsSentencePunct(ch, prev, next)){
    let end = i + 1;
    while(end < chars.length && ttsIsSentencePunct(chars[end], chars[end - 1], end + 1 < chars.length ? chars[end + 1] : "")) end++;
    end = ttsConsumeClosers(chars, end);
    while(end < chars.length && CLAUSE_PUNCT.has(chars[end])) end++;
    return ttsConsumeClosers(chars, end);
  }
  if(ttsIsSpace(ch) || CLOSE_AFTER_PUNCT.has(ch)) return -1;
  const atWordEnd = i === chars.length - 1 || ttsIsSpace(next) || SENTENCE_PUNCT.has(next) || CLOSE_AFTER_PUNCT.has(next) || CLAUSE_PUNCT.has(next);
  if(!atWordEnd) return -1;
  const wordStart = ttsWordStart(chars, i);
  const word = chars.slice(wordStart, i + 1).join("");
  if(!ttsWordLooksLikeSentenceEnd(word)) return -1;
  let end = ttsConsumeClosers(chars, i + 1);
  while(end < chars.length && ttsIsSentencePunct(chars[end], chars[end - 1], end + 1 < chars.length ? chars[end + 1] : "")){
    end++;
    while(end < chars.length && ttsIsSentencePunct(chars[end], chars[end - 1], end + 1 < chars.length ? chars[end + 1] : "")) end++;
    end = ttsConsumeClosers(chars, end);
  }
  while(end < chars.length && CLAUSE_PUNCT.has(chars[end])) end++;
  return ttsConsumeClosers(chars, end);
}
function splitLineIntoSentences(line){
  const chars = [...String(line || "").trim()];
  const out = [];
  let start = 0;
  for(let i = 0; i < chars.length; i++){
    const end = ttsSentenceEndAt(chars, i);
    if(end < 0) continue;
    const nextAt = ttsSkipSpaces(chars, end);
    const nextWord = nextAt < chars.length ? ttsReadWord(chars, nextAt) : "";
    if(nextWord && (ttsIsContinuationFollow(nextWord) || /셀라/.test(nextWord))) continue;
    const text = chars.slice(start, end).join("").trim();
    if(text) out.push(text);
    start = nextAt;
    i = nextAt - 1;
  }
  const rest = chars.slice(start).join("").trim();
  if(rest) out.push(rest);
  return out;
}
function ttsBestBoundary(chars, limit){
  const max = Math.min(limit, chars.length - 1);
  if(max < 1) return -1;
  const mid = Math.max(1, Math.min(max, Math.floor(chars.length / 2)));
  const scored = [];
  for(let i = 1; i <= max; i++){
    const ch = chars[i - 1];
    const prev = i > 1 ? chars[i - 2] : "";
    const next = i < chars.length ? chars[i] : "";
    let rank = 0;
    if(ttsIsClausePunct(ch, prev, next)) rank = 3;
    else if(ttsIsSpace(ch)){
      const word = ttsReadWord(chars, ttsSkipSpaces(chars, i));
      rank = CONJUNCTION_HEAD.test(word) ? 2 : 1;
    }
    if(!rank) continue;
    const left = chars.slice(0, i).join("").trim();
    const right = chars.slice(i).join("").trim();
    if(!left || !right) continue;
    scored.push({ i, rank, dist: Math.abs(i - mid) });
  }
  if(!scored.length) return -1;
  scored.sort((a, b) => b.rank - a.rank || a.dist - b.dist || b.i - a.i);
  return scored[0].i;
}
function splitLongSentence(text){
  const raw = String(text || "").trim();
  if(!raw) return [];
  if(ttsCharLen(raw) <= TTS_MAX_CHUNK_CHARS) return [raw];
  const out = [];
  let rest = raw;
  while(ttsCharLen(rest) > TTS_MAX_CHUNK_CHARS){
    const chars = [...rest];
    let cut = ttsBestBoundary(chars, TTS_MAX_CHUNK_CHARS);
    if(cut <= 0){
      cut = TTS_MAX_CHUNK_CHARS;
      while(cut > 1 && !ttsIsSpace(chars[cut - 1]) && !ttsIsClausePunct(chars[cut - 1], chars[cut - 2] || "", chars[cut] || "")) cut--;
      if(cut <= 1) cut = TTS_MAX_CHUNK_CHARS;
    }
    const left = chars.slice(0, cut).join("").trim();
    const right = chars.slice(cut).join("").trim();
    if(!left || !right) break;
    out.push(left);
    rest = right;
  }
  if(rest) out.push(rest);
  return out;
}
function pushSentenceChunks(chunks, sentence, pauseMs){
  const parts = splitLongSentence(sentence);
  parts.forEach((part, i) => {
    chunks.push({
      text: part,
      pauseMs: i === parts.length - 1 ? pauseMs : TTS_BREATH_PAUSE_MS
    });
  });
}
function ttsIsStandaloneMarker(line){
  return /^\(.*\)$/.test(String(line || "").trim());
}
function mergeParentheticalSentences(sentences){
  const out = [];
  sentences.forEach(sentence => {
    if(out.length && /^\(.*\)$/.test(sentence)){
      out[out.length - 1] = `${out[out.length - 1]} ${sentence}`;
      return;
    }
    if(out.length && /^\([^)]*\)/.test(sentence) && ttsCharLen(sentence) <= 12){
      out[out.length - 1] = `${out[out.length - 1]} ${sentence}`;
      return;
    }
    out.push(sentence);
  });
  return out;
}
function splitTextForSpeech(text){
  const raw = text == null ? "" : String(text);
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const chunks = [];
  let carry = "";
  const flushCarry = (pauseMs) => {
    if(!carry) return;
    pushSentenceChunks(chunks, carry, pauseMs);
    carry = "";
  };
  lines.forEach((line, idx) => {
    if(ttsIsStandaloneMarker(line)){
      flushCarry(TTS_CONTINUE_PAUSE_MS);
      chunks.push({ text: line, pauseMs: TTS_SENTENCE_PAUSE_MS });
      return;
    }
    const combined = carry ? `${carry} ${line}` : line;
    const sentences = mergeParentheticalSentences(splitLineIntoSentences(combined));
    const lastLine = idx === lines.length - 1;
    const ends = ttsEndsSentence(combined);
    if(!sentences.length){
      carry = "";
      return;
    }
    if(ends || lastLine){
      sentences.forEach((sentence, si) => {
        const last = si === sentences.length - 1;
        const pause = last && !ends ? TTS_CONTINUE_PAUSE_MS : TTS_SENTENCE_PAUSE_MS;
        pushSentenceChunks(chunks, sentence, pause);
      });
      carry = "";
      return;
    }
    sentences.slice(0, -1).forEach(sentence => {
      pushSentenceChunks(chunks, sentence, TTS_SENTENCE_PAUSE_MS);
    });
    carry = sentences[sentences.length - 1];
  });
  flushCarry(TTS_CONTINUE_PAUSE_MS);
  return chunks;
}

globalThis.TTS_SENTENCE_PAUSE_MS = TTS_SENTENCE_PAUSE_MS;
globalThis.TTS_CONTINUE_PAUSE_MS = TTS_CONTINUE_PAUSE_MS;
globalThis.TTS_CLAUSE_PAUSE_MS = TTS_CLAUSE_PAUSE_MS;
globalThis.TTS_BREATH_PAUSE_MS = TTS_BREATH_PAUSE_MS;
globalThis.TTS_MAX_CHUNK_CHARS = TTS_MAX_CHUNK_CHARS;
globalThis.TTS_KEEPALIVE_MS = TTS_KEEPALIVE_MS;
globalThis.ttsEndsSentence = ttsEndsSentence;
globalThis.splitTextForSpeech = splitTextForSpeech;
