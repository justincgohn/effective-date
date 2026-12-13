// Reading series files: {dates: [...ISO], values: [...number|null]}.
// Dates sort as strings, so comparisons are plain string comparisons.

// Index of the last date on or before isoDate, or -1.
function lastIndexOnOrBefore(dates, isoDate) {
  let lo = 0;
  let hi = dates.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= isoDate) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

// Index of the last published value on or before isoDate, or -1.
function valueIndex(s, isoDate) {
  if (!s || !s.dates || !s.values) return -1;
  let i = lastIndexOnOrBefore(s.dates, isoDate);
  while (i >= 0 && (s.values[i] === null || s.values[i] === undefined)) i -= 1;
  return i;
}

// The last value on or before the date. null before the series starts.
export function valueOn(s, isoDate) {
  const i = valueIndex(s, isoDate);
  return i < 0 ? null : s.values[i];
}

// The date of the value valueOn would return.
export function dateOn(s, isoDate) {
  const i = valueIndex(s, isoDate);
  return i < 0 ? null : s.dates[i];
}

function daysIn(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Move an ISO date by whole months, clamping the day to the month end.
export function shiftMonths(isoDate, months) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(d, daysIn(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// "2026-11" to "2026-11-30".
export function monthEndIso(month) {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(daysIn(y, m)).padStart(2, "0")}`;
}

// Value on the date less the value `months` earlier, in the series' units.
// The comparison is anchored on the date of the value used, so a quarterly
// value for September 30 is compared with the prior September 30.
export function change(s, isoDate, months) {
  const at = dateOn(s, isoDate);
  if (at === null) return null;
  const now = valueOn(s, at);
  const then = valueOn(s, shiftMonths(at, -months));
  return then === null ? null : now - then;
}

// Ratio change: 0.031 for a 3.1% rise. For index series such as the PPI.
export function ratioChange(s, isoDate, months) {
  const at = dateOn(s, isoDate);
  if (at === null) return null;
  const now = valueOn(s, at);
  const then = valueOn(s, shiftMonths(at, -months));
  return then === null || then === 0 ? null : now / then - 1;
}

// How many observations in a row, ending at the last one on or before the
// date, satisfy the predicate. A missing value ends the run.
export function streak(s, isoDate, predicate) {
  if (!s || !s.dates) return 0;
  let i = lastIndexOnOrBefore(s.dates, isoDate);
  let n = 0;
  while (i >= 0) {
    const v = s.values[i];
    if (v === null || v === undefined || !predicate(v)) break;
    n += 1;
    i -= 1;
  }
  return n;
}

// True when a run of n observations ending on or before the date reaches
// the first published observation, so the real run may be longer.
export function streakAtStart(s, isoDate, n) {
  if (!s || !s.dates || n <= 0) return false;
  return lastIndexOnOrBefore(s.dates, isoDate) - n + 1 === 0;
}

// Observations with dates in [start, end], as {date, value}.
export function between(s, start, end) {
  if (!s || !s.dates) return [];
  const out = [];
  const last = lastIndexOnOrBefore(s.dates, end);
  for (let i = last; i >= 0 && s.dates[i] >= start; i -= 1) {
    out.push({ date: s.dates[i], value: s.values[i] });
  }
  return out.reverse();
}
