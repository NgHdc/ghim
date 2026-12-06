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
import urllib.request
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


def default_store() -> Store:
    return MemoryStore()


class RedisRestClient:
    """Minimal Upstash REST transport. Commands are sent through the pipeline API."""

    def __init__(self, url: str, token: str) -> None:
        self.url = url.rstrip("/")
        self.token = token

    def pipeline(self, commands: list[list[Any]]) -> list[Any]:
        payload = json.dumps(commands, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            self.url + "/pipeline", data=payload, method="POST",
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=10) as response:
            results = json.load(response)
        for item in results:
            if "error" in item:
                raise RuntimeError("Redis command failed")
        return [item.get("result") for item in results]

    def execute(self, *command: Any) -> Any:
        return self.pipeline([list(command)])[0]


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

    def _validate_request(self, body: Any) -> tuple[str, str, list[dict[str, Any]], list[str]]:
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
        return invite_hash, trip, legs, sources

    def request(self, body: Any) -> dict[str, Any]:
        invite_hash, trip, legs, sources = self._validate_request(body)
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

    def _validate_result(self, body: Any) -> None:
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

    def result(self, body: Any) -> dict[str, Any]:
        self._validate_result(body)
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


class RedisQueue(AgentQueue):
    """Persistent queue using only the small Upstash REST command set."""

    PREFIX = "ghim:q:"
    RECORD_TTL = 7 * 24 * 3600

    def __init__(self, client: Any, *, clock=now_utc) -> None:
        self.client = client
        self.clock = clock
        self.lock = threading.RLock()

    def _key(self, suffix: str) -> str:
        return self.PREFIX + suffix

    def _record(self, request_id: str) -> dict[str, Any] | None:
        raw = self.client.execute("GET", self._key(f"req:{request_id}"))
        return json.loads(raw) if raw is not None else None

    def _save(self, record: dict[str, Any]) -> list[Any]:
        return ["SET", self._key(f"req:{record['id']}"),
                json.dumps(record, separators=(",", ":"), ensure_ascii=False), "EX", self.RECORD_TTL]

    def _pending(self, invite_hash: str) -> str:
        return self._key(f"inv:{invite_hash}:pending")

    def _expired(self, record: dict[str, Any], now: dt.datetime) -> bool:
        return now - parse_stamp(record["created_at"]) > dt.timedelta(hours=2)

    def _refresh(self, key: str, record: dict[str, Any], now: dt.datetime) -> dict[str, Any]:
        requeued = False
        if record["status"] == "running" and now >= parse_stamp(record["lease_until"]):
            requeued = True
            record.update(status="queued", updated_at=stamp(now))
            record.pop("lease_until", None)
            self.client.pipeline([["ZREM", self._key("running"), record["id"]],
                                  ["ZADD", self._key("queued"), int(parse_stamp(record["created_at"]).timestamp() * 1000), record["id"]]])
        if record["status"] == "queued" and self._expired(record, now):
            record.update(status="expired", updated_at=stamp(now))
            self.client.pipeline([self._save(record), ["ZREM", self._key("queued"), record["id"]],
                                  ["SREM", self._pending(record["requester"]), record["id"]]])
        elif requeued:
            self.client.execute(*self._save(record))
        return record

    def request(self, body: Any) -> dict[str, Any]:
        invite_hash, trip, legs, sources = self._validate_request(body)
        with self.lock:
            now = self.clock()
            pending_key = self._pending(invite_hash)
            day_key = self._key(f"inv:{invite_hash}:day:{now.date().isoformat()}")
            if int(self.client.execute("GET", day_key) or 0) >= 10:
                raise QueueError(429, "daily_limit", "Daily request limit reached.")
            pending_count = int(self.client.execute("SCARD", pending_key))
            if pending_count >= 2:
                for request_id in self.client.execute("SMEMBERS", pending_key):
                    record = self._record(request_id)
                    if record is None or self._refresh("", record, now)["status"] not in ("queued", "running"):
                        self.client.execute("SREM", pending_key, request_id)
                pending_count = int(self.client.execute("SCARD", pending_key))
            if pending_count >= 2:
                raise QueueError(429, "pending_limit", "Too many pending requests.")
            count = int(self.client.execute("INCR", day_key))
            if count == 1:
                self.client.execute("EXPIRE", day_key, 2 * 24 * 3600)
            if count > 10:  # INCR also guards concurrent requests after the read above.
                raise QueueError(429, "daily_limit", "Daily request limit reached.")
            request_id = secrets.token_hex(16)
            record = {"id": request_id, "requester": invite_hash, "created_at": stamp(now),
                      "updated_at": stamp(now), "status": "queued", "trip": trip,
                      "legs": legs, "sources": sources}
            self.client.pipeline([self._save(record),
                                  ["ZADD", self._key("queued"), int(now.timestamp() * 1000), request_id],
                                  ["SADD", pending_key, request_id]])
            position = int(self.client.execute("ZCARD", self._key("queued")))
            return {"id": request_id, "status": "queued", "position": position}

    def status(self, request_id: str) -> dict[str, Any]:
        if not ID.fullmatch(request_id):
            raise QueueError(400, "bad_request", "Invalid id.")
        record = self._record(request_id)
        if record is None:
            raise QueueError(404, "not_found", "Request not found.")
        record = self._refresh("", record, self.clock())
        response = {key: record[key] for key in ("id", "status", "updated_at")}
        if "result" in record:
            response["result"] = record["result"]
        return response

    def next(self) -> dict[str, Any] | None:
        with self.lock:
            now = self.clock()
            now_ms = int(now.timestamp() * 1000)
            expired, popped, _ = self.client.pipeline([
                ["ZRANGEBYSCORE", self._key("running"), "-inf", now_ms, "LIMIT", 0, 5],
                ["ZPOPMIN", self._key("queued"), 1],
                ["SET", self._key("worker"), stamp(now), "EX", 24 * 3600],
            ])
            if expired:
                for request_id in expired:
                    record = self._record(request_id)
                    if record is None or record["status"] != "running":
                        self.client.execute("ZREM", self._key("running"), request_id)
                    else:
                        self._refresh("", record, now)
                if popped:
                    self.client.execute("ZADD", self._key("queued"), popped[1], popped[0])
                popped = self.client.execute("ZPOPMIN", self._key("queued"), 1)
            for _ in range(2):
                if not popped:
                    return None
                request_id = popped[0]
                record = self._record(request_id)
                if record is None:
                    popped = self.client.execute("ZPOPMIN", self._key("queued"), 1)
                    continue
                if self._expired(record, now):
                    record.update(status="expired", updated_at=stamp(now))
                    self.client.pipeline([self._save(record), ["SREM", self._pending(record["requester"]), request_id]])
                    popped = self.client.execute("ZPOPMIN", self._key("queued"), 1)
                    continue
                record.update(status="running", updated_at=stamp(now), lease_until=stamp(now + dt.timedelta(minutes=15)))
                self.client.pipeline([self._save(record),
                                      ["ZADD", self._key("running"), now_ms + 15 * 60 * 1000, request_id]])
                return {key: record[key] for key in ("id", "created_at", "trip", "legs", "sources", "requester")}
            return None

    def result(self, body: Any) -> dict[str, Any]:
        self._validate_result(body)
        with self.lock:
            now = self.clock()
            record = self._record(body["id"])
            if record is None:
                raise QueueError(404, "not_found", "Request not found.")
            if record["status"] != "running" or now >= parse_stamp(record["lease_until"]):
                raise QueueError(409, "conflict", "Request is not leased.")
            result = {key: body[key] for key in ("status", "items", "tokens", "seconds", "cheapest_google_vnd", "cheapest_agent_vnd", "saving_vnd") if key in body}
            record.update(status="done" if body["status"] == "ok" else "error", result=result, updated_at=stamp(now))
            record.pop("lease_until", None)
            self.client.pipeline([self._save(record), ["ZREM", self._key("running"), body["id"]],
                                  ["SREM", self._pending(record["requester"]), body["id"]]])
            return {"id": record["id"], "status": record["status"]}

    def health(self) -> dict[str, Any]:
        return {"ok": True, "worker_last_seen": self.client.execute("GET", self._key("worker"))}


def default_queue() -> AgentQueue:
    url = os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL")
    token = os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN")
    return RedisQueue(RedisRestClient(url, token)) if url and token else AgentQueue(MemoryStore())
