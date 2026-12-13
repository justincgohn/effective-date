// Expense benchmarks page controller. Filters live in the URL; nothing else
// does. Every figure comes from stats over the rows that pass the filters,
// and below MIN_PROPERTIES a figure shows only its count.

import * as format from "./format.js";
import * as state from "./state.js";
import * as data from "./data.js";
import * as stats from "./stats.js";
import * as cite from "./cite.js";
import * as strip from "./charts/strip.js";
import * as compare from "./compare.js";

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

const app = { versions: [], v: null, manifest: null, cols: null, years: null, defaultEnd: null, sel: null, panel: null };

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

// Chart title words: "at the 48th percentile of 215 properties like it",
// or "above all 215 properties like it" for a subject past every one.
function standing(pct, place, n) {
  if (place) return `${place} all ${properties(n)} like it`;
  return `${compare.placeWords(pct, null)} of ${properties(n)} like it`;
}

// cmp: a compare result with enough properties, or null for the page filters.
function renderRatio(sel, values, q, cmp) {
  const unit = "ratio";
  $("ratio-kicker").textContent = cmp ? "Expense ratio, subject and comparison set" : "Expense ratio";
  const scope = cmp ? `Comparison set: ${compare.setScope(cmp)}` : scopeText(sel);
  const shown = fillCount($("ratio-count"), $("ratio-hidden"), values.length, `${scope}.`);
  const box = $("ratio-chart");
  if (!shown) {
    $("ratio-title").textContent = "Too few properties to show the expense ratio";
    $("ratio-dek").textContent = "Operating expenses over total revenue, one dot per property.";
    clearChart(box);
    return;
  }
  const dek = "Operating expenses over total revenue, one dot per property. The shaded band runs from the 25th to the 75th percentile; the brick line is the median.";
  if (cmp) {
    const ratio = format.pct(cmp.subject.ratio, 1);
    $("ratio-title").textContent = `The subject’s expense ratio of ${ratio} falls ${standing(cmp.ratioPct, cmp.ratioPlace, values.length)}`;
    $("ratio-dek").textContent = `${dek} The slate blue diamond is the subject.`;
  } else {
    $("ratio-title").textContent = `The middle half of ${typeNoun(sel.type)}properties ${whereText(sel)} spent ${format.pct(q[0], 1)} to ${format.pct(q[2], 1)} of revenue on operating expenses, ${yearsText(sel.end)}`;
    $("ratio-dek").textContent = dek;
  }
  const subjectWords = cmp ? ` The subject is at ${format.pct(cmp.subject.ratio, 1)}, ${compare.placeWords(cmp.ratioPct, cmp.ratioPlace)}.` : "";
  strip.draw(box, {
    values, quartiles: q, unit,
    subject: cmp ? { value: cmp.subject.ratio, label: "Subject" } : undefined,
    label: `Strip plot of the expense ratio for ${properties(values.length)}: ${quartileWords(unit, q)}.${subjectWords}`,
  });
}

function renderPerUnit(sel, rows, cmp) {
  // The compare panel's type drives the comparison set, so it sets the unit.
  const type = cmp ? cmp.subject.type : sel.type;
  const per = state.perUnitLabel(type);
  const box = $("unit-chart");
  const beyondNote = $("unit-beyond");
  beyondNote.hidden = true;
  // With no type picked, the exhibit is only a prompt; print.css hides it.
  const section = box.closest(".exhibit");
  section.toggleAttribute("data-empty", !per);
  if (!per) {
    $("unit-kicker").textContent = "Expenses per square foot, unit or room";
    $("unit-title").textContent = "Pick a property type to see expenses per square foot, unit or room";
    $("unit-dek").textContent = "Property types are sized differently, so expenses per unit compare only within one type.";
    $("unit-count").replaceChildren();
    $("unit-hidden").hidden = true;
    clearChart(box);
    return;
  }
  const unit = state.measureOf(type);
  const values = stats.pick(app.cols.per_unit, rows);
  const q = stats.quantiles(values, QS);
  const subjectValue = cmp ? cmp.subject.perUnit : null;
  const ranked = subjectValue !== null && typeof cmp.perUnitPct === "number";
  $("unit-kicker").textContent = cmp ? `Expenses ${per}, subject and comparison set` : `Expenses ${per}`;
  const scope = cmp ? `Comparison set: ${compare.setScope(cmp)}` : scopeText(sel);
  const shown = fillCount($("unit-count"), $("unit-hidden"), values.length, `${scope}. Properties with no usable size are left out.`);
  if (!shown) {
    $("unit-title").textContent = `Too few properties to show expenses ${per}`;
    $("unit-dek").textContent = `Annual operating expenses ${per}, one dot per property.`;
    clearChart(box);
    return;
  }
  const dek = `Annual operating expenses ${per}, one dot per property. The shaded band runs from the 25th to the 75th percentile.`;
  const amount = ranked ? `${strip.formatValue(unit, subjectValue)} ${per}` : "";
  if (ranked) {
    $("unit-title").textContent = `The subject’s expenses of ${amount} fall ${standing(cmp.perUnitPct, cmp.perUnitPlace, values.length)}`;
    $("unit-dek").textContent = `${dek} The slate blue diamond is the subject.`;
  } else {
    $("unit-title").textContent = `The median ${typeNoun(type)}property ${cmp ? "in the comparison set" : whereText(sel)} spent ${strip.formatValue(unit, q[1])} ${per} on operating expenses, ${yearsText(sel.end)}`;
    $("unit-dek").textContent = cmp && subjectValue === null
      ? `${dek} Enter the subject’s size to mark it here.`
      : dek;
  }
  // The scale stays clipped to the set's 2.5th to 97.5th percentile; a
  // subject outside it is pinned at the edge with its value labeled.
  const domain = ranked ? strip.domainFor(unit, values) : undefined;
  const out = strip.draw(box, {
    values, quartiles: q, unit, domain,
    subject: ranked ? { value: subjectValue, label: "Subject" } : undefined,
    label: `Strip plot of annual operating expenses ${per} for ${properties(values.length)}: ${quartileWords(unit, q)}.${ranked ? ` The subject is at ${amount}, ${compare.placeWords(cmp.perUnitPct, cmp.perUnitPlace)}.` : ""}`,
  });
  const parts = [];
  if (out.beyond) parts.push(`${properties(out.beyond)} above ${out.edge} ${per} ${out.beyond === 1 ? "is" : "are"} drawn at the right edge.`);
  if (out.below) parts.push(`${properties(out.below)} below ${out.low} ${per} ${out.below === 1 ? "is" : "are"} drawn at the left edge.`);
  if (ranked && domain && subjectValue > domain[1]) parts.push(`The subject, at ${amount}, is above the scale and drawn at the right edge.`);
  if (ranked && domain && subjectValue < domain[0]) parts.push(`The subject, at ${amount}, is below the scale and drawn at the left edge.`);
  if (parts.length) {
    beyondNote.hidden = false;
    beyondNote.textContent = `${parts.join(" ")} The scale runs from the 2.5th to the 97.5th percentile.`;
  }
}

