# CHANGELOG — ghim.

Ghi theo [Semantic Versioning](https://semver.org/lang/vi/). Mỗi phiên bản = một git tag `vX.Y.Z`.
Các mục trước 0.5.0 làm trước khi có git, nên không có tag riêng; ghi lại để biết lịch sử.

## [Chưa phát hành]

## [0.8.1] — 2026-12-06 · Trà sữa trên bản đồ
- Thêm lớp bản đồ toàn bộ quán trà sữa và quán ăn, lọc chuỗi trà sữa, mẹo gọi món và bảng độ ngọt/đá để xem từ xa.

## [0.8.0] — 2026-12-06 · Nhờ agent tìm vé, ăn gì đi đâu
- Hàng đợi agent chuyển sang Upstash Redis: máy ở nhà hỏi việc 30 giây/lần chỉ tốn 3 lệnh (Vercel Blob gói miễn phí sẽ bị khoá sau ~6 giờ).
- Kho địa điểm Đài Bắc + Tân Bắc từ OpenStreetMap (2 509 quán ăn, 1 053 quán trà sữa, 393 ảnh giấy phép mở từ Wikimedia Commons); tìm theo món tiếng Việt (mì bò, lẩu, ăn chay…) và nơi tương tự theo món.
- Ghi chú 15 chuỗi trà sữa và bảng độ ngọt/đá (`data/poi-notes-vi.json`); hướng dẫn thử cho người được mời (`docs/HUONG-DAN-THU-NGHIEM.md`).
- Bảo mật: dữ liệu agent được lọc trước khi hiện trên trang.
- Thêm hàng đợi agent cho khách có mã mời: hiển thị trạng thái chờ/đang đọc, ghép giá Traveloka vào danh sách vé và thông báo so với Google. Poller trên máy chủ có chế độ thử, thống kê PoC và tạm ngưng Vietjet 24 giờ khi bị chặn.
- Nơi muốn đi của bạn: thêm từ tìm kiếm, ghim trên bản đồ hoặc liên kết Google Maps; sửa, xoá có hoàn tác và chuyển thiết bị bằng tệp JSON. Ảnh riêng lưu trên thiết bị.
- Khám phá địa điểm: tìm theo tên, món ăn và loại địa điểm; gợi ý quán ăn/trà sữa gần đây, nơi tương tự trên bản đồ, lưu và chỉ đường.

## [0.7.0] — 2026-12-06 · Giá vé trên web cho mọi người
- Backend https://ghim-api.vercel.app (Vercel Hobby): ai cũng tìm được tuyến bất kỳ trên ghim-travel.web.app (ví dụ NRT→TPE 21 chuyến), lịch giá Google + Aviasales; giới hạn 20 lượt/10 phút; CORS chỉ ghim-travel.
- Hướng dẫn sử dụng `docs/HUONG-DAN.md` (Agy), kế hoạch việc `docs/PLAN.md`.
- Sửa bộ cập nhật deploy lỗi `spawn EINVAL` trên Windows.
- Thêm bộ cập nhật giá trên máy, JSON công khai cho Firebase Hosting, lịch chạy tùy chọn và giao diện tĩnh hiện chuyến bay, lịch giá, biểu đồ.
- Thêm backend Vercel để mọi người tự tìm vé và lịch giá trên web; chế độ cloud dùng chung logic Google Flights với bản máy, chỉ cho phép API đọc và giữ token Aviasales trên máy chủ.

## [0.6.0] — 2026-12-06 · Lên mạng: https://ghim-travel.web.app
- Deploy Firebase Hosting, site `ghim-travel` (project `cineview-wq8bx`).
- Bản tĩnh cho Firebase Hosting: bản đồ, lịch trình, ảnh, khoảnh khắc và giá lưu trên trình duyệt.
- Tìm vé ở bản tĩnh mở sẵn Google Flights, Skyscanner, Traveloka và Vietjet theo tuyến/ngày; gợi ý địa điểm dùng dữ liệu tiếng Việt khi thiếu API.
- Thêm script build có tự kiểm dữ liệu riêng, máy chủ thử bản tĩnh, số phiên bản chân trang và quy trình deploy main/dev.

## [0.5.0] — 2026-12-06 · Mốc đầu tiên trong git
Tổng hợp mọi thứ đã làm từ 04/12 đến 06/12/2026.

### Giá vé tốt hơn
- Nguồn Google Flights chính đổi sang thư viện `fli` (punitarani/fli): 15 chuyến/ngày cho HAN→TPE (trước ~6), có đủ Vietjet bay thẳng.
- Lịch giá đủ mọi ngày trong tháng (`/api/live/dates`), cả một chiều và khứ hồi theo số đêm; `fast-flights` giữ làm dự phòng.
- Nút "Xem và đặt" mở **đúng chuyến** trên Google Flights (trang tóm tắt hành trình + giá), không còn mở trang tìm chung.

### Đã có từ trước (chưa có tag)
- **0.4 · Theo dõi giá** — `js/price-tracker.js`: biểu đồ giá theo ngày đi và theo thời gian, nhiều nguồn, bảng số liệu; lưu `data/price-history.json`; `track.mjs`; dán giá Traveloka/Vietjet; khung tự cập nhật Traveloka/Vietjet qua trình duyệt (đang tắt, `TRAVELOKA_AGENT=0`).
- **0.3 · Vé máy bay** — `server.mjs` (Travelpayouts/Aviasales, token trong `.env`), tìm tự do mọi điểm đi/đến, nhiều chặng, bộ chọn ngày kiểu Việt Nam (ngày/tháng), giờ bay, bộ lọc, sắp xếp, nguồn Google Flights trực tiếp (`live/live_flights.py`).
- **0.2 · Bản đồ + Locket** — `index.html`, Leaflet + OpenStreetMap, ghim địa điểm Đài Bắc/Tân Bắc, lịch trình theo ngày 24/02–03/03/2027, khoảnh khắc ảnh lưu IndexedDB; dữ liệu `data/world.js` mở rộng ra thế giới được.
- **0.1 · Ý tưởng** — `taipei-gallery.html` (bản gốc, giữ nguyên), 33 ảnh Wikimedia Commons có ghi công (`credits.html`).
