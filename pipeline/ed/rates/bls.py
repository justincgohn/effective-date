"""Bureau of Labor Statistics Producer Price Index series for construction cost."""

from __future__ import annotations

import calendar
import json
from datetime import date

from ed import config, http

URL = "https://api.bls.gov/publicAPI/v1/timeseries/data/"

CODES = {
    "industrial": "PCU236211236211",
    "warehouse": "PCU236221236221",
    "school": "PCU236222236222",
    "office": "PCU236223236223",
    "health_care": "PCU236224236224",
    "inputs": "WPUIP2310001",
}

LABELS = {
    "industrial": "PPI, new industrial building construction",
    "warehouse": "PPI, new warehouse building construction",
    "school": "PPI, new school building construction",
    "office": "PPI, new office building construction",
    "health_care": "PPI, new health care building construction",
    "inputs": "PPI, inputs to new construction, goods",
}

FIRST_YEAR = 2016


def _this_year() -> int:
    return date.today().year


def parse(raw: bytes) -> dict[str, dict]:
    """Parse one BLS response. Monthly rows only; M13 annual averages are dropped."""
    payload = json.loads(raw)
    if payload.get("status") != "REQUEST_SUCCEEDED":
        raise ValueError(f"BLS request failed: {payload.get('message')}")
    key_of = {code: key for key, code in CODES.items()}
    out: dict[str, dict] = {}
    for series in payload["Results"]["series"]:
        key = key_of.get(series["seriesID"])
        if key is None:
            continue
        by_date: dict[str, float | None] = {}
        for row in series["data"]:
            period = row["period"]
            if not (period.startswith("M") and period != "M13"):
                continue
            month = int(period[1:])
            try:
                value = float(row["value"])
            except (TypeError, ValueError):
                value = None  # BLS uses "-" for not available
            year = int(row["year"])
            last_day = calendar.monthrange(year, month)[1]
            # dated to the month end, so October 2026 is 2026-10-31
            by_date[f"{year:04d}-{month:02d}-{last_day:02d}"] = value
        dates = sorted(by_date)
        out[key] = {
            "label": LABELS[key],
            "unit": "index",
            "frequency": "monthly",
            "source": "ppi",
            "dates": dates,
            "values": [by_date[d] for d in dates],
        }
    return out


def splice(*posts: dict[str, dict]) -> dict[str, dict]:
    """Join parsed posts into one series per key. A later post wins a repeated month."""
    merged: dict[str, dict] = {}
    for post in posts:
        for key, series in post.items():
            if key not in merged:
                merged[key] = {**series, "_by_date": {}}
            by_date = merged[key]["_by_date"]
            by_date.update(zip(series["dates"], series["values"]))
    for series in merged.values():
        by_date = series.pop("_by_date")
        series["dates"] = sorted(by_date)
        series["values"] = [by_date[d] for d in series["dates"]]
    return merged


def _post(start: int, end: int) -> bytes:
    body = json.dumps(
        {
            "seriesid": list(CODES.values()),
            "startyear": str(start),
            "endyear": str(end),
        }
    ).encode()
    # The unregistered limit is 25 queries a day, so reuse a day-old copy.
    cache_key = f"bls/ppi-{start}-{end}.json"
    raw = http.fetch(
        URL,
        cache_key=cache_key,
        max_age_days=1,
        data=body,
        headers={"Content-Type": "application/json"},
    )
    # BLS answers 200 with REQUEST_NOT_PROCESSED at the daily limit. fetch has
    # already cached that body, so remove it or every run today would reuse it.
    try:
        status = json.loads(raw).get("status")
    except ValueError:
        status = None
    if status != "REQUEST_SUCCEEDED":
        (config.CACHE_DIR / "raw" / cache_key).unlink(missing_ok=True)
        raise ValueError(f"BLS request failed: {status}")
    return raw


def fetch() -> dict[str, dict]:
    """Post in windows of at most ten years (the v1 limit), from 2016 to this year.

    Through 2026 that is two posts: 2016 to 2025, then 2026. A GET ignores the
    year range, so every call is a POST.
    """
    this_year = _this_year()
    posts = []
    start = FIRST_YEAR
    while start <= this_year:
        end = min(start + 9, this_year)
        posts.append(parse(_post(start, end)))
        start = end + 1
    return splice(*posts)
