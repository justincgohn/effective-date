// Small multiples: one panel per property type, one loan-term metric from the
// first month through the selected month, on a shared scale. Months after the
// selected month are never drawn. The selected type is drawn in the accent.
// Thin windows (fewer than the minimum loans) leave a gap.

import { TYPES } from "../state.js";
import { THIN_LOANS } from "../rules.js";
import { motionMs, observeResize } from "./common.js";

const parseMonth = (m) => new Date(`${m}-01T00:00:00Z`);

/**
 * The months and values each panel draws: every month from the first through
 * `end`, inclusive. A thin window (fewer than THIN_LOANS loans) is null.
 * Pure, so it can be tested without a DOM.
 */
export function panelData(loans, metric, end) {
  const months = (loans.months || []).filter((m) => m <= end);
  return TYPES.map((t) => {
    const cells = (loans.types || {})[t.slug] || {};
    const values = months.map((m) => {
      const w = cells[m] && cells[m].window;
      return w && w.n >= THIN_LOANS && typeof w[metric] === "number" ? w[metric] : null;
    });
    return { slug: t.slug, label: t.label, months, values };
  });
}

/**
 * draw(el, {loans, metric, highlight, end, format, label})
 * metric: a Stats key such as "rate_w" or "spread_w_bp".
 */
