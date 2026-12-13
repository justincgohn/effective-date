import { test } from "node:test";
import assert from "node:assert/strict";
import * as state from "../js/state.js";

const VERSIONS = ["2026-12", "2026-11"];
const RANGE = { earliest: "2016-12", latest: "2026-12" };

test("state.read reads date, type and version", () => {
  const got = state.read("?date=2026-11&type=office&v=2026-12", VERSIONS, RANGE);
  assert.deepEqual(got, { date: "2026-11", type: "office", v: "2026-12", note: null });
});

test("state.read defaults to the latest month, all types, latest version", () => {
  const got = state.read("", VERSIONS, RANGE);
  assert.deepEqual(got, { date: "2026-12", type: "all", v: "2026-12", note: null });
});

test("state.read defaults to the latest complete month when given one", () => {
  const range = { ...RANGE, default: state.completeMonth("2026-12-13") };
  assert.equal(range.default, "2026-11");
  assert.equal(state.read("", VERSIONS, range).date, "2026-11");
  // December stays selectable.
  assert.equal(state.read("?date=2026-12", VERSIONS, range).date, "2026-12");
  // A bad date falls back to the complete month too.
  assert.equal(state.read("?date=2031-01", VERSIONS, range).date, "2026-11");
});

test("completeMonth is the month before the generated month", () => {
  assert.equal(state.completeMonth("2026-12-13"), "2026-11");
  assert.equal(state.completeMonth("2027-01-02"), "2026-12");
  assert.equal(state.completeMonth(null), null);
});

test("state.read falls back on a bad date or type with a note", () => {
  const got = state.read("?date=2031-01&type=castle", VERSIONS, RANGE);
  assert.equal(got.date, "2026-12");
  assert.equal(got.type, "all");
  assert.match(got.note, /Date 2031-01 is outside the data/);
  assert.match(got.note, /Property type castle not found/);
});

test("resolveVersion falls back with note", () => {
  assert.deepEqual(state.resolveVersion("2019-01", VERSIONS), {
    v: "2026-12",
    note: "Version 2019-01 not found. Showing the latest data.",
  });
  assert.deepEqual(state.resolveVersion(null, VERSIONS), { v: "2026-12", note: null });
  assert.deepEqual(state.resolveVersion("2026-12", VERSIONS), { v: "2026-12", note: null });
});

test("resolveVersion notes a newer version", () => {
  const got = state.resolveVersion("2026-11", VERSIONS);
  assert.equal(got.v, "2026-11");
  assert.equal(got.note, "This link shows data version 2026-11. A newer version, 2026-12, is available.");
});

test("state.write puts date, type and version in the query", () => {
  assert.equal(state.write({ date: "2026-11", type: "office", v: "2026-12" }), "?date=2026-11&type=office&v=2026-12");
});

// ---------- Expense page filters ----------

const YEARS = { years: [2015, 2026], defaultEnd: 2025 };

test("latestFullYear is the year before the generated year, capped at the data", () => {
  assert.equal(state.latestFullYear("2026-12-13", [2015, 2026]), 2025);
  assert.equal(state.latestFullYear("2027-03-01", [2015, 2026]), 2026);
  assert.equal(state.latestFullYear(null, [2015, 2026]), 2026);
});

test("readExpenses defaults to all types nationwide, underwritten, latest full three years", () => {
  assert.deepEqual(state.readExpenses("", VERSIONS, YEARS), {
    type: "all", region: "all", state: null, size: null, basis: "U", end: 2025, v: "2026-12", note: null,
  });
});

test("readExpenses reads every filter and writeExpenses round-trips them", () => {
  const sel = { type: "multifamily", region: "south", state: "TX", size: "100 to 249", basis: "A", end: 2024, v: "2026-12" };
  const search = state.writeExpenses(sel);
  assert.equal(search, "?type=multifamily&region=south&state=TX&size=100-to-249&basis=A&years=2022-2024&v=2026-12");
  assert.deepEqual(state.readExpenses(search, VERSIONS, YEARS), { ...sel, note: null });
});

test("readExpenses drops bad filters with a note", () => {
  const got = state.readExpenses("?type=castle&region=mars&size=huge&basis=Z&years=1990-1992", VERSIONS, YEARS);
  assert.equal(got.type, "all");
  assert.equal(got.region, "all");
  assert.equal(got.size, null);
  assert.equal(got.basis, "U");
  assert.equal(got.end, 2025);
  assert.match(got.note, /Property type castle not found/);
  assert.match(got.note, /Years 1990-1992 are outside the data/);
});

test("readExpenses checks the size band against the type", () => {
  assert.equal(state.readExpenses("?type=office&size=under-25000", VERSIONS, YEARS).size, "under 25,000");
  assert.equal(state.readExpenses("?type=lodging&size=under-25000", VERSIONS, YEARS).size, null);
  assert.equal(state.readExpenses("?type=all&size=under-25000", VERSIONS, YEARS).size, null);
});

test("perUnitLabel names the unit for each type", () => {
  assert.equal(state.perUnitLabel("office"), "per sq ft");
  assert.equal(state.perUnitLabel("mixed-use"), "per sq ft");
  assert.equal(state.perUnitLabel("self-storage"), "per unit");
  assert.equal(state.perUnitLabel("lodging"), "per room");
  assert.equal(state.perUnitLabel("all"), null);
});

test("readExpenses notes a size band it cannot use", () => {
  const got = state.readExpenses("?type=lodging&size=500-or-more", VERSIONS, YEARS);
  assert.equal(got.size, null);
  assert.match(got.note, /Size 500-or-more not found for lodging\. Showing all sizes\./);
  assert.equal(state.readExpenses("?type=lodging", VERSIONS, YEARS).note, null);
});
