import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as compare from "../js/compare.js";
import * as state from "../js/state.js";

// ---------- A small columnar fixture ----------

function cols(rows) {
  const keys = ["type", "region", "state", "size_band", "built_band", "basis", "year", "ratio", "per_unit"];
  const out = Object.fromEntries(keys.map((k) => [k, []]));
  for (const r of rows) {
    const full = { type: "multifamily", region: "South", state: "FL", size_band: "100 to 249", built_band: null, basis: "U", year: 2024, ratio: 0.4, per_unit: 5000, ...r };
    for (const k of keys) out[k].push(full[k]);
  }
  return out;
}

const repeat = (n, row) => Array.from({ length: n }, (_, i) => (typeof row === "function" ? row(i) : row));

// 40 multifamily rows in the South, 100 to 249 units, underwritten, 2023 to
// 2025. Ratios 0.20 to 0.59; per unit 2,500 to 4,450, one missing. Five are
// in Texas. Distractors differ by one filter each.
function paragraphFixture() {
  return cols([
    ...repeat(40, (k) => {
      const i = k + 20;
      return {
        state: i < 25 ? "TX" : "FL",
        year: 2023 + (k % 3),
        ratio: i / 100,
        per_unit: i === 59 ? null : 1500 + 50 * i,
      };
    }),
    ...repeat(10, { type: "office", size_band: "100,000 to 249,999" }),
    ...repeat(10, { basis: "A" }),
    ...repeat(10, { year: 2019 }),
    ...repeat(10, { size_band: "250 and over" }),
    ...repeat(10, { region: "West", state: "CA" }),
  ]);
}

const PAGE = { basis: "U", end: 2025, first: 2015, through: "December 8, 2026" };
const SUBJECT = { type: "multifamily", state: "TX", size: "150", revenue: "$1,000,000", expenses: "380,000" };

// ---------- validate ----------

test("compare rejects impossible inputs", () => {
  const bad = [
    { ...SUBJECT, revenue: "" },
    { ...SUBJECT, revenue: "0" },
    { ...SUBJECT, revenue: "-500000" },
    { ...SUBJECT, revenue: "lots" },
    { ...SUBJECT, expenses: "" },
    { ...SUBJECT, expenses: "-1" },
    { ...SUBJECT, expenses: "1,200,000" }, // ratio over 100%
    { ...SUBJECT, expenses: "12abc" },
    { ...SUBJECT, expenses: "0" }, // ratio of 0%
    { ...SUBJECT, expenses: "49,999" }, // ratio under 5%
    { ...SUBJECT, size: "0" },
    { ...SUBJECT, size: "-40" },
    { ...SUBJECT, size: "many" },
    { ...SUBJECT, size: "150.5" },
    { ...SUBJECT, state: "" },
    { ...SUBJECT, state: "PR" }, // no Census region
    { ...SUBJECT, type: "all" },
    { ...SUBJECT, type: "" },
  ];
  for (const input of bad) {
    const got = compare.validate(input);
    assert.equal(got.ok, false, JSON.stringify(input));
    assert.equal(typeof got.message, "string");
    assert.ok(got.message.length > 10, got.message);
    assert.ok(!/NaN|undefined/.test(got.message), got.message);
  }
});

test("compare reports the reason for each rejection", () => {
  assert.match(compare.validate({ ...SUBJECT, revenue: "" }).message, /revenue/i);
  assert.match(compare.validate({ ...SUBJECT, expenses: "1,200,000" }).message, /100%/);
  assert.match(compare.validate({ ...SUBJECT, state: "PR" }).message, /Census region/);
});

test("each rejection names the fields at fault, for aria-invalid and focus", () => {
  const cases = [
    [{ ...SUBJECT, type: "all" }, ["type"]],
    [{ ...SUBJECT, state: "" }, ["state"]],
    [{ ...SUBJECT, state: "PR" }, ["state"]],
    [{ ...SUBJECT, revenue: "lots" }, ["revenue"]],
    [{ ...SUBJECT, expenses: "-1" }, ["expenses"]],
    [{ ...SUBJECT, expenses: "1,200,000" }, ["revenue", "expenses"]],
    [{ ...SUBJECT, expenses: "40,000" }, ["revenue", "expenses"]],
    [{ ...SUBJECT, size: "150.5" }, ["size"]],
  ];
  for (const [input, fields] of cases) assert.deepEqual(compare.validate(input).fields, fields, JSON.stringify(input));
  assert.equal(compare.validate(SUBJECT).fields, undefined);
});

