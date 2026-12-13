// Number and date formatting for every page.
// Inputs are finite numbers. Callers decide what to show for missing values.

const LONG_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "long",
  day: "numeric",
  year: "numeric",
});

function moneyFormat(digits) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

const MONEY = [moneyFormat(0), moneyFormat(1), moneyFormat(2)];

// Drop the sign from a value that rounds to zero, so -0.001 never shows as "-0.00".
function unsigned(text) {
  return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text;
}

// A fraction as a percent: pct(0.0431) is "4.31%".
export function pct(x, digits = 2) {
  return `${unsigned((x * 100).toFixed(digits))}%`;
}

// Percentage points as basis points: bp(2.61) is "261 bp".
export function bp(x) {
  return `${unsigned(String(Math.round(x * 100)))} bp`;
}

// Dollars with commas, whole by default: money(5840) is "$5,840".
export function money(x, digits = 0) {
  return (MONEY[digits] ?? moneyFormat(digits)).format(x);
}

// The last day of a "YYYY-MM" month, written out: "November 30, 2026".
// UTC throughout, so the result does not depend on the reader's time zone.
export function monthEnd(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new RangeError(`Expected YYYY-MM, got ${month}`);
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) throw new RangeError(`No month ${month}`);
  // Day 0 of the next month is the last day of this one.
  return LONG_DATE.format(new Date(Date.UTC(year, monthNumber, 0)));
}

// An ISO date written out: longDate("2026-11-28") is "November 28, 2026".
export function longDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new RangeError(`Expected YYYY-MM-DD, got ${iso}`);
  return LONG_DATE.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}

// An integer with its English ordinal suffix: ordinal(34) is "34th".
export function ordinal(n) {
  const lastTwo = Math.abs(n) % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[Math.abs(n) % 10] ?? "th";
  return `${n}${suffix}`;
}
