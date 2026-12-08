# 📘 Đặc Tả Mật Mã (`.zkenc` v1)

← [Quay lại README](../README-vi.md) · 🇺🇸 [English Version](./CRYPTO_SPEC.md) · 🏗️ [Kiến trúc & Stack](./ARCHITECTURE-vi.md) · 🚀 [Cài đặt](./SETUP-vi.md)

Tài liệu này mô tả chi tiết các thuật toán mật mã phía trình duyệt, hàm dẫn xuất khóa, cơ chế bọc khóa lai xác thực, chữ ký số tách biệt và cấu trúc nhị phân `.zkenc` v1 trong `frontend/src/crypto/`.

---

## 1. Ranh Giới An Toàn Zero-Knowledge

Toàn bộ dữ liệu gốc (plaintext), mật khẩu mã hóa, khóa mã hóa dữ liệu đối xứng (DEK) và khóa bí mật bất đối xứng chỉ tồn tại trong RAM trình duyệt:

- **Tuyệt đối không gửi qua mạng:** Dữ liệu tệp gốc, mật khẩu người dùng, DEK đối xứng, khóa bí mật `X25519` / `ML-KEM-1024`, khóa ký bí mật `Ed25519` / `ML-DSA`.
- **Lưu trong container `.zkenc` / kho Vault tùy chọn:** Bản mã (ciphertext), salt CSPRNG, IV/nonce, thẻ xác thực AEAD (`authTag`), DEK đã bọc xác thực (`wrappedKey`), mã băm SHA-256 kiểm toàn vẹn, và chữ ký số tách biệt + khóa công khai người ký (nếu bật).

---

## 2. Các Thuật Toán Mật Mã Sử Dụng

| Tầng | Thuật toán | Chuẩn / Thư viện | Tham số |
| :--- | :--- | :--- | :--- |
| **AEAD đối xứng** | `AES-256-GCM` | NIST SP 800-38D (Web Crypto API) | Khóa 256-bit, IV 96-bit, thẻ xác thực 128-bit |
| **AEAD đối xứng** | `XChaCha20-Poly1305` | IETF draft-irtf-cfrg-xchacha (`@noble/ciphers`) | Khóa 256-bit, nonce 192-bit, thẻ Poly1305 128-bit |
| **EtM đối xứng** | `Camellia-CTR-HMAC` | Encrypt-then-MAC (`@noble/hashes`) | Khóa mã hóa & khóa MAC tách biệt, IV 128-bit, HMAC-SHA256 256-bit |
| **KDF mật khẩu** | `Argon2id` (mặc định) | RFC 9106 (`@noble/hashes/argon2`) | `m = 19456` KiB (~19 MiB), `t = 2`, `p = 1`, salt 32 B, khóa 32 B |
| **KDF mật khẩu** | `PBKDF2-HMAC-SHA256` | RFC 2898 (`@noble/hashes/pbkdf2`) | `100,000` vòng (`.locked.html`: `200,000` vòng), salt 32 B, khóa 32 B |
| **KDF mật khẩu** | `Scrypt` | RFC 7914 (`@noble/hashes/scrypt`) | `N = 16384`, `r = 8`, `p = 1`, salt 32 B, khóa 32 B |
| **Đóng gói khóa (PQC)** | `Kyber1024` (`ML-KEM-1024`) | **NIST FIPS 203** (`@noble/post-quantum/ml-kem`) | Khóa công khai 1568 B, khóa bí mật 3168 B, bản mã KEM 1568 B |
| **Thỏa thuận khóa (Cổ điển)** | `X25519` | RFC 7748 (`@noble/curves/ed25519`) | X25519 ECDH dùng 1 lần (khóa công khai 32 B) |
| **Chữ ký số (PQC)** | `Dilithium3` (`ML-DSA-65`) | **NIST FIPS 204** (`@noble/post-quantum/ml-dsa`) | Khóa công khai 1952 B, chữ ký 3309 B |
| **Chữ ký số (PQC)** | `Dilithium5` (`ML-DSA-87`) | **NIST FIPS 204** (`@noble/post-quantum/ml-dsa`) | Khóa công khai 2592 B, chữ ký 4627 B |
| **Chữ ký số (Cổ điển)** | `Ed25519` | RFC 8032 (`@noble/curves/ed25519`) | Khóa công khai 32 B, chữ ký 64 B |

