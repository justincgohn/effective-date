"""Federal Reserve Board Senior Loan Officer Opinion Survey, commercial real estate."""

from __future__ import annotations

from ed.rates import fedzip

URL = "https://www.federalreserve.gov/releases/sloos/data/FRB_SLOOS_xml.zip"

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


def parse(raw: bytes) -> dict[str, dict]:
    return fedzip.parse(
        raw, CODES, frequency="quarterly", source="sloos",
        unit="net percent", labels=LABELS,
    )


def fetch() -> dict[str, dict]:
    return fedzip.read(
        URL, CODES, frequency="quarterly", source="sloos",
        unit="net percent", labels=LABELS,
    )
