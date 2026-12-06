# Cloud agent queue contract

The static web app submits requests for an invited visitor. The owner's PC poller claims one job at a time and posts the results. All times are UTC ISO 8601 strings. Request IDs are random 128-bit lowercase hexadecimal values; possession of an ID permits reading its status. The queue uses Upstash Redis REST when a URL and token are configured. Without them it uses process-local memory for development. Vercel Blob is never selected for queue requests.

## Visitor endpoints

`POST /api/agent/request` accepts JSON:

```json
{"invite":"visitor code","trip":"oneway","legs":[{"origin":"HAN","destination":"TPE","date":"2027-02-25"}],"sources":["traveloka"]}
```

`trip` is `oneway`, `roundtrip`, or `multicity`; provide one leg for `oneway`, two for `roundtrip`, and one or two for `multicity`. Each route uses distinct uppercase three-letter IATA codes and a `YYYY-MM-DD` date strictly after today and at most 330 days away. `sources` defaults to `["traveloka"]` when omitted. Its unique entries can be `traveloka` and, only with `AGENT_ALLOW_VIETJET=1`, `vietjet`. The server compares SHA-256 of the invite against `AGENT_INVITE_HASHES` using constant-time comparison and stores only the hash. Each invite can submit up to 10 requests per UTC day and have at most two queued or running requests. Success returns `{"id":"<32 hex>","status":"queued","position":1}`. Invalid input returns 400, invalid invite 403, and a limit returns 429.

`GET /api/agent/status?id=<32 hex>` returns `{"id":"<id>","status":"queued|running|done|error|expired","updated_at":"<UTC time>"}` and includes `result` once posted. A queued request older than two hours expires. Unknown IDs return 404. Polling does not require an invite, so clients must keep IDs private.

`GET /api/agent/health` returns `{"ok":true,"worker_last_seen":null}` until the first authorized poll, then the last poll's UTC time.

## PC worker endpoints

`GET /api/agent/next` requires `Authorization: Bearer <AGENT_WORKER_KEY>`. It returns 204 if empty; otherwise it returns the oldest queued request in the poller's existing shape:

```json
{"id":"<32 hex>","created_at":"2026-12-06T08:00:00Z","trip":"oneway","legs":[{"origin":"HAN","destination":"TPE","date":"2027-02-25"}],"sources":["traveloka"],"requester":"<SHA-256 invite hash>"}
```

Claiming a request marks it running for 15 minutes. An expired lease is queued again; a queued request older than two hours expires. Every authorized poll records `worker_last_seen`. A wrong or missing key returns 401 with no detail.

`POST /api/agent/result` uses the same Bearer header and the poller's existing JSON shape:

```json
{"id":"<32 hex>","status":"ok","items":[],"tokens":16513,"seconds":54,"cheapest_google_vnd":8000000,"cheapest_agent_vnd":6890000,"saving_vnd":1110000}
```

`status` is `ok`, `blocked`, `error`, or `daily_limit`. `items` has at most 60 entries, and each item price (`price_vnd` or `price`) must be `null` (no price shown) or a number between 100,000 and 100,000,000 VND. An `ok` result completes the request (`done`); other worker statuses set it to `error`, with the worker payload under `result`. The result must arrive during the running lease; otherwise it returns 409. Unknown IDs return 404. A wrong or missing key returns 401.

Redis keys use the `ghim:q:` prefix:

| Key | Content | Lifetime |
| --- | --- | --- |
| `req:<id>` | JSON request record | `EX` seven days |
| `queued` | ZSET: ID scored by creation time in milliseconds | IDs removed on claim or expiry |
| `running` | ZSET: ID scored by lease end in milliseconds | IDs removed on result or requeue |
| `inv:<hash>:day:<YYYY-MM-DD>` | Accepted request counter | Two days |
| `inv:<hash>:pending` | SET of queued or running IDs | IDs removed on completion or expiry; stale IDs checked before enforcing the limit |
| `worker` | Last authorized poll time | One day |

An idle worker poll uses three Redis commands: `ZRANGEBYSCORE running`, `ZPOPMIN queued`, and `SET worker`. They may be sent in pipeline calls. A normal request uses about seven commands (eight for the first request of a UTC day, which sets the counter expiry); a normal status lookup uses one `GET`. Expiry and stale pending cleanup add commands. Redis record TTL replaces the seven-day Blob cleanup path. The browser CORS policy allows the visitor's POST and GET calls from the existing app and localhost origins. Worker calls do not need browser CORS.

The PC poller uses `CLOUD` (default `https://ghim-api.vercel.app`), `GOOGLE_API`, `AGENT_WORKER_KEY`, and `AGENT_DAILY_LIMIT` (default 20). `node worker/agent-poller.mjs --once --mock` uses sample data without authenticating to a browser agent. The server reads `KV_REST_API_URL` or `UPSTASH_REDIS_REST_URL`, `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_TOKEN`, `AGENT_WORKER_KEY`, `AGENT_INVITE_HASHES`, and optional `AGENT_ALLOW_VIETJET=1` from its process environment. Redis credentials are sent only in the REST `Authorization` header.