---

## 3. Bọc Khóa Lai Xác Thực (`wrapKey` / `unwrapKey`)

Ở chế độ Lai (Hybrid), một khóa DEK 256-bit ngẫu nhiên (CSPRNG) mã hóa nội dung tệp và **không bao giờ lưu dạng rõ**:

1. **ML-KEM-1024 (`Kyber1024`):**
   - `({ cipherText, sharedSecret }) = ml_kem1024.encapsulate(recipientPublicKey)`
   - `kek = SHA-256("zk-pqc-wrap-v1" || sharedSecret)`
   - `wrapIv = CSPRNG(12 bytes)`
   - `wrappedDekWithTag = AES-256-GCM(kek, wrapIv, DEK)` (32 B bản mã + 16 B tag = 48 B)
   - `wrappedKey = cipherText (1568 B) || wrapIv (12 B) || wrappedDekWithTag (48 B)` = **1628 bytes**.
2. **X25519:**
   - Sinh cặp khóa tạm `(ephPriv, ephPub)`.
   - `sharedSecret = X25519(ephPriv, recipientPublicKey)`
   - `kek = SHA-256("zk-x25519-wrap-v1" || sharedSecret)`
   - `wrapIv = CSPRNG(12 bytes)`
   - `wrappedDekWithTag = AES-256-GCM(kek, wrapIv, DEK)` (48 B)
   - `wrappedKey = ephPub (32 B) || wrapIv (12 B) || wrappedDekWithTag (48 B)` = **92 bytes**.

---

## 4. Cấu Trúc Nhị Phân Container `.zkenc` v1

Mọi tệp mã hóa xuất ra từ ZK-PQC Handoff đều dùng định dạng tự mô tả `.zkenc` v1 (`frontend/src/crypto/zkenc_format.ts`):

```text
+---------+---------+----------------+---------------------+----------------------+
| 5 bytes | 1 byte  | 4 bytes (u32le)| H bytes (UTF-8)     | N bytes (binary)     |
+---------+---------+----------------+---------------------+----------------------+
| "ZKENC" |  0x01   | Độ dài Header H| FileMetadata (JSON) | Ciphertext (AEAD)    |
+---------+---------+----------------+---------------------+----------------------+
```

- **Magic:** `0x5A 0x4B 0x45 0x4E 0x43` (`"ZKENC"`).
- **Phiên bản:** `0x01`.
- **Trần độ dài Header:** Tối đa `10 MiB` để chặn tấn công cấp phát bộ nhớ bằng header giả.
- **Tách biệt thẻ xác thực & chữ ký:** `metadata.authTag` lưu thẻ AEAD độc lập hoàn toàn với `metadata.signature` (chữ ký số tách biệt) nên hai cơ chế không bao giờ ghi đè nhau.

---

## 5. Mô Hình Đe Dọa & Giới Hạn Trung Thực

- **Bảo vệ trước:** Lộ máy chủ lưu trữ/cơ sở dữ liệu, nghe lén thu thập lưu lượng thụ động (*"Thu thập hôm nay, giải mã bằng máy tính lượng tử ngày mai"* khi bật `ML-KEM-1024`), chỉnh sửa bản mã trên đường truyền, và giải mã sai khóa.
- **Ngoài phạm vi / Giới hạn đã biết:**
  - Trình duyệt bị nhiễm mã độc hoặc tiện ích mở rộng (extension) độc hại vẫn có thể đọc RAM khi tệp gốc hoặc khóa đang mở.
  - Tệp lớn hiện được ghép các phân đoạn giải mã trong bộ nhớ trình duyệt trước khi bấm lưu xuống đĩa; cơ chế streaming đa GB qua Web Worker + File System Access API nằm trong lộ trình tiếp theo.
  - Dự án **chưa** trải qua kiểm toán mật mã độc lập bởi bên thứ ba.
