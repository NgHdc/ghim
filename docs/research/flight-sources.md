# Nguồn giá vé máy bay: so sánh (06/12/2026)

Mục tiêu: giá đúng từng ngày (live), tra tự do, nhiều chặng, theo dõi giá theo thời gian.

| Nguồn | Giá đúng ngày | Chi phí | Điều kiện | Ghi chú |
|---|---|---|---|---|
| **fast-flights** (Python, đọc Google Flights) — đang dùng | Có (đã thử: HAN→TPE 24/02/2027 một chiều 4.065.329 đ, khứ hồi 24/02–03/03 6.228.706 đ) | Miễn phí | Không cần đăng ký | Không chính thức, trái điều khoản Google; có thể hỏng khi Google đổi trang hoặc bị chặn nếu gọi nhiều. Chỉ dùng cá nhân, cache 30 phút, ≥ 3 giây/lượt. https://github.com/AWeirdDev/flights |
| **Aviasales Data API** (Travelpayouts) — đang dùng | Không: chỉ giá người dùng tìm trong ~48 giờ, nhiều ngày trống | Miễn phí | Đăng ký Travelpayouts | Tốt cho lịch giá tháng, gợi ý ngày gần nhất. https://support.travelpayouts.com/hc/en-us/articles/203956163 |
| **Aviasales Flight Search API** (live) | Có, kể cả nhiều chặng | Miễn phí (hoa hồng) | Dự án ≥ 50.000 người dùng/tháng, phải được duyệt; cấm tự động thu thập kết quả | Không phù hợp lúc này. https://support.travelpayouts.com/hc/en-us/articles/30565016140434 |
| **SerpApi** (Google Flights qua API) | Có, thêm `price_insights` (giá thấp nhất, mức giá, khoảng giá thường gặp) và Google Flights Calendar API | Free 250 lượt/tháng; $25/tháng 1.000 lượt | Đăng ký, có API key | Ổn định, hợp pháp hơn tự cào (họ chịu rủi ro). Hợp làm nguồn dự phòng khi fast-flights hỏng, và cho "giá đang cao/thấp so với thường lệ". https://serpapi.com/pricing · https://serpapi.com/google-flights-price-insights · https://serpapi.com/google-flights-calendar-api |
| **SearchApi.io** (Google Flights) | Có | Chỉ tính lượt thành công; gói vào khoảng $40/tháng (số liệu bên thứ ba, chưa xác minh) | Đăng ký, không cần thẻ khi thử | Tương tự SerpApi. https://www.searchapi.io/google-flights-api |
| **Duffel** | Có, giá trực tiếp từ hãng, đặt được vé | Có môi trường thử (sandbox); giá gói chưa rõ, các nguồn mâu thuẫn | Tài khoản doanh nghiệp | Hướng tới bán vé, nặng cho dự án cá nhân. https://duffel.com/docs/api/offer-requests |
| **Kiwi Tequila** | Có | — | Đã đóng đăng ký công khai (chỉ đối tác) | Không dùng được. https://ignav.com/docs/kiwi-tequila-alternative |
| **Amadeus Self-Service** | — | — | Đã đóng 07/2026 | Không dùng được. https://www.phocuswire.com/amadeus-shut-down-self-service-apis-portal-developers |
| **Traveloka / Trip.com** | — | — | Không có API công khai; điều khoản cấm cào | Chỉ dùng link mở sẵn tìm kiếm + người dùng tự nhập giá. |

## Đề xuất
1. Chính: fast-flights cho giá đúng ngày (đang tích hợp).
2. Phụ: Aviasales Data API cho lịch giá cả tháng và gợi ý ngày gần nhất.
3. Dự phòng tuỳ chọn: SerpApi (gói miễn phí 250 lượt/tháng) — cắm vào cùng giao diện nguồn khi fast-flights lỗi; dùng `price_insights` để nói "giá hiện tại thấp/thường/cao".
4. Theo dõi giá theo thời gian: tự lưu lịch sử (track.mjs) từ fast-flights + Aviasales, 1–2 lượt/ngày cho vài tuyến — tránh gọi Google nhiều.

## Verified lessons (agents: read BEFORE any web search)
| Date | Source | Finding | Verified? |
| --- | --- | --- | --- |
| 2026-12-06 | PyPI `flights==0.11.1` (fli) | Google Flights internal API; `SearchFlights().build_flight_booking_url(item, currency="VND", language="vi")` → exact-flight `/travel/flights/booking?tfs=` URL. ~0.5 s/search, works on Vercel. Primary source. | yes |
| 2026-12-06 | fast-flights 3.1.0 | Kept as fallback only. | yes |
| 2026-12-06 | Traveloka via Agy + Playwright MCP (Brave extension) | Works read-only: NO `browser_snapshot` (page too big → hang); `browser_wait_for` 12 s, then `browser_evaluate` scroll + `innerText.slice(0,15000)`. ~29k tokens, ~1 min, 10 flights. | yes |
| 2026-12-06 | vietjetair.com | AWS WAF + CAPTCHA blocks the agent (cost 85k tokens). Never try to bypass. Default OFF; only with `AGENT_ALLOW_VIETJET=1`; auto-disable 24 h after a `blocked`. | yes |
| 2026-12-06 | Vercel Python | Needs `[tool.vercel] entrypoint = "app:app"` in pyproject. Free; Blob store `ghim-queue` (private) used instead of Upstash. | yes |

## Traps
- Node on Windows cannot `spawn` a `.cmd` directly (EINVAL): go through `cmd.exe /d /c`.
- Git Bash mangles `/c` args and backslash env paths: `MSYS_NO_PATHCONV=1`, forward slashes.
- Python printing Vietnamese on Windows: `PYTHONUTF8=1`.
- Codex sandbox cannot authenticate Agy: use mocks (`BROWSER_AGENT_MOCK=1`); the lead runs real agent passes.
| 2026-12-06 | Vercel Blob Hobby pricing (vercel.com/docs/vercel-blob/usage-and-pricing) | Included: 10,000 Simple ops (head/URL read on cache MISS), 2,000 Advanced ops (put, copy, **list**); delete free. Over the limit → Blob unusable for 30 days. T-008a queue does ~3 Advanced ops per worker poll (cleanup list + list + worker_last_seen put) → limit hit after ~6 h of 30 s polling. Never list/put on a polling path. | yes |