export function draw(el, opts, { animate = true } = {}) {
  const d3 = globalThis.d3;
  el.__chartOpts = opts;
  observeResize(el, () => draw(el, el.__chartOpts, { animate: false }));

  const { loans, metric, highlight, end } = opts;
  const fmt = opts.format || ((v) => `${v}`);
  const data = panelData(loans, metric, end);
  const months = data[0].months.length ? data[0].months : [end];
  const width = Math.max(280, Math.floor(el.clientWidth || 640));
  // Three columns from 700 px, so the printed page (7.3 in) gets three too.
  const wide = width >= 700;
  const cols = wide ? 3 : 2;
  const gapX = wide ? 28 : 16;
  const gapY = 22;
  const panelW = (width - gapX * (cols - 1)) / cols;
  const panelH = wide ? 128 : 112;
  const head = 22;
  const axisH = 18;
  const rows = Math.ceil(TYPES.length / cols);
  const height = rows * (panelH + gapY) - gapY;

  const panels = TYPES.map((t, i) => {
    const cells = (loans.types || {})[t.slug] || {};
    const points = data[i].months.map((m, j) => ({ date: parseMonth(m), value: data[i].values[j] }));
    const atEnd = cells[end] && cells[end].window;
    const endValue = atEnd && atEnd.n >= THIN_LOANS && typeof atEnd[metric] === "number" ? atEnd[metric] : null;
    return { ...t, i, col: i % cols, row: Math.floor(i / cols), points, endValue, endN: atEnd ? atEnd.n : 0 };
  });

  const vals = panels.flatMap((p) => p.points.filter((q) => q.value !== null).map((q) => q.value));
  const [lo, hi] = vals.length ? d3.extent(vals) : [0, 1];
  const plotH = panelH - head - axisH;
  const y = d3.scaleLinear().domain([Math.min(0, lo), hi]).nice(3).range([plotH, 0]);
  const x0 = parseMonth(months[0]);
  // The domain ends at the selected month. A one-month view gets one month of width.
  const x1 = months.length > 1 ? parseMonth(months[months.length - 1]) : d3.utcMonth.offset(x0, 1);
  const x = d3.scaleUtc().domain([x0, x1]).range([0, panelW]);

  el.setAttribute("role", "img");
  if (opts.label) el.setAttribute("aria-label", opts.label);

  let svg = d3.select(el).select("svg.chart");
  const first = svg.empty();
  if (first) svg = d3.select(el).append("svg").attr("class", "chart multiples").attr("aria-hidden", "true").attr("focusable", "false");
  svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
  const ms = animate && !first ? motionMs() : 0;
  const t = svg.transition().duration(ms).ease(d3.easeCubicOut);

  const line = d3.line().defined((p) => p.value !== null).x((p) => x(p.date)).y((p) => y(p.value));
  const yTicks = y.ticks(3);
  const spanYears = (x1 - x0) / (365.25 * 864e5);
  const short = spanYears < 2;
  const xYears = short
    ? x.ticks(d3.utcMonth.every(spanYears < 0.75 && panelW >= 220 ? 3 : 6))
    : x.ticks(d3.utcYear.every(Math.max(1, Math.ceil(spanYears / (wide ? 2.5 : 2)))));
  const pad = short ? 26 : 14;
  const tickText = short ? d3.utcFormat("%b %Y") : (d) => d.getUTCFullYear();
  const endX = x(parseMonth(end));

  const panel = svg.selectAll("g.panel").data(panels, (d) => d.slug).join((enter) => {
    const g = enter.append("g").attr("class", "panel");
    g.append("text").attr("class", "panel-title").attr("y", 13);
    g.append("text").attr("class", "panel-value").attr("y", 13).attr("text-anchor", "end");
    const p = g.append("g").attr("class", "panel-plot");
    p.append("g").attr("class", "grid");
    p.append("line").attr("class", "panel-marker");
    p.append("path").attr("class", "panel-line");
    p.append("g").attr("class", "panel-x");
    return g;
  });

  panel.attr("transform", (d) => `translate(${d.col * (panelW + gapX)},${d.row * (panelH + gapY)})`);
  panel.select(".panel-title")
    .attr("class", (d) => (d.slug === highlight ? "panel-title is-selected" : "panel-title"))
    .text((d) => d.label);
  panel.select(".panel-value").attr("x", panelW)
    .attr("class", (d) => (d.slug === highlight ? "panel-value is-selected" : "panel-value"))
    .text((d) => (d.endValue === null ? (d.endN ? `${d.endN} loans` : "0 loans") : fmt(d.endValue)));

  const plot = panel.select(".panel-plot").attr("transform", `translate(0,${head})`);
  plot.select(".grid").each(function (d) {
    const g = d3.select(this);
    g.selectAll("line").data(yTicks).join("line")
      .attr("x1", 0).attr("x2", panelW).attr("stroke", (v) => (v === 0 ? "var(--ink-muted)" : "var(--rule)"))
      .attr("y1", (v) => y(v)).attr("y2", (v) => y(v));
    // Skip a tick label that would sit under the panel title.
    g.selectAll("text").data(d.col === 0 ? yTicks.filter((v) => y(v) >= 12) : []).join("text")
      .attr("x", 0).attr("dy", "-0.3em").attr("class", "tick-label")
      .attr("y", (v) => y(v)).text((v) => fmt(v));
  });
  plot.select(".panel-marker").attr("x1", endX).attr("x2", endX).attr("y1", 0).attr("y2", plotH)
    .attr("stroke", "var(--accent)").attr("stroke-opacity", 0.6);
  plot.select(".panel-line")
    .attr("fill", "none").attr("stroke-linejoin", "round")
    .attr("stroke", (d) => (d.slug === highlight ? "var(--accent)" : "var(--ink-muted)"))
    .attr("stroke-width", (d) => (d.slug === highlight ? 2 : 1.25))
    .transition(t).attr("d", (d) => line(d.points));
  // With no animation, apply the end state now rather than on the next frame.
  if (ms === 0) d3.timerFlush();
  plot.select(".panel-x").attr("transform", `translate(0,${plotH})`).each(function () {
    const g = d3.select(this);
    g.selectAll("text").data(xYears).join("text")
      .attr("class", "tick-label").attr("y", 14).attr("text-anchor", "middle")
      .attr("x", (d) => Math.min(panelW - pad, Math.max(pad, x(d))))
      .text(tickText);
  });
}
