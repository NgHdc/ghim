# Báo cáo: Thời gian bay đầy đủ, bộ lọc/sắp xếp & nhập giá thủ công

## 1. Thời gian bay đầy đủ & gợi ý chiều về
- **`live/live_flights.py`**:
  - Tính thời gian chờ (`layovers`) giữa các chặng nối tiếp từ giờ hạ cánh – cất cánh địa phương tại sân bay quá cảnh, cộng vào `duration` của từng chặng và `total_duration`.
  - Với `trip=round-trip`, gọi thêm 1 lượt `one-way` cho chặng về qua cùng cơ chế cache (30 phút), khoá `_upstream_lock` và giãn cách tối thiểu `3` giây (`MIN_GAP_SEC`), trả kèm `return_options` (tối đa 5 chuyến về rẻ nhất; nếu lượt gọi chiều về lỗi vẫn giữ nguyên kết quả chiều đi).
  - Bắt `OSError` khi mở cổng để thoát gọn nếu cổng bận.
- **`js/flights.js`, `css/flights.css`, `index.html`**:
  - Hiển thị đầy đủ giờ cất cánh – hạ cánh (kèm `+1` khi qua ngày), tổng thời gian bay và thời gian chờ ở từng điểm dừng (ví dụ `chờ 2 giờ 10 phút ở SIN`).
  - Thẻ kết quả khứ hồi từ Google Flights hiện mục **Chiều về gợi ý** (2–3 lựa chọn rẻ nhất kèm giờ bay, hãng, điểm dừng, thời lượng, giá một chiều tham khảo) và ghi chú giá khứ hồi thật có thể khác.
  - Bộ lọc phía trình duyệt dưới form (không gọi lại Google): **Giờ cất cánh** (chọn nhiều: Sáng 05–12, Chiều 12–18, Tối 18–24, Đêm 00–05), **Thời gian bay tối đa** (`Tất cả`, `≤ 4 giờ`, `≤ 8 giờ`, `≤ 12 giờ`), **Chỉ bay thẳng** (đồng bộ từ checkbox form; khi tìm mới truyền `direct=1` → `max_stops=0`), cùng **Sắp xếp** (`Rẻ nhất`, `Nhanh nhất`, `Cất cánh sớm nhất`).

## 2. Nhập giá thủ công từ Traveloka / Vietjet / trang khác
- **Không cào tự động** bất kỳ trang đặt vé nào; dữ liệu hoàn toàn do người dùng tự mở trang và sao chép.
- **`js/paste-parser.js`**: Hàm thuần (dùng chung trình duyệt & Node) tách chuyến theo cặp giờ `HH:MM`, nhận diện thời lượng (`2h 35m`, `2 giờ 35 phút`, `2g 35p`…), điểm dừng (`Bay thẳng`, `Trực tiếp`, `1 điểm dừng`, `1 transit`, `Direct`…), mã sân bay 3 chữ, tên/mã hãng, giá (`VND`, `₫`, `đ`, `triệu`), chọn giá thấp nhất trong khối khi có giá cũ/gạch ngang, bỏ qua dòng rác/bộ lọc/khuyến mãi.
- **Giao diện hộp thoại (`index.html`, `js/flights.js`, `css/flights.css`)**:
  - Thêm nút **Traveloka** (tạo URL động `fullsearch?ap=...&dt=...`) và **Vietjet** vào hàng **So sánh ở trang khác**, kèm nút **Thêm giá từ Traveloka/Vietjet/trang khác** và ghi chú dưới kết quả về giá khuyến mãi hãng giá rẻ.
  - Hộp thoại chọn nguồn (Traveloka, Vietjet, Vietnam Airlines, Trip.com, Khác), hướng dẫn 3 bước, bookmarklet sao chép chữ trang tuỳ chọn, ô dán lớn, bảng xem trước cho phép sửa từng ô / bỏ chọn dòng sai trước khi **Thêm vào so sánh**.
  - Lưu vào `localStorage` theo tuyến + ngày (kèm thời điểm dán) và gửi `POST /api/prices/manual` lên `server.mjs`. Các chuyến tự dán xuất hiện cùng nhãn nguồn (`Traveloka · bạn dán lúc HH:MM dd/mm`), tham gia so **Rẻ nhất tìm thấy**, và nút **Xem và đặt** mở lại trang tìm kiếm của nguồn đó.
