#!/usr/bin/env python3
"""D?ch v? Google Flights c?c b?, d?ng chung logic v?i backend cloud."""
from __future__ import annotations
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cloud"))
from ghim_flights_core import (
    VERSION, FLI_AVAILABLE, FLI_VERSION, FAST_FLIGHTS_VERSION,
    _validate_search, _validate_dates, _fetch_google_flights, _fetch_google_dates,
)
HOST = "127.0.0.1"
PORT = int(os.environ.get("LIVE_PORT") or os.environ.get("LIVE_FLIGHTS_PORT") or "5175")

class LiveFlightsHandler(BaseHTTPRequestHandler):
    server_version = f"ghim-live-flights/{VERSION}"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        msg = format % args
        sys.stdout.write(f"[live-flights] {msg}\n")
        sys.stdout.flush()

    def _send_json(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        route = parsed.path.rstrip("/") or "/"

        if route == "/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "version": VERSION,
                    "engine": "fli" if FLI_AVAILABLE else "fast-flights",
                    "fli": FLI_VERSION or None,
                    "fast_flights": FAST_FLIGHTS_VERSION or None,
                },
            )
            return

        if route == "/search":
            qs = parse_qs(parsed.query, keep_blank_values=True)
            try:
                trip, legs, direct = _validate_search(qs)
            except ValueError as exc:
                self._send_json(400, {"error": "bad_request", "message": str(exc)})
                return

            try:
                data = _fetch_google_flights(trip, legs, direct)
            except TimeoutError as exc:
                self._send_json(504, {"error": "upstream", "message": str(exc)})
                return
            except Exception as exc:
                self._send_json(502, {"error": "upstream", "message": str(exc)})
                return

            self._send_json(200, data)
            return

        if route == "/dates":
            qs = parse_qs(parsed.query, keep_blank_values=True)
            try:
                origin, dest, from_str, to_str, is_round, duration, stops_norm = _validate_dates(qs)
            except ValueError as exc:
                self._send_json(400, {"error": "bad_request", "message": str(exc)})
                return

            try:
                data = _fetch_google_dates(
                    origin, dest, from_str, to_str, is_round, duration, stops_norm
                )
            except TimeoutError as exc:
                self._send_json(504, {"error": "upstream", "message": str(exc)})
                return
            except Exception as exc:
                self._send_json(502, {"error": "upstream", "message": str(exc)})
                return

            self._send_json(200, data)
            return

        self._send_json(404, {"error": "bad_request", "message": "Không tìm thấy đường dẫn."})


def main() -> None:
    try:
        server = ThreadingHTTPServer((HOST, PORT), LiveFlightsHandler)
    except OSError as exc:
        sys.stderr.write(f"[live-flights] Không mở được cổng {HOST}:{PORT}: {exc}\n")
        sys.stderr.flush()
        sys.exit(1)
    engine_info = f"fli {FLI_VERSION}" if FLI_AVAILABLE else f"fast-flights {FAST_FLIGHTS_VERSION}"
    sys.stdout.write(f"[live-flights] chạy tại http://{HOST}:{PORT} ({engine_info})\n")
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