test("compare rejects a ratio under 5%, which the data drops as a reporting error", () => {
  const low = compare.validate({ ...SUBJECT, expenses: "40,000" });
  assert.equal(low.ok, false);
  assert.match(low.message, /under 5%/);
  assert.match(low.message, /reporting errors/);
  // The pipeline keeps 5% itself (it drops ratio < 0.05).
  assert.equal(compare.validate({ ...SUBJECT, expenses: "50,000" }).ok, true);
});

test("messages and the paragraph use curly apostrophes", () => {
  assert.equal(compare.validate({ ...SUBJECT, revenue: "" }).message, "Enter the subject’s annual revenue.");
  const text = compare.paragraph(compare.run(paragraphFixture(), SUBJECT, PAGE));
  assert.ok(!text.includes("'"), text);
});

test("compare accepts commas, a leading $ and a blank size", () => {
  const got = compare.validate({ ...SUBJECT, size: "" });
  assert.equal(got.ok, true);
  assert.equal(got.subject.revenue, 1_000_000);
  assert.equal(got.subject.expenses, 380_000);
  assert.equal(got.subject.size, null);
  assert.equal(got.subject.perUnit, null);
  assert.equal(got.subject.ratio, 0.38);
  const sized = compare.validate({ ...SUBJECT, size: "1,250" });
  assert.equal(sized.subject.size, 1250);
  assert.equal(sized.subject.perUnit, 304);
});

// ---------- size bands and regions match the pipeline ----------

test("size band edges and region map match pipeline config", () => {
  const py = readFileSync(new URL("../../pipeline/ed/config.py", import.meta.url), "utf8");
  const sizeBlock = py.slice(py.indexOf("SIZE_BANDS"), py.indexOf("PER_UNIT_BOUNDS"));
  const want = {};
  let key = null;
  for (const line of sizeBlock.split("\n")) {
    const k = /^\s+"(\w+)": \[/.exec(line);
    if (k) { key = k[1]; want[key] = []; continue; }
    const t = /\("([^"]+)", ([\d_]+), ([\d_]+|None)\)/.exec(line);
    if (t && key) want[key].push([t[1], Number(t[2].replace(/_/g, "")), t[3] === "None" ? null : Number(t[3].replace(/_/g, ""))]);
  }
  assert.deepEqual(compare.SIZE_EDGES, want);
  for (const [measure, bands] of Object.entries(want)) {
    assert.deepEqual(state.SIZE_BANDS[measure], bands.map((b) => b[0]));
  }

  const regionBlock = py.slice(py.indexOf("REGION_OF_STATE"), py.indexOf("MIN_LOANS"));
  const regions = {};
  for (const m of regionBlock.matchAll(/\[([^\]]+)\],\s*"(\w+)"/g)) {
    for (const code of m[1].match(/[A-Z]{2}/g)) regions[code] = m[2];
  }
  assert.deepEqual(compare.REGION_OF_STATE, regions);
  assert.equal(Object.keys(regions).length, 51);
});

test("size bands follow the pipeline's inclusive edges", () => {
  assert.equal(compare.bandOf("multifamily", 49), "under 50");
  assert.equal(compare.bandOf("multifamily", 50), "50 to 99");
  assert.equal(compare.bandOf("multifamily", 250), "250 and over");
  assert.equal(compare.bandOf("lodging", 199), "100 to 199");
  assert.equal(compare.bandOf("office", 25_000), "25,000 to 49,999");
  assert.equal(compare.bandOf("office", null), null);
});

// ---------- widen ----------

test("widen stops at first step with 30", () => {
  const data = paragraphFixture();
  const got = compare.widen(data, { type: "multifamily", state: "TX", size: 150, basis: "U", end: 2025, first: 2015 });
  assert.equal(got.n, 40);
  assert.deepEqual(got.filter, { type: "multifamily", region: "South", state: null, size_band: "100 to 249", basis: "U", years: [2023, 2025] });
  assert.deepEqual(got.steps, ["There were too few comparable properties in Texas, so the set was widened to the South."]);

  // Enough in the state: no widening at all.
  const many = cols(repeat(30, { state: "TX" }));
  const none = compare.widen(many, { type: "multifamily", state: "TX", size: 150, basis: "U", end: 2025, first: 2015 });
  assert.equal(none.n, 30);
  assert.deepEqual(none.steps, []);
  assert.equal(none.filter.state, "TX");
});

