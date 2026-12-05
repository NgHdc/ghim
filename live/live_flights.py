#!/usr/bin/env python3
"""
ghim. — dịch vụ HTTP cục bộ lấy giá vé trực tiếp từ Google Flights.

Nguồn chính: `fli` (gói PyPI `flights`, gọi trực tiếp API nội bộ của Google Flights).
Nguồn dự phòng: `fast-flights` (đọc HTML trang Google Flights khi `fli` gặp lỗi).

CẢNH BÁO:
  Đây là cách tích hợp KHÔNG CHÍNH THỨC. Dịch vụ có thể ngừng hoạt động bất cứ lúc nào
  khi Google thay đổi giao thức hoặc giới hạn truy cập. Chỉ sử dụng cho mục đích cá nhân,
  lưu lượng nhỏ.

Chạy cục bộ, mặc định nghe trên 127.0.0.1:5175 (đổi bằng LIVE_PORT hoặc LIVE_FLIGHTS_PORT):
  live/.venv/Scripts/python live/live_flights.py
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, quote_plus, urlencode, urlparse

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

try:
    import fli
    from fli.core import (
        build_date_search_segments,
        build_flight_segments,
        build_multi_city_segments,
        google_flights_url,
        resolve_airport,
    )
    from fli.models import (
        DateSearchFilters,
        FlightSearchFilters,
        MaxStops,
        PassengerInfo,
        SeatType,
        SortBy,
        TripType,
        display_name,
    )
    from fli.search import SearchDates, SearchFlights

    FLI_AVAILABLE = True
    FLI_VERSION = getattr(fli, "__version__", "0.11.1")
except Exception as _fli_err:  # pragma: no cover
    FLI_AVAILABLE = False
    FLI_VERSION = ""
    sys.stderr.write(f"[live-flights] Không nạp được fli, sẽ dùng fast-flights dự phòng: {_fli_err}\n")
    sys.stderr.flush()

try:
    import fast_flights
    from fast_flights import FlightQuery, FlightsNotFound, Passengers, create_query, get_flights

    FAST_FLIGHTS_AVAILABLE = True
    FAST_FLIGHTS_VERSION = getattr(fast_flights, "__version__", "3.1.0")
except Exception:  # pragma: no cover
    FAST_FLIGHTS_AVAILABLE = False
    FAST_FLIGHTS_VERSION = ""

HOST = "127.0.0.1"
PORT = int(os.environ.get("LIVE_PORT") or os.environ.get("LIVE_FLIGHTS_PORT") or "5175")
USD_VND = float(os.environ.get("USD_VND") or "25500")
VERSION = "2.0.0"

CACHE_TTL_SEC = 30 * 60
DATES_CACHE_TTL_SEC = 6 * 60 * 60
CACHE_MAX = 300
MIN_GAP_SEC = 3.0
UPSTREAM_TIMEOUT_SEC = 45.0
DATES_UPSTREAM_TIMEOUT_SEC = 55.0
MAX_LEGS = 5
DATES_MAX_RANGE_DAYS = 62

IATA_RE = re.compile(r"^[A-Z]{3}$")
LEG_RE = re.compile(r"^([A-Z]{3})-([A-Z]{3})-(\d{4}-\d{2}-\d{2})$")
VALID_TRIPS = {"one-way", "round-trip", "multi-city"}

_cache_lock = threading.Lock()
_cache: dict[str, tuple[float, dict[str, Any]]] = {}

_upstream_lock = threading.Lock()
_last_upstream_at = 0.0


def _cache_get(key: str) -> dict[str, Any] | None:
    now = time.monotonic()
    with _cache_lock:
        hit = _cache.get(key)
        if not hit:
            return None
        exp, val = hit
        if exp < now:
            _cache.pop(key, None)
            return None
        return val


def _cache_set(key: str, val: dict[str, Any], ttl: float = CACHE_TTL_SEC) -> None:
    exp = time.monotonic() + ttl
    with _cache_lock:
        if len(_cache) >= CACHE_MAX:
            oldest = next(iter(_cache))
            _cache.pop(oldest, None)
        _cache[key] = (exp, val)


def _wait_upstream_gap() -> None:
    global _last_upstream_at
    elapsed = time.monotonic() - _last_upstream_at
    if _last_upstream_at > 0 and elapsed < MIN_GAP_SEC:
        time.sleep(MIN_GAP_SEC - elapsed)


def _mark_upstream_done() -> None:
    global _last_upstream_at
    _last_upstream_at = time.monotonic()


def _parse_date(raw: str) -> dt.date | None:
    try:
        return dt.date.fromisoformat(raw)
    except ValueError:
        return None


def _to_vnd(price: float, currency: str | None) -> tuple[int, bool]:
    curr = (currency or "VND").upper()
    if curr == "USD":
        return int(round(price * USD_VND)), True
    return int(round(price)), False


def _validate_search(qs: dict[str, list[str]]) -> tuple[str, list[tuple[str, str, str]], bool]:
    trip = (qs.get("trip", [""])[0] or "").strip()
    if trip not in VALID_TRIPS:
        raise ValueError("Tham số trip phải là one-way, round-trip hoặc multi-city.")

    raw_legs = (qs.get("legs", [""])[0] or "").strip()
    if not raw_legs:
        raise ValueError("Thiếu tham số legs (dạng HAN-TPE-2027-02-24).")

    parts = [p.strip() for p in raw_legs.split(",") if p.strip()]
    if not parts or len(parts) > MAX_LEGS:
        raise ValueError(f"Số chặng phải từ 1 đến {MAX_LEGS}.")

    if trip == "one-way" and len(parts) != 1:
        raise ValueError("Chuyến một chiều (one-way) cần đúng 1 chặng.")
    if trip == "round-trip" and len(parts) != 2:
        raise ValueError("Chuyến khứ hồi (round-trip) cần đúng 2 chặng.")
    if trip == "multi-city" and len(parts) < 2:
        raise ValueError("Chuyến nhiều chặng (multi-city) cần ít nhất 2 chặng.")

    today = dt.date.today()
    legs: list[tuple[str, str, str]] = []
    prev_date: dt.date | None = None

    for idx, item in enumerate(parts, start=1):
        m = LEG_RE.match(item)
        if not m:
            raise ValueError(f"Chặng {idx} không đúng định dạng FROM-TO-YYYY-MM-DD (mã IATA 3 chữ in hoa).")
        origin, dest, date_str = m.group(1), m.group(2), m.group(3)
        if not IATA_RE.match(origin) or not IATA_RE.match(dest):
            raise ValueError(f"Chặng {idx}: mã sân bay phải gồm 3 chữ in hoa.")
        if origin == dest:
            raise ValueError(f"Chặng {idx}: điểm đi và điểm đến không được trùng nhau.")
        d = _parse_date(date_str)
        if d is None:
            raise ValueError(f"Chặng {idx}: ngày {date_str} không hợp lệ.")
        if d < today:
            raise ValueError(f"Chặng {idx}: ngày bay phải từ hôm nay ({today.isoformat()}) trở đi.")
        if prev_date is not None and d < prev_date:
            raise ValueError(f"Chặng {idx}: ngày bay phải cùng hoặc sau chặng {idx - 1}.")
        prev_date = d
        legs.append((origin, dest, date_str))

    direct_raw = (qs.get("direct", ["0"])[0] or "0").strip()
    if direct_raw not in ("0", "1"):
        raise ValueError("Tham số direct phải là 0 hoặc 1.")
    direct = direct_raw == "1"

    return trip, legs, direct


def _validate_dates(
    qs: dict[str, list[str]],
) -> tuple[str, str, str, str, bool, int | None, str]:
    origin = (qs.get("origin", [""])[0] or "").strip().upper()
    dest = (qs.get("destination", [""])[0] or "").strip().upper()
    if not IATA_RE.match(origin) or not IATA_RE.match(dest):
        raise ValueError("origin và destination phải là mã IATA 3 chữ in hoa (ví dụ HAN, TPE).")
    if origin == dest:
        raise ValueError("Điểm đi và điểm đến không được trùng nhau.")

    from_str = (qs.get("from", [""])[0] or "").strip()
    to_str = (qs.get("to", [""])[0] or "").strip()
    from_d = _parse_date(from_str)
    to_d = _parse_date(to_str)
    if from_d is None or to_d is None:
        raise ValueError("Tham số from và to phải có dạng YYYY-MM-DD hợp lệ.")
    if to_d < from_d:
        raise ValueError("Ngày to phải cùng hoặc sau ngày from.")

    today = dt.date.today()
    if to_d < today:
        raise ValueError(f"Khoảng ngày đã qua (ngày cuối phải từ {today.isoformat()} trở đi).")
    if from_d < today:
        from_d = today
        from_str = from_d.isoformat()

    span_days = (to_d - from_d).days + 1
    if span_days > DATES_MAX_RANGE_DAYS:
        raise ValueError(f"Khoảng ngày tối đa {DATES_MAX_RANGE_DAYS} ngày (hiện tại {span_days} ngày).")

    round_raw = (qs.get("round", ["0"])[0] or "0").strip().lower()
    if round_raw not in ("0", "1", "false", "true"):
        raise ValueError("Tham số round phải là 0 hoặc 1.")
    is_round = round_raw in ("1", "true")

    duration: int | None = None
    dur_raw = (qs.get("duration", [""])[0] or "").strip()
    if is_round:
        if not dur_raw:
            duration = 7
        else:
            try:
                duration = int(dur_raw)
            except ValueError as exc:
                raise ValueError("Tham số duration phải là số nguyên dương (1–60).") from exc
            if duration < 1 or duration > 60:
                raise ValueError("Tham số duration phải trong khoảng 1–60 ngày.")

    stops_raw = (qs.get("stops", [""])[0] or "").strip().upper()
    if stops_raw in ("", "ANY"):
        stops_norm = "ANY"
    elif stops_raw in ("0", "NON_STOP", "NONSTOP", "DIRECT"):
        stops_norm = "0"
    elif stops_raw in ("1", "ONE_STOP", "ONE_STOP_OR_FEWER"):
        stops_norm = "1"
    elif stops_raw in ("2", "2+", "TWO_OR_FEWER_STOPS"):
        stops_norm = "2"
    else:
        raise ValueError("Tham số stops không hợp lệ (chấp nhận ANY, 0, 1, 2).")

    return origin, dest, from_str, to_str, is_round, duration, stops_norm


def _parse_fli_stops(stops_norm: str) -> Any:
    if stops_norm == "0":
        return MaxStops.NON_STOP
    if stops_norm == "1":
        return MaxStops.ONE_STOP_OR_FEWER
    if stops_norm == "2":
        return MaxStops.TWO_OR_FEWER_STOPS
    return MaxStops.ANY


def _fmt_simple_dt(sdt: Any) -> str:
    if sdt is None:
        return ""
    d = getattr(sdt, "date", None)
    t = getattr(sdt, "time", None)
    if not d or len(d) < 3:
        return ""
    y, mo, da = int(d[0]), int(d[1]), int(d[2])
    h = int(t[0]) if t and len(t) >= 1 and t[0] is not None else 0
    mi = int(t[1]) if t and len(t) >= 2 and t[1] is not None else 0
    return f"{y:04d}-{mo:02d}-{da:02d}T{h:02d}:{mi:02d}"


def _calc_layover_min(arr_iso: str, dep_iso: str) -> int:
    if not arr_iso or not dep_iso:
        return 0
    try:
        t1 = dt.datetime.fromisoformat(arr_iso)
        t2 = dt.datetime.fromisoformat(dep_iso)
    except ValueError:
        return 0
    diff = int((t2 - t1).total_seconds() // 60)
    return diff if diff > 0 else 0


def _build_google_url(query: Any, trip: str, legs: list[tuple[str, str, str]], direct: bool) -> str:
    if query is not None:
        try:
            tfs = query.to_str()
            if tfs:
                return "https://www.google.com/travel/flights/search?" + urlencode(
                    {"tfs": tfs, "hl": "vi", "curr": "VND"}
                )
        except Exception:
            pass

    if trip == "round-trip" and len(legs) == 2:
        o, d, dep = legs[0]
        _, _, ret = legs[1]
        if FLI_AVAILABLE and not direct:
            return google_flights_url(o, d, dep, ret, currency="VND", language="vi")
        q = f"Flights from {o} to {d} on {dep} through {ret}"
    elif trip == "one-way" and len(legs) == 1:
        o, d, dep = legs[0]
        if FLI_AVAILABLE and not direct:
            return google_flights_url(o, d, dep, currency="VND", language="vi")
        q = f"Flights from {o} to {d} on {dep} one way"
    else:
        q = "Flights " + ", ".join(f"from {o} to {d} on {dep}" for o, d, dep in legs)
    if direct:
        q += " nonstop"
    return f"https://www.google.com/travel/flights?q={quote_plus(q)}&hl=vi&curr=VND"


def _exact_flight_url(item: Any) -> str:
    """Link Google Flights mở ĐÚNG chuyến này (trang tóm tắt hành trình + giá),
    dựng từ số hiệu chuyến/sân bay/ngày, không cần gọi mạng. Rỗng nếu không dựng được."""
    try:
        from fli.search import SearchFlights as _SF  # type: ignore
        url = _SF().build_flight_booking_url(item, currency="VND", language="vi")
        return url if isinstance(url, str) and "/travel/flights/booking?tfs=" in url else ""
    except Exception:
        return ""


def _flight_results_url(
    trip: str, legs: list[tuple[str, str, str]], carrier_codes: list[str], stops: int, fallback: str
) -> str:
    """Link mở thẳng DANH SÁCH kết quả Google Flights (tfs), lọc sẵn hãng + số điểm dừng,
    để người dùng thấy đúng chuyến và giá thay vì trang đặt vé chung."""
    if not FAST_FLIGHTS_AVAILABLE or not legs:
        return fallback
    try:
        codes = [c for c in carrier_codes if re.fullmatch(r"[A-Z0-9]{2}", c or "")]
        fq = [
            FlightQuery(date=day, from_airport=o, to_airport=d, airlines=codes or None)
            for o, d, day in legs
        ]
        q = create_query(
            flights=fq,
            seat="economy",
            trip=trip,  # type: ignore[arg-type]
            passengers=Passengers(adults=1),
            language="vi",
            currency="VND",
            max_stops=max(0, int(stops)),
        )
        return _build_google_url(q, trip, legs, False)
    except Exception:
        return fallback


def _serialize_fli_flight_result(fr: Any) -> tuple[dict[str, Any], list[str], str]:
    """Chuyển một FlightResult (một chiều) của fli thành dict leg chuẩn của ghim."""
    segments: list[dict[str, Any]] = []
    airlines: list[str] = []
    seen_airlines: set[str] = set()
    first_carrier = ""

    for leg in getattr(fr, "legs", None) or []:
        airline_obj = getattr(leg, "airline", None)
        code = airline_obj.name.removeprefix("_") if airline_obj is not None else ""
        if code and not first_carrier:
            first_carrier = code
        name = display_name(airline_obj) if airline_obj is not None else code
        if name and name not in seen_airlines:
            seen_airlines.add(name)
            airlines.append(name)

        dep_dt = getattr(leg, "departure_datetime", None)
        arr_dt = getattr(leg, "arrival_datetime", None)
        dep_iso = dep_dt.strftime("%Y-%m-%dT%H:%M") if dep_dt else ""
        arr_iso = arr_dt.strftime("%Y-%m-%dT%H:%M") if arr_dt else ""
        dep_apt = getattr(leg, "departure_airport", None)
        arr_apt = getattr(leg, "arrival_airport", None)
        segments.append(
            {
                "from": dep_apt.name if dep_apt is not None else "",
                "to": arr_apt.name if arr_apt is not None else "",
                "dep": dep_iso,
                "arr": arr_iso,
                "duration": int(getattr(leg, "duration", 0) or 0),
                "plane": str(getattr(leg, "aircraft", "") or "").strip(),
                "flight_number": str(getattr(leg, "flight_number", "") or "").strip(),
            }
        )

    layovers: list[dict[str, Any]] = []
    raw_layovers = getattr(fr, "layovers", None)
    if raw_layovers:
        for lo in raw_layovers:
            apt = getattr(lo, "airport", None)
            layovers.append(
                {
                    "airport": apt.name if apt is not None else "",
                    "duration": int(getattr(lo, "duration", 0) or 0),
                }
            )
    else:
        for i in range(len(segments) - 1):
            lay_min = _calc_layover_min(segments[i]["arr"], segments[i + 1]["dep"])
            airport = segments[i]["to"] or segments[i + 1]["from"]
            layovers.append({"airport": airport, "duration": lay_min})

    leg_duration = int(getattr(fr, "duration", 0) or 0)
    if leg_duration <= 0:
        leg_duration = sum(max(0, s["duration"]) for s in segments) + sum(
            max(0, l["duration"]) for l in layovers
        )

    if not first_carrier:
        primary = getattr(fr, "primary_airline", None)
        if primary is not None:
            first_carrier = primary.name.removeprefix("_")
    if not airlines:
        p_name = str(getattr(fr, "primary_airline_name", "") or "").strip()
        if p_name:
            airlines.append(p_name)

    return {"segments": segments, "layovers": layovers, "duration": leg_duration}, airlines, first_carrier


def _serialize_fli_results(
    raw_res: Any,
    trip: str,
    booking_url: str,
    requested_currency: str,
    legs_for_url: list[tuple[str, str, str]] | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    out: list[dict[str, Any]] = []
    any_converted = False
    if not raw_res:
        return out, False

    for item in raw_res:
        if isinstance(item, tuple):
            fr_list = [x for x in item if x is not None]
            if not fr_list:
                continue
            if trip == "multi-city" and len(fr_list) >= 2:
                price_source = fr_list[-1] if fr_list[-1].price is not None else fr_list[0]
            else:
                price_source = fr_list[0] if fr_list[0].price is not None else fr_list[-1]
        else:
            fr_list = [item]
            price_source = item

        raw_price = getattr(price_source, "price", None)
        if not isinstance(raw_price, (int, float)) or raw_price <= 0:
            continue

        raw_curr = getattr(price_source, "currency", None) or requested_currency
        price_vnd, converted = _to_vnd(float(raw_price), raw_curr)
        if converted:
            any_converted = True

        grouped_legs: list[dict[str, Any]] = []
        airlines: list[str] = []
        seen_airlines: set[str] = set()
        carrier = ""
        total_duration = 0
        max_stops = 0

        carrier_codes: list[str] = []
        for fr in fr_list:
            g_leg, fr_airlines, fr_carrier = _serialize_fli_flight_result(fr)
            for lg in getattr(fr, "legs", None) or []:
                ao = getattr(lg, "airline", None)
                c = ao.name.removeprefix("_") if ao is not None else ""
                if c and c not in carrier_codes:
                    carrier_codes.append(c)
            grouped_legs.append(g_leg)
            total_duration += g_leg["duration"]
            fr_stops = int(getattr(fr, "stops", max(0, len(g_leg["segments"]) - 1)) or 0)
            if fr_stops > max_stops:
                max_stops = fr_stops
            if fr_carrier and not carrier:
                carrier = fr_carrier
            for a in fr_airlines:
                if a not in seen_airlines:
                    seen_airlines.add(a)
                    airlines.append(a)

        out.append(
            {
                "price": price_vnd,
                "currency": "VND",
                "airlines": airlines,
                "carrier": carrier,
                "stops": max_stops,
                "legs": grouped_legs,
                "total_duration": total_duration,
                "google_url": (item_url := _exact_flight_url(item) or _flight_results_url(trip, legs_for_url, carrier_codes, max_stops, booking_url)),
                "booking_url": item_url,
                "engine": "fli",
                **({"converted": True} if converted else {}),
            }
        )

    out.sort(key=lambda r: r["price"])
    return out, any_converted


def _serialize_fast_flights_results(
    raw_res: Any, google_url: str
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not raw_res:
        return out

    for f in raw_res:
        price = getattr(f, "price", None)
        if not isinstance(price, (int, float)) or price <= 0:
            continue

        airlines_raw = getattr(f, "airlines", None) or []
        airlines = [str(a).strip() for a in airlines_raw if str(a).strip()]
        carrier = str(getattr(f, "type", "") or "").strip()

        raw_segments = getattr(f, "flights", None) or []
        segments: list[dict[str, Any]] = []
        for s in raw_segments:
            fa = getattr(s, "from_airport", None)
            ta = getattr(s, "to_airport", None)
            dur_min = getattr(s, "duration", 0) or 0
            try:
                dur_int = int(dur_min)
            except (TypeError, ValueError):
                dur_int = 0
            segments.append(
                {
                    "from": str(getattr(fa, "code", "") or "").upper(),
                    "to": str(getattr(ta, "code", "") or "").upper(),
                    "dep": _fmt_simple_dt(getattr(s, "departure", None)),
                    "arr": _fmt_simple_dt(getattr(s, "arrival", None)),
                    "duration": dur_int,
                    "plane": str(getattr(s, "plane_type", "") or "").strip(),
                }
            )

        grouped_legs: list[dict[str, Any]] = []
        if segments:
            current: list[dict[str, Any]] = [segments[0]]
            for seg in segments[1:]:
                prev = current[-1]
                if prev["to"] and seg["from"] and prev["to"] != seg["from"]:
                    grouped_legs.append({"segments": current})
                    current = [seg]
                else:
                    current.append(seg)
            grouped_legs.append({"segments": current})

        total_duration = 0
        for g in grouped_legs:
            segs = g["segments"]
            layovers: list[dict[str, Any]] = []
            for i in range(len(segs) - 1):
                lay_min = _calc_layover_min(segs[i]["arr"], segs[i + 1]["dep"])
                airport = segs[i]["to"] or segs[i + 1]["from"]
                layovers.append({"airport": airport, "duration": lay_min})
            leg_dur = sum(max(0, s["duration"]) for s in segs) + sum(
                max(0, l["duration"]) for l in layovers
            )
            g["layovers"] = layovers
            g["duration"] = leg_dur
            total_duration += leg_dur

        stops = max(0, len(grouped_legs[0]["segments"]) - 1) if grouped_legs else 0

        out.append(
            {
                "price": int(round(price)),
                "currency": "VND",
                "airlines": airlines,
                "carrier": carrier,
                "stops": stops,
                "legs": grouped_legs,
                "total_duration": total_duration,
                "google_url": google_url,
                "booking_url": google_url,
                "engine": "fast-flights",
            }
        )

    out.sort(key=lambda item: item["price"])
    return out


def _run_with_timeout(fn: Any, timeout_sec: float, timeout_msg: str) -> Any:
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = executor.submit(fn)
    try:
        return future.result(timeout=timeout_sec)
    except concurrent.futures.TimeoutError as exc:
        executor.shutdown(wait=False, cancel_futures=True)
        raise TimeoutError(timeout_msg) from exc
    finally:
        executor.shutdown(wait=False)


def _search_via_fli(
    trip: str, legs: list[tuple[str, str, str]], direct: bool
) -> tuple[list[dict[str, Any]], bool]:
    if not FLI_AVAILABLE:
        raise RuntimeError("Thư viện fli chưa được cài đặt.")

    stops = MaxStops.NON_STOP if direct else MaxStops.ANY
    if trip == "one-way":
        o, d, dep = legs[0]
        segments, trip_type = build_flight_segments(
            origin=resolve_airport(o),
            destination=resolve_airport(d),
            departure_date=dep,
        )
    elif trip == "round-trip" and len(legs) == 2 and legs[1][0] == legs[0][1] and legs[1][1] == legs[0][0]:
        o, d, dep = legs[0]
        _, _, ret = legs[1]
        segments, trip_type = build_flight_segments(
            origin=resolve_airport(o),
            destination=resolve_airport(d),
            departure_date=dep,
            return_date=ret,
        )
    else:
        parsed_legs = [(resolve_airport(o), resolve_airport(d), day) for o, d, day in legs]
        segments, trip_type = build_multi_city_segments(parsed_legs)

    filters = FlightSearchFilters(
        trip_type=trip_type,
        passenger_info=PassengerInfo(adults=1),
        flight_segments=segments,
        stops=stops,
        seat_type=SeatType.ECONOMY,
        sort_by=SortBy.CHEAPEST,
        show_all_results=True,
    )
    booking_url = _build_google_url(None, trip, legs, direct)

    def _call(curr: str) -> Any:
        searcher = SearchFlights()
        return searcher.search(filters, top_n=5, currency=curr, language="en")

    req_currency = "VND"
    try:
        raw_res = _run_with_timeout(
            lambda: _call("VND"),
            UPSTREAM_TIMEOUT_SEC,
            f"Google Flights (fli) quá thời gian chờ ({int(UPSTREAM_TIMEOUT_SEC)} giây).",
        )
    except TimeoutError:
        raise
    except Exception as exc:
        if "currency" in str(exc).lower() or "VND" in str(exc):
            req_currency = "USD"
            raw_res = _run_with_timeout(
                lambda: _call("USD"),
                UPSTREAM_TIMEOUT_SEC,
                f"Google Flights (fli) quá thời gian chờ ({int(UPSTREAM_TIMEOUT_SEC)} giây).",
            )
        else:
            raise

    return _serialize_fli_results(raw_res, trip, booking_url, req_currency, legs)


def _search_via_fast_flights(
    trip: str, legs: list[tuple[str, str, str]], direct: bool
) -> list[dict[str, Any]]:
    if not FAST_FLIGHTS_AVAILABLE:
        raise RuntimeError("Thư viện fast-flights chưa được cài đặt.")

    fq_legs = [FlightQuery(date=day, from_airport=o, to_airport=d) for o, d, day in legs]
    query = create_query(
        flights=fq_legs,
        seat="economy",
        trip=trip,  # type: ignore[arg-type]
        passengers=Passengers(adults=1),
        language="en",
        currency="VND",
        max_stops=0 if direct else None,
    )
    google_url = _build_google_url(query, trip, legs, direct)

    try:
        raw_res = _run_with_timeout(
            lambda: get_flights(query),
            UPSTREAM_TIMEOUT_SEC,
            f"Google Flights quá thời gian chờ ({int(UPSTREAM_TIMEOUT_SEC)} giây).",
        )
    except FlightsNotFound:
        raw_res = []

    return _serialize_fast_flights_results(raw_res, google_url)


def _fetch_single_query(
    trip: str, legs: list[tuple[str, str, str]], direct: bool
) -> dict[str, Any]:
    cache_key = f"search|{trip}|{','.join(f'{o}-{d}-{day}' for o, d, day in legs)}|{1 if direct else 0}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return {**cached, "cached": True}

    with _upstream_lock:
        cached = _cache_get(cache_key)
        if cached is not None:
            return {**cached, "cached": True}

        _wait_upstream_gap()

        engine = "fli"
        converted = False
        results: list[dict[str, Any]] = []
        fli_err: Exception | None = None

        if FLI_AVAILABLE:
            try:
                results, converted = _search_via_fli(trip, legs, direct)
            except Exception as exc:
                fli_err = exc
                sys.stderr.write(f"[live-flights] fli lỗi, rơi về fast-flights: {exc}\n")
                sys.stderr.flush()
            finally:
                _mark_upstream_done()

        if not FLI_AVAILABLE or fli_err is not None:
            if not FAST_FLIGHTS_AVAILABLE:
                if isinstance(fli_err, TimeoutError):
                    raise fli_err
                raise RuntimeError(f"Không lấy được dữ liệu từ Google Flights: {fli_err}") from fli_err
            _wait_upstream_gap()
            engine = "fast-flights"
            converted = False
            try:
                results = _search_via_fast_flights(trip, legs, direct)
            except TimeoutError:
                _mark_upstream_done()
                raise
            except Exception as exc:
                _mark_upstream_done()
                raise RuntimeError(f"Không lấy được dữ liệu từ Google Flights: {exc}") from exc
            else:
                _mark_upstream_done()

        payload: dict[str, Any] = {
            "source": "google",
            "engine": engine,
            "currency": "VND",
            "fetched_at": dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds"),
            "results": results,
        }
        if converted:
            payload["converted"] = True
        _cache_set(cache_key, payload, CACHE_TTL_SEC)
        return {**payload, "cached": False}


def _fetch_google_flights(
    trip: str, legs: list[tuple[str, str, str]], direct: bool
) -> dict[str, Any]:
    primary = _fetch_single_query(trip, legs, direct)
    if trip == "round-trip" and len(legs) == 2:
        has_full_legs = any(len(r.get("legs") or []) >= 2 for r in primary.get("results", []))
        if has_full_legs:
            return {**primary, "return_options": [], "return_cached": False}

        ret_leg = legs[1]
        return_options: list[dict[str, Any]] = []
        return_cached = False
        try:
            ret_data = _fetch_single_query("one-way", [ret_leg], direct)
            return_options = ret_data.get("results", [])[:5]
            return_cached = bool(ret_data.get("cached", False))
        except Exception as exc:
            sys.stderr.write(f"[live-flights] Không lấy được gợi ý chiều về: {exc}\n")
            sys.stderr.flush()
        return {
            **primary,
            "return_options": return_options,
            "return_cached": return_cached,
        }
    return primary


def _fetch_google_dates(
    origin: str,
    dest: str,
    from_str: str,
    to_str: str,
    is_round: bool,
    duration: int | None,
    stops_norm: str,
) -> dict[str, Any]:
    if not FLI_AVAILABLE:
        raise RuntimeError("Thư viện fli chưa sẵn sàng cho endpoint /dates.")

    cache_key = f"dates|{origin}|{dest}|{from_str}|{to_str}|{1 if is_round else 0}|{duration or 0}|{stops_norm}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return {**cached, "cached": True}

    with _upstream_lock:
        cached = _cache_get(cache_key)
        if cached is not None:
            return {**cached, "cached": True}

        _wait_upstream_gap()

        origin_apt = resolve_airport(origin)
        dest_apt = resolve_airport(dest)
        segments, trip_type = build_date_search_segments(
            origin=origin_apt,
            destination=dest_apt,
            start_date=from_str,
            trip_duration=duration if is_round else None,
            is_round_trip=is_round,
        )
        filters = DateSearchFilters(
            trip_type=trip_type,
            passenger_info=PassengerInfo(adults=1),
            flight_segments=segments,
            stops=_parse_fli_stops(stops_norm),
            seat_type=SeatType.ECONOMY,
            from_date=from_str,
            to_date=to_str,
            duration=duration if is_round else None,
        )

        def _call(curr: str) -> Any:
            searcher = SearchDates()
            return searcher.search(filters, currency=curr, language="en")

        req_currency = "VND"
        try:
            raw_dates = _run_with_timeout(
                lambda: _call("VND"),
                DATES_UPSTREAM_TIMEOUT_SEC,
                f"Lịch giá Google Flights quá thời gian chờ ({int(DATES_UPSTREAM_TIMEOUT_SEC)} giây).",
            )
        except TimeoutError:
            _mark_upstream_done()
            raise
        except Exception as exc:
            if "currency" in str(exc).lower() or "VND" in str(exc):
                req_currency = "USD"
                try:
                    raw_dates = _run_with_timeout(
                        lambda: _call("USD"),
                        DATES_UPSTREAM_TIMEOUT_SEC,
                        f"Lịch giá Google Flights quá thời gian chờ ({int(DATES_UPSTREAM_TIMEOUT_SEC)} giây).",
                    )
                finally:
                    _mark_upstream_done()
            else:
                _mark_upstream_done()
                raise RuntimeError(f"Không lấy được lịch giá Google Flights: {exc}") from exc
        else:
            _mark_upstream_done()

        days: list[dict[str, Any]] = []
        any_converted = False
        for dp in raw_dates or []:
            raw_price = getattr(dp, "price", None)
            if not isinstance(raw_price, (int, float)) or raw_price <= 0:
                continue
            dep_str = dp.date[0].date().isoformat()
            ret_str = (
                dp.date[1].date().isoformat()
                if is_round and len(dp.date) > 1
                else None
            )
            raw_curr = getattr(dp, "currency", None) or req_currency
            price_vnd, converted = _to_vnd(float(raw_price), raw_curr)
            if converted:
                any_converted = True
            days.append(
                {
                    "date": dep_str,
                    "return_date": ret_str,
                    "price": price_vnd,
                    "booking_url": google_flights_url(
                        origin,
                        dest,
                        dep_str,
                        ret_str,
                        currency="VND",
                        language="vi",
                    ),
                }
            )
        days.sort(key=lambda item: item["date"])

        payload: dict[str, Any] = {
            "source": "google",
            "engine": "fli",
            "currency": "VND",
            "origin": origin,
            "destination": dest,
            "from": from_str,
            "to": to_str,
            "round": is_round,
            "duration": duration,
            "fetched_at": dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds"),
            "days": days,
        }
        if any_converted:
            payload["converted"] = True

        _cache_set(cache_key, payload, DATES_CACHE_TTL_SEC)
        return {**payload, "cached": False}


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
