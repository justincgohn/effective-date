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


def test_missing_key_same_trust_two_filings_one_loan():
    loans = [loan("T1", filed="2026-01-10"), loan("T1", filed="2026-02-10")]
    props = [prop("T1", filed="2026-01-10", zip=None),
             prop("T1", filed="2026-02-10", zip=None)]
    assert len(dedupe.unique_loans(loans, props)) == 1


def test_missing_key_same_trust_two_filings_one_statement():
    loans = [loan("T1", filed="2026-01-10"), loan("T1", filed="2026-02-10")]
    props = [prop("T1", filed="2026-01-10", year_built=None),
             prop("T1", filed="2026-02-10", year_built=None)]
    assert len(dedupe.statements(props, loans)) == 1


def test_sub_properties_without_financials_dropped_when_siblings_have_them():
    props = [prop(seq=1),
             prop(seq=2, zip="77381", revenue_recent=1.0),
             prop(seq=3, zip="77382", value_sec=None, noi_sec=None)]
    out = dedupe.statements(props, [loan()])
    assert [s["prop_seq"] for s in out] == [2]


def test_identical_siblings_in_one_filing_kept_but_merge_across_filings():
    loans = [loan(filed="2026-01-10"), loan(filed="2026-02-10")]
    props = []
    for f in ("2026-01-10", "2026-02-10"):
        props += [prop(filed=f, seq=2, revenue_recent=1.0),
                  prop(filed=f, seq=3, revenue_recent=1.0)]
    assert len(dedupe.statements(props, loans)) == 2


def test_note_amount_uses_first_non_null_per_trust():
    loans = [loan("T1", filed="2026-01-10", amount=None),
             loan("T1", filed="2026-02-10", amount=7e6)]
    props = [prop("T1", filed="2026-01-10"), prop("T1", filed="2026-02-10")]
    assert dedupe.unique_loans(loans, props)[0]["note_amount_sum"] == 7e6


def test_all_none_amounts_give_none_sum():
    out = dedupe.unique_loans([loan(amount=None)], [prop()])
    assert out[0]["note_amount_sum"] is None


def test_loan_key_none_rate():
    assert dedupe.loan_key(loan(note_rate=None), prop()) is None


def test_shuffled_input_same_output():
    import random

    loans = [loan("T1", filed="2026-01-10"), loan("T2", asset="7", filed="2026-01-10"),
             loan("T1", filed="2026-02-10")]
    props = [prop("T1", filed="2026-01-10"), prop("T2", asset="7", filed="2026-01-10"),
             prop("T1", filed="2026-02-10"),
             prop("T1", filed="2026-01-10", seq=2, revenue_recent=1.0)]
    base_l = dedupe.unique_loans(loans, props)
    base_s = dedupe.statements(props, loans)
    for seed in range(5):
        a, b = loans[:], props[:]
        random.Random(seed).shuffle(a)
        random.Random(seed).shuffle(b)
        assert dedupe.unique_loans(a, b) == base_l
        assert dedupe.statements(b, a) == base_s


