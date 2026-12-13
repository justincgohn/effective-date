"""Cleaning rules for parsed Exhibit 102 rows.

Each function returns a new row and leaves its input alone.
"""

from __future__ import annotations

from ed import config

DEFEASED_CODES = {"F"}  # fully defeased
DEFEASED_PROPERTY_STATUS = "3"  # Reg AB II property status: defeased
# Liquidation/prepayment code 1 is a partial curtailment; the loan lives on.
PARTIAL_LIQUIDATION = "1"

# Rule 5: figures that, on a portfolio sub-property without its own
# allocated value, can only be the whole loan's numbers repeated.
_LOAN_LEVEL_FIGURES = (
    "noi_sec", "ncf_sec", "revenue_sec", "opex_sec", "dscr_ncf_sec",
    "revenue_recent", "opex_recent", "noi_recent",
)


def is_terminated(liquidation_code: str | None) -> bool:
    """True when a liquidation or prepayment code means the loan is gone."""
    return liquidation_code is not None and liquidation_code != PARTIAL_LIQUIDATION


def _positive(value):
    return value if value is not None and value > 0 else None


def _nonzero(value):
    return value if value else None


def _occupancy(value):
    if value is None or value <= 0 or value > 100:
        return None
    return value / 100 if value > 1.0 else value


def clean_loan(row: dict) -> dict | None:
    row = dict(row)
    if row.get("origination_date") is None:
        return None
    row["original_amount"] = _positive(row.get("original_amount"))
    rate = row.get("note_rate")
    if rate is not None and rate < 0.25:
        rate = round(rate * 100, 6)
    row["note_rate"] = rate
    row["excluded"] = row.get("defeased_code") in DEFEASED_CODES or is_terminated(
        row.get("liquidation_code")
    )
    return row


def clean_property(row: dict) -> dict | None:
    if row.get("type_code") not in config.TYPE_MAP:
        return None
    row = dict(row)
    for key in ("value_sec", "sqft", "units", "revenue_sec", "revenue_recent"):
        row[key] = _positive(row.get(key))
    for key in ("opex_sec", "opex_recent"):
        row[key] = _nonzero(row.get(key))
    row["occ_sec"] = _occupancy(row.get("occ_sec"))
    if row.get("prop_seq", 1) > 1 and row.get("value_sec") is None:
        for key in _LOAN_LEVEL_FIGURES:
            row[key] = None
    row["excluded"] = bool(
        row.get("defeased_code") in DEFEASED_CODES
        or row.get("status_code") == DEFEASED_PROPERTY_STATUS
        or is_terminated(row.get("loan_liquidation_code"))
    )
    return row
