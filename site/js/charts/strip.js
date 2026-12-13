// Strip plot: one dot per property along a single axis, with the 25th, 50th
// and 75th percentiles marked and labeled directly. An optional subject is
// drawn in the comparison color. D3 is loaded as a global by the page.
// The dots are one path, so a few thousand properties stay cheap to draw.

import * as format from "../format.js";
import { motionMs, observeResize } from "./common.js";
import { quantiles } from "../stats.js";

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const LABEL_GAP = 6;

// Width of a label in px, measured in the chart's own font; an estimate
// when there is no SVG to measure in.
function textWidth(text, svg, cls = "label") {
  const node = svg && svg.node && svg.node();
  if (node && typeof node.appendChild === "function") {
    const probe = document.createElementNS("http://www.w3.org/2000/svg", "text");
    probe.setAttribute("class", cls);
    probe.textContent = text;
    node.appendChild(probe);
    const w = probe.getComputedTextLength();
    probe.remove();
    if (w > 0) return w;
  }
  return text.length * 12 * 0.56;
}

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
 * figures run from the 2.5th to the 97.5th percentile, so a few extreme
 * filings do not flatten the rest; a subject outside that range widens it.
 */
export function domainFor(unit, values, subject) {
  if (unit === "ratio") return [0, 1];
  let [lo, hi] = quantiles(values, [0.025, 0.975]);
  if (!isNum(lo) || !isNum(hi)) return [0, 1];
  if (subject && isNum(subject.value)) {
    lo = Math.min(lo, subject.value);
    hi = Math.max(hi, subject.value);
  }
  if (hi <= lo) return [Math.max(0, lo * 0.9), hi * 1.1 || 1];
  return [lo, hi];
}

// How many values sit below and beyond a domain (drawn pinned at its ends).
export function edgeCounts(values, domain) {
  let below = 0;
  let beyond = 0;
  for (const v of values) {
    if (!isNum(v)) continue;
    if (v < domain[0]) below += 1;
    else if (v > domain[1]) beyond += 1;
  }
  return { below, beyond };
}

/**
 * Place the 25th label (end-anchored, left of its mark) and the 75th label
 * (start-anchored, right of its mark) inside [0, width]. When the two would
 * touch, the 75th label drops to a second row. x1, x3: mark positions;
 * w1, w3: label widths. Returns {p25: {x, row}, p75: {x, row}, rows}.
 */
export function layoutQuartileLabels({ x1, x3, w1, w3, width, gap = LABEL_GAP }) {
  const r1 = Math.min(width, Math.max(w1, x1 - 4));
  const l3 = Math.max(0, Math.min(width - w3, x3 + 4));
  const stack = r1 + gap > l3;
  return { p25: { x: r1, row: 0 }, p75: { x: l3, row: stack ? 1 : 0 }, rows: stack ? 2 : 1 };
}

// The subject diamond's half width with its stroke. The x range is inset by
// it, so a subject pinned at either end sits at the true end of the scale
// and still draws whole.
export const MARKER_RADIUS = 7;

export function xRange(width) {
  return [MARKER_RADIUS, width - MARKER_RADIUS];
}

/**
 * draw(el, {values, quartiles, subject?, unit, domain?, compact?, label})
 * values: numbers. quartiles: [p25, p50, p75]. subject: {value, label?}.
 * unit: "ratio" | "sqft" | "units" | "rooms". domain: [lo, hi] to share a
 * scale across charts. compact: a smaller chart with only the median labeled.
 * Returns {below, beyond, low, edge}: how many dots sit past each end of
 * the scale, and the ends as text.
 */
