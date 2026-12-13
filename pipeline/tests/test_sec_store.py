import datetime as dt

from ed.sec.index import Filing
from ed.store import Store


def test_store_roundtrip(tmp_path):
    store = Store(tmp_path / "parsed.sqlite")
    filing = Filing("1707817", "0001888524-26-015779", dt.date(2026, 8, 27), "ABS-EE")
    loans = [{"asset_number": "1", "original_amount": 45_100_000.0, "io_flag": True}]
    props = [{"asset_number": "1", "prop_seq": 1, "type_code": "OF", "occ_sec": None}]
    assert not store.has(filing.accession)
    store.add_filing(filing, loans, props)
    assert store.has(filing.accession)
    assert list(store.iter_loans()) == [
        {**loans[0], "trust": "1707817", "filed": "2026-08-27"}
    ]
    assert list(store.iter_properties()) == [
        {**props[0], "trust": "1707817", "filed": "2026-08-27"}
    ]
    store.close()
    again = Store(tmp_path / "parsed.sqlite")
    assert again.has(filing.accession)
    assert len(list(again.iter_loans())) == 1


def test_store_add_filing_twice_replaces(tmp_path):
    store = Store(tmp_path / "parsed.sqlite")
    filing = Filing("1", "0000000001-26-000001", dt.date(2026, 1, 2), "ABS-EE")
    store.add_filing(filing, [{"asset_number": "1"}], [])
    store.add_filing(filing, [{"asset_number": "2"}], [])
    assert [r["asset_number"] for r in store.iter_loans()] == ["2"]


def test_store_defaults_under_cache_dir(tmp_path, monkeypatch):
    from ed import config

    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    store = Store()
    store.close()
    assert (tmp_path / "parsed.sqlite").is_file()
