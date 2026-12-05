# Hợp đồng hàng đợi agent (phần máy)

Backend cloud sẽ cung cấp các endpoint sau. Poller trên máy nhận một yêu cầu tại một thời điểm; chu kỳ 30 giây.

## `GET /api/agent/next`

Header: `Authorization: Bearer <AGENT_WORKER_KEY>`. Trả `204` khi hàng đợi rỗng, hoặc JSON:

```json
{"id":"q_123","created_at":"2026-12-06T08:00:00Z","trip":"oneway","legs":[{"origin":"HAN","destination":"TPE","date":"2027-02-25"}],"sources":["traveloka","vietjet"],"requester":"<mã mời đã băm>"}
```

`trip`: `oneway`, `roundtrip` hoặc `multicity`; tối đa 3 chặng. `sources` chỉ có `traveloka`, `vietjet`. Backend cần lease để tránh cấp trùng yêu cầu.

## `POST /api/agent/result`

Cùng header xác thực, body:

```json
{"id":"q_123","status":"ok","items":[],"tokens":16513,"seconds":54,"cheapest_google_vnd":8000000,"cheapest_agent_vnd":6890000,"saving_vnd":1110000}
```

`status`: `ok`, `blocked`, `error` hoặc `daily_limit`. Mỗi item có `source`, `origin`, `destination`, `date` và thông tin chuyến bay/giá. Giá có thể `null` nếu không có dữ liệu; khi đó `saving_vnd` cũng `null`. Giá Vietjet chưa gồm thuế phí (`before_tax: true`).

## Cấu hình máy

`CLOUD` mặc định `https://ghim-api.vercel.app`; `GOOGLE_API` có thể trỏ tới server cục bộ; `AGENT_WORKER_KEY` đọc từ môi trường lúc chạy; `AGENT_DAILY_LIMIT` mặc định 20. `node worker/agent-poller.mjs --once --mock` dùng dữ liệu mẫu. Backend hàng đợi sẽ làm ở lượt sau.
