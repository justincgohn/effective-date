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


def _is_cmbs_trust(filings: list[index.Filing]) -> bool:
    """Test the earliest filings until one has an Exhibit 102 (at most two)."""
    for f in sorted(filings, key=lambda f: (f.filed, f.accession))[:2]:
        url = index.ex102_url(f)
        if url is None:
            continue
        return index.is_cmbs(index.fetch_head(url, cache_key=f"sec/ex102-{f.accession}.xml"))
    return False


def _clean(rows, fn):
    out = []
    for row in rows:
        cleaned = fn(row)
        if cleaned is not None:
            out.append(cleaned)
    return out


def sync(store: Store | None = None, log: Callable[[str], None] = print) -> dict:
    store = store or Store()
    filings = index.abs_ee_filings()
    groups = by_trust(filings)
    log(f"ABS-EE filings: {len(filings)} across {len(groups)} registrants")

    flags = _load_flags()
    unknown = [cik for cik in groups if cik not in flags]
    log(f"CMBS test needed for {len(unknown)} registrants")
    for i, cik in enumerate(unknown, 1):
        try:
            flags[cik] = _is_cmbs_trust(groups[cik])
        except urllib.error.HTTPError as err:
            log(f"  CMBS test failed for {cik}: HTTP {err.code}; will retry next run")
            continue
        if i % 50 == 0:
            _save_flags(flags)
            log(f"  tested {i}/{len(unknown)}")
    _save_flags(flags)

    trusts = [cik for cik in groups if flags.get(cik)]
    wanted = [f for cik in trusts for f in sample(groups[cik])]
    todo = [f for f in wanted if not store.has(f.accession)]
    log(f"CMBS trusts: {len(trusts)}; sampled filings: {len(wanted)}; to download: {len(todo)}")

    failed = 0
    for i, f in enumerate(todo, 1):
        try:
            url = index.ex102_url(f)
            if url is None:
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