test("widen reports each step", () => {
  // 5 in Texas in the band, 20 in the South in the band, 28 in the South at
  // any size in 2023 to 2025, 34 in 2021 to 2025.
  const data = cols([
    ...repeat(5, { state: "TX" }),
    ...repeat(15, {}),
    ...repeat(8, { size_band: "under 50" }),
    ...repeat(6, { year: 2021, size_band: null }),
    ...repeat(9, { year: 2019 }),
  ]);
  const got = compare.widen(data, { type: "multifamily", state: "TX", size: 150, basis: "U", end: 2025, first: 2015 });
  assert.equal(got.n, 34);
  assert.deepEqual(got.filter.years, [2021, 2025]);
  assert.equal(got.filter.size_band, null);
  assert.deepEqual(got.steps, [
    "There were too few comparable properties in Texas, so the set was widened to the South.",
    "There were too few comparable properties with 100 to 249 units, so the set was widened to all sizes.",
    "There were too few comparable properties in 2023 to 2025, so the set was widened to 2021 to 2025.",
  ]);
});

test("widen skips steps that change nothing and keeps the data's first year", () => {
  const data = cols(repeat(12, { state: "TX", year: 2016, size_band: null }));
  // No size given: the set starts at all sizes. The five-year window would
  // start in 2013, so it starts at the data's first year, 2015.
  const got = compare.widen(data, { type: "multifamily", state: "TX", size: null, basis: "U", end: 2017, first: 2015 });
  assert.equal(got.n, 12);
  assert.deepEqual(got.filter.years, [2015, 2017]);
  assert.deepEqual(got.steps, ["There were too few comparable properties in Texas, so the set was widened to the South."]);
});

// ---------- run and paragraph ----------

test("paragraph matches template", () => {
  const result = compare.run(paragraphFixture(), SUBJECT, PAGE);
  assert.equal(result.ok, true);
  assert.equal(result.ratioPct, 48);
  assert.equal(result.perUnitN, 39);
  assert.equal(result.perUnitPct, 3);
  assert.equal(
    compare.paragraph(result),
    "The subject’s operating expense ratio of 38.0% falls at the 48th percentile of 40 securitized multifamily properties in the South with 100 to 249 units (underwritten basis, years 2023 to 2025, SEC filings through December 8, 2026). Its expenses of $2,533 per unit fall at the 3rd percentile of the 39 of these properties with a usable size. There were too few comparable properties in Texas, so the set was widened to the South.",
  );
  assert.equal(
    compare.setLine(result),
    "Comparison set: 40 multifamily properties in the South with 100 to 249 units, underwritten basis, 2023 to 2025.",
  );
  assert.equal(compare.setScope(result), "Multifamily, South, 100 to 249 units, underwritten basis, 2023 to 2025");
});

test("paragraph with no size compares the ratio only", () => {
  const result = compare.run(paragraphFixture(), { ...SUBJECT, size: "" }, PAGE);
  // No size: the set starts at all sizes, so the 250-and-over rows join it.
  assert.equal(result.n, 50);
  assert.equal(
    compare.paragraph(result),
    "The subject’s operating expense ratio of 38.0% falls at the 38th percentile of 50 securitized multifamily properties in the South (underwritten basis, years 2023 to 2025, SEC filings through December 8, 2026). There were too few comparable properties in Texas, so the set was widened to the South.",
  );
});

test("paragraph says plainly when the set stays too small", () => {
  const data = cols(repeat(12, { state: "TX", year: 2024 }));
  const result = compare.run(data, SUBJECT, PAGE);
  assert.equal(result.ok, true);
  assert.equal(result.enough, false);
  assert.equal(result.n, 12);
  assert.equal(result.ratioPct, undefined);
  assert.equal(
    compare.paragraph(result),
    "There are too few comparable securitized properties to place the subject. The widest set tried has 12 multifamily properties in the South (underwritten basis, years 2021 to 2025, SEC filings through December 8, 2026). A percentile needs at least 30.",
  );
});