export function draw(el, opts, { animate = true } = {}) {
  // A cleared chart has no options; its resize watcher must not redraw it.
  if (!opts) return null;
  const d3 = globalThis.d3;
  el.__chartOpts = opts;
  observeResize(el, () => {
    if (el.__chartOpts) draw(el, el.__chartOpts, { animate: false });
  });

  const { values, quartiles, subject, unit, compact } = opts;
  const [q1, q2, q3] = quartiles;
  const hasSubject = subject && isNum(subject.value);
  const width = Math.max(compact ? 140 : 240, Math.floor(el.clientWidth || 640));
  const rowH = 16;
  const top = rowH + (hasSubject ? rowH : 0) + 4;
  const bandH = compact ? 30 : 46;
  const axisH = 20;

  const domain = opts.domain || domainFor(unit, values, subject);
  const x = d3.scaleLinear().domain(domain).range(xRange(width));
  const cx = (v) => x(Math.min(domain[1], Math.max(domain[0], v)));
  const { below: under, beyond } = edgeCounts(values, domain);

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
  const ok = isNum(q1) && isNum(q2) && isNum(q3);
  const clampCenter = (cxv, text, cls) => {
    const half = textWidth(text, svg, cls) / 2;
    return Math.min(width - half, Math.max(half, cxv));
  };

  // The 25th and 75th labels go below the band, on two rows if they would touch.
  const t1 = ok ? `25th ${formatValue(unit, q1)}` : "";
  const t3 = ok ? `75th ${formatValue(unit, q3)}` : "";
  const placed = ok && !compact
    ? layoutQuartileLabels({ x1: cx(q1), x3: cx(q3), w1: textWidth(t1, svg), w3: textWidth(t3, svg), width })
    : null;
  const below = compact ? 4 : rowH * (placed ? placed.rows : 1) + 6;
  const height = top + bandH + below + axisH;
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
  // outward from their marks, as placed above.
  const labels = marks.filter((d) => d.strong || !compact).map((d) => {
    if (d.strong) {
      const text = `${d.name} ${formatValue(unit, d.v)}`;
      return { ...d, text, x: clampCenter(cx(d.v), text, "label-strong"), y: top - 7, anchor: "middle" };
    }
    const left = d.key === "p25";
    const spot = left ? placed.p25 : placed.p75;
    return { ...d, text: left ? t1 : t3, x: spot.x, y: top + bandH + 15 + spot.row * rowH, anchor: left ? "end" : "start" };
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
  // Where the median label sits across the subject's leader line, the line
  // starts below the label instead of running through it.
  const med = labels.find((d) => d.strong);
  const crosses = hasSubject && med
    && Math.abs(sx - med.x) < textWidth(med.text, svg, "label-strong") / 2 + 3;
  sg.selectAll("line").data(subj).join("line")
    .attr("x1", sx).attr("x2", sx).attr("y1", crosses ? top - 3 : rowH + 2).attr("y2", top + bandH)
    .attr("stroke", "var(--compare)").attr("stroke-width", 2);
  sg.selectAll("path").data(subj).join("path")
    .attr("d", `M${sx},${top + bandH / 2 - 6}l6,6l-6,6l-6,-6z`) // 6px half width plus a 1.5px stroke
    .attr("fill", "var(--compare)").attr("stroke", "var(--paper)").attr("stroke-width", 1.5);
  sg.selectAll("text").data(subj).join("text")
    .attr("class", "label-compare").attr("text-anchor", "middle").attr("y", rowH - 3)
    .text((d) => `${d.label || "Subject"} ${formatValue(unit, d.value)}`)
    .attr("x", (d) => clampCenter(sx, `${d.label || "Subject"} ${formatValue(unit, d.value)}`, "label-compare"));

  const ticks = x.ticks(width < 420 ? 4 : 6).filter((v) => v >= domain[0] && v <= domain[1]);
  const axis = d3.axisBottom(x).tickValues(ticks).tickFormat((v) => tickText(unit, v)).tickSizeOuter(0).tickPadding(5);
  svg.select("g.x").attr("transform", `translate(0,${top + bandH + below})`).call(axis);
  // Keep the end tick labels inside the chart.
  svg.select("g.x").selectAll(".tick text")
    .attr("text-anchor", (v, i, nodes) => (x(v) < 12 ? "start" : x(v) > width - 24 && i === nodes.length - 1 ? "end" : "middle"));
  if (ms === 0) d3.timerFlush();
  // Dots past the scale sit pinned at its ends; the caller says how many.
  return { below: under, beyond, low: formatValue(unit, domain[0]), edge: formatValue(unit, domain[1]) };
}
