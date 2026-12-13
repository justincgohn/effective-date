// Every rule behind the written summary, in one file.
// The methodology page lists RULES. The sections on the page and the summary
// both read the values built by context(), so a figure in a sentence is the
// same figure shown below it.

import * as format from "./format.js";
import * as series from "./series.js";
import { typeLabel } from "./state.js";

// Loan terms: fewer loans than this in the three-month window is a thin sample.
export const THIN_LOANS = 10;
// The first SOFR publication date. The summary never mentions SOFR before it.
export const SOFR_START = "2018-04-02";
// Changes smaller than this, in rounded basis points, are "unchanged".
export const MOVE_BP = 5;
// A 12-month change at least this large, in basis points, is "sharply".
export const SHARP_BP = 100;
// A run of the same SLOOS direction this long gets a streak sentence.
export const STREAK_QUARTERS = 3;

export const RULES = [
  `Direction words: "up" or "down" when a change rounds to ${MOVE_BP} basis points or more, otherwise "unchanged".`,
  `"Sharply" when a 12-month change is ${SHARP_BP} basis points or more.`,
  `A streak sentence ("for the third straight quarter") when the Senior Loan Officer survey shows the same direction for ${STREAK_QUARTERS} or more quarters in a row.`,
  `The loan sentence is left out when fewer than ${THIN_LOANS} new loans fall in the three-month window.`,
  "SOFR is left out of the summary before April 2018, when it was first published.",
  "Every number in the summary is read from the same values the sections show.",
];

// Dated events drawn on the rates chart. At most six. Each has a primary source.
export const EVENTS = [
  {
    date: "2020-03-15",
    label: "Emergency cut to near zero",
    // Federal Reserve press release, March 15, 2020.
    source: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20200315a.htm",
  },
  {
    date: "2022-03-16",
    label: "First hike of the cycle",
    // Federal Reserve press release, March 16, 2022.
    source: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20220316a.htm",
  },
  {
    date: "2023-03-10",
    label: "Silicon Valley Bank fails",
    // FDIC press release, March 10, 2023.
    source: "https://www.fdic.gov/news/press-releases/2023/pr23016.html",
  },
  {
    date: "2024-09-18",
    label: "First cut of the cycle",
    // Federal Reserve press release, September 18, 2024.
    source: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20240918a.htm",
  },
];

// SLOOS loan category that matches each property type.
export const SLOOS_KIND = {
  all: "nonres",
  office: "nonres",
  retail: "nonres",
  industrial: "nonres",
  lodging: "nonres",
  "mixed-use": "nonres",
  "self-storage": "nonres",
  multifamily: "multifamily",
  "manufactured-housing": "multifamily",
};

export const SLOOS_WORDS = {
  construction: "construction and land development",
  nonres: "nonresidential",
  multifamily: "multifamily",
};

export const LOAN_NOUN = {
  all: "loans of all property types",
  office: "office loans",
  retail: "retail loans",
  industrial: "industrial loans",
  multifamily: "multifamily loans",
  lodging: "lodging loans",
  "mixed-use": "mixed-use loans",
  "self-storage": "self storage loans",
  "manufactured-housing": "manufactured housing loans",
};

const ORDINAL_WORDS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

const isNum = (x) => typeof x === "number" && Number.isFinite(x);

// Percentage points to whole basis points, as the tables show them.
export function roundedBp(changePoints) {
  return Math.round(changePoints * 100);
}

// "up 18 basis points from a year earlier", "unchanged from a year earlier",
// "down sharply from a year earlier, by 125 basis points".
export function moveWords(changePoints) {
  const bp = roundedBp(changePoints);
  const size = Math.abs(bp);
  if (size < MOVE_BP) return "unchanged from a year earlier";
  const dir = bp > 0 ? "up" : "down";
  if (size >= SHARP_BP) return `${dir} sharply from a year earlier, by ${size} basis points`;
  return `${dir} ${size} basis points from a year earlier`;
}

