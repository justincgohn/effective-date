// Compare a subject property with the expense rows: check the inputs, find
// a comparison set of at least 30 properties, rank the subject in it and
// write the paragraph. The subject never leaves this module's arguments:
// nothing here reads or writes the URL, cookies or storage.
// The pure functions come first; mountPanel wires the form on the page.

import * as format from "./format.js";
import * as stats from "./stats.js";
import { STATE_NAMES, TYPES, typeLabel, measureOf, sizeLabel, perUnitLabel } from "./state.js";
import { formatValue } from "./charts/strip.js";

export const NOTE = "Your numbers stay in this browser. Nothing is sent or saved.";

// Size bands as the pipeline assigns them (pipeline/ed/config.py
// SIZE_BANDS): label, low, high, inclusive; null is open-ended.
// A test checks these against the config file.
export const SIZE_EDGES = {
  sqft: [
    ["under 25,000", 0, 24999],
    ["25,000 to 49,999", 25000, 49999],
    ["50,000 to 99,999", 50000, 99999],
    ["100,000 to 249,999", 100000, 249999],
    ["250,000 and over", 250000, null],
  ],
  units: [
    ["under 50", 0, 49],
    ["50 to 99", 50, 99],
    ["100 to 249", 100, 249],
    ["250 and over", 250, null],
  ],
  rooms: [
    ["under 100", 0, 99],
    ["100 to 199", 100, 199],
    ["200 and over", 200, null],
  ],
};

const groups = {
  Northeast: ["CT", "ME", "MA", "NH", "RI", "VT", "NJ", "NY", "PA"],
  Midwest: ["IL", "IN", "MI", "OH", "WI", "IA", "KS", "MN", "MO", "NE", "ND", "SD"],
  South: ["DE", "DC", "FL", "GA", "MD", "NC", "SC", "VA", "WV", "AL", "KY", "MS", "TN", "AR", "LA", "OK", "TX"],
  West: ["AZ", "CO", "ID", "MT", "NV", "NM", "UT", "WY", "AK", "CA", "HI", "OR", "WA"],
};

// Census region of each state and DC (pipeline/ed/config.py REGION_OF_STATE).
export const REGION_OF_STATE = Object.fromEntries(
  Object.entries(groups).flatMap(([region, codes]) => codes.map((code) => [code, region])),
);

const BASIS = { U: "underwritten", A: "actual" };
const count = (n) => n.toLocaleString("en-US");
const properties = (n) => `${count(n)} ${n === 1 ? "property" : "properties"}`;

// The band a size falls in, by the pipeline's rule; null when there is none.
export function bandOf(type, size) {
  const bands = SIZE_EDGES[measureOf(type)];
  if (!bands || size === null || size === undefined) return null;
  for (const [label, low, high] of bands) {
    if (size >= low && (high === null || size <= high)) return label;
  }
  return null;
}

// ---------- Inputs ----------

// A typed number. Commas are ignored; money may lead with $.
// Returns {empty}, {bad} or {value}.
function parseNumber(raw, { money = false } = {}) {
  if (raw === undefined || raw === null) return { empty: true };
  if (typeof raw === "number") return Number.isFinite(raw) ? { value: raw } : { bad: true };
  let s = String(raw).trim().replace(/,/g, "");
  if (!s) return { empty: true };
  let sign = 1;
  if (s.startsWith("-")) { sign = -1; s = s.slice(1); }
  if (money && s.startsWith("$")) s = s.slice(1);
  if (sign === 1 && s.startsWith("-")) { sign = -1; s = s.slice(1); }
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return { bad: true };
  return { value: sign * Number(s) };
}

// fields: the input names at fault, in form order, so the panel can mark them.
const fail = (message, ...fields) => ({ ok: false, message, fields });

/**
 * Check the subject. input = {type, state, size, revenue, expenses}, as
 * typed. Size may be blank.
 *
 * Returns {ok: true, message: "", subject} or {ok: false, message, fields},
 * where fields names the inputs at fault.
 *
 * subject = {type, state, size, revenue, expenses, ratio, perUnit}. size and
 * perUnit are null when no size was given.
 */
