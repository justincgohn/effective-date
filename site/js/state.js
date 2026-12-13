// URL state for the home page: ?date=YYYY-MM&type=<slug>&v=YYYY-MM.
// Pure functions. The controller reads location.search and writes history.

export const TYPES = [
  { slug: "all", label: "All" },
  { slug: "office", label: "Office" },
  { slug: "retail", label: "Retail" },
  { slug: "industrial", label: "Industrial" },
  { slug: "multifamily", label: "Multifamily" },
  { slug: "lodging", label: "Lodging" },
  { slug: "mixed-use", label: "Mixed use" },
  { slug: "self-storage", label: "Self storage" },
  { slug: "manufactured-housing", label: "Manufactured housing" },
];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function typeLabel(slug) {
  return (TYPES.find((t) => t.slug === slug) || TYPES[0]).label;
}

// Keep echoed user text short, so a long or odd parameter cannot fill the note.
function shown(raw) {
  return String(raw).slice(0, 24);
}

// Pick the data version. `versions` is newest first.
export function resolveVersion(v, versions) {
  const latest = versions[0];
  if (!v) return { v: latest, note: null };
  if (!versions.includes(v)) {
    return { v: latest, note: `Version ${shown(v)} not found. Showing the latest data.` };
  }
  if (v !== latest) {
    return { v, note: `This link shows data version ${v}. A newer version, ${latest}, is available.` };
  }
  return { v, note: null };
}

// Read the query string. `range` gives the first and last months with data;
// a date outside it, or a missing one, falls back to range.default (the latest
// complete month) or, without one, the latest month.
export function read(search, versions, range = {}) {
  const params = new URLSearchParams(search || "");
  const notes = [];

  const version = resolveVersion(params.get("v"), versions);
  if (version.note) notes.push(version.note);

  const latest = range.latest ?? null;
  // With no date, show range.default (the latest complete month) when it is in range.
  const fallback = range.default
    && (!range.earliest || range.default >= range.earliest)
    && (!latest || range.default <= latest)
    ? range.default : latest;
  const rawDate = params.get("date");
  let date = fallback;
  if (rawDate) {
    const inRange = MONTH.test(rawDate)
      && (!range.earliest || rawDate >= range.earliest)
      && (!latest || rawDate <= latest);
    if (inRange) date = rawDate;
    else notes.push(`Date ${shown(rawDate)} is outside the data. Showing the latest complete month.`);
  }

  const rawType = params.get("type");
  let type = "all";
  if (rawType) {
    if (TYPES.some((t) => t.slug === rawType)) type = rawType;
    else notes.push(`Property type ${shown(rawType)} not found. Showing all types.`);
  }

  return { date, type, v: version.v, note: notes.length ? notes.join(" ") : null };
}

