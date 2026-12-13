"""Exhibit 102 (CMBS asset data) XML to loan and property rows.

One `assets` element is one loan record with at most one nested `property`.
A portfolio loan appears as its own record (number "4", holding the loan
fields and a property block that totals the portfolio) followed by property
only records numbered "4-001", "4-002" and so on. Those become extra property
rows of loan "4" with prop_seq 2, 3 and so on. The loan's own property block
is prop_seq 1.

Dates in the filings are MM-DD-YYYY; rows carry ISO dates. Blank fields are
None. Nothing is cleaned here; see clean.py.
"""

from __future__ import annotations

import datetime as dt
import io
import re
import xml.etree.ElementTree as ET

LoanRow = dict
PropertyRow = dict

_SUB_NUMBER = re.compile(r"^(?P<base>.+)-(?P<n>\d+)$")

# row key -> schema element name
_LOAN_TEXT = {
    "asset_number": "assetNumber",
    "payment_status": "paymentStatusLoanCode",
    "liquidation_code": "liquidationPrepaymentCode",
}
_LOAN_DATE = {
    "origination_date": "originationDate",
    "maturity_date": "maturityDate",
    "reporting_period_end": "reportingPeriodEndDate",
}
_LOAN_FLOAT = {
    "original_amount": "originalLoanAmount",
    "note_rate": "originalInterestRatePercentage",
}
_LOAN_INT = {
    "original_term_months": "originalTermLoanNumber",
    "amort_months": "originalAmortizationTermNumber",
    "io_months": "originalInterestOnlyTermNumber",
}

_PROP_TEXT = {
    "type_code": "propertyTypeCode",
    "defeased_code": "DefeasedStatusCode",
    "status_code": "propertyStatusCode",
}
_PROP_DATE = {
    "value_sec_date": "valuationSecuritizationDate",
    "fin_start": "mostRecentFinancialsStartDate",
    "fin_end": "mostRecentFinancialsEndDate",
}
_PROP_FLOAT = {
    "value_sec": "valuationSecuritizationAmount",
    "noi_sec": "netOperatingIncomeSecuritizationAmount",
    "ncf_sec": "netCashFlowFlowSecuritizationAmount",
    "revenue_sec": "revenueSecuritizationAmount",
    "opex_sec": "operatingExpensesSecuritizationAmount",
    "dscr_ncf_sec": "debtServiceCoverageNetCashFlowSecuritizationPercentage",
    "occ_sec": "physicalOccupancySecuritizationPercentage",
    "revenue_recent": "mostRecentRevenueAmount",
    "opex_recent": "operatingExpensesAmount",
    "noi_recent": "mostRecentNetOperatingIncomeAmount",
}
# Fields with a current and a securitization-time element; current first.
_PROP_INT_FALLBACK = {
    "sqft": ("netRentableSquareFeetNumber", "netRentableSquareFeetSecuritizationNumber"),
    "units": ("unitsBedsRoomsNumber", "unitsBedsRoomsSecuritizationNumber"),
}

# A property block with none of these is an empty shell (a pari passu note
# such as 1A repeats the loan but carries no property facts).
_PROP_CORE = ("type_code", "state", "value_sec", "sqft", "units", "noi_sec",
              "revenue_sec")


def _text(value: str | None) -> str | None:
    value = (value or "").strip()
    return value or None


def _float(value: str | None) -> float | None:
    value = _text(value)
    if value is None:
        return None
    try:
        return float(value)
    except ValueError:
        return None


def _int(value: str | None) -> int | None:
    number = _float(value)
    return None if number is None else int(round(number))


def _date(value: str | None) -> str | None:
    value = _text(value)
    if value is None:
        return None
    try:
        return dt.datetime.strptime(value, "%m-%d-%Y").date().isoformat()
    except ValueError:
        return None


def _state(value: str | None) -> str | None:
    value = (_text(value) or "").upper()
    # Filers write "NA" for not applicable; it is not a state.
    return value if len(value) == 2 and value.isalpha() and value != "NA" else None


