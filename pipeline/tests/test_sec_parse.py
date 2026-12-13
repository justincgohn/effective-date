import datetime as dt
from pathlib import Path

import pytest

from ed.sec import index, parse

FIX = Path(__file__).parent / "fixtures" / "sec"


def _read(name: str) -> bytes:
    return (FIX / name).read_bytes()


def test_is_cmbs_true_for_cmbs_namespace():
    assert index.is_cmbs(_read("conduit_portfolio.xml")[:1000])


def test_is_cmbs_false_for_auto_namespace():
    assert not index.is_cmbs(_read("auto_head.xml"))


def test_parse_form_idx_reads_abs_ee_rows_only():
    text = (
        "Form Type   Company Name   CIK   Date Filed  File Name\n"
        "----------\n"
        "10-K             Some Corp                          123   2026-07-01  edgar/data/123/0000000123-26-000001.txt\n"
        "ABS-EE           Some Trust 2020-C1                 1707817   2026-07-28  edgar/data/1707817/0001888524-26-013454.txt\n"
        "ABS-EE/A         Amended Trust                      99   2026-07-29  edgar/data/99/0000000099-26-000002.txt\n"
    )
    assert index.parse_form_idx(text) == [
        index.Filing("1707817", "0001888524-26-013454", dt.date(2026, 7, 28), "ABS-EE")
    ]


def test_parse_counts_loans_and_properties():
    loans, props = parse.parse_ex102(_read("conduit_portfolio.xml"))
    # 2-001, 2-002, 6-001 and 6-002 are portfolio sub-properties: no loan row.
    assert sorted(r["asset_number"] for r in loans) == ["1", "1A", "2", "6"]
    # 1A has an empty property block and gives no property row.
    assert sorted((r["asset_number"], r["prop_seq"]) for r in props) == [
        ("1", 1), ("2", 1), ("2", 2), ("2", 3), ("6", 1), ("6", 2), ("6", 3),
    ]


def test_parse_subproperties_follow_their_loan():
    _, props = parse.parse_ex102(_read("conduit_portfolio.xml"))
    two = [p for p in props if p["asset_number"] == "2"]
    assert [p["prop_seq"] for p in two] == [1, 2, 3]
    assert two[1]["value_sec"] == 113_000_000.0


def test_parse_dates_to_iso():
    loans, props = parse.parse_ex102(_read("conduit_percent_occ.xml"))
    first = loans[0]
    assert first["origination_date"] == "2017-06-07"
    assert first["maturity_date"] == "2027-06-09"
    assert first["reporting_period_end"] == "2026-08-11"
    assert props[0]["value_sec_date"] == "2017-05-08"
    assert props[0]["fin_end"] == "2026-03-31"


def test_parse_values_and_types():
    loans, props = parse.parse_ex102(_read("conduit_percent_occ.xml"))
    first, prop = loans[0], props[0]
    assert first["asset_number"] == "1"
    assert first["original_amount"] == 45_100_000.0
    assert first["original_term_months"] == 120
    assert first["io_months"] == 120
    assert first["io_flag"] is True
    assert first["note_rate"] == pytest.approx(0.0343)
    assert prop["type_code"] == "MU"
    assert prop["state"] == "NY"
    assert prop["sqft"] == 1_989_983
    assert prop["year_built"] == 1968
    assert prop["occ_sec"] == 95.0
    assert prop["status_code"] == "6"


def test_parse_blank_fields_are_none():
    loans, _ = parse.parse_ex102(_read("conduit_percent_occ.xml"))
    assert loans[0]["amort_months"] is None


def test_parse_flags_liquidation_on_loan():
    loans, _ = parse.parse_ex102(_read("conduit_percent_occ.xml"))
    by = {r["asset_number"]: r for r in loans}
    assert by["10"]["liquidation_code"] == "5"
    assert by["1"]["liquidation_code"] is None


def _fix_xml(*assets: str) -> bytes:
    return (
        '<?xml version="1.0"?><assetData xmlns="http://www.sec.gov/edgar/document/'
        'absee/cmbs/assetdata">' + "".join(assets) + "</assetData>"
    ).encode()


def _asset(number, loan=True, amount="1000000.00", prop=True, value="5000000.00"):
    loan_xml = (
        f"<originationDate>01-02-2024</originationDate>"
        f"<originalLoanAmount>{amount}</originalLoanAmount>" if loan else ""
    )
    prop_xml = (
        f"<property><propertyTypeCode>OF</propertyTypeCode>"
        f"<valuationSecuritizationAmount>{value}</valuationSecuritizationAmount>"
        f"</property>" if prop else ""
    )
    return f"<assets><assetNumber>{number}</assetNumber>{loan_xml}{prop_xml}</assets>"


def test_partial_liquidation_loan_properties_not_excluded():
    from ed.sec import clean

    loans, props = parse.parse_ex102(_read("conduit_percent_occ.xml"))
    loan4 = [r for r in loans if r["asset_number"] == "4"][0]
    assert loan4["liquidation_code"] == "1"
    four = [p for p in props if p["asset_number"] == "4"]
    assert len(four) == 3
    assert all(clean.clean_property(p)["excluded"] is False for p in four)
    assert clean.clean_loan(loan4)["excluded"] is False


def test_loan_with_blank_amount_keeps_its_property_and_subs():
    xml = _fix_xml(_asset("7", amount=""), _asset("7-001", loan=False))
    loans, props = parse.parse_ex102(xml)
    assert [r["asset_number"] for r in loans] == ["7"]
    assert loans[0]["original_amount"] is None
    assert [(p["asset_number"], p["prop_seq"]) for p in props] == [("7", 1), ("7", 2)]


def test_subproperties_start_at_seq_2_without_own_block():
    xml = _fix_xml(_asset("9", prop=False), _asset("9-001", loan=False),
                   _asset("9-002", loan=False))
    _, props = parse.parse_ex102(xml)
    assert [p["prop_seq"] for p in props] == [2, 3]
