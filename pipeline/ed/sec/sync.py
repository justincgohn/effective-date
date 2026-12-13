"""Download and parse the sampled Exhibit 102 filings (decision 0010).

Per trust: the first filing, the last filing of each calendar year and the
latest filing. A trust is tested for CMBS once, on its earliest filing, and
the answer is kept in CACHE_DIR so later runs skip the test.
"""

from __future__ import annotations

import json
import os
import urllib.error
from collections import defaultdict
from typing import Callable

from ed import config, http
from ed.sec import clean, index, parse
from ed.store import Store

FLAGS_FILE = "cmbs-trusts.json"


def by_trust(filings: list[index.Filing]) -> dict[str, list[index.Filing]]:
    groups: dict[str, list[index.Filing]] = defaultdict(list)
    for f in filings:
        groups[f.cik].append(f)
    return dict(groups)


def sample(filings: list[index.Filing]) -> list[index.Filing]:
    """First filing, last filing of each calendar year, latest; by date."""
    ordered = sorted(filings, key=lambda f: (f.filed, f.accession))
    if not ordered:
        return []
    last_of_year = {}
    for f in ordered:
        last_of_year[f.filed.year] = f
    picked = {ordered[0].accession: ordered[0], ordered[-1].accession: ordered[-1]}
    picked.update({f.accession: f for f in last_of_year.values()})
    return sorted(picked.values(), key=lambda f: (f.filed, f.accession))


def _load_flags() -> dict[str, bool]:
    path = config.CACHE_DIR / FLAGS_FILE
    if path.is_file():
        return json.loads(path.read_text())
    return {}


def _save_flags(flags: dict[str, bool]) -> None:
    path = config.CACHE_DIR / FLAGS_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(flags, sort_keys=True))
    os.replace(tmp, path)


CMBS_TRIES = 3


def _is_cmbs_trust(filings: list[index.Filing]) -> bool | None:
    """Test the earliest filings, then the latest, until one has an Exhibit 102.

    Returns None when none of them has one, so the answer is not cached and
    the trust is tested again next run.
    """
    ordered = sorted(filings, key=lambda f: (f.filed, f.accession))
    tries = ordered[:CMBS_TRIES] + ([ordered[-1]] if len(ordered) > CMBS_TRIES else [])
    for f in tries:
        url = index.ex102_url(f)
        if url is None:
            continue
        return index.is_cmbs(index.fetch_head(url, cache_key=f"sec/ex102-{f.accession}.xml"))
    return None


def with_first_data(picked: list[index.Filing], filings: list[index.Filing],
                    has_ex102: Callable[[index.Filing], bool]) -> list[index.Filing]:
    """Add the trust's first filing that has an Exhibit 102 when the first
    sampled filing has none, so securitization values are never lost."""
    if not picked or has_ex102(picked[0]):
        return picked
    for f in sorted(filings, key=lambda f: (f.filed, f.accession)):
        if f.accession != picked[0].accession and has_ex102(f):
            if f.accession not in {p.accession for p in picked}:
                picked = sorted([*picked, f], key=lambda f: (f.filed, f.accession))
            break
    return picked


def _clean(rows, fn):
    out = []
    for row in rows:
        cleaned = fn(row)
        if cleaned is not None:
            out.append(cleaned)
    return out


def sync(store: Store | None = None, log: Callable[[str], None] = print) -> dict:
    store = store or Store()
    try:
        return _sync(store, log)
    finally:
        store.close()


def _has_ex102(f: index.Filing) -> bool:
    try:
        return index.ex102_url(f) is not None
    except (urllib.error.URLError, TimeoutError):
        return False


def _sync(store: Store, log: Callable[[str], None]) -> dict:
    filings = index.abs_ee_filings()
    groups = by_trust(filings)
    log(f"ABS-EE filings: {len(filings)} across {len(groups)} registrants")

    flags = _load_flags()
    unknown = [cik for cik in groups if cik not in flags]
    log(f"CMBS test needed for {len(unknown)} registrants")
    try:
        for i, cik in enumerate(unknown, 1):
            if i % 50 == 0:
                _save_flags(flags)
                log(f"  tested {i}/{len(unknown)}")
            try:
                answer = _is_cmbs_trust(groups[cik])
            except (urllib.error.URLError, TimeoutError) as err:
                log(f"  CMBS test failed for {cik}: {err}; will retry next run")
                continue
            if answer is not None:
                flags[cik] = answer
    finally:
        _save_flags(flags)

    trusts = [cik for cik in groups if flags.get(cik)]
    wanted = [f for cik in trusts
              for f in with_first_data(sample(groups[cik]), groups[cik], _has_ex102)]
    todo = [f for f in wanted if not store.has(f.accession)]
    log(f"CMBS trusts: {len(trusts)}; sampled filings: {len(wanted)}; to download: {len(todo)}")

    failed = 0
    for i, f in enumerate(todo, 1):
        try:
            url = index.ex102_url(f)
            if url is None:
                # Recorded so later runs skip it; with_first_data has already
                # added a filing with data in its place when it was the first.
                store.add_filing(f, [], [])
                continue
            # The full XML is not cached: it is large and parsed rows are kept.
            loans, props = parse.parse_ex102(http.fetch(url))
        except (urllib.error.URLError, TimeoutError) as err:
            failed += 1
            log(f"  {f.accession}: download failed ({err}); will retry next run")
            continue
        except Exception as err:  # malformed XML: record and move on
            failed += 1
            log(f"  {f.accession}: parse failed ({type(err).__name__}: {err})")
            continue
        store.add_filing(f, _clean(loans, clean.clean_loan), _clean(props, clean.clean_property))
        if i % 25 == 0:
            log(f"  downloaded {i}/{len(todo)}")
    log(f"Done. Downloaded {len(todo) - failed}, failed {failed}.")
    return {"trusts": len(trusts), "sampled": len(wanted), "failed": failed}
