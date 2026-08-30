"""Small local HTTP boundary for deterministic LastMileSaathi optimization.

It accepts only pre-validated route candidates from the project domain service,
uses OR-Tools CP-SAT for authoritative selection, and returns a bundle id. No
credentials, database, cloud service, or automatic trip acceptance is involved.
"""
from __future__ import annotations

import json
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from selection_solver import CandidateBundle, select_fleet_plan, select_non_overlapping

_SERVICE_META = {
    "status": "ok",
    "service": "last-mile-saathi-optimizer",
    "solver": "ortools-cp-sat",
}


def candidate_from(payload: dict[str, object]) -> CandidateBundle:
    return CandidateBundle(
        id=str(payload["id"]),
        load_ids=tuple(str(value) for value in payload["loadIds"]),
        contribution_paise=int(payload["contributionPaise"]),
        recovered_capacity_km_milli=int(payload["recoveredCapacityKmMilli"]),
        detour_km_milli=int(payload["detourKmMilli"]),
        service_slack_minutes=int(payload["serviceSlackMinutes"]),
        vehicle_id=str(payload.get("vehicleId", "")),
        priority_score=int(payload.get("priorityScore", 0)),
    )


class OptimizerHandler(BaseHTTPRequestHandler):
    def allowed_origin(self) -> str:
        origin = self.headers.get("Origin", "")
        return origin if origin in {"http://127.0.0.1:5173", "http://localhost:5173"} else "http://127.0.0.1:5173"

    def _cors_headers(self) -> list[tuple[str, str]]:
        return [
            ("Access-Control-Allow-Origin", self.allowed_origin()),
            ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
            ("Access-Control-Allow-Headers", "content-type"),
        ]

    def send_json_headers(self, status: HTTPStatus, length: int) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        for name, value in self._cors_headers():
            self.send_header(name, value)
        self.send_header("Content-Length", str(length))
        self.end_headers()

    def send_error_json(self, status: HTTPStatus, error_code: str, detail: str = "") -> None:
        """Send a JSON error response with consistent CORS headers."""
        payload: dict[str, str] = {"error": error_code}
        if detail:
            payload["detail"] = detail
        encoded = json.dumps(payload).encode()
        self.send_json_headers(status, len(encoded))
        self.wfile.write(encoded)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        for name, value in self._cors_headers():
            self.send_header(name, value)
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            encoded = json.dumps(_SERVICE_META).encode()
            self.send_json_headers(HTTPStatus.OK, len(encoded))
            self.wfile.write(encoded)
        elif self.path == "/":
            meta = {"service": "last-mile-saathi-optimizer", "endpoints": ["/health", "/selection", "/fleet-selection"]}
            encoded = json.dumps(meta).encode()
            self.send_json_headers(HTTPStatus.OK, len(encoded))
            self.wfile.write(encoded)
        else:
            self.send_error_json(HTTPStatus.NOT_FOUND, "NOT_FOUND")

    def do_POST(self) -> None:  # noqa: N802
        if self.path not in {"/selection", "/fleet-selection"}:
            self.send_error_json(HTTPStatus.NOT_FOUND, "NOT_FOUND")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length))
            candidates = tuple(candidate_from(value) for value in payload.get("candidates", []))
            if self.path == "/fleet-selection":
                selected, status = select_fleet_plan(candidates)
                response = {"selectedBundleIds": selected, "solver": "ortools-cp-sat", "candidateCount": len(candidates), "status": status}
            else:
                selected = select_non_overlapping(candidates)
                response = {"selectedBundleId": selected[0] if selected else None, "solver": "ortools-cp-sat", "candidateCount": len(candidates)}
            encoded = json.dumps(response).encode()
            self.send_json_headers(HTTPStatus.OK, len(encoded))
            self.wfile.write(encoded)
        except (KeyError, TypeError, ValueError, json.JSONDecodeError) as error:
            self.send_error_json(HTTPStatus.BAD_REQUEST, "INVALID_OPTIMIZER_INPUT", str(error))

    def log_message(self, *_: object) -> None:
        return


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8787), OptimizerHandler).serve_forever()
