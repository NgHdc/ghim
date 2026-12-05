# Chẩn đoán Agy cho tác nhân đọc giá vé

Ngày kiểm tra: 2026-12-06. Phạm vi: chỉ đọc cấu hình, mã và log; một lượt Agy tối giản với `gemini-4-neon-medium`. Không mở Traveloka hoặc Vietjet trong lượt mới.

## Kết quả

Agy **chưa chạy ổn định**, nên chưa đổi `BROWSER_AGENT` hay mặc định đang dùng Claude. Không có kết quả giá, token hoặc thời gian cho lượt tra `HAN → TPE` ngày `2027-02-25` qua Agy; server test cổng 5188 không được khởi động.

Ba lượt Traveloka đã có trước đó đều kết thúc vì `print_timeout` sau 5–6 phút, phản hồi rỗng và khoảng 23–35 nghìn token. Ví dụ conversation `73f775f8-a303-40d4-89c6-4a03b455bedb` dùng **23.210 token**, `duration_seconds=295,52`, `status=ERROR`, `response=""`. Log CLI của conversation này ghi xác thực im lặng thành công, tạo conversation, gửi prompt, rồi timeout sau 5 phút. Log không ghi chi tiết từng lời gọi MCP, nên **không đủ bằng chứng để xác định** nó đứng ở quyền công cụ, khởi động MCP, thao tác trình duyệt hay xử lý trang Traveloka. Việc gọi trực tiếp Playwright MCP thành công chỉ xác nhận MCP hoạt động ngoài Agy.

Lượt thử mới dùng prompt chỉ yêu cầu `browser_navigate https://example.com`, `browser_close`, trả `DONE`, với `--output-format stream-json`, `--print-timeout 90s` và `--log-file` riêng. Agy không chạy prompt: `silent auth failed`, yêu cầu OAuth tương tác rồi hết 60 giây chờ. Kết quả stream có `status=ERROR`, `num_turns=0`, `total_tokens=0`, `error="authentication failed or timed out"`. Log còn ghi không thể ghi `hub_status.json.tmp` trong thư mục MCP của Agy vì `Access is denied`. Vì vậy nguyên nhân **của lượt mới** là phiên xác thực Agy không còn dùng được trong môi trường chạy hiện tại; cảnh báo quyền ghi có thể là vấn đề phụ và chưa được chứng minh là nguyên nhân ba lượt treo trước.

`agy -p --help` xác nhận có `--output-format stream-json`, `--log-file`, `--mode` và `--dangerously-skip-permissions`. Không dùng cờ bỏ qua quyền vì chưa có bằng chứng lượt trước chờ phê duyệt.

## Đề xuất tiếp tục

1. Khôi phục đăng nhập Agy bằng phiên tương tác do người dùng kiểm soát, trong môi trường có quyền ghi dữ liệu Agy. Kiểm tra lại lượt `example.com` và xác nhận `DONE` cùng `browser_close` trong stream trước khi mở trang vé.
2. Chạy Agy với `stream-json` và log riêng cho một lượt Traveloka đọc giá, tối đa 4 phút. Xem sự kiện công cụ cuối cùng để phân biệt chờ quyền, MCP hay trang web. Nếu cần, dùng prompt yêu cầu `browser_evaluate` lấy `document.body.innerText` đã giới hạn ký tự, tránh snapshot quá lớn; giữ quy tắc dừng khi gặp CAPTCHA/chặn.
3. Chỉ sau khi Agy hoàn thành ổn định mới thêm lựa chọn `BROWSER_AGENT=agy|claude`, xử lý JSON và token, timeout giết cây tiến trình, đổi giao diện, chạy test và hai lượt tra giá đầu cuối theo yêu cầu.

Không sửa `.env` hoặc `.env.example`, không đổi mã nguồn, không khởi động server và không tắt tiến trình người dùng.
