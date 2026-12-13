"""Command line: `python -m ed refresh` and `python -m ed sec-sync`."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from ed import config, version
from ed.rates import bls, chgdel, h15, nyfed, sloos
from ed.sec import dedupe, expenses, loans, sanity, sync
from ed.sources import SOURCES
from ed.store import Store

SITE_DIR = Path(__file__).resolve().parents[2] / "site"
RATE_KEYS = ("effr", "prime", "sofr", "ust_1y", "ust_2y", "ust_3y", "ust_5y",
             "ust_7y", "ust_10y", "ust_20y", "ust_30y")
RATE_FILES = ("rates", "target", "sloos", "chgdel", "ppi")
SEC_FILES = ("loans", "expenses")


_last = version.last_date


def _latest_through(payloads: dict, stem: str) -> str | None:
    dates = [d for s in payloads[stem].values() if (d := _last(s))]
    return max(dates) if dates else None


def build_rates(log) -> dict[str, dict]:
    log("Fetching H.15, NY Fed, SLOOS, charge-offs and PPI")
    both = {**h15.fetch(), **nyfed.fetch()}
    return {
        "rates": {k: both[k] for k in RATE_KEYS},
        "target": nyfed.fetch_target(),
        "sloos": sloos.fetch(),
        "chgdel": chgdel.fetch(),
        "ppi": bls.fetch(),
    }


def _months(first: str, last: str) -> list[str]:
    year, mon = int(first[:4]), int(first[5:7])
    out = []
    while f"{year:04d}-{mon:02d}" <= last:
        out.append(f"{year:04d}-{mon:02d}")
        mon += 1
        if mon == 13:
            year, mon = year + 1, 1
    return out


def build_sec(rates: dict, store: Store, log) -> tuple[dict[str, dict], str | None]:
    """loans.json and expenses.json from the parsed store; also the last filing date."""
    raw_loans = [r for r in store.iter_loans() if not r.get("excluded")]
    raw_props = [r for r in store.iter_properties() if not r.get("excluded")]
    last_filed = max((r["filed"] for r in raw_loans), default=None)
    log(f"Store: {len(raw_loans)} loan rows, {len(raw_props)} property rows")

    unique = dedupe.unique_loans(raw_loans, raw_props)
    stmts = dedupe.statements(raw_props, raw_loans)
    log(f"Unique loans: {len(unique)}; statements: {len(stmts)}")

    curve = {k: v for k, v in rates.items() if k.startswith("ust_")}
    enriched = [loans.enrich(u, curve) for u in unique]
    start = config.LOAN_START
    end = (last_filed or start)[:7]
    seen = [r["origination_date"][:7] for r in enriched
            if r.get("origination_date") and start <= r["origination_date"][:7] <= end]
    months = _months(start, max(seen)) if seen else []
    expense_rows = expenses.rows(unique, stmts)
    log(f"Loan months: {len(months)}; expense rows: {len(expense_rows)}")
    loan_payload = loans.aggregate(enriched, months)
    sanity.check(raw_loans, enriched, loan_payload)
    log("Sanity check passed")
    return ({"loans": loan_payload,
             "expenses": expenses.columnar(expense_rows)}, last_filed)


def _load_latest(site_dir: Path, stems) -> tuple[dict, dict]:
    versions = version.existing(site_dir)
    if not versions:
        raise SystemExit("No earlier version to reuse; run refresh without --sec-only/--rates-only.")
    folder = version.versions_dir(site_dir) / versions[0]
    load = lambda s: json.loads((folder / f"{s}.json").read_text(encoding="utf-8"))
    return {s: load(s) for s in stems}, load("manifest")


def refresh(args, log=print) -> Path:
    site_dir = Path(args.site_dir)
    ver = args.version or dt.date.today().strftime("%Y-%m")
    if (version.versions_dir(site_dir) / ver).exists():
        raise SystemExit(f"Version {ver} already exists. Versions are never rewritten.")
    previous = version.existing(site_dir)
    if previous and ver < previous[0]:
        raise SystemExit(f"Version {ver} is older than the latest, {previous[0]}. "
                         "New versions must come after it.")
    old_manifest = {}

    if args.sec_only:
        payloads, old_manifest = _load_latest(site_dir, RATE_FILES)
    else:
        payloads = build_rates(log)
    if args.rates_only:
        sec_payloads, old_manifest = _load_latest(site_dir, SEC_FILES)
        payloads.update(sec_payloads)
        sec_through = old_manifest.get("data_through", {}).get("sec")
    else:
        store = Store()
        try:
            sec_payloads, sec_through = build_sec(payloads["rates"], store, log)
        finally:
            store.close()
        payloads.update(sec_payloads)

    rates = payloads["rates"]
    changes = payloads["target"].get("changes") or []
    data_through = {
        "h15": _last(rates["ust_10y"]),
        "sofr": _last(rates["sofr"]),
        # The target range comes from the EFFR rows, so it is current
        # through the last EFFR day with a value.
        "target": _last(rates["effr"]) if changes else None,
        "sloos": _latest_through(payloads, "sloos"),
        "chgdel": _latest_through(payloads, "chgdel"),
        "ppi": _latest_through(payloads, "ppi"),
        "sec": sec_through,
    }
    payloads["manifest"] = {
        "generated": dt.date.today().isoformat(),
        "data_through": data_through,
        "sources": SOURCES,
    }
    folder = version.write(ver, payloads, site_dir)
    old = version.versions_dir(site_dir) / previous[0] if previous else None
    log(version.diff(old, folder))
    return folder


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m ed")
    sub = parser.add_subparsers(dest="command", required=True)
    r = sub.add_parser("refresh", help="Build a new frozen data version.")
    r.add_argument("--version", help="YYYY-MM; defaults to this month.")
    r.add_argument("--site-dir", default=str(SITE_DIR))
    only = r.add_mutually_exclusive_group()
    only.add_argument("--sec-only", action="store_true", help="Reuse the latest version's rate files.")
    only.add_argument("--rates-only", action="store_true", help="Reuse the latest version's loan and expense files.")
    sub.add_parser("sec-sync", help="Download and parse new sampled Exhibit 102 filings.")
    args = parser.parse_args(argv)

    if args.command == "refresh":
        refresh(args)
    else:
        sync.sync()
    return 0


if __name__ == "__main__":
    sys.exit(main())
