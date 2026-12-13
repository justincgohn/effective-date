import datetime as dt

from ed.sec import dedupe


def loan(trust="T1", filed="2026-01-10", asset="1", amount=10_000_000.0, **kw):
    row = {"trust": trust, "filed": filed, "asset_number": asset,
           "origination_date": "2025-06-15", "maturity_date": "2035-07-01",
           "note_rate": 5.25, "original_amount": amount, "excluded": False}
    row.update(kw)
    return row


def prop(trust="T1", filed="2026-01-10", asset="1", seq=1, **kw):
    row = {"trust": trust, "filed": filed, "asset_number": asset, "prop_seq": seq,
           "type_code": "office", "state": "TX", "zip": "77380", "sqft": 50_000,
           "units": None, "year_built": 1999, "fin_end": "2025-12-31",
           "value_sec": 20_000_000.0, "noi_sec": 1_000_000.0,
           "revenue_recent": None}
    row.update(kw)
    return row


def test_pari_passu_collapses_across_trusts():
    loans = [loan("T1", amount=10e6), loan("T2", asset="7", amount=15e6)]
    props = [prop("T1"), prop("T2", asset="7")]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["note_amount_sum"] == 25e6
    assert out[0]["trusts"] == 2


def test_different_zip_not_collapsed():
    loans = [loan("T1"), loan("T2")]
    props = [prop("T1"), prop("T2", zip="77381")]
    assert len(dedupe.unique_loans(loans, props)) == 2


def test_missing_key_field_not_collapsed():
    loans = [loan("T1"), loan("T2")]
    props = [prop("T1", zip=None), prop("T2", zip=None)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 2
    assert all(u["trusts"] == 1 for u in out)


def test_securitized_and_values_from_earliest_filing():
    loans = [loan("T2", filed="2026-03-01"), loan("T1", filed="2026-01-10")]
    props = [prop("T2", filed="2026-03-01", value_sec=99.0),
             prop("T1", filed="2026-01-10", value_sec=20e6)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["securitized"] == dt.date(2026, 1, 10)
    assert out[0]["first_prop"]["value_sec"] == 20e6


def test_same_loan_in_later_filing_same_trust_not_double_counted():
    loans = [loan("T1", filed="2026-01-10", amount=10e6),
             loan("T1", filed="2026-06-10", amount=10e6)]
    props = [prop("T1", filed="2026-01-10"), prop("T1", filed="2026-06-10")]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["note_amount_sum"] == 10e6
    assert out[0]["trusts"] == 1


def test_loan_key_rounds_rate_and_uses_zip():
    key = dedupe.loan_key(loan(note_rate=3.43001), prop())
    assert key == ("2025-06-15", 3.43, "2035-07-01", "77380")
    assert dedupe.loan_key(loan(), prop(zip=None)) is None


def test_same_statement_in_two_filings_once():
    loans = [loan(filed="2026-01-10"), loan(filed="2026-06-10")]
    props = [prop(filed="2026-01-10"), prop(filed="2026-06-10")]
    assert len(dedupe.statements(props, loans)) == 1


def test_two_statement_years_kept():
    loans = [loan(filed="2026-01-10"), loan(filed="2027-01-10")]
    props = [prop(filed="2026-01-10", fin_end="2025-12-31"),
             prop(filed="2027-01-10", fin_end="2026-12-31")]
    assert len(dedupe.statements(props, loans)) == 2


def test_statement_across_trusts_once():
    loans = [loan("T1"), loan("T2", asset="7")]
    props = [prop("T1"), prop("T2", asset="7")]
    assert len(dedupe.statements(props, loans)) == 1


def test_statement_missing_key_field_kept():
    loans = [loan("T1"), loan("T2", asset="7")]
    props = [prop("T1", year_built=None), prop("T2", asset="7", year_built=None)]
    assert len(dedupe.statements(props, loans)) == 2


def test_portfolio_with_sub_property_financials_drops_seq_one():
    loans = [loan()]
    props = [prop(seq=1, zip="77380"),
             prop(seq=2, zip="77381", sqft=30_000, revenue_recent=500_000.0),
             prop(seq=3, zip="77382", sqft=20_000, revenue_recent=300_000.0)]
    out = dedupe.statements(props, loans)
    assert sorted(s["prop_seq"] for s in out) == [2, 3]
    assert not any(s.get("portfolio_total") for s in out)


def test_portfolio_without_sub_financials_keeps_seq_one_flagged():
    loans = [loan()]
    props = [prop(seq=1),
             prop(seq=2, zip="77381", value_sec=None, noi_sec=None),
             prop(seq=3, zip="77382", value_sec=None, noi_sec=None)]
    out = dedupe.statements(props, loans)
    assert [s["prop_seq"] for s in out] == [1]
    assert out[0]["portfolio_total"] is True


def test_single_property_loan_not_flagged():
    out = dedupe.statements([prop()], [loan()])
    assert len(out) == 1
    assert out[0]["portfolio_total"] is False
