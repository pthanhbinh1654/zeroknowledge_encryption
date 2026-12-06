# 🔐 ZK-PQC Studio — Mã Hóa Tệp Zero-Knowledge Kháng Lượng Tử

> **Mã hóa tệp & thư mục 100% trên trình duyệt, kiểm tra header `.zkenc` tức thì và ký số tách biệt bằng chuẩn hậu lượng tử NIST (`ML-KEM-1024` FIPS 203 & `ML-DSA-65/87` FIPS 204).** Dùng ngay **không cần đăng nhập, không cần backend**, hoặc tự triển khai kho lưu trữ Vault gọn nhẹ chỉ với một lệnh Docker.

🇺🇸 [English](./README.md) · 📘 [Đặc tả mật mã (`.zkenc` v1)](./docs/CRYPTO_SPEC.md) · 🏗️ [Kiến trúc](./docs/ARCHITECTURE.md) · 🚀 [Tự triển khai](./docs/SELF_HOSTING.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Studio Demo](./docs/demo.gif)

---

## Tóm tắt trong 10 giây (10-Second Pitch)

**Dùng ZK-PQC Studio khi bạn cần:**
- **Mã hóa & ký số hậu lượng tử ngay trên trình duyệt không cần cài đặt** bằng chuẩn NIST thật (`ML-KEM-1024` + `ML-DSA-65/87`) — mở web, kéo thả tệp, tải về tệp `.zkenc` v1 tự mô tả trong vài giây **không cần tạo tài khoản**.
- **Tìm hiểu & đo trực tiếp hiệu năng PQC** so sánh `X25519` vs `ML-KEM-1024` và `Ed25519` vs `ML-DSA-65/87` ngay trên CPU máy bạn.
- **Một kho lưu trữ Zero-Knowledge tự vận hành cực gọn** (mặc định chỉ `2` container: Nginx + FastAPI/SQLite/local encrypted blobs; MongoDB + MinIO là tùy chọn `--profile full-s3`).

**Nên chọn công cụ khác khi bạn cần:**
- **Mã hóa tệp nhiều GB siêu tiết kiệm RAM (~64 MB) trên trình duyệt** → dùng [**Hat.sh**](https://github.com/sh-dv/hat.sh).
- **Công cụ CLI chuẩn hóa lâu đời cho pipeline/DevOps** → dùng [**age**](https://github.com/FiloSottile/age) (`age-keygen -pq` hỗ trợ hybrid ML-KEM-768 trên CLI).
- **Mount ổ đĩa ảo đồng bộ trực tiếp lên Google Drive/Dropbox trên máy tính & điện thoại** → dùng [**Cryptomator**](https://github.com/cryptomator/cryptomator).

**Hạn chế hiện tại (trung thực):**
- Khởi nguồn từ dự án nghiên cứu học thuật và **chưa qua kiểm toán mật mã độc lập** bởi bên thứ ba.
- Tệp >500 MB hiện gom các chunk trong RAM trình duyệt trước khi tải xuống (streaming bằng Web Worker + File System Access API nằm trong lộ trình sau v1.0).

---

## So sánh với các công cụ tương tự

| Công cụ | Môi trường chạy | Đối xứng / KDF | Kháng lượng tử (NIST) | Chữ ký số tách biệt | Kho lưu trữ tự host |
|---|---|---|---|---|---|
| **ZK-PQC Studio (repo này)** | **Trình duyệt (0 backend) + Vault tùy chọn** | `AES-256-GCM`, `XChaCha20-Poly1305`, `Argon2id` | **ML-KEM-1024 (FIPS 203)** + **ML-DSA-65/87 (FIPS 204)** | **Có** (`ML-DSA-65/87`, `Ed25519`) | **Tùy chọn** (2 container SQLite hoặc `--profile full-s3`) |
| **Hat.sh** (`sh-dv/hat.sh`) | Trình duyệt (Tĩnh) | `XChaCha20-Poly1305`, `Argon2id`, `X25519` | Không | Không | Không |
| **age** (`FiloSottile/age`) | CLI | `ChaCha20-Poly1305`, `scrypt` | Hybrid `ML-KEM-768` (HPKE) | Không | Không |
| **Cryptomator** | App Desktop / Mobile | `AES-256-GCM/SIV` | Lộ trình trên Cryptomator Hub | Không | Đồng bộ qua cloud bên thứ 3 |
| **Send** (`timvisee/send`) | Trình duyệt (Tạm thời) | `AES-GCM` | Không | Không | Chỉ link tự hủy tạm thời |

---

## Cài đặt & Chạy thử nhanh

### Cách 1 — Chế độ Cục bộ 0-Backend (10 giây, không Docker, không đăng nhập)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption/frontend
npm ci
npm run dev
```

Mở **http://localhost:5173** để mã hóa, kiểm tra `.zkenc`, ký số `ML-DSA-65/87` và đo hiệu năng PQC ngay lập tức (có nút chuyển đổi ngôn ngữ **EN / VI** ở góc trên phải).

### Cách 2 — Self-Hosted Vault gọn nhẹ (2 container: Nginx + FastAPI/SQLite)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build
```

Mở **http://localhost:3000** (API docs: **http://localhost:8000/docs**, health: **http://localhost:8000/health**). Dùng SQLite nhúng (WAL) + lưu trữ blob cục bộ — không cần cấu hình MongoDB hay MinIO.

### Cách 3 — Chế độ đầy đủ MongoDB + MinIO (`--profile full-s3`)

```bash
cp .env.example .env
make up-s3
# Hoặc chạy trực tiếp:
DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build
```

Xem [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) cho danh sách cấu hình an toàn khi đưa lên internet (`SECRET_KEY` fail-fast, HTTPS, SMTP/hCaptcha tùy chọn).

---

## Kiểm thử & Xác minh

```bash
# Frontend: ESLint (0 cảnh báo) + Vitest (12 bộ test, 76 bài kiểm thử) + Build + Playwright E2E thật trên Chrome
cd frontend
npm ci
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e

# Backend: Kiểm tra cú pháp Python + Pytest (14 bài test gồm cả SQLite/LocalBlob thật trên đĩa & rate limit 429)
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
```

---

## Đóng góp & Giấy phép

Hoan nghênh mọi đóng góp và rà soát bảo mật — xem [CONTRIBUTING.md](./CONTRIBUTING.md) và [CHANGELOG.md](./CHANGELOG.md). Phát hành theo [Giấy phép MIT](./LICENSE).
