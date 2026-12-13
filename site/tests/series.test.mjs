import { test } from "node:test";
import assert from "node:assert/strict";
import * as series from "../js/series.js";

const daily = {
  dates: ["2018-04-02", "2018-04-03", "2018-04-05", "2018-04-06", "2018-04-09"],
  values: [1.8, 1.83, null, 1.75, 1.76],
};

const quarterly = {
  dates: ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30"],
  values: [-4, 6, 9.5, 2, 3.1, 8.8],
};

test("valueOn returns null before series start", () => {
  assert.equal(series.valueOn(daily, "2018-03-30"), null);
  assert.equal(series.valueOn(daily, "2017-06-30"), null);
  assert.equal(series.valueOn({ dates: [], values: [] }, "2020-01-31"), null);
  assert.equal(series.valueOn(null, "2020-01-31"), null);
});

test("valueOn takes prior value on weekend", () => {
  // 2018-04-07 and 08 are a Saturday and Sunday.
  assert.equal(series.valueOn(daily, "2018-04-08"), 1.75);
  // A blank day takes the prior published value.
  assert.equal(series.valueOn(daily, "2018-04-05"), 1.83);
  assert.equal(series.valueOn(daily, "2018-04-09"), 1.76);
});

test("dateOn gives the date of the value used", () => {
  assert.equal(series.dateOn(daily, "2018-04-08"), "2018-04-06");
  assert.equal(series.dateOn(daily, "2018-03-01"), null);
});

test("change compares with the value months earlier", () => {
  const s = { dates: ["2025-11-28", "2026-11-30"], values: [4.49, 4.31] };
  assert.ok(Math.abs(series.change(s, "2026-11-30", 12) - -0.18) < 1e-9);
  assert.equal(series.change(s, "2025-11-30", 12), null);
});

test("shiftMonths clamps to the month end", () => {
  assert.equal(series.shiftMonths("2024-02-29", -12), "2023-02-28");
  assert.equal(series.shiftMonths("2026-11-30", -24), "2024-11-30");
  assert.equal(series.shiftMonths("2026-03-31", -1), "2026-02-28");
});

test("streakAtStart flags a run that reaches the first observation", () => {
  const s = { dates: ["2013-10-31", "2014-01-31", "2014-04-30"], values: [1, 2, 3] };
  assert.equal(series.streak(s, "2014-04-30", (v) => v > 0), 3);
  assert.equal(series.streakAtStart(s, "2014-04-30", 3), true);
  assert.equal(series.streakAtStart(s, "2014-04-30", 2), false);
  assert.equal(series.streakAtStart(s, "2014-04-30", 0), false);
});

test("streak counts consecutive quarters", () => {
  assert.equal(series.streak(quarterly, "2026-06-30", (v) => v > 0), 5);
  assert.equal(series.streak(quarterly, "2026-07-15", (v) => v > 0), 5);
  assert.equal(series.streak(quarterly, "2025-12-31", (v) => v > 0), 3);
  assert.equal(series.streak(quarterly, "2025-03-31", (v) => v > 0), 0);
  assert.equal(series.streak(quarterly, "2024-12-31", (v) => v > 0), 0);
});

test("monthEndIso gives the ISO last day", () => {
  assert.equal(series.monthEndIso("2024-02"), "2024-02-29");
  assert.equal(series.monthEndIso("2026-11"), "2026-11-30");
});

test("change anchors a year back from the value's own date", () => {
  const q = { dates: ["2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"], values: [1.58, 1.55, 1.5, 1.52, 1.48] };
  // On November 30 the latest value is September 30, so compare with the prior September 30.
  assert.ok(Math.abs(series.change(q, "2026-11-30", 12) - -0.1) < 1e-9);
  const m = { dates: ["2025-10-01", "2025-11-01", "2026-10-01"], values: [100, 101, 110] };
  assert.ok(Math.abs(series.ratioChange(m, "2026-11-30", 12) - 0.1) < 1e-9);
});
