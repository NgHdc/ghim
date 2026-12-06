"""Queue behavior and HTTP contract with process-local storage."""
import datetime as dt
import hashlib

import pytest
from fastapi.testclient import TestClient

try:
    from . import app as cloud_app
    from .agent_queue import AgentQueue, MemoryStore, QueueError, stamp
except ImportError:
    import app as cloud_app
    from agent_queue import AgentQueue, MemoryStore, QueueError, stamp


class Clock:
    def __init__(self):
        self.value = dt.datetime(2026, 12, 6, 8, tzinfo=dt.timezone.utc)

    def __call__(self):
        return self.value

    def advance(self, **kwargs):
        self.value += dt.timedelta(**kwargs)


@pytest.fixture
def setup(monkeypatch):
    clock = Clock()
    store = MemoryStore()
    queue = AgentQueue(store, clock=clock)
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
    old = stamp(clock() - dt.timedelta(days=8))
    for number in range(25):
        store.put(f"requests/{number:032x}.json", {"id": f"{number:032x}", "requester": "x" * 64,
                  "created_at": old, "updated_at": old, "status": "done"})
    assert queue.cleanup() == 20
    assert len(store.list("requests/")) == 5
    assert queue.cleanup() == 5
