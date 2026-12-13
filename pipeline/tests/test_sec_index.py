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
