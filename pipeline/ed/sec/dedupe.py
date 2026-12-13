"""Collapse loans and property statements that appear in more than one filing.

A pari passu loan is split into notes held by several trusts, and every trust
repeats it in each filing. Rows come from the store, so each carries `trust`
(CIK) and `filed` (ISO date). Nothing here drops excluded rows; the caller
filters on `excluded` first.

Loans join on any of three keys (see `groups`). `loan_key` and `ncf_key`
are not used when a field is missing; `asset_key` needs only the asset
number, so rows with no rate still join within one trust; a row with no usable key stays its own loan. A statement key
with a field missing is never collapsed.
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

UniqueLoan = dict
Statement = dict


def _filing_id(row: dict) -> tuple:
    return (row["trust"], row["filed"], row["asset_number"])


def loan_key(loan: dict, first_prop: dict | None) -> tuple | None:
    """(origination, rate, maturity, zip) or None when any part is missing."""
    rate = loan.get("note_rate")
    key = (
        loan.get("origination_date"),
        None if rate is None else round(rate, 4),
        loan.get("maturity_date"),
        (first_prop or {}).get("zip"),
    )
    return None if any(part is None for part in key) else key


def ncf_key(loan: dict, first_prop: dict | None) -> tuple | None:
    """(origination, rate, NCF) or None when any part is missing.

    A portfolio loan's trusts can each list a different first property, so
    the ZIP key misses them; the loan's underwritten NCF at securitization
    is the same in every trust's filing. Maturity is left out because some
    filers report the fully extended date and others the initial one.
    """
    ncf = (first_prop or {}).get("ncf_sec")
    rate = loan.get("note_rate")
    key = (
        loan.get("origination_date"),
        None if rate is None else round(rate, 4),
        round(ncf) if ncf and ncf > 0 else None,
    )
    return None if any(part is None for part in key) else ("ncf",) + key


def _first_props(props: list[dict]) -> dict:
    """Lowest prop_seq row for each (trust, filed, asset_number)."""
    first: dict = {}
    for row in props:
        ident = _filing_id(row)
        if ident not in first or row.get("prop_seq", 1) < first[ident].get("prop_seq", 1):
            first[ident] = row
    return first


def asset_key(loan: dict) -> tuple | None:
    """Trust, asset number and note rate.

    The asset number alone is not enough: some trusts reuse a number for a
    different loan in a later filing. The rate (two decimals) keeps those
    apart, while a filing that corrects the origination date still joins.
    """
    if not loan.get("asset_number"):
        return None
    rate = loan.get("note_rate")
    return ("asset", loan["trust"], loan["asset_number"],
            None if rate is None else round(rate, 2))


def groups(loans: list[dict], first: dict) -> list[list[dict]]:
    """Loan rows grouped into real loans.

    Rows are one loan when they share any of three keys: `loan_key`,
    `ncf_key` or `asset_key`. Keys chain, so A and C
    join when A shares one key with B and B another with C. `first` maps a
    filing id to its first property row.
    """
    parent = list(range(len(loans)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    owner: dict = {}
    for i, row in enumerate(loans):
        fp = first.get(_filing_id(row))
        keys = [loan_key(row, fp), ncf_key(row, fp)]
        keys.append(asset_key(row))
        for key in keys:
            if key is None:
                continue
            if key in owner:
                parent[find(i)] = find(owner[key])
            else:
                owner[key] = i
    out: dict = defaultdict(list)
    for i, row in enumerate(loans):
        out[find(i)].append(row)
    return list(out.values())


def unique_loans(loans: list[dict], props: list[dict]) -> list[UniqueLoan]:
    """One record per real loan, however many trusts and filings repeat it.

    `note_amount_sum` adds one original amount per trust (its earliest
    filing, lowest asset number). A trust can list a note and its parts
    under related numbers ("4", "4A2B", "4A2D"), so one amount per trust
    avoids counting the same dollars twice. `securitized` is the earliest filing date. Loan and first
    property values (`first_prop`) come from the earliest filing.
    """
    first = _first_props(props)
    by_filing: dict = defaultdict(list)
    for row in props:
        by_filing[_filing_id(row)].append(row)
    out = []
    for rows in groups(loans, first):
        rows = sorted(rows, key=lambda r: (r["filed"], r["trust"], r["asset_number"]))
        earliest = rows[0]
        per_trust: dict = {}
        for row in rows:
            if per_trust.get(row["trust"], {}).get("original_amount") is None:
                per_trust[row["trust"]] = row
        amounts = [r["original_amount"] for r in per_trust.values()
                   if r.get("original_amount") is not None]
        unique = dict(earliest)
        unique["note_amount_sum"] = sum(amounts) if amounts else None
        unique["trusts"] = len(per_trust)
        unique["securitized"] = dt.date.fromisoformat(earliest["filed"])
        unique["first_prop"] = first.get(_filing_id(earliest))
        unique["props"] = sorted(by_filing.get(_filing_id(earliest), []),
                                 key=lambda r: r.get("prop_seq", 1))
        out.append(unique)
    return out


def _statement_key(prop: dict, origination: str | None) -> tuple | None:
    key = (
        origination,
        prop.get("zip"),
        prop.get("type_code"),
        prop.get("sqft") or prop.get("units"),
        prop.get("year_built"),
        prop.get("fin_end"),
    )
    return None if any(part is None for part in key) else key


def _has_financials(prop: dict) -> bool:
    return any(prop.get(k) is not None
               for k in ("value_sec", "noi_sec", "revenue_recent"))


def statements(props: list[dict], loans: list[dict] | None = None) -> list[Statement]:
    """One record per property and financial year-end.

    `loans` supplies each property's origination date (matched on trust,
    filing and asset number); a property row's own `origination_date` is the
    fallback. Portfolio rule, per loan in a filing: if any sub-property
    (prop_seq 2 or more) has financials, use those and drop prop_seq 1.
    Otherwise keep prop_seq 1 and set `portfolio_total` when the loan has
    sub-properties at all. Every record carries `portfolio_total`.
    """
    origination = {_filing_id(r): r.get("origination_date") for r in loans or []}
    by_loan: dict = defaultdict(list)
    for row in props:
        by_loan[_filing_id(row)].append(row)

    chosen = []
    for ident, rows in by_loan.items():
        low = min(r.get("prop_seq", 1) for r in rows)
        subs = [r for r in rows if r.get("prop_seq", 1) >= 2]
        with_fin = [r for r in subs if _has_financials(r)]
        if with_fin:
            chosen += [(ident, r, False) for r in with_fin]
        else:
            chosen += [(ident, r, bool(subs)) for r in rows
                       if r.get("prop_seq", 1) == low]

    # Identical siblings inside one filing get different ordinals, so they
    # never merge with each other, only with their twins in other filings.
    ordinals: dict = defaultdict(int)
    seen: set = set()
    out = []
    order = lambda c: (c[1]["filed"], c[1]["trust"], c[1]["asset_number"],
                       c[1].get("prop_seq", 1))
    for ident, row, total in sorted(chosen, key=order):
        orig = origination.get(ident) or row.get("origination_date")
        base = _statement_key(row, orig)
        if base is None:
            key = ("unique", row["trust"], row["asset_number"],
                   row.get("prop_seq", 1), row.get("fin_end"))
        else:
            n = ordinals[(ident, base)]
            ordinals[(ident, base)] += 1
            key = base + (n,)
        if key in seen:
            continue
        seen.add(key)
        record = dict(row)
        record["origination_date"] = orig
        record["portfolio_total"] = total
        out.append(record)
    return out