export function validate(input = {}) {
  const { type, state: st } = input;
  if (!type || type === "all" || !TYPES.some((t) => t.slug === type)) return fail("Choose a property type for the subject.", "type");
  if (!st) return fail("Choose the state the subject is in.", "state");
  if (!REGION_OF_STATE[st]) {
    return fail("Choose one of the 50 states or the District of Columbia. Places outside them have no Census region to compare with.", "state");
  }

  const revenue = parseNumber(input.revenue, { money: true });
  if (revenue.empty) return fail("Enter the subject’s annual revenue.", "revenue");
  if (revenue.bad) return fail("Annual revenue must be a number, such as 1,250,000.", "revenue");
  if (revenue.value <= 0) return fail("Annual revenue must be more than zero.", "revenue");

  const expenses = parseNumber(input.expenses, { money: true });
  if (expenses.empty) return fail("Enter the subject’s annual operating expenses.", "expenses");
  if (expenses.bad) return fail("Annual operating expenses must be a number, such as 480,000.", "expenses");
  if (expenses.value < 0) return fail("Annual operating expenses cannot be negative.", "expenses");
  if (expenses.value > revenue.value) {
    return fail("Operating expenses are more than revenue, which is a ratio over 100%. Check both figures.", "revenue", "expenses");
  }
  if (expenses.value / revenue.value < MIN_RATIO) {
    return fail("The expense ratio is under 5%. The data leaves out ratios that low as reporting errors, so there is nothing to compare it with. Check both figures.", "revenue", "expenses");
  }

  const word = { sqft: "square feet", units: "units", rooms: "rooms" }[measureOf(type)];
  const size = parseNumber(input.size);
  let sizeValue = null;
  if (!size.empty) {
    if (size.bad) return fail(`Size must be a number of ${word}, or left blank.`, "size");
    if (size.value <= 0) return fail(`Size must be more than zero ${word}, or left blank.`, "size");
    if (!Number.isInteger(size.value)) return fail(`Enter the size as a whole number of ${word}.`, "size");
    sizeValue = size.value;
  }

  return {
    ok: true,
    message: "",
    subject: {
      type,
      state: st,
      size: sizeValue,
      revenue: revenue.value,
      expenses: expenses.value,
      ratio: expenses.value / revenue.value,
      perUnit: sizeValue === null ? null : expenses.value / sizeValue,
    },
  };
}

// The pipeline drops ratios under 5% as reporting errors (pipeline/ed/sec/expenses.py).
const MIN_RATIO = 0.05;

// ---------- Comparison set ----------

function firstYear(cols) {
  let min = Infinity;
  for (const y of cols.year) if (y < min) min = y;
  return min;
}

const clause = (from, to) => `There were too few comparable properties ${from}, so the set was widened to ${to}.`;

/**
 * The comparison set. input = {type, state, size, basis, end, first?}.
 * Starts at the subject's state, its size band and the three years ending
 * at `end`. Until the set has `min` properties it widens, one step at a
 * time: state to Census region, size band to all sizes, then five years
 * ending at `end` (not before the data's first year). A step that would
 * change nothing is skipped. Returns {filter, steps, n, rows}; steps are
 * the paragraph's widening sentences.
 */
export function widen(cols, input, min = stats.MIN_PROPERTIES) {
  const first = input.first ?? firstYear(cols);
  const band = bandOf(input.type, input.size);
  const region = REGION_OF_STATE[input.state];
  const start = Math.max(first, input.end - 2);
  let filter = {
    type: input.type, region, state: input.state, size_band: band, basis: input.basis, years: [start, input.end],
  };
  // The state's rows all sit in its region, so the region filter is
  // redundant at the start and keeps the filter shape the same at each step.
  let rows = stats.filter(cols, filter);
  const steps = [];

  const fiveStart = Math.max(first, input.end - 4);
  const moves = [
    { next: { state: null }, text: clause(`in ${STATE_NAMES[input.state]}`, `the ${region}`) },
    band ? { next: { size_band: null }, text: clause(`with ${sizeLabel(input.type, band)}`, "all sizes") } : null,
    fiveStart < start
      ? { next: { years: [fiveStart, input.end] }, text: clause(`in ${start} to ${input.end}`, `${fiveStart} to ${input.end}`) }
      : null,
  ].filter(Boolean);

  for (const move of moves) {
    if (rows.length >= min) break;
    filter = { ...filter, ...move.next };
    rows = stats.filter(cols, filter);
    steps.push(move.text);
  }
  return { filter, steps, n: rows.length, rows };
}

/**
 * Validate, widen and rank. page = {basis, end, first, through}: the
 * page's basis and year window, the data's first year, and the SEC
 * data-through date as written on the page. A rejected input returns
 * {ok: false, message}. Otherwise the result carries the subject, the set
 * (filter, steps, n, rows), enough (n of at least 30), and when enough,
 * ratioPct and, with a size, perUnitN and perUnitPct (null when fewer than
 * 30 of the set have a usable size). ratioPlace and perUnitPlace are
 * "above" or "below" when the subject is past every comparable property,
 * else null.
 */
