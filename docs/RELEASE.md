# RELEASE — Phiên bản, nhánh, chia việc và rollback

## 1. Đánh số
`MAJOR.MINOR.PATCH`, tag git `vX.Y.Z`, ghi vào `CHANGELOG.md` và file `VERSION`.
- PATCH: sửa lỗi, chỉnh chữ. MINOR: tính năng mới. 1.0.0 = bản mang theo chuyến đi Đài Loan.
- `data/world.js` có `schemaVersion`; đổi cấu trúc thì tăng số và viết hàm chuyển dữ liệu cũ.

## 2. Nhánh
```
main ──●──────────────●────────→  luôn chạy được; mỗi phát hành = 1 tag
        \ v0.5.0     / v0.6.0
dev      ●──●──●──●──●──────────→  tích hợp, bản thử
            \  /  \ /
agent/…      ●     ●               mỗi việc của một agent = một nhánh
```
- Tên nhánh: `agent/codex-<việc>`, `agent/agy-<việc>`, `fix/<lỗi>`, `hotfix/0.6.1`.
- Không `push --force` lên `main`/`dev`, không xoá tag đã đẩy.
- Claude (điều phối) đọc diff, chạy kiểm tra, rồi mới gộp vào `dev`.

## 3. Ai làm gì
| Agent | Mạnh ở | Giao gì |
|---|---|---|
| **Claude** (điều phối) | đọc code, quyết định, kiểm tra | viết đặc tả việc, review, gộp nhánh, phát hành, sửa nhỏ gấp |
| **Codex** | code, giao diện, test Playwright | tính năng lớn, test, deploy/CI |
| **Agy** (`gemini-4-neon-medium`) | chữ tiếng Việt, dữ liệu, nghiên cứu | nội dung địa điểm, README/hướng dẫn, dữ liệu quốc gia mới, ảnh Commons |

Quy tắc giao việc:
- Mỗi việc ghi rõ: thư mục, file được sửa, file cấm sửa, cổng test, cách kiểm tra, báo cáo `docs/<agent>-<việc>-report.md`.
- Hai agent chạy song song **chỉ khi file không chồng nhau**.
- Không agent nào đọc/in/sửa `.env`. Không commit trực tiếp vào `main`.

## 4. Quy trình một đợt phát hành
1. Mở đợt: tạo các nhánh `agent/…` từ `dev`, giao việc theo `docs/ROADMAP.md`.
2. Agent làm xong → Claude review → gộp vào `dev`, ghi `[Chưa phát hành]` trong CHANGELOG.
3. Kiểm tra trên `dev`: `node --check`, `node tests/*.test.mjs`, `py_compile`, ảnh chụp 1440/390, không lỗi console, bản tĩnh (không server) vẫn mở được.
4. Phát hành: đổi `VERSION`, chuyển mục CHANGELOG thành `[X.Y.Z] — ngày`, gộp `dev` → `main`, tag `vX.Y.Z`, deploy.

## 5. Rollback
- Bản chạy trên máy: `git checkout vX.Y.Z` (xem xong `git checkout main`).
- Bản đã deploy: deploy lại tag cũ (Firebase: `firebase hosting:rollback`; GitHub Pages: chạy lại workflow với tag cũ).
- Lỗi gấp: nhánh `hotfix/X.Y.Z+1` từ tag, sửa, gộp vào `main` **và** `dev`.
- Dữ liệu người dùng (ảnh khoảnh khắc trong IndexedDB, giá đã lưu) không nằm trong git: có nút xuất/nhập sao lưu (đợt 0.7).
