import { test } from "node:test";
import assert from "node:assert/strict";
import * as format from "../js/format.js";

test("pct takes a fraction", () => {
  assert.equal(format.pct(0.0431), "4.31%");
  assert.equal(format.pct(0.38, 1), "38.0%");
  assert.equal(format.pct(0.534, 0), "53%");
});

test("bp takes percentage points", () => {
  assert.equal(format.bp(2.61), "261 bp");
  assert.equal(format.bp(-0.18), "-18 bp");
});

test("monthEnd gives the last day of the month", () => {
  assert.equal(format.monthEnd("2024-02"), "February 29, 2024");
  assert.equal(format.monthEnd("2026-11"), "November 30, 2026");
  assert.equal(format.monthEnd("2023-02"), "February 28, 2023");
  assert.equal(format.monthEnd("2016-12"), "December 31, 2016");
});

test("ordinal suffixes", () => {
  assert.equal(format.ordinal(11), "11th");
  assert.equal(format.ordinal(22), "22nd");
  assert.equal(format.ordinal(34), "34th");
  assert.equal(format.ordinal(1), "1st");
  assert.equal(format.ordinal(3), "3rd");
  assert.equal(format.ordinal(12), "12th");
  assert.equal(format.ordinal(13), "13th");
  assert.equal(format.ordinal(101), "101st");
  assert.equal(format.ordinal(111), "111th");
});

test("money rounds to whole dollars with commas", () => {
  assert.equal(format.money(5840), "$5,840");
  assert.equal(format.money(1234567.6), "$1,234,568");
  assert.equal(format.money(7.25), "$7");
});

test("money takes optional cents for per square foot figures", () => {
  assert.equal(format.money(7.254, 2), "$7.25");
  assert.equal(format.money(12, 2), "$12.00");
});

test("values that round to zero carry no minus sign", () => {
  assert.equal(format.pct(-0.00001), "0.00%");
  assert.equal(format.bp(-0.001), "0 bp");
});

test("monthEnd rejects a malformed month", () => {
  assert.throws(() => format.monthEnd("2026-13"), RangeError);
  assert.throws(() => format.monthEnd("Nov 2026"), RangeError);
});
