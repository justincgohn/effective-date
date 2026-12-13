// The "Cite this exhibit" line, source lines and the print button.

import * as format from "./format.js";
import { typeLabel, write, writeExpenses } from "./state.js";

export const SITE_URL = "https://justincgohn.github.io/effective-date/";
export const BYLINE = "Justin C Gohn CRE MAI";

export function line({ date, type, v }) {
  return `Effective Date, Market conditions for ${typeLabel(type)} as of ${format.monthEnd(date)}, data version ${v}. ${BYLINE}. ${SITE_URL}${write({ date, type, v })}`;
}

// The expense page citation. `scope` names the filters in words, for
// example "Multifamily, South, underwritten basis, 2023 to 2025".
export function expensesLine(sel, scope) {
  return `Effective Date, Operating expense benchmarks: ${scope}, data version ${sel.v}. ${BYLINE}. ${SITE_URL}expenses.html${writeExpenses(sel)}`;
}

// The source line under every expense figure.
// It uses the manifest's SEC publisher and series, so it reads the same as
// the SEC line on the market conditions page.
const SEC_FALLBACK = {
  publisher: "U.S. Securities and Exchange Commission",
  series: "EDGAR Form ABS-EE, Exhibit 102 (CMBS asset data)",
};
export function expenseSource(manifest) {
  const sec = (manifest.sources && manifest.sources.sec) || SEC_FALLBACK;
  const iso = manifest.data_through && manifest.data_through.sec;
  const date = iso ? ` Data through ${format.longDate(iso)}.` : "";
  return `Source: ${sec.publisher}, ${sec.series}, author's calculations.${date}`;
}

// Which data_through key dates each source.
const THROUGH_KEY = { effr: "target" };

// "Source: <publisher>, <series>. Data through <Month D, YYYY>." for each key.
export function sourceLines(manifest, keys) {
  const sources = manifest.sources || {};
  const through = manifest.data_through || {};
  // One line per publication: "target" and "effr" are both the New York Fed's
  // EFFR release (same URL), so only the first of them is listed.
  const seen = new Set();
  return keys
    .filter((k) => sources[k])
    .filter((k) => {
      const id = sources[k].url || k;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((k) => {
      const s = sources[k];
      const iso = through[THROUGH_KEY[k] || k];
      const date = iso ? ` Data through ${format.longDate(iso)}.` : "";
      return `Source: ${s.publisher}, ${s.series}.${date}`;
    });
}

// Fill a .source-line element, one source per line.
export function fillSourceLine(el, manifest, keys) {
  el.replaceChildren(...sourceLines(manifest, keys).map((text) => {
    const span = document.createElement("span");
    span.className = "source-entry";
    span.textContent = text;
    return span;
  }));
}

// Wire the copy and print buttons once.
export function mount({ textEl, copyButton, printButton, statusEl }) {
  copyButton.addEventListener("click", async () => {
    const text = textEl.textContent;
    try {
      await navigator.clipboard.writeText(text);
      statusEl.textContent = "Copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(textEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      statusEl.textContent = "Selected. Press Command C or Control C to copy.";
    }
    setTimeout(() => { statusEl.textContent = ""; }, 4000);
  });
  printButton.addEventListener("click", () => window.print());
}
