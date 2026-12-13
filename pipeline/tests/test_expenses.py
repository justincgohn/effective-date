import datetime as dt

from ed.sec import expenses

COLS = ["type", "region", "state", "size_band", "built_band", "basis", "year", "ratio", "per_unit", "prop"]


def prop(**kw):
    base = {"prop_seq": 1, "type_code": "OF", "state": "TX", "sqft": 100_000,
            "units": None, "year_built": 1985, "revenue_sec": 1_000_000.0,
            "opex_sec": 400_000.0, "excluded": False}
    base.update(kw)
    return base


def loan(props=None, **kw):
    base = {"securitized": dt.date(2024, 5, 1), "excluded": False,
            "props": props if props is not None else [prop()]}
    base.update(kw)
    return base


def stmt(**kw):
    base = {"type_code": "OF", "state": "TX", "sqft": 100_000, "units": None,
            "year_built": 1985, "revenue_recent": 1_000_000.0, "opex_recent": 400_000.0,
            "fin_start": "2023-01-01", "fin_end": "2023-12-31", "excluded": False}
    base.update(kw)
    return base


def test_ratio_bounds_drop_outliers():
    ls = [loan([prop(opex_sec=40_000.0)]), loan([prop(opex_sec=1_000_001.0)]),
          loan([prop(opex_sec=50_000.0)]), loan([prop(opex_sec=1_000_000.0)])]
    out = expenses.rows(ls, [])
    assert sorted(r["ratio"] for r in out) == [0.05, 1.0]


def test_partial_period_dropped():
    ss = [stmt(fin_start="2023-01-01", fin_end="2023-06-30"),
          stmt(fin_start="2023-01-01", fin_end="2023-12-31"),
          stmt(fin_start="2022-01-01", fin_end="2023-12-31"),
          stmt(fin_start=None)]
    out = expenses.rows([], ss)
    assert len(out) == 1 and out[0]["basis"] == "A"


def test_actual_year_is_statement_end_year():
    out = expenses.rows([], [stmt(fin_start="2023-07-01", fin_end="2024-06-30")])
    assert out[0]["year"] == 2024
    assert expenses.rows([loan()], [])[0]["year"] == 2024
    assert expenses.rows([loan()], [])[0]["basis"] == "U"


def test_per_unit_basis_by_type():
    lo = prop(type_code="LO", sqft=None, units=100)
    mf = prop(type_code="MF", sqft=None, units=100)
    of = prop(type_code="OF", sqft=100_000)
    out = {r["type"]: r for r in expenses.rows([loan([lo]), loan([mf]), loan([of])], [])}
    assert out["lodging"]["per_unit"] == 4000.0
    assert out["lodging"]["size_band"] == "100 to 199"
    assert out["multifamily"]["per_unit"] == 4000.0
    assert out["multifamily"]["size_band"] == "100 to 249"
    assert out["office"]["per_unit"] == 4.0
    assert out["office"]["size_band"] == "100,000 to 249,999"
    assert out["office"]["built_band"] == "1980 to 1999"
    assert out["office"]["region"] == "South"


def test_no_identifiers_in_columnar():
    c = expenses.columnar(expenses.rows([loan()], [stmt()]))
    assert list(c["columns"]) == COLS
    assert c["rows"] == 2 and c["years"] == [2023, 2024]
    assert all(len(v) == 2 for v in c["columns"].values())
    assert c["columns"]["ratio"] == [0.4, 0.4]


def test_defeased_left_out():
    ls = [loan(excluded=True), loan([prop(excluded=True)]), loan()]
    ss = [stmt(excluded=True), stmt()]
    assert len(expenses.rows(ls, ss)) == 2


def test_empty_input():
    c = expenses.columnar(expenses.rows([], []))
    assert c["years"] == [None, None] and c["rows"] == 0
    assert list(c["columns"]) == COLS and all(v == [] for v in c["columns"].values())


def test_portfolio_rule_and_missing_size():
    total = prop(prop_seq=1, revenue_sec=9e6, opex_sec=3e6)
    subs = [prop(prop_seq=2, sqft=None), prop(prop_seq=3, opex_sec=500_000.0)]
    out = expenses.rows([loan([total, *subs])], [])
    assert sorted(r["ratio"] for r in out) == [0.4, 0.5]
    assert any(r["per_unit"] is None and r["size_band"] is None for r in out)
    nosub = expenses.rows([loan([total, prop(prop_seq=2, opex_sec=None)])], [])
    assert [round(r["ratio"], 4) for r in nosub] == [0.3333]


