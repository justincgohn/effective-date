"""EDGAR form index, ABS-EE filing list, Exhibit 102 lookup and CMBS test."""

from __future__ import annotations

import datetime as dt
import json
import re
import urllib.error
from typing import NamedTuple

from ed import http

FORM_IDX_URL = "https://www.sec.gov/Archives/edgar/full-index/{year}/QTR{q}/form.idx"
FILING_INDEX_URL = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/index.json"
FILE_URL = "https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{name}"

CMBS_NAMESPACE = b"/absee/cmbs/assetdata"
_EX102_NAME = re.compile(r"^ex[-_]?h?[-_]?102.*\.xml$", re.I)
_ACCESSION_IN_PATH = re.compile(r"/(\d{10}-\d{2}-\d{6})\.txt$")
_ROW_TAIL = re.compile(r"(\d+)\s+(\d{4}-\d{2}-\d{2})\s+(edgar/\S+)\s*$")


class Filing(NamedTuple):
    cik: str
    accession: str
    filed: dt.date
    form: str


def _quarters(start_quarter: str, today: dt.date) -> list[tuple[int, int]]:
    year, q = int(start_quarter[:4]), int(start_quarter[-1])
    last = (today.year, (today.month - 1) // 3 + 1)
    out = []
    while (year, q) <= last:
        out.append((year, q))
        year, q = (year + 1, 1) if q == 4 else (year, q + 1)
    return out


def parse_form_idx(text: str) -> list[Filing]:
    """Return the ABS-EE rows of one form.idx. Columns are fixed width."""
    filings = []
    for line in text.splitlines():
        if not line.startswith("ABS-EE") or line[6:7].strip():
            continue  # other forms, and variants such as ABS-EE/A
        # Columns shift between index files, so read from the right.
        match = _ROW_TAIL.search(line)
        if not match:
            continue
        cik, filed, path = match.groups()
        accession = _ACCESSION_IN_PATH.search(path)
        if not accession:
            continue
        filings.append(
            Filing(cik, accession.group(1), dt.date.fromisoformat(filed), "ABS-EE")
        )
    return filings


def abs_ee_filings(
    start_quarter: str = "2016Q4", today: dt.date | None = None
) -> list[Filing]:
    """All ABS-EE filings from `start_quarter` through the current quarter."""
    today = today or dt.date.today()
    current = (today.year, (today.month - 1) // 3 + 1)
    filings: list[Filing] = []
    for year, q in _quarters(start_quarter, today):
        is_current = (year, q) == current
        try:
            body = http.fetch(
                FORM_IDX_URL.format(year=year, q=q),
                cache_key=f"sec/form-{year}Q{q}.idx",
                max_age_days=1 if is_current else None,
            )
        except urllib.error.HTTPError as err:
            if is_current and err.code == 404:
                continue  # quarter index not published yet
            raise
        filings.extend(parse_form_idx(body.decode("latin-1")))
    # A filing with co-registrants (trust plus depositor) appears once per
    # CIK. Keep the trust: it is registered at issuance, so its CIK is the
    # largest. Rows sort by company name, so "first listed" is often the
    # depositor.
    unique: dict[str, Filing] = {}
    for f in filings:
        kept = unique.get(f.accession)
        if kept is None or int(f.cik) > int(kept.cik):
            unique[f.accession] = f
    return sorted(unique.values(), key=lambda f: (f.filed, f.accession))


def ex102_url(filing: Filing) -> str | None:
    """URL of the Exhibit 102 XML in a filing, or None if it has none."""
    acc = filing.accession.replace("-", "")
    cik = filing.cik.lstrip("0") or "0"
    body = http.fetch(
        FILING_INDEX_URL.format(cik=cik, acc=acc),
        cache_key=f"sec/index-{filing.accession}.json",
    )
    items = json.loads(body).get("directory", {}).get("item", [])
    for item in items:
        name = item.get("name", "")
        if _EX102_NAME.match(name):
            return FILE_URL.format(cik=cik, acc=acc, name=name)
    return None


def is_cmbs(xml_head: bytes) -> bool:
    """True when the root namespace is the CMBS asset data schema."""
    return CMBS_NAMESPACE in xml_head


HEAD_BYTES = 4096


def fetch_head(url: str, cache_key: str | None = None) -> bytes:
    """First 4 KB of a file, for `is_cmbs`, without downloading all of it.

    Sends a Range header. If the server ignores it and sends the whole file,
    only the head is kept, and the cache holds the head, never the full body.
    """
    body = http.fetch(
        url,
        cache_key=None if cache_key is None else cache_key + ".head",
        headers={"Range": f"bytes=0-{HEAD_BYTES - 1}"},
    )
    if len(body) > HEAD_BYTES:
        body = body[:HEAD_BYTES]
        if cache_key is not None:
            http._write_cache(cache_key + ".head", body)
    return body
