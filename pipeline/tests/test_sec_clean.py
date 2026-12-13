import pytest

from ed.sec import clean


def loan(**kw):
    row = {
        "asset_number": "1", "origination_date": "2024-05-01",
        "maturity_date": "2034-05-01", "original_amount": 10_000_000.0,
        "note_rate": 6.5, "original_term_months": 120, "amort_months": 360,
        "io_months": 0, "io_flag": False, "payment_status": "0",
        "reporting_period_end": "2026-08-11", "liquidation_code": None,
        "defeased_code": None,
    }
    row.update(kw)
    return row


def prop(**kw):
    row = {
        "asset_number": "1", "prop_seq": 1, "type_code": "OF", "state": "PA",
        "zip": "19380", "sqft": 50_000, "units": None, "year_built": 1990,
        "value_sec": 9_000_000.0, "value_sec_date": "2024-03-01",
        "noi_sec": 600_000.0, "ncf_sec": 550_000.0, "revenue_sec": 1_200_000.0,
        "opex_sec": 600_000.0, "dscr_ncf_sec": 1.6, "occ_sec": 0.9,
        "revenue_recent": 1_250_000.0, "opex_recent": 610_000.0,
        "noi_recent": 640_000.0, "fin_start": "2025-01-01",
        "fin_end": "2025-12-31", "defeased_code": "N", "status_code": "6",
        "loan_liquidation_code": None,
    }
    row.update(kw)
    return row


def test_zero_value_is_missing():
    row = clean.clean_property(
        prop(value_sec=0.0, sqft=0, units=-3, revenue_sec=0.0, revenue_recent=-1.0,
             opex_sec=0.0, opex_recent=0.0)
    )
    for key in ("value_sec", "sqft", "units", "revenue_sec", "revenue_recent",
                "opex_sec", "opex_recent"):
        assert row[key] is None
    assert clean.clean_loan(loan(original_amount=0.0))["original_amount"] is None
    # Positive values survive.
    assert clean.clean_property(prop())["value_sec"] == 9_000_000.0


def test_occupancy_percent_normalized():
    assert clean.clean_property(prop(occ_sec=95.0))["occ_sec"] == pytest.approx(0.95)
    assert clean.clean_property(prop(occ_sec=100.0))["occ_sec"] == pytest.approx(1.0)
    assert clean.clean_property(prop(occ_sec=0.93))["occ_sec"] == 0.93
    assert clean.clean_property(prop(occ_sec=1.0))["occ_sec"] == 1.0
    assert clean.clean_property(prop(occ_sec=250.0))["occ_sec"] is None
    assert clean.clean_property(prop(occ_sec=0.0))["occ_sec"] is None


def test_invalid_type_dropped():
    assert clean.clean_property(prop(type_code=None)) is None
    assert clean.clean_property(prop(type_code="QQ")) is None
    assert clean.clean_property(prop(type_code="ZZ"))["type_code"] == "ZZ"


def test_defeased_excluded():
    assert clean.clean_property(prop(defeased_code="F"))["excluded"] is True
    assert clean.clean_property(prop(status_code="3"))["excluded"] is True
    assert clean.clean_property(prop(loan_liquidation_code="5"))["excluded"] is True
    assert clean.clean_property(prop())["excluded"] is False
    assert clean.clean_loan(loan(defeased_code="F"))["excluded"] is True
    assert clean.clean_loan(loan(liquidation_code="5"))["excluded"] is True
    assert clean.clean_loan(loan())["excluded"] is False


def test_partial_liquidation_code_does_not_exclude():
    assert clean.clean_property(prop(loan_liquidation_code="1"))["excluded"] is False
    assert clean.clean_loan(loan(liquidation_code="1"))["excluded"] is False


def test_unallocated_subproperty_gets_no_loan_figures():
    sub = prop(prop_seq=2, value_sec=None, noi_sec=600_000.0, ncf_sec=550_000.0,
               revenue_sec=1_200_000.0, opex_sec=600_000.0, dscr_ncf_sec=1.6,
               revenue_recent=1.0, opex_recent=1.0, noi_recent=1.0)
    row = clean.clean_property(sub)
    for key in ("noi_sec", "ncf_sec", "revenue_sec", "opex_sec", "dscr_ncf_sec",
                "revenue_recent", "opex_recent", "noi_recent"):
        assert row[key] is None
    assert row["sqft"] == 50_000  # its own physical facts stay
    allocated = clean.clean_property(prop(prop_seq=2, value_sec=3_000_000.0))
    assert allocated["noi_sec"] == 600_000.0
    first = clean.clean_property(prop(prop_seq=1, value_sec=None))
    assert first["noi_sec"] == 600_000.0


def test_decimal_note_rate_scaled():
    assert clean.clean_loan(loan(note_rate=0.0343))["note_rate"] == pytest.approx(3.43)
    assert clean.clean_loan(loan(note_rate=6.5))["note_rate"] == 6.5


def test_clean_does_not_mutate_input():
    row = prop(occ_sec=95.0)
    clean.clean_property(row)
    assert row["occ_sec"] == 95.0


def test_note_rate_written_as_hundredths_of_decimal_scaled():
    # Some filers write 3.456% as 0.0003456 (accession 0001539497-21-000896).
    assert clean.clean_loan(loan(note_rate=0.0003456))["note_rate"] == pytest.approx(3.456)


def test_zero_or_negative_note_rate_is_missing():
    assert clean.clean_loan(loan(note_rate=0.0))["note_rate"] is None
    assert clean.clean_loan(loan(note_rate=-1.0))["note_rate"] is None


def test_implausible_note_rate_is_missing():
    # 0.004 reads as 0.4%, below the 0.5% floor. 40 is above the 25% cap.
    assert clean.clean_loan(loan(note_rate=0.004))["note_rate"] is None
    assert clean.clean_loan(loan(note_rate=40.0))["note_rate"] is None


def test_note_rate_boundaries_and_idempotence():
    cases = {0.0025: None, 0.25: None, 0.5: 0.5, 25.0: 25.0, 25.01: None,
             0.005: 0.5, 0.0005: 5.0, 0.05: 5.0, None: None}
    for raw, want in cases.items():
        got = clean.clean_loan(loan(note_rate=raw))["note_rate"]
        assert got == (want if want is None else pytest.approx(want)), raw
        if got is not None:
            assert clean.clean_loan(loan(note_rate=got))["note_rate"] == pytest.approx(got)