// subject: the compare subject's ratio, marked when its type matches the page's.
function renderRegions(sel, subject) {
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
        subject: subject === null ? undefined : { value: subject, label: "Subject" },
        label: `Strip plot of the expense ratio in the ${p.label}, ${properties(p.values.length)}: ${quartileWords(unit, p.q)}.${subject === null ? "" : ` The subject is at ${format.pct(subject, 1)}.`}`,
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
    ? `Median ${typeNoun(sel.type)}expense ratios ran from ${format.pct(lo.q[1], 1)} in the ${lo.label} to ${format.pct(hi.q[1], 1)} in the ${hi.label}, ${yearsText(sel.end)}`
    : "Expense ratio by region";
  const size = sel.size ? `, ${state.sizeLabel(sel.type, sel.size)}` : "";
  // Rows with no state, or a state outside the four regions, count nationwide only.
  const national = stats.filter(app.cols, filterOf(sel, { region: null, state: null })).length;
  const unplaced = national - panels.reduce((sum, p) => sum + p.values.length, 0);
  const unplacedText = unplaced > 0
    ? ` ${properties(unplaced)} with no reported state, or one outside the 50 states and DC, ${unplaced === 1 ? "is" : "are"} counted nationwide only.`
    : "";
  $("regions-dek").textContent = `Securitized ${typeNoun(sel.type)}properties by Census region${size}, ${BASIS_WORDS[sel.basis]}, ${yearsText(sel.end)}. All four share one scale.${sel.region !== "all" ? ` The ${state.regionLabel(sel.region)} is the selected region.` : ""}${subject === null ? "" : " The slate blue diamond marks the subject’s ratio. These panels follow the filters above, not the comparison set."}${unplacedText}`;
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

// The subject, if one is entered, ranked within the page's basis and years.
function runCompare(sel) {
  const raw = app.panel ? app.panel.input() : null;
  if (!raw) return null;
  const through = app.manifest.data_through && app.manifest.data_through.sec;
  return compare.run(app.cols, raw, {
    basis: sel.basis, end: sel.end, first: app.years[0], through: through ? format.longDate(through) : null,
  });
}

function render() {
  const { sel } = app;
  const states = stateOptions(sel);
  syncControls(states);
  const result = runCompare(sel);
  if (app.panel) app.panel.show(result);
  // With a ranked subject, the two strips show its comparison set.
  const cmp = result && result.ok && result.enough ? result : null;
  const pageRows = stats.filter(app.cols, filterOf(sel));
  const pageRatios = stats.pick(app.cols.ratio, pageRows);
  const pageQ = stats.quantiles(pageRatios, QS);
  const rows = cmp ? cmp.rows : pageRows;
  const ratios = cmp ? stats.pick(app.cols.ratio, rows) : pageRatios;
  const q = cmp ? stats.quantiles(ratios, QS) : pageQ;
  renderMeta(sel);
  renderHeadline(sel, pageRatios.length, pageQ);
  renderRatio(sel, ratios, q, cmp);
  renderPerUnit(sel, rows, cmp);
  const sameType = result && result.ok && result.subject.type === sel.type;
  renderRegions(sel, sameType ? result.subject.ratio : null);
  const source = cite.expenseSource(app.manifest);
  for (const id of ["ratio-source", "unit-source", "regions-source", "compare-source"]) $(id).textContent = source;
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
  app.panel = compare.mountPanel({
    root: $("compare"), form: $("compare-form"), type: $("cmp-type"), state: $("cmp-state"),
    size: $("cmp-size"), sizeLabel: $("cmp-size-label"), revenue: $("cmp-revenue"), expenses: $("cmp-expenses"),
    clear: $("cmp-clear"), message: $("cmp-message"), result: $("cmp-result"), setLine: $("cmp-set"),
    paragraph: $("cmp-paragraph"), copy: $("cmp-copy"), copyStatus: $("cmp-copy-status"),
  }, { pageType: () => app.sel.type, onChange: render });
}

start();
