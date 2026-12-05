# Báo cáo backend cloud — 06/12/2026

## Thay đổi

- `cloud/` là dự án Vercel Python 3.12+ riêng, dùng FastAPI, `flights==0.11.1` và `fast-flights==3.1.0`. Logic Google Flights gốc đã chuyển sang `cloud/ghim_flights_core.py`; dịch vụ `live/live_flights.py` của bản máy nhập lại module này, không có hai bản sao logic.
- Cloud có `/api/flights/status`, `/api/live/status`, `/api/live/search`, `/api/live/dates`, `/api/flights/dates`, `/api/flights/calendar`, `/api/places`. Các API ghi, worker và Traveloka không được khai báo, trả 404. Token Travelpayouts chỉ đọc từ biến môi trường và dùng trong lời gọi máy chủ.
- Kiểm tra mã IATA, ngày, giới hạn 330 ngày, tối đa 3 chặng cloud và 62 ngày lịch; CORS theo origin đã chỉ định; cache instance + CDN; giới hạn lượt tìm theo IP; timeout Google 25 giây mỗi lời gọi.
- Frontend dò API cloud trước trên Firebase, API cùng origin trước trên máy, rồi mới về chế độ tĩnh. Giá đã xuất bản từ `public-prices.json` vẫn hiện theo tuyến/ngày; giá nhập tay trên cloud lưu ở localStorage. Các nút cập nhật trên máy bị ẩn ở chế độ cloud.

## Kiểm tra

- `npm test`: 20/20 đạt; `cloud/` unittest: 5/5 đạt; `node --check` cho các JS đã sửa đạt; `git diff --check` đạt.
- `scripts/check-static.mjs` với cloud tắt tạm trong bản `dist/`: cả 1440px và 390px không có lỗi console, request lỗi hoặc 404; giá đã đăng, giá trong bộ chọn ngày và biểu đồ vẫn hiện. Sau test đã build lại `dist/` với URL cloud mặc định.
- API cloud cục bộ cổng 5183: HAN→TPE 24/02/2027 một chiều trả 15 chuyến từ `fli`, HTTP 200. Giao diện trình duyệt: HAN→TPE 15 vé, NRT→TPE 21 vé; lịch giá trong bộ chọn ngày có giá; 0 lỗi console ở 1440px và 390px.
- Thử cloud không có token bằng API giả lập: nhãn `Aviasales: chưa có token.` hiện gọn, giá Vietjet đã đăng cho đúng tuyến/ngày hiện trong kết quả, không có lỗi trang.
- Bản máy cổng 5186 với `LIVE=0`: nhận chế độ local, nút worker hiện, nhãn cloud ẩn, 0 lỗi console. Đã dùng preload tạm chặn việc đọc `.env` trong lần chạy thử này. Cả ba server thử đã tắt.
- Không triển khai Vercel hoặc Firebase thật. `data/config.js` đang dùng URL mặc định `https://ghim-api.vercel.app`; cần cập nhật theo URL dự án Vercel thực tế trước khi Claude deploy.

## Ảnh thử giao diện

| Màn hình | 1440px | 390px |
|---|---|---|
| HAN→TPE | [desktop](static-screenshots/cloud-han-tpe-1440.png) | [mobile](static-screenshots/cloud-han-tpe-390.png) |
| NRT→TPE | [desktop](static-screenshots/cloud-nrt-tpe-1440.png) | [mobile](static-screenshots/cloud-nrt-tpe-390.png) |
| Bộ chọn ngày | [desktop](static-screenshots/cloud-calendar-1440.png) | [mobile](static-screenshots/cloud-calendar-390.png) |

## Giới hạn còn lại

- Cache và rate limit trong instance không chia sẻ giữa các instance Vercel; cần bật thêm Vercel Firewall theo README.
- Google Flights qua `fli` là nguồn không chính thức. Kết quả có thể thay đổi hoặc bị chặn; frontend vẫn cung cấp liên kết tìm kiếm đã điền sẵn.
- Chưa thử deployment thật hoặc token Travelpayouts trên Vercel. Test local có token từ môi trường sẵn có; nhánh không chứa token.