function streakWord(n) {
  return ORDINAL_WORDS[n] || format.ordinal(n);
}

function slooSentence(s) {
  if (!s || !isNum(s.value)) return null;
  const kind = s.kind;
  if (s.value === 0) return `Banks reported no net change in standards on ${kind} loans.`;
  const dir = s.value > 0 ? "tightening" : "easing";
  const share = format.pct(Math.abs(s.value) / 100, 1);
  if (isNum(s.streak) && s.streak >= STREAK_QUARTERS) {
    const atLeast = s.streakAtStart ? "at least " : "";
    return `Banks reported ${dir} standards on ${kind} loans for ${atLeast}the ${streakWord(s.streak)} straight quarter, a net ${share} of respondents.`;
  }
  return `A net ${share} of banks reported ${dir} standards on ${kind} loans.`;
}

// The written summary: an array of three to five sentences.
export function summary(ctx) {
  const out = [];
  const asOf = ctx.asOf;
  const when = format.longDate(asOf);

  const u = ctx.ust10;
  if (u && isNum(u.value)) {
    const level = format.pct(u.value / 100);
    out.push(isNum(u.change12)
      ? `On ${when}, the 10-year Treasury stood at ${level}, ${moveWords(u.change12)}.`
      : `On ${when}, the 10-year Treasury stood at ${level}.`);
  }

  const t = ctx.target;
  const sofr = asOf >= SOFR_START && isNum(ctx.sofr) ? format.pct(ctx.sofr / 100) : null;
  if (t && isNum(t.lower) && isNum(t.upper)) {
    const range = `${format.pct(t.lower / 100)} to ${format.pct(t.upper / 100)}`;
    out.push(sofr
      ? `The federal funds target range was ${range}, and SOFR was ${sofr}.`
      : `The federal funds target range was ${range}.`);
  } else if (sofr) {
    out.push(`SOFR was ${sofr}.`);
  }

  const l = ctx.loans;
  if (l && !l.thin && isNum(l.n) && l.n >= THIN_LOANS && isNum(l.rate_w)) {
    const noun = LOAN_NOUN[ctx.type] || LOAN_NOUN.all;
    const ending = format.longDate(l.through || asOf);
    const rate = format.pct(l.rate_w / 100);
    out.push(isNum(l.spread_w_bp)
      ? `New securitized ${noun} in the three months ending ${ending} carried an average note rate of ${rate}, a spread of ${Math.round(l.spread_w_bp)} basis points over the matching Treasury.`
      : `New securitized ${noun} in the three months ending ${ending} carried an average note rate of ${rate}.`);
  }

  const sl = slooSentence(ctx.sloos);
  if (sl) out.push(sl);

  const d = ctx.delinquency;
  if (d && isNum(d.value) && d.date) {
    const level = format.pct(d.value / 100);
    const on = format.longDate(d.date);
    out.push(isNum(d.change12)
      ? `The delinquency rate on bank commercial real estate loans was ${level} as of ${on}, ${moveWords(d.change12)}.`
      : `The delinquency rate on bank commercial real estate loans was ${level} as of ${on}.`);
  }
  return out;
}

// ---------- Building the values every section and the summary share ----------

function rateRow(key, label, s, asOf) {
  const value = series.valueOn(s, asOf);
  return { key, label, value, change12: series.change(s, asOf, 12) };
}

export function targetOn(target, isoDate) {
  const changes = (target && target.changes) || [];
  let found = null;
  for (const c of changes) {
    if (c.date <= isoDate) found = c;
    else break;
  }
  return found ? { lower: found.lower, upper: found.upper, date: found.date } : null;
}

const minDate = (a, b) => (a && b ? (a < b ? a : b) : a || b);

