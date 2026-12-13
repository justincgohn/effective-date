// Strip plot: one dot per property along a single axis, with the 25th, 50th
// and 75th percentiles marked and labeled directly. An optional subject is
// drawn in the comparison color. D3 is loaded as a global by the page.
// The dots are one path, so a few thousand properties stay cheap to draw.

import * as format from "../format.js";
import { motionMs, observeResize } from "./common.js";

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const textWidth = (text, px = 12) => text.length * px * 0.56;

// Format a value for its unit: "ratio" (a fraction), "sqft", "units" or "rooms" (dollars).
export function formatValue(unit, v) {
  if (unit === "ratio") return format.pct(v, 1);
  if (unit === "sqft") return format.money(v, 2);
  return format.money(v, 0);
}

// Axis tick text: shorter than formatValue.
function tickText(unit, v) {
  if (unit === "ratio") return format.pct(v, 0);
  if (unit === "sqft") return format.money(v, v < 10 && !Number.isInteger(v) ? 2 : 0);
  return v >= 1000 ? `$${(v / 1000).toLocaleString("en-US")}k` : format.money(v, 0);
}

/**
 * The x domain for a set of values. Ratios always run 0 to 100%. Dollar
 * figures run from 0 to the 99th percentile, so a few extreme filings do not
 * flatten the rest; a subject outside that range widens it.
 */
export function domainFor(unit, values, p99, subject) {
  if (unit === "ratio") return [0, 1];
  let hi = isNum(p99) && p99 > 0 ? p99 : Math.max(1, ...values.filter(isNum));
  if (subject && isNum(subject.value) && subject.value > hi) hi = subject.value;
  return [0, hi * 1.04];
}

// Clamp a label's center so its text stays inside [0, width].
const clampCenter = (x, text, width) => {
  const half = textWidth(text) / 2;
  return Math.min(width - half, Math.max(half, x));
};

/**
 * draw(el, {values, quartiles, subject?, unit, domain?, compact?, label})
 * values: numbers. quartiles: [p25, p50, p75]. subject: {value, label?}.
 * unit: "ratio" | "sqft" | "units" | "rooms". domain: [lo, hi] to share a
 * scale across charts. compact: a smaller chart with only the median labeled.
 * Returns {beyond, edge}: how many dots sit past the scale, and its end.
 */
