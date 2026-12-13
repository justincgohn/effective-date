import io
import json
import zipfile
from pathlib import Path

import pytest

from ed import config, http
from ed.rates import bls, chgdel, fedzip, h15, nyfed, sloos

FIX = Path(__file__).parent / "fixtures" / "rates"
SERIES_KEYS = {"label", "unit", "frequency", "source", "dates", "values"}


def raw(name: str) -> bytes:
    return (FIX / name).read_bytes()


def test_h15_parses_effr_and_curve():
    # The Fed zip carries the curve and prime. EFFR comes from the NY Fed.
    series = h15.parse(raw("h15.zip"))
    assert set(series) == {
        "prime", "ust_1y", "ust_2y", "ust_3y", "ust_5y",
        "ust_7y", "ust_10y", "ust_20y", "ust_30y",
    }
    ten = series["ust_10y"]
    assert set(ten) == SERIES_KEYS
    assert ten["frequency"] == "daily"
    assert ten["source"] == "h15"
    assert ten["dates"][-1] == "2026-12-10"
    assert ten["values"][ten["dates"].index("2026-12-04")] == 5.01
    assert ten["values"][-1] == 4.93

    effr = nyfed.parse(raw("effr_2008.json"))["effr"]
    assert set(effr) == SERIES_KEYS
    assert effr["source"] == "effr"
    assert effr["values"][effr["dates"].index("2008-12-17")] == 0.12


def test_h15_sentinel_is_null():
    series = h15.parse(raw("h15.zip"))
    ten = series["ust_10y"]
    # -9999 with status ND (Thanksgiving)
    assert ten["values"][ten["dates"].index("2026-11-26")] is None
    # trailing ND on prime
    assert series["prime"]["values"][-1] is None
    # blank value
    seven = series["ust_7y"]
    assert seven["values"][seven["dates"].index("2026-12-10")] is None
    # nothing sentinel-like survives
    for s in series.values():
        assert all(v is None or v > -100 for v in s["values"])


def test_fedzip_sentinel_forms():
    from ed.rates.fedzip import to_value

    assert to_value("-9999", "A") is None
    assert to_value("4.5", "ND") is None
    assert to_value("", "A") is None
    assert to_value("  ", "A") is None
    assert to_value("NA", "A") is None
    assert to_value("4.5", "A") == 4.5
    assert to_value("-0.25", "A") == -0.25


def test_fedzip_read_uses_fetch(monkeypatch):
    calls = []

    def fake_fetch(url, cache_key=None, max_age_days=None, **kw):
        calls.append((url, cache_key, max_age_days))
        return raw("chgdel.zip")

    monkeypatch.setattr(http, "fetch", fake_fetch)
    out = fedzip.read(
        "https://example.test/FRB_X_xml.zip",
        {"cre_chargeoff": "STFBQCSX%STFBAILSX_XDO_MA.Q"},
        frequency="quarterly",
        source="chgdel",
        labels={"cre_chargeoff": "x"},
    )
    assert list(out) == ["cre_chargeoff"]
    assert out["cre_chargeoff"]["label"] == "x"
    assert calls[0][0] == "https://example.test/FRB_X_xml.zip"
    assert calls[0][1] and calls[0][2] == 1


def test_sofr_starts_2018_04_02():
    sofr = nyfed.parse(raw("sofr_2018.json"))["sofr"]
    assert sofr["dates"][0] == "2018-04-02"
    assert sofr["source"] == "sofr"
    assert sofr["dates"] == sorted(sofr["dates"])
    assert sofr["values"][sofr["dates"].index("2018-04-20")] == 1.72
    assert config.SOFR_START == "2018-04-02"


def test_target_changes_from_effr_rows():
    rows = json.loads(raw("effr_2008.json"))["refRates"]
    rows = [r for r in rows if r["effectiveDate"] in ("2008-12-15", "2008-12-16")]
    assert [r["effectiveDate"] for r in rows] == ["2008-12-16", "2008-12-15"]
    out = nyfed.target_changes(rows)
    assert out["source"] == "target"
    assert out["changes"] == [{"date": "2008-12-16", "lower": 0.0, "upper": 0.25}]


