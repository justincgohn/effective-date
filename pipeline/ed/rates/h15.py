"""Federal Reserve Board H.15: bank prime loan rate and Treasury constant maturities."""

from __future__ import annotations

import bisect

from ed.rates import fedzip

URL = "https://www.federalreserve.gov/releases/h15/data/FRB_h15_xml.zip"

CODES = {
    "prime": "RIFSPBLP_N.B",
    "ust_1y": "RIFLGFCY01_N.B",
    "ust_2y": "RIFLGFCY02_N.B",
    "ust_3y": "RIFLGFCY03_N.B",
    "ust_5y": "RIFLGFCY05_N.B",
    "ust_7y": "RIFLGFCY07_N.B",
    "ust_10y": "RIFLGFCY10_N.B",
    "ust_20y": "RIFLGFCY20_N.B",
    "ust_30y": "RIFLGFCY30_N.B",
}

LABELS = {
    "prime": "Bank prime loan rate",
    **{
        f"ust_{n}y": f"{n}-year Treasury constant maturity yield"
        for n in (1, 2, 3, 5, 7, 10, 20, 30)
    },
}

TENORS = {f"ust_{n}y": float(n) for n in (1, 2, 3, 5, 7, 10, 20, 30)}

# A prior-day lookup never reaches back further than this many calendar days.
MAX_LOOKBACK_DAYS = 7


def parse(raw: bytes) -> dict[str, dict]:
    return fedzip.parse(
        raw, CODES, frequency="daily", source="h15", labels=LABELS
    )


def fetch() -> dict[str, dict]:
    return fedzip.read(
        URL, CODES, frequency="daily", source="h15", labels=LABELS
    )


def _value_on_or_before(series: dict, date: str) -> float | None:
    dates, values = series["dates"], series["values"]
    i = bisect.bisect_right(dates, date) - 1
    floor = _days(date) - MAX_LOOKBACK_DAYS
    while i >= 0 and _days(dates[i]) >= floor:
        if values[i] is not None:
            return values[i]
        i -= 1
    return None


def _days(iso: str) -> int:
    from datetime import date as _date

    return _date.fromisoformat(iso).toordinal()


def curve_on(series: dict, date: str) -> dict[float, float]:
    """Tenor in years to yield, for `date` or the prior business day.

    Each tenor reads the latest non-null value on or before `date`, within
    seven calendar days. A tenor with no such value is left out.
    """
    curve: dict[float, float] = {}
    for key, years in TENORS.items():
        if key not in series:
            continue
        value = _value_on_or_before(series[key], date)
        if value is not None:
            curve[years] = value
    return curve
