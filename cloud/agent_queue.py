"""Small JSON-backed queue for the owner-operated flight agent."""
from __future__ import annotations

import copy
import datetime as dt
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
from typing import Any, Protocol


UTC = dt.timezone.utc
ID = re.compile(r"^[0-9a-f]{32}$")
IATA = re.compile(r"^[A-Z]{3}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
HASH = re.compile(r"^[0-9a-f]{64}$")
DAY = dt.timedelta(days=1)


def now_utc() -> dt.datetime:
    return dt.datetime.now(UTC)


def stamp(value: dt.datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_stamp(value: str) -> dt.datetime:
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))


class Store(Protocol):
    def get(self, key: str) -> dict[str, Any] | None: ...
    def put(self, key: str, value: dict[str, Any]) -> None: ...
    def list(self, prefix: str) -> list[tuple[str, dict[str, Any]]]: ...
    def delete(self, key: str) -> None: ...


class MemoryStore:
    def __init__(self) -> None:
        self.data: dict[str, dict[str, Any]] = {}
        self.lock = threading.RLock()

    def get(self, key: str) -> dict[str, Any] | None:
        with self.lock:
            return copy.deepcopy(self.data.get(key))

    def put(self, key: str, value: dict[str, Any]) -> None:
        with self.lock:
            self.data[key] = copy.deepcopy(value)

    def list(self, prefix: str) -> list[tuple[str, dict[str, Any]]]:
        with self.lock:
            return [(key, copy.deepcopy(value)) for key, value in sorted(self.data.items()) if key.startswith(prefix)]

    def delete(self, key: str) -> None:
        with self.lock:
            self.data.pop(key, None)


class BlobStore:
    """Private Vercel Blob JSON objects, using the official Python SDK."""

    def __init__(self, token: str) -> None:
        from vercel.blob import sync
        self.token = token
        self.blob = sync

    def get(self, key: str) -> dict[str, Any] | None:
        from vercel.blob import BlobNotFoundError

        try:
            result = self.blob.get_blob(key, access="private")
        except BlobNotFoundError:
            return None
        return json.loads(result.body.decode("utf-8"))

    def put(self, key: str, value: dict[str, Any]) -> None:
        body = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        self.blob.put_blob(key, body, access="private", content_type="application/json",
                           allow_overwrite=True, cache_control_max_age=60)

    def list(self, prefix: str) -> list[tuple[str, dict[str, Any]]]:
        result: list[tuple[str, dict[str, Any]]] = []
        for blob in self.blob.query_blobs(prefix=prefix, page_size=1000):
            value = self.get(blob.pathname)
            if value is not None:
                result.append((blob.pathname, value))
        return result

    def delete(self, key: str) -> None:
        self.blob.delete_blob(key)


def default_store() -> Store:
    token = os.environ.get("BLOB_READ_WRITE_TOKEN")
    return BlobStore(token) if token else MemoryStore()


class QueueError(ValueError):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


