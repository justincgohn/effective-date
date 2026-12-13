import pytest

from ed.sec import loans

def _s(value):
    return {"dates": ["2026-03-02"], "values": [value]}


CURVE = {"ust_1y": _s(4.30), "ust_5y": _s(4.00), "ust_7y": _s(4.20), "ust_10y": _s(4.40)}


def loan(**kw):
    base = {
        "origination_date": "2026-03-02",
        "note_rate": 6.50,
        "original_term_months": 72,
        "amort_months": 0,
        "io_months": 72,
        "io_flag": True,
        "note_amount_sum": 8_000_000.0,
        "props": [
            {"prop_seq": 1, "type_code": "OF", "value_sec": 20_000_000.0,
             "noi_sec": 1_100_000.0, "ncf_sec": 1_000_000.0, "dscr_ncf_sec": 2.0},
        ],
    }
    base.update(kw)
    return base


def test_spread_interpolates_between_5_and_7_years():
    # 6 years sits halfway between 4.00 and 4.20, so 4.10; 6.50 - 4.10 = 240 bp.
    assert loans.enrich(loan(), CURVE)["spread_bp"] == pytest.approx(240.0)


def test_spread_uses_prior_business_day():
    out = loans.enrich(loan(origination_date="2026-03-04"), CURVE)
    assert out["spread_bp"] == pytest.approx(240.0)


def test_spread_none_without_curve():
    assert loans.enrich(loan(), {})["spread_bp"] is None


def test_whole_amount_io():
    out = loans.enrich(loan(note_rate=5.0), CURVE)
    assert out["whole_amount"] == pytest.approx(10_000_000.0)
    assert out["ltv_basis"] == "implied"


def test_whole_amount_amortizing():
    # Hand computed: r = 0.005, n = 360, factor = r / (1 - 1.005^-360)
    # = 0.0059955052515; amount = 1,000,000 / (1.25 x 12 x factor).
    props = [{"prop_seq": 1, "type_code": "MF", "value_sec": 15_000_000.0,
              "noi_sec": 1_050_000.0, "ncf_sec": 1_000_000.0, "dscr_ncf_sec": 1.25}]
    out = loans.enrich(loan(note_rate=6.0, amort_months=360, io_months=0,
                            io_flag=False, original_term_months=120, props=props), CURVE)
    assert out["whole_amount"] == pytest.approx(11_119_440.96, rel=1e-9)


def test_whole_amount_falls_back_to_notes():
    props = [dict(loan()["props"][0], dscr_ncf_sec=None)]
    out = loans.enrich(loan(props=props), CURVE)
    assert out["whole_amount"] == 8_000_000.0
    assert out["ltv_basis"] == "notes"


def test_ltv_and_debt_yield():
    out = loans.enrich(loan(note_rate=5.0), CURVE)
    assert out["ltv"] == pytest.approx(0.5)
    assert out["debt_yield"] == pytest.approx(0.11)


def test_type_is_largest_property_and_portfolio_total_not_double_counted():
    props = [
        {"prop_seq": 1, "type_code": "RT", "value_sec": 30_000_000.0,
         "noi_sec": 2_000_000.0, "ncf_sec": 1_000_000.0, "dscr_ncf_sec": 2.0},
        {"prop_seq": 2, "type_code": "RT", "value_sec": 10_000_000.0},
        {"prop_seq": 3, "type_code": "IN", "value_sec": 20_000_000.0},
    ]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["type_slug"] == "industrial"
    # prop_seq 1 holds the portfolio total; it is used, not added to the subs.
    assert out["ltv"] == pytest.approx(10_000_000.0 / 30_000_000.0)


def test_outliers_kept_for_rate_but_not_ltv():
    props = [dict(loan()["props"][0], value_sec=1_000_000.0)]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["ltv"] is None and out["debt_yield"] is None
    assert out["spread_bp"] is not None


