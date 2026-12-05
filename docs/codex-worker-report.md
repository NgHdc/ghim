# Báo cáo bộ cập nhật giá trên máy

## Kết quả

- Nhánh: `agent/codex-worker`. Không deploy Firebase, không cài Task Scheduler.
- Chạy thật `LIVE_PORT=5184 node worker/update-prices.mjs --no-deploy`: 7 lượt Google, 57 chuyến, 53 giây. Một lượt `POST /api/worker/run?dry_run=1` qua máy chủ: 7 lượt Google, 58 chuyến, 42 giây, deploy `skipped`. Yêu cầu POST thứ hai khi đang chạy trả HTTP 409.
- `data/public-prices.json`: 30.385 byte sau lượt API và chuẩn hóa thẻ rẻ nhất theo vé khứ hồi, dưới giới hạn 300 KB.
- Trích mẫu (rút gọn):

```json
{"schema":1,"updated_at":"2026-12-05T20:23:11.173Z","routes":[{"id":"han-tpe-2027","origin":"HAN","destination":"TPE","depart":"2027-02-24","return":"2027-03-03","flights":{"outbound":[{"airlines":["Scoot"],"dep":"2027-02-24T09:35","arr":"2027-02-25T17:00","day_offset":1,"price_vnd":4065329,"source":"google"}]},"calendar":{"oneway":{"2027-02-24":4065329}},"sources":[{"name":"google","status":"ok"}]}]}
```

Mẫu trên chỉ minh họa cấu trúc; giá trong tệp thực có thể thay đổi ở mỗi lượt cập nhật. Nguồn Traveloka/Vietjet không bật trong lượt kiểm tra nên được đánh dấu `stale`.

## Kiểm tra

- `node --check` toàn bộ JS/MJS, `npm.cmd test` (17/17), `live/.venv/Scripts/python -m py_compile live/live_flights.py`, `npm.cmd run build`: đạt.
- `node scripts/check-static.mjs` trên cổng 5187: 1440px và 390px đều có 58 thẻ chuyến bay, dòng “Giá cập nhật lúc”, 59/28 ô ngày có giá, biểu đồ theo ngày và theo thời gian. Cả hai kích thước: 0 lỗi console, 0 request lỗi, 0 HTTP 404. Ảnh tại `docs/static-screenshots/`.
- `PORT=5185 LIVE_PORT=5184 node server.mjs`: nút “Cập nhật & đăng lên web ngay” hiện, 0 lỗi console / 404. Đã thử endpoint bằng cờ `dry_run=1`; không deploy thật.