def _bool(value: str | None) -> bool | None:
    value = (_text(value) or "").lower()
    if value in ("true", "1", "y"):
        return True
    if value in ("false", "0", "n"):
        return False
    return None


def _children(element: ET.Element) -> dict[str, str | None]:
    return {child.tag.rpartition("}")[2]: child.text for child in element}


def _loan_row(fields: dict, prop_fields: dict) -> LoanRow:
    row: LoanRow = {}
    for key, name in _LOAN_TEXT.items():
        row[key] = _text(fields.get(name))
    for key, name in _LOAN_DATE.items():
        row[key] = _date(fields.get(name))
    for key, name in _LOAN_FLOAT.items():
        row[key] = _float(fields.get(name))
    for key, name in _LOAN_INT.items():
        row[key] = _int(fields.get(name))
    row["io_flag"] = _bool(fields.get("interestOnlyIndicator"))
    # Loan-level status that sits on the loan's own property block.
    row["defeased_code"] = _text(prop_fields.get("DefeasedStatusCode"))
    return row


def _property_row(
    asset_number: str, prop_seq: int, fields: dict, loan_liquidation_code: str | None
) -> PropertyRow:
    row: PropertyRow = {"asset_number": asset_number, "prop_seq": prop_seq}
    for key, name in _PROP_TEXT.items():
        row[key] = _text(fields.get(name))
    row["state"] = _state(fields.get("propertyState"))
    row["zip"] = (_text(fields.get("propertyZip")) or "")[:5] or None
    for key, name in _PROP_DATE.items():
        row[key] = _date(fields.get(name))
    for key, name in _PROP_FLOAT.items():
        row[key] = _float(fields.get(name))
    for key, names in _PROP_INT_FALLBACK.items():
        row[key] = next((_int(fields.get(n)) for n in names if _int(fields.get(n))), None)
    row["year_built"] = _int(fields.get("yearBuiltNumber"))
    row["loan_liquidation_code"] = loan_liquidation_code
    return row


def parse_ex102(xml: bytes) -> tuple[list[LoanRow], list[PropertyRow]]:
    """Parse one Exhibit 102 file into (loan rows, property rows)."""
    loans: list[LoanRow] = []
    props: list[PropertyRow] = []
    last_seq: dict[str, int] = {}  # highest prop_seq used per loan
    codes: dict[str, str | None] = {}  # raw liquidation code per loan
    root = None

    for event, element in ET.iterparse(io.BytesIO(xml), events=("start", "end")):
        if root is None:
            root = element
        if event != "end" or element.tag.rpartition("}")[2] != "assets":
            continue
        fields = {}
        prop_fields: dict = {}
        for child in element:
            name = child.tag.rpartition("}")[2]
            if name == "property":
                prop_fields = _children(child)
            else:
                fields[name] = child.text
        element.clear()
        root.clear()  # drop finished assets so they do not pile up

        number = _text(fields.get("assetNumber"))
        if number is None:
            continue

        sub = _SUB_NUMBER.match(number)
        # A loan record has an origination date or no "-NNN" suffix. A
        # sub-property record has neither. A blank amount does not matter.
        is_loan = sub is None or _date(fields.get("originationDate")) is not None
        if is_loan:
            loan = _loan_row(fields, prop_fields)
            loans.append(loan)
            owner = number
            last_seq[owner] = 1  # prop_seq 1 is reserved for the loan's own block
            codes[owner] = loan["liquidation_code"]
            seq = 1
        else:
            owner = sub.group("base")
            if owner not in last_seq:
                continue  # sub-property with no loan record ahead of it
            seq = last_seq[owner] + 1
        if not prop_fields:
            continue
        row = _property_row(owner, seq, prop_fields, codes[owner])
        if not any(row[k] is not None for k in _PROP_CORE):
            continue
        last_seq[owner] = max(last_seq[owner], seq)
        props.append(row)

    return loans, props
