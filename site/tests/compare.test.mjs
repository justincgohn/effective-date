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
    "The subject's operating expense ratio of 38.0% falls at the 48th percentile of 40 securitized multifamily properties in the South with 100 to 249 units (underwritten basis, years 2023 to 2025, SEC filings through December 8, 2026). Its expenses of $2,533 per unit fall at the 3rd percentile of the 39 of these properties with a usable size. There were too few comparable properties in Texas, so the set was widened to the South.",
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
    "The subject's operating expense ratio of 38.0% falls at the 38th percentile of 50 securitized multifamily properties in the South (underwritten basis, years 2023 to 2025, SEC filings through December 8, 2026). There were too few comparable properties in Texas, so the set was widened to the South.",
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
