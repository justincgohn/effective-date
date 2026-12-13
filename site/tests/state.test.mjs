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
