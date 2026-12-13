"""Operating expense rows: underwritten (U) and actual (A) ratios."""

import datetime as dt

from ed import config

KEPT = {"office", "retail", "industrial", "multifamily", "lodging",
        "mixed-use", "self-storage", "manufactured-housing"}
SQFT_TYPES = {"office", "retail", "industrial", "mixed-use"}
COLUMNS = ["type", "region", "state", "size_band", "built_band",
           "basis", "year", "ratio", "per_unit", "prop"]
MONTH_DAYS = 365.25 / 12


def _band(bands, value):
    if value is None:
        return None
    for label, low, high in bands:
        if value >= low and (high is None or value <= high):
            return label
    return None


def _row(p, basis, year, revenue, opex):
    slug = config.TYPE_MAP.get(p.get("type_code"))
    if slug not in KEPT or not revenue or opex is None or revenue <= 0:
        return None
    ratio = opex / revenue
    if ratio < 0.05 or ratio > 1.00:
        return None
    if slug in SQFT_TYPES:
        size, key = p.get("sqft"), "sqft"
    elif slug == "lodging":
        size, key = p.get("units"), "rooms"
    else:
        size, key = p.get("units"), "units"
    if not size or size <= 0:
        size = None
    built = p.get("year_built")
    if built is not None and built < 1800:
        built = None
    state = p.get("state")
    if state not in config.REGION_OF_STATE:
        # Outside the 50 states and DC (for example PR or VI), or not a state.
        # The row counts nationwide only.
        state = None
    per_unit = opex / size if size else None
    low, high = config.PER_UNIT_BOUNDS[slug]
    if per_unit is not None and not low <= per_unit <= high:
        per_unit = None
    return {
        "type": slug,
        "region": config.REGION_OF_STATE.get(state),
        "state": state,
        "size_band": _band(config.SIZE_BANDS[key], size),
        "built_band": _band(config.BUILT_BANDS, built),
        "basis": basis,
        "year": year,
        "ratio": ratio,
        "per_unit": per_unit,
    }


def _property_key(s, index):
    """One property across its yearly statements.

    The statement key without the year-end: origination date, ZIP, type,
    size and year built. A statement missing one of those falls back to its
    deal, asset number and property sequence, or to its own position.
    """
    key = (s.get("origination_date"), s.get("zip"), s.get("type_code"),
           s.get("sqft") or s.get("units"), s.get("year_built"))
    if all(part is not None for part in key):
        return key
    deal = s.get("deal") or s.get("trust")
    if deal is not None and s.get("asset_number") is not None:
        return ("asset", deal, s["asset_number"], s.get("prop_seq", 1))
    return ("row", index)


def _underwritten_props(props):
    live = [p for p in props if not p.get("excluded")]
    subs = [p for p in live if (p.get("prop_seq") or 1) >= 2
            and p.get("revenue_sec") and p.get("opex_sec") is not None]
    if subs:
        return subs
    return [p for p in live if (p.get("prop_seq") or 1) == 1]


def _months(start, end):
    s, e = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    return ((e - s).days + 1) / MONTH_DAYS


def rows(unique_loans, statements):
    out = []
    for ln in unique_loans:
        if ln.get("excluded"):
            continue
        year = ln["securitized"].year
        for p in _underwritten_props(ln.get("props") or []):
            r = _row(p, "U", year, p.get("revenue_sec"), p.get("opex_sec"))
            if r:
                r["prop"] = None
                out.append(r)
    # Actual rows carry a property number, so the site can count each
    # property once in a window of years. The number is assigned in build
    # order and means nothing outside this file.
    numbers: dict = {}
    for index, s in enumerate(statements):
        if s.get("excluded") or not s.get("fin_start") or not s.get("fin_end"):
            continue
        try:
            months = _months(s["fin_start"], s["fin_end"])
        except (ValueError, TypeError):
            continue
        if not 11.5 <= months <= 12.5:
            continue
        year = int(s["fin_end"][:4])
        r = _row(s, "A", year, s.get("revenue_recent"), s.get("opex_recent"))
        if r:
            r["prop"] = numbers.setdefault(_property_key(s, index), len(numbers))
            out.append(r)
    return out


def columnar(rows_):
    cols = {c: [] for c in COLUMNS}
    for r in rows_:
        for c in COLUMNS:
            v = r[c]
            if c == "ratio":
                v = round(v, 4)
            elif c == "per_unit" and v is not None:
                v = round(v, 2)
            cols[c].append(v)
    years = [min(cols["year"]), max(cols["year"])] if rows_ else [None, None]
    return {"years": years, "columns": cols, "rows": len(rows_)}
