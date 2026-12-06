# ghim. — Sổ tay du lịch cá nhân

## Tác nhân trình duyệt trên máy

`chay-ghim.cmd` bật `TRAVELOKA_AGENT=1` và `BROWSER_AGENT=agy` theo mặc định. Agy dùng MCP Playwright trong trình duyệt của bạn để đọc giá Traveloka và Vietjet; có thể tắt từng nguồn bằng công tắc trên giao diện. Đặt `TRAVELOKA_AGENT=0` để tắt toàn bộ, hoặc `BROWSER_AGENT=claude` để dùng cách chạy Claude trước đây. `AGY_PATH` cho phép đổi đường dẫn tới `agy.exe`; mặc định là `C:/Users/Admin/AppData/Local/agy/bin/agy.exe`.

Thử không gọi Agy thật: đặt `BROWSER_AGENT_MOCK=1` rồi chạy server. Nhật ký `data/agent-runs.json` ghi engine, token và thời gian; chi phí của Agy là `null`. Poller nhận yêu cầu từ cloud nằm ở `worker/agent-poller.mjs`, hợp đồng API tại [docs/agent-queue-contract.md](docs/agent-queue-contract.md). Backend hàng đợi sẽ làm ở lượt sau.

## Cập nhật giá lên web

Máy của bạn → Google Flights / Aviasales / các nguồn được bật → `data/public-prices.json` → Firebase Hosting → người xem. Web công khai không có backend.

- Chạy tay không đăng: `npm run update-prices:dry` hoặc `npm run update-prices -- --no-deploy`.
- Chạy tay và đăng: `npm run update-prices` (cần Firebase CLI đã đăng nhập). Worker chạy `npm run build` trước khi deploy Hosting.
- Bật lịch 07:30 và 19:30: chạy PowerShell `scripts/install-schedule.ps1`; tắt lịch: `scripts/uninstall-schedule.ps1`. Các script chỉ cài hoặc gỡ tác vụ khi bạn tự chạy.
- Máy cần bật và có mạng lúc chạy; Task Scheduler sẽ chạy bù khi mở máy. Nếu máy tắt, web tiếp tục hiện dữ liệu cũ và báo giờ cập nhật.
- Google Flights lấy qua thư viện không chính thức `fli`; worker giãn cách ít nhất 3 giây giữa lượt gọi và giới hạn 15 lượt mỗi lần chạy.

## Đưa lên Firebase

