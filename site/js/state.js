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
