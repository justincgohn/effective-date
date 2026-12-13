import { test } from "node:test";
import assert from "node:assert/strict";
import * as rules from "../js/rules.js";
import * as cite from "../js/cite.js";

function ctx(overrides = {}) {
  return {
    asOf: "2026-11-30",
    type: "office",
    ust10: { value: 4.31, change12: -0.18 },
    target: { lower: 4.0, upper: 4.25 },
    sofr: 4.15,
    loans: { n: 15, thin: false, rate_w: 6.92, spread_w_bp: 261 },
    sloos: { kind: "nonresidential", value: 8.8, streak: 3 },
    delinquency: { value: 1.48, change12: -0.04, date: "2026-09-30" },
    ...overrides,
  };
}

const text = (c) => rules.summary(c).join(" ");

test("summary matches the spec shape", () => {
  const s = rules.summary(ctx());
  assert.equal(s[0], "On November 30, 2026, the 10-year Treasury stood at 4.31%, down 18 basis points from a year earlier.");
  assert.ok(s.includes(
    "New securitized office loans in the three months ending November 30, 2026 carried an average note rate of 6.92%, a spread of 261 basis points over the matching Treasury.",
  ));
  assert.ok(s.includes(
    "Banks reported tightening standards on nonresidential loans for the third straight quarter, a net 8.8% of respondents.",
  ));
  assert.ok(s.length >= 3 && s.length <= 5);
});

test("summary says unchanged under 5 bp", () => {
  // Direction is judged on the rounded basis points the table shows.
  const s = rules.summary(ctx({ ust10: { value: 4.31, change12: 0.044 } }));
  assert.equal(s[0], "On November 30, 2026, the 10-year Treasury stood at 4.31%, unchanged from a year earlier.");
  const t = rules.summary(ctx({ ust10: { value: 4.31, change12: 0.05 } }));
  assert.match(t[0], /up 5 basis points/);
});

test("summary uses sharply at 100 bp", () => {
  const s = rules.summary(ctx({ ust10: { value: 4.31, change12: 1.0 } }));
  assert.match(s[0], /up sharply from a year earlier, by 100 basis points/);
  const t = rules.summary(ctx({ ust10: { value: 4.31, change12: 0.99 } }));
  assert.doesNotMatch(t[0], /sharply/);
  const u = rules.summary(ctx({ ust10: { value: 4.31, change12: -1.25 } }));
  assert.match(u[0], /down sharply from a year earlier, by 125 basis points/);
});

test("summary skips loan sentence when thin", () => {
  const thin = text(ctx({ loans: { n: 0, thin: true, rate_w: null, spread_w_bp: null } }));
  assert.doesNotMatch(thin, /securitized/);
  assert.doesNotMatch(thin, /NaN|undefined|null/);
  const six = text(ctx({ loans: { n: 6, thin: true, rate_w: 4.06, spread_w_bp: 305 } }));
  assert.doesNotMatch(six, /securitized/);
});

test("summary omits SOFR before 2018-04", () => {
  const before = text(ctx({ asOf: "2017-06-30", sofr: 1.1 }));
  assert.doesNotMatch(before, /SOFR/);
  const after = text(ctx({ asOf: "2018-04-30", sofr: 1.7 }));
  assert.match(after, /SOFR/);
  const missing = text(ctx({ asOf: "2019-04-30", sofr: null }));
  assert.doesNotMatch(missing, /SOFR/);
});

test("summary never prints NaN, null or undefined when everything is missing", () => {
  const s = rules.summary({ asOf: "2016-12-31", type: "lodging" });
  assert.doesNotMatch(s.join(" "), /NaN|undefined|null/);
});

test("streak words and short streaks", () => {
  assert.match(text(ctx({ sloos: { kind: "multifamily", value: -5.7, streak: 4 } })),
    /Banks reported easing standards on multifamily loans for the fourth straight quarter, a net 5.7% of respondents\./);
  assert.match(text(ctx({ sloos: { kind: "nonresidential", value: 8.8, streak: 1 } })),
    /A net 8.8% of banks reported tightening standards on nonresidential loans\./);
  assert.match(text(ctx({ sloos: { kind: "nonresidential", value: 8.8, streak: 14 } })),
    /for the 14th straight quarter/);
  assert.match(text(ctx({ sloos: { kind: "nonresidential", value: 8.8, streak: 4, streakAtStart: true } })),
    /Banks reported tightening standards on nonresidential loans for at least the fourth straight quarter, a net 8.8% of respondents\./);
});

