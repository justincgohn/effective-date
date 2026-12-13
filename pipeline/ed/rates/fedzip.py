"""Shared reader for Federal Reserve Board release XML zips.

H.15, SLOOS and CHGDEL all ship as one zip holding a `*_data.xml` file in the
same compact layout: `<kf:Series SERIES_NAME=...>` holding `<frb:Obs>` rows
with OBS_STATUS, OBS_VALUE and TIME_PERIOD. A no-value row is marked -9999,
status ND, or a blank value. All three read as None.
"""

from __future__ import annotations

import io
import zipfile
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

from ed import config, http

_NO_VALUE = {"", "-9999", "ND", "NA", "NC"}


def to_value(text: str | None, status: str | None = None) -> float | None:
    """Parse one observation. No-value markers become None."""
    if status is not None and status.strip() in ("ND", "NA", "NC"):
        return None
    if text is None:
        return None
    text = text.strip()
    if text in _NO_VALUE:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    if value == -9999:
        return None
    return value


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def parse(
    raw: bytes,
    codes: dict[str, str],
    *,
    frequency: str,
    source: str,
    unit: str = "percent",
    labels: dict[str, str] | None = None,
    start: str = config.SERIES_START,
) -> dict[str, dict]:
    """Parse a release zip. `codes` maps our series key to the SERIES_NAME.

    Observations before `start` are dropped. Dates are ISO strings, sorted
    ascending, one per date.
    """
    key_of = {name: key for key, name in codes.items()}
    labels = labels or {}
    found: dict[str, dict[str, float | None]] = {}

    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        member = next(n for n in zf.namelist() if n.endswith("_data.xml"))
        current: str | None = None
        with zf.open(member) as fh:
            for event, elem in ET.iterparse(fh, events=("start", "end")):
                name = _local(elem.tag)
                if event == "start" and name == "Series":
                    series_name = elem.get("SERIES_NAME")
                    current = key_of.get(series_name)
                    if current is not None and current in found:
                        # a second block with the same name: keep the first
                        current = None
                    elif current is not None:
                        found[current] = {}
                elif event == "end" and name == "Obs":
                    if current is not None:
                        date = elem.get("TIME_PERIOD")
                        if date is not None and date >= start:
                            found[current][date] = to_value(
                                elem.get("OBS_VALUE"), elem.get("OBS_STATUS")
                            )
                    elem.clear()
                elif event == "end" and name == "Series":
                    current = None
                    elem.clear()

    missing = [k for k in codes if k not in found]
    if missing:
        raise ValueError(f"series not found in release zip: {missing}")

    out: dict[str, dict] = {}
    for key in codes:
        rows = sorted(found[key].items())
        out[key] = {
            "label": labels.get(key, key),
            "unit": unit,
            "frequency": frequency,
            "source": source,
            "dates": [d for d, _ in rows],
            "values": [v for _, v in rows],
        }
    return out


def read(
    url: str,
    codes: dict[str, str],
    *,
    frequency: str,
    source: str,
    unit: str = "percent",
    labels: dict[str, str] | None = None,
    start: str = config.SERIES_START,
) -> dict[str, dict]:
    """Fetch a release zip (cached one day) and parse it."""
    cache_key = "fed/" + urlsplit(url).path.rsplit("/", 1)[-1]
    raw = http.fetch(url, cache_key=cache_key, max_age_days=1)
    return parse(
        raw, codes, frequency=frequency, source=source,
        unit=unit, labels=labels, start=start,
    )
