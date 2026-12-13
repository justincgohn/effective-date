"""Collapse loans and property statements that appear in more than one filing.

A pari passu loan is split into notes held by several trusts, and every trust
repeats it in each filing. Rows come from the store, so each carries `trust`
(CIK) and `filed` (ISO date). Nothing here drops excluded rows; the caller
filters on `excluded` first.

Some deals also appear under a second CIK: a depositor or co-registrant
files one year's exhibit, or a filing agent files a deal's exhibit under the
wrong trust. `deal_keys` maps each filing to the deal its loan rows belong to,
and every per-trust step below works on that deal key, not the CIK
(decision 0013).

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


def _deal(row: dict) -> str:
    return row.get("deal") or row["trust"]


# Two filings belong to one deal when they share at least MIN_SHARED loan
# rows with the same asset number, origination date and original amount,
# and those rows are at least SHARED_SHARE of the smaller filing. See
# decision 0013 for the counts behind both numbers.
MIN_SHARED = 5
SHARED_SHARE = 0.5


def row_key(row: dict) -> tuple | None:
    """(asset number, origination date, original amount), or None if any is missing."""
    key = (row.get("asset_number"), row.get("origination_date"), row.get("original_amount"))
    return None if any(part in (None, "") for part in key) else key


def deal_keys(loans: list[dict]) -> dict[tuple, str]:
    """Map each filing, (trust, filed), to a deal key.

    A deal's filings repeat its loan rows year after year, so filings are
    grouped by the rows they share, not by the CIK they were filed under.
    Each group takes the CIK that filed most of its filings (ties: the CIK
    with more filings overall, then the larger CIK, which is the trust in a
    co-registrant pair). A filing that shares nothing with any other keeps
    its own CIK. Grouping is by filing, not by CIK, so a depositor that
    files one exhibit for each of two deals does not join the two deals.
    """
    rows_of: dict[tuple, set] = defaultdict(set)
    for row in loans:
        filing = (row["trust"], row["filed"])
        rows_of.setdefault(filing, set())
        key = row_key(row)
        if key is not None:
            rows_of[filing].add(key)
    filings = sorted(rows_of)
    index = {f: i for i, f in enumerate(filings)}
    holders: dict[tuple, list[int]] = defaultdict(list)
    for f in filings:
        for key in rows_of[f]:
            holders[key].append(index[f])
    shared: dict[tuple[int, int], int] = defaultdict(int)
    for held in holders.values():
        for a in range(len(held)):
            for b in range(a + 1, len(held)):
                shared[(held[a], held[b])] += 1

    parent = list(range(len(filings)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for (a, b), n in shared.items():
        smaller = min(len(rows_of[filings[a]]), len(rows_of[filings[b]]))
        if n >= MIN_SHARED and n >= SHARED_SHARE * smaller:
            parent[find(a)] = find(b)

    per_cik: dict[str, int] = defaultdict(int)
    for trust, _ in filings:
        per_cik[trust] += 1
    members: dict[int, list[str]] = defaultdict(list)
    for i, (trust, _) in enumerate(filings):
        members[find(i)].append(trust)
    out = {}
    for i, f in enumerate(filings):
        ciks = members[find(i)]
        count = {c: ciks.count(c) for c in set(ciks)}
        out[f] = max(count, key=lambda c: (count[c], per_cik[c], int(c) if c.isdigit() else 0, c))
    return out


def _with_deals(rows: list[dict], deals: dict[tuple, str]) -> list[dict]:
    return [{**r, "deal": deals.get((r["trust"], r["filed"]), r["trust"])} for r in rows]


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
    """Deal, asset number and note rate.

    The asset number alone is not enough: some trusts reuse a number for a
    different loan in a later filing. The rate (two decimals) keeps those
    apart, while a filing that corrects the origination date still joins.
    """
    if not loan.get("asset_number"):
        return None
    rate = loan.get("note_rate")
    return ("asset", _deal(loan), loan["asset_number"],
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

    `note_amount_sum` adds one original amount per deal (its earliest
    filing, lowest asset number). A trust can list a note and its parts
    under related numbers ("4", "4A2B", "4A2D"), so one amount per deal
    avoids counting the same dollars twice, and a deal filed under two CIKs
    still counts once (`deal_keys`). `trusts` counts deals. `securitized` is
    the earliest filing date. Loan and first property values (`first_prop`)
    come from the earliest filing.
    """
    loans = _with_deals(loans, deal_keys(loans))
    first = _first_props(props)
    by_filing: dict = defaultdict(list)
    for row in props:
        by_filing[_filing_id(row)].append(row)
    out = []
    for rows in groups(loans, first):
        rows = sorted(rows, key=lambda r: (r["filed"], r["trust"], r["asset_number"]))
        earliest = rows[0]
        per_deal: dict = {}
        for row in rows:
            if per_deal.get(_deal(row), {}).get("original_amount") is None:
                per_deal[_deal(row)] = row
        amounts = [r["original_amount"] for r in per_deal.values()
                   if r.get("original_amount") is not None]
        unique = dict(earliest)
        unique["note_amount_sum"] = sum(amounts) if amounts else None
        unique["trusts"] = len(per_deal)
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
    A deal filed under two CIKs is one deal here too (`deal_keys`).
    """
    props = _with_deals(props, deal_keys(loans or []))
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
            key = ("unique", _deal(row), row["asset_number"],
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
