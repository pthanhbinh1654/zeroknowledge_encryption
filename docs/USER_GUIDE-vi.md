# 📖 Hướng Dẫn Sử Dụng Trực Quan (`v2.0`)

← [Quay lại README](../README-vi.md) · 🇺🇸 [English Version](./USER_GUIDE.md) · 🚀 [Cài đặt & Triển khai](./SETUP-vi.md) · 🏗️ [Kiến trúc & Stack](./ARCHITECTURE-vi.md)

Mọi luồng trong ứng dụng đều **mã hóa 100% tại trình duyệt**. Tất cả các trang đều hỗ trợ đổi ngôn ngữ **EN / VI** tức thì, chế độ **Sáng / Tối**, chặn tệp quá cỡ ngay lúc chọn, và **tuyệt đối không tự động tải tệp sau giải mã** — chỉ lưu xuống máy khi bạn chủ động bấm nút **Tải**.

---

## 1. Gửi Bí Mật Tự Hủy (`/`)

Gửi file `.env`, API key, mật khẩu hoặc tài liệu nhạy cảm qua Zalo/Slack/Email mà không để lại dấu vết văn bản gốc.

![Gửi bí mật tự hủy & Lịch sử link phiên](./screenshots/01-send-secret.png)

1. Chọn **Gửi Tệp tin** *(tối đa tự đo theo máy, vd `500 MB` trên máy tính)* hoặc **Dán Văn bản mật**.
2. Chọn quy tắc tự hủy (**1 lượt mở tự hủy**, 3 hoặc 5 lượt; hết hạn sau 1 giờ / 24 giờ / 7 ngày), tùy chọn **Mã PIN**, và giữ bật **Đóng dấu chống chỉnh sửa (`ML-DSA-65`)**.
3. Nhấn **Mã hóa & Tạo Link Tự Hủy** → sao chép `/s/<id>#<key>` *(khóa sau dấu `#` không bao giờ gửi lên server)*.
4. **Link bí mật đã tạo trong phiên này:** Kể cả khi F5 tải lại trang, các link vừa tạo vẫn hiển thị kèm trạng thái trực tiếp (**`Còn 1/1 lượt`** hoặc **`Đã mở hết / Tự hủy`**) để bạn biết có ai mở chưa hoặc sao chép gửi lại.

### Giao diện phía người nhận (`/s/<id>#<key>`)

![Mở khóa bí mật với nút Sao chép / Tải ghim đầu trang](./screenshots/02-open-secret.png)

- Nhấn **Mở khóa** (nhập PIN nếu có) → giải mã & xác thực `AES-256-GCM` + chữ ký `ML-DSA-65` ngay trong bộ nhớ.
- Thanh nút **Sao chép nội dung** & **Tải tệp gốc** được ghim ngay **phía trên** vùng nội dung để tài liệu dài không cần cuộn xuống cuối trang.

---

## 2. Hộp Thư Nhận Tệp Kháng Lượng Tử (`/request` & `/r/<id>`)

Nhận ảnh CCCD, hồ sơ thuế, hợp đồng ký tên từ khách hàng mà người gửi không cần biết bất kỳ khái niệm mật mã nào.

![Hộp thư nhận tệp ML-KEM-1024](./screenshots/03-receive-dropzone.png)

1. Tại **`/request`**, đặt tiêu đề hộp thư và nhấn **Tạo Link Nhận**.
   - Trình duyệt tự sinh cặp khóa **`ML-KEM-1024` (NIST FIPS 203)**, chỉ đăng khóa công khai ở `/r/<id>` và giữ khóa bí mật tại máy bạn (`sessionStorage` + tùy chọn tải sao lưu).
2. Gửi link `/r/<id>` cho khách hàng. Họ kéo thả **1 hoặc nhiều tệp cùng lúc** — trình duyệt của họ tự mã hóa từng tệp riêng cho bạn trước khi gửi lên.
3. Quay lại **`/request`** → bấm **Làm mới** → bấm **Giải mã** rồi bấm nút **Tải về** từng tệp đã xác thực.

---

## 3. Tệp Tự Giải Mã Ngoại Tuyến `.locked.html` (`/offline`)

