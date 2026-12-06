# Báo cáo nâng cấp nguồn giá Google Flights bằng `fli`

## 1. Tóm tắt thay đổi

- **Thư viện Python ([live/requirements.txt](file:///C:/Users/Admin/Documents/Drem_Gallery/live/requirements.txt))**: cài `flights==0.11.1` (`fli`) vào `live/.venv` làm nguồn chính, giữ `fast-flights==3.1.0` làm dự phòng.
- **Dịch vụ Python ([live/live_flights.py](file:///C:/Users/Admin/Documents/Drem_Gallery/live/live_flights.py))**:
  - Hỗ trợ biến cổng `LIVE_PORT` (ưu tiên trước `LIVE_FLIGHTS_PORT`, mặc định `5175`) và tỷ giá dự phòng `USD_VND` (mặc định `25500`).
  - `/search`: gọi trực tiếp API Python `SearchFlights` của `fli` (`show_all_results=True`, `currency="VND"`) cho `one-way`, `round-trip`, `multi-city`; giữ nguyên cấu trúc JSON (`results`, `legs`/`segments`, `layovers`, `return_options`, `google_url`/`booking_url`), bổ sung `engine: "fli" | "fast-flights"` và tự rơi về `fast-flights` khi `fli` lỗi. Nếu có kết quả trả về `USD` thì tự quy đổi sang `VND` và gắn `converted: true`.
  - `/dates`: endpoint mới (`?origin=&destination=&from=&to=&round=0|1&duration=N&stops=`) dùng `SearchDates` của `fli`, giới hạn khoảng ≤ 62 ngày, lưu đệm 6 giờ, dùng chung `_upstream_lock` + giãn cách tối thiểu 3 giây với `/search`.
  - `/health`: bổ sung `engine`, `fli`, `fast_flights` và nâng phiên bản dịch vụ lên `2.0.0`.
- **Máy chủ Node ([server.mjs](file:///C:/Users/Admin/Documents/Drem_Gallery/server.mjs))**:
  - Hỗ trợ `LIVE_PORT` (trước `LIVE_FLIGHTS_PORT`), truyền `PYTHONUTF8=1` và `LIVE_PORT` khi tự khởi chạy dịch vụ Python.
  - Thêm proxy `GET /api/live/dates` với timeout 60 giây. Không chạm vào phần `/api/traveloka/*`.
- **Giao diện ([js/flights.js](file:///C:/Users/Admin/Documents/Drem_Gallery/js/flights.js), [js/datepicker.js](file:///C:/Users/Admin/Documents/Drem_Gallery/js/datepicker.js))**:
  - Lịch giá tháng và giá dưới từng ô ngày trong bộ chọn ngày ưu tiên `/api/live/dates` (Google Flights), rơi về `/api/flights/calendar` (Aviasales) khi nguồn live không khả dụng.
  - Ghi chú nguồn động theo chế độ: `"Giá một chiều rẻ nhất mỗi ngày (Google Flights)"` (một chiều) và `"Giá khứ hồi rẻ nhất, ở N đêm (Google Flights)"` (khứ hồi với `round=1&duration=N`).
  - Cache phía trình duyệt (`dpPriceCache`) theo `origin|dest|month|round|duration|direct` để chuyển tháng qua lại không gọi lặp `/api/live/dates`.
  - Thẻ kết quả hiển thị nhãn `"Google Flights · dự phòng"` khi dùng nguồn `fast-flights`.
- **Tài liệu ([README.md](file:///C:/Users/Admin/Documents/Drem_Gallery/README.md))**: cập nhật phần nguồn giá `fli` + dự phòng `fast-flights`, `LIVE_PORT`, `USD_VND` và hướng dẫn cài lại `live/requirements.txt`.

## 2. Kết quả kiểm tra

### Kiểm tra tĩnh & kiểm thử đơn vị
- `node --check` cho `server.mjs`, `js/flights.js`, `js/datepicker.js`, `js/app.js`, `js/paste-parser.js`, `js/price-tracker.js`, `track.mjs`: **PASS**.
- `live/.venv/Scripts/python.exe -m py_compile live/live_flights.py`: **PASS**.
- `node tests/paste-parser.test.mjs`: **7/7 PASS**.
- `node tests/traveloka-agent.test.mjs`: **7/7 PASS**.

### Kiểm tra API trực tiếp (`LIVE_PORT=5176 PORT=5189 node server.mjs`)
- `GET /api/live/status`: `200`, `{"enabled":true,"available":true,"version":"2.0.0"}`.
- `GET /api/live/search?trip=one-way&legs=HAN-TPE-2027-02-24&direct=0`: `200` (1.1s), `engine: "fli"`, `currency: "VND"`, `converted: false`, **15 chuyến** (gồm **VietJet Air**, Vietnam Airlines, China Airlines, STARLUX, EVA Air, Scoot, HK Express, Thai AirAsia, China Southern), rẻ nhất `4.065.329 VND`.
- `GET /api/live/dates?origin=HAN&destination=TPE&from=2027-02-01&to=2027-02-28&round=0`: `200` (5.9s), `engine: "fli"`, `currency: "VND"`, **28/28 ngày** (`2.640.000` – `3.699.684 VND`).
- `GET /api/live/dates?origin=HAN&destination=TPE&from=2027-02-01&to=2027-02-28&round=1&duration=7`: `200` (6.4s), `engine: "fli"`, `currency: "VND"`, **28/28 ngày** (`5.450.000` – `5.863.061 VND`).

### Kiểm tra giao diện Playwright (1440px & 390px)
- Khung vé máy bay hiển thị 31 vé khứ hồi đúng ngày từ Google Flights (`fli`), lịch giá tháng đủ **28/28 ngày** với ghi chú `"Giá khứ hồi rẻ nhất, ở 7 đêm (Google Flights). Bấm một ô để tìm lại."`.
- Bộ chọn ngày mở ở 1440px hiển thị đủ **59/59 ngày** (tháng 2 + tháng 3/2027) kèm ghi chú `"Giá khứ hồi rẻ nhất, ở 7 đêm (Google Flights)"`; chuyển tháng qua lại không gọi lại các tháng đã cache.
- Chụp kiểm tra cả 1440px và 390px: **0 lỗi console**, **0 pageerror**.
- Đã dừng máy chủ thử nghiệm trên cổng 5189/5176 sau khi hoàn tất.