export function run(cols, input, page) {
  const check = validate(input);
  if (!check.ok) return check;
  const subject = check.subject;
  const set = widen(cols, { ...subject, basis: page.basis, end: page.end, first: page.first });
  const result = { ok: true, message: "", subject, ...set, enough: stats.visibleCell(set.n), through: page.through || null };
  if (!result.enough) return result;
  const ratio = rank(stats.pick(cols.ratio, set.rows), subject.ratio);
  result.ratioPct = ratio.pct;
  result.ratioPlace = ratio.place;
  if (subject.perUnit !== null) {
    const values = stats.pick(cols.per_unit, set.rows).filter(Number.isFinite);
    result.perUnitN = values.length;
    const unit = stats.visibleCell(values.length) ? rank(values, subject.perUnit) : { pct: null, place: null };
    result.perUnitPct = unit.pct;
    result.perUnitPlace = unit.place;
  }
  return result;
}

/**
 * The subject's rank. 100 and 0 are kept for a subject above or below every
 * value (place "above" or "below"); any other rank is held to 1 through 99,
 * so a tie with the highest or lowest value never reads as an extreme.
 */
function rank(values, x) {
  const v = values.filter(Number.isFinite);
  let lo = Infinity;
  let hi = -Infinity;
  for (const y of v) { if (y < lo) lo = y; if (y > hi) hi = y; }
  if (x > hi) return { pct: 100, place: "above" };
  if (x < lo) return { pct: 0, place: "below" };
  return { pct: Math.min(99, Math.max(1, stats.percentileRank(v, x))), place: null };
}

/** "at the 48th percentile", or "above every comparable property" at an extreme. */
export function placeWords(pct, place) {
  if (place === "above") return "above every comparable property";
  if (place === "below") return "below every comparable property";
  return `at the ${format.ordinal(pct)} percentile`;
}

// ---------- Words ----------

function parts(result) {
  const f = result.filter;
  const type = result.subject.type;
  return {
    type,
    noun: typeLabel(type).toLowerCase(),
    where: f.state ? STATE_NAMES[f.state] : `the ${f.region}`,
    place: f.state ? STATE_NAMES[f.state] : f.region,
    size: f.size_band ? sizeLabel(type, f.size_band) : null,
    basis: BASIS[f.basis],
    years: `${f.years[0]} to ${f.years[1]}`,
  };
}

// "Multifamily, South, 100 to 249 units, underwritten basis, 2023 to 2025".
export function setScope(result) {
  const p = parts(result);
  return [typeLabel(p.type), p.place, p.size, `${p.basis} basis`, p.years].filter(Boolean).join(", ");
}

// "Comparison set: 1,212 multifamily properties in the South with 100 to 249 units, underwritten basis, 2023 to 2025."
export function setLine(result) {
  const p = parts(result);
  const size = p.size ? ` with ${p.size}` : "";
  return `Comparison set: ${count(result.n)} ${p.noun} ${result.n === 1 ? "property" : "properties"} in ${p.where}${size}, ${p.basis} basis, ${p.years}.`;
}

/** The paragraph to copy, or "" for a rejected input. */
export function paragraph(result) {
  if (!result || !result.ok) return "";
  const p = parts(result);
  const s = result.subject;
  const size = p.size ? ` with ${p.size}` : "";
  const through = result.through ? `, SEC filings through ${result.through}` : "";
  const scope = `(${p.basis} basis, years ${p.years}${through})`;

  if (!result.enough) {
    return `There are too few comparable securitized properties to place the subject. The widest set tried has ${count(result.n)} ${p.noun} ${result.n === 1 ? "property" : "properties"} in ${p.where}${size} ${scope}. A percentile needs at least ${stats.MIN_PROPERTIES}.`;
  }

  // "falls at the 48th percentile of 40 ..." or "falls above every comparable property among 40 ...".
  const among = (place) => (place ? "among" : "of");
  const out = [
    `The subject’s operating expense ratio of ${format.pct(s.ratio, 1)} falls ${placeWords(result.ratioPct, result.ratioPlace)} ${among(result.ratioPlace)} ${count(result.n)} securitized ${p.noun} ${result.n === 1 ? "property" : "properties"} in ${p.where}${size} ${scope}.`,
  ];
  if (s.perUnit !== null) {
    const amount = `${formatValue(measureOf(s.type), s.perUnit)} ${perUnitLabel(s.type)}`;
    if (result.perUnitPct === null) {
      const n = result.perUnitN;
      out.push(`Only ${count(n)} of these properties ${n === 1 ? "has" : "have"} a usable size, too few to place its expenses of ${amount}.`);
    } else if (result.perUnitN === result.n) {
      out.push(`Its expenses of ${amount} fall ${placeWords(result.perUnitPct, result.perUnitPlace)}.`);
    } else {
      out.push(`Its expenses of ${amount} fall ${placeWords(result.perUnitPct, result.perUnitPlace)} ${among(result.perUnitPlace)} the ${count(result.perUnitN)} of these properties with a usable size.`);
    }
  }
  out.push(...result.steps);
  return out.join(" ");
}