class AgentQueue:
    def __init__(self, store: Store | None = None, *, clock=now_utc) -> None:
        self.store = store or default_store()
        self.clock = clock
        self.lock = threading.RLock()

    def _records(self) -> list[tuple[str, dict[str, Any]]]:
        return self.store.list("requests/")

    def _refresh(self, key: str, record: dict[str, Any], now: dt.datetime) -> dict[str, Any]:
        if record["status"] == "queued" and now - parse_stamp(record["created_at"]) > dt.timedelta(hours=2):
            record.update(status="expired", updated_at=stamp(now))
            self.store.put(key, record)
        elif record["status"] == "running" and now >= parse_stamp(record["lease_until"]):
            record.update(status="queued", updated_at=stamp(now))
            record.pop("lease_until", None)
            self.store.put(key, record)
            return self._refresh(key, record, now)
        return record

    def cleanup(self, now: dt.datetime | None = None) -> int:
        now = now or self.clock()
        deleted = 0
        for key, record in self._records():
            if now - parse_stamp(record["created_at"]) > dt.timedelta(days=7):
                self.store.delete(key)
                deleted += 1
                if deleted == 20:
                    break
        return deleted

    def request(self, body: Any) -> dict[str, Any]:
        if not isinstance(body, dict) or not isinstance(body.get("invite"), str):
            raise QueueError(400, "bad_request", "Invalid request.")
        invite_hash = hashlib.sha256(body["invite"].encode("utf-8")).hexdigest()
        allowed = [h.strip().lower() for h in os.environ.get("AGENT_INVITE_HASHES", "").split(",") if HASH.fullmatch(h.strip().lower())]
        if not any(hmac.compare_digest(invite_hash, candidate) for candidate in allowed):
            raise QueueError(403, "forbidden", "Invalid invite.")
        trip = body.get("trip")
        legs = body.get("legs")
        if trip not in ("oneway", "roundtrip", "multicity") or not isinstance(legs, list) or not 1 <= len(legs) <= 2:
            raise QueueError(400, "bad_request", "Invalid trip or legs.")
        if (trip == "oneway" and len(legs) != 1) or (trip == "roundtrip" and len(legs) != 2):
            raise QueueError(400, "bad_request", "Trip and legs do not match.")
        today = self.clock().date()
        for leg in legs:
            if not isinstance(leg, dict) or not IATA.fullmatch(str(leg.get("origin", ""))) or not IATA.fullmatch(str(leg.get("destination", ""))) or leg["origin"] == leg["destination"]:
                raise QueueError(400, "bad_request", "Invalid IATA route.")
            if not isinstance(leg.get("date"), str) or not DATE.fullmatch(leg["date"]):
                raise QueueError(400, "bad_request", "Invalid date.")
            try:
                date = dt.date.fromisoformat(leg["date"])
            except (KeyError, TypeError, ValueError):
                raise QueueError(400, "bad_request", "Invalid date.") from None
            if not today < date <= today + dt.timedelta(days=330):
                raise QueueError(400, "bad_request", "Date must be within the next 330 days.")
        sources = body.get("sources", ["traveloka"])
        if not isinstance(sources, list) or not sources or any(not isinstance(s, str) or s not in ("traveloka", "vietjet") for s in sources) or len(sources) != len(set(sources)):
            raise QueueError(400, "bad_request", "Invalid sources.")
        if "vietjet" in sources and os.environ.get("AGENT_ALLOW_VIETJET") != "1":
            raise QueueError(400, "bad_request", "Vietjet is unavailable.")
        with self.lock:
            now = self.clock()
            self.cleanup(now)
            records = [self._refresh(key, record, now) for key, record in self._records()]
            mine = [r for r in records if hmac.compare_digest(r["requester"], invite_hash)]
            if sum(parse_stamp(r["created_at"]).date() == now.date() for r in mine) >= 10:
                raise QueueError(429, "daily_limit", "Daily request limit reached.")
            if sum(r["status"] in ("queued", "running") for r in mine) >= 2:
                raise QueueError(429, "pending_limit", "Too many pending requests.")
            request_id = secrets.token_hex(16)
            record = {"id": request_id, "requester": invite_hash, "created_at": stamp(now),
                      "updated_at": stamp(now), "status": "queued", "trip": trip,
                      "legs": legs, "sources": sources}
            self.store.put(f"requests/{request_id}.json", record)
            position = 1 + sum(r["status"] == "queued" for r in records)
            return {"id": request_id, "status": "queued", "position": position}

    def status(self, request_id: str) -> dict[str, Any]:
        if not ID.fullmatch(request_id):
            raise QueueError(400, "bad_request", "Invalid id.")
        with self.lock:
            now = self.clock()
            self.cleanup(now)
            key = f"requests/{request_id}.json"
            record = self.store.get(key)
            if record is None:
                raise QueueError(404, "not_found", "Request not found.")
            record = self._refresh(key, record, now)
            response = {k: record[k] for k in ("id", "status", "updated_at")}
            if "result" in record:
                response["result"] = record["result"]
            return response

    def next(self) -> dict[str, Any] | None:
        with self.lock:
            now = self.clock()
            self.cleanup(now)
            self.store.put("meta/worker.json", {"worker_last_seen": stamp(now)})
            queued = []
            for key, record in self._records():
                record = self._refresh(key, record, now)
                if record["status"] == "queued":
                    queued.append((key, record))
            if not queued:
                return None
            key, record = min(queued, key=lambda pair: (pair[1]["created_at"], pair[1]["id"]))
            record.update(status="running", updated_at=stamp(now), lease_until=stamp(now + dt.timedelta(minutes=15)))
            self.store.put(key, record)
            return {k: record[k] for k in ("id", "created_at", "trip", "legs", "sources", "requester")}

    def result(self, body: Any) -> dict[str, Any]:
        if not isinstance(body, dict) or not isinstance(body.get("id"), str) or not ID.fullmatch(body["id"]):
            raise QueueError(400, "bad_request", "Invalid id.")
        if body.get("status") not in ("ok", "blocked", "error", "daily_limit"):
            raise QueueError(400, "bad_request", "Invalid status.")
        items = body.get("items")
        if not isinstance(items, list) or len(items) > 60:
            raise QueueError(400, "bad_request", "Invalid items.")
        for item in items:
            if not isinstance(item, dict):
                raise QueueError(400, "bad_request", "Invalid item.")
            price = item.get("price_vnd", item.get("price"))
            if price is None:
                continue  # the poller sends null when a source shows no price
            if isinstance(price, bool) or not isinstance(price, (int, float)) or not 100_000 <= price <= 100_000_000:
                raise QueueError(400, "bad_request", "Invalid price.")
        with self.lock:
            now = self.clock()
            self.cleanup(now)
            key = f"requests/{body['id']}.json"
            record = self.store.get(key)
            if record is None:
                raise QueueError(404, "not_found", "Request not found.")
            if record["status"] != "running" or now >= parse_stamp(record["lease_until"]):
                raise QueueError(409, "conflict", "Request is not leased.")
            result = {k: body[k] for k in ("status", "items", "tokens", "seconds", "cheapest_google_vnd", "cheapest_agent_vnd", "saving_vnd") if k in body}
            record.update(status="done" if body["status"] == "ok" else "error", result=result, updated_at=stamp(now))
            record.pop("lease_until", None)
            self.store.put(key, record)
            return {"id": record["id"], "status": record["status"]}

    def health(self) -> dict[str, Any]:
        self.cleanup()
        meta = self.store.get("meta/worker.json") or {}
        return {"ok": True, "worker_last_seen": meta.get("worker_last_seen")}
