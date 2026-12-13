"""SQLite cache of parsed filing rows, kept under CACHE_DIR (never the repo).

Rows are stored as JSON next to the trust CIK and filing date. Iterating
yields each row with `trust` and `filed` (ISO date) added.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Iterator

from ed import config

_SCHEMA = """
CREATE TABLE IF NOT EXISTS filings (
    accession TEXT PRIMARY KEY, trust TEXT NOT NULL, filed TEXT NOT NULL,
    form TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS loans (
    accession TEXT NOT NULL, trust TEXT NOT NULL, filed TEXT NOT NULL,
    row TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS props (
    accession TEXT NOT NULL, trust TEXT NOT NULL, filed TEXT NOT NULL,
    row TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS loans_accession ON loans (accession);
CREATE INDEX IF NOT EXISTS props_accession ON props (accession);
"""


class Store:
    def __init__(self, path: Path | str | None = None) -> None:
        path = Path(path) if path is not None else config.CACHE_DIR / "parsed.sqlite"
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path)
        self._db.executescript(_SCHEMA)

    def close(self) -> None:
        self._db.close()

    def has(self, accession: str) -> bool:
        cur = self._db.execute("SELECT 1 FROM filings WHERE accession = ?", (accession,))
        return cur.fetchone() is not None

    def add_filing(self, filing, loans: list[dict], props: list[dict]) -> None:
        """Store one filing's rows. Adding the same accession again replaces it."""
        acc, trust, filed = filing.accession, filing.cik, filing.filed.isoformat()
        with self._db:
            for table in ("loans", "props"):
                self._db.execute(f"DELETE FROM {table} WHERE accession = ?", (acc,))
            self._db.execute(
                "INSERT OR REPLACE INTO filings VALUES (?, ?, ?, ?)",
                (acc, trust, filed, filing.form),
            )
            for table, rows in (("loans", loans), ("props", props)):
                self._db.executemany(
                    f"INSERT INTO {table} VALUES (?, ?, ?, ?)",
                    ((acc, trust, filed, json.dumps(r, sort_keys=True)) for r in rows),
                )

    def _iter(self, table: str) -> Iterator[dict]:
        cur = self._db.execute(
            f"SELECT trust, filed, row FROM {table} ORDER BY filed, accession, rowid"
        )
        for trust, filed, row in cur:
            yield {**json.loads(row), "trust": trust, "filed": filed}

    def iter_loans(self) -> Iterator[dict]:
        return self._iter("loans")

    def iter_properties(self) -> Iterator[dict]:
        return self._iter("props")
