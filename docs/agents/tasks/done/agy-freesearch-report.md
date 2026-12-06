# Báo cáo nâng cấp tra vé tự do & nhiều chặng (`#ve-may-bay`)

## 1. Tóm tắt thay đổi
- **`server.mjs`**:
  - Thêm endpoint `GET /api/places?term=...` proxy tới `https://autocomplete.travelpayouts.com/places2?term=<term>&locale=en&types[]=city&types[]=airport` (không cần token), kiểm tra `term` 1–40 ký tự, cache 24 giờ, timeout 8 giây, trả tối đa 8 phần tử `[{ code, type, name, city_name, country_name }]` có mã IATA 3 chữ in hoa.
  - Thêm tham số `oneway=1` cho `GET /api/flights/dates` để tìm vé một chiều rõ ràng (`one_way=true`, bỏ `return_at`).
  - Giữ và áp dụng chặt kiểm tra mã IATA 3 chữ in hoa (`^[A-Z]{3}$`) và `origin !== destination` trên cả `/api/flights/dates` và `/api/flights/calendar`.
- **`data/places-vi.js`**:
  - Thêm bảng bí danh tiếng Việt cho các thành phố/sân bay phổ biến (Việt Nam, Đài Loan, Nhật Bản, Hàn Quốc, Đông Nam Á, Trung Quốc, Châu Âu, Úc, Mỹ, Trung Đông), kèm hàm bỏ dấu tiếng Việt (`strip`), ánh xạ tên quốc gia tiếng Việt (`countryVi`) và định dạng hiển thị `Osaka (OSA) · Nhật Bản`.
- **`index.html` & `css/flights.css`**:
  - Thay `<select>` cố định bằng ô combobox truy cập được (`role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, `role="listbox"`), nút đảo chiều đi/đến (`#flSwap`), và bộ chọn kiểu chuyến **Khứ hồi / Một chiều / Nhiều chặng**.
  - Bổ sung biểu mẫu và giao diện kết quả cho chế độ **Nhiều chặng** (2–5 chặng), giữ đúng token CSS `:root` của `css/app.css`, `focus-visible`, `forced-colors`, không dùng emoji làm icon, tương thích 390px không tràn ngang.
- **`js/flights.js`**:
  - Triển khai combobox debounce 250ms, điều hướng phím mũi tên lên/xuống, Enter, Esc; gộp kết quả không dấu cục bộ với `/api/places`; nhận gõ thẳng mã IATA 3 chữ.
  - Mặc định lần đầu vẫn điền `HAN → TPE` và ngày chuyến đi từ `WORLD` (`24/02 – 03/03/2027`); lưu và khôi phục lựa chọn gần nhất trong `localStorage` (`ghim.flights.state.v2`).
  - Hỗ trợ lịch giá và linh hoạt ±3 ngày cho tuyến bất kỳ (cả khứ hồi và một chiều).
  - Chế độ nhiều chặng: 2–5 chặng, thêm chặng tự điền điểm đi = điểm đến chặng trước; gọi tối đa 2 yêu cầu song song (`/api/flights/dates` một chiều); khi ngày chọn chưa có dữ liệu thì tự tìm cả tháng và hiển thị ngày gần nhất kèm độ lệch ngày; tính tổng vé rẻ nhất cộng lại cùng ghi chú rõ là tổng các vé một chiều riêng lẻ.
  - Cập nhật liên kết so sánh ngoài (**Google Flights**, **Skyscanner**, **Kayak**) theo đúng tuyến/ngày người dùng nhập, cho cả toàn hành trình lẫn từng chặng.
- **`README.md`**: Cập nhật mô tả mục tra giá vé máy bay.

## 2. Kết quả kiểm tra
- **Cú pháp JS**: `node --check` đạt 6/6 tệp (`server.mjs`, `data/places-vi.js`, `js/flights.js`, `js/app.js`, `data/world.js`, `data/credits.js`).
- **API thực tế (`PORT=5196 node server.mjs`)**:
  - `GET /api/places?term=osaka`: trả 8 kết quả hợp lệ (`OSA`, `KIX`, `ITM`, `UKB`, …).
  - `GET /api/places?term=`: trả `400 bad_request`.
  - `GET /api/flights/dates?origin=TYO&destination=TPE&depart=2027-02&oneway=1`: trả dữ liệu thực từ Travelpayouts (rẻ nhất `3.784.284 ₫`, Peach `MM 511`).
  - Kiểm tra validation `origin=HAN&destination=HAN` và `origin=han`: đều trả `400 bad_request`.
- **Giao diện & ảnh chụp Playwright (1440px và 390px)**:
  - Combobox gõ `"Đài Bắc"` gợi ý `Đài Bắc (TPE) · Đài Loan`, `Tùng Sơn, Đài Bắc (TSA) · Đài Loan`; gõ `"osaka"` gợi ý `Osaka (OSA) · Nhật Bản`, `Kansai, Osaka (KIX) · Nhật Bản`, `Itami Airport, Osaka (ITM) · Nhật Bản`.
  - Thử 3 chặng `HAN → TYO (20/02/2027)`, `TYO → TPE (24/02/2027)`, `TPE → HAN (03/03/2027)`:
    - Chặng 1: Air China `CA 756` — `4.669.417 ₫` (ngày gần nhất CN 21/02, muộn 1 ngày).
    - Chặng 2: Peach `MM 627` — `3.903.002 ₫` (ngày gần nhất T6 26/02, muộn 2 ngày).
    - Chặng 3: chưa có dữ liệu tháng 3/2027, hiển thị rõ trạng thái và 3 link so sánh ngoài.
    - Tổng hiển thị: `8.572.419 ₫` (2/3 chặng) kèm ghi chú vé một chiều riêng lẻ.
  - Không tràn ngang (`scrollWidth <= clientWidth`) ở cả 1440px và 390px; không có lỗi JS (`pageerror = 0`).
  - Đã tắt máy chủ `server.mjs` sau khi hoàn tất kiểm tra.
