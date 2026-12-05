# Báo cáo tích hợp nguồn Google Flights (trực tiếp)

## 1. Các tệp đã tạo / chỉnh sửa
- `live/live_flights.py` *(mới)*: dịch vụ HTTP dùng thư viện chuẩn (`ThreadingHTTPServer`), chỉ lắng nghe `127.0.0.1:5175`.
  - `GET /health` → `{ ok: true, version, fast_flights }`.
  - `GET /search?trip=one-way|round-trip|multi-city&legs=...&direct=0|1` → JSON `{ source: "google", fetched_at, cached, results: [...] }` sắp xếp theo giá tăng dần, kèm `google_url` tạo từ `Query.to_str()` (`https://www.google.com/travel/flights/search?tfs=...&hl=vi&curr=VND`).
  - Kiểm tra đầu vào chặt: mã IATA 3 chữ in hoa, điểm đi ≠ điểm đến, ngày hợp lệ ≥ hôm nay, ngày chặng sau ≥ chặng trước, tối đa 5 chặng, số chặng khớp `trip`.
  - Giới hạn truy cập lịch sự với Google: cache 30 phút theo khoá truy vấn, lock tối đa 1 yêu cầu ra ngoài cùng lúc, khoảng cách tối thiểu 3 giây giữa các yêu cầu, timeout 30 giây, lỗi trả `{ error: "upstream" | "bad_request", message }`.
- `live/requirements.txt` *(mới)*: `fast-flights==3.1.0`, `typing_extensions`. Đã tạo `live/.venv` (Python 3.12) và cài gói thành công.
- `.gitignore`: thêm `live/.venv/` và `live/__pycache__/`.
- `server.mjs`:
  - Thêm proxy `GET /api/live/search` → `http://127.0.0.1:5175/search` (timeout 40s) và `GET /api/live/status`.
  - Tự động khởi chạy `live/live_flights.py` bằng `live/.venv` khi chạy `node server.mjs` (và tắt kèm khi thoát). Nếu không thấy `live/.venv` thì ghi log 1 dòng và chạy tiếp bình thường. Hỗ trợ `LIVE=0` để tắt.
- `index.html`, `js/flights.js`, `css/flights.css`:
  - Chạy song song nguồn **Google Flights (trực tiếp)** và **Aviasales** — không chặn hiển thị kết quả Aviasales / lịch giá khi Google đang tải (có dòng trạng thái tải/lỗi riêng `#flLiveStatus`).
  - Khứ hồi & một chiều: dùng Google Flights làm nguồn chính cho đúng ngày, gộp và so sánh với Aviasales trên thẻ **Rẻ nhất tìm thấy** (ghi rõ nguồn nào rẻ nhất và đối chiếu giá nguồn còn lại).
  - Nhiều chặng: ưu tiên gọi `trip=multi-city` 1 lần trên Google Flights và hiển thị kèm tổng các chặng một chiều (Aviasales) để so sánh.
  - Mỗi vé gắn nhãn nguồn (`Google Flights` / `Aviasales`), nút **Xem và đặt** mở `google_url` cho vé Google, hiển thị giờ đi–đến, mã sân bay dừng (`1 điểm dừng (SIN)` / `bay thẳng`), thời gian bay và ký hiệu `+1` khi đến ngày hôm sau.
- `README.md`: bổ sung hướng dẫn cài đặt `live/.venv`, cách chạy, cờ `LIVE=0` và cảnh báo nguồn không chính thức.

## 2. Kết quả kiểm tra
- **Cú pháp**:
  - `node --check server.mjs`, `js/flights.js`, `js/app.js`, `data/places-vi.js`, `data/world.js`: đều đạt.
  - `live\.venv\Scripts\python -m py_compile live/live_flights.py`: đạt.
- **API (`PORT=5195 node server.mjs`)**:
  - `GET /api/live/status` → `{"enabled":true,"available":true,"version":"1.0.0"}`.
  - `GET /api/live/search?trip=round-trip&legs=HAN-TPE-2027-02-24,TPE-HAN-2027-03-03` → trả 6 vé, rẻ nhất **6.228.706 ₫** (Scoot, `HAN→SIN→TPE`, 1 điểm dừng `SIN`, `09:35–17:00 +1`, `8 giờ 15 phút`). Lần gọi thứ 2 xác nhận `cached: true`.
  - Đầu vào sai (`legs=BAD`) → trả HTTP `400`.
- **Giao diện (Playwright Chrome, 1440px & 390px)**:
  - Hiển thị đầy đủ thẻ **Rẻ nhất tìm thấy** với nhãn `Google Flights`, ký hiệu `+1`, mã sân bay dừng `(SIN)`, danh sách 5 vé còn lại và lịch giá Aviasales.
  - Không tràn ngang (`overflow1440: false`, `overflow390: false`), không lỗi console khi tải trang và cuộn tới `#ve-may-bay`.
- **Dọn tiến trình**: đã tắt cả `server.mjs` (5195) và `live_flights.py` (5175), xác nhận cả hai cổng không còn lắng nghe.

## 3. Lưu ý
- Nguồn Google Flights trực tiếp sử dụng `fast-flights` theo cách **không chính thức** và có thể ngừng hoạt động khi Google đổi giao diện/chặn truy cập; chỉ nên dùng cá nhân với lưu lượng thấp.
