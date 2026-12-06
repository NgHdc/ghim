"""Queue behavior and HTTP contract with process-local storage."""
import datetime as dt
import hashlib
import json

import pytest
from fastapi.testclient import TestClient

try:
    from . import app as cloud_app
    from .agent_queue import AgentQueue, MemoryStore, RedisQueue, RedisRestClient, QueueError, default_queue, stamp
except ImportError:
    import app as cloud_app
    from agent_queue import AgentQueue, MemoryStore, RedisQueue, RedisRestClient, QueueError, default_queue, stamp


class Clock:
    def __init__(self):
        self.value = dt.datetime(2026, 12, 6, 8, tzinfo=dt.timezone.utc)

    def __call__(self):
        return self.value

    def advance(self, **kwargs):
        self.value += dt.timedelta(**kwargs)


class FakeRedis:
    def __init__(self, clock):
        self.clock = clock
        self.data = {}
        self.expires = {}
        self.commands = []
        self.pipeline_calls = 0

    def execute(self, *command):
        self.commands.append(command)
        op, key, *args = command
        if key in self.expires and self.clock().timestamp() >= self.expires[key]:
            self.data.pop(key, None)
            self.expires.pop(key)
        if op == "GET":
            return self.data.get(key)
        if op == "SET":
            self.data[key] = args[0]
            if len(args) > 2 and args[1] == "EX":
                self.expires[key] = self.clock().timestamp() + int(args[2])
            return "OK"
        if op == "INCR":
            self.data[key] = int(self.data.get(key, 0)) + 1
            return self.data[key]
        if op == "EXPIRE":
            self.expires[key] = self.clock().timestamp() + int(args[0])
            return 1
        if op in ("SADD", "SREM"):
            values = self.data.setdefault(key, set())
            before = len(values)
            (values.add if op == "SADD" else values.discard)(args[0])
            return abs(len(values) - before)
        if op == "SCARD":
            return len(self.data.get(key, set()))
        if op == "SMEMBERS":
            return list(self.data.get(key, set()))
        if op == "ZADD":
            self.data.setdefault(key, {})[args[1]] = float(args[0])
            return 1
        if op == "ZREM":
            return int(self.data.setdefault(key, {}).pop(args[0], None) is not None)
        if op == "ZCARD":
            return len(self.data.get(key, {}))
        if op == "ZRANGEBYSCORE":
            low = float("-inf") if args[0] == "-inf" else float(args[0])
            high = float(args[1])
            ordered = sorted(self.data.get(key, {}).items(), key=lambda pair: (pair[1], pair[0]))
            return [member for member, score in ordered if low <= score <= high][int(args[3]):int(args[3]) + int(args[4])]
        if op == "ZPOPMIN":
            values = self.data.get(key, {})
            if not values:
                return []
            member, score = min(values.items(), key=lambda pair: (pair[1], pair[0]))
            del values[member]
            return [member, str(score)]
        raise AssertionError(command)

    def pipeline(self, commands):
        self.pipeline_calls += 1
        return [self.execute(*command) for command in commands]


@pytest.fixture(params=["memory", "redis"])
def setup(monkeypatch, request):
    clock = Clock()
    store = MemoryStore() if request.param == "memory" else FakeRedis(clock)
    queue = AgentQueue(store, clock=clock) if request.param == "memory" else RedisQueue(store, clock=clock)
    monkeypatch.setenv("AGENT_INVITE_HASHES", hashlib.sha256(b"sister").hexdigest())
    monkeypatch.setenv("AGENT_WORKER_KEY", "fake-worker-key")
    monkeypatch.delenv("AGENT_ALLOW_VIETJET", raising=False)
    monkeypatch.setattr(cloud_app, "agent_queue", queue)
    return queue, store, clock, TestClient(cloud_app.app)


def body(clock, invite="sister", sources=None):
    result = {"invite": invite, "trip": "oneway", "legs": [{"origin": "HAN", "destination": "TPE", "date": (clock().date() + dt.timedelta(days=1)).isoformat()}]}
    if sources is not None:
        result["sources"] = sources
    return result


