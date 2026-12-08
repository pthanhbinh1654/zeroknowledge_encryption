# 🔐 ZK-PQC Handoff `v2.0` — Giao Nhận Tệp & Bí Mật Zero-Knowledge Kháng Lượng Tử

> **Gửi link bí mật tự hủy (`.env`/API key), tạo hộp thư nhận nhiều tệp kín cho khách hàng, hoặc khóa tệp thành 1 file `.locked.html` mở offline vĩnh viễn — mã hóa 100% ngay trên trình duyệt theo chuẩn hậu lượng tử NIST (`ML-KEM-1024` FIPS 203 & `ML-DSA-65/87` FIPS 204).** Không cần đăng nhập.

🇺🇸 [English](./README.md) · 🚀 [Cài đặt & Triển khai](./docs/SETUP-vi.md) · 📖 [Hướng dẫn sử dụng (có ảnh)](./docs/USER_GUIDE-vi.md) · 🏗️ [Kiến trúc & Stack](./docs/ARCHITECTURE-vi.md) · 📘 [Đặc tả mật mã](./docs/CRYPTO_SPEC-vi.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Handoff v2.0 Demo](./docs/demo.gif)

---

## Mục Lục Tài Liệu (Chọn Đúng Phần Bạn Cần)

| Tài liệu | Nội dung chi tiết |
| :--- | :--- |
| 🚀 **[Cài đặt & Tự triển khai (`docs/SETUP-vi.md`)](./docs/SETUP-vi.md)** | Chạy trực tiếp trên **Windows thuần (không cần WSL)**, macOS/Linux, chế độ 0-Backend, Docker 2 container, giới hạn động theo phần cứng và **cấu hình SMTP thật** (Gmail / Brevo / Resend) cho 2FA & thông báo email. |
| 📖 **[Hướng dẫn sử dụng trực quan (`docs/USER_GUIDE-vi.md`)](./docs/USER_GUIDE-vi.md)** | Hướng dẫn từng bước kèm **ảnh chụp màn hình thật bản v2.0**: Gửi bí mật + Lịch sử link, Hòm nhận nhiều tệp PQC, `.locked.html` song ngữ EN/VI, Mã hóa/Giải mã `.zkenc` + Nhập tệp khóa, Kho Vault & 2FA. |
| 🏗️ **[Kiến trúc & Stack Công nghệ (`docs/ARCHITECTURE-vi.md`)](./docs/ARCHITECTURE-vi.md)** | Bảng Stack chi tiết (React/Vite/Tailwind + FastAPI/SQLite/LocalBlob + `@noble/post-quantum`), sơ đồ Mermaid, ranh giới Zero-Knowledge & cơ chế đo cấu hình `/api/limits`. |
| 📘 **[Đặc tả Mật mã & Bảo mật (`docs/CRYPTO_SPEC-vi.md`)](./docs/CRYPTO_SPEC-vi.md)** | Cấu trúc nhị phân `.zkenc v1`, chuẩn NIST FIPS 203/204, mô hình đe dọa và giới hạn trung thực. |

---

## 4 Nhóm Tác Vụ Chính

| Luồng sử dụng | Giải quyết việc gì hằng ngày? | Cơ chế Zero-Knowledge & PQC |
| :--- | :--- | :--- |
| **📤 Gửi Mật (`/`)** | Gửi `.env`, mật khẩu, API key, hợp đồng qua Zalo/Slack/Email không lưu vết | Mã hóa `AES-256-GCM` tại máy; khóa nằm **sau dấu `#`** (không gửi lên server); tùy chọn PIN + dấu `ML-DSA-65`; có **lịch sử link phiên** xem còn mấy lượt mở; nút Sao chép/Tải ghim ngay đầu trang. |
| **📥 Nhận Tệp Kín (`/request`)** | Nhận ảnh CCCD, hồ sơ thuế, hợp đồng ký tên từ khách hàng | Tạo link `/r/<id>` gắn khóa công khai **`ML-KEM-1024`** tự sinh trên trình duyệt; khách thả **1 hoặc nhiều tệp cùng lúc**; giải mã và chỉ tải xuống khi bạn bấm nút. |
| **🧳 Tệp Offline `.locked.html` (`/offline`)** | Gửi email, chép USB mở trực tiếp **không cần app, không cần mạng** | Đóng gói tệp hoặc thư mục (tự nén ZIP) thành 1 file `.locked.html` (`CSP: default-src 'none'`, Web Crypto thuần) **đồng bộ đúng tiếng Việt/Anh** theo web + nút đổi EN/VI offline. |
| **🔬 Phòng Lab & Kho Vault (`/lab`)** | Kiểm tra `.zkenc v1`, ký số tệp, đo hiệu năng PQC, lưu kho tự host | Mã hóa/Giải mã `.zkenc v1` có **nhập tệp khóa từ máy**, sinh khóa & ký số `ML-DSA-65/87`, benchmark CPU trực tiếp và Kho Vault (`/vault`) lưu tới **500 MB** kèm 2FA + email thông báo. |

---

## So Sánh Trung Thực & Giới Hạn

| Công cụ | Link tự hủy `#key` | Hòm nhận PQC (`/r/:id`) | `.locked.html` mở offline 0-server | Chuẩn PQC NIST (`ML-KEM`/`ML-DSA`) | Tự triển khai |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ZK-PQC Handoff `v2.0`** | **Có** (+ PIN, dấu ký, lịch sử) | **Có** (nhiều tệp `ML-KEM-1024`) | **Có** (`file://`, song ngữ EN/VI) | **Có** (`ML-KEM-1024`, `ML-DSA-65/87`) | **2 container** hoặc SQLite thuần |
| **Send** (`timvisee/send`) | Có | Không | Không | Không | Có (Node + Redis) |
| **Hat.sh** (`sh-dv/hat.sh`) | Không | Không | Không | Không | Tĩnh |
| **age** (`FiloSottile/age`) | Không (CLI) | Không | Không | Hybrid `ML-KEM-768` (CLI) | Không áp dụng |

- **Chưa kiểm toán mật mã bởi bên thứ ba:** Khởi nguồn từ dự án nghiên cứu & kỹ thuật, chưa có chứng nhận FIPS thương mại.
- **Giới hạn dung lượng đo động theo máy thật (`GET /api/limits` + RAM trình duyệt):** Trên máy cấu hình tốt đạt **`500 MB`** cho Vault/Gửi mật/Hòm nhận, **`100 MB`** (`≤ 50 MB` khuyến nghị) cho `.locked.html`, **`1 GB`** cho `.zkenc` cục bộ — tự hạ trần an toàn trên máy RAM yếu.
- **Nhánh phiên bản:** [`v1.0`](../../tree/v1.0) (`v1.0.0`) giữ nguyên bản gốc ban đầu; `main` / [`v2.0`](../../tree/v2.0) (`v2.0.0`) là bản nâng cấp toàn diện này.

---

## Chạy Nhanh Trong 30 Giây

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build   # -> http://localhost:3000
```

> Không dùng Docker / Không có WSL? Chạy trực tiếp bằng Python 3.10+ & Node 18+ trên Windows/macOS/Linux — xem chi tiết tại **[docs/SETUP-vi.md](./docs/SETUP-vi.md)**.

---

## Đóng Góp & Giấy Phép

Xem [CHANGELOG.md](./CHANGELOG.md), [CONTRIBUTING.md](./CONTRIBUTING.md) và [Giấy phép MIT](./LICENSE).