def test_unique_loan_carries_earliest_filing_props_sorted():
    loans = [loan("T1", filed="2026-01-10"), loan("T1", filed="2026-02-10")]
    props = [prop("T1", filed="2026-01-10", seq=2), prop("T1", filed="2026-01-10", seq=1),
             prop("T1", filed="2026-02-10", seq=1),
             prop("T1", filed="2026-01-10", asset="9", seq=1)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    got = out[0]["props"]
    assert [p["prop_seq"] for p in got] == [1, 2]
    assert all(p["filed"] == "2026-01-10" and p["asset_number"] == "1" for p in got)


def test_unique_loan_without_props_gets_empty_list():
    assert dedupe.unique_loans([loan()], [])[0]["props"] == []


def test_portfolio_loan_with_different_first_property_collapses_on_ncf():
    # Each trust lists a different first property of one portfolio loan,
    # but the loan's underwritten NCF is the same in every filing.
    loans = [loan("T1", amount=65e6), loan("T2", asset="4", amount=50e6),
             loan("T3", asset="9", amount=80e6)]
    props = [prop("T1", ncf_sec=98_400_000.0),
             prop("T2", asset="4", zip="10001", ncf_sec=98_400_000.0),
             prop("T3", asset="9", zip="60601", ncf_sec=98_400_000.4)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["note_amount_sum"] == 195e6
    assert out[0]["trusts"] == 3


def test_same_terms_different_ncf_and_zip_not_collapsed():
    loans = [loan("T1"), loan("T2")]
    props = [prop("T1", ncf_sec=1_000_000.0), prop("T2", zip="77381", ncf_sec=1_250_000.0)]
    assert len(dedupe.unique_loans(loans, props)) == 2


def test_ncf_key_needs_matching_terms():
    loans = [loan("T1"), loan("T2", note_rate=6.0)]
    props = [prop("T1", ncf_sec=1_000_000.0), prop("T2", zip="77381", ncf_sec=1_000_000.0)]
    assert len(dedupe.unique_loans(loans, props)) == 2


def test_ncf_key_ignores_maturity():
    # One filer reports the extended maturity, another the initial one.
    loans = [loan("T1"), loan("T2", asset="3", maturity_date="2037-07-01")]
    props = [prop("T1", ncf_sec=2_000_000.0), prop("T2", asset="3", zip="10001", ncf_sec=2_000_000.0)]
    assert len(dedupe.unique_loans(loans, props)) == 1


def test_reused_asset_number_with_different_rate_not_joined():
    # A trust reused asset number 15 for a different loan in a later filing.
    loans = [loan("T1", filed="2026-01-10", asset="15"),
             loan("T1", filed="2026-04-10", asset="15", note_rate=3.67,
                  origination_date="2024-05-05")]
    props = [prop("T1", filed="2026-01-10", asset="15"),
             prop("T1", filed="2026-04-10", asset="15", zip="10167")]
    assert len(dedupe.unique_loans(loans, props)) == 2


def test_asset_key_joins_corrected_origination_date():
    # A later filing corrects the origination date; rate and number match.
    loans = [loan("T1", filed="2026-01-10"),
             loan("T1", filed="2026-02-10", origination_date="2025-06-20")]
    props = [prop("T1", filed="2026-01-10"), prop("T1", filed="2026-02-10")]
    assert len(dedupe.unique_loans(loans, props)) == 1


def test_keys_chain_across_rows():
    # A and B share loan_key; B and C share ncf_key; so A, B and C are one loan.
    loans = [loan("T1", amount=10e6), loan("T2", asset="2", amount=20e6),
             loan("T3", asset="3", amount=30e6)]
    props = [prop("T1", ncf_sec=None),
             prop("T2", asset="2", ncf_sec=1_500_000.0),
             prop("T3", asset="3", zip="60601", ncf_sec=1_500_000.0)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["note_amount_sum"] == 60e6


def test_note_and_its_parts_in_one_trust_counted_once():
    # Trust lists the note "4" and its parts "4A2B" and "4A2D".
    loans = [loan("T1", asset="4", amount=41e6),
             loan("T1", asset="4A2B", amount=36e6),
             loan("T1", asset="4A2D", amount=5e6),
             loan("T2", asset="2", amount=80e6)]
    props = [prop("T1", asset="4", ncf_sec=2e6), prop("T1", asset="4A2B", ncf_sec=2e6),
             prop("T1", asset="4A2D", ncf_sec=2e6), prop("T2", asset="2", ncf_sec=2e6)]
    out = dedupe.unique_loans(loans, props)
    assert len(out) == 1
    assert out[0]["note_amount_sum"] == 121e6


def test_ncf_key_none_for_missing_or_nonpositive_ncf():
    for ncf in (None, 0.0, -5.0):
        assert dedupe.ncf_key(loan(), prop(ncf_sec=ncf)) is None


def test_asset_key_none_without_asset_number():
    assert dedupe.asset_key(loan(asset=None)) is None
    assert dedupe.asset_key(loan(asset="")) is None


def _deal_rows(trust, filed, assets, amount=10e6, **kw):
    """One filing's loan rows, one per asset number, each its own loan."""
    return [loan(trust, filed=filed, asset=str(a), amount=amount + a * 1e6,
                 origination_date=f"2025-0{1 + a % 9}-1{a % 10}", **kw)
            for a in assets]


def test_deal_keys_moves_a_misfiled_filing_to_its_deal():
    # Trust A files its six loans every year. Trust B files its own six
    # loans, except one year when its filing carries A's rows.
    a = [r for f in ("2021-07-28", "2021-12-29", "2022-12-29")
         for r in _deal_rows("1000010", f, range(1, 7))]
    b = [r for f in ("2022-01-24", "2022-12-29")
         for r in _deal_rows("1000020", f, range(11, 17))]
    misfiled = _deal_rows("1000020", "2023-12-28", range(1, 7))
    deals = dedupe.deal_keys(a + b + misfiled)
    assert deals[("1000020", "2023-12-28")] == "1000010"
    assert deals[("1000020", "2022-12-29")] == "1000020"
    assert deals[("1000010", "2021-07-28")] == "1000010"


def test_deal_keys_depositor_filing_two_deals_does_not_join_them():
    a = [r for f in ("2020-06-09", "2020-12-30")
         for r in _deal_rows("1000030", f, range(1, 7))]
    b = [r for f in ("2023-09-11", "2023-12-26")
         for r in _deal_rows("1000040", f, range(21, 27))]
    depositor = (_deal_rows("1000005", "2020-06-09", range(1, 7))
                 + _deal_rows("1000005", "2023-09-11", range(21, 27)))
    deals = dedupe.deal_keys(a + b + depositor)
    assert deals[("1000005", "2020-06-09")] == "1000030"
    assert deals[("1000005", "2023-09-11")] == "1000040"
    assert deals[("1000030", "2020-12-30")] == "1000030"
    assert deals[("1000040", "2023-12-26")] == "1000040"


def test_deal_keys_few_shared_rows_do_not_join():
    # Fewer than MIN_SHARED identical rows is chance, not one deal.
    a = _deal_rows("100", "2021-01-10", range(1, 11))
    b = (_deal_rows("200", "2021-02-10", range(1, dedupe.MIN_SHARED))
         + _deal_rows("200", "2021-02-10", range(31, 41)))
    deals = dedupe.deal_keys(a + b)
    assert deals[("200", "2021-02-10")] == "200"


def test_deal_keys_minority_overlap_does_not_join():
    # Six rows match, but they are under half of each filing's rows.
    a = _deal_rows("100", "2021-01-10", range(1, 21))
    b = _deal_rows("200", "2021-02-10", list(range(1, 7)) + list(range(31, 45)))
    deals = dedupe.deal_keys(a + b)
    assert deals[("200", "2021-02-10")] == "200"


def test_deal_keys_tie_goes_to_larger_cik():
    a = _deal_rows("1000001", "2023-02-01", range(1, 7))
    b = _deal_rows("1000002", "2023-02-01", range(1, 7))
    deals = dedupe.deal_keys(a + b)
    assert set(deals.values()) == {"1000002"}


def test_deal_filed_under_two_ciks_counts_each_note_once():
    # The old code added one note amount per CIK, so each loan here had a
    # note sum of twice its amount and showed trusts == 2.
    a = _deal_rows("1000050", "2021-09-20", range(1, 7))
    misfiled = _deal_rows("1000060", "2024-12-31", range(1, 7))
    props = [prop(r["trust"], filed=r["filed"], asset=r["asset_number"],
                  zip=f"7738{r['asset_number']}") for r in a + misfiled]
    out = dedupe.unique_loans(a + misfiled, props)
    assert len(out) == 6
    by_asset = {u["asset_number"]: u for u in out}
    for asset in range(1, 7):
        u = by_asset[str(asset)]
        assert u["note_amount_sum"] == 10e6 + asset * 1e6
        assert u["trusts"] == 1


def test_statement_in_a_misfiled_filing_counts_once_without_full_key():
    a = _deal_rows("1000050", "2021-09-20", range(1, 7))
    misfiled = _deal_rows("1000060", "2024-12-31", range(1, 7))
    props = [prop(r["trust"], filed=r["filed"], asset=r["asset_number"],
                  zip=f"7738{r['asset_number']}", year_built=None,
                  fin_end="2021-06-30") for r in a + misfiled]
    assert len(dedupe.statements(props, a + misfiled)) == 6
