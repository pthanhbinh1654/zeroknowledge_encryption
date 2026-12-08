# 🏗️ System Architecture & Technology Stack (`v2.0`)

← [Back to README](../README.md) · 🇻🇳 [README Tiếng Việt](../README-vi.md) · 🚀 [Setup Guide](./SETUP.md) · 📘 [Crypto Spec](./CRYPTO_SPEC.md)

ZK-PQC Handoff `v2.0` is built on a **Zero-Knowledge Blind-Server architecture**: every cryptographic operation executes inside the user's browser, while the optional FastAPI backend handles only opaque ciphertexts, atomic burn-after-reading counters, and account/SMTP workflows.

---

## Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend UI** | React 18 · TypeScript 5 · Vite 6 · Tailwind CSS 3 · HeadlessUI · Heroicons | Single cohesive UI system (`vendor-mui` eliminated), responsive EN/VI + Light/Dark mode, lazy route chunks. |
| **Client Cryptography** | Web Crypto API (`AES-256-GCM`, `PBKDF2`, `SHA-256`) · `@noble/post-quantum` (`ML-KEM-1024`, `ML-DSA-65/87`) · `@noble/ciphers` (`XChaCha20-Poly1305`) · `@noble/curves` (`X25519`, `Ed25519`) · `hash-wasm` (`Argon2id`) · `JSZip` | 100% browser-side encryption, authenticated key wrapping, detached PQC signing, `.zkenc v1` binary packing, and standalone `.locked.html` generation. |
| **Backend API** | Python 3.11+ · FastAPI · Pydantic v2 · Passlib (`Argon2id`) · PyJWT | Blind handoff relay (`/api/handoff`), encrypted Vault metadata (`/api/encrypted`), adaptive hardware probe (`/api/limits`), session-revoked JWT auth, DB-backed rate limiting, RFC 5322 SMTP email service. |
| **Storage (Default)** | Embedded **SQLite (WAL)** + **Local Encrypted Blob Store** (`backend/data/`) | Zero external DB/S3 containers; runs natively on Windows (no WSL), macOS, Linux, or 2-container Docker Compose. |
| **Storage (Optional Scale)** | MongoDB 6.0 + MinIO S3 (`--profile full-s3`) | Drop-in adapter switch via `DATABASE_BACKEND=mongodb` & `STORAGE_BACKEND=minio`. |
| **Quality & CI** | Pytest (18 tests incl. real TCP SMTP) · Vitest (67 tests) · Playwright E2E (10 real-Chrome flows) · ESLint (0 warnings) · GitHub Actions | Full-stack automated verification on every push/PR. |

---

## Mode 1 — Zero-Backend Local Studio & Offline `.locked.html`

```mermaid
graph LR
    USER["User Browser"] --> UI["React + Vite Static Bundle"]
    UI --> CRYPTO["Client Crypto Core\nWeb Crypto + @noble/post-quantum"]
    CRYPTO --> ZKENC[".zkenc v1 Container\n(Local / USB / Cloud)"]
    CRYPTO --> HTML[".locked.html Vault\n(CSP: default-src 'none' · file://)"]
```

- Zero servers, zero login, zero network calls during encryption, decryption, signing, or benchmarking.

---

## Mode 2 — Full Handoff & Self-Hosted Vault

```mermaid
graph TB
    BROWSER["Browser (100% Client-Side Crypto)\n#key fragment never sent to server"] -->|HTTPS / /api/| NGINX["Nginx Reverse Proxy\n(or Vite Dev Proxy)"]
    NGINX --> API["FastAPI Blind Relay & Auth API"]
    API --> LIMITS["Hardware Probe (/api/limits)\nHost RAM + Free Disk -> min(client, server)"]
    API --> DB["SQLite WAL (Default)\n/ MongoDB (--profile full-s3)"]
    API --> BLOBS["Local Encrypted Blobs ({file_id}.enc)\n/ MinIO S3 (--profile full-s3)"]
    API -.->|Optional SMTP TLS/SSL| MAIL["RFC 5322 Email Service\n(2FA OTP, Security Alerts, Vault Summary)"]
```

### Key Architectural Guarantees
1. **Zero-Knowledge Trust Boundary:** Plaintexts, file passwords, URL `#key` fragments, and `ML-KEM`/`ML-DSA` private keys are never transmitted to FastAPI or persisted in `localStorage` (temporary Dropzone keys and sent-link history use tab-scoped `sessionStorage`).
2. **Atomic One-Time Burn (`_handoff_lock`):** Concurrent `/claim` requests on a 1-download secret drop are serialized so only one client can claim the final download before permanent deletion (`410 Gone`).
3. **Hardware-Adaptive Limits (`GET /api/limits` + `useAppLimits()`):** Backend inspects real host RAM & free disk (`ctypes` on Windows / `/proc/meminfo` on Linux + `shutil.disk_usage`) and frontend inspects `deviceMemory` + JS heap limit, enforcing `min(client, server)` immediately inside every `onChange`/`onDrop` file handler.
4. **Chunked Vault Interop (> 50 MB up to 500 MB):** Files over 50 MB are encrypted in chunks and uploaded to Vault as self-contained `.zkenc v1` containers; `FileService.downloadAndDecryptFile()` auto-detects the `ZKENC` magic header and dispatches to `decryptLargeFile()`.
5. **RFC 5322 Transactional SMTP:** Supports port `465` (`SMTP_SSL`), port `587` (`STARTTLS`), and local relays (`SMTP_USE_TLS=false`) with UTF-8 `text/plain` + `text/html` multipart bodies, `Date`/`Message-ID` headers, and 3 independent Settings toggles (`email_enabled`, `security_alerts`, `activity_summary`).
