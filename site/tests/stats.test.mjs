import { test } from "node:test";
import assert from "node:assert/strict";
import * as stats from "../js/stats.js";

const cols = {
  type: ["office", "office", "retail", "office", "office", "multifamily"],
  region: ["South", "South", "South", "West", null, "South"],
  state: ["TX", "FL", "TX", "CA", null, "TX"],
  size_band: ["under 25,000", "250,000 and over", "under 25,000", "under 25,000", null, "under 50"],
  basis: ["U", "U", "A", "U", "U", "U"],
  year: [2022, 2023, 2024, 2025, 2026, 2024],
  ratio: [0.3, 0.4, 0.5, 0.35, 0.45, 0.41],
  per_unit: [9, 12, 6, null, 8, 5800],
};

test("quantiles match numpy type 7 on [1..10]", () => {
  const values = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  assert.deepEqual(stats.quantiles(values, [0.25, 0.5, 0.75]), [3.25, 5.5, 7.75]);
});

test("quantiles of nothing are null and skip missing values", () => {
  assert.deepEqual(stats.quantiles([], [0.5]), [null]);
  assert.deepEqual(stats.quantiles([null, 4, undefined, 2], [0.5]), [3]);
});

test("percentileRank of median is 50", () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(stats.percentileRank(values, 5.5), 50);
  assert.equal(stats.percentileRank(values, 10), 100);
  assert.equal(stats.percentileRank(values, 0), 0);
});

test("filter by years is inclusive", () => {
  const got = stats.filter(cols, { type: "office", years: [2023, 2025] });
  assert.ok(got instanceof Int32Array);
  assert.deepEqual([...got], [1, 3]);
});

test("filter skips fields set to all or left out, and matches each given field", () => {
  assert.deepEqual([...stats.filter(cols, { years: [2015, 2026] })], [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([...stats.filter(cols, { type: "all", region: "South", years: [2015, 2026] })], [0, 1, 2, 5]);
  assert.deepEqual([...stats.filter(cols, { type: "office", state: "TX", years: [2015, 2026] })], [0]);
  assert.deepEqual([...stats.filter(cols, { size_band: "under 25,000", basis: "U", years: [2015, 2026] })], [0, 3]);
});

test("pick returns the finite values of a column at the given rows", () => {
  const rows = stats.filter(cols, { type: "office", years: [2015, 2026] });
  assert.deepEqual(stats.pick(cols.per_unit, rows), [9, 12, 8]);
});

test("cell under 30 is hidden", () => {
  assert.equal(stats.visibleCell(29), false);
  assert.equal(stats.visibleCell(30), true);
  assert.equal(stats.visibleCell(0), false);
});

test("countBy counts rows by a column and skips null", () => {
  const rows = stats.filter(cols, { years: [2015, 2026] });
  assert.deepEqual(stats.countBy(cols.state, rows), new Map([["TX", 3], ["FL", 1], ["CA", 1]]));
});

test("filter keeps each property's latest statement in the window", () => {
  const c = {
    type: ["office", "office", "office", "office", "office"],
    region: ["South", "South", "South", "South", "South"],
    state: ["TX", "TX", "TX", "TX", "TX"],
    size_band: [null, null, null, null, null],
    basis: ["A", "A", "A", "A", "U"],
    year: [2021, 2022, 2023, 2022, 2022],
    ratio: [0.3, 0.4, 0.5, 0.6, 0.7],
    per_unit: [null, null, null, null, null],
    prop: [7, 7, 7, 8, null],
  };
  assert.deepEqual([...stats.filter(c, {})], [2, 3, 4]);
  // The window decides which year is latest.
  assert.deepEqual([...stats.filter(c, { years: [2021, 2022] })], [1, 3, 4]);
  assert.deepEqual([...stats.filter(c, { basis: "A", years: [2021, 2021] })], [0]);
});
