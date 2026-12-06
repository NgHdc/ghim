# Báo cáo: Bộ chọn ngày tiếng Việt (`datepicker`) cho mục Vé máy bay

## 1. Tóm tắt thay đổi
- **Component dùng chung mới**:
  - `js/datepicker.js`: xuất `window.createDatePicker(el, { mode: 'single' | 'range', min, value, endValue, onChange, priceLoader, label, placeholder, triggerId, describedBy })`.
  - `css/datepicker.css`: dùng hoàn toàn token màu/chữ `:root` của `css/app.css`, hỗ trợ `focus-visible`, `prefers-reduced-motion`, `forced-colors`, không dùng emoji làm icon, không dùng `transition: all`.
- **Tích hợp vào mục `#ve-may-bay`**:
  - `index.html`: thêm icon SVG `#i-calendar`, nạp `css/datepicker.css` và `js/datepicker.js`, thay `<input type="date">` của ngày đi/ngày về thành ô nút gộp (`#flDatePicker`) kèm `<input type="hidden" id="flDepart">` và `<input type="hidden" id="flReturn">` giữ giá trị ISO `YYYY-MM-DD`.
  - `css/flights.css`: cập nhật `.fl-date-pair` sang 1 cột gọn trên cả desktop và mobile 390px; nới cột ngày chặng ở chế độ nhiều chặng (`13.5rem`).
  - `js/flights.js`:
    - Thay toàn bộ `<input type="date">` ở cả **Khứ hồi**, **Một chiều**, và **Nhiều chặng**.
    - Khứ hồi dùng một nút gộp dạng `24/02 – 03/03/2027 · 7 đêm`; một chiều và từng chặng dùng dạng `T4, 24/02/2027`.
    - Nạp giá lịch rẻ nhất theo ngày từ `/api/flights/calendar?origin=&destination=&month=` khi máy chủ khả dụng, đệm theo tuyến+tháng và chống gọi trùng; ngày rẻ nhất trong tháng tô nhấn nhẹ, kèm ghi chú `Giá một chiều tham khảo (Aviasales)`.
    - Chặng sau trong chế độ nhiều chặng tự động khoá (`min`) mọi ngày trước chặng trước.
    - Giữ nguyên tương thích với `localStorage`, nút so sánh (Google Flights, Skyscanner, Kayak), `/api/live/...` và ngày mặc định theo quốc gia (`24/02 – 03/03/2027`).

## 2. Tính năng & Truy cập
- **Giao diện phản hồi**:
  - Desktop (`> 600px`): popover đặt dưới ô kích hoạt (tự lật lên nếu sát đáy màn hình), hiển thị 2 tháng cạnh nhau (`Tháng 2, 2027`, `Tháng 3, 2027`), tuần bắt đầu từ `T2`.
  - Mobile (`≤ 600px`): bottom sheet toàn chiều ngang, 1 tháng, hỗ trợ vuốt ngang đổi tháng và nút mũi tên.
- **Chọn ngày & gõ tay**:
  - Khứ hồi: chọn lần 1 = ngày đi, rê chuột/di chuyển bàn phím xem trước dải, chọn lần 2 = ngày về (bấm ngày trước ngày đi sẽ đặt lại ngày đi).
  - Ô **Nhập ngày** chấp nhận `24/02/2027`, `24/2/27`, `24-02-2027`, `24.02` (năm gần nhất trong tương lai) hoặc khoảng `24/02/2027 - 03/03/2027`; báo lỗi rõ qua `role="alert"` khi sai.
  - Nút `Hôm nay`, `Xoá`, `Xong`; phím `Esc` và bấm ra ngoài đóng lịch và trả focus về nút kích hoạt.
- **Truy cập (A11y)**:
  - Lưới `role="grid"`, ô ngày là `<button>` kích thước `43×44px` (`≥ 40px`) với `aria-label` đầy đủ (ví dụ: `"Thứ Hai, 1 tháng 2 năm 2027, giá khoảng 2,7 triệu, rẻ nhất tháng"`).
  - Hỗ trợ đầy đủ phím mũi tên, `Home`/`End`, `PageUp`/`PageDown`, `Enter`/`Space`.

## 3. Kết quả kiểm tra
- `node --check` cho toàn bộ `js/*.js` và `server.mjs`: **đạt** (0 lỗi cú pháp).
- Chạy `PORT=5194 LIVE=0 node server.mjs` và kiểm thử tự động bằng Playwright (Chrome):
  - **Không còn `<input type="date">`** trong `#ve-may-bay` (cả khứ hồi, một chiều và nhiều chặng).
  - **Desktop 1440px**: nút đóng hiển thị `24/02 – 03/03/2027 · 7 đêm`; mở lịch hiện 2 tháng cạnh nhau, có giá dưới ngày (`2,7tr`, `4,8tr`, `3,3tr`…), tô nhấn ngày rẻ nhất tháng và hiện ghi chú Aviasales.
  - **Mobile 390px**: bottom sheet rộng `390px`, 1 tháng, không tràn ngang (`overflowX: false`), hiện giá dưới ngày.
  - **Bàn phím**: focus `2027-02-24` → `Enter` → `ArrowDown` (`2027-03-03`) → `Enter` cập nhật đúng `#flDepart`, `#flReturn` và nhãn `24/02 – 03/03/2027 · 7 đêm`; `Esc` đóng lịch và trả focus về `#flDateBtn`.
  - **Gõ tay**: `31/02/2027` báo lỗi rõ; `24/2/27` và `03-03-2027` áp dụng đúng giá trị ISO.
  - **Nhiều chặng**: chặng 2 khoá chọn ngày trước ngày bay của chặng 1 (`leg2PrevDisabled: true`).
  - **Console**: 0 lỗi JS/runtime; đã tắt máy chủ kiểm thử sau khi hoàn tất.
