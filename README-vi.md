# 🔐 ZK-PQC Handoff — Giao Nhận Tệp & Bí Mật Zero-Knowledge Kháng Lượng Tử

> **Gửi link bí mật tự hủy (`.env`/API key), tạo link nhận tài liệu kín cho khách hàng, hoặc khóa tệp thành 1 file `.locked.html` mở offline vĩnh viễn — tất cả mã hóa 100% trên trình duyệt với chuẩn hậu lượng tử NIST (`ML-KEM-1024` FIPS 203 & `ML-DSA-65/87` FIPS 204) chạy âm thầm phía sau.** Không cần đăng nhập.

🇺🇸 [English](./README.md) · 📘 [Đặc tả mật mã (`.zkenc` v1)](./docs/CRYPTO_SPEC.md) · 🏗️ [Kiến trúc](./docs/ARCHITECTURE.md) · 🚀 [Tự triển khai](./docs/SELF_HOSTING.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Handoff Demo](./docs/demo.gif)

---

## Công cụ này giúp bạn giải quyết việc gì?

Thay vì bắt người dùng sao chép chuỗi khóa Base64 hay tự chọn thuật toán phức tạp, **ZK-PQC Handoff** sắp xếp gọn thành **4 nhóm thanh bên theo đúng tác vụ** (*Giao nhận mật*, *Mã hóa tệp cục bộ*, *Công cụ Kháng lượng tử*, *Kho Vault & Tài khoản*) — giấu toàn bộ thông số kỹ thuật phức tạp cho tới khi bạn thực sự cần:

| Luồng sử dụng | Tình huống thực tế hàng ngày | Cách Zero-Knowledge & PQC bảo vệ bạn |
|---|---|---|
| **📤 Gửi Mật (`/`)** | Gửi file `.env`, mật khẩu, SSH key, hợp đồng qua Zalo/Slack/Email mà không muốn lưu vết mãi mãi trong lịch sử chat | Mã hóa ngay trên trình duyệt trước khi tải lên (`AES-256-GCM`). Khóa giải mã chỉ nằm **sau dấu `#`** của `/s/<id>#<key>` (trình duyệt không bao giờ gửi phần `#` lên server). Hỗ trợ mã PIN bảo vệ kép + dấu chống giả mạo `ML-DSA-65`. Tự hủy bản mã (`410 Gone`) ngay sau 1 lượt mở. |
| **📥 Nhận Tệp Kín (`/request`)** | Cần khách hàng, ứng viên hoặc đồng nghiệp gửi ảnh CCCD, giấy tờ thuế, hợp đồng ký tên an toàn | Bấm **Tạo Link Nhận** → trình duyệt tự sinh cặp khóa **`ML-KEM-1024` (NIST FIPS 203)**, chỉ đăng khóa công khai tại `/r/<id>`, giữ khóa bí mật tại máy bạn. Khách hàng chỉ cần kéo thả tệp, trình duyệt của họ tự mã hóa riêng cho bạn trước khi gửi lên. |
| **🧳 Tệp Offline (`.locked.html`, `/offline`)** | Gửi email, chép USB, hoặc lưu trữ tài liệu nhạy cảm để người nhận mở được **không cần cài app, không cần server** | Đóng gói tệp (hoặc cả thư mục tự nén ZIP) + mật khẩu thành **1 file `.locked.html` duy nhất** có chính sách bảo mật `CSP: default-src 'none'` và Web Crypto API thuần (`PBKDF2-SHA256` 200k + `AES-256-GCM` + `SHA-256`). Nhấp đúp mở qua `file://` kể cả tắt mạng 10 năm sau. |
| **🔬 Phòng Lab (`/lab`)** | Người dùng chuyên sâu, sinh viên & kỹ sư bảo mật kiểm tra `.zkenc v1`, ký số tệp, hoặc đo hiệu năng PQC | Đầy đủ công cụ mã hóa/giải mã `.zkenc v1`, sinh khóa `ML-KEM-1024`/`ML-DSA-65/87`, đo benchmark PQC trực tiếp trên CPU và kho lưu trữ Self-Hosted Vault (`/vault`). |

---

## So sánh trung thực & Hạn chế