def test_malformed_dates_dropped():
    ss = [stmt(fin_end="2023-13-45"), stmt(fin_start="garbage"), stmt()]
    assert len(expenses.rows([], ss)) == 1


def test_implausible_year_built_is_none():
    for y in (0, -5, 1799):
        r = expenses.rows([loan([prop(year_built=y)])], [])[0]
        assert r["built_band"] is None
    assert expenses.rows([loan([prop(year_built=1800)])], [])[0]["built_band"] == "before 1980"


def test_other_and_unmapped_types_dropped():
    ps = [prop(type_code="HC"), prop(type_code="ZZ"), prop(type_code="QQ"), prop(type_code=None)]
    assert expenses.rows([loan(ps[:1]), loan(ps[1:2]), loan(ps[2:3]), loan(ps[3:])], []) == []


def test_excluded_sub_property_skipped_before_portfolio_choice():
    total = prop(prop_seq=1, revenue_sec=9e6, opex_sec=3e6)
    sub = prop(prop_seq=2, excluded=True, opex_sec=500_000.0)
    out = expenses.rows([loan([total, sub])], [])
    assert [round(r["ratio"], 4) for r in out] == [0.3333]


def test_columnar_rounding():
    r = expenses.rows([loan([prop(revenue_sec=30.0, opex_sec=10.0, sqft=7)])], [])
    c = expenses.columnar(r)["columns"]
    assert c["ratio"] == [0.3333]
    assert c["per_unit"] == [1.43]


def test_lodging_without_units_has_no_per_unit():
    r = expenses.rows([loan([prop(type_code="LO", sqft=None, units=None)])], [])[0]
    assert r["per_unit"] is None and r["size_band"] is None


def _per_unit(type_code, size_key, size, opex, revenue=None):
    kw = {"type_code": type_code, "opex_sec": float(opex),
          "revenue_sec": float(revenue if revenue is not None else opex * 2)}
    kw.update({"sqft": None, "units": None})
    kw[size_key] = size
    out = expenses.rows([loan([prop(**kw)])], [])
    assert len(out) == 1, "the row and its ratio survive"
    assert out[0]["ratio"] == 0.5
    return out[0]["per_unit"]


def test_per_unit_bounds_keep_values_at_each_bound():
    # (type code, size field, low bound, high bound), annual, inclusive.
    cases = [("OF", "sqft", 0.50, 60), ("RT", "sqft", 0.50, 60), ("MU", "sqft", 0.50, 60),
             ("IN", "sqft", 0.20, 25), ("MF", "units", 1_000, 50_000),
             ("SS", "units", 100, 3_000), ("MH", "units", 200, 10_000),
             ("LO", "units", 3_000, 150_000)]
    for code, key, low, high in cases:
        assert _per_unit(code, key, 1_000, low * 1_000) == low, code
        assert _per_unit(code, key, 1_000, high * 1_000) == high, code


def test_per_unit_outside_bounds_is_null_but_row_kept():
    cases = [("OF", "sqft", 0.49, 60.01), ("IN", "sqft", 0.19, 25.01),
             ("MF", "units", 999, 50_001), ("SS", "units", 4, 3_001),
             ("MH", "units", 199, 10_001), ("LO", "units", 2_999, 150_001),
             ("MU", "sqft", 0.49, 14_290)]
    for code, key, low, high in cases:
        assert _per_unit(code, key, 1_000, low * 1_000) is None, code
        assert _per_unit(code, key, 1_000, high * 1_000) is None, code


def test_state_outside_50_states_and_dc_is_null():
    out = expenses.rows([], [stmt(state="PR"), stmt(state="VI"), stmt(state="XX"), stmt()])
    assert [r["state"] for r in out] == [None, None, None, "TX"]
    assert [r["region"] for r in out] == [None, None, None, "South"]


def test_actual_rows_number_each_property_once():
    same = dict(origination_date="2019-05-01", zip="77001", type_code="OF")
    ss = [stmt(fin_start="2021-01-01", fin_end="2021-12-31", **same),
          stmt(fin_start="2022-01-01", fin_end="2022-12-31", **same),
          stmt(fin_start="2022-01-01", fin_end="2022-12-31", origination_date="2019-05-01",
               zip="77002", type_code="OF"),
          stmt(fin_end="2023-12-31"), stmt(fin_end="2023-12-31")]
    out = expenses.rows([loan()], ss)
    assert out[0]["basis"] == "U" and out[0]["prop"] is None
    props = [r["prop"] for r in out[1:]]
    assert props[0] == props[1]
    assert len(set(props)) == 4
