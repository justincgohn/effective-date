import datetime as dt

from ed.sec import sync
from ed.sec.index import Filing


def _f(cik, acc, day):
    return Filing(cik, acc, dt.date.fromisoformat(day), "ABS-EE")


def test_sample_keeps_first_year_ends_and_latest():
    filings = [
        _f("1", "a", "2019-03-01"),
        _f("1", "b", "2019-07-01"),
        _f("1", "c", "2019-12-02"),
        _f("1", "d", "2020-06-01"),
        _f("1", "e", "2020-11-30"),
        _f("1", "f", "2021-02-01"),
        _f("1", "g", "2021-03-01"),
    ]
    picked = [f.accession for f in sync.sample(filings)]
    assert picked == ["a", "c", "e", "g"]


def test_sample_single_filing():
    assert [f.accession for f in sync.sample([_f("1", "a", "2024-05-01")])] == ["a"]


def test_sample_ignores_input_order():
    filings = [_f("1", "b", "2020-02-01"), _f("1", "a", "2020-01-01")]
    assert [f.accession for f in sync.sample(filings)] == ["a", "b"]


def test_by_trust_groups_on_cik():
    filings = [_f("2", "x", "2020-01-01"), _f("1", "y", "2020-01-02"), _f("2", "z", "2020-02-01")]
    groups = sync.by_trust(filings)
    assert {k: [f.accession for f in v] for k, v in groups.items()} == {"2": ["x", "z"], "1": ["y"]}


def test_cmbs_test_returns_none_when_no_filing_has_ex102(monkeypatch):
    monkeypatch.setattr(sync.index, "ex102_url", lambda f: None)
    filings = [_f("1", c, f"2020-0{i + 1}-01") for i, c in enumerate("abcde")]
    assert sync._is_cmbs_trust(filings) is None


def test_cmbs_test_falls_back_to_latest_filing(monkeypatch):
    seen = []
    def url(f):
        seen.append(f.accession)
        return "u" if f.accession == "e" else None
    monkeypatch.setattr(sync.index, "ex102_url", url)
    monkeypatch.setattr(sync.index, "fetch_head", lambda u, cache_key=None: b"x")
    monkeypatch.setattr(sync.index, "is_cmbs", lambda head: True)
    filings = [_f("1", c, f"2020-0{i + 1}-01") for i, c in enumerate("abcde")]
    assert sync._is_cmbs_trust(filings) is True
    assert seen == ["a", "b", "c", "e"]


def test_with_first_data_adds_first_filing_that_has_ex102():
    filings = [_f("1", "a", "2020-01-01"), _f("1", "b", "2020-02-01"),
               _f("1", "c", "2020-03-01"), _f("1", "d", "2020-12-01")]
    picked = sync.sample(filings)
    out = sync.with_first_data(picked, filings, lambda f: f.accession != "a")
    assert [f.accession for f in out] == ["a", "b", "d"]


def test_with_first_data_keeps_sample_when_first_has_ex102():
    filings = [_f("1", "a", "2020-01-01"), _f("1", "b", "2020-02-01")]
    picked = sync.sample(filings)
    assert sync.with_first_data(picked, filings, lambda f: True) == picked