def test_target_changes_collapses_repeats_and_sorts():
    rows = [
        {"effectiveDate": "2008-12-18", "targetRateFrom": 0.0, "targetRateTo": 0.25},
        {"effectiveDate": "2008-12-17", "targetRateFrom": 0.0, "targetRateTo": 0.25},
        {"effectiveDate": "2008-12-16", "targetRateFrom": 0.0, "targetRateTo": 0.25},
        {"effectiveDate": "2015-12-17", "targetRateFrom": 0.25, "targetRateTo": 0.5},
        {"effectiveDate": "2015-12-16", "targetRateFrom": 0.0, "targetRateTo": 0.25},
        {"effectiveDate": "2008-12-10", "targetRateFrom": 1.0},
    ]
    out = nyfed.target_changes(rows)
    assert out["changes"] == [
        {"date": "2008-12-16", "lower": 0.0, "upper": 0.25},
        {"date": "2015-12-17", "lower": 0.25, "upper": 0.5},
    ]


def test_sloos_quarterly_dates():
    series = sloos.parse(raw("sloos.zip"))
    assert set(series) == {
        "std_construction", "std_nonres", "std_multifamily",
        "dem_construction", "dem_nonres", "dem_multifamily",
    }
    s = series["std_construction"]
    assert set(s) == SERIES_KEYS
    assert s["frequency"] == "quarterly"
    assert s["source"] == "sloos"
    # dated to the survey month end: January, April, July, October
    assert all(d[5:] in ("01-31", "04-30", "07-31", "10-31") for d in s["dates"])
    assert len(s["dates"]) == len(s["values"]) == 8
    assert s["dates"] == sorted(s["dates"])


def test_sloos_survey_month_end():
    assert sloos.survey_month_end("2026-12-31") == "2026-10-31"
    assert sloos.survey_month_end("2026-03-31") == "2026-01-31"
    assert sloos.survey_month_end("2026-06-30") == "2026-04-30"
    assert sloos.survey_month_end("2026-09-30") == "2026-07-31"


def test_chgdel_two_series():
    series = chgdel.parse(raw("chgdel.zip"))
    assert set(series) == {"cre_delinquency", "cre_chargeoff"}
    assert series["cre_chargeoff"]["dates"][-1] == "2026-09-30"
    assert series["cre_chargeoff"]["values"][-1] == 0.12
    assert series["cre_delinquency"]["values"][-1] == 1.48
    for s in series.values():
        assert s["frequency"] == "quarterly"
        assert s["source"] == "chgdel"
        assert s["unit"] == "percent"


def test_bls_monthly_and_m13_dropped():
    series = bls.parse(raw("bls_2016_2025.json"))
    assert set(series) == {"industrial", "warehouse"}
    ind = series["industrial"]
    assert set(ind) == SERIES_KEYS
    assert ind["frequency"] == "monthly"
    assert ind["source"] == "ppi"
    assert len(ind["dates"]) == 12  # M13 dropped
    assert ind["dates"][0] == "2025-01-31"
    assert ind["dates"][1] == "2025-02-28"
    assert ind["dates"][-1] == "2025-12-31"
    # 999.0 is the M13 value, a synthetic edit to the fixture (see the task 3 report)
    assert 999.0 not in ind["values"]
    assert ind["values"][-1] == 198.86


def test_bls_splices_two_posts():
    a = bls.parse(raw("bls_2016_2025.json"))
    b = bls.parse(raw("bls_2026.json"))
    merged = bls.splice(a, b)
    ind = merged["industrial"]
    assert ind["dates"][0] == "2025-01-31"
    assert ind["dates"][-1] == "2026-10-31"
    assert len(ind["dates"]) == 22
    assert len(set(ind["dates"])) == 22
    assert ind["dates"] == sorted(ind["dates"])
    # no gaps: every month from first to last is present
    months = [(int(d[:4]), int(d[5:7])) for d in ind["dates"]]
    assert all(
        (y2 * 12 + m2) - (y1 * 12 + m1) == 1
        for (y1, m1), (y2, m2) in zip(months, months[1:])
    )
    assert len(ind["dates"]) == len(ind["values"])