export function draw(el, opts, { animate = true } = {}) {
  const d3 = globalThis.d3;
  el.__chartOpts = opts;
  observeResize(el, () => draw(el, el.__chartOpts, { animate: false }));

  const { values, quartiles, subject, unit, compact } = opts;
  const [q1, q2, q3] = quartiles;
  const hasSubject = subject && isNum(subject.value);
  const width = Math.max(compact ? 140 : 240, Math.floor(el.clientWidth || 640));
  const rowH = 16;
  const top = rowH + (hasSubject ? rowH : 0) + 4;
  const bandH = compact ? 30 : 46;
  const below = compact ? 4 : rowH + 6;
  const axisH = 20;
  const height = top + bandH + below + axisH;

  const domain = opts.domain || domainFor(unit, values, d3.quantile(Float64Array.from(values).sort(), 0.99), subject);
  const x = d3.scaleLinear().domain(domain).range([0, width]);
  const cx = (v) => x(Math.min(domain[1], Math.max(domain[0], v)));
  const beyond = values.filter((v) => v > domain[1]).length;

  el.setAttribute("role", "img");
  if (opts.label) el.setAttribute("aria-label", opts.label);

  let svg = d3.select(el).select("svg.chart");
  const first = svg.empty();
  if (first) {
    svg = d3.select(el).append("svg").attr("class", "chart strip").attr("aria-hidden", "true").attr("focusable", "false");
    svg.append("rect").attr("class", "iqr");
    svg.append("path").attr("class", "dots");
    svg.append("g").attr("class", "quartiles");
    svg.append("g").attr("class", "subject");
    svg.append("g").attr("class", "x axis");
  }
  svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
  const ms = animate && !first ? motionMs() : 0;
  const t = svg.transition().duration(ms).ease(d3.easeCubicOut);

  // Dots, spread down the band by a golden-ratio sequence so the same data
  // always draws the same way.
  const r = compact ? 1.4 : 1.7;
  let path = "";
  for (let i = 0; i < values.length; i += 1) {
    if (!isNum(values[i])) continue;
    const px = cx(values[i]);
    const py = top + 3 + ((i * 0.6180339887) % 1) * (bandH - 6);
    path += `M${(px - r).toFixed(1)},${py.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
  }
  svg.select("path.dots").attr("d", path).attr("fill", "var(--ink-faint)").attr("fill-opacity", compact ? 0.4 : 0.32);

  const ok = isNum(q1) && isNum(q2) && isNum(q3);
  svg.select("rect.iqr")
    .attr("y", top).attr("height", bandH)
    .attr("fill", "var(--accent)").attr("fill-opacity", ok ? 0.08 : 0)
    .transition(t).attr("x", ok ? cx(q1) : 0).attr("width", ok ? Math.max(0, cx(q3) - cx(q1)) : 0);

  const marks = ok ? [
    { key: "p25", v: q1, name: "25th", strong: false },
    { key: "p50", v: q2, name: "Median", strong: true },
    { key: "p75", v: q3, name: "75th", strong: false },
  ] : [];
  const qg = svg.select("g.quartiles");
  qg.selectAll("line").data(marks, (d) => d.key).join("line")
    .attr("y1", (d) => (d.strong ? top - 4 : top)).attr("y2", (d) => top + bandH + (d.strong ? 0 : 4))
    .attr("stroke", (d) => (d.strong ? "var(--accent)" : "var(--ink)"))
    .attr("stroke-width", (d) => (d.strong ? 2.25 : 1.25))
    .transition(t).attr("x1", (d) => cx(d.v)).attr("x2", (d) => cx(d.v));

  // The median is labeled above the band; the 25th and 75th below it, set
  // outward from their marks so the two never overlap.
  const labels = marks.filter((d) => d.strong || !compact).map((d) => {
    const text = `${d.name} ${formatValue(unit, d.v)}`;
    if (d.strong) return { ...d, text, x: clampCenter(cx(d.v), text, width), y: top - 7, anchor: "middle" };
    const w = textWidth(text);
    const left = d.key === "p25";
    let lx = cx(d.v) + (left ? -4 : 4);
    lx = left ? Math.max(w, lx) : Math.min(width - w, lx);
    return { ...d, text, x: lx, y: top + bandH + 15, anchor: left ? "end" : "start" };
  });
  qg.selectAll("text").data(labels, (d) => d.key).join("text")
    .attr("class", (d) => (d.strong ? "label-strong" : "label"))
    .attr("text-anchor", (d) => d.anchor)
    .attr("y", (d) => d.y)
    .text((d) => d.text)
    .transition(t).attr("x", (d) => d.x);

  const sg = svg.select("g.subject");
  const subj = hasSubject ? [subject] : [];
  const sx = hasSubject ? cx(subject.value) : 0;
  sg.selectAll("line").data(subj).join("line")
    .attr("x1", sx).attr("x2", sx).attr("y1", rowH + 2).attr("y2", top + bandH)
    .attr("stroke", "var(--compare)").attr("stroke-width", 2);
  sg.selectAll("path").data(subj).join("path")
    .attr("d", `M${sx},${top + bandH / 2 - 6}l6,6l-6,6l-6,-6z`)
    .attr("fill", "var(--compare)").attr("stroke", "var(--paper)").attr("stroke-width", 1.5);
  sg.selectAll("text").data(subj).join("text")
    .attr("class", "label-compare").attr("text-anchor", "middle").attr("y", rowH - 3)
    .text((d) => `${d.label || "Subject"} ${formatValue(unit, d.value)}`)
    .attr("x", (d) => clampCenter(sx, `${d.label || "Subject"} ${formatValue(unit, d.value)}`, width));

  const ticks = x.ticks(width < 420 ? 4 : 6).filter((v) => v >= domain[0] && v <= domain[1]);
  const axis = d3.axisBottom(x).tickValues(ticks).tickFormat((v) => tickText(unit, v)).tickSizeOuter(0).tickPadding(5);
  svg.select("g.x").attr("transform", `translate(0,${top + bandH + below})`).call(axis);
  // Keep the end tick labels inside the chart.
  svg.select("g.x").selectAll(".tick text")
    .attr("text-anchor", (v, i, nodes) => (x(v) < 12 ? "start" : x(v) > width - 24 && i === nodes.length - 1 ? "end" : "middle"));
  if (ms === 0) d3.timerFlush();
  // Dots past the scale sit at its right edge; the caller says how many.
  return { beyond, edge: formatValue(unit, domain[1]) };
}
