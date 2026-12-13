"""Federal Reserve Board Senior Loan Officer Opinion Survey, commercial real estate."""

from __future__ import annotations

import calendar

from ed.rates import fedzip

URL = "https://www.federalreserve.gov/releases/sloos/data/FRB_SLOOS_xml.zip"

# Keep every quarter in the release, not just those from SERIES_START. The
# charts still start in 2016, but a streak sentence counts back through the
# whole history. The release's commercial real estate series begin in the
# fourth quarter of 2013.
START = ""

CODES = {
    "std_construction": "SUBLPDRCSC_N.Q",
    "std_nonres": "SUBLPDRCSN_N.Q",
    "std_multifamily": "SUBLPDRCSM_N.Q",
    "dem_construction": "SUBLPDRCDC_N.Q",
    "dem_nonres": "SUBLPDRCDN_N.Q",
    "dem_multifamily": "SUBLPDRCDM_N.Q",
}

LABELS = {
    "std_construction": "Lending standards, construction and land development (net percent tightening)",
    "std_nonres": "Lending standards, nonfarm nonresidential (net percent tightening)",
    "std_multifamily": "Lending standards, multifamily (net percent tightening)",
    "dem_construction": "Loan demand, construction and land development (net percent stronger)",
    "dem_nonres": "Loan demand, nonfarm nonresidential (net percent stronger)",
    "dem_multifamily": "Loan demand, multifamily (net percent stronger)",
}


def survey_month_end(quarter_end: str) -> str:
    """Date a quarterly value to the month end of its survey month.

    The Fed runs the survey in January, April, July and October, the first
    month of each quarter, but stamps the value with the quarter end. So
    2026-12-31 (Q4) becomes 2026-10-31, the end of the October survey month.
    """
    year, month = int(quarter_end[:4]), int(quarter_end[5:7])
    first = month - (month - 1) % 3
    last_day = calendar.monthrange(year, first)[1]
    return f"{year:04d}-{first:02d}-{last_day:02d}"


def _redate(series: dict[str, dict]) -> dict[str, dict]:
    for s in series.values():
        s["dates"] = [survey_month_end(d) for d in s["dates"]]
    return series


def parse(raw: bytes) -> dict[str, dict]:
    return _redate(fedzip.parse(
        raw, CODES, frequency="quarterly", source="sloos",
        unit="net percent", labels=LABELS, start=START,
    ))


def fetch() -> dict[str, dict]:
    return _redate(fedzip.read(
        URL, CODES, frequency="quarterly", source="sloos",
        unit="net percent", labels=LABELS, start=START,
    ))
