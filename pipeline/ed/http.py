"""Polite cached HTTP fetch.

Every request sends config.USER_AGENT. Calls to the same host are spaced at
least `min_interval` seconds apart. 429, 5xx, network errors and timeouts
are retried with exponential backoff. A given cache_key is gzip-cached under CACHE_DIR/raw.
"""

from __future__ import annotations

import gzip
import os
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

from ed import config

RETRIES = 3
BACKOFF_BASE = 1.0  # seconds; attempt n waits BACKOFF_BASE * 2**n
TIMEOUT = 60  # seconds per request

_last_done: dict[str, float] = {}


def _cache_path(cache_key: str) -> Path:
    return config.CACHE_DIR / "raw" / cache_key


def _read_cache(cache_key: str, max_age_days: float | None) -> bytes | None:
    path = _cache_path(cache_key)
    if not path.is_file():
        return None
    if max_age_days is not None:
        age_days = (time.time() - path.stat().st_mtime) / 86_400
        if age_days > max_age_days:
            return None
    try:
        return gzip.decompress(path.read_bytes())
    except (gzip.BadGzipFile, EOFError, OSError, zlib.error):
        return None  # corrupt or truncated: treat as a miss and refetch


def _write_cache(cache_key: str, body: bytes) -> None:
    path = _cache_path(cache_key)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(gzip.compress(body))
    os.replace(tmp, path)


def _wait_for_host(host: str, min_interval: float) -> None:
    last = _last_done.get(host)
    if last is not None:
        remaining = last + min_interval - time.monotonic()
        if remaining > 0:
            time.sleep(remaining)


def fetch(
    url: str,
    cache_key: str | None = None,
    max_age_days: float | None = None,
    min_interval: float = 0.2,
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> bytes:
    """Return the body at `url`, using the cache when a fresh copy exists.

    Passing `data` makes the request a POST. `headers` are added to the
    request; the User-Agent from config always wins.
    """
    if cache_key is not None:
        cached = _read_cache(cache_key, max_age_days)
        if cached is not None:
            return cached

    host = urllib.parse.urlsplit(url).netloc
    request = urllib.request.Request(
        url,
        data=data,
        headers={**(headers or {}), "User-Agent": config.USER_AGENT},
    )

    attempt = 0
    while True:
        _wait_for_host(host, min_interval)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                body = response.read()
            _last_done[host] = time.monotonic()
            break
        except urllib.error.HTTPError as err:
            _last_done[host] = time.monotonic()
            err.close()
            retryable = err.code == 429 or 500 <= err.code < 600
            if not retryable or attempt >= RETRIES:
                raise
        except (urllib.error.URLError, TimeoutError):
            _last_done[host] = time.monotonic()
            if attempt >= RETRIES:
                raise
        time.sleep(BACKOFF_BASE * 2**attempt)
        attempt += 1

    if cache_key is not None:
        _write_cache(cache_key, body)
    return body
