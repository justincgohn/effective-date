import { test } from "node:test";
import assert from "node:assert/strict";
import * as strip from "../js/charts/strip.js";

test("quartile labels sit on one row when they fit", () => {
  const got = strip.layoutQuartileLabels({ x1: 100, x3: 300, w1: 60, w3: 60, width: 400 });
  assert.deepEqual(got, { p25: { x: 96, row: 0 }, p75: { x: 304, row: 0 }, rows: 1 });
});

test("quartile labels stack when they would overlap", () => {
  // The self storage case on a phone: both marks near the left edge, so the
  // 25th label is pushed right into the 75th label's space.
  const got = strip.layoutQuartileLabels({ x1: 40, x3: 70, w1: 70, w3: 70, width: 340 });
  assert.equal(got.p75.row, 1);
  assert.equal(got.rows, 2);
});

test("quartile labels stay inside the chart", () => {
  const got = strip.layoutQuartileLabels({ x1: 5, x3: 395, w1: 60, w3: 60, width: 400 });
  assert.equal(got.p25.x, 60); // end-anchored: its left edge is at 0
  assert.equal(got.p75.x, 340); // start-anchored: its right edge is at 400
  assert.equal(got.rows, 1);
});

test("labels clamped into each other also stack", () => {
  const got = strip.layoutQuartileLabels({ x1: 10, x3: 30, w1: 80, w3: 80, width: 150 });
  assert.equal(got.rows, 2);
});

test("dollar domain clips to the 2.5th and 97.5th percentiles", () => {
  const values = Array.from({ length: 201 }, (_, i) => i); // 0..200
  assert.deepEqual(strip.domainFor("units", values), [5, 195]);
  assert.deepEqual(strip.domainFor("ratio", values), [0, 1]);
});

test("a subject outside the clipped range widens it", () => {
  const values = Array.from({ length: 201 }, (_, i) => i);
  assert.deepEqual(strip.domainFor("units", values, { value: 250 }), [5, 250]);
  assert.deepEqual(strip.domainFor("units", values, { value: 1 }), [1, 195]);
});

test("edge counts say how many dots are pinned at each end", () => {
  assert.deepEqual(strip.edgeCounts([1, 5, 6, 9, 12, 20], [5, 10]), { below: 1, beyond: 2 });
});

test("draw does nothing without options, so a cleared chart cannot redraw", () => {
  assert.equal(strip.draw({}, undefined), null);
});

test("the x range is inset by the subject marker's half width", () => {
  // A pinned subject then sits at the true end of the scale and draws whole.
  assert.deepEqual(strip.xRange(640), [strip.MARKER_RADIUS, 640 - strip.MARKER_RADIUS]);
  assert.equal(strip.MARKER_RADIUS, 7);
});
