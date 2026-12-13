"""Build-time checks on the loan data. Any problem stops the build.

The thresholds and the reasons for them are in decision 0013.
"""

from __future__ import annotations

from collections import defaultdict

from ed import config
from ed.sec import dedupe

# No shown window may have a weighted LTV above this. A three-month average
# of ten or more securitized loans above 100% is not possible.
MAX_WINDOW_LTV = 1.00
# At most this share of loans with an LTV may sit above 100%. The deal
# double count put 3.3% of loans there; after the fix about 0.5% remain,
# which are single bad values.
MAX_SHARE_OVER_100 = 0.01
# Two different deal keys may share fewer than this many identical loan rows
# (asset number, origination date, original amount). Different deals share
# at most 3 by chance; one deal under two CIKs shares 20 or more.
MAX_SHARED_ACROSS_DEALS = 10
# A DSCR read at the wrong scale (40x taken as 0.40x) makes the implied
# whole loan about 100 times too large. No loan on the implied basis may
# imply more than this multiple of its note sum. In version 2026-12 the
# largest real multiple is about 62x (a large loan split across many
# trusts), the next is about 30x, and 99.9% are under 14x.
MAX_NOTE_MULTIPLE = 75.0


class SanityError(SystemExit):
    pass


def window_problems(payload: dict, min_loans: int = config.MIN_LOANS) -> list[str]:
    """Shown windows (n of at least min_loans) with a weighted LTV over the cap."""
    out = []
    for slug, months in payload.get("types", {}).items():
        for month, cell in months.items():
            w = cell["window"]
            ltv = w.get("ltv_w")
            if w.get("n", 0) >= min_loans and ltv is not None and ltv > MAX_WINDOW_LTV:
                out.append(f"{slug} {month}: window LTV {ltv:.1%} over {MAX_WINDOW_LTV:.0%} (n {w['n']})")
    return out


def loan_problems(enriched: list[dict]) -> list[str]:
    ltvs = [r["ltv"] for r in enriched if r.get("ltv") is not None]
    if not ltvs:
        return []
    over = sum(1 for v in ltvs if v > 1.0)
    share = over / len(ltvs)
    if share > MAX_SHARE_OVER_100:
        return [f"{over} of {len(ltvs)} loans ({share:.1%}) have LTV over 100%; "
                f"the limit is {MAX_SHARE_OVER_100:.0%}"]
    return []


def deal_problems(loans: list[dict]) -> list[str]:
    """Deal keys that still share many identical loan rows: one deal under two keys."""
    deals = dedupe.deal_keys(loans)
    holders: dict[tuple, set] = defaultdict(set)
    for row in loans:
        key = dedupe.row_key(row)
        if key is not None:
            holders[key].add(deals.get((row["trust"], row["filed"]), row["trust"]))
    shared: dict[tuple, int] = defaultdict(int)
    for held in holders.values():
        held = sorted(held)
        for i in range(len(held)):
            for j in range(i + 1, len(held)):
                shared[(held[i], held[j])] += 1
    return [f"deal keys {a} and {b} share {n} identical loan rows; one deal is split"
            for (a, b), n in sorted(shared.items()) if n >= MAX_SHARED_ACROSS_DEALS]


def scale_problems(enriched: list[dict]) -> list[str]:
    """Implied whole loans far above the note sum: likely a DSCR scale error."""
    hits = [r for r in enriched
            if r.get("ltv_basis") == "implied" and r.get("note_amount_sum") and r.get("whole_amount")
            and r["whole_amount"] / r["note_amount_sum"] > MAX_NOTE_MULTIPLE]
    if hits:
        return [f"{len(hits)} loans have an implied whole loan more than {MAX_NOTE_MULTIPLE:.0f} times "
                f"their note sum; check for a DSCR read at the wrong scale"]
    return []


def check(loans: list[dict], enriched: list[dict], payload: dict) -> None:
    """Raise SanityError listing every problem, or return quietly."""
    problems = (window_problems(payload) + loan_problems(enriched)
                + scale_problems(enriched) + deal_problems(loans))
    if problems:
        raise SanityError("Loan data failed the sanity check:\n  " + "\n  ".join(problems))
