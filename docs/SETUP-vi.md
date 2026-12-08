# 🚀 Hướng Dẫn Cài Đặt, Cấu Hình & Tự Triển Khai (`v2.0`)

← [Quay lại README](../README-vi.md) · 🇺🇸 [English Version](./SETUP.md) · 📖 [Hướng dẫn sử dụng](./USER_GUIDE-vi.md) · 🏗️ [Kiến trúc & Stack](./ARCHITECTURE-vi.md)

ZK-PQC Handoff `v2.0` chạy trực tiếp trên **Windows thuần (không cần WSL)**, **macOS**, **Linux**, hoặc **Docker**. Mặc định dùng **SQLite nhúng (WAL)** + **Lưu tệp mã hóa cục bộ (`LocalBlob`)** — không cần cài thêm cơ sở dữ liệu hay container S3 rời.

---

## Cách 1 — Chạy Trực Tiếp Trên Máy (Không Cần Docker, Không Cần WSL)

**Yêu cầu:** Python `3.10+` và Node.js `18+`.

### 1. Tải mã nguồn
```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
```

### 2. Bật Backend (Terminal 1)
```powershell
# Windows PowerShell (chạy trực tiếp — không cần WSL)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```
```bash
# macOS / Linux
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 3. Bật Frontend (Terminal 2)
```bash
cd frontend
npm ci
npm run dev
```

Mở **http://localhost:5173** (tài liệu API: **http://127.0.0.1:8000/docs**, kiểm tra sức khỏe & giới hạn đo động: **http://127.0.0.1:8000/api/limits**).

> **Chế độ 0-Backend:** Nếu chỉ chạy `frontend` (`npm run dev` hoặc host tĩnh `frontend/dist/`), chế độ **Tệp Offline `.locked.html` (`/offline`)** và toàn bộ **Phòng Lab** (`.zkenc v1`, `ML-KEM-1024`/`ML-DSA-65/87`, benchmark PQC) vẫn hoạt động 100% không cần backend!

---

## Cách 2 — Chạy Với Docker Compose (2 Container: Nginx + FastAPI/SQLite)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
cp .env.example .env
docker compose up -d --build
```

Mở **http://localhost:3000**.

Muốn nâng quy mô sang **MongoDB 6.0 + MinIO S3** thay cho SQLite + LocalBlob:
```bash
DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build
```

---

## Cấu Hình Biến Môi Trường (`.env`)

Sao chép `.env.example` thành `backend/.env` (khi chạy trực tiếp) hoặc `.env` (khi chạy Docker). Mọi tệp `*.env` đều đã nằm trong `.gitignore` nên không bị đẩy lên Git.

### 1. Giới Hạn Dung Lượng Đo Động Theo Cấu Hình Máy (Tự Động)
Mặc định `MAX_FILE_SIZE=0`: khi khởi động, backend tự đo RAM vật lý (`ctypes` trên Windows / `/proc/meminfo` trên Linux) + ổ đĩa trống (`shutil.disk_usage`) và công bố qua `GET /api/limits`. Trình duyệt tự đo `navigator.deviceMemory` + giới hạn JS heap rồi áp dụng `min(máy khách, máy chủ)` ngay lúc chọn tệp.
- Muốn cố định trần tải lên phía server: đặt số byte cụ thể (ví dụ `MAX_FILE_SIZE=262144000` cho `250 MB`).

### 2. Cấu Hình SMTP Thật (Mã OTP 2FA, Cảnh Báo Bảo Mật & Tóm Tắt Vault)
Khi để trống `SMTP_USERNAME` / `SMTP_PASSWORD`, server tự bỏ qua gửi mail và hiển thị mã OTP thử nhanh khi chạy local dev.

Để bật **gửi email thật**, thêm vào `backend/.env`:
```env
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USERNAME=email-cua-ban@gmail.com
SMTP_PASSWORD=mat-khau-ung-dung-16-ky-tu
FROM_EMAIL=email-cua-ban@gmail.com
```
- **Dùng Gmail:** Bật Xác minh 2 bước Google và tạo [Mật khẩu ứng dụng (App Password)](https://myaccount.google.com/apppasswords) 16 ký tự. *(Mẹo: khi tự gửi Gmail cá nhân lần đầu, bấm "Không phải thư rác" 1 lần; khi triển khai cho nhiều người dùng production, nên dùng dịch vụ SMTP tên miền riêng như Brevo, Resend, Mailgun hoặc Amazon SES có SPF/DKIM/DMARC.)*
- **Cổng SSL ngầm (`465`):** Đặt `SMTP_PORT=465` và `SMTP_USE_TLS=true` — backend tự chuyển sang `SMTP_SSL`.
- **Relay cục bộ (Mailpit / MailHog):** Đặt `SMTP_SERVER=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_USE_TLS=false`.
- Kiểm tra trạng thái sống tại **Cài đặt → Thông báo**: dòng trạng thái sẽ chuyển sang **màu xanh lá** và hiện nút **Gửi email tóm tắt ngay →**.

### 3. Checklist Đưa Lên Production (Công Khai Internet)
1. Sinh khóa `SECRET_KEY` 64 ký tự hex: `python -c "import secrets; print(secrets.token_hex(32))"` *(backend tự chặn khởi động ở `ENVIRONMENT=production` nếu khóa ngắn hoặc mặc định)*.
2. Đặt `ENVIRONMENT=production` và giới hạn `ALLOWED_ORIGINS` đúng tên miền HTTPS của bạn.
3. Bọc HTTPS phía trước Nginx (Caddy / Traefik / Certbot) — Web Crypto API yêu cầu HTTPS hoặc `localhost`.
4. Sao lưu định kỳ thư mục `backend/data/` (hoặc volume Docker `vault_data`).

---

## Chạy Toàn Bộ Bộ Kiểm Thử (CI Cục Bộ)

```bash
# Backend: 0 SyntaxWarning + 18 bài Pytest (gồm test gửi nhận TCP SMTP thật)
cd backend
python -W error::SyntaxWarning -m compileall -f -q app main.py tests scripts
pytest -v

# Frontend: ESLint (0 cảnh báo) + 67 bài Vitest + Build + 10 luồng Playwright E2E Chrome thật
cd frontend
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e
```
