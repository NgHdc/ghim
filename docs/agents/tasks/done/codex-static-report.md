# Báo cáo bản tĩnh 0.6.0

## Kết quả

- Nhánh: `agent/codex-static`. Bản build đọc `VERSION` hiện là `0.5.0`; chưa nâng phiên bản phát hành.
- Trang tĩnh dò API một lần. Khi thiếu máy chủ, form vé vẫn tìm được và hiện bốn liên kết theo tuyến/ngày; gợi ý địa điểm lấy từ `data/places-vi.js`. Giá thủ công lưu ở `localStorage` và biểu đồ hiện dữ liệu đó.
- Firebase Hosting dùng `dist/`; push `main` triển khai live, push `dev` triển khai preview channel `next` trong 7 ngày. Chưa deploy hay tạo secret.
- Liên kết Vietjet theo tuyến/ngày trong kết quả dùng tìm Vietjet qua Google Flights. Trang Vietjet chính thức vẫn có ở hàng so sánh; chưa xác minh được deep link chính thức điền sẵn tuyến/ngày.

## Kiểm tra

- `node --check` tất cả JS/MJS nguồn: đạt.
- `npm test`: 14/14 đạt.
- `live/.venv/Scripts/python -m py_compile live/live_flights.py`: đạt.
- `npm run build`: đạt, 52 tệp. Bước tự kiểm không thấy JSON riêng hay chuỗi giống token.
- Chrome/Playwright ở 1440 và 390 px: trang chủ, bản đồ, mục vé sau khi tìm HAN → TPE ngày 24/02/2027. Mỗi kích thước có 4 nút kết quả, 4 gợi ý khi gõ “Đài”, giá nhập tay xuất hiện trong danh sách và biểu đồ. 0 lỗi console, 0 request thất bại, 0 phản hồi 404. Chi tiết: [static-browser-results.json](static-browser-results.json).
- Server `PORT=5186 LIVE=0 TRAVELOKA_AGENT=0 node server.mjs`: form vé và nút cập nhật Aviasales hiện, dòng chế độ tĩnh ẩn, 0 page error. Đã tắt hai server thử trên 5186/5187.

Ảnh chụp:

| Kích thước | Trang chủ | Bản đồ | Vé sau tìm kiếm |
|---|---|---|---|
| 1440 | [PNG](static-screenshots/1440-home.png) | [PNG](static-screenshots/1440-map.png) | [PNG](static-screenshots/1440-flights.png) |
| 390 | [PNG](static-screenshots/390-home.png) | [PNG](static-screenshots/390-map.png) | [PNG](static-screenshots/390-flights.png) |

## Nội dung `dist/`

```text
credits.html
index.html
taipei-gallery.html
version.json
assets/img/beitou-1.jpg
assets/img/beitou-2.jpg
assets/img/beitou-3.jpg
assets/img/credits.json
assets/img/dadaocheng-1.jpg
assets/img/dadaocheng-2.jpg
assets/img/dihua-1.jpg
assets/img/dihua-2.jpg
assets/img/dihua-3.jpg
assets/img/eslite-1.jpg
assets/img/jiufen-1.jpg
assets/img/jiufen-2.jpg
assets/img/jiufen-3.jpg
assets/img/shifen-1.jpg
assets/img/shifen-2.jpg
assets/img/shifen-3.jpg
assets/img/t101-1.jpg
assets/img/t101-2.jpg
assets/img/t101-3.jpg
assets/img/tamsui-1.jpg
assets/img/tamsui-2.jpg
assets/img/tamsui-3.jpg
assets/img/xiangshan-1.jpg
assets/img/xiangshan-2.jpg
assets/img/xiangshan-3.jpg
assets/img/ximen-1.jpg
assets/img/ximen-2.jpg
assets/img/ximen-3.jpg
assets/img/yang-1.jpg
assets/img/yang-2.jpg
assets/img/yang-3.jpg
assets/img/yongkang-1.jpg
assets/img/yongkang-2.jpg
css/app.css
css/datepicker.css
css/flights.css
css/price-tracker.css
data/credits.js
data/places-vi.js
data/world.js
js/api-mode.js
js/app.js
js/datepicker.js
js/flights.js
js/paste-parser.js
js/price-tracker.js
js/version.js
```