test("a subject above or below every comparable property says so in words", () => {
  const data = paragraphFixture();
  // Ratios run 0.20 to 0.59 and per unit $2,500 to $4,450.
  const high = compare.run(data, { ...SUBJECT, expenses: "700,000" }, PAGE);
  assert.equal(high.ratioPct, 100);
  assert.equal(high.ratioPlace, "above");
  assert.equal(high.perUnitPlace, "above");
  assert.equal(
    compare.paragraph(high),
    "The subject’s operating expense ratio of 70.0% falls above every comparable property among 40 securitized multifamily properties in the South with 100 to 249 units (underwritten basis, years 2023 to 2025, SEC filings through December 8, 2026). Its expenses of $4,667 per unit fall above every comparable property among the 39 of these properties with a usable size. There were too few comparable properties in Texas, so the set was widened to the South.",
  );
  const low = compare.run(data, { ...SUBJECT, expenses: "100,000" }, PAGE);
  assert.equal(low.ratioPct, 0);
  assert.equal(low.ratioPlace, "below");
  assert.match(compare.paragraph(low), /ratio of 10\.0% falls below every comparable property among 40 /);
  assert.match(compare.paragraph(low), /Its expenses of \$667 per unit fall below every comparable property among the 39 /);
  // Every property has a usable size: the short form.
  const full = cols(repeat(40, (i) => ({ ratio: 0.2 + i / 100, per_unit: 3000 + i })));
  const top = compare.run(full, { ...SUBJECT, state: "FL", expenses: "900,000" }, PAGE);
  assert.match(compare.paragraph(top), /Its expenses of \$6,000 per unit fall above every comparable property\./);
});

test("percentiles short of a true extreme stay between 1st and 99th", () => {
  const data = paragraphFixture();
  // Tied with the highest ratio, 59%: at or below all 40, but not above them.
  const tied = compare.run(data, { ...SUBJECT, expenses: "590,000" }, PAGE);
  assert.equal(tied.ratioPct, 99);
  assert.equal(tied.ratioPlace, null);
  assert.match(compare.paragraph(tied), /falls at the 99th percentile of 40 /);
  // Tied with the lowest of 301: 1 of 301 rounds to 0, shown as the 1st.
  const many = cols([{ state: "FL", ratio: 0.2 }, ...repeat(300, { state: "FL", ratio: 0.5 })]);
  const bottom = compare.run(many, { ...SUBJECT, state: "FL", size: "", expenses: "200,000" }, PAGE);
  assert.equal(bottom.ratioPct, 1);
  assert.equal(bottom.ratioPlace, null);
  assert.equal(compare.placeWords(bottom.ratioPct, bottom.ratioPlace), "at the 1st percentile");
  assert.equal(compare.placeWords(100, "above"), "above every comparable property");
  assert.equal(compare.placeWords(0, "below"), "below every comparable property");
});

test("run returns the validation message and no paragraph for bad input", () => {
  const result = compare.run(paragraphFixture(), { ...SUBJECT, revenue: "0" }, PAGE);
  assert.equal(result.ok, false);
  assert.equal(compare.paragraph(result), "");
});

test("inputs never touch storage", () => {
  const touched = [];
  const trap = (name) => new Proxy({}, {
    get(_, prop) { touched.push(`${name}.${String(prop)}`); throw new Error(`${name} touched`); },
    set(_, prop) { touched.push(`${name}.${String(prop)}`); throw new Error(`${name} touched`); },
  });
  const saved = {};
  for (const name of ["localStorage", "sessionStorage", "document", "location", "history"]) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
  }
  try {
    globalThis.localStorage = trap("localStorage");
    globalThis.sessionStorage = trap("sessionStorage");
    globalThis.location = trap("location");
    globalThis.history = trap("history");
    const doc = {};
    Object.defineProperty(doc, "cookie", {
      get() { touched.push("document.cookie"); throw new Error("cookie read"); },
      set() { touched.push("document.cookie"); throw new Error("cookie written"); },
    });
    globalThis.document = doc;
    const data = paragraphFixture();
    compare.validate(SUBJECT);
    const result = compare.run(data, SUBJECT, PAGE);
    compare.paragraph(result);
    compare.setLine(result);
    compare.run(data, { ...SUBJECT, revenue: "" }, PAGE);
  } finally {
    for (const [name, desc] of Object.entries(saved)) {
      if (desc) Object.defineProperty(globalThis, name, desc);
      else delete globalThis[name];
    }
  }
  assert.deepEqual(touched, []);
});

