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
