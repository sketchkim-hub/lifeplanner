/**
 * Navigator memory lists: counts, and every verse body equals bible/*.json.
 * Web pages are not a text source. Joined ranges keep the repo spelling.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const doc = JSON.parse(readFileSync(path.join(root, "navigator-verses.json"), "utf8"));
const html = readFileSync(path.join(root, "index.html"), "utf8");
const sw = readFileSync(path.join(root, "sw.js"), "utf8");

const expected = { five: 5, eight: 8, sixty: 60, oneEighty: 180 };
assert.deepEqual(doc.series.map((s) => s.id), ["five", "eight", "sixty", "oneEighty"]);
assert.equal(doc.meta.attribution, "성경전서 개역한글판의 저작권은 대한성서공회에 있습니다.");
assert.ok(doc.meta.sources.some((url) => url.includes("navpress.co.kr")));
assert.ok(doc.meta.sources.some((url) => url.includes("navigators.or.kr")));

const sixtyGroups = [
  "A 새로운 삶",
  "B 그리스도를 전파함",
  "C 하나님을 의뢰함",
  "D 그리스도 제자의 자격",
  "E 그리스도를 닮아 감"
];
const oneEightyGroups = [
  "예수 그리스도", "성령", "하나님",
  "사랑으로 말함", "사랑으로 대함", "사랑으로 행함",
  "약속", "말씀", "믿음",
  "승리", "순결", "기도",
  "전도", "변명", "신자의 위치"
];

function groupsOf(series) {
  const names = [];
  for (const verse of series.verses) {
    if (!names.includes(verse.group)) names.push(verse.group);
  }
  return names;
}

for (const series of doc.series) {
  assert.equal(series.verses.length, expected[series.id], series.id + " count");
  assert.equal(series.count, series.verses.length);
  const ids = new Set();
  series.verses.forEach((verse, index) => {
    assert.equal(verse.n, index + 1, verse.id);
    assert.ok(verse.topic && verse.topic.trim(), verse.id + " topic");
    assert.ok(verse.ref && verse.ref.trim(), verse.id + " ref");
    assert.ok(!ids.has(verse.id), "duplicate " + verse.id);
    ids.add(verse.id);
    const book = JSON.parse(readFileSync(path.join(root, "bible", verse.bookId + ".json"), "utf8"));
    assert.equal(book.sourceName, verse.book, verse.id);
    const chapter = book.chapters[verse.chapter - 1];
    assert.ok(chapter, verse.ref);
    const parts = verse.verses.map((n) => {
      const text = chapter[n - 1];
      assert.equal(typeof text, "string", verse.ref + ":" + n);
      assert.notEqual(text, "(없음)", verse.ref);
      assert.doesNotMatch(text, /^\(\d+절에 포함되어 있음\)$/);
      return text;
    });
    assert.equal(verse.text, parts.join(" "), verse.id + " " + verse.ref);
  });
}

assert.deepEqual(groupsOf(doc.series[2]), sixtyGroups);
assert.deepEqual(groupsOf(doc.series[3]), oneEightyGroups);
for (const name of sixtyGroups) {
  assert.equal(doc.series[2].verses.filter((v) => v.group === name).length, 12, name);
}
for (const name of oneEightyGroups) {
  assert.equal(doc.series[3].verses.filter((v) => v.group === name).length, 12, name);
}

const byRef = (seriesId, ref) => doc.series.find((s) => s.id === seriesId).verses.find((v) => v.ref === ref);
assert.deepEqual(byRef("sixty", "시 119:9,11").verses, [9, 11]);
assert.deepEqual(byRef("oneEighty", "요 1:1,14").verses, [1, 14]);
assert.equal(byRef("oneEighty", "대상 29:11-13").bookId, "1ch");
assert.deepEqual(byRef("oneEighty", "대상 29:11-13").verses, [11, 12, 13]);
assert.deepEqual(byRef("sixty", "엡 2:8-9").verses, [8, 9]);

const psalm = JSON.parse(readFileSync(path.join(root, "bible", "ps.json"), "utf8"));
const skipped = psalm.chapters[118][9];
assert.ok(skipped && !byRef("sixty", "시 119:9,11").text.includes(skipped), "119:10 must stay out");

assert.match(html, /fetch\("navigator-verses\.json"\)/);
assert.match(html, /id="memSeriesPicker"/);
assert.match(html, /id="memAttribution"/);
assert.match(html, /성경전서 개역한글판의 저작권은 대한성서공회에 있습니다\./);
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
assert.doesNotMatch(sw, /deungbul-cache-v29/);
assert.doesNotMatch(sw, /deungbul-cache-v26/);
assert.doesNotMatch(sw, /deungbul-cache-v27/);
assert.doesNotMatch(sw, /deungbul-cache-v13/);
assert.match(sw, /\.\/navigator-verses\.json/);
assert.doesNotMatch(sw, /deungbul-cache-v11/);
assert.doesNotMatch(sw, /deungbul-cache-v12/);

console.log("verify-navigator-verses: ok", expected);
