"""Federal Reserve Board charge-off and delinquency rates, commercial real estate."""

from __future__ import annotations

from ed.rates import fedzip

URL = "https://www.federalreserve.gov/releases/chargeoff/data/FRB_CHGDEL_xml.zip"

# Seasonally adjusted, all commercial banks. The `%` is part of the code.
CODES = {
    "cre_chargeoff": "STFBQCSX%STFBAILSX_XDO_MA.Q",
    "cre_delinquency": "STFBQDSX%STFBAILSX_XEOP_XDO_MA.Q",
}

LABELS = {
    "cre_chargeoff": "Charge-off rate, commercial real estate loans, all banks, seasonally adjusted",
    "cre_delinquency": "Delinquency rate, commercial real estate loans, all banks, seasonally adjusted",
}


def parse(raw: bytes) -> dict[str, dict]:
    return fedzip.parse(
        raw, CODES, frequency="quarterly", source="chgdel", labels=LABELS
    )


def fetch() -> dict[str, dict]:
    return fedzip.read(
        URL, CODES, frequency="quarterly", source="chgdel", labels=LABELS
    )
