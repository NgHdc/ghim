"""Public read-only API for the Firebase front end."""
from __future__ import annotations

import asyncio
import datetime as dt
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from collections import defaultdict, deque
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from starlette.middleware.cors import CORSMiddleware

import ghim_flights_core as flights
try:
    from .agent_queue import QueueError, default_queue
except ImportError:  # Vercel and uvicorn import app.py as a top-level module.
    from agent_queue import QueueError, default_queue

flights.CACHE_TTL_SEC = 3600
flights.DATES_CACHE_TTL_SEC = 21600
flights.UPSTREAM_TIMEOUT_SEC = 25
flights.DATES_UPSTREAM_TIMEOUT_SEC = 25
flights.MAX_LEGS = 3
flights.MIN_GAP_SEC = 0

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https://ghim-travel\.(?:web\.app|firebaseapp\.com)|http://(?:localhost|127\.0\.0\.1)(?::\d+)?",
    allow_methods=["GET", "HEAD", "OPTIONS", "POST"],
    allow_headers=["Accept", "Content-Type"],
)

_hits: dict[str, deque[float]] = defaultdict(deque)
_hits_lock = threading.Lock()
_cache: dict[str, tuple[float, Any]] = {}
_cache_lock = threading.Lock()
IATA = re.compile(r"^[A-Z]{3}$")
MONTH = re.compile(r"^\d{4}-(?:0[1-9]|1[0-2])$")
agent_queue = default_queue()


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": code, "message": message}, status_code=status)


def _limited(ip: str) -> bool:
    now = time.monotonic()
    with _hits_lock:
        q = _hits[ip]
        while q and q[0] < now - 600:
            q.popleft()
        if len(q) >= 20:
            return True
        q.append(now)
        return False


def _cached(key: str) -> Any | None:
    with _cache_lock:
        hit = _cache.get(key)
        return hit[1] if hit and hit[0] > time.monotonic() else None


def _store(key: str, value: Any, ttl: int) -> None:
    with _cache_lock:
        if len(_cache) > 300:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (time.monotonic() + ttl, value)


def _cache_response(data: dict[str, Any], ttl: int) -> JSONResponse:
    return JSONResponse(data, headers={"Cache-Control": f"public, s-maxage={ttl}, stale-while-revalidate=600"})


def _qs(request: Request) -> dict[str, list[str]]:
    return {key: request.query_params.getlist(key) for key in request.query_params}


def _agent_error(exc: QueueError) -> JSONResponse:
    return _error(exc.status, exc.code, str(exc))


def _worker_authorized(request: Request) -> bool:
    import hmac

    key = os.environ.get("AGENT_WORKER_KEY", "")
    header = request.headers.get("authorization", "")
    return bool(key) and header.startswith("Bearer ") and hmac.compare_digest(header[7:], key)


@app.post("/api/agent/request")
async def agent_request(request: Request) -> JSONResponse:
    try:
        body = await request.json()
        return JSONResponse(await asyncio.to_thread(agent_queue.request, body))
    except (ValueError, TypeError) as exc:
        return _agent_error(exc) if isinstance(exc, QueueError) else _error(400, "bad_request", "Invalid JSON.")


@app.get("/api/agent/status")
async def agent_status(request: Request) -> JSONResponse:
    try:
        return JSONResponse(await asyncio.to_thread(agent_queue.status, request.query_params.get("id", "")))
    except QueueError as exc:
        return _agent_error(exc)


@app.get("/api/agent/next")
async def agent_next(request: Request) -> JSONResponse:
    if not _worker_authorized(request):
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    job = await asyncio.to_thread(agent_queue.next)
    return JSONResponse(job) if job is not None else Response(status_code=204)


@app.post("/api/agent/result")
async def agent_result(request: Request) -> JSONResponse:
    if not _worker_authorized(request):
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    try:
        body = await request.json()
        return JSONResponse(await asyncio.to_thread(agent_queue.result, body))
    except (ValueError, TypeError) as exc:
        return _agent_error(exc) if isinstance(exc, QueueError) else _error(400, "bad_request", "Invalid JSON.")


@app.get("/api/agent/health")
async def agent_health() -> JSONResponse:
    return JSONResponse(await asyncio.to_thread(agent_queue.health))


@app.get("/api/flights/status")
def status() -> dict[str, Any]:
    return {"ok": True, "token": bool(os.environ.get("TRAVELPAYOUTS_TOKEN")), "mode": "cloud", "live": True}


@app.get("/api/live/status")
def live_status() -> dict[str, Any]:
    return {"enabled": True, "available": bool(flights.FLI_AVAILABLE or flights.FAST_FLIGHTS_AVAILABLE), "engine": "fli"}