// data = {manifest, rates, target, sloos, chgdel, ppi, loans}; sel = {date, type}.
export function context(data, sel) {
  const { manifest, rates, target, sloos, chgdel, ppi, loans } = data;
  const through = manifest.data_through || {};
  const monthEnd = series.monthEndIso(sel.date);
  // Sentences name the date of the 10-year value shown: the last business day
  // with a value on or before the month end, never a future day.
  const asOf = series.dateOn(rates.ust_10y, monthEnd) || minDate(monthEnd, through.h15);

  const t = targetOn(target, monthEnd);
  const tYear = targetOn(target, series.shiftMonths(monthEnd, -12));
  const rateRows = [
    {
      key: "target",
      label: "Federal funds target range",
      lower: t ? t.lower : null,
      upper: t ? t.upper : null,
      value: t ? t.upper : null,
      change12: t && tYear ? t.upper - tYear.upper : null,
    },
    rateRow("effr", "Effective federal funds rate", rates.effr, monthEnd),
    rateRow("sofr", "SOFR", rates.sofr, monthEnd),
    rateRow("prime", "Bank prime loan rate", rates.prime, monthEnd),
    rateRow("ust_5y", "5-year Treasury", rates.ust_5y, monthEnd),
    rateRow("ust_7y", "7-year Treasury", rates.ust_7y, monthEnd),
    rateRow("ust_10y", "10-year Treasury", rates.ust_10y, monthEnd),
  ];
  const row = (k) => rateRows.find((r) => r.key === k);

  const cell = ((loans.types || {})[sel.type] || {})[sel.date] || null;
  const win = cell && cell.window ? cell.window : null;
  const n = win && isNum(win.n) ? win.n : 0;
  const windowStart = series.shiftMonths(`${sel.date}-01`, -2).slice(0, 7);
  const loanCtx = {
    ...(win || {}),
    n,
    thin: n < THIN_LOANS,
    through: minDate(monthEnd, through.sec),
    start: windowStart,
    preliminary: (manifest.preliminary_months || []).includes(sel.date),
  };

  const kindKey = SLOOS_KIND[sel.type] || "nonres";
  const lending = ["construction", "nonres", "multifamily"].map((k) => {
    const std = sloos[`std_${k}`];
    const dem = sloos[`dem_${k}`];
    const value = series.valueOn(std, monthEnd);
    const sign = value === null ? 0 : Math.sign(value);
    const streak = sign === 0 ? 0 : series.streak(std, monthEnd, (v) => Math.sign(v) === sign);
    return {
      kind: k,
      words: SLOOS_WORDS[k],
      standards: value,
      demand: series.valueOn(dem, monthEnd),
      date: series.dateOn(std, monthEnd),
      streak,
      streakAtStart: series.streakAtStart(std, monthEnd, streak),
    };
  });
  const own = lending.find((r) => r.kind === kindKey);

  const distress = ["cre_delinquency", "cre_chargeoff"].map((k) => ({
    key: k,
    label: k === "cre_delinquency" ? "Delinquency rate" : "Charge-off rate",
    value: series.valueOn(chgdel[k], monthEnd),
    date: series.dateOn(chgdel[k], monthEnd),
    change12: series.change(chgdel[k], monthEnd, 12),
  }));

  const PPI_LABELS = {
    warehouse: "Warehouse",
    industrial: "Industrial",
    office: "Office",
    health_care: "Health care",
    school: "School",
    inputs: "Construction inputs",
  };
  const construction = Object.keys(PPI_LABELS).map((k) => ({
    key: k,
    label: PPI_LABELS[k],
    value: series.valueOn(ppi[k], monthEnd),
    date: series.dateOn(ppi[k], monthEnd),
    change12: series.ratioChange(ppi[k], monthEnd, 12),
  }));

  return {
    month: sel.date,
    monthEnd,
    asOf,
    type: sel.type,
    typeLabel: typeLabel(sel.type),
    rates: rateRows,
    ust10: { value: row("ust_10y").value, change12: row("ust_10y").change12 },
    target: t,
    sofr: row("sofr").value,
    loans: loanCtx,
    lending,
    sloos: own ? { kind: own.words, value: own.standards, streak: own.streak, streakAtStart: own.streakAtStart } : null,
    distress,
    delinquency: distress[0],
    construction,
  };
}