def enriched(month, n, rate=6.0, slug="office", amount=10_000_000.0):
    return [
        {"origination_date": f"{month}-15", "type_slug": slug, "note_rate": rate,
         "spread_bp": 200.0, "whole_amount": amount, "ltv": 0.6, "debt_yield": 0.1,
         "dscr_ncf": 1.5, "io": False, "amort_months": 360,
         "original_term_months": 120}
        for _ in range(n)
    ]


def test_window_is_trailing_three_months():
    rows = (enriched("2026-01", 2) + enriched("2026-02", 3)
            + enriched("2026-03", 4) + enriched("2025-12", 5))
    out = loans.aggregate(rows, ["2026-03"])
    cell = out["types"]["office"]["2026-03"]
    assert cell["month"]["n"] == 4
    assert cell["window"]["n"] == 9


def test_window_with_no_loans():
    out = loans.aggregate(enriched("2026-03", 3), ["2026-03"])
    cell = out["types"]["manufactured-housing"]["2026-03"]
    for stats in (cell["window"], cell["month"]):
        assert stats["n"] == 0
        assert all(v is None for k, v in stats.items() if k != "n")


def test_all_type_includes_other():
    rows = enriched("2026-03", 2) + enriched("2026-03", 3, slug="other")
    out = loans.aggregate(rows, ["2026-03"])
    assert out["types"]["all"]["2026-03"]["month"]["n"] == 5
    assert out["types"]["other"]["2026-03"]["month"]["n"] == 3


def test_weighted_rate_uses_whole_amount():
    rows = enriched("2026-03", 1, rate=4.0, amount=30.0) + enriched("2026-03", 1, rate=8.0, amount=10.0)
    stats = loans.aggregate(rows, ["2026-03"])["types"]["all"]["2026-03"]["month"]
    assert stats["rate_w"] == pytest.approx(5.0)
    assert stats["rate_med"] == pytest.approx(6.0)
    assert stats["amount"] == pytest.approx(40.0)


def test_seq1_single_property_is_summed_with_subs():
    # prop_seq 1 is one real property, not a total: value and type use all.
    props = [
        {"prop_seq": 1, "type_code": "RT", "value_sec": 10_000_000.0,
         "noi_sec": 700_000.0, "ncf_sec": 1_000_000.0, "dscr_ncf_sec": 2.0},
        {"prop_seq": 2, "type_code": "IN", "value_sec": 15_000_000.0, "noi_sec": 900_000.0},
    ]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["type_slug"] == "industrial"
    assert out["ltv"] == pytest.approx(10_000_000.0 / 25_000_000.0)
    assert out["debt_yield"] == pytest.approx(0.16)


def test_missing_amortization_falls_back_to_notes():
    out = loans.enrich(loan(amort_months=None, io_months=0, io_flag=None), CURVE)
    assert out["ltv_basis"] == "notes"
    assert out["io"] is None


def test_untyped_loan_counts_in_all():
    rows = enriched("2026-03", 2) + enriched("2026-03", 1, slug=None)
    out = loans.aggregate(rows, ["2026-03"])
    assert out["types"]["all"]["2026-03"]["month"]["n"] == 3


def test_implied_below_notes_falls_back_to_notes():
    # A whole loan is never smaller than the notes the trusts hold.
    out = loans.enrich(loan(note_rate=5.0, note_amount_sum=12_000_000.0), CURVE)
    assert out["whole_amount"] == 12_000_000.0
    assert out["ltv_basis"] == "notes"


def test_implied_within_rounding_of_notes_kept():
    out = loans.enrich(loan(note_rate=5.0, note_amount_sum=10_100_000.0), CURVE)
    assert out["whole_amount"] == pytest.approx(10_000_000.0)
    assert out["ltv_basis"] == "implied"


def test_implied_just_above_floor_kept():
    out = loans.enrich(loan(note_rate=5.0, note_amount_sum=10_000_000.0 / 0.98 - 1), CURVE)
    assert out["ltv_basis"] == "implied"


