"""Federal Reserve Bank of New York reference rates: EFFR, target range, SOFR."""

from __future__ import annotations

import json
from datetime import date

from ed import config, http

EFFR_URL = "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json"
SOFR_URL = "https://markets.newyorkfed.org/api/rates/secured/sofr/search.json"

_SERIES = {
    "EFFR": ("effr", "Effective federal funds rate", "effr"),
    "SOFR": ("sofr", "Secured Overnight Financing Rate", "sofr"),
}


def _rows(raw: bytes) -> list[dict]:
    return json.loads(raw)["refRates"]


def _number(value) -> float | None:
    if value is None or value == "":
        return None
    return float(value)


def parse(raw: bytes) -> dict[str, dict]:
    """Parse one search.json response into {"effr": Series} or {"sofr": Series}."""
    rows = _rows(raw)
    if not rows:
        return {}
    kind = rows[0]["type"]
    key, label, source = _SERIES[kind]
    by_date = {r["effectiveDate"]: _number(r.get("percentRate")) for r in rows}
    dates = sorted(by_date)
    return {
        key: {
            "label": label,
            "unit": "percent",
            "frequency": "daily",
            "source": source,
            "dates": dates,
            "values": [by_date[d] for d in dates],
        }
    }


def _search(base: str, start: str, name: str) -> bytes:
    end = date.today().isoformat()
    # one request per start date and day; a fresh copy is good for a day
    return http.fetch(
        f"{base}?startDate={start}&endDate={end}",
        cache_key=f"nyfed/{name}-{start}-{end}.json",
        max_age_days=1,
    )


def fetch() -> dict[str, dict]:
    out = parse(_search(EFFR_URL, config.SERIES_START, "effr"))
    out.update(parse(_search(SOFR_URL, config.SOFR_START, "sofr")))
    return out


def target_changes(effr_rows: list[dict]) -> dict:
    """Collapse daily target fields into change events from 2008-12-16.

    Rows carry `effectiveDate`, `targetRateFrom` and `targetRateTo`. Before
    the range was set, only `targetRateFrom` is present; it counts as a point
    target. The first row on or after 2008-12-16 starts the list.
    """
    changes: list[dict] = []
    last: tuple[float, float] | None = None
    for row in sorted(effr_rows, key=lambda r: r["effectiveDate"]):
        day = row["effectiveDate"]
        if day < config.TARGET_START:
            continue
        lower = _number(row.get("targetRateFrom"))
        if lower is None:
            continue
        upper = _number(row.get("targetRateTo"))
        if upper is None:
            upper = lower
        if (lower, upper) != last:
            changes.append({"date": day, "lower": lower, "upper": upper})
            last = (lower, upper)
    return {"source": "target", "changes": changes}


def fetch_target() -> dict:
    """Fetch EFFR rows back to 2008-12-16 and return the target change events."""
    raw = _search(EFFR_URL, config.TARGET_START, "effr")
    return target_changes(_rows(raw))