// ---------- The panel ----------

function option(value, text) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = text;
  return node;
}

/**
 * Wire the compare form. `els` holds the panel's elements by role; see
 * expenses.html. The subject is held only in the form fields. onChange()
 * runs after Compare, Clear, or an edit once a subject is shown. pageType()
 * gives the page's current type, which the type field starts on and returns
 * to on Clear.
 * Returns {input(), show(result)}: input() is the typed subject while one
 * is active, else null; show() fills the message, set line and paragraph.
 */
export function mountPanel(els, { pageType, onChange }) {
  let active = false;
  const types = TYPES.filter((t) => t.slug !== "all");
  els.type.replaceChildren(...types.map((t) => option(t.slug, t.label)));
  const resetType = () => {
    const page = pageType();
    els.type.value = types.some((t) => t.slug === page) ? page : "multifamily";
  };
  resetType();
  const codes = Object.keys(STATE_NAMES).sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b]));
  els.state.replaceChildren(option("", "Choose a state"), ...codes.map((c) => option(c, STATE_NAMES[c])));

  const sizeWord = () => ({ sqft: "sq ft", units: "units", rooms: "rooms" }[measureOf(els.type.value)]);
  const syncSize = () => { els.sizeLabel.textContent = `Size, ${sizeWord()}`; };
  syncSize();

  const fields = [els.type, els.state, els.size, els.revenue, els.expenses];
  const byName = { type: els.type, state: els.state, size: els.size, revenue: els.revenue, expenses: els.expenses };
  const messageId = els.message.id;
  // Point a field at the error message, or stop pointing it there, keeping
  // any other description it has (such as the size help).
  const markField = (field, bad) => {
    const ids = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter((id) => id && id !== messageId);
    if (bad) ids.push(messageId);
    if (ids.length) field.setAttribute("aria-describedby", ids.join(" "));
    else field.removeAttribute("aria-describedby");
    if (bad) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
  };
  // Focus moves to the first bad field only after Compare, not on each edit.
  let submitted = false;
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    active = true;
    submitted = true;
    onChange();
    submitted = false;
  });
  for (const field of fields) {
    field.addEventListener("change", () => {
      if (field === els.type) syncSize();
      if (active) onChange();
    });
  }
  els.clear.addEventListener("click", () => {
    active = false;
    els.form.reset();
    resetType();
    syncSize();
    onChange();
    els.revenue.focus();
  });
  els.copy.addEventListener("click", async () => {
    const text = els.paragraph.textContent;
    try {
      await navigator.clipboard.writeText(text);
      els.copyStatus.textContent = "Copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(els.paragraph);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      els.copyStatus.textContent = "Selected. Press Command C or Control C to copy.";
    }
    setTimeout(() => { els.copyStatus.textContent = ""; }, 4000);
  });

  return {
    input() {
      if (!active) return null;
      return {
        type: els.type.value,
        state: els.state.value,
        size: els.size.value,
        revenue: els.revenue.value,
        expenses: els.expenses.value,
      };
    },
    show(result) {
      const bad = Boolean(result && !result.ok);
      els.message.hidden = !bad;
      els.message.textContent = bad ? result.message : "";
      const atFault = bad ? (result.fields || []) : [];
      for (const [name, field] of Object.entries(byName)) markField(field, atFault.includes(name));
      if (submitted && atFault.length) fields.find((f) => atFault.some((n) => byName[n] === f)).focus();
      const good = Boolean(result && result.ok);
      els.result.hidden = !good;
      els.root.classList.toggle("has-subject", good);
      els.setLine.textContent = good
        ? `${setLine(result)}${result.enough ? " The expense ratio and per-unit charts above show this set, with the subject marked." : ""}`
        : "";
      els.paragraph.textContent = good ? paragraph(result) : "";
      els.copy.hidden = !good;
    },
  };
}
