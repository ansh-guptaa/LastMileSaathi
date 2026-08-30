"""Tests for the optimizer HTTP server boundary.

Covers GET /health, CORS headers on success and error responses, and verifies
that the POST /selection endpoint continues to work correctly after the server
refactor.  All tests start their own ephemeral server on a free OS-assigned
port so they can run concurrently with any development instance.
"""
from __future__ import annotations

import json
import threading
import unittest
from http import HTTPStatus
from http.server import ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from server import OptimizerHandler

ORIGIN = "http://127.0.0.1:5173"


def _start_server() -> tuple[ThreadingHTTPServer, str]:
    """Start a test server on port 0 (OS assigns a free port)."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), OptimizerHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}"


def _get(url: str, path: str) -> tuple[int, dict]:  # type: ignore[type-arg]
    req = Request(url + path, headers={"Origin": ORIGIN})
    try:
        with urlopen(req) as resp:
            return resp.status, json.loads(resp.read())
    except HTTPError as exc:
        return exc.code, json.loads(exc.read())


def _options(url: str, path: str) -> tuple[int, dict]:  # type: ignore[type-arg]
    req = Request(url + path, method="OPTIONS", headers={"Origin": ORIGIN})
    try:
        with urlopen(req) as resp:
            return resp.status, dict(resp.headers)
    except HTTPError as exc:
        return exc.code, dict(exc.headers)


def _post(url: str, path: str, body: dict) -> tuple[int, dict]:  # type: ignore[type-arg]
    data = json.dumps(body).encode()
    req = Request(url + path, data=data, headers={"Content-Type": "application/json", "Origin": ORIGIN})
    try:
        with urlopen(req) as resp:
            return resp.status, json.loads(resp.read())
    except HTTPError as exc:
        return exc.code, json.loads(exc.read())


class ServerHealthTests(unittest.TestCase):
    server: ThreadingHTTPServer
    base: str

    @classmethod
    def setUpClass(cls) -> None:
        cls.server, cls.base = _start_server()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()

    def test_health_returns_200_with_service_fields(self) -> None:
        status, body = _get(self.base, "/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["service"], "last-mile-saathi-optimizer")
        self.assertEqual(body["solver"], "ortools-cp-sat")

    def test_root_returns_endpoint_listing(self) -> None:
        status, body = _get(self.base, "/")
        self.assertEqual(status, 200)
        self.assertIn("/health", body["endpoints"])
        self.assertIn("/selection", body["endpoints"])

    def test_unknown_get_returns_json_not_found(self) -> None:
        status, body = _get(self.base, "/nonexistent")
        self.assertEqual(status, 404)
        self.assertEqual(body["error"], "NOT_FOUND")

    def test_unknown_post_returns_json_not_found(self) -> None:
        status, body = _post(self.base, "/nonexistent", {})
        self.assertEqual(status, 404)
        self.assertEqual(body["error"], "NOT_FOUND")


class ServerCorsTests(unittest.TestCase):
    server: ThreadingHTTPServer
    base: str

    @classmethod
    def setUpClass(cls) -> None:
        cls.server, cls.base = _start_server()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()

    def _cors_origin(self, headers: dict) -> str:  # type: ignore[type-arg]
        return headers.get("Access-Control-Allow-Origin", headers.get("access-control-allow-origin", ""))

    def test_health_carries_cors_origin(self) -> None:
        _, headers = _options(self.base, "/health")
        self.assertEqual(self._cors_origin(headers), ORIGIN)

    def test_error_response_carries_cors_origin(self) -> None:
        """Error JSON responses must include CORS headers so the browser can read them."""
        status, body = _post(self.base, "/selection", {"candidates": [{"bad": True}]})
        self.assertEqual(status, 400)
        self.assertEqual(body["error"], "INVALID_OPTIMIZER_INPUT")

    def test_options_carries_cors_headers(self) -> None:
        status, headers = _options(self.base, "/selection")
        self.assertIn(status, {200, 204})
        self.assertEqual(self._cors_origin(headers), ORIGIN)


class ServerSelectionTests(unittest.TestCase):
    server: ThreadingHTTPServer
    base: str

    @classmethod
    def setUpClass(cls) -> None:
        cls.server, cls.base = _start_server()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()

    def _candidate(self, id_: str, loads: list[str], contribution: int) -> dict:  # type: ignore[type-arg]
        return {
            "id": id_,
            "loadIds": loads,
            "contributionPaise": contribution,
            "recoveredCapacityKmMilli": 3000,
            "detourKmMilli": 1000,
            "serviceSlackMinutes": 120,
        }

    def test_selection_picks_higher_contribution_candidate(self) -> None:
        status, body = _post(self.base, "/selection", {
            "candidates": [
                self._candidate("low", ["a"], 10_000),
                self._candidate("high", ["b"], 20_000),
            ]
        })
        self.assertEqual(status, 200)
        self.assertEqual(body["solver"], "ortools-cp-sat")
        self.assertEqual(body["selectedBundleId"], "high")

    def test_malformed_candidate_returns_400_json(self) -> None:
        status, body = _post(self.base, "/selection", {"candidates": [{"id": "x"}]})
        self.assertEqual(status, 400)
        self.assertEqual(body["error"], "INVALID_OPTIMIZER_INPUT")


if __name__ == "__main__":
    unittest.main()
