# Cloud agent queue contract

The static web app submits requests for an invited visitor. The owner's PC poller claims one job at a time and posts the results. All times are UTC ISO 8601 strings. Request IDs are random 128-bit lowercase hexadecimal values; possession of an ID permits reading its status. The queue persists JSON in a private Vercel Blob store when `BLOB_READ_WRITE_TOKEN` is set. Without that variable it uses process-local memory for development.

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

Every queue call opportunistically deletes at most 20 request blobs older than seven days. The browser CORS policy allows the visitor's POST and GET calls from the existing app and localhost origins. Worker calls do not need browser CORS.

The PC poller uses `CLOUD` (default `https://ghim-api.vercel.app`), `GOOGLE_API`, `AGENT_WORKER_KEY`, and `AGENT_DAILY_LIMIT` (default 20). `node worker/agent-poller.mjs --once --mock` uses sample data without authenticating to a browser agent. The server reads `BLOB_READ_WRITE_TOKEN`, `AGENT_WORKER_KEY`, `AGENT_INVITE_HASHES`, and optional `AGENT_ALLOW_VIETJET=1` from its process environment.