def test_floor_skipped_when_note_sum_missing_or_zero():
    for notes in (None, 0.0):
        out = loans.enrich(loan(note_rate=5.0, note_amount_sum=notes), CURVE)
        assert out["ltv_basis"] == "implied"


def test_implied_amount_above_value_falls_back_to_notes():
    # NCF 1,000,000 over DSCR 0.02 at 5% implies $1 billion against a
    # $20 million value: a bad DSCR, so the note sum stands in.
    props = [dict(loan()["props"][0], dscr_ncf_sec=0.02)]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["whole_amount"] == 8_000_000.0
    assert out["ltv_basis"] == "notes"
    assert out["ltv"] == pytest.approx(0.4)


def test_implied_amount_kept_without_a_value():
    props = [dict(loan()["props"][0], value_sec=None)]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["whole_amount"] == pytest.approx(10_000_000.0)
    assert out["ltv_basis"] == "implied"


def _coop(dscr_raw, notes):
    # A co-op loan: NCF 3,000,000 at 5% interest only. Read as 40x, the
    # DSCR implies $1.5 million, about the note sum. Read as 0.40x, it
    # implies $150 million, 100 times the note sum yet under the value.
    props = [{"prop_seq": 1, "type_code": "CH", "value_sec": 200_000_000.0,
              "noi_sec": 700_000.0, "ncf_sec": 3_000_000.0, "dscr_ncf_sec": dscr_raw}]
    return loan(note_rate=5.0, note_amount_sum=notes, props=props)


def test_high_dscr_read_as_times_when_that_fits_the_notes():
    out = loans.enrich(_coop(40.0, 1_500_000.0), CURVE)
    assert out["dscr_ncf"] == pytest.approx(40.0)
    assert out["whole_amount"] == pytest.approx(1_500_000.0)
    assert out["ltv"] == pytest.approx(0.0075)


def test_high_dscr_read_as_percent_when_times_is_below_the_notes():
    # 185 written for 1.85x: read as times it implies far less than the notes.
    props = [dict(loan()["props"][0], dscr_ncf_sec=200.0)]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["dscr_ncf"] == pytest.approx(2.0)
    assert out["whole_amount"] == pytest.approx(10_000_000.0)
    assert out["ltv_basis"] == "implied"


def test_high_dscr_read_as_reported_without_notes_or_ncf():
    out = loans.enrich(_coop(40.0, None), CURVE)
    assert out["dscr_ncf"] == pytest.approx(40.0)
    props = [dict(_coop(40.0, 1_500_000.0)["props"][0], ncf_sec=None)]
    out = loans.enrich(loan(note_rate=5.0, props=props), CURVE)
    assert out["dscr_ncf"] == pytest.approx(40.0)
    assert out["ltv_basis"] == "notes"


def _stale_coop(ncf):
    # 40x at 5% interest only implies NCF / 2 against $1.5 million of notes.
    props = [dict(_coop(40.0, 1_500_000.0)["props"][0], ncf_sec=ncf)]
    return loan(note_rate=5.0, note_amount_sum=1_500_000.0, props=props)


def test_high_dscr_with_stale_ncf_falls_to_the_notes():
    # Read as 40x the DSCR implies $450,000, 30% of the notes. Divided by
    # 100 it would imply $45 million, 30 times the notes. The multiple
    # stands and the 98% floor falls back to the note sum.
    out = loans.enrich(_stale_coop(900_000.0), CURVE)
    assert out["dscr_ncf"] == pytest.approx(40.0)
    assert out["ltv_basis"] == "notes"
    assert out["whole_amount"] == pytest.approx(1_500_000.0)


def test_high_dscr_divided_only_under_five_percent_of_notes():
    # 6% of the notes as a multiple: kept. 4%: divided by 100.
    assert loans.enrich(_stale_coop(180_000.0), CURVE)["dscr_ncf"] == pytest.approx(40.0)
    assert loans.enrich(_stale_coop(120_000.0), CURVE)["dscr_ncf"] == pytest.approx(0.40)