1. Cài Firebase CLI bằng `npm install -g firebase-tools`, rồi chạy `firebase login`.
2. Trang chạy ở site Hosting `ghim-travel` (https://ghim-travel.web.app) trong project `cineview-wq8bx` (tài khoản đã hết hạn mức tạo project mới). Muốn chuyển sang project khác: sửa `.firebaserc`, `projectId` trong `.github/workflows/firebase-deploy.yml` và `hosting.site` trong `firebase.json`.
3. Chạy `npm run build && firebase deploy --only hosting`. Bản tĩnh trong `dist/` chỉ chứa các trang, CSS, JavaScript, ảnh và dữ liệu công khai; không chứa máy chủ hay dữ liệu giá riêng.
4. Để GitHub Actions tự triển khai, tạo service account có quyền Firebase Hosting cho project, lưu JSON key vào secret `FIREBASE_SERVICE_ACCOUNT_GHIM` của repo `NgHdc/ghim`. Push lên `main` triển khai live; push lên `dev` tạo preview channel `next` hết hạn sau 7 ngày. Cần sửa project ID trong workflow cùng lúc với `.firebaserc`.

Trên Firebase, form vé mở tìm kiếm theo tuyến/ngày ở Google Flights, Skyscanner và Traveloka. Nút Vietjet tìm chuyến Vietjet theo tuyến/ngày qua Google Flights vì trang Vietjet chưa có liên kết tìm kiếm điền sẵn được xác minh; liên kết Vietjet chính thức vẫn ở hàng so sánh. Giá nhập tay và biểu đồ nằm trong trình duyệt của từng thiết bị.

## Chạy trên máy

Chạy `npm run dev` để có đầy đủ API vé, giá trực tiếp và chức năng lưu giá trên máy chủ. Các nguồn giá cần token và dịch vụ Python như hướng dẫn bên dưới. Để xem đúng bản Firebase ở máy cá nhân, chạy `npm run build` rồi `npm run serve:static` và mở `http://localhost:5187`.

**ghim.** là một trang web sổ tay du lịch cá nhân (mặc định mở chuyến đi **Đài Loan, 24/02 – 03/03/2027**), gồm:

- **Bản đồ & lịch trình theo ngày** (Leaflet): xem đường đi từng ngày và lọc địa điểm theo danh mục.
- **Tra giá vé máy bay (tự do & nhiều chặng)**: kết hợp nguồn **Google Flights (trực tiếp)** (dịch vụ Python cục bộ trong `live/` dùng thư viện `fli` — gói PyPI `flights` — làm nguồn chính cho cả danh sách chuyến bay và lịch giá đầy đủ theo ngày, kèm `fast-flights` làm dự phòng tự động) và **Aviasales Data API** (qua `server.mjs`, dùng đối chiếu giá, gợi ý ngày gần nhất và dự phòng lịch giá), cùng gợi ý điểm đi/đến qua `/api/places` + bảng bí danh tiếng Việt không dấu (`data/places-vi.js`), và liên kết so sánh nhanh sang Google Flights, Skyscanner, Kayak.
- **Khoảnh khắc của bạn**: chụp/chọn ảnh kèm ghi chú, lưu cục bộ trên trình duyệt, hỗ trợ xuất/nhập bản sao lưu JSON.

Không dùng framework hay thư viện build; toàn bộ mã chạy trực tiếp trên trình duyệt và Node.js (không cần `npm install`).

---

## Cách mở nhanh (`index.html`)

Bạn có thể mở trực tiếp tệp `index.html` bằng trình duyệt (`file://`) để xem bản đồ, lịch trình, địa điểm và lưu khoảnh khắc.

> **Lưu ý:** Khi mở bằng `file://`, mục **Vé máy bay** sẽ không gọi được API tra giá trực tiếp (các nút so sánh sang Google Flights / Skyscanner / Kayak vẫn hoạt động bình thường). Để tra giá trực tiếp, chạy `node server.mjs`.

---

## Chạy máy chủ cục bộ (`node server.mjs`)

Yêu cầu **Node.js 22+** (không cần cài dependency).

### 1. Cấu hình `.env`

Sao chép `.env.example` thành `.env` ngay cạnh `index.html` và điền token Travelpayouts:

```env
TRAVELPAYOUTS_TOKEN=token_cua_ban
# Tuỳ chọn:
# TRAVELPAYOUTS_MARKET=vn
# PORT=5173
# MOCK=1
```

Cách lấy token: đăng ký tại [travelpayouts.com](https://www.travelpayouts.com/) → kết nối chương trình **Aviasales** → lấy API token trong trang hồ sơ API. Token chỉ được đọc ở `server.mjs` (gửi qua header `X-Access-Token`), không bao giờ trả về trình duyệt và `server.mjs` chặn phục vụ mọi tệp ẩn bắt đầu bằng dấu chấm (`.env`, `.git`, …).

### 2. Khởi chạy

```bash
# Chạy thật (mặc định http://localhost:5173)
node server.mjs

# Đổi cổng (Linux/macOS)
PORT=5198 node server.mjs

# Đổi cổng (Windows PowerShell)
$env:PORT=5198; node server.mjs
```

### 3. Chế độ dữ liệu mẫu (`MOCK=1`)

Để thử giao diện mà không cần API token:

```bash
node server.mjs --mock
# hoặc
MOCK=1 node server.mjs
```

Trên Windows PowerShell:

```powershell
$env:MOCK=1; node server.mjs
```

### 4. Nguồn Google Flights (trực tiếp — tuỳ chọn)

Aviasales Data API chỉ lưu giá người khác tìm trong 48 giờ gần nhất nên một số ngày có thể trống. Bạn có thể bật thêm dịch vụ cục bộ `live/live_flights.py` (Python 3.12) để tra giá Google Flights trực tiếp:

- **Nguồn chính (`fli` — gói PyPI `flights==0.11.1`)**: gọi thẳng API nội bộ của Google Flights, trả đầy đủ chuyến bay (một chiều, khứ hồi, nhiều chặng) và lịch giá đầy đủ từng ngày trong tháng (`/api/live/dates`, lưu đệm 6 giờ).
- **Nguồn dự phòng (`fast-flights==3.1.0`)**: tự động kích hoạt khi `fli` gặp lỗi ở `/search` (thẻ vé hiển thị nhãn `Google Flights · dự phòng`).
- **Tỷ giá dự phòng**: mặc định lấy trực tiếp theo `VND`; nếu Google trả `USD` ở endpoint nào thì tự đổi theo biến môi trường `USD_VND` (mặc định `25500`) và gắn cờ `converted: true`.

**Cài đặt mới hoặc cài lại thư viện (`live/.venv`):**

```powershell
# Tạo môi trường ảo (chỉ cần làm lần đầu)
python -m venv live/.venv

# Cài đặt / cập nhật lại theo live/requirements.txt
$env:PYTHONUTF8=1; live\.venv\Scripts\pip install -r live/requirements.txt
```

*(Trên Linux/macOS: `python3 -m venv live/.venv && live/.venv/bin/pip install -r live/requirements.txt`.)*

**Chạy:**

- Khi `live/.venv` tồn tại, `node server.mjs` sẽ **tự động bật** `live/live_flights.py` (chỉ lắng nghe `127.0.0.1:5175`, đổi cổng bằng `LIVE_PORT`) và tự tắt khi dừng `server.mjs`.
- Nếu chưa tạo `live/.venv`, `server.mjs` chỉ ghi 1 dòng thông báo và chạy bình thường với Aviasales.
- Để tắt nguồn Google Flights trực tiếp: `LIVE=0 node server.mjs` (PowerShell: `$env:LIVE=0; node server.mjs`).
- Hoặc chạy độc lập dịch vụ Python: `$env:PYTHONUTF8=1; live\.venv\Scripts\python live/live_flights.py`.

> **Cảnh báo:** Nguồn Google Flights trực tiếp sử dụng `fli` / `fast-flights` theo cách **không chính thức**. Chức năng này có thể ngừng hoạt động bất cứ lúc nào nếu Google thay đổi giao thức hoặc giới hạn truy cập. Chỉ dùng cho mục đích cá nhân với lưu lượng nhỏ (dịch vụ đã giới hạn sẵn 1 yêu cầu tại một thời điểm, cách nhau tối thiểu 3 giây, lưu đệm 30 phút cho `/search` và 6 giờ cho `/dates`).

### 5. Dán giá từ Traveloka / Vietjet / trang khác (thủ công)

Google Flights thường thiếu giá khuyến mãi của hãng giá rẻ (Vietjet…). Để so sánh đầy đủ mà **không cào dữ liệu tự động**, mục **Vé máy bay** có nút **Thêm giá từ Traveloka/Vietjet/trang khác**:

1. Bấm nút mở sẵn trang tìm kiếm (Traveloka đã điền sẵn tuyến/ngày, Vietjet, Vietnam Airlines, Trip.com…).
2. Trên trang kết quả bạn đang xem, bấm `Ctrl+A` rồi `Ctrl+C` (hoặc dùng bookmarklet sao chép chữ trang đi kèm trong hộp thoại).
3. Dán vào hộp thoại để `js/paste-parser.js` nhận diện các chuyến bay, kiểm tra/chỉnh sửa trong bảng xem trước rồi bấm **Thêm vào so sánh**. Dữ liệu được lưu vào `localStorage` theo tuyến + ngày và gửi lưu lịch sử cục bộ vào `data/price-history.json` (đã thêm vào `.gitignore`) khi chạy cùng `server.mjs`.

> **Lưu ý:** Định dạng hiển thị thực tế của Traveloka, Vietjet hay các trang đặt vé khác có thể thay đổi theo thời điểm hoặc ngôn ngữ trình duyệt. Nếu bộ phân tích nhận diện thiếu/lệch, bạn có thể sửa trực tiếp trên bảng xem trước hoặc gửi một đoạn văn bản mẫu thực tế để tinh chỉnh `js/paste-parser.js` (chạy kiểm thử bằng `node tests/paste-parser.test.mjs`).

### 6. Theo dõi lịch sử giá & biểu đồ so sánh (`#so-sanh-gia` và `track.mjs`)

Mục **Theo dõi và so sánh giá** (`#so-sanh-gia`) lưu lịch sử giá vào `data/price-history.json` (đã có trong `.gitignore`; chế độ `MOCK=1` lưu riêng ở `data/price-history.mock.json` và không chạm vào dữ liệu thật):

- **Biểu đồ 1 — Giá theo ngày đi**: so sánh giá mới nhất theo từng ngày trong tháng giữa **Google Flights**, **Traveloka**, **Aviasales** và **Hãng / Khác** (chuyển riêng giữa **Khứ hồi** và **Một chiều**, ngày thiếu dữ liệu để đứt đường, có nút **Xem dạng bảng**).
- **Biểu đồ 2 — Giá thay đổi theo thời gian**: tự hiện khi một ngày đi có từ 2 lượt kiểm tra trở lên (bấm vào một ngày trên Biểu đồ 1 để xem lịch sử của ngày đó).
- **Nhập giá thủ công**: dùng form **Thêm giá bạn thấy** (1 chuyến lẻ) hoặc nút **Dán nhiều chuyến** (hộp thoại dán văn bản). Khi mở trực tiếp bằng `file://` hoặc không có `server.mjs`, giá nhập tay được lưu vào `localStorage` và biểu đồ vẫn hoạt động.
- **Cập nhật giá bằng tay trên web**: bấm nút **Cập nhật giá Aviasales** (gọi `POST /api/prices/track`).

#### Chạy chụp giá bằng dòng lệnh (`node track.mjs`)

```bash
# Chụp giá mặc định (HAN -> TPE, tháng 2027-02 một chiều & 2027-02/2027-03 khứ hồi)
node track.mjs

# Tuỳ chọn tuyến/tháng hoặc bỏ qua Google Flights cục bộ
node track.mjs --origin=HAN --destination=TPE --month=2027-02 --return-month=2027-03 --no-google

# Thử với dữ liệu mẫu (ghi vào data/price-history.mock.json)
node track.mjs --mock
```

- `track.mjs` tự bỏ qua bản ghi trùng cùng nguồn + ngày + loại vé + giá trong vòng 6 giờ nên chạy nhiều lần mỗi ngày không làm phình tệp.
- Nếu dịch vụ Python Google Flights (`127.0.0.1:5175`) đang bật, `track.mjs` chỉ lấy tối đa **1 tuyến × 7 ngày** quanh ngày đi trọng tâm, giãn cách tối thiểu **3 giây** giữa các lượt gọi.

#### Hướng dẫn chạy `node track.mjs` hằng ngày bằng Windows Task Scheduler

*(Tự thiết lập khi bạn cần; dự án không tự tạo tác vụ hệ thống.)*

1. Mở **Task Scheduler** (tìm `Task Scheduler` trong Start Menu) → chọn **Create Basic Task…**
2. Đặt tên, ví dụ `ghim-track-flights`, chọn **Daily** và giờ chạy mong muốn (ví dụ `08:30` mỗi ngày).
3. Ở bước **Action**, chọn **Start a program**:
   - **Program/script**: đường dẫn tới `node.exe` (xem bằng lệnh `where.exe node`, thường là `C:\Program Files\nodejs\node.exe`).
   - **Add arguments**: `track.mjs` (hoặc `track.mjs --no-google` nếu chỉ muốn chụp Aviasales).
   - **Start in**: thư mục dự án, ví dụ `C:\Users\Admin\Documents\Drem_Gallery`.
4. Hoàn tất và bấm chuột phải chọn **Run** để kiểm tra thử; kết quả mới sẽ được ghi nối vào `data/price-history.json`.

---

## Backend trên Vercel

### Mời agent tìm thêm giá Traveloka

Khách có mã mời có thể bấm **Tôi có mã mời** dưới kết quả tìm vé, nhập mã rồi gửi yêu cầu. Trang kiểm tra hàng đợi mỗi 5 giây và hiển thị giá Traveloka do agent tìm được cùng danh sách vé. Mã mời lưu trong trình duyệt của khách; mã yêu cầu chỉ giữ trong tab đang mở. Yêu cầu chờ tối đa 2 giờ khi máy chủ agent tắt.

Trên máy chủ agent, đặt `AGENT_WORKER_KEY` và `CLOUD` trong môi trường (hoặc `.env`), rồi chạy `npm run agent-poller` hay nhấp đúp `chay-agent.cmd`. Dùng `node worker/agent-poller.mjs --once --mock` để thử với hàng đợi thật mà không mở trình duyệt agent. Nhật ký PoC nằm ở `out/agent-poc-metrics.json`; chạy `node worker/poc-report.mjs` để xem số lượt, tỷ lệ rẻ hơn Google, mức tiết kiệm trung bình và token trung bình. Vietjet chỉ được hỏi khi phía cloud cho phép; sau một lượt bị chặn, poller tạm ngưng Vietjet 24 giờ.

`cloud/` là dự án Vercel riêng, Root Directory đặt là `cloud`. Python 3.12+, ASGI `app:app` khai báo trong `cloud/pyproject.toml`. Sau khi liên kết dự án Vercel, triển khai bằng `cd cloud && vercel deploy --prod`. Thêm biến môi trường `TRAVELPAYOUTS_TOKEN` trong Vercel Project Settings (Production) để bật giá Aviasales; token chỉ được gửi từ máy chủ đến Travelpayouts. URL API công khai được đặt trong `data/config.js` qua `GHIM_CONFIG.cloudApi`; đổi thành domain Vercel thực tế trước khi phát hành Firebase. Claude phụ trách deploy.

Cloud chỉ có API đọc: tìm chuyến Google Flights, lịch giá, Aviasales và gợi ý sân bay. Dữ liệu giá tuyến theo dõi đã đăng vẫn ở `dist/data/public-prices.json`. Bản máy tiếp tục dùng API cùng origin và các thao tác cập nhật. Khi thiếu token Aviasales, cloud trả `no_token`; tìm Google Flights vẫn hoạt động. Kết quả tìm được cache một giờ, lịch giá sáu giờ trong instance và qua `Cache-Control` của CDN. Cache, giới hạn 20 lần tìm/10 phút/IP trong instance và timeout 25 giây là best effort trên môi trường serverless; instance khác không chia sẻ bộ nhớ.

Trước khi mở cho công chúng, bật thêm một Vercel Firewall rate limit cho cả `/api/live/search` và `/api/live/dates` (gợi ý 20 request/10 phút/IP, trả 429), rồi theo dõi số lần gọi trong Vercel Dashboard. [Hobby cho phép một quy tắc rate limit mỗi dự án, cửa sổ tối đa 10 phút và 1 triệu request được phép mỗi tháng](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting). [Function Python với Fluid Compute mặc định có thời lượng tối đa 300 giây trên Hobby](https://vercel.com/docs/functions/configuring-functions/duration); mã này chủ động dừng từng lời gọi Google sau 25 giây. Không bật quy tắc Firewall bằng mã. Để tắt tìm vé cloud mà vẫn giữ trang Firebase, đặt `cloudApi: ''` trong `data/config.js`, build lại `dist/` và cập nhật Hosting; cũng có thể tắt deployment hoặc domain API trong Vercel. Các thư viện Google Flights dùng giao thức không chính thức nên có thể ngừng hoạt động khi nguồn thay đổi.

Thử cục bộ: `cd cloud && ../live/.venv/Scripts/python -m uvicorn app:app --host 127.0.0.1 --port 5183`; dùng bản build thử trỏ `GHIM_CONFIG.cloudApi` tới cổng 5183 và phục vụ `dist/` trên cổng 5187. Chạy `../live/.venv/Scripts/python -m unittest test_app` trong `cloud/` và `npm test` tại gốc dự án.

## Nguồn ảnh và bản quyền

- Các ảnh địa phương trong `assets/img/` lấy từ **Wikimedia Commons** dưới giấy phép mở (CC0, CC BY, CC BY-SA). Thông tin đầy đủ về tác giả, giấy phép và liên kết gốc được lưu tại `assets/img/credits.json` (và hiển thị công khai ở trang `credits.html`).
- Một số địa điểm sử dụng ảnh tham chiếu từ trang gốc (`remote.img` + `remote.source` trong `data/world.js`) và luôn hiển thị kèm liên kết nguồn.

---

## Cấu trúc `data/world.js` (thêm quốc gia mới)

Dữ liệu chuyến đi nằm trong `window.WORLD` ở `data/world.js`. Để thêm một quốc gia mới, chỉ cần thêm một phần tử vào mảng `WORLD.countries` — giao diện bản đồ, lịch trình và mục vé máy bay sẽ tự cập nhật.

```js
{
  id: 'jp',                       // Mã duy nhất (dùng lưu trạng thái)
  name: 'Nhật Bản',               // Tên hiển thị tiếng Việt
  local: '日本',                  // Tên bản địa
  status: 'dream',                // 'planned' | 'dream' | 'done'
  trip: {
    from: '2027-10-10',           // Ngày đi mặc định (YYYY-MM-DD)
    to: '2027-10-18',             // Ngày về mặc định (YYYY-MM-DD)
    note: '9 ngày 8 đêm, Tokyo & Kyoto'
  },
  airports: [                     // Sân bay đích cho mục #ve-may-bay
    { code: 'NRT', name: 'Narita' },
    { code: 'HND', name: 'Haneda' }
  ],
  center: [35.68, 139.76],        // Tâm bản đồ [lat, lng]
  zoom: 10,
  cities: [
    { id: 'tokyo', name: 'Tokyo', local: '東京', center: [35.68, 139.76] }
  ],
  places: [
    {
      id: 'shibuya',
      city: 'tokyo',
      name: 'Shibuya',
      local: '渋谷',
      cat: 'city',                // Khớp key trong WORLD.categories
      area: 'Shibuya',
      time: '2–3 giờ',
      ll: [35.6595, 139.7004],    // Toạ độ [lat, lng]
      desc: 'Mô tả ngắn.',
      tip: 'Ghi chú di chuyển / giờ mở cửa.',
      photos: ['shibuya-1.jpg'],  // Tên tệp trong assets/img/
      map: 'Shibuya Tokyo Japan'  // Từ khoá mở Google Maps
    }
  ],
  days: [
    // [ngày YYYY-MM-DD, tiêu đề ngày, mảng id địa điểm]
    ['2027-10-10', 'Ngày đầu ở Tokyo', ['shibuya']]
  ]
}
```

Các danh mục địa điểm (`cat`) được khai báo trong `WORLD.categories` ở cuối tệp `data/world.js`.
