// Expense benchmarks page controller. Filters live in the URL; nothing else
// does. Every figure comes from stats over the rows that pass the filters,
// and below MIN_PROPERTIES a figure shows only its count.

import * as format from "./format.js";
import * as state from "./state.js";
import * as data from "./data.js";
import * as stats from "./stats.js";
import * as cite from "./cite.js";
import * as strip from "./charts/strip.js";

const $ = (id) => document.getElementById(id);
const QS = [0.25, 0.5, 0.75];
const properties = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "property" : "properties"}`;
const BASIS_WORDS = { U: "underwritten basis", A: "actual basis" };

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

const app = { versions: [], v: null, manifest: null, cols: null, years: null, defaultEnd: null, sel: null };

// ---------- Words for the selection ----------

const yearsText = (end) => `${end - 2} to ${end}`;
const typeNoun = (type) => (type === "all" ? "" : `${state.typeLabel(type).toLowerCase()} `);

function whereText(sel) {
  if (sel.state) return `in ${state.STATE_NAMES[sel.state]}`;
  if (sel.region !== "all") return `in the ${state.regionLabel(sel.region)}`;
  return "nationwide";
}

// "Multifamily, South, 100 to 249 units, underwritten basis, 2023 to 2025".
function scopeText(sel) {
  const parts = [state.typeLabel(sel.type) === "All" ? "All property types" : state.typeLabel(sel.type)];
  parts.push(sel.state ? state.STATE_NAMES[sel.state] : sel.region === "all" ? "Nationwide" : state.regionLabel(sel.region));
  if (sel.size) parts.push(state.sizeLabel(sel.type, sel.size));
  parts.push(BASIS_WORDS[sel.basis], yearsText(sel.end));
  return parts.join(", ");
}

// The filter object stats.filter takes, from the URL selection.
function filterOf(sel, overrides = {}) {
  return {
    type: sel.type,
    region: sel.region === "all" ? null : state.regionLabel(sel.region),
    state: sel.state,
    size_band: sel.size,
    basis: sel.basis,
    years: [sel.end - 2, sel.end],
    ...overrides,
  };
}

// States in the selected region with enough properties to show, by name.
function stateOptions(sel) {
  if (sel.region === "all") return [];
  const rows = stats.filter(app.cols, filterOf(sel, { state: null }));
  return [...stats.countBy(app.cols.state, rows)]
    .filter(([code, n]) => state.STATE_NAMES[code] && stats.visibleCell(n))
    .map(([code]) => code)
    .sort((a, b) => state.STATE_NAMES[a].localeCompare(state.STATE_NAMES[b]));
}

// ---------- Controls ----------

function fillStatic() {
  const [first, last] = app.years;
  const generatedYear = Number((app.manifest.generated || "").slice(0, 4)) || Infinity;
  const ends = [];
  for (let end = last; end >= first + 2; end -= 1) ends.push(end);
  $("years-select").replaceChildren(...ends.map((end) => el("option", { value: String(end) },
    end >= generatedYear ? `${yearsText(end)}, ${end} to date` : yearsText(end))));
  $("type-select").replaceChildren(...state.TYPES.map((t) => el("option", { value: t.slug }, t.label)));
  $("region-select").replaceChildren(el("option", { value: "all" }, "Nationwide"),
    ...state.REGIONS.map((r) => el("option", { value: r.slug }, r.label)));
}

function syncControls(states) {
  const { sel } = app;
  $("years-select").value = String(sel.end);
  $("type-select").value = sel.type;
  $("region-select").value = sel.region;

  $("state-filter").hidden = states.length === 0;
  $("state-select").replaceChildren(el("option", { value: "" }, `All of the ${state.regionLabel(sel.region) || "region"}`),
    ...states.map((code) => el("option", { value: code }, state.STATE_NAMES[code])));
  $("state-select").value = sel.state || "";

  const bands = state.sizeBands(sel.type);
  $("size-filter").hidden = bands.length === 0;
  $("size-select").replaceChildren(el("option", { value: "" }, "All sizes"),
    ...bands.map((b) => el("option", { value: b }, state.sizeLabel(sel.type, b))));
  $("size-select").value = sel.size || "";

  for (const b of document.querySelectorAll("#basis-toggle button")) {
    b.setAttribute("aria-pressed", String(b.dataset.basis === sel.basis));
  }
}

function showNote(text) {
  const note = $("state-note");
  note.textContent = text || "";
  note.hidden = !text;
}

// ---------- Sections ----------

// The count under a figure, with the thin label and note when it is hidden.
function fillCount(countEl, hiddenEl, n, what) {
  countEl.replaceChildren(el("span", { class: "num" }, properties(n)), what ? `. ${what}` : ".");
  const shown = stats.visibleCell(n);
  if (!shown) countEl.append(" ", el("span", { class: "thin" }, "Too few to show."));
  hiddenEl.hidden = shown;
  if (!shown) {
    hiddenEl.textContent = `Fewer than ${stats.MIN_PROPERTIES} properties match these filters, so the figure is not shown. Choose all sizes, a whole region or a wider set of years to see one.`;
  }
  return shown;
}

// Empty a chart and drop its options, so its resize watcher has nothing to redraw.
function clearChart(box) {
  delete box.__chartOpts;
  box.replaceChildren();
  box.removeAttribute("role");
  box.removeAttribute("aria-label");
}

function quartileWords(unit, q) {
  return `25th percentile ${strip.formatValue(unit, q[0])}, median ${strip.formatValue(unit, q[1])}, 75th percentile ${strip.formatValue(unit, q[2])}`;
}

function renderHeadline(sel, n, q) {
  const years = yearsText(sel.end);
  const where = whereText(sel);
  let text;
  if (stats.visibleCell(n)) {
    const cents = Math.round(q[1] * 100);
    const subject = sel.type === "all" ? "Commercial property expenses" : `${state.typeLabel(sel.type)} expenses`;
    text = `${subject} ${where} ran ${cents} ${cents === 1 ? "cent" : "cents"} of every revenue dollar, ${years}`;
  } else {
    text = `Too few securitized ${typeNoun(sel.type)}properties ${where} to report, ${years}`;
  }
  $("headline").textContent = text;
  const size = sel.size ? `, ${state.sizeLabel(sel.type, sel.size)}` : "";
  $("headline-dek").textContent = stats.visibleCell(n)
    ? `The median operating expense ratio of securitized ${typeNoun(sel.type)}properties ${where}${size}, ${BASIS_WORDS[sel.basis]}, ${years}. The ratio is operating expenses over total revenue.`
    : `${properties(n)} match${n === 1 ? "es" : ""} these filters${size}, ${BASIS_WORDS[sel.basis]}. A median needs at least ${stats.MIN_PROPERTIES}.`;
}

function renderRatio(sel, values, q) {
  const unit = "ratio";
  const shown = fillCount($("ratio-count"), $("ratio-hidden"), values.length, `${scopeText(sel)}.`);
  const box = $("ratio-chart");
  if (!shown) {
    $("ratio-title").textContent = "Too few properties to show the expense ratio";
    $("ratio-dek").textContent = "Operating expenses over total revenue, one dot per property.";
    clearChart(box);
    return;
  }
  $("ratio-title").textContent = `The middle half of properties spent ${format.pct(q[0], 1)} to ${format.pct(q[2], 1)} of revenue on operating expenses`;
  $("ratio-dek").textContent = "Operating expenses over total revenue, one dot per property. The shaded band runs from the 25th to the 75th percentile; the brick line is the median.";
  strip.draw(box, {
    values, quartiles: q, unit,
    label: `Strip plot of the expense ratio for ${properties(values.length)}: ${quartileWords(unit, q)}.`,
  });
}

function renderPerUnit(sel, rows) {
  const per = state.perUnitLabel(sel.type);
  const box = $("unit-chart");
  const beyondNote = $("unit-beyond");
  beyondNote.hidden = true;
  if (!per) {
    $("unit-kicker").textContent = "Expenses per square foot, unit or room";
    $("unit-title").textContent = "Pick a property type to see expenses per square foot, unit or room";
    $("unit-dek").textContent = "Property types are sized differently, so expenses per unit compare only within one type.";
    $("unit-count").replaceChildren();
    $("unit-hidden").hidden = true;
    clearChart(box);
    return;
  }
  const unit = state.measureOf(sel.type);
  const values = stats.pick(app.cols.per_unit, rows);
  const q = stats.quantiles(values, QS);
  $("unit-kicker").textContent = `Expenses ${per}`;
  const shown = fillCount($("unit-count"), $("unit-hidden"), values.length, `${scopeText(sel)}. Properties with no reported size are left out.`);
  if (!shown) {
    $("unit-title").textContent = `Too few properties to show expenses ${per}`;
    $("unit-dek").textContent = `Annual operating expenses ${per}, one dot per property.`;
    clearChart(box);
    return;
  }
  $("unit-title").textContent = `The median property spent ${strip.formatValue(unit, q[1])} ${per} on operating expenses`;
  $("unit-dek").textContent = `Annual operating expenses ${per}, one dot per property. The shaded band runs from the 25th to the 75th percentile.`;
  const out = strip.draw(box, {
    values, quartiles: q, unit,
    label: `Strip plot of annual operating expenses ${per} for ${properties(values.length)}: ${quartileWords(unit, q)}.`,
  });
  const parts = [];
  if (out.beyond) parts.push(`${properties(out.beyond)} above ${out.edge} ${per} ${out.beyond === 1 ? "is" : "are"} drawn at the right edge.`);
  if (out.below) parts.push(`${properties(out.below)} below ${out.low} ${per} ${out.below === 1 ? "is" : "are"} drawn at the left edge.`);
  if (parts.length) {
    beyondNote.hidden = false;
    beyondNote.textContent = `${parts.join(" ")} The scale runs from the 2.5th to the 97.5th percentile.`;
  }
}

function renderRegions(sel) {
  const box = $("regions");
  const unit = "ratio";
  const panels = state.REGIONS.map((r) => {
    const rows = stats.filter(app.cols, filterOf(sel, { region: r.label, state: null }));
    const values = stats.pick(app.cols.ratio, rows);
    return { ...r, values, q: stats.quantiles(values, QS) };
  });
  if (box.children.length !== panels.length) {
    box.replaceChildren(...panels.map((p) => {
      const div = el("div", { class: "region", "data-region": p.slug });
      div.append(el("h3", { class: "region-title" }, p.label), el("p", { class: "count-line" }), el("p", { class: "hidden-note" }), el("div", { class: "chart-box" }));
      return div;
    }));
  }
  for (const p of panels) {
    const div = box.querySelector(`[data-region="${p.slug}"]`);
    const selected = sel.region === p.slug;
    div.classList.toggle("is-selected", selected);
    const [count, note, chart] = [div.querySelector(".count-line"), div.querySelector(".hidden-note"), div.querySelector(".chart-box")];
    const shown = fillCount(count, note, p.values.length, "");
    if (shown) {
      note.hidden = true;
      strip.draw(chart, {
        values: p.values, quartiles: p.q, unit, compact: true, domain: [0, 1],
        label: `Strip plot of the expense ratio in the ${p.label}, ${properties(p.values.length)}: ${quartileWords(unit, p.q)}.`,
      });
    } else {
      note.textContent = "Too few properties to show.";
      clearChart(chart);
    }
  }
  const visible = panels.filter((p) => stats.visibleCell(p.values.length)).sort((a, b) => a.q[1] - b.q[1]);
  const lo = visible[0];
  const hi = visible[visible.length - 1];
  $("regions-title").textContent = visible.length >= 2
    ? `Median expense ratios ran from ${format.pct(lo.q[1], 1)} in the ${lo.label} to ${format.pct(hi.q[1], 1)} in the ${hi.label}`
    : "Expense ratio by region";
  const size = sel.size ? `, ${state.sizeLabel(sel.type, sel.size)}` : "";
  // Rows with no state, or a state outside the four regions, count nationwide only.
  const national = stats.filter(app.cols, filterOf(sel, { region: null, state: null })).length;
  const unplaced = national - panels.reduce((sum, p) => sum + p.values.length, 0);
  const unplacedText = unplaced > 0
    ? ` ${properties(unplaced)} with no reported state, or one outside the 50 states and DC, ${unplaced === 1 ? "is" : "are"} counted nationwide only.`
    : "";
  $("regions-dek").textContent = `Securitized ${typeNoun(sel.type)}properties by Census region${size}, ${BASIS_WORDS[sel.basis]}, ${yearsText(sel.end)}. All four share one scale.${sel.region !== "all" ? ` The ${state.regionLabel(sel.region)} is the selected region.` : ""}${unplacedText}`;
}

function renderMeta(sel) {
  const meta = $("selector-meta");
  const generatedYear = Number((app.manifest.generated || "").slice(0, 4));
  const through = app.manifest.data_through && app.manifest.data_through.sec;
  const partial = generatedYear && sel.end >= generatedYear;
  meta.hidden = !partial;
  meta.textContent = partial
    ? `${generatedYear} is not over. Its figures include filings${through ? ` through ${format.longDate(through)}` : " to date"}, so they will change.`
    : "";
}

function render() {
  const { sel } = app;
  const states = stateOptions(sel);
  syncControls(states);
  const rows = stats.filter(app.cols, filterOf(sel));
  const ratios = stats.pick(app.cols.ratio, rows);
  const q = stats.quantiles(ratios, QS);
  renderMeta(sel);
  renderHeadline(sel, ratios.length, q);
  renderRatio(sel, ratios, q);
  renderPerUnit(sel, rows);
  renderRegions(sel);
  const source = cite.expenseSource(app.manifest);
  for (const id of ["ratio-source", "unit-source", "regions-source"]) $(id).textContent = source;
  $("cite-text").textContent = cite.expensesLine({ ...sel, v: app.v }, scopeText(sel));
  document.title = `Effective Date: operating expenses, ${scopeText(sel)}`;
}

// ---------- Wiring ----------

async function applySearch(search) {
  const choice = state.resolveVersion(new URLSearchParams(search).get("v"), app.versions);
  if (!app.cols || choice.v !== app.v) {
    const files = await data.load(choice.v, ["manifest", "expenses"]);
    app.v = choice.v;
    app.manifest = files.manifest;
    app.cols = files.expenses.columns;
    app.years = files.expenses.years;
    app.defaultEnd = Math.max(app.years[0] + 2, state.latestFullYear(app.manifest.generated, app.years));
    fillStatic();
  }
  const read = state.readExpenses(search, app.versions, { years: app.years, defaultEnd: app.defaultEnd });
  const { note, v, ...sel } = read;
  app.sel = sel;
  const notes = note ? [note] : [];
  if (sel.state && !stateOptions(sel).includes(sel.state)) {
    notes.push(`${state.STATE_NAMES[sel.state] || "That state"} has fewer than ${stats.MIN_PROPERTIES} properties for these filters, so the whole region is shown.`);
    app.sel.state = null;
  }
  showNote(notes.join(" "));
  render();
}

function navigate() {
  const next = state.writeExpenses({ ...app.sel, v: app.v });
  if (next !== location.search) history.pushState(null, "", next);
  showNote("");
  render();
}

function onFilter(id, apply) {
  $(id).addEventListener("change", (e) => {
    apply(e.target.value);
    const bands = state.sizeBands(app.sel.type);
    if (!bands.includes(app.sel.size)) app.sel.size = null;
    if (app.sel.state && !stateOptions(app.sel).includes(app.sel.state)) app.sel.state = null;
    navigate();
  });
}

async function start() {
  const status = $("load-status");
  try {
    app.versions = await data.versions();
    await applySearch(location.search);
    history.replaceState(null, "", state.writeExpenses({ ...app.sel, v: app.v }));
    document.body.classList.remove("is-loading");
    status.textContent = "";
  } catch (err) {
    status.textContent = "The data did not load. Reload the page to try again.";
    console.error(err);
    return;
  }
  onFilter("years-select", (v) => { app.sel.end = Number(v); });
  onFilter("type-select", (v) => { app.sel.type = v; });
  onFilter("region-select", (v) => { app.sel.region = v; app.sel.state = null; });
  onFilter("state-select", (v) => { app.sel.state = v || null; });
  onFilter("size-select", (v) => { app.sel.size = v || null; });
  for (const b of document.querySelectorAll("#basis-toggle button")) {
    b.addEventListener("click", () => {
      app.sel.basis = b.dataset.basis;
      if (app.sel.state && !stateOptions(app.sel).includes(app.sel.state)) app.sel.state = null;
      navigate();
    });
  }
  window.addEventListener("popstate", () => {
    applySearch(location.search).catch((err) => {
      status.textContent = "The data did not load. Reload the page to try again.";
      console.error(err);
    });
  });
  cite.mount({ textEl: $("cite-text"), copyButton: $("cite-copy"), printButton: $("print"), statusEl: $("cite-status") });
}

start();
