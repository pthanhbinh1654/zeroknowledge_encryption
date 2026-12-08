# 🏗️ Kiến Trúc Hệ Thống & Stack Công Nghệ (`v2.0`)

← [Quay lại README](../README-vi.md) · 🇺🇸 [English Version](./ARCHITECTURE.md) · 🚀 [Cài đặt & Triển khai](./SETUP-vi.md) · 📘 [Đặc tả mật mã](./CRYPTO_SPEC-vi.md)

ZK-PQC Handoff `v2.0` thiết kế theo kiến trúc **Zero-Knowledge Blind-Server**: 100% phép toán mật mã chạy trong trình duyệt người dùng, còn backend FastAPI chỉ làm trạm trung chuyển mù chứa bản mã, đếm lượt tự hủy nguyên tử và xử lý tài khoản/SMTP.

---

## Bảng Stack Công Nghệ

| Tầng | Công nghệ sử dụng | Vai trò |
| :--- | :--- | :--- |
| **Giao diện (Frontend)** | React 18 · TypeScript 5 · Vite 6 · Tailwind CSS 3 · HeadlessUI · Heroicons | Một hệ giao diện duy nhất (đã gỡ bỏ hoàn toàn `@mui`), song ngữ EN/VI, Dark/Light mode chuẩn `color-scheme`, chia nhỏ bundle theo route. |
| **Mật mã phía trình duyệt** | Web Crypto API (`AES-256-GCM`, `PBKDF2`, `SHA-256`) · `@noble/post-quantum` (`ML-KEM-1024`, `ML-DSA-65/87`) · `@noble/ciphers` (`XChaCha20-Poly1305`) · `@noble/curves` (`X25519`, `Ed25519`) · `hash-wasm` (`Argon2id`) · `JSZip` | Mã hóa 100% tại máy khách, bọc khóa xác thực AEAD, ký số PQC tách biệt, đóng gói nhị phân `.zkenc v1` và xuất tệp `.locked.html` độc lập. |
| **Backend API** | Python 3.11+ · FastAPI · Pydantic v2 · Passlib (`Argon2id`) · PyJWT | Trạm chuyển tiếp mù (`/api/handoff`), metadata kho Vault (`/api/encrypted`), đo cấu hình máy động (`/api/limits`), JWT kiểm tra thu hồi phiên, rate-limit theo DB, gửi email SMTP chuẩn RFC 5322. |
| **Lưu trữ (Mặc định)** | **SQLite nhúng (WAL)** + **Local Encrypted Blob Store** (`backend/data/`) | Không cần container DB/S3 rời; chạy trực tiếp trên Windows thuần (không cần WSL), macOS, Linux hoặc Docker 2 container. |
| **Lưu trữ (Mở rộng)** | MongoDB 6.0 + MinIO S3 (`--profile full-s3`) | Chuyển đổi qua biến `DATABASE_BACKEND=mongodb` & `STORAGE_BACKEND=minio`, không cần sửa code. |
| **Kiểm thử & CI** | Pytest (18 bài gồm TCP SMTP thật) · Vitest (67 bài) · Playwright E2E (10 luồng Chrome thật) · ESLint (0 cảnh báo) · GitHub Actions | Tự động kiểm chứng toàn diện trên mọi lần push/PR. |

---

## Chế Độ 1 — Phòng Lab Cục Bộ & `.locked.html` (0-Backend)

```mermaid
graph LR
    USER["Trình duyệt người dùng"] --> UI["React + Vite Static Bundle"]
    UI --> CRYPTO["Lõi mật mã Client\nWeb Crypto + @noble/post-quantum"]
    CRYPTO --> ZKENC["Tệp .zkenc v1\n(Lưu máy / USB / Cloud)"]
    CRYPTO --> HTML["Tệp .locked.html\n(CSP: default-src 'none' · file://)"]
```

- Không cần server, không cần đăng nhập, 0 request mạng trong suốt quá trình mã hóa, giải mã, ký số hay benchmark.

---

## Chế Độ 2 — Giao Nhận Mật & Kho Tự Host Đầy Đủ

```mermaid
graph TB
    BROWSER["Trình duyệt (100% Mật mã Client)\nKhóa sau dấu # không bao giờ gửi lên server"] -->|HTTPS / /api/| NGINX["Nginx Reverse Proxy\n(hoặc Vite Dev Proxy)"]
    NGINX --> API["FastAPI Blind Relay & Auth API"]
    API --> LIMITS["Đo phần cứng động (/api/limits)\nRAM + Đĩa trống -> min(khách, chủ)"]
    API --> DB["SQLite WAL (Mặc định)\n/ MongoDB (--profile full-s3)"]
    API --> BLOBS["Blob mã hóa cục bộ ({file_id}.enc)\n/ MinIO S3 (--profile full-s3)"]
    API -.->|SMTP TLS/SSL tùy chọn| MAIL["Email Service chuẩn RFC 5322\n(OTP 2FA, Cảnh báo bảo mật, Tóm tắt Vault)"]
```

### 5 Cam Kết Kiến Trúc Cốt Lõi
1. **Ranh giới Zero-Knowledge:** Bản rõ, mật khẩu tệp, phần `#key` trên URL và khóa bí mật `ML-KEM`/`ML-DSA` không bao giờ gửi lên FastAPI và không lưu lâu dài trong `localStorage` (khóa Dropzone tạm & lịch sử link chỉ giữ trong `sessionStorage` theo phiên tab).
2. **Tự hủy nguyên tử (`_handoff_lock`):** Chống race-condition khi 2 yêu cầu `/claim` đồng thời mở 1 link tự hủy 1 lượt — chỉ 1 bên nhận được bản mã trước khi xóa vĩnh viễn (`410 Gone`).
3. **Giới hạn dung lượng đo động (`GET /api/limits` + `useAppLimits()`):** Backend đo RAM vật lý & dung lượng đĩa trống thực tế; frontend đo `deviceMemory` + JS heap rồi áp dụng `min(máy khách, máy chủ)` ngay trong mọi hàm chọn/kéo-thả tệp.
4. **Tương thích tệp lớn phân mảnh trong Vault (> 50 MB đến 500 MB):** Tệp lớn hơn 50 MB được mã hóa phân mảnh và lưu lên Vault dạng container `.zkenc v1` tự chứa metadata phân mảnh; `FileService.downloadAndDecryptFile()` tự phát hiện header `ZKENC` và gọi `decryptLargeFile()`.
5. **Email giao dịch chuẩn RFC 5322:** Hỗ trợ cổng `465` (`SMTP_SSL`), cổng `587` (`STARTTLS`) và relay cục bộ (`SMTP_USE_TLS=false`) với đủ `Date`, `Message-ID`, cặp `text/plain` + `text/html` UTF-8 và 3 công tắc thông báo độc lập (`email_enabled`, `security_alerts`, `activity_summary`).