Đóng gói tệp để gửi email hoặc chép USB, mở được **vĩnh viễn không cần app, không cần mạng, không cần server**.

![Tạo tệp tự giải mã offline .locked.html](./screenshots/04-offline-vault.png)

1. Chọn **1 tệp, nhiều tệp hoặc cả thư mục** *(nhiều tệp/thư mục sẽ tự động nén ZIP trong trình duyệt)*.
2. Đặt mật khẩu (kèm lời nhắn / gợi ý tùy chọn) rồi nhấn **Tạo tệp `.locked.html`**.
3. Tệp `.locked.html` sinh ra **tự đồng bộ đúng tiếng Việt** (nếu bạn đang xem web bằng tiếng Việt) và tích hợp sẵn nút đổi **EN / VI** ngay góc trên phải khi mở offline.
4. Nhấp đúp mở tệp `.locked.html` bằng bất kỳ trình duyệt nào (qua `file://`, tắt mạng hoàn toàn), nhập mật khẩu xác thực `AES-256-GCM` + `SHA-256` rồi bấm **Tải tệp đã giải mã**.

---

## 4. Mã Hóa / Giải Mã Cục Bộ `.zkenc` & Nhập Tệp Khóa (`/encrypt`, `/decrypt`)

Công cụ chuyên sâu hỗ trợ `AES-256-GCM`, `XChaCha20-Poly1305`, `Camellia-CTR-HMAC`, hàm dẫn xuất khóa `Argon2id`/`PBKDF2`/`Scrypt`, **Mã hóa Lai Kháng lượng tử (`ML-KEM-1024` / `X25519`)** và đính kèm chữ ký số (`ML-DSA-65/87` / `Ed25519`).

![Mã hóa .zkenc với chế độ Lai Kháng lượng tử ML-KEM-1024](./screenshots/05-encrypt-pqc.png)

- **Giới hạn động:** Tới **`1 GB`** khi mã hóa tại máy (tự phân mảnh khi > 50 MB) và tới **`500 MB`** khi lưu bản mã lên **Kho Vault** (hỗ trợ lưu & giải mã tệp phân mảnh > 50 MB trong Vault).
- **Không cần copy-paste chuỗi khóa dài:** Trên **`/decrypt`** (cũng như Giải mã Vault, `/encrypt` và `/keys`), bấm **Nhập tệp khóa** để nạp thẳng file `.key`, `.pem`, `.txt`, `.sig` từ máy.

---

## 5. Khóa, Ký Số Tách Biệt & Đo Hiệu Năng PQC (`/keys`)

Sinh cặp khóa `ML-KEM-1024`, `X25519`, `ML-DSA-65/87`, `Ed25519`; ký & xác minh tệp tách biệt (`.sig`); và đo tốc độ mật mã kháng lượng tử trực tiếp trên CPU máy bạn.

![Khóa, Ký số & Benchmark PQC trực tiếp](./screenshots/06-keys-benchmark.png)

---

## 6. Kho Tự Host (Vault), Xác Thực 2FA & Thông Báo Email (`/vault`, `/settings`)

Tạo tài khoản tự host tùy chọn để lưu bản mã lâu dài trên máy chủ riêng và theo dõi thống kê tại `/dashboard`.
- **Xác thực 2FA (`/settings?tab=security`):** Bật/tắt mã OTP 6 số qua email. Khi server có SMTP thật, mã OTP gửi thẳng về email (không lộ mã điền nhanh).
- **3 công tắc thông báo độc lập (`/settings?tab=notifications`):**
  1. **Thông báo đăng nhập:** Gửi email kèm thời gian, IP và thiết bị mỗi lần đăng nhập.
  2. **Cảnh báo bảo mật & đổi mật khẩu:** Gửi ngay khi đổi mật khẩu, đặt lại mật khẩu, bật/tắt 2FA hoặc khóa tài khoản do sai 5 lần.
  3. **Tóm tắt hoạt động Vault:** Gửi thông báo khi tải lên/xóa tệp (đúng tên tiếng Việt) kèm nút **Gửi email tóm tắt ngay →** để nhận báo cáo tổng hợp tức thì.
