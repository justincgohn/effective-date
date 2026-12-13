"""New-loan terms: enrich each unique loan, then aggregate by type and month.

A loan arrives from dedupe with its property rows attached as `props`.
Property prop_seq 1 is the loan's own block. On a portfolio loan it holds
the portfolio total, so it is never added to its sub-properties.
"""

from __future__ import annotations

import statistics
from datetime import date

from ed import config
from ed.rates import h15

# Loans past these are kept for rate and spread, not for LTV or debt yield.
MAX_LTV = 1.5
MAX_DEBT_YIELD = 0.5

STATS_KEYS = (
    "n", "amount", "rate_w", "rate_med", "spread_w_bp", "spread_med_bp",
    "dscr_ncf_med", "ltv_w", "debt_yield_med", "io_share",
    "amort_med_months", "term_med_months",
)


def _interpolate(curve: dict[float, float], years: float) -> float | None:
    """Linear interpolation on the curve; flat beyond its ends."""
    if not curve:
        return None
    tenors = sorted(curve)
    if years <= tenors[0]:
        return curve[tenors[0]]
    if years >= tenors[-1]:
        return curve[tenors[-1]]
    for low, high in zip(tenors, tenors[1:]):
        if low <= years <= high:
            share = (years - low) / (high - low)
            return curve[low] + share * (curve[high] - curve[low])
    return None


def _is_io(loan: dict) -> bool | None:
    """Full-term interest only: amortization 0, or IO for the whole term.

    None when amortization is not reported.
    """
    amort = loan.get("amort_months")
    term = loan.get("original_term_months")
    io = loan.get("io_months") or 0
    if term is not None and io >= term:
        return True
    if amort is None:
        return None
    return amort <= 0


# A reported DSCR above this could be a multiple (co-op loans run up to
# about 85x) or a percentage (185 for 1.85x). The note sum decides
# (decision 0009).
DSCR_AMBIGUOUS = 20
# Read as a multiple, a true percentage implies about 1% of the note sum
# (3.3% at the 99th percentile of real loans). Only below this share is a
# DSCR above 20 divided by 100. Between this and the 98% floor the multiple
# stands and the floor falls back to the note sum, so a stale NCF can never
# turn into an amount far above the notes.
PERCENT_SHARE = 0.05


def _dscr(loan: dict, own: dict | None) -> float | None:
    """The DSCR as a multiple.

    At or below 20 the value is a multiple. Above 20 it is read as a
    multiple unless the amount it implies is under PERCENT_SHARE of the note
    sum; then it is a percentage and is divided by 100. Read as a multiple
    when there is no note sum or no implied amount to test.
    """
    value = (own or {}).get("dscr_ncf_sec")
    if value is None or value <= 0:
        return None
    if value <= DSCR_AMBIGUOUS:
        return value
    notes = loan.get("note_amount_sum")
    as_reported = _implied(loan, own, value)
    if notes and as_reported is not None and as_reported < PERCENT_SHARE * notes:
        return value / 100
    return value


def _sum(rows: list[dict], key: str) -> float | None:
    values = [r[key] for r in rows if r.get(key) is not None]
    return sum(values) if values else None


def _collateral(props: list[dict]) -> tuple[dict | None, list[dict]]:
    own = next((p for p in props if p.get("prop_seq", 1) == 1), None)
    subs = [p for p in props if p.get("prop_seq", 1) >= 2]
    return own, subs


def _is_total(own: dict | None, subs: list[dict]) -> bool:
    """prop_seq 1 holds the portfolio total when its value covers the subs."""
    if own is None or not subs or own.get("value_sec") is None:
        return False
    return own["value_sec"] >= (_sum(subs, "value_sec") or 0)


def _total(own: dict | None, subs: list[dict], props: list[dict], key: str) -> float | None:
    if subs and _is_total(own, subs) or not subs:
        if own is not None and own.get(key) is not None:
            return own[key]
        return _sum(subs, key)
    return _sum(props, key)


# An implied amount below this share of the notes held is a bad input
# (a stale NCF or DSCR); the whole loan cannot be smaller than its notes.
FLOOR = 0.98


def _whole_amount(loan: dict, own: dict | None,
                  value: float | None = None) -> tuple[float | None, str]:
    """Decision 0009: implied from NCF, DSCR, rate and amortization.

    The note sum stands in when the implied amount is missing, below the
    floor, or above the appraised value (a securitized loan is not larger
    than its collateral, so that is a bad DSCR or NCF, often off by 100x).
    """
    notes = loan.get("note_amount_sum")
    implied = _implied(loan, own, _dscr(loan, own))
    if implied is None or (notes and implied < FLOOR * notes):
        return notes, "notes"
    if notes and value and implied > value:
        return notes, "notes"
    return implied, "implied"


def _implied(loan: dict, own: dict | None, dscr: float | None) -> float | None:
    ncf = (own or {}).get("ncf_sec")
    rate = loan.get("note_rate")
    if ncf and ncf > 0 and dscr and rate and rate > 0:
        annual = rate / 100
        io = _is_io(loan)
        if io is None:
            return None
        if io:
            return ncf / (dscr * annual)
        r = annual / 12
        n = loan["amort_months"]
        factor = r / (1 - (1 + r) ** -n)
        return ncf / (dscr * 12 * factor)
    return None


