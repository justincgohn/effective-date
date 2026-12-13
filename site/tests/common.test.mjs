import { test } from "node:test";
import assert from "node:assert/strict";
import { PRINT_WIDTH, printWidth } from "../js/charts/common.js";

test("a full-width chart prints at the page's content width", () => {
  assert.equal(printWidth(1100, 1100), PRINT_WIDTH);
  assert.equal(PRINT_WIDTH, 700);
});

test("a narrower chart keeps its share of the page in print", () => {
  assert.equal(printWidth(500, 1000), 350);
  assert.equal(printWidth(333, 1000), 233);
});

test("a chart is never wider than the page in print", () => {
  assert.equal(printWidth(1200, 1000), PRINT_WIDTH);
});

test("a hidden chart or page gives no print width", () => {
  assert.equal(printWidth(0, 1000), 0);
  assert.equal(printWidth(500, 0), 0);
});
