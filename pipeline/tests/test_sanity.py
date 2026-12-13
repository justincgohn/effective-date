import json
from pathlib import Path

import pytest

from ed import version
from ed.sec import sanity

SITE = Path(__file__).resolve().parents[2] / "site"


def _payload(ltv, n):
    cell = {"window": {"n": n, "ltv_w": ltv}, "month": {"n": 0, "ltv_w": None}}
    return {"months": ["2019-03"], "types": {"lodging": {"2019-03": cell}}}


def test_window_over_100_percent_fails():
    assert sanity.window_problems(_payload(1.064, 54))


def test_thin_window_is_not_shown_so_not_checked():
    assert sanity.window_problems(_payload(1.064, 6)) == []


def test_normal_window_passes():
    assert sanity.window_problems(_payload(0.62, 54)) == []


def test_share_of_loans_over_100_percent():
    ok = [{"ltv": 0.6}] * 199 + [{"ltv": 1.2}]
    bad = [{"ltv": 0.6}] * 97 + [{"ltv": 1.2}] * 3
    assert sanity.loan_problems(ok) == []
    assert sanity.loan_problems(bad)


def _rows(trust, filed, assets):
    return [{"trust": trust, "filed": filed, "asset_number": str(a),
             "origination_date": "2021-07-09", "original_amount": 1e6 * a}
            for a in assets]


def test_deal_split_across_keys_fails():
    # Ten shared rows that are under half of each filing: deal_keys leaves
    # them apart, so the check must catch the split.
    a = _rows("100", "2021-01-10", range(1, 31))
    b = _rows("200", "2021-02-10", list(range(1, 11)) + list(range(41, 71)))
    assert sanity.deal_problems(a + b)


def test_misfiled_deal_joined_passes():
    a = _rows("100", "2021-01-10", range(1, 31)) + _rows("100", "2022-01-10", range(1, 31))
    b = _rows("200", "2022-12-29", range(1, 31))
    assert sanity.deal_problems(a + b) == []


def test_check_raises_with_every_problem():
    with pytest.raises(sanity.SanityError, match="window LTV"):
        sanity.check([], [], _payload(1.2, 20))


def test_published_loans_pass():
    versions = version.existing(SITE)
    if not versions:
        pytest.skip("no published version")
    payload = json.loads((version.versions_dir(SITE) / versions[0] / "loans.json").read_text())
    assert sanity.window_problems(payload) == []


def test_implied_amount_about_100_times_notes_fails():
    bad = {"ltv_basis": "implied", "note_amount_sum": 1_000_000.0, "whole_amount": 101_000_000.0}
    big = {"ltv_basis": "implied", "note_amount_sum": 40_000_000.0, "whole_amount": 2_460_000_000.0}
    notes = {"ltv_basis": "notes", "note_amount_sum": 1_000_000.0, "whole_amount": 1_000_000.0}
    assert sanity.scale_problems([big, notes]) == []
    assert len(sanity.scale_problems([bad, big])) == 1


def test_scale_rule_reads_only_implied_loans():
    far = {"note_amount_sum": 1_000_000.0, "whole_amount": 200_000_000.0}
    assert len(sanity.scale_problems([dict(far, ltv_basis="implied")])) == 1
    assert sanity.scale_problems([dict(far, ltv_basis="notes")]) == []
    assert sanity.scale_problems([dict(far, ltv_basis="implied", whole_amount=30_000_000.0)]) == []