// The latest complete month: the month before the month the data was
// generated. completeMonth("2026-12-13") is "2026-11". Later months stay
// selectable and show as preliminary.
export function completeMonth(generated) {
  const match = /^(\d{4})-(\d{2})/.exec(generated || "");
  if (!match) return null;
  const total = Number(match[1]) * 12 + Number(match[2]) - 2;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function write({ date, type, v }) {
  return `?date=${date}&type=${type}&v=${v}`;
}

// ---------- Expense page filters ----------
// ?type=<slug>&region=<slug>&state=XX&size=<band>&basis=U|A&years=YYYY-YYYY&v=YYYY-MM
// Filters only. Subject inputs never go in the URL.

export const REGIONS = [
  { slug: "northeast", label: "Northeast" },
  { slug: "midwest", label: "Midwest" },
  { slug: "south", label: "South" },
  { slug: "west", label: "West" },
];

export function regionLabel(slug) {
  const r = REGIONS.find((x) => x.slug === slug);
  return r ? r.label : null;
}

// How each type is sized. The size bands match the pipeline's.
const MEASURE = {
  office: "sqft",
  retail: "sqft",
  industrial: "sqft",
  "mixed-use": "sqft",
  multifamily: "units",
  "self-storage": "units",
  "manufactured-housing": "units",
  lodging: "rooms",
};

export const SIZE_BANDS = {
  sqft: ["under 25,000", "25,000 to 49,999", "50,000 to 99,999", "100,000 to 249,999", "250,000 and over"],
  units: ["under 50", "50 to 99", "100 to 249", "250 and over"],
  rooms: ["under 100", "100 to 199", "200 and over"],
};

const SIZE_WORD = { sqft: "sq ft", units: "units", rooms: "rooms" };
const PER_UNIT = { sqft: "per sq ft", units: "per unit", rooms: "per room" };

export function measureOf(type) {
  return MEASURE[type] || null;
}

// The size bands for a type; none for all types, whose sizes do not compare.
export function sizeBands(type) {
  return SIZE_BANDS[measureOf(type)] || [];
}

// "100 to 249 units", "under 25,000 sq ft".
export function sizeLabel(type, band) {
  return `${band} ${SIZE_WORD[measureOf(type)]}`;
}

export function perUnitLabel(type) {
  return PER_UNIT[measureOf(type)] || null;
}

const sizeSlug = (band) => band.replace(/,/g, "").replace(/ /g, "-");

// The latest full calendar year: the year before the data was generated,
// capped at the last year in the data.
export function latestFullYear(generated, years) {
  const match = /^(\d{4})/.exec(generated || "");
  const last = years[1];
  return match ? Math.min(Number(match[1]) - 1, last) : last;
}

// Read the expense filters. `opts` = {years: [first, last], defaultEnd}.
// A window is three calendar years named by its last year.
export function readExpenses(search, versions, { years, defaultEnd }) {
  const params = new URLSearchParams(search || "");
  const notes = [];
  const version = resolveVersion(params.get("v"), versions);
  if (version.note) notes.push(version.note);

  let type = "all";
  const rawType = params.get("type");
  if (rawType) {
    if (TYPES.some((t) => t.slug === rawType)) type = rawType;
    else notes.push(`Property type ${shown(rawType)} not found. Showing all types.`);
  }

  let region = "all";
  const rawRegion = params.get("region");
  if (rawRegion && rawRegion !== "all") {
    if (regionLabel(rawRegion)) region = rawRegion;
    else notes.push(`Region ${shown(rawRegion)} not found. Showing all regions.`);
  }

  // Whether the state has enough properties is checked once the data loads.
  const rawState = params.get("state");
  const st = rawState && /^[A-Z]{2}$/.test(rawState) && region !== "all" ? rawState : null;

  const rawSize = params.get("size");
  const size = sizeBands(type).find((b) => sizeSlug(b) === rawSize) || null;
  if (rawSize && !size) {
    const what = type === "all" ? "all types" : typeLabel(type).toLowerCase();
    notes.push(`Size ${shown(rawSize)} not found for ${what}. Showing all sizes.`);
  }

  const basis = params.get("basis") === "A" ? "A" : "U";

  let end = defaultEnd;
  const rawYears = params.get("years");
  if (rawYears) {
    const m = /^(\d{4})-(\d{4})$/.exec(rawYears);
    const last = m ? Number(m[2]) : NaN;
    if (m && Number(m[1]) === last - 2 && last - 2 >= years[0] && last <= years[1]) end = last;
    else notes.push(`Years ${shown(rawYears)} are outside the data. Showing the latest three full years.`);
  }

  return { type, region, state: st, size, basis, end, v: version.v, note: notes.length ? notes.join(" ") : null };
}

export function writeExpenses({ type, region, state: st, size, basis, end, v }) {
  const parts = [`type=${type}`, `region=${region}`];
  if (st) parts.push(`state=${st}`);
  if (size) parts.push(`size=${sizeSlug(size)}`);
  parts.push(`basis=${basis}`, `years=${end - 2}-${end}`, `v=${v}`);
  return `?${parts.join("&")}`;
}

// State names for the state filter and headlines. Codes not listed here
// (territories with few filings, foreign codes) are never offered.
export const STATE_NAMES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
