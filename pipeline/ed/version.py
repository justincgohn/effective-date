"""Frozen monthly data versions under site/data/v/YYYY-MM (decision 0006).

A version folder is written once and never edited. Each new manifest lists
every version on the site, newest first.
"""

from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path

FILES = ("manifest", "rates", "target", "sloos", "chgdel", "ppi", "loans", "expenses")
SERIES_FILES = ("rates", "sloos", "chgdel", "ppi")

# Keys that would identify a loan, a property or a trust. None may appear in
# a published file.
BANNED_KEYS = frozenset({"cik", "accession", "zip", "name", "address", "asset_number"})

_VERSION = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def versions_dir(site_dir: Path) -> Path:
    return Path(site_dir) / "data" / "v"


def existing(site_dir: Path) -> list[str]:
    """Versions on the site, newest first."""
    root = versions_dir(site_dir)
    if not root.is_dir():
        return []
    return sorted((p.name for p in root.iterdir() if _VERSION.match(p.name)), reverse=True)


def _banned(obj, path="") -> str | None:
    if isinstance(obj, dict):
        for key, value in obj.items():
            if str(key).lower() in BANNED_KEYS:
                return f"{path}/{key}"
            found = _banned(value, f"{path}/{key}")
            if found:
                return found
    elif isinstance(obj, list):
        for i, value in enumerate(obj):
            found = _banned(value, f"{path}[{i}]")
            if found:
                return found
    return None


def write(version: str, payloads: dict[str, dict], site_dir: Path) -> Path:
    """Write one version folder and return its path.

    `payloads` holds the eight files by stem. The manifest payload carries
    `generated`, `data_through` and `sources`; this function adds `version`,
    `versions` and `preliminary_months` (the last two loan months).
    Raises FileExistsError if the version exists, ValueError on a bad version
    string, a missing file or an identifying key.
    """
    if not _VERSION.match(version):
        raise ValueError(f"version must be YYYY-MM, got {version!r}")
    missing = [f for f in FILES if f not in payloads]
    if missing:
        raise ValueError(f"missing payloads: {', '.join(missing)}")
    folder = versions_dir(site_dir) / version
    if folder.exists():
        raise FileExistsError(f"version {version} already exists: {folder}")

    manifest = dict(payloads["manifest"])
    manifest["version"] = version
    manifest["versions"] = sorted({*existing(site_dir), version}, reverse=True)
    manifest["preliminary_months"] = list(payloads["loans"].get("months", [])[-2:])
    out = {**payloads, "manifest": manifest}
    for stem in FILES:
        found = _banned(out[stem])
        if found:
            raise ValueError(f"identifying key in {stem}.json: {found}")

    # Write into a temporary folder, then rename, so a failed run leaves no
    # half-written version behind.
    tmp = folder.with_name(f".{version}.tmp")
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    for stem in FILES:
        text = json.dumps(out[stem], separators=(",", ":"), ensure_ascii=False)
        (tmp / f"{stem}.json").write_text(text + "\n", encoding="utf-8")
    os.replace(tmp, folder)
    write_pointer(site_dir)
    return folder


def write_pointer(site_dir: Path) -> Path:
    """Rewrite site/data/latest.json, the one file a refresh edits in place.

    Frozen manifests cannot name versions written after them, so the site
    reads this file to find the newest version and the full list.
    """
    versions = existing(site_dir)
    path = Path(site_dir) / "data" / "latest.json"
    payload = {"version": versions[0] if versions else None, "versions": versions}
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return path


def _load(folder: Path, stem: str) -> dict:
    return json.loads((folder / f"{stem}.json").read_text(encoding="utf-8"))


def _loan_count(loans: dict) -> int:
    months = loans.get("types", {}).get("all", {})
    return sum((cell.get("month") or {}).get("n") or 0 for cell in months.values())


def last_date(series: dict) -> str | None:
    """Last date that carries a value; trailing no-value days do not count."""
    pairs = zip(reversed(series.get("dates") or []), reversed(series.get("values") or []))
    return next((d for d, v in pairs if v is not None), None)


def _latest_dates(folder: Path) -> dict[str, str | None]:
    out = {}
    for stem in SERIES_FILES:
        for key, series in _load(folder, stem).items():
            out[key] = last_date(series)
    changes = _load(folder, "target").get("changes") or []
    out["target"] = changes[-1]["date"] if changes else None
    return out


def diff(old: Path | None, new: Path) -> str:
    """Plain-text summary of what changed from `old` to `new`."""
    new_loans = _loan_count(_load(new, "loans"))
    new_rows = _load(new, "expenses").get("rows") or 0
    new_dates = _latest_dates(new)
    lines = [f"Version {new.name}"]
    if old is None:
        lines.append("First version.")
        lines.append(f"Loans: {new_loans}")
        lines.append(f"Expense rows: {new_rows}")
        lines += [f"{k}: through {v}" for k, v in sorted(new_dates.items())]
        return "\n".join(lines)
    old_loans = _loan_count(_load(old, "loans"))
    old_rows = _load(old, "expenses").get("rows") or 0
    old_dates = _latest_dates(old)
    lines.append(f"Compared with {old.name}.")
    lines.append(f"Loans: {new_loans} ({new_loans - old_loans} new)")
    lines.append(f"Expense rows: {new_rows} ({new_rows - old_rows} new)")
    for key, date in sorted(new_dates.items()):
        was = old_dates.get(key)
        lines.append(f"{key}: through {date}" + ("" if was == date else f" (was {was})"))
    return "\n".join(lines)
