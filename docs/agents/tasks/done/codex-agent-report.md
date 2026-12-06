# Báo cáo T6 và T8 phần máy — 06/12/2026

## Đã làm

- Thêm `lib/browser-agent.mjs`: Agy mặc định, Claude là lựa chọn cũ; prompt truyền bằng một argv, không qua shell. Đọc sự kiện `stream-json`, lấy response, tổng token, thời gian và bước. Timeout gọi `taskkill /PID ... /T /F` trên Windows để dừng cả cây tiến trình đã mở.
- Traveloka dùng prompt Playwright đã kiểm chứng: không gọi `browser_snapshot`, chỉ đọc tối đa 15.000 ký tự `innerText`. Vietjet dùng `browser_evaluate` để tìm và điền form, không snapshot, chỉ bấm tìm chuyến và đọc giá; giữ cấm đăng nhập, chọn vé và thanh toán.
- Ghi engine, token, `cost_usd: null` cho Agy. Giao diện hiện Agy · Gemini, số lượt và token, không hiện USD cho Agy. `chay-ghim.cmd` mặc định bật Agy; công tắc giao diện vẫn tắt được nguồn.
- Thêm poller phần máy, giới hạn 20 lượt agent/ngày, chạy tuần tự mỗi 30 giây, `--once`, `--mock`; hợp đồng JSON trong `docs/agent-queue-contract.md`. Chưa có endpoint cloud trong phạm vi việc này.

## Kiểm tra

- `node --check` toàn bộ JS/MJS ngoài dependency và bản build: đạt.
- `npm.cmd test`: 23/23 đạt (PowerShell chặn `npm.ps1`, nên dùng `npm.cmd`).
- `node worker/agent-poller.mjs --once --mock`: `ok`, không liên hệ cloud.
- Server cổng 5182 với `LIVE=0`, `TRAVELOKA_AGENT=1`, `BROWSER_AGENT=agy`, `BROWSER_AGENT_MOCK=1`; POST `/api/traveloka/refresh` cho HAN–TPE 25/02/2027: job `done`, `engine: agy`, 1 chuyến mẫu, `cost_usd: null`, 0 token. Server đã tắt.
- Ảnh giao diện dòng trạng thái: [1440 px](agent-status-1440.png), [390 px](agent-status-390.png).

## Cần kiểm chứng thật ở lượt Claude

Sandbox này không đăng nhập được Agy. Cần chạy một lượt Traveloka và một lượt Vietjet thật bằng Agy trên máy đã kết nối Brave, kiểm tra dữ liệu và token thực. Poller cần endpoint cloud `/api/agent/next` và `/api/agent/result` ở việc sau.
