// Time series chart: lines, an optional shaded band, an annotation layer and
// direct labels at the right edge. D3 is loaded as a global by the page.
// The SVG is sized to the container's pixel width, so 12px text stays 12px.

import * as series from "../series.js";
import { motionMs, observeResize } from "./common.js";

const parse = (iso) => new Date(`${iso}T00:00:00Z`);

// Evenly spaced sample dates from start to end, inclusive.
function sampleDates(start, end, n) {
  const a = parse(start).getTime();
  const b = parse(end).getTime();
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const t = a + ((b - a) * i) / (n - 1);
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// Points to draw for one series within [start, end].
function pointsFor(s, start, end, samples) {
  if (s.sample === "daily") {
    return samples.map((d) => ({ date: parse(d), value: series.valueOn(s, d) }));
  }
  return series.between(s, start, end).map((p) => ({ date: parse(p.date), value: p.value }));
}

// Push labels apart so none overlap, keeping them inside [top, bottom].
function spreadLabels(items, gap, top, bottom) {
  items.sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i += 1) {
    if (items[i].y - items[i - 1].y < gap) items[i].y = items[i - 1].y + gap;
  }
  const over = items.length ? items[items.length - 1].y - bottom : 0;
  if (over > 0) {
    for (const it of items) it.y -= over;
    for (let i = items.length - 2; i >= 0; i -= 1) {
      if (items[i + 1].y - items[i].y < gap) items[i].y = items[i + 1].y - gap;
    }
  }
  for (const it of items) it.y = Math.max(top, it.y);
  return items;
}

const textWidth = (text, px = 12) => text.length * px * 0.56;

function xTicks(x, start, end, plotWidth) {
  const d3 = globalThis.d3;
  const months = Math.max(1, d3.utcMonth.count(parse(start), parse(end)));
  if (months > 48) {
    const step = plotWidth / (months / 12) < 46 ? 2 : 1;
    return { ticks: x.ticks(d3.utcYear.every(step)), fmt: d3.utcFormat("%Y") };
  }
  const steps = [1, 2, 3, 4, 6, 12];
  const step = steps.find((k) => plotWidth / (months / k) >= 64) || 12;
  // January shows the year; so does the first tick, so the axis always names one.
  const fmt = (d, i) => (d.getUTCMonth() === 0 ? d3.utcFormat("%Y")(d) : i === 0 ? d3.utcFormat("%b %Y")(d) : d3.utcFormat("%b")(d));
  return { ticks: x.ticks(d3.utcMonth.every(step)).filter((d) => d.getUTCMonth() % step === 0), fmt };
}

/**
 * draw(el, {series, bands, end, months, start, annotations, marker, yFormat,
 *           zero, label, height})
 * series: [{key, label, short, dates, values, sample: "daily"|"points",
 *           tone: "accent"|"ink"|"muted"|"faint"|"compare", valueFormat}]
 * bands:  [{key, label, lowerAt(iso), upperAt(iso)}] drawn as a step band.
 * annotations: [{date, label, kind: "fomc"|"event"}]
 */