- **`server.mjs` & `.gitignore`**:
  - Thêm `POST /api/prices/manual` với kiểm tra đầu vào chặt, giới hạn body `≤ 200 KB` (trả `413` nếu vượt), ghi nguyên tử (tệp tạm rồi `rename`) vào `data/price-history.json` (đã thêm vào `.gitignore`).
  - Giữ cơ chế phát hiện dịch vụ Python sẵn có qua `/health` (nếu cổng 5175 bận bởi tiến trình khác vẫn dùng lại an toàn, không crash); nâng `LIVE_TIMEOUT_MS` lên `65s` cho truy vấn khứ hồi 2 lượt.
- **`tests/paste-parser.test.mjs`**: 7 ca kiểm thử (bay thẳng, 1 điểm dừng, qua đêm `+1`, giá giảm giá, nhiều chuyến liên tiếp, dòng rác/quảng cáo, hàm trợ giúp).
- **`README.md`**: Bổ sung mục hướng dẫn dán giá thủ công và lưu ý định dạng trang ngoài có thể thay đổi.

## 3. Sửa nhỏ z-index Leaflet trên điện thoại
- Chuẩn hoá toàn bộ z-index bằng token trong `:root` của `css/app.css` (`--z-map`, `--z-dropdown`, `--z-topbar`, `--z-shutter`, `--z-skip`, `--z-toast`, `--z-backdrop: 1200`, `--z-popover: 1210`) và thêm `isolation: isolate; z-index: var(--z-map)` cho `.map-frame` để control/ghi nguồn Leaflet không đè lên lớp phủ và bottom sheet lịch trên mobile.

## 4. Kết quả kiểm tra
- `node --check` cho `js/app.js`, `js/datepicker.js`, `js/paste-parser.js`, `js/flights.js`, `server.mjs`, `tests/paste-parser.test.mjs`: **đạt**.
- `node tests/paste-parser.test.mjs`: **7/7 đạt**.
- `live/.venv/Scripts/python.exe -m py_compile live/live_flights.py`: **đạt**.
- Chạy `PORT=5192 node server.mjs`: xác nhận dùng lại dịch vụ Python sẵn có ở cổng `5175` không crash; sau đó chạy với `LIVE_FLIGHTS_PORT=5176` để kiểm thử mã Python mới.
- Kiểm thử Playwright (1440×900 và 390×844) với khứ hồi `HAN → TPE` `24/02 – 03/03/2027`:
  - Nhận 6 vé trực tiếp Google Flights + **3 lựa chọn chiều về gợi ý**, hiển thị thời gian chờ ở điểm dừng.
  - Bộ lọc giờ cất cánh / thời gian bay tối đa / sắp xếp hoạt động phía trình duyệt (`liveBeforeFilter=1`, `liveAfterFilter=1` — không gọi lại Google).
  - Dán mẫu 2 chuyến Traveloka → xem trước 2 dòng → `POST /api/prices/manual` trả `200`, cập nhật thẻ **Rẻ nhất tìm thấy** (`3.650.000 ₫`, nhãn `Traveloka · bạn dán lúc ...`).
  - Kiểm tra validation `POST /api/prices/manual`: payload sai trả `400`, payload > 200 KB trả `413`.
  - Mobile 390px: không tràn ngang (`390/390`), mở bottom sheet lịch không bị Leaflet đè (`map-frame` `isolation: isolate`, `z-index: 1`; `dp-backdrop: 1200`; `dp-pop: 1210`).
  - Không lỗi JS (`pageErrors: []`). Đã tắt máy chủ mở để kiểm thử.
