from ed import http
from ed.sec import index


def test_fetch_head_sends_range_and_uses_head_cache_key(monkeypatch):
    seen = {}

    def fake(url, cache_key=None, **kw):
        seen.update(url=url, cache_key=cache_key, headers=kw.get("headers"))
        return b"<assetData xmlns='x/absee/cmbs/assetdata'>"

    monkeypatch.setattr(http, "fetch", fake)
    body = index.fetch_head("https://example/x.xml", "sec/ex102-1.xml")
    assert seen["headers"] == {"Range": "bytes=0-4095"}
    assert seen["cache_key"] == "sec/ex102-1.xml.head"
    assert index.is_cmbs(body)


def test_fetch_head_truncates_and_caches_head_only_when_range_ignored(
    monkeypatch, tmp_path
):
    from ed import config

    monkeypatch.setattr(config, "CACHE_DIR", tmp_path)
    full = b"A" * 100_000
    monkeypatch.setattr(http, "fetch", lambda url, cache_key=None, **kw: full)
    written = {}
    monkeypatch.setattr(http, "_write_cache", lambda k, b: written.update({k: b}))
    body = index.fetch_head("https://example/x.xml", "sec/k")
    assert len(body) == 4096
    assert written == {"sec/k.head": body}


def test_abs_ee_filings_keeps_trust_cik_over_depositor(monkeypatch):
    # The depositor sorts first by name; the trust, registered at issuance,
    # has the larger CIK and must win.
    rows = (
        "ABS-EE      Citigroup Commercial Mortgage Securities Inc  1258361"
        "     2026-08-01  edgar/data/1258361/0001888524-26-000001.txt\n"
        "ABS-EE      Citigroup Commercial Mortgage Trust 2026-C1   2140001"
        "     2026-08-01  edgar/data/2140001/0001888524-26-000001.txt\n"
    )
    monkeypatch.setattr(http, "fetch", lambda url, **kw: rows.encode())
    import datetime as dt

    out = index.abs_ee_filings("2026Q3", today=dt.date(2026, 8, 15))
    assert [(f.cik, f.accession) for f in out] == [("2140001", "0001888524-26-000001")]