@app.get("/api/live/search")
async def search(request: Request) -> JSONResponse:
    try:
        trip, legs, direct = flights._validate_search(_qs(request))
    except ValueError as exc:
        return _error(400, "bad_request", str(exc))
    if _limited(request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown").split(",")[0].strip()):
        return _error(429, "rate_limit", "Bạn đã tìm quá nhiều lần. Vui lòng thử lại sau ít phút.")
    try:
        data = await asyncio.to_thread(flights._fetch_google_flights, trip, legs, direct)
        return _cache_response(data, 3600)
    except TimeoutError:
        return _error(504, "timeout", "Google Flights phản hồi quá lâu. Vui lòng thử lại sau.")
    except Exception:
        return _error(502, "upstream", "Chưa lấy được giá từ Google Flights lúc này.")


@app.get("/api/live/dates")
async def dates(request: Request) -> JSONResponse:
    try:
        args = flights._validate_dates(_qs(request))
    except ValueError as exc:
        return _error(400, "bad_request", str(exc))
    if _limited(request.headers.get("x-forwarded-for", request.client.host if request.client else "unknown").split(",")[0].strip()):
        return _error(429, "rate_limit", "Bạn đã tìm quá nhiều lần. Vui lòng thử lại sau ít phút.")
    try:
        data = await asyncio.to_thread(flights._fetch_google_dates, *args)
        return _cache_response(data, 21600)
    except TimeoutError:
        return _error(504, "timeout", "Lịch giá phản hồi quá lâu. Vui lòng thử lại sau.")
    except Exception:
        return _error(502, "upstream", "Chưa lấy được lịch giá lúc này.")


def _date_or_month(raw: str) -> str:
    if MONTH.fullmatch(raw):
        first = dt.date.fromisoformat(raw + "-01")
        last = first.replace(day=28) + dt.timedelta(days=4)
        last = last.replace(day=1) - dt.timedelta(days=1)
    else:
        first = flights._parse_date(raw)
        last = first
    today = dt.date.today()
    if first is None or last < today or first > today + dt.timedelta(days=330):
        raise ValueError("Ngày phải hợp lệ và trong 330 ngày tới.")
    return raw


def _route(request: Request) -> tuple[str, str]:
    origin = request.query_params.get("origin", "")
    dest = request.query_params.get("destination", "")
    if not IATA.fullmatch(origin) or not IATA.fullmatch(dest) or origin == dest:
        raise ValueError("origin và destination phải là mã IATA khác nhau.")
    return origin, dest


def _normalize(item: dict[str, Any], origin: str, dest: str, depart: str, ret: str = "") -> dict[str, Any]:
    def num(key: str, alternate: str = "") -> int | float | None:
        value = item.get(key, item.get(alternate)) if alternate else item.get(key)
        try:
            return float(value) if value not in (None, "") else None
        except (TypeError, ValueError):
            return None
    dep = str(item.get("departure_at") or "")
    back = str(item.get("return_at") or "")
    link = str(item.get("link") or "")
    if not link:
        d = dep[:10] or depart
        r = back[:10] or ret
        link = f"/search/{origin}{d[8:10]}{d[5:7]}{dest}{r[8:10] + r[5:7] if r else ''}1"
    return {
        "price": num("price", "value"), "currency": "vnd", "airline": str(item.get("airline") or ""),
        "flight_number": str(item.get("flight_number") or ""), "departure_at": dep, "return_at": back,
        "transfers": num("transfers", "number_of_changes"), "return_transfers": num("return_transfers"),
        "duration": num("duration"), "duration_to": num("duration_to"), "duration_back": num("duration_back"),
        "origin_airport": str(item.get("origin_airport") or item.get("origin") or origin),
        "destination_airport": str(item.get("destination_airport") or item.get("destination") or dest),
        "link": "https://www.aviasales.com" + (link if link.startswith("/") else "/" + link),
    }


def _tp(path: str, params: dict[str, Any]) -> dict[str, Any]:
    url = "https://api.travelpayouts.com" + path + "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    req = urllib.request.Request(url, headers={"X-Access-Token": os.environ["TRAVELPAYOUTS_TOKEN"], "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as res:
        import json
        body = json.load(res)
    if not isinstance(body, dict) or body.get("success") is False:
        raise ValueError("Travelpayouts trả dữ liệu không hợp lệ.")
    return body


@app.get("/api/flights/dates")
async def av_dates(request: Request) -> JSONResponse:
    if not os.environ.get("TRAVELPAYOUTS_TOKEN"):
        return _error(503, "no_token", "Chưa có token Aviasales trên máy chủ.")
    try:
        origin, dest = _route(request)
        depart = _date_or_month(request.query_params.get("depart", ""))
        ret = request.query_params.get("return", "")
        if ret:
            ret = _date_or_month(ret)
            if ret < depart:
                raise ValueError("Ngày về phải sau ngày đi.")
        direct = request.query_params.get("direct", "false").lower() in ("1", "true")
        oneway = request.query_params.get("oneway", "false").lower() in ("1", "true") or not ret
    except ValueError as exc:
        return _error(400, "bad_request", str(exc))
    key = str(("avdates", origin, dest, depart, ret, direct, oneway))
    hit = _cached(key)
    if hit is not None:
        return _cache_response({**hit, "cached": True}, 3600)
    try:
        body = await asyncio.to_thread(_tp, "/aviasales/v3/prices_for_dates", {
            "origin": origin, "destination": dest, "departure_at": depart, "return_at": "" if oneway else ret,
            "one_way": str(oneway).lower(), "direct": str(direct).lower(), "sorting": "price", "unique": "false",
            "limit": 30, "page": 1, "currency": "vnd"})
        data = [_normalize(t, origin, dest, depart, ret) for t in body.get("data", []) if isinstance(t, dict)]
        data = sorted((t for t in data if t["price"] is not None), key=lambda t: t["price"])
        out = {"engine": "aviasales", "currency": "vnd", "origin": origin, "destination": dest, "depart": depart, "return": ret or None,
               "direct": direct, "oneway": oneway, "cached": False, "data": data}
        _store(key, out, 3600)
        return _cache_response(out, 3600)
    except Exception:
        return _error(502, "upstream", "Chưa lấy được giá Aviasales lúc này.")


@app.get("/api/flights/calendar")
async def av_calendar(request: Request) -> JSONResponse:
    if not os.environ.get("TRAVELPAYOUTS_TOKEN"):
        return _error(503, "no_token", "Chưa có token Aviasales trên máy chủ.")
    try:
        origin, dest = _route(request)
        month = request.query_params.get("month", "")
        if not MONTH.fullmatch(month):
            raise ValueError("month phải có dạng YYYY-MM.")
        _date_or_month(month)
        nights = int(request.query_params.get("nights", "0"))
        if not 0 <= nights <= 60:
            raise ValueError("nights phải từ 0 đến 60.")
        direct = request.query_params.get("direct", "false").lower() in ("1", "true")
    except ValueError as exc:
        return _error(400, "bad_request", str(exc))
    key = str(("avcal", origin, dest, month, nights, direct))
    hit = _cached(key)
    if hit is not None:
        return _cache_response({**hit, "cached": True}, 3600)
    base = {"origin": origin, "destination": dest, "departure_at": month, "group_by": "departure_at",
            "direct": str(direct).lower(), "currency": "vnd"}
    try:
        source = "grouped_prices"
        exact = False
        try:
            body = await asyncio.to_thread(_tp, "/aviasales/v3/grouped_prices", {**base, "trip_duration": nights or None})
            entries = body.get("data") or {}
            if nights and not entries:
                body = await asyncio.to_thread(_tp, "/aviasales/v3/grouped_prices", base)
                entries = body.get("data") or {}
            else:
                exact = bool(nights)
        except Exception:
            source = "v1_calendar"
            body = await asyncio.to_thread(_tp, "/v1/prices/calendar", {
                "origin": origin, "destination": dest, "depart_date": month,
                "calendar_type": "departure_date", "length": nights or None, "currency": "vnd"})
            entries = body.get("data") or {}
            exact = bool(nights)
        data = [{"date": key, **_normalize(t, origin, dest, key)} for key, t in entries.items() if isinstance(t, dict)]
        data = [t for t in data if t["price"] is not None and t["date"].startswith(month) and (not direct or t["transfers"] == 0)]
        out = {"engine": "aviasales", "currency": "vnd", "origin": origin, "destination": dest, "month": month,
               "direct": direct, "nights": nights or None, "cached": False, "source": source,
               "exact_length": exact, "data": data}
        _store(key, out, 3600)
        return _cache_response(out, 3600)
    except Exception:
        return _error(502, "upstream", "Chưa lấy được lịch Aviasales lúc này.")


@app.get("/api/places")
async def places(request: Request) -> JSONResponse:
    term = request.query_params.get("term", "").strip()
    if not 1 <= len(term) <= 40:
        return _error(400, "bad_request", "term cần 1–40 ký tự.")
    hit = _cached("places:" + term.lower())
    if hit is not None:
        return _cache_response(hit, 3600)
    try:
        query = urllib.parse.urlencode([("term", term), ("locale", "en"), ("types[]", "city"), ("types[]", "airport")])
        req = urllib.request.Request("https://autocomplete.travelpayouts.com/places2?" + query, headers={"Accept": "application/json"})
        def load() -> list[dict[str, Any]]:
            import json
            with urllib.request.urlopen(req, timeout=8) as res:
                return json.load(res)
        raw = await asyncio.to_thread(load)
        out = []
        seen = set()
        for item in raw:
            code = str(item.get("code") or "").upper()
            kind = "airport" if item.get("type") == "airport" else "city"
            if not IATA.fullmatch(code) or (kind, code) in seen:
                continue
            seen.add((kind, code))
            out.append({"code": code, "type": kind, "name": str(item.get("name") or ""),
                        "city_name": str(item.get("city_name") or item.get("name") or ""),
                        "country_name": str(item.get("country_name") or "")})
            if len(out) >= 8:
                break
        _store("places:" + term.lower(), out, 3600)
        return JSONResponse(out)
    except Exception:
        return _error(502, "upstream", "Chưa tải được gợi ý địa điểm.")