// ---------- The panel ----------

function fakeEl() {
  const handlers = {};
  return {
    value: "", textContent: "", hidden: false, children: [],
    classList: { toggle() {} },
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    fire(type) { for (const fn of handlers[type] || []) fn({ preventDefault() {} }); },
    replaceChildren(...nodes) { this.children = nodes; },
    focus() {},
  };
}

test("Clear resets the panel type to the page's current type", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = { createElement: () => ({ value: "", textContent: "" }) };
  try {
    const els = Object.fromEntries(
      ["root", "form", "type", "state", "size", "sizeLabel", "revenue", "expenses", "clear", "message", "result", "setLine", "paragraph", "copy", "copyStatus"]
        .map((k) => [k, fakeEl()]),
    );
    // A browser form reset puts each select on its first option and empties text.
    els.form.reset = () => {
      els.type.value = els.type.children[0].value;
      els.state.value = "";
      for (const k of ["size", "revenue", "expenses"]) els[k].value = "";
    };
    let page = "lodging";
    const panel = compare.mountPanel(els, { pageType: () => page, onChange() {} });
    assert.equal(els.type.value, "lodging");
    assert.equal(els.sizeLabel.textContent, "Size, rooms");
    els.type.value = "multifamily";
    els.form.fire("submit");
    assert.equal(panel.input().type, "multifamily");
    page = "office";
    els.clear.fire("click");
    assert.equal(els.type.value, "office");
    assert.equal(els.sizeLabel.textContent, "Size, sq ft");
    assert.equal(panel.input(), null);
    // The page's "all" is not a subject type: fall back to multifamily.
    page = "all";
    els.clear.fire("click");
    assert.equal(els.type.value, "multifamily");
  } finally {
    if (saved) Object.defineProperty(globalThis, "document", saved);
    else delete globalThis.document;
  }
});

// ---------- Source checks: nothing sends or keeps the subject ----------

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const FORBIDDEN = /localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/;

test("compare.js and expenses.js hold no storage, cookie or network calls", () => {
  for (const path of ["../js/compare.js", "../js/expenses.js"]) {
    const text = source(path);
    assert.ok(!FORBIDDEN.test(text), `${path}: ${text.match(FORBIDDEN)}`);
  }
  // compare.js never touches the URL or history at all.
  assert.ok(!/\bhistory\.|\blocation\b|pushState|replaceState/.test(source("../js/compare.js")));
});

test("the page URL and title are written from the page filters only", () => {
  const text = source("../js/expenses.js");
  const SUBJECT_WORDS = /panel|cmp|subject|revenue|expenses\b|result/;
  const calls = text.split("\n").filter((line) => /pushState|replaceState/.test(line));
  assert.equal(calls.length, 2, calls.join("\n"));
  for (const line of calls) {
    assert.match(line, /history\.(pushState|replaceState)\(null, "", (next|state\.writeExpenses\(\{ \.\.\.app\.sel, v: app\.v \}\))\);/, line);
  }
  const nextLine = text.split("\n").find((line) => /const next =/.test(line));
  assert.equal(nextLine.trim(), "const next = state.writeExpenses({ ...app.sel, v: app.v });");
  // app.sel is never filled from the panel.
  for (const line of text.split("\n").filter((l) => /app\.sel(\.\w+)?\s*=[^=]/.test(l))) {
    assert.ok(!SUBJECT_WORDS.test(line), line);
  }
  const title = text.split("\n").find((line) => /document\.title =/.test(line));
  assert.equal(title.trim(), "document.title = `Effective Date: operating expenses, ${scopeText(sel)}`;");
  // writeExpenses drops anything that is not a page filter.
  const url = state.writeExpenses({
    type: "office", region: "south", state: null, size: null, basis: "U", end: 2025, v: "2026-12",
    revenue: 1_000_000, expenses: 400_000, subject: { state: "TX" },
  });
  assert.ok(!/revenue|expenses|subject|TX|1000000/.test(url), url);
});
