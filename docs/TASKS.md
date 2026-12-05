# TASKS — kế hoạch việc theo agent (cập nhật 06/12/2026)

Quy ước: C = Claude (điều phối, review, deploy, phát hành) · X = Codex · A = Agy (`gemini-4-neon-medium`) · U = bạn.
Mỗi việc = một nhánh `agent/<agent>-<việc>`. Codex làm trong thư mục chính; Agy làm trong **git worktree riêng** (`../Drem_Gallery-agy`) để hai agent không giẫm file của nhau.
Trạng thái: ⏳ đang chạy · ⬜ chờ · ✅ xong.

## Đợt 0.7.0 — Giá vé trên web (mục tiêu: 08/12)
| # | Ai | Việc | Phụ thuộc | Xong khi |
|---|---|---|---|---|
| T1 | X ✅ | Backend Vercel `cloud/` (fli + Aviasales, CORS, cache, giới hạn lượt), frontend tự chọn API: máy → Vercel → tĩnh | — | test xanh, chụp màn hình, báo cáo `docs/codex-cloud-report.md` |
| T2 | A ✅ | `docs/HUONG-DAN.md`: hướng dẫn cho người xem web (tìm vé, đọc giá, giới hạn) và cho chủ máy (`chay-ghim.cmd`, đăng giá lên web, dán giá Traveloka), hỏi đáp | — (chạy song song T1, worktree riêng) | file tiếng Việt rõ ràng, không bịa tính năng |
| T3 | C ✅ | Review T1 → gộp `dev`; deploy Vercel `ghim-api` + biến `TRAVELPAYOUTS_TOKEN`; chạy bộ cập nhật đăng giá; deploy Firebase; thử HAN→TPE và NRT→TPE trên ghim-travel.web.app | T1 | trang công khai tìm được tuyến bất kỳ, 0 lỗi console |
| T4 | C+U ⬜ (bị chặn tự cài — bạn chạy lệnh, xem README) | Hỏi bạn rồi mới cài lịch chạy 07:30/19:30 (`scripts/install-schedule.ps1`) | T3 | tác vụ Windows chạy được một lượt |
| T5 | C ✅ | Gộp T2, phát hành **v0.7.0** (CHANGELOG, tag, push) | T2, T3 | tag trên GitHub |

## Đợt 0.8.0 — Agent tìm vé, bản thử cho chị (mục tiêu: 15/12)
| # | Ai | Việc | Phụ thuộc | Xong khi |
|---|---|---|---|---|
| T6 | X ⬜ | `lib/browser-agent.mjs`: `BROWSER_AGENT=agy\|claude` (mặc định agy), cách đọc đã kiểm chứng (cấm browser_snapshot, đọc innerText ≤15k), `stream-json`, timeout + giết cây tiến trình, ghi token; Vietjet điền form bằng Agy; bật lại tự cập nhật trên máy | T5 | 1 lượt Traveloka + 1 lượt Vietjet thật, token thật trong báo cáo |
| T7 | C ⬜ | Tạo Upstash Redis (gói free) qua Vercel Marketplace, gắn vào `ghim-api` | T5 | biến môi trường có trên Vercel |
| T8 | X ⬜ | Hàng đợi agent: `POST /api/agent/request` (mã mời), `GET /api/agent/status`; `worker/agent-poller.mjs` trên máy (khoá bí mật riêng, 30 giây/lần); giao diện "Nhờ agent tìm thêm Traveloka/Vietjet"; ghi số liệu: thời gian, token, rẻ hơn Google bao nhiêu | T6, T7 | chị gửi yêu cầu từ điện thoại → 1–2 phút có kết quả |
| T9 | A ⬜ | Hướng dẫn 1 trang cho chị + mẫu góp ý (5 câu hỏi) | T8 (đọc giao diện) | `docs/HUONG-DAN-THU-NGHIEM.md` |
| T10 | C ⬜ | Thử đầu-cuối từ điện thoại, rà bảo mật (mã mời, khoá máy, không lộ token), phát hành **v0.8.0**, gửi link + mã mời cho chị | T8, T9 | chị dùng được |

## Đợt 0.9.0 — Locket trên điện thoại (mục tiêu: 05/01/2027)
| # | Ai | Việc |
|---|---|---|
| T11 | X | PWA cài lên màn hình chính + offline bản đồ Đài Bắc |
| T12 | X | Chụp ảnh trong app, tự ghim theo GPS/EXIF, dòng thời gian theo ngày |
| T13 | X | Xuất/nhập sao lưu khoảnh khắc |
| T14 | A | Kiểm lại giờ mở cửa/ngày nghỉ, thêm quán ăn, mẹo MRT/EasyCard (`data/world.js`) |
| T15 | C | Thử trên điện thoại thật, phát hành v0.9.0 |

## Đợt 0.10.0 → 1.0.0 (05/02 → 15/02/2027)
- Chia sẻ album không cần đăng nhập (ẩn danh + mã ghép máy), báo giá giảm, đánh giá kết quả bản thử với chị → quyết định hướng bán (nguồn chính thức/affiliate hay tiện ích chạy trên trình duyệt khách).
- 08/02 đóng băng tính năng; 15/02 phát hành 1.0.0; 24/02–03/03 chỉ sửa lỗi gấp.

## Bạn (U) cần làm
- T4: đồng ý cài lịch chạy tự động.
- T7: nếu Vercel hỏi xác nhận tạo Upstash, bấm đồng ý.
- T10: gửi link + mã mời cho chị, nhận góp ý.
- Chuyển file `vercel-recovery-codes-…txt` ra khỏi thư mục dự án.