def test_bls_splice_overlap_keeps_later_post():
    a = bls.parse(raw("bls_2016_2025.json"))
    b = bls.parse(raw("bls_2026.json"))
    b["industrial"]["dates"].insert(0, "2025-12-31")
    b["industrial"]["values"].insert(0, 1.0)
    ind = bls.splice(a, b)["industrial"]
    assert ind["dates"].count("2025-12-31") == 1
    assert ind["values"][ind["dates"].index("2025-12-31")] == 1.0


def test_bls_fetch_posts_twice_with_all_series(monkeypatch):
    calls = []

    def fake_fetch(url, cache_key=None, max_age_days=None, **kw):
        body = json.loads(kw["data"])
        calls.append((url, body, cache_key, max_age_days, kw["headers"]))
        name = "bls_2016_2025.json" if body["startyear"] == "2016" else "bls_2026.json"
        return raw(name)

    monkeypatch.setattr(http, "fetch", fake_fetch)
    monkeypatch.setattr(bls, "_this_year", lambda: 2026)
    out = bls.fetch()
    assert len(calls) == 2
    assert calls[0][0] == "https://api.bls.gov/publicAPI/v1/timeseries/data/"
    assert (calls[0][1]["startyear"], calls[0][1]["endyear"]) == ("2016", "2025")
    assert (calls[1][1]["startyear"], calls[1][1]["endyear"]) == ("2026", "2026")
    assert len(calls[0][1]["seriesid"]) == 6
    assert calls[0][3] == 1
    assert calls[0][4]["Content-Type"] == "application/json"
    assert calls[0][2] != calls[1][2]
    assert len(out["industrial"]["dates"]) == 22


def _curve_series():
    return h15.parse(raw("h15.zip"))


def test_curve_on_uses_prior_business_day():
    series = _curve_series()
    # Sunday 2026-12-06 reads Friday 2026-12-04
    curve = h15.curve_on(series, "2026-12-06")
    assert curve[10.0] == 5.01
    assert curve[1.0] == series["ust_1y"]["values"][series["ust_1y"]["dates"].index("2026-12-04")]
    assert set(curve) == {1.0, 2.0, 3.0, 5.0, 7.0, 10.0, 20.0, 30.0}
    # Thanksgiving is ND, so it reads the day before
    assert h15.curve_on(series, "2026-11-26")[10.0] == 4.85
    # exact day wins
    assert h15.curve_on(series, "2026-12-10")[10.0] == 4.93


def test_curve_on_skips_blank_tenor_and_unknown_date():
    series = _curve_series()
    # 7y is blank on 12-10, so it reads 12-09 for that tenor
    assert h15.curve_on(series, "2026-12-10")[7.0] == 4.84
    # before the first date in the series: nothing
    assert h15.curve_on(series, "2000-01-01") == {}


def test_bls_failed_status_leaves_no_cache_and_raises(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    bad = json.dumps(
        {"status": "REQUEST_NOT_PROCESSED", "message": ["daily threshold reached"]}
    ).encode()

    def fake_urlopen_fetch(url, cache_key=None, max_age_days=None, **kw):
        # behave like http.fetch: write the cache, then return the body
        http._write_cache(cache_key, bad)
        return bad

    monkeypatch.setattr(http, "fetch", fake_urlopen_fetch)
    with pytest.raises(ValueError):
        bls._post(2016, 2025)
    assert not (config.CACHE_DIR / "raw" / "bls" / "ppi-2016-2025.json").exists()


def test_sloos_keeps_quarters_before_series_start():
    # Streak sentences count back through the whole release, so SLOOS keeps
    # quarters from before SERIES_START. Move the first fixture quarter to 2013.
    src = zipfile.ZipFile(io.BytesIO(raw("sloos.zip")))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as out:
        for name in src.namelist():
            data = src.read(name)
            if name.endswith("_data.xml"):
                data = data.replace(b'"2025-03-31"', b'"2013-12-31"')
            out.writestr(name, data)
    s = sloos.parse(buf.getvalue())["std_construction"]
    assert s["dates"][0] == "2013-10-31"
    assert len(s["dates"]) == 8