def enrich(loan: dict, curve_series: dict) -> dict:
    """Add type_slug, spread_bp, whole_amount, ltv_basis, ltv, debt_yield."""
    out = dict(loan)
    props = loan.get("props") or []
    own, subs = _collateral(props)

    pool = subs if _is_total(own, subs) else props
    valued = [p for p in pool if p.get("value_sec")]
    largest = max(valued, key=lambda p: p["value_sec"]) if valued else (own or (props[0] if props else {}))
    out["type_slug"] = config.TYPE_MAP.get(largest.get("type_code"))

    spread = None
    term = loan.get("original_term_months")
    rate = loan.get("note_rate")
    if term and rate is not None and loan.get("origination_date"):
        tsy = _interpolate(h15.curve_on(curve_series, loan["origination_date"]), term / 12)
        if tsy is not None:
            spread = round((rate - tsy) * 100, 1)
    out["spread_bp"] = spread

    # Collateral totals: prop_seq 1 when it is the portfolio total (or the
    # only property), otherwise the sum of every property.
    value = _total(own, subs, props, "value_sec")
    noi = _total(own, subs, props, "noi_sec")

    whole, basis = _whole_amount(loan, own, value)
    out["whole_amount"] = whole
    out["ltv_basis"] = basis
    ltv = whole / value if whole and value else None
    dy = noi / whole if whole and noi is not None else None
    if (ltv is not None and ltv > MAX_LTV) or (dy is not None and dy > MAX_DEBT_YIELD):
        ltv = dy = None
    out["ltv"] = ltv
    out["debt_yield"] = dy
    out["dscr_ncf"] = _dscr(loan, own)
    out["io"] = _is_io(loan)
    return out


def _median(values: list[float]) -> float | None:
    return statistics.median(values) if values else None


def _weighted(rows: list[dict], key: str) -> float | None:
    pairs = [(r[key], r["whole_amount"]) for r in rows
             if r.get(key) is not None and r.get("whole_amount")]
    total = sum(w for _, w in pairs)
    if total:
        return sum(v * w for v, w in pairs) / total
    # No loan carries an amount: fall back to the plain mean.
    values = [r[key] for r in rows if r.get(key) is not None]
    return sum(values) / len(values) if values else None


def stats(rows: list[dict]) -> dict:
    """Stats for a set of enriched loans; every field but n is None when empty."""
    if not rows:
        return {k: (0 if k == "n" else None) for k in STATS_KEYS}
    amortizing = [r for r in rows if r.get("io") is False]
    known_io = [r for r in rows if r.get("io") is not None]
    return {
        "n": len(rows),
        "amount": _sum(rows, "whole_amount"),
        "rate_w": _weighted(rows, "note_rate"),
        "rate_med": _median([r["note_rate"] for r in rows if r.get("note_rate") is not None]),
        "spread_w_bp": _weighted(rows, "spread_bp"),
        "spread_med_bp": _median([r["spread_bp"] for r in rows if r.get("spread_bp") is not None]),
        "dscr_ncf_med": _median([r["dscr_ncf"] for r in rows if r.get("dscr_ncf") is not None]),
        "ltv_w": _weighted(rows, "ltv"),
        "debt_yield_med": _median([r["debt_yield"] for r in rows if r.get("debt_yield") is not None]),
        "io_share": (sum(1 for r in known_io if r["io"]) / len(known_io)) if known_io else None,
        "amort_med_months": _median([r["amort_months"] for r in amortizing if r.get("amort_months")]),
        "term_med_months": _median([r["original_term_months"] for r in rows
                                    if r.get("original_term_months")]),
    }


def _prior_months(month: str, count: int) -> list[str]:
    year, mon = int(month[:4]), int(month[5:7])
    out = []
    for _ in range(count):
        out.append(f"{year:04d}-{mon:02d}")
        mon -= 1
        if mon == 0:
            year, mon = year - 1, 12
    return out


def aggregate(enriched: list[dict], months: list[str]) -> dict:
    """loans.json: {months, types: {slug: {YYYY-MM: {window, month}}}}.

    `window` is the trailing three origination months ending on the month.
    Every slug in TYPE_MAP plus `all` appears for every month.
    """
    by_month: dict[str, list[dict]] = {}
    for row in enriched:
        if row.get("origination_date"):
            by_month.setdefault(row["origination_date"][:7], []).append(row)

    slugs = ["all"] + sorted(set(config.TYPE_MAP.values()))
    types: dict = {slug: {} for slug in slugs}
    for month in months:
        window_rows = [r for m in _prior_months(month, 3) for r in by_month.get(m, [])]
        month_rows = by_month.get(month, [])
        for slug in slugs:
            pick = (lambda rs: rs) if slug == "all" else (
                lambda rs, s=slug: [r for r in rs if r.get("type_slug") == s])
            types[slug][month] = {"window": stats(pick(window_rows)),
                                  "month": stats(pick(month_rows))}
    return {"months": list(months), "types": types}