| Công cụ | Link tự hủy `#key` | Hộp thư nhận Kháng lượng tử (`/r/:id`) | File `.locked.html` mở offline 0-server | Chuẩn PQC NIST (`ML-KEM`/`ML-DSA`) | Tự vận hành (Self-Hosted) |
|---|---|---|---|---|---|
| **ZK-PQC Handoff (repo này)** | **Có** (+ PIN & dấu `ML-DSA-65`) | **Có** (`ML-KEM-1024` FIPS 203) | **Có** (`file://`, 0 server) | **Có** (`ML-KEM-1024`, `ML-DSA-65/87`) | **2 container** (Nginx + FastAPI/SQLite) |
| **Send** (`timvisee/send`) | Có | Không | Không | Không | Có (Node + Redis) |
| **Hat.sh** (`sh-dv/hat.sh`) | Không | Không | Không (cần web app để giải mã) | Không | Tĩnh |
| **age** (`FiloSottile/age`) | Không (CLI) | Không | Không | Hybrid `ML-KEM-768` (CLI) | Không áp dụng |

**Hạn chế hiện tại:**
- Khởi nguồn từ dự án nghiên cứu học thuật và **chưa qua kiểm toán mật mã độc lập** bởi bên thứ ba.
- **Giới hạn dung lượng đo động theo cấu hình máy thật** (tự đo RAM vật lý + ổ đĩa trống qua `GET /api/limits` kết hợp RAM trình duyệt, lấy `min(máy khách, máy chủ)` và chặn ngay lúc chọn/kéo-thả tệp): trên máy cấu hình tốt đạt tối đa `500 MB` cho Vault / Gửi Mật / Hộp thư nhận, `100 MB` (khuyến nghị `≤ 50 MB`) cho `.locked.html`, và `1 GB` cho `.zkenc` cục bộ — đồng thời tự hạ trần an toàn (`100 MB / 25 MB / 250 MB`) trên máy RAM yếu. Mọi luồng giải mã đều xác thực toàn vẹn trong bộ nhớ trước và **chỉ tải xuống khi người dùng bấm nút Tải**.
- Email thông báo/OTP thực tế chỉ gửi khi server self-hosted cấu hình `SMTP_SERVER` / `SMTP_USERNAME` (mặc định tắt ở môi trường cục bộ và hiển thị mã OTP điền nhanh khi test).

---

## Cài đặt & Chạy thử nhanh

### Cách 1 — Chạy trực tiếp trên máy (Không cần Docker)

Bật backend SQLite gọn nhẹ (Terminal 1):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

Bật giao diện web (Terminal 2):

```bash
cd frontend
npm ci
npm run dev
```

Mở **http://localhost:5173** — dùng ngay cả 3 luồng (`Gửi Mật`, `Nhận Tệp Kín`, `Tệp Offline (.html)`) và `Phòng Lab` không cần đăng nhập (nút đổi ngôn ngữ **EN / VI** ở góc trên phải).

> 💡 **Chế độ 0-Backend:** Nếu chỉ bật `frontend` (`npm run dev`), chế độ **`Tệp Offline (.locked.html)`** và toàn bộ **`Phòng Lab`** (`.zkenc v1`, ký số PQC, benchmark) vẫn hoạt động 100% cục bộ không cần backend!

### Cách 2 — Tự triển khai với Docker Compose (2 container: Nginx + FastAPI/SQLite)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build
```

Mở **http://localhost:3000** (API docs: **http://localhost:8000/docs**, health: **http://localhost:8000/health**). Muốn dùng MongoDB + MinIO S3: `DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build`. Xem thêm [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md).

---

## Kiểm thử & Xác minh

```bash
# Backend: Pytest (16 bài test gồm cả API /api/handoff tự hủy & cô lập Dropzone + SQLite thật trên đĩa)
cd backend
pytest -v

# Frontend: ESLint (0 cảnh báo) + Vitest (10 bộ test, 67 test) + Build + 9 kịch bản Playwright E2E full-stack trên Chrome thật
cd frontend
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e
```

---

## Đóng góp & Giấy phép

Hoan nghênh mọi đóng góp và rà soát bảo mật — xem [CONTRIBUTING.md](./CONTRIBUTING.md) và [CHANGELOG.md](./CHANGELOG.md). Phát hành theo [Giấy phép MIT](./LICENSE).
