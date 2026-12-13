// Home page controller: market conditions as of a chosen month.
// Every value shown, and every number in the summary, comes from one
// rules.context() object, so the two cannot disagree.

import * as format from "./format.js";
import * as state from "./state.js";
import * as data from "./data.js";
import * as series from "./series.js";
import * as rules from "./rules.js";
import * as cite from "./cite.js";
import * as timeseries from "./charts/timeseries.js";
import * as multiples from "./charts/multiples.js";
import { motionMs } from "./charts/common.js";

const $ = (id) => document.getElementById(id);
const NA = "Not published";
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const EARLIEST = "2016-12";

const MONTH_NAME = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const monthName = (isoOrMonth) => MONTH_NAME.format(new Date(`${isoOrMonth.slice(0, 7)}-01T00:00:00Z`));

// ---------- Number text, guarded so nothing reads NaN or null ----------

const pctOf = (v, digits = 2) => (isNum(v) ? format.pct(v / 100, digits) : NA);
const signedBp = (c) => {
  if (!isNum(c)) return NA;
  const text = format.bp(c);
  return Math.round(c * 100) > 0 ? `+${text}` : text;
};
const signedPct = (r, digits = 1) => {
  if (!isNum(r)) return NA;
  const text = format.pct(r, digits);
  return r > 0 && text !== format.pct(0, digits) ? `+${text}` : text;
};
const years = (months) => {
  if (!isNum(months)) return null;
  const y = months / 12;
  const text = Number.isInteger(y) ? String(y) : y.toFixed(1);
  return `${text} ${text === "1" ? "year" : "years"}`;
};
const millions = (x) => {
  if (!isNum(x)) return null;
  if (x >= 1e9) return `${format.money(x / 1e9, 1).replace(/\.0$/, "")} billion`;
  return `${format.money(x / 1e6, 0)} million`;
};
const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

// Ease a figure's number to its new value; plain text when there is no number.
function setFigure(node, value, fmt) {
  const d3 = globalThis.d3;
  const prev = node.__value;
  node.__value = isNum(value) ? value : null;
  if (!isNum(value)) {
    d3.select(node).interrupt();
    node.textContent = fmt(null);
    return;
  }
  const ms = motionMs();
  if (!isNum(prev) || ms === 0 || prev === value) {
    d3.select(node).interrupt();
    node.textContent = fmt(value);
    return;
  }
  d3.select(node).transition().duration(ms).ease(d3.easeCubicOut).tween("text", () => {
    const i = d3.interpolateNumber(prev, value);
    return (t) => { node.textContent = fmt(t === 1 ? value : i(t)); };
  });
}

// ---------- State ----------

const app = {
  versions: [],
  data: null,
  v: null,
  sel: null,
  metric: "rate_w",
};

function latestMonth(manifest) {
  const sec = manifest.data_through && manifest.data_through.sec;
  const months = (app.data && app.data.loans.months) || [];
  return sec ? sec.slice(0, 7) : months[months.length - 1];
}

function range() {
  const m = app.data.manifest;
  return { earliest: EARLIEST, latest: latestMonth(m), default: state.completeMonth(m && m.generated) };
}

// ---------- Controls ----------

function fillControls() {
  const typeSelect = $("type-select");
  typeSelect.replaceChildren(...state.TYPES.map((t) => el("option", { value: t.slug }, t.label)));
  const { earliest, latest } = range();
  const months = app.data.loans.months.filter((m) => m >= earliest && m <= latest).reverse();
  $("date-select").replaceChildren(...months.map((m) => el("option", { value: m }, format.monthEnd(m))));
}

