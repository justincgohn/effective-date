// Statistics over the columnar expense rows. Pure functions, no DOM.

// Below this many properties a figure is not shown, only the count.
export const MIN_PROPERTIES = 30;

export function visibleCell(n) {
  return n >= MIN_PROPERTIES;
}

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const open = (v) => v === undefined || v === null || v === "all";

/**
 * Row indexes that pass every filter. A field left out, null or "all" does
 * not filter. f = {type, region, state, size_band, basis, years: [a, b]};
 * the year range is inclusive.
 */
export function filter(cols, f) {
  const n = cols.year.length;
  const checks = ["type", "region", "state", "size_band", "basis"]
    .filter((k) => !open(f[k]))
    .map((k) => [cols[k], f[k]]);
  const [a, b] = f.years || [-Infinity, Infinity];
  const out = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i += 1) {
    const y = cols.year[i];
    if (y < a || y > b) continue;
    let ok = true;
    for (const [col, want] of checks) {
      if (col[i] !== want) { ok = false; break; }
    }
    if (ok) { out[m] = i; m += 1; }
  }
  return onePerProperty(cols, out.slice(0, m));
}

// Actual statements carry a property number (`prop`), one statement per
// property and fiscal year. Keep only each property's latest year among the
// rows, so a property counts once and every count is a count of properties.
// Rows with no number (underwritten rows) all stay.
function onePerProperty(cols, rows) {
  const prop = cols.prop;
  if (!prop) return rows;
  const latest = new Map();
  for (const i of rows) {
    const p = prop[i];
    if (p === null || p === undefined) continue;
    const j = latest.get(p);
    if (j === undefined || cols.year[i] >= cols.year[j]) latest.set(p, i);
  }
  if (latest.size === 0) return rows;
  const out = [];
  for (const i of rows) {
    const p = prop[i];
    if (p === null || p === undefined || latest.get(p) === i) out.push(i);
  }
  return Int32Array.from(out);
}

// The finite values of one column at the given rows.
export function pick(col, rows) {
  const out = [];
  for (const i of rows) if (isNum(col[i])) out.push(col[i]);
  return out;
}

// Count rows by the value of one column, skipping null.
export function countBy(col, rows) {
  const counts = new Map();
  for (const i of rows) {
    const v = col[i];
    if (v !== null && v !== undefined) counts.set(v, (counts.get(v) || 0) + 1);
  }
  return counts;
}

function sorted(values) {
  return Float64Array.from(values.filter(isNum)).sort();
}

// Quantiles by linear interpolation (Hyndman and Fan type 7, the numpy
// default). Missing values are skipped; with none left each quantile is null.
export function quantiles(values, ps) {
  const v = sorted(values);
  if (!v.length) return ps.map(() => null);
  return ps.map((p) => {
    const h = (v.length - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.min(lo + 1, v.length - 1);
    return v[lo] + (h - lo) * (v[hi] - v[lo]);
  });
}

// Share of values at or below x, times 100, rounded.
export function percentileRank(values, x) {
  const v = values.filter(isNum);
  if (!v.length) return null;
  let atOrBelow = 0;
  for (const y of v) if (y <= x) atOrBelow += 1;
  return Math.round((atOrBelow / v.length) * 100);
}
