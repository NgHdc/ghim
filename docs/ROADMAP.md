# ROADMAP — ghim. (Locket cho du lịch)

Mốc cứng: **bay HAN → TPE ngày 24/02/2027**. Bản 1.0.0 phải xong trước **15/02/2027** để còn 9 ngày dùng thử trên điện thoại.
Cách làm từng đợt: xem `docs/RELEASE.md`. C = Claude (điều phối, review), X = Codex, A = Agy (`gemini-4-neon-medium`).

| Đợt | Hạn | Chủ đề |
|---|---|---|
| 0.5.0 | 06/12/2026 ✅ | Mốc đầu tiên trong git (fli, link đúng chuyến, biểu đồ giá) |
| 0.6.0 | 06/12/2026 ✅ | Đưa lên mạng, chia sẻ được |
| 0.7.0 | 06/12/2026 | Giá vé trên web (bộ cập nhật trên máy + backend Vercel cho mọi người) |
| 0.8.0 | 05/01/2027 | Locket trên điện thoại |
| 0.9.0 | 05/02/2027 | Giá vé tự động/Agy và chia sẻ album |
| 1.0.0 | 15/02/2027 | Đóng băng, mang theo chuyến đi |
| 1.0.x | 24/02–03/03 | Chỉ sửa lỗi gấp trong chuyến đi |
| 1.1+ | sau chuyến | Mở rộng thế giới (Nhật trước), album sau chuyến |

---

## 0.6.0 — Đưa lên mạng (→ 15/12)
Quyết định (06/12): **Firebase** (Hosting trước; Auth/Firestore/Storage ở 0.9), repo **NgHdc/ghim**, trang công khai hiện đầy đủ ngày bay và lịch trình.
Bản tĩnh (không cần `server.mjs`) phải tự đứng được: bản đồ, ảnh, lịch trình, khoảnh khắc chạy đủ; mục vé hiện link mở sẵn tìm kiếm + giá đã lưu, không báo lỗi khi thiếu API.

| Agent | Việc | File |
|---|---|---|
| X | Chế độ tĩnh: phát hiện không có `/api`, ẩn/đổi phần cần server, không lỗi console; script build ra `dist/` (bỏ `live/`, `lib/`, `server.mjs`, `data/*.json` riêng tư, `.env`) | `js/flights.js`, `js/price-tracker.js`, `js/datepicker.js`, `scripts/build.mjs` |
| X | Firebase Hosting: `firebase.json` (public = `dist/`), GitHub Actions deploy `main` → kênh chính, `dev` → kênh thử (preview channel) | `.github/workflows/`, `firebase.json`, `.firebaserc` |
| A | README phần "Chia sẻ", ảnh xem trước khi gửi link (Open Graph), kiểm lại ghi công ảnh | `README.md`, `index.html` (`<head>`), `credits.html` |
| C | Tạo repo, kiểm tra không lộ token/dữ liệu riêng trong `dist/`, phát hành | — |

## 0.7.0 — Giá vé trên web
- Máy cá nhân tra Google Flights, Aviasales và các agent được bật; ghi dữ liệu công khai đã làm sạch rồi đăng Firebase Hosting.
- Backend Vercel cho người truy cập tự tìm vé tuyến bất kỳ và xem lịch giá ngay trên trang công khai.
- Lịch chạy 07:30 và 19:30; trang tĩnh hiện chuyến bay, lịch giá và lịch sử.

## 0.8.0 — Locket thật trên điện thoại (→ 05/01)
| Agent | Việc | File |
|---|---|---|
| X | PWA: cài lên màn hình chính, service worker, lưu sẵn bản đồ Đài Bắc/Tân Bắc để dùng offline | `sw.js`, `manifest.webmanifest`, `js/app.js` |
| X | Chụp ảnh ngay trong app (camera điện thoại), tự ghim theo GPS/EXIF vào địa điểm gần nhất, dòng thời gian theo ngày | `js/moments.js` (mới), `css/app.css` |
| X | Xuất/nhập sao lưu khoảnh khắc (zip ảnh + JSON) | `js/backup.js` (mới) |
| A | Kiểm lại giờ mở cửa, ngày nghỉ, mẹo đi lại (MRT, EasyCard) cho từng địa điểm; thêm 5–10 quán ăn | `data/world.js`, `docs/verify-places.md` |
| C | Test thật trên điện thoại, review, phát hành | — |

## 0.9.0 — Giá vé tự động/Agy và chia sẻ album (→ 05/02)

### Giá vé tự động
| Agent | Việc | File |
|---|---|---|
| C | Chẩn đoán Agy + Playwright MCP trực tiếp (Codex không đăng nhập được Agy trong sandbox — xem `docs/agents/tasks/done/codex-agy-browser-report.md`) | — |
| X | `BROWSER_AGENT=agy\|claude`, timeout giết cây tiến trình, nhật ký token; bật lại tự cập nhật Traveloka/Vietjet | `lib/*-agent.mjs`, `server.mjs` |
| X | Báo giá giảm: đặt giá mong muốn, `track.mjs` chạy hằng ngày, thông báo khi giá chạm ngưỡng | `track.mjs`, `js/price-tracker.js` |
| A | Hướng dẫn bật Task Scheduler, giải thích các nguồn giá và giới hạn | `README.md` |
> Phần đọc giá Traveloka/Vietjet và `fli` **chỉ chạy trên máy bạn**, không đưa lên mạng (điều khiển trình duyệt của bạn, và gọi Google Flights không chính thức).

### Chia sẻ khoảnh khắc
| Agent | Việc | File |
|---|---|---|
| X | **Không bắt đăng nhập Google** (quyết định 06/12): người xem mở link là xem album, không cần tài khoản; chủ album dùng Firebase Anonymous Auth (máy tự nhận), thêm máy khác bằng mã ghép một lần; quy tắc Firestore/Storage chỉ chủ album được ghi | `js/cloud.js`, `firestore.rules`, `storage.rules` |
| X | Hoàn thiện giao diện điện thoại, hiệu năng (ảnh nén, tải lười) | `css/`, `js/app.js` |
| A | Chữ trong app, trang giới thiệu album | `index.html`, `docs/` |
| C | Rà bảo mật (quy tắc Firebase, dữ liệu cá nhân), phát hành | — |

## 1.0.0 — Mang theo chuyến đi (→ 15/02)
- Đóng băng tính năng từ 08/02. Chỉ sửa lỗi.
- X: chạy toàn bộ test + Playwright trên kích thước điện thoại. A: danh sách kiểm tra trước chuyến đi (tiếng Việt). C: thử offline hoàn toàn (chế độ máy bay), phát hành, sao lưu.

## Sau chuyến đi (1.1+)
- Thêm quốc gia chỉ bằng dữ liệu (`data/world.js`): Nhật Bản trước (người dùng muốn tìm vé Nhật → Đài).
- Album sau chuyến, xuất bản đồ hành trình thành ảnh/video.
