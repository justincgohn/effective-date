import { test } from "node:test";
import assert from "node:assert/strict";
import { panelData } from "../js/charts/multiples.js";

const loans = {
  months: ["2016-12", "2017-01", "2017-06", "2017-07", "2026-12"],
  types: {
    office: {
      "2016-12": { window: { n: 12, rate_w: 4.1 } },
      "2017-01": { window: { n: 4, rate_w: 4.2 } },
      "2017-06": { window: { n: 15, rate_w: 4.3 } },
      "2017-07": { window: { n: 15, rate_w: 4.4 } },
      "2026-12": { window: { n: 15, rate_w: 6.9 } },
    },
  },
};

test("multiples draw no month after the selected month", () => {
  const panels = panelData(loans, "rate_w", "2017-06");
  const office = panels.find((p) => p.slug === "office");
  assert.deepEqual(office.months, ["2016-12", "2017-01", "2017-06"]);
  // the thin window (4 loans) is a gap
  assert.deepEqual(office.values, [4.1, null, 4.3]);
  for (const p of panels) assert.ok(p.months.every((m) => m <= "2017-06"));
});

test("multiples over the real data end at the selected month", async () => {
  const { readFile } = await import("node:fs/promises");
  const real = JSON.parse(await readFile(new URL("../data/v/2026-12/loans.json", import.meta.url), "utf8"));
  const panels = panelData(real, "rate_w", "2017-06");
  assert.equal(panels[0].months.at(-1), "2017-06");
  assert.equal(panels[0].months[0], real.months[0]);
  assert.equal(panelData(real, "rate_w", "2026-12")[0].months.at(-1), "2026-12");
});