test("events are dated and sourced", () => {
  assert.ok(rules.EVENTS.length >= 4 && rules.EVENTS.length <= 6);
  for (const e of rules.EVENTS) {
    assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(e.source, /^https:\/\//);
  }
});

test("cite line carries version", () => {
  assert.equal(
    cite.line({ date: "2026-11", type: "office", v: "2026-12" }),
    "Effective Date, Market conditions for Office as of November 30, 2026, data version 2026-12. Justin C Gohn CRE MAI. https://justincgohn.github.io/effective-date/?date=2026-11&type=office&v=2026-12",
  );
});

test("source line follows the global format", () => {
  const manifest = {
    data_through: { h15: "2026-11-28" },
    sources: { h15: { publisher: "Board of Governors of the Federal Reserve System", series: "H.15 Selected Interest Rates" } },
  };
  assert.deepEqual(cite.sourceLines(manifest, ["h15"]), [
    "Source: Board of Governors of the Federal Reserve System, H.15 Selected Interest Rates. Data through November 28, 2026.",
  ]);
});

test("source lines list the EFFR release once", () => {
  const url = "https://www.newyorkfed.org/markets/reference-rates/effr";
  const manifest = {
    data_through: { target: "2026-12-10" },
    sources: {
      effr: { publisher: "Federal Reserve Bank of New York", series: "Effective Federal Funds Rate", url },
      target: { publisher: "Federal Reserve Bank of New York", series: "Effective Federal Funds Rate (target range fields)", url },
    },
  };
  const lines = cite.sourceLines(manifest, ["target", "effr"]);
  assert.equal(lines.length, 1);
  assert.equal(cite.sourceLines(manifest, ["effr", "target"]).length, 1);
});

test("asOf is the date of the 10-year value, not the month end", async () => {
  const { readFile } = await import("node:fs/promises");
  const base = new URL("../data/v/2026-12/", import.meta.url);
  const load = async (n) => JSON.parse(await readFile(new URL(`${n}.json`, base), "utf8"));
  const data = {};
  for (const n of ["manifest", "rates", "target", "sloos", "chgdel", "ppi", "loans"]) data[n] = await load(n);
  // May 31, 2025 was a Saturday; the last 10-year value is Friday, May 30.
  const c = rules.context(data, { date: "2025-05", type: "office" });
  assert.equal(c.asOf, "2025-05-30");
  assert.match(rules.summary(c)[0], /^On May 30, 2025,/);
  // A month still under way names the last day with a value.
  const dec = rules.context(data, { date: "2026-12", type: "office" });
  assert.equal(dec.asOf, data.manifest.data_through.h15);
});

test("context and summary over the real data never print NaN, null or undefined", async () => {
  const { readFile } = await import("node:fs/promises");
  const base = new URL("../data/v/2026-12/", import.meta.url);
  const load = async (n) => JSON.parse(await readFile(new URL(`${n}.json`, base), "utf8"));
  const data = {};
  for (const n of ["manifest", "rates", "target", "sloos", "chgdel", "ppi", "loans"]) data[n] = await load(n);
  const { TYPES } = await import("../js/state.js");
  for (const month of data.loans.months) {
    for (const { slug } of TYPES) {
      const c = rules.context(data, { date: month, type: slug });
      const s = rules.summary(c);
      assert.ok(s.length >= 3 && s.length <= 5, `${month} ${slug}: ${s.length} sentences`);
      assert.doesNotMatch(s.join(" "), /NaN|undefined|null|Infinity/, `${month} ${slug}`);
      if (month < "2018-04") assert.doesNotMatch(s.join(" "), /SOFR/);
    }
  }
  const empty = rules.context(data, { date: "2020-07", type: "lodging" });
  assert.equal(empty.loans.n, 0);
  assert.equal(empty.loans.thin, true);
  assert.doesNotMatch(rules.summary(empty).join(" "), /securitized/);
});
