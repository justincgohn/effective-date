import json

import pytest

from ed import cli
from ed.store import Store


def _series(dates, values, source):
    return {"label": "x", "unit": "percent", "frequency": "daily", "source": source,
            "dates": dates, "values": values}


@pytest.fixture
def stub_rates(monkeypatch):
    def h15_fetch():
        out = {k: _series(["2026-12-10", "2026-12-11"], [4.0, 4.1], "h15")
               for k in cli.RATE_KEYS if k not in ("effr", "sofr")}
        return out
    monkeypatch.setattr(cli.h15, "fetch", h15_fetch)
    monkeypatch.setattr(cli.nyfed, "fetch", lambda: {
        "effr": _series(["2026-12-11"], [3.9], "effr"),
        "sofr": _series(["2026-12-11"], [3.95], "sofr")})
    monkeypatch.setattr(cli.nyfed, "fetch_target", lambda: {
        "source": "target", "changes": [{"date": "2026-10-30", "lower": 3.75, "upper": 4.0}]})
    monkeypatch.setattr(cli.sloos, "fetch", lambda: {"std_nonres": _series(["2026-09-30"], [5.0], "sloos")})
    monkeypatch.setattr(cli.chgdel, "fetch", lambda: {"cre_delinquency": _series(["2026-06-30"], [1.2], "chgdel")})
    monkeypatch.setattr(cli.bls, "fetch", lambda: {"office": _series(["2026-11-01"], [140.0], "ppi")})


def _args(tmp_path, **kw):
    return type("A", (), {"site_dir": str(tmp_path), "version": "2026-12",
                          "sec_only": False, "rates_only": False, **kw})()


def test_refresh_writes_version_from_empty_store(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    folder = cli.refresh(_args(tmp_path), log=lambda _: None)
    manifest = json.loads((folder / "manifest.json").read_text())
    assert manifest["data_through"]["h15"] == "2026-12-11"
    assert manifest["data_through"]["ppi"] == "2026-11-01"
    assert set(manifest["sources"]) == {"h15", "effr", "target", "sofr", "sloos", "chgdel", "ppi", "sec"}
    rates = json.loads((folder / "rates.json").read_text())
    assert sorted(rates) == sorted(cli.RATE_KEYS)


def test_refresh_refuses_existing_version(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    cli.refresh(_args(tmp_path), log=lambda _: None)
    with pytest.raises(SystemExit):
        cli.refresh(_args(tmp_path), log=lambda _: None)


def test_rates_only_reuses_latest_sec_files(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    first = cli.refresh(_args(tmp_path, version="2026-11"), log=lambda _: None)
    second = cli.refresh(_args(tmp_path, rates_only=True), log=lambda _: None)
    assert (first / "loans.json").read_text() == (second / "loans.json").read_text()


def test_sec_only_needs_an_earlier_version(tmp_path):
    with pytest.raises(SystemExit):
        cli.refresh(_args(tmp_path, sec_only=True), log=lambda _: None)


def test_citations_match_data_sources_doc():
    from ed.sources import SOURCES
    for key, src in SOURCES.items():
        assert src["citation"].endswith("Data through <Month D, YYYY>."), key
        assert src["citation"].startswith("Source: "), key


def test_refresh_refuses_version_older_than_latest(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    cli.refresh(_args(tmp_path), log=lambda _: None)
    with pytest.raises(SystemExit, match="older"):
        cli.refresh(_args(tmp_path, version="2026-11"), log=lambda _: None)


def test_data_through_ignores_trailing_null(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    monkeypatch.setattr(cli.sloos, "fetch", lambda: {
        "std_nonres": _series(["2026-06-30", "2026-09-30"], [5.0, None], "sloos")})
    folder = cli.refresh(_args(tmp_path), log=lambda _: None)
    manifest = json.loads((folder / "manifest.json").read_text())
    assert manifest["data_through"]["sloos"] == "2026-06-30"


def test_sec_only_reuses_latest_rate_files(tmp_path, monkeypatch, stub_rates):
    monkeypatch.setattr(cli, "Store", lambda: Store(tmp_path / "s.sqlite"))
    first = cli.refresh(_args(tmp_path, version="2026-11"), log=lambda _: None)
    monkeypatch.setattr(cli.h15, "fetch", lambda: (_ for _ in ()).throw(AssertionError("fetched")))
    second = cli.refresh(_args(tmp_path, sec_only=True), log=lambda _: None)
    assert (first / "rates.json").read_text() == (second / "rates.json").read_text()