// Fit a select to its chosen option, so the sentence reads without a gap.
function fitSelect(select) {
  const option = select.options[select.selectedIndex];
  if (!option) return;
  const probe = document.createElement("span");
  const style = getComputedStyle(select);
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap";
  for (const k of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing"]) probe.style[k] = style[k];
  probe.textContent = option.textContent;
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  select.style.width = `calc(${Math.ceil(width) + 2}px + 0.8em)`;
}

function syncControls() {
  $("type-select").value = app.sel.type;
  $("date-select").value = app.sel.date;
  fitSelect($("type-select"));
  fitSelect($("date-select"));
  $("type-print").textContent = state.typeLabel(app.sel.type);
  $("date-print").textContent = format.monthEnd(app.sel.date);
}

function showNote(text, latestLink) {
  const note = $("state-note");
  if (!text) {
    note.hidden = true;
    note.replaceChildren();
    return;
  }
  note.replaceChildren(document.createTextNode(text));
  if (latestLink) {
    note.append(" ");
    const a = el("a", { href: `?date=${app.sel.date}&type=${app.sel.type}` }, "Open the latest data.");
    note.append(a);
  }
  note.hidden = false;
}

// ---------- Sections ----------

function renderMeta(ctx) {
  const meta = $("selector-meta");
  meta.replaceChildren();
  const through = app.data.manifest.data_through || {};
  const parts = [];
  if (ctx.loans.preliminary) {
    meta.append(el("span", { class: "prelim" }, "Preliminary"), " ");
    parts.push("Loan terms for this month are preliminary because late securitizations are still arriving.");
  }
  if (ctx.monthEnd > (app.data.manifest.generated || ctx.monthEnd)) {
    const rates = through.h15 ? `rates through ${format.longDate(through.h15)}` : null;
    const loans = through.sec ? `loans through ${format.longDate(through.sec)}` : null;
    const list = [rates, loans].filter(Boolean).join(", ");
    parts.push(`${monthName(ctx.month)} is not over. Figures are the latest published${list ? `: ${list}` : ""}.`);
  }
  if (parts.length) meta.append(parts.join(" "));
  meta.hidden = parts.length === 0;
}

function renderSummary(ctx) {
  const box = $("summary");
  box.replaceChildren(el("p", {}, rules.summary(ctx).join(" ")));
  cite.fillSourceLine($("summary-source"), app.data.manifest, ["h15", "effr", "sofr", "sec", "sloos", "chgdel"]);
}

function fomcAnnotations(target) {
  const out = [];
  const changes = (target && target.changes) || [];
  for (let i = 1; i < changes.length; i += 1) {
    const bp = Math.round((changes[i].upper - changes[i - 1].upper) * 100);
    if (bp !== 0) out.push({ date: changes[i].date, kind: "fomc", label: `${bp > 0 ? "+" : ""}${bp}` });
  }
  return out;
}

function renderRates(ctx) {
  const { rates, target } = app.data;
  const ust = ctx.rates.find((r) => r.key === "ust_10y");
  $("rates-title").textContent = isNum(ust.value)
    ? `The 10-year Treasury stood at ${pctOf(ust.value)}, ${isNum(ust.change12) ? rules.moveWords(ust.change12) : "with no year-earlier value"}`
    : "Rates on the effective date";
  $("rates-dek").textContent = `Daily rates for the 24 months ending ${format.longDate(ctx.asOf)}. The shaded band is the federal funds target range. Ticks along the top mark each FOMC change, in basis points.`;

  const body = $("rates-table").querySelector("tbody");
  $("rates-col-date").textContent = `On ${format.longDate(ctx.asOf)}`;
  body.replaceChildren(...ctx.rates.map((r) => {
    const tr = el("tr");
    tr.append(el("th", { scope: "row" }, r.label));
    const value = r.key === "target"
      ? (isNum(r.lower) && isNum(r.upper) ? `${pctOf(r.lower)} to ${pctOf(r.upper)}` : NA)
      : pctOf(r.value);
    tr.append(el("td", { class: "num" }, value));
    tr.append(el("td", { class: "num" }, signedBp(r.change12)));
    return tr;
  }));

  const band = {
    key: "target",
    label: "Fed funds target",
    short: "Target",
    lowerAt: (d) => { const t = rules.targetOn(target, d); return t ? t.lower : null; },
    upperAt: (d) => { const t = rules.targetOn(target, d); return t ? t.upper : null; },
  };
  const pctFmt = (v) => format.pct(v / 100);
  const lines = [
    { ...rates.ust_10y, key: "ust_10y", label: "10-year Treasury", short: "10-yr", tone: "accent", sample: "daily" },
    { ...rates.prime, key: "prime", label: "Prime", short: "Prime", tone: "muted", sample: "daily" },
    { ...rates.sofr, key: "sofr", label: "SOFR", short: "SOFR", tone: "faint", sample: "daily" },
  ];
  const annotations = [
    ...fomcAnnotations(target),
    ...rules.EVENTS.map((e) => ({ date: e.date, label: e.label, kind: "event" })),
  ];
  const sofr = ctx.rates.find((r) => r.key === "sofr");
  const prime = ctx.rates.find((r) => r.key === "prime");
  const said = [
    isNum(ust.value) ? `the 10-year Treasury was ${pctOf(ust.value)}` : null,
    isNum(prime.value) ? `prime was ${pctOf(prime.value)}` : null,
    isNum(sofr.value) ? `SOFR was ${pctOf(sofr.value)}` : null,
    ctx.target ? `the federal funds target range was ${pctOf(ctx.target.lower)} to ${pctOf(ctx.target.upper)}` : null,
  ].filter(Boolean);
  timeseries.draw($("rates-chart"), {
    series: lines,
    bands: [band],
    end: ctx.asOf,
    months: 24,
    annotations,
    marker: ctx.asOf,
    yFormat: (v) => `${v}%`,
    zero: true,
    label: `Line chart of daily rates for the 24 months ending ${format.longDate(ctx.asOf)}.${said.length ? ` On that date ${said.join(", ")}.` : ""}`,
  });
  cite.fillSourceLine($("rates-source"), app.data.manifest, ["h15", "effr", "sofr"]);
}

const LOAN_FIGURES = [
  { key: "rate_w", label: "Average note rate", note: "Weighted by loan amount", fmt: (v) => format.pct(v / 100) },
  { key: "spread_w_bp", label: "Spread over Treasury", note: "Weighted, over the term-matched H.15 yield", fmt: (v) => format.bp(v / 100) },
  { key: "dscr_ncf_med", label: "Debt service coverage", note: "Median, underwritten net cash flow", fmt: (v) => `${v.toFixed(2)}x` },
  { key: "ltv_w", label: "Loan-to-value", note: "Weighted, whole loan over appraised value", fmt: (v) => format.pct(v, 1) },
  { key: "debt_yield_med", label: "Debt yield", note: "Median, underwritten NOI over loan amount", fmt: (v) => format.pct(v, 1) },
  { key: "io_share", label: "Interest only", note: "Share of loans with no amortization", fmt: (v) => format.pct(v, 0) },
  { key: "amort_med_months", label: "Amortization", note: "Median, amortizing loans", fmt: (v) => years(v) },
  { key: "term_med_months", label: "Loan term", note: "Median", fmt: (v) => years(v) },
];

function renderLoans(ctx) {
  const l = ctx.loans;
  const noun = rules.LOAN_NOUN[ctx.type];
  const ending = monthName(l.through);
  if (!l.thin && isNum(l.rate_w)) {
    $("loans-title").textContent = isNum(l.spread_w_bp)
      ? `New ${noun} averaged a ${pctOf(l.rate_w)} note rate, ${Math.round(l.spread_w_bp)} basis points over Treasuries`
      : `New ${noun} averaged a ${pctOf(l.rate_w)} note rate`;
  } else {
    $("loans-title").textContent = `Too few new ${noun} to report in this window`;
  }
  $("loans-dek").textContent = `New loans originated ${monthName(l.start)} through ${ending}, from commercial mortgage-backed securities filings with the SEC. Securitized loans skew toward larger, financeable property.`;

  const count = $("loans-count");
  count.replaceChildren(el("span", { class: "num" }, plural(l.n, "loan")));
  const amount = millions(l.amount);
  if (amount && l.n > 0) count.append(`, ${amount} in total`);
  count.append(".");
  if (l.thin) count.append(" ", el("span", { class: "thin" }, "Thin sample"));
  if (l.preliminary) count.append(" ", el("span", { class: "prelim" }, "Preliminary"));

  const box = $("loans-figures");
  if (l.thin) {
    box.hidden = true;
    $("loans-thin").hidden = false;
    $("loans-thin").textContent = `Fewer than ${rules.THIN_LOANS} new loans fall in this three-month window, so the figures are not shown. The panels below show each type's history.`;
  } else {
    $("loans-thin").hidden = true;
    box.hidden = false;
    if (!box.children.length) {
      for (const f of LOAN_FIGURES) {
        const div = el("div", { class: "figure" });
        div.append(el("dt", {}, f.label), el("dd", { class: "figure-value", "data-key": f.key }), el("dd", { class: "figure-note" }, f.note));
        box.append(div);
      }
    }
    for (const f of LOAN_FIGURES) {
      const node = box.querySelector(`[data-key="${f.key}"]`);
      const value = isNum(l[f.key]) ? l[f.key] : null;
      const missing = f.key === "amort_med_months" && l.io_share === 1 ? "Interest only" : "Not reported";
      if (f.key.endsWith("_months")) {
        // Terms read in years; easing them would show odd fractions.
        node.__value = null;
        node.textContent = value === null ? missing : f.fmt(value);
      } else {
        setFigure(node, value, (v) => (isNum(v) ? f.fmt(v) : missing));
      }
    }
  }
  renderMultiples(ctx);
  cite.fillSourceLine($("loans-source"), app.data.manifest, ["sec", "h15"]);
}

function renderMultiples(ctx) {
  const metric = app.metric;
  const isRate = metric === "rate_w";
  const fmt = isRate ? (v) => format.pct(v / 100, 1) : (v) => `${Math.round(v)} bp`;
  const first = app.data.loans.months[0];
  $("multiples-title").textContent = `${isRate ? "Average note rate" : "Spread over Treasury"} by property type, ${monthName(first)} to ${monthName(ctx.month)}`;
  for (const b of document.querySelectorAll("#metric-toggle button")) {
    b.setAttribute("aria-pressed", String(b.dataset.metric === metric));
  }
  const selected = state.typeLabel(ctx.type);
  multiples.draw($("loan-multiples"), {
    loans: app.data.loans,
    metric,
    highlight: ctx.type,
    end: ctx.month,
    format: fmt,
    label: `Small multiple line charts of the ${isRate ? "average note rate" : "spread over Treasury"} on new securitized loans, one panel per property type, over the three-month window ending each month. ${selected} is highlighted. Windows with fewer than ${rules.THIN_LOANS} loans are left blank.`,
  });
}

function renderLending(ctx) {
  const own = ctx.lending.find((r) => r.words === (ctx.sloos && ctx.sloos.kind)) || ctx.lending[1];
  const v = own.standards;
  $("lending-title").textContent = !isNum(v)
    ? "The Senior Loan Officer survey has no value for this date"
    : v > 0 ? `A net ${format.pct(v / 100, 1)} of banks tightened standards on ${own.words} loans`
      : v < 0 ? `A net ${format.pct(-v / 100, 1)} of banks eased standards on ${own.words} loans`
        : `Banks reported no net change in standards on ${own.words} loans`;
  $("lending-dek").textContent = own.date
    ? `Federal Reserve Senior Loan Officer Opinion Survey, latest survey on or before the effective date, dated to the end of the survey month: ${format.longDate(own.date)}. Net percent is the share of banks reporting tighter standards (or stronger demand) less the share reporting the opposite.`
    : "Federal Reserve Senior Loan Officer Opinion Survey. Net percent is the share of banks reporting tighter standards (or stronger demand) less the share reporting the opposite.";

  const label = { construction: "Construction and land development", nonres: "Nonfarm nonresidential", multifamily: "Multifamily" };
  const body = $("lending-table").querySelector("tbody");
  body.replaceChildren(...ctx.lending.map((r) => {
    const tr = el("tr", r === own ? { class: "is-selected" } : {});
    tr.append(el("th", { scope: "row" }, label[r.kind]));
    tr.append(el("td", { class: "num" }, isNum(r.standards) ? format.pct(r.standards / 100, 1) : NA));
    tr.append(el("td", { class: "num" }, isNum(r.demand) ? format.pct(r.demand / 100, 1) : NA));
    const run = isNum(r.standards) && r.streak > 0 && r.standards !== 0
      ? `${r.streakAtStart ? "At least " : ""}${plural(r.streak, "quarter")} ${r.standards > 0 ? "tightening" : "easing"}`
      : NA;
    tr.append(el("td", { class: "num" }, isNum(r.standards) ? (r.standards === 0 ? "No net change" : run) : NA));
    return tr;
  }));

  const { sloos } = app.data;
  const tone = (k) => (k === own.kind ? "accent" : "muted");
  const short = { construction: "Construction", nonres: "Nonresidential", multifamily: "Multifamily" };
  timeseries.draw($("lending-chart"), {
    series: ["construction", "nonres", "multifamily"].map((k) => ({
      ...sloos[`std_${k}`], key: k, label: short[k], short: short[k], tone: tone(k), sample: "points",
      valueFormat: (x) => format.pct(x / 100, 1),
    })),
    start: "2016-01-01",
    end: ctx.monthEnd,
    yFormat: (x) => `${x}%`,
    zero: true,
    height: 280,
    label: `Line chart of the net percent of banks tightening standards, by loan category, quarterly from 2016 to ${format.longDate(ctx.monthEnd)}. ${short[own.kind]} is highlighted${isNum(v) ? ` at ${format.pct(v / 100, 1)}` : ""}.`,
  });
  cite.fillSourceLine($("lending-source"), app.data.manifest, ["sloos"]);
}

function renderDistress(ctx) {
  const d = ctx.distress[0];
  $("distress-title").textContent = isNum(d.value)
    ? `Bank delinquency on commercial real estate loans was ${pctOf(d.value)}${isNum(d.change12) ? `, ${rules.moveWords(d.change12)}` : ""}`
    : "Bank delinquency was not published for this date";
  $("distress-dek").textContent = `All commercial banks, seasonally adjusted, quarterly.${d.date ? ` Latest quarter on or before the effective date: ${format.longDate(d.date)}.` : ""}`;
  const body = $("distress-table").querySelector("tbody");
  body.replaceChildren(...ctx.distress.map((r) => {
    const tr = el("tr");
    tr.append(el("th", { scope: "row" }, r.label));
    tr.append(el("td", { class: "num" }, r.date ? format.longDate(r.date) : NA));
    tr.append(el("td", { class: "num" }, pctOf(r.value)));
    tr.append(el("td", { class: "num" }, signedBp(r.change12)));
    return tr;
  }));
  const { chgdel } = app.data;
  timeseries.draw($("distress-chart"), {
    series: [
      { ...chgdel.cre_delinquency, key: "del", label: "Delinquency", short: "Delinquency", tone: "accent", sample: "points" },
      { ...chgdel.cre_chargeoff, key: "co", label: "Charge-offs", short: "Charge-offs", tone: "muted", sample: "points" },
    ],
    start: "2016-01-01",
    end: ctx.monthEnd,
    yFormat: (x) => `${x}%`,
    zero: true,
    height: 260,
    label: `Line chart of the delinquency and charge-off rates on bank commercial real estate loans, quarterly from 2016 to ${format.longDate(ctx.monthEnd)}.${isNum(d.value) ? ` Delinquency was ${pctOf(d.value)}.` : ""}`,
  });
  cite.fillSourceLine($("distress-source"), app.data.manifest, ["chgdel"]);
}

const PPI_FOR_TYPE = { office: "office", industrial: "industrial" };

function renderConstruction(ctx) {
  const key = PPI_FOR_TYPE[ctx.type] || "inputs";
  const lead = ctx.construction.find((r) => r.key === key);
  const what = key === "inputs" ? "Prices of goods used in new construction" : `Prices for new ${lead.label.toLowerCase()} building construction`;
  if (isNum(lead.change12) && lead.date) {
    const r = lead.change12;
    const verb = Math.abs(r) < 0.0005 ? "were unchanged" : r > 0 ? `rose ${format.pct(r, 1)}` : `fell ${format.pct(-r, 1)}`;
    $("construction-title").textContent = `${what} ${verb} in the 12 months to ${monthName(lead.date)}`;
  } else {
    $("construction-title").textContent = `${what}: no 12-month change published for this date`;
  }
  const start = series.shiftMonths(ctx.monthEnd, -24);
  $("construction-dek").textContent = `Producer price indexes. The chart rebases each index to 100 at its first value on or after ${format.longDate(start)}.`;

  const body = $("construction-table").querySelector("tbody");
  body.replaceChildren(...ctx.construction.map((r) => {
    const tr = el("tr", r.key === key ? { class: "is-selected" } : {});
    tr.append(el("th", { scope: "row" }, r.label));
    tr.append(el("td", { class: "num" }, r.date ? monthName(r.date) : NA));
    tr.append(el("td", { class: "num" }, isNum(r.value) ? r.value.toFixed(1) : NA));
    tr.append(el("td", { class: "num" }, signedPct(r.change12)));
    return tr;
  }));

  const { ppi } = app.data;
  const rebased = ctx.construction.map((r) => {
    const pts = series.between(ppi[r.key], start, ctx.monthEnd);
    const base = (pts.find((p) => isNum(p.value)) || {}).value;
    return {
      key: r.key,
      label: r.label,
      short: r.label === "Construction inputs" ? "Inputs" : r.label,
      tone: r.key === key ? "accent" : "muted",
      sample: "points",
      dates: pts.map((p) => p.date),
      values: pts.map((p) => (isNum(p.value) && isNum(base) ? (p.value / base) * 100 : null)),
      valueFormat: (x) => x.toFixed(1),
    };
  });
  timeseries.draw($("construction-chart"), {
    series: rebased,
    end: ctx.monthEnd,
    months: 24,
    yFormat: (x) => `${x}`,
    height: 300,
    label: `Line chart of six producer price indexes for construction, rebased to 100, for the 24 months ending ${format.longDate(ctx.monthEnd)}. ${lead.label}${isNum(lead.change12) ? ` changed ${signedPct(lead.change12)} over 12 months` : " has no 12-month change"}.`,
  });
  cite.fillSourceLine($("construction-source"), app.data.manifest, ["ppi"]);
}

function renderCite() {
  $("cite-text").textContent = cite.line({ date: app.sel.date, type: app.sel.type, v: app.v });
}

function render() {
  const ctx = rules.context(app.data, app.sel);
  syncControls();
  renderMeta(ctx);
  renderSummary(ctx);
  renderRates(ctx);
  renderLoans(ctx);
  renderLending(ctx);
  renderDistress(ctx);
  renderConstruction(ctx);
  renderCite();
  document.title = `Effective Date: ${state.typeLabel(ctx.type)} market conditions as of ${format.monthEnd(ctx.month)}`;
}

// ---------- Wiring ----------

async function applySearch(search) {
  const versionChoice = state.resolveVersion(new URLSearchParams(search).get("v"), app.versions);
  if (!app.data || versionChoice.v !== app.v) {
    app.data = await data.load(versionChoice.v);
    app.v = versionChoice.v;
    fillControls();
  }
  const read = state.read(search, app.versions, range());
  app.sel = { date: read.date, type: read.type };
  const newer = versionChoice.note && versionChoice.v !== app.versions[0];
  showNote(read.note, newer);
  render();
}

function navigate() {
  const next = state.write({ date: app.sel.date, type: app.sel.type, v: app.v });
  if (next !== location.search) history.pushState(null, "", next);
  render();
}

async function start() {
  const status = $("load-status");
  try {
    app.versions = await data.versions();
    await applySearch(location.search);
    // Put the full state in the address bar so the link reproduces the view.
    history.replaceState(null, "", state.write({ date: app.sel.date, type: app.sel.type, v: app.v }));
    document.body.classList.remove("is-loading");
    status.textContent = "";
  } catch (err) {
    status.textContent = "The data did not load. Reload the page to try again.";
    console.error(err);
    return;
  }
  $("type-select").addEventListener("change", (e) => { app.sel.type = e.target.value; navigate(); });
  $("date-select").addEventListener("change", (e) => { app.sel.date = e.target.value; navigate(); });
  for (const b of document.querySelectorAll("#metric-toggle button")) {
    b.addEventListener("click", () => {
      app.metric = b.dataset.metric;
      renderMultiples(rules.context(app.data, app.sel));
    });
  }
  window.addEventListener("popstate", () => { applySearch(location.search); });
  const refit = () => { fitSelect($("type-select")); fitSelect($("date-select")); };
  document.fonts.ready.then(refit);
  window.addEventListener("resize", refit);
  cite.mount({ textEl: $("cite-text"), copyButton: $("cite-copy"), printButton: $("print"), statusEl: $("cite-status") });
}

start();
