import gzip
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import urllib.error
import zlib

import pytest

from ed import config, http

UA = "CRE-data-research-script research@example.org"


class _State:
    def __init__(self):
        self.user_agents = []
        self.arrivals = []
        self.flaky_failures_left = 0
        self.posts = []


def _make_server(state):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            state.user_agents.append(self.headers.get("User-Agent"))
            state.arrivals.append(time.monotonic())
            if self.path == "/missing":
                self.send_response(404)
                self.end_headers()
                return
            if self.path == "/flaky" and state.flaky_failures_left > 0:
                state.flaky_failures_left -= 1
                self.send_response(503)
                self.end_headers()
                return
            body = b"hello filing"
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            state.user_agents.append(self.headers.get("User-Agent"))
            length = int(self.headers.get("Content-Length", 0))
            state.posts.append(
                (self.headers.get("Content-Type"), self.rfile.read(length))
            )
            body = b"posted"
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


@pytest.fixture
def server_state(tmp_path, monkeypatch):
    state = _State()
    server = _make_server(state)
    monkeypatch.setattr(config, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(http, "BACKOFF_BASE", 0.01)
    base = f"http://127.0.0.1:{server.server_address[1]}"
    state.base = base
    yield state
    server.shutdown()
    server.server_close()


def test_sends_user_agent(server_state):
    assert config.USER_AGENT == UA
    http.fetch(server_state.base + "/ok")
    assert server_state.user_agents == [UA]


def test_cache_hit_skips_network(server_state):
    url = server_state.base + "/ok"
    first = http.fetch(url, cache_key="sample/ok.txt")
    second = http.fetch(url, cache_key="sample/ok.txt")
    assert first == second == b"hello filing"
    assert len(server_state.user_agents) == 1
    cached = config.CACHE_DIR / "raw" / "sample" / "ok.txt"
    assert gzip.decompress(cached.read_bytes()) == b"hello filing"


def test_retries_then_succeeds_on_503(server_state):
    server_state.flaky_failures_left = 2
    body = http.fetch(server_state.base + "/flaky")
    assert body == b"hello filing"
    assert len(server_state.user_agents) == 3


def test_min_interval_spacing(server_state):
    http.fetch(server_state.base + "/ok", min_interval=0.2)
    http.fetch(server_state.base + "/ok", min_interval=0.2)
    gap = server_state.arrivals[1] - server_state.arrivals[0]
    assert gap >= 0.2


def test_type_map_other_codes():
    assert config.TYPE_MAP["ZZ"] == "other"
    assert config.TYPE_MAP["98"] == "other"
    assert "" not in config.TYPE_MAP


def test_404_not_retried(server_state):
    with pytest.raises(urllib.error.HTTPError) as info:
        http.fetch(server_state.base + "/missing")
    assert info.value.code == 404
    assert len(server_state.user_agents) == 1


def test_retry_exhaustion(server_state):
    server_state.flaky_failures_left = 1000
    with pytest.raises(urllib.error.HTTPError) as info:
        http.fetch(server_state.base + "/flaky")
    assert info.value.code == 503
    assert len(server_state.user_agents) == 4


def test_corrupt_cache_refetches(server_state):
    url = server_state.base + "/ok"
    damaged = bytearray(gzip.compress(b"x" * 1000))  # valid header
    damaged[10] ^= 0x01  # first deflate byte: damages the stream itself
    with pytest.raises(zlib.error):
        gzip.decompress(bytes(damaged))  # precondition: zlib.error, not CRC
    payloads = [
        b"not gzip at all",
        gzip.compress(b"hello filing")[:-6],  # truncated gzip
        bytes(damaged),
    ]
    for payload in payloads:
        cached = config.CACHE_DIR / "raw" / "sample" / "corrupt.txt"
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(payload)
        before = len(server_state.user_agents)
        assert http.fetch(url, cache_key="sample/corrupt.txt") == b"hello filing"
        assert len(server_state.user_agents) == before + 1


def test_post_sends_body_and_headers(server_state):
    body = http.fetch(
        server_state.base + "/post",
        data=b'{"a": 1}',
        headers={"Content-Type": "application/json"},
    )
    assert body == b"posted"
    assert server_state.posts == [("application/json", b'{"a": 1}')]
    assert server_state.user_agents == [UA]