export function draw(el, opts, { animate = true } = {}) {
  const d3 = globalThis.d3;
  el.__chartOpts = opts;
  observeResize(el, () => draw(el, el.__chartOpts, { animate: false }));

  const width = Math.max(280, Math.floor(el.clientWidth || 640));
  const narrow = width < 520;
  const months = opts.months ?? 24;
  const end = opts.end;
  const start = opts.start ?? series.shiftMonths(end, -months);
  const annotations = (opts.annotations || []).filter((a) => a.date > start && a.date <= end);
  const events = annotations.filter((a) => a.kind === "event");
  const fomc = annotations.filter((a) => a.kind === "fomc");
  const fmtY = opts.yFormat || ((v) => `${v}`);

  // Right margin holds the direct labels.
  const labelText = (s, v) => `${narrow && s.short ? s.short : s.label} ${s.valueFormat ? s.valueFormat(v) : fmtY(v)}`;
  const height = opts.height ?? Math.round(Math.max(250, Math.min(380, width * 0.46)));
  const top = (events.length ? 44 : 8) + (fomc.length ? 16 : 0);
  const margin = { top, right: 0, bottom: 28, left: 42 };

  const all = opts.series || [];
  const ends = all.map((s) => ({ s, v: series.valueOn(s, end) }));
  const bandEnds = (opts.bands || []).map((b) => ({ b, lo: b.lowerAt(end), hi: b.upperAt(end) }));
  const longest = Math.max(
    40,
    ...ends.filter((e) => e.v !== null).map((e) => textWidth(labelText(e.s, e.v))),
    ...bandEnds.filter((e) => e.hi !== null).map((e) => textWidth(e.b.short && narrow ? e.b.short : e.b.label)),
  );
  margin.right = Math.min(Math.round(longest) + 14, Math.round(width * 0.42));
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const samples = sampleDates(start, end, Math.max(60, Math.floor(plotW / 2)));
  const drawn = all.map((s) => ({ s, points: pointsFor(s, start, end, samples) }));
  const bandPts = (opts.bands || []).map((b) => ({
    b,
    points: samples.map((d) => ({ date: parse(d), lo: b.lowerAt(d), hi: b.upperAt(d) })),
  }));

  const values = [];
  for (const d of drawn) for (const p of d.points) if (p.value !== null) values.push(p.value);
  for (const d of bandPts) for (const p of d.points) if (p.hi !== null) values.push(p.lo, p.hi);
  let [lo, hi] = values.length ? d3.extent(values) : [0, 1];
  if (opts.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const pad = (hi - lo || 1) * 0.08;
  const y = d3.scaleLinear().domain([opts.zero && lo >= 0 ? 0 : lo - pad, hi + pad]).nice(5).range([plotH, 0]);
  const x = d3.scaleUtc().domain([parse(start), parse(end)]).range([0, plotW]);

  el.setAttribute("role", "img");
  if (opts.label) el.setAttribute("aria-label", opts.label);

  let svg = d3.select(el).select("svg.chart");
  const first = svg.empty();
  if (first) {
    svg = d3.select(el).append("svg").attr("class", "chart").attr("aria-hidden", "true").attr("focusable", "false");
    const g = svg.append("g").attr("class", "plot");
    g.append("g").attr("class", "grid");
    g.append("g").attr("class", "bands");
    g.append("g").attr("class", "zero");
    g.append("g").attr("class", "lines");
    g.append("g").attr("class", "x axis");
    g.append("g").attr("class", "notes");
    g.append("g").attr("class", "marker");
    g.append("g").attr("class", "labels");
  }
  svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
  const g = svg.select("g.plot").attr("transform", `translate(${margin.left},${margin.top})`);
  const ms = animate && !first ? motionMs() : 0;
  const t = svg.transition().duration(ms).ease(d3.easeCubicOut);

  // Horizontal gridlines with the y labels at the left.
  const yAxis = d3.axisLeft(y).ticks(Math.max(3, Math.round(plotH / 55))).tickSize(-plotW).tickPadding(8).tickFormat(fmtY);
  g.select("g.grid").transition(t).call(yAxis)
    .call((sel) => sel.select(".domain").remove());
  g.select("g.grid").selectAll(".tick line").attr("stroke", "var(--rule)");

  const [y0, y1] = y.domain();
  const showZero = y0 < 0 && y1 > 0;
  g.select("g.zero").selectAll("line").data(showZero ? [0] : []).join("line")
    .attr("x1", 0).attr("x2", plotW).attr("stroke", "var(--ink-muted)").attr("stroke-width", 1)
    .transition(t).attr("y1", y(0)).attr("y2", y(0));

  const { ticks, fmt } = xTicks(x, start, end, plotW);
  g.select("g.x").attr("transform", `translate(0,${plotH})`)
    .transition(t).call(d3.axisBottom(x).tickValues(ticks).tickFormat(fmt).tickSizeOuter(0).tickPadding(6));

  const area = d3.area().curve(d3.curveStepAfter)
    .defined((p) => p.hi !== null && p.lo !== null)
    .x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi));
  g.select("g.bands").selectAll("path").data(bandPts, (d) => d.b.key).join("path")
    .attr("fill", "var(--ink-faint)").attr("fill-opacity", 0.28)
    .transition(t).attr("d", (d) => area(d.points));

  const line = d3.line().defined((p) => p.value !== null).x((p) => x(p.date)).y((p) => y(p.value));
  const toneColor = { accent: "var(--accent)", compare: "var(--compare)", ink: "var(--ink)", muted: "var(--ink-muted)", faint: "var(--ink-faint)" };
  const toneWidth = { accent: 2.25, compare: 2, ink: 1.75, muted: 1.5, faint: 1.25 };
  g.select("g.lines").selectAll("path").data(drawn, (d) => d.s.key).join("path")
    .attr("fill", "none").attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
    .attr("stroke", (d) => toneColor[d.s.tone] || toneColor.ink)
    .attr("stroke-width", (d) => toneWidth[d.s.tone] || 1.5)
    .transition(t).attr("d", (d) => line(d.points));

  // Annotation layer: FOMC changes as ticks with the size of the move, and
  // dated events as dashed rules with a label.
  const notes = g.select("g.notes");
  notes.selectAll("*").remove();
  let lastX = -Infinity;
  for (const a of fomc) {
    const ax = x(parse(a.date));
    notes.append("line").attr("x1", ax).attr("x2", ax).attr("y1", -6).attr("y2", 0)
      .attr("stroke", "var(--ink-muted)");
    if (ax - lastX >= 26) {
      notes.append("text").attr("x", ax).attr("y", -9).attr("text-anchor", "middle")
        .attr("class", "note-fomc").text(a.label);
      lastX = ax;
    }
  }
  const rowsEnd = [-Infinity, -Infinity];
  for (const a of events) {
    const ax = x(parse(a.date));
    const w = textWidth(a.label, 11.5);
    const anchorEnd = ax + 4 + w > plotW;
    const left = anchorEnd ? ax - 4 - w : ax + 4;
    let row = rowsEnd.findIndex((r) => left > r + 8);
    if (row < 0) row = 1;
    rowsEnd[row] = left + w;
    const ty = -margin.top + 12 + row * 14;
    notes.append("line").attr("x1", ax).attr("x2", ax).attr("y1", ty - 9).attr("y2", plotH)
      .attr("stroke", "var(--ink-faint)").attr("stroke-dasharray", "2 3");
    notes.append("text").attr("x", anchorEnd ? ax - 4 : ax + 4).attr("y", ty)
      .attr("text-anchor", anchorEnd ? "end" : "start").attr("class", "note-event").text(a.label);
  }

  // Marker on the effective date, with a dot where each line meets it.
  const markerDate = opts.marker && opts.marker >= start && opts.marker <= end ? opts.marker : null;
  const mk = g.select("g.marker");
  mk.selectAll("line").data(markerDate ? [markerDate] : []).join("line")
    .attr("y1", 0).attr("y2", plotH).attr("stroke", "var(--accent)").attr("stroke-width", 1)
    .attr("x1", (d) => x(parse(d))).attr("x2", (d) => x(parse(d)));
  const dots = markerDate ? ends.filter((e) => e.v !== null) : [];
  mk.selectAll("circle").data(dots, (d) => d.s.key).join("circle")
    .attr("r", 3).attr("fill", (d) => toneColor[d.s.tone] || toneColor.ink)
    .attr("cx", x(parse(markerDate || end)))
    .transition(t).attr("cy", (d) => y(d.v));

  // Direct labels at the right edge, pushed apart so they never overlap.
  const items = [
    ...ends.filter((e) => e.v !== null).map((e) => ({
      key: e.s.key, y: y(e.v), text: labelText(e.s, e.v), tone: e.s.tone,
    })),
    ...bandEnds.filter((e) => e.hi !== null).map((e) => ({
      key: e.b.key, y: y((e.lo + e.hi) / 2), text: narrow && e.b.short ? e.b.short : e.b.label, tone: "band",
    })),
  ];
  spreadLabels(items, 14, 4, plotH);
  g.select("g.labels").selectAll("text").data(items, (d) => d.key).join("text")
    .attr("x", plotW + 8).attr("dy", "0.32em")
    .attr("class", (d) => (d.tone === "accent" ? "label-strong" : "label"))
    .text((d) => d.text)
    .transition(t).attr("y", (d) => d.y);
  // With no animation, apply the end state now rather than on the next frame.
  if (ms === 0) d3.timerFlush();
}
