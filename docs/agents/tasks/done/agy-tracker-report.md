# Báo cáo triển khai: Theo dõi và so sánh giá vé (`#so-sanh-gia`)

## 1. Tóm tắt các thay đổi

- **Tách phần dùng chung & kho lưu lịch sử giá**:
  - `lib/travelpayouts.mjs`: tách phần gọi Travelpayouts / Aviasales Data API (`tp`, `liveDates`, `liveCalendar`, `livePlaces`) và bộ sinh dữ liệu mẫu (`mockDates`, `mockCalendar`) dùng chung giữa `server.mjs` và `track.mjs`.
  - `lib/price-store.mjs`: đọc/ghi an toàn (ghi tệp tạm rồi `rename`) vào `data/price-history.json` (và `data/price-history.mock.json` khi `MOCK=1` — không chạm vào tệp thật). Giữ nguyên toàn bộ mảng `entries` sẵn có (17 chuyến Traveloka HAN→TPE ngày 24/02/2027 không bị xoá hay sửa) đồng thời hỗ trợ mảng `records` cho lịch sử giá theo từng lượt chụp, chống nhân đôi trong vòng 6 giờ (cùng nguồn + tuyến + ngày + loại vé + giá).
  - `track.mjs`: chạy `node track.mjs` để chụp giá một chiều theo ngày (`grouped_prices`) và khứ hồi (`prices_for_dates`) từ Aviasales; nếu dịch vụ Python Google Flights (`127.0.0.1:5175`) khả dụng thì lấy thêm tối đa **1 tuyến × 7 ngày**, giãn cách **≥ 3 giây** giữa các lượt gọi.
- **API mới trong `server.mjs`**:
  - `GET /api/prices/history?origin=&destination=` — trả lịch sử giá hợp nhất từ `records` và `entries`.
  - `GET /api/prices/manual?origin=&destination=&depart=&return=&oneway=` — trả các chuyến tự dán / nhập tay đã lưu trên máy chủ để giao diện `#ve-may-bay` đọc lại và gộp với `localStorage`.
  - `POST /api/prices/manual` — hỗ trợ cả 2 định dạng: dán nhiều chuyến (`items`, giữ nguyên tương thích hộp thoại dán) và nhập giá đơn lẻ (giới hạn body 10 KB, kiểm tra nguồn hợp lệ, ngày hợp lệ, giá `100.000–100.000.000`, ghi chú `≤ 120` ký tự, liên kết chỉ `http://` hoặc `https://`).
  - `DELETE /api/prices/manual/:id` — chỉ cho xoá bản ghi `manual: true` (trả `403` với bản ghi tự động).
  - `POST /api/prices/track` — chạy chụp giá Aviasales giống `track.mjs`.
  - `/api/live/search` — tự động ghi nhận giá Google Flights rẻ nhất (`source: 'google'`) vào lịch sử giá khi tra cứu thành công; `startLiveService()` kiểm tra `/health` và dùng lại dịch vụ sẵn có ở cổng `5175`.
- **Gộp giá máy chủ trong `#ve-may-bay` (`js/flights.js`)**:
  - Gọi `GET /api/prices/manual`, gộp với `localStorage`, bỏ trùng, đưa vào danh sách vé và thẻ **Rẻ nhất tìm thấy** với nhãn `Traveloka · lưu lúc HH:MM dd/mm`.
- **Giao diện mới `#so-sanh-gia` (`index.html`, `css/app.css`, `css/price-tracker.css`, `js/price-tracker.js`)**:
  - Thêm mục **So sánh giá** vào thanh điều hướng `.topnav`.
  - Khai báo token màu cố định theo nguồn trong `:root` (`css/app.css`): `--series-1: #b0261c` (Google Flights), `--series-2: #257de0` (Traveloka), `--series-3: #00a088` (Aviasales), `--series-4: #d28e05` (Hãng / Khác).
  - Hàng nút **Kiểm tra ở trang khác** (Traveloka, Trip.com, Vietjet, Vietnam Airlines, Google Flights, Skyscanner), nút **Cập nhật giá Aviasales**, **Biểu đồ 1 — Giá theo ngày đi** (SVG tự vẽ, tách riêng Khứ hồi / Một chiều, đứt đường khi thiếu ngày, đánh dấu `24/02` "ngày bạn đi", nhãn giá chỉ ở điểm rẻ nhất mỗi nguồn, tooltip + bàn phím mũi tên + nút **Xem dạng bảng**), **Biểu đồ 2 — Giá thay đổi theo thời gian** (chỉ vẽ khi có `≥ 2` lượt kiểm tra), form **Thêm giá bạn thấy** + danh sách xoá được (tự lưu `localStorage` khi mở `file://` hoặc không có máy chủ), và ghi chú trung thực về nguồn dữ liệu.
- **Tài liệu & `.gitignore`**:
  - Thêm `data/price-history.mock.json` vào `.gitignore`.
  - Cập nhật `README.md` hướng dẫn theo dõi giá, chạy `node track.mjs` và thiết lập Windows Task Scheduler thủ công (không tạo tác vụ hẹn giờ trên máy).

## 2. Kết quả kiểm tra

- `node --check` toàn bộ 9 tệp JS/MJS (`server.mjs`, `track.mjs`, `lib/travelpayouts.mjs`, `lib/price-store.mjs`, `js/flights.js`, `js/price-tracker.js`, `js/paste-parser.js`, `js/app.js`, `js/datepicker.js`): **đạt**.
- `node tests/paste-parser.test.mjs`: **7/7 đạt**.
- Kiểm thử tích hợp với `MOCK=1 PORT=5191 node server.mjs`:
  - `GET /api/prices/history`, `GET /api/prices/manual`, `POST /api/prices/manual` (hợp lệ `201`, sai nguồn/giá/`javascript:` trả `400`), `DELETE /api/prices/manual/:id` (xoá manual `200`, chặn xoá non-manual `403`), `POST /api/prices/track` (chống trùng 6 giờ: lần 2 thêm `0`, bỏ qua `38`): **đạt**.
  - `data/price-history.json` thật: **nguyên vẹn 100%** (SHA-256 trước và sau không đổi).
  - Kiểm tra trình duyệt bằng `playwright-core` (Chrome) ở **1440×900** và **390×844**:
    - Biểu đồ 1 và Biểu đồ 2 hiển thị rõ, không tràn ngang (`overflow = false`), không đè nhãn trục.
    - Mục `#ve-may-bay` hiển thị nhãn `Traveloka · lưu lúc 23:37 05/12`.
    - Lỗi console: **0**, lỗi trang: **0**.
  - Máy chủ kiểm thử cổng `5191` đã tắt gọn sau khi kiểm tra.

## 3. Lưu ý sau khi hoàn tất

- Máy chủ đang chạy sẵn của bạn ở cổng **5193** (và dịch vụ Python ở cổng **5175**) **không bị tắt** trong quá trình làm việc.
- Để giao diện ở cổng **5193** nhận các API và mã mới (`GET /api/prices/history`, `GET /api/prices/manual`, `DELETE /api/prices/manual/:id`, `POST /api/prices/track`), vui lòng **khởi động lại máy chủ ở cổng 5193**.
