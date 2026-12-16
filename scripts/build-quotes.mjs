/**
 * Regenerate quotes-data.js from data/spiritual-quotes-100.json.
 * The JSON file is the source of truth. Quote wording is copied unchanged.
 *
 * Run: node scripts/build-quotes.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const jsonPath = path.join(root, "data", "spiritual-quotes-100.json");
export const jsPath = path.join(root, "quotes-data.js");

export function projectQuotes(entries) {
  return entries.map((q) => ({
    theme: q.theme,
    a: q.a,
    t: q.t,
    source: q.source
  }));
}

export function renderQuotesModule(entries) {
  const body = JSON.stringify(projectQuotes(entries), null, 2);
  return `/* Generated from data/spiritual-quotes-100.json by scripts/build-quotes.mjs.
   Edit the JSON, then run: node scripts/build-quotes.mjs
   Do not change quote wording in this file. */
const SPIRITUAL_QUOTES = ${body};
`;
}

function isMain() {
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  return invoked === fileURLToPath(import.meta.url);
}

if (isMain()) {
  const entries = JSON.parse(readFileSync(jsonPath, "utf8"));
  if (!Array.isArray(entries)) {
    console.error("build-quotes: JSON root must be an array");
    process.exit(1);
  }
  const out = renderQuotesModule(entries);
  writeFileSync(jsPath, out);
  console.log(`build-quotes: ${entries.length} quotes -> ${jsPath}`);
}
