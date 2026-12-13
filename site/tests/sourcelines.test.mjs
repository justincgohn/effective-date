// The source-line rule: every exhibit that shows a number has a source line
// beneath it, and the page script fills that line. The rendered check, under
// several filter states, runs in the dev-browser (see the Task 14 report).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as cite from "../js/cite.js";

const SITE = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, SITE), "utf8");

// Exhibits that show no data: the citation box and the caveats list.
const NO_DATA = ["cite-box", "caveats"];

// Each exhibit block on a page: its classes, its body and its source-line ids.
function exhibits(html) {
  const found = [];
  const re = /<(section|aside)\b([^>]*)>([\s\S]*?)<\/\1>/g;
  for (const [, , attrs, body] of html.matchAll(re)) {
    const cls = (attrs.match(/class="([^"]*)"/) || [, ""])[1].split(/\s+/);
    if (!cls.includes("exhibit")) continue;
    const id = (attrs.match(/aria-labelledby="([^"]*)"/) || [, "?"])[1];
    const sources = [...body.matchAll(/<p class="source-line" id="([^"]+)"/g)].map((m) => m[1]);
    found.push({ id, cls, body, sources });
  }
  return found;
}

const PAGES = [
  { page: "index.html", script: "js/conditions.js" },
  { page: "expenses.html", script: "js/expenses.js" },
];

for (const { page, script } of PAGES) {
  test(`${page}: every data exhibit has a source line`, () => {
    const list = exhibits(read(page));
    assert.ok(list.length >= 5, `found only ${list.length} exhibits`);
    for (const ex of list) {
      if (NO_DATA.some((c) => ex.cls.includes(c))) continue;
      assert.equal(ex.sources.length, 1, `${page} exhibit ${ex.id} has ${ex.sources.length} source lines`);
    }
  });

  test(`${page}: the page script fills every source line`, () => {
    const js = read(script);
    for (const ex of exhibits(read(page))) {
      for (const id of ex.sources) {
        assert.ok(js.includes(`"${id}"`), `${script} never names ${id}`);
      }
    }
  });

  test(`${page}: the no-data exhibits hold no chart, table or figure`, () => {
    for (const ex of exhibits(read(page))) {
      if (!NO_DATA.some((c) => ex.cls.includes(c))) continue;
      assert.doesNotMatch(ex.body, /chart-box|<table|<dl/, `${page} exhibit ${ex.id}`);
    }
  });
}

test("methodology.html has no unsourced exhibit", () => {
  for (const ex of exhibits(read("methodology.html"))) {
    assert.equal(ex.sources.length, 1, `methodology exhibit ${ex.id}`);
  }
});

// The current data version, from the pointer the site itself reads, so this
// test follows each monthly version.
const { version } = JSON.parse(read("data/latest.json"));
const manifest = JSON.parse(read(`data/v/${version}/manifest.json`));
const FORM = /^Source: [^,]+(, .+)?\. Data through (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\.$/;

test("market source lines follow the Source, series, Data through form", () => {
  const keys = ["h15", "effr", "sofr", "sec", "sloos", "chgdel", "ppi"];
  const lines = cite.sourceLines(manifest, keys);
  assert.ok(lines.length >= 6, `only ${lines.length} lines`);
  for (const line of lines) assert.match(line, FORM);
});

test("the expense source line follows the same form", () => {
  assert.match(cite.expenseSource(manifest), FORM);
});

test("the manifest read here is the current version's", () => {
  assert.equal(manifest.version, version);
  assert.ok(manifest.versions.includes(version));
});

test("the SEC line reads the same on both pages", () => {
  const market = cite.sourceLines(manifest, ["sec"])[0];
  const expense = cite.expenseSource(manifest);
  assert.equal(expense.replace(", author's calculations.", "."), market);
  assert.equal(cite.expenseSource({}), "Source: U.S. Securities and Exchange Commission, EDGAR Form ABS-EE, Exhibit 102 (CMBS asset data), author's calculations.");
});