def claim(client):
    return client.get("/api/agent/next", headers={"Authorization": "Bearer fake-worker-key"})


def test_invite_defaults_and_http_cycle(setup):
    queue, store, clock, client = setup
    assert client.post("/api/agent/request", json=body(clock, invite="bad")).status_code == 403
    created = client.post("/api/agent/request", json=body(clock))
    assert created.status_code == 200
    request_id = created.json()["id"]
    assert created.json() == {"id": request_id, "status": "queued", "position": 1}
    assert len(request_id) == 32
    assert "sister" not in str(store.data)
    assert client.get("/api/agent/status", params={"id": request_id}).json()["status"] == "queued"
    assert client.get("/api/agent/next", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.post("/api/agent/result", json={"id": request_id}, headers={"Authorization": "Bearer wrong"}).status_code == 401
    got = claim(client)
    assert got.status_code == 200
    assert got.json()["id"] == request_id
    assert got.json()["sources"] == ["traveloka"]
    assert got.json()["requester"] == hashlib.sha256(b"sister").hexdigest()
    assert client.get("/api/agent/health").json()["worker_last_seen"] == stamp(clock())
    result = {"id": request_id, "status": "ok", "items": [{"price_vnd": 6000000}], "tokens": 1, "seconds": 2,
              "cheapest_google_vnd": 7000000, "cheapest_agent_vnd": 6000000, "saving_vnd": 1000000}
    assert client.post("/api/agent/result", json=result, headers={"Authorization": "Bearer fake-worker-key"}).json()["status"] == "done"
    status = client.get("/api/agent/status", params={"id": request_id}).json()
    assert status["status"] == "done" and status["result"]["items"] == result["items"]
    assert claim(client).status_code == 204


def test_visitor_post_cors(setup):
    _, _, _, client = setup
    response = client.options("/api/agent/request", headers={"Origin": "https://ghim-travel.web.app",
                                                            "Access-Control-Request-Method": "POST",
                                                            "Access-Control-Request-Headers": "content-type"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://ghim-travel.web.app"


def test_input_validation_and_vietjet_gate(setup, monkeypatch):
    queue, _, clock, _ = setup
    for change in ({"trip": "bad"}, {"legs": []}, {"sources": ["other"]}, {"sources": ["traveloka", "traveloka"]}):
        with pytest.raises(QueueError) as exc:
            queue.request({**body(clock), **change})
        assert exc.value.status == 400
    for origin, date in (("han", "2027-01-01"), ("HAN", clock().date().isoformat()),
                         ("HAN", (clock().date() + dt.timedelta(days=331)).isoformat()), ("HAN", "20270201")):
        invalid = body(clock)
        invalid["legs"][0].update(origin=origin, date=date)
        with pytest.raises(QueueError):
            queue.request(invalid)
    with pytest.raises(QueueError):
        queue.request(body(clock, sources=["vietjet"]))
    monkeypatch.setenv("AGENT_ALLOW_VIETJET", "1")
    assert queue.request(body(clock, sources=["vietjet"]))["status"] == "queued"


def test_pending_and_daily_limits(setup):
    queue, _, clock, _ = setup
    queue.request(body(clock))
    queue.request(body(clock))
    with pytest.raises(QueueError) as exc:
        queue.request(body(clock))
    assert exc.value.code == "pending_limit"
    for _ in range(8):
        job = queue.next()
        queue.result({"id": job["id"], "status": "ok", "items": []})
        queue.request(body(clock))
    with pytest.raises(QueueError) as exc:
        queue.request(body(clock))
    assert exc.value.code == "daily_limit"


def test_expiry_and_lease_requeue(setup):
    queue, _, clock, _ = setup
    request_id = queue.request(body(clock))["id"]
    assert queue.next()["id"] == request_id
    clock.advance(minutes=16)
    assert queue.next()["id"] == request_id
    with pytest.raises(QueueError) as exc:
        queue.result({"id": request_id, "status": "ok", "items": [{"price": 1}]})
    assert exc.value.status == 400
    clock.advance(hours=2)
    assert queue.status(request_id)["status"] == "expired"
    assert queue.next() is None


def test_result_validation_and_error_status(setup):
    queue, _, clock, _ = setup
    request_id = queue.request(body(clock))["id"]
    with pytest.raises(QueueError):
        queue.result({"id": request_id, "status": "ok", "items": []})
    queue.next()
    for payload in ({"status": "unknown", "items": []}, {"status": "ok", "items": ["not an object"]},
                    {"status": "ok", "items": [{"price": 100000001}]},
                    {"status": "ok", "items": [{"price": 100000}] * 61}):
        with pytest.raises(QueueError) as exc:
            queue.result({"id": request_id, **payload})
        assert exc.value.status == 400
    assert queue.result({"id": request_id, "status": "blocked", "items": []})["status"] == "error"
    assert queue.status(request_id)["result"]["status"] == "blocked"


def test_result_accepts_missing_price(setup):
    queue, _, clock, _ = setup
    request_id = queue.request(body(clock))["id"]
    queue.next()
    items = [{"source": "traveloka", "price_vnd": None}, {"source": "traveloka", "price_vnd": 6890000}]
    assert queue.result({"id": request_id, "status": "ok", "items": items, "saving_vnd": None})["status"] == "done"


def test_cleanup_at_most_twenty(setup):
    queue, store, clock, _ = setup
    if isinstance(queue, RedisQueue):
        pytest.skip("Redis records expire by TTL")
    old = stamp(clock() - dt.timedelta(days=8))
    for number in range(25):
        store.put(f"requests/{number:032x}.json", {"id": f"{number:032x}", "requester": "x" * 64,
                  "created_at": old, "updated_at": old, "status": "done"})
    assert queue.cleanup() == 20
    assert len(store.list("requests/")) == 5
    assert queue.cleanup() == 5


def test_redis_idle_poll_uses_three_commands():
    clock = Clock()
    client = FakeRedis(clock)
    queue = RedisQueue(client, clock=clock)
    assert queue.next() is None
    assert [command[0] for command in client.commands] == ["ZRANGEBYSCORE", "ZPOPMIN", "SET"]
    assert client.pipeline_calls == 1


def test_redis_expired_lease_keeps_original_order(monkeypatch):
    clock = Clock()
    client = FakeRedis(clock)
    queue = RedisQueue(client, clock=clock)
    monkeypatch.setenv("AGENT_INVITE_HASHES", hashlib.sha256(b"sister").hexdigest())
    first = queue.request(body(clock))["id"]
    assert queue.next()["id"] == first
    clock.advance(minutes=1)
    second = queue.request(body(clock))["id"]
    clock.advance(minutes=15)
    assert queue.next()["id"] == first
    assert queue.next()["id"] == second


def test_redis_rest_token_is_header_only(monkeypatch):
    captured = {}

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return None

        def read(self):
            return b'[{"result":"OK"}]'

    def open_request(request, timeout):
        captured["url"] = request.full_url
        captured["body"] = request.data
        captured["headers"] = dict(request.header_items())
        return Response()

    monkeypatch.setattr("urllib.request.urlopen", open_request)
    assert RedisRestClient("https://example.upstash.io", "secret-token").execute("SET", "key", "value") == "OK"
    assert captured["headers"]["Authorization"] == "Bearer secret-token"
    assert b"secret-token" not in captured["body"]
    assert "secret-token" not in captured["url"]
    assert json.loads(captured["body"]) == [["SET", "key", "value"]]


def test_default_queue_ignores_blob_and_selects_redis(monkeypatch):
    for name in ("KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "unused")
    assert isinstance(default_queue().store, MemoryStore)
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "fake-token")
    assert isinstance(default_queue(), RedisQueue)
