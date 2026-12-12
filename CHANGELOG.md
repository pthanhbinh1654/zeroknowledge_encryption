# Changelog

## [2.0.1] — Production Hardening, Anti-Enumeration, DOM Resilience & Zero-Silent-Failure UX

### Security & Standards
- **Anti-Account-Enumeration (`backend/app/api/auth.py`):** `POST /api/auth/login` now returns a uniform `401` for nonexistent emails and wrong passwords, and `POST /api/auth/request-password-reset` returns a uniform `200 OK` without leaking whether an email is registered (matching `/api/auth/request-otp`). Added `test_auth_anti_enumeration` regression test.
- **RFC 5987 Export Headers (`backend/app/api/security.py`):** Audit log CSV export now sets `Content-Disposition: attachment; filename="<ascii>"; filename*=UTF-8''<encoded>` with `text/csv; charset=utf-8`.
- **Attribution & Metadata Sync:** Added root `NOTICE` file, added `"license": "MIT"` & `"author"` to `frontend/package.json`, synchronized `VERSION = "2.0.1"` across frontend and backend, and added `.vite/` to `.gitignore`.

### Frontend Resilience & UX
- **Chrome Translate / Extension Crash Guard & `ErrorBoundary`:** Added `translate="no" class="notranslate"` and `<meta name="google" content="notranslate">` in `frontend/index.html`, installed a safe `Node.prototype.removeChild` / `insertBefore` DOM guard in `frontend/src/main.tsx`, and wrapped `<App />` in a bilingual `ErrorBoundary`.
- **Single Non-Overlapping Toast Host (`main.tsx`, `App.tsx`):** Removed the duplicate `<Toaster />` mount from `main.tsx` and offset the single `<Toaster />` (`top: 68px`) in `App.tsx` so toasts never obscure top-right navigation controls.
- **Accessible Delete Confirmation Modal (`FilesPage.tsx`):** Replaced both native `window.confirm()` dialogs (single and bulk Vault deletion) with an accessible Headless UI `<Modal>` dialog.
- **Non-Silent Error States with Retry:** Upgraded `FilesPage.tsx`, `RequestDropzonePage.tsx`, `Dashboard.tsx`, and `ProfilePage.tsx` so API/network failures render explicit error states with a **Retry** button instead of silently presenting `0 files` or an empty inbox.

---

## [2.0.0] — Zero-Knowledge PQC Handoff, Adaptive Limits, Modular Docs & Verified SMTP

### Added
- **Hardware-Adaptive File Limits (`GET /api/limits` + `useAppLimits()`):** Backend auto-measures real host RAM and free disk (`ctypes` on Windows / `/proc/meminfo` on Linux + `shutil.disk_usage`) and frontend measures browser memory (`deviceMemory` / `jsHeapSizeLimit`), enforcing `min(client, server)` immediately on file selection/drop across every page (up to `500 MB` Vault/Send/Dropzone, `100 MB` `.locked.html`, `1 GB` `.zkenc` on desktop; auto-tightening on low-RAM hosts).
- **Sent Secret Link Session History (`SendDropPage.tsx`):** Persists created links in `sessionStorage` across reloads with live read-only status badges (`X/Y left` vs `Opened / Burned`), 1-click refresh, copy, and clear actions.
- **Multi-File Receive Dropzone (`SubmitDropzonePage.tsx`):** Supports selecting/dropping multiple files at once with per-file size/slot guards and sequential ML-KEM-1024 encrypted upload progress.
- **Bilingual `.locked.html` (`self_decrypting_html.ts`):** Matches the active web language (`EN` / `VI`) on generation and includes a zero-network offline `EN / VI` toggle button inside the standalone file.
- **Key File Import & Dark Mode Polish:** Added `.key`/`.pem`/`.txt`/`.sig` file import across `/decrypt`, Vault `DecryptModal`, `/encrypt`, and `/keys`, plus a high-contrast custom signing file picker and native `color-scheme: light / dark`.
- **Modular Documentation & Fresh v2.0 Media:** Reorganized `README.md` / `README-vi.md` into concise visual hubs with newly captured `docs/demo.gif` + `docs/screenshots/*.png` linking to `docs/SETUP.md`, `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`, and `docs/CRYPTO_SPEC.md`.

### Fixed
- **Manual-Only Decryption Downloads:** Removed surprise auto-downloads across `/s/:id`, `/request`, Vault `/files`, and `.locked.html`; all decryption flows verify integrity in memory first and wait for an explicit Download click. Pinned Copy/Download actions above long revealed secrets on `/s/:id`.
- **Chunked (>50 MB) Vault Save & Guest Visibility:** `/encrypt` now stores chunked >50 MB files in Vault as self-contained `.zkenc` containers (`FileService.downloadAndDecryptFile` auto-unpacks & calls `decryptLargeFile`) and shows a clear sign-in-to-Vault link when unauthenticated.
- **2FA Login Redirect & Plain-Language Bilingual Feedback:** Fixed `PublicRoute`/`ProtectedRoute` unmounting `LoginPage` during 2FA submit, unified friendly errors in `userFeedback.ts`, and eliminated duplicate toast + inline errors across pages including `VerifyOTPPage`.
- **Real RFC 5322 SMTP Delivery & Notification Wiring (`email_service.py`, `auth.py`, `encrypted_file.py`, `user.py`):** Added `Date`, `Message-ID`, UTF-8 `text/plain` + `text/html` multipart bodies, port `465` (`SMTP_SSL`) + `SMTP_USE_TLS`, fixed empty `to_email` on Vault uploads & fresh OTP email on unverified-account sign-in, wired all 3 independent Settings toggles (Login Alerts, Security/Password/2FA Alerts, Vault Upload/Delete + on-demand Summary), hid `development_otp` when real SMTP is active, surfaced live `smtp_configured` status, isolated pytest/Playwright from local `.env`, and added a real TCP SMTP integration test suite (`test_smtp_email_delivery.py`).

## [1.1.1] — UX Polish, Live QA Hardening & Frontend Slim-Down

### Changed & Improved
- **Task-Based 4-Group Navigation (`StudioLayout.tsx`):** Reorganized navigation into 4 clear sidebar groups (*Secure Handoff*, *Local File Encryption*, *Post-Quantum Tools*, *Vault & Account*) with a responsive mobile slide-over drawer and unified EN/VI + Dark/Light header controls.
- **Canonical `.zkenc` Vault Downloads & Hybrid Vault Decryption:** Vault encrypted downloads now pack ciphertext + `X-File-Metadata` into standard `.zkenc v1` files (directly inspectable & decryptable in `/decrypt`), and Vault `DecryptModal` auto-detects and decrypts `ML-KEM-1024` / `X25519` hybrid files.
- **Keys, Sign & Benchmark UX (`StudioKeysBenchmarkPage.tsx`):** Grouped 5 algorithms by purpose (*File Encryption* vs *Digital Signatures*) with plain-language guides, explicit color-coded labels above every Private/Public/Signature box, and 1-click Copy + `.key`/`.sig` download buttons.
- **Explicit Pre-Flight Limits & Honest Settings:** Added visible size/character guards (`100 MB` Vault/Send/Dropzone, `50 MB` Offline `.locked.html`, `500 MB` local `.zkenc`, `500k` text chars), deep-linked 2FA shortcuts straight to `/settings?tab=security`, removed the redundant Preferences tab, and added an honest SMTP delivery notice.

### Fixed
- Fixed SQLite ISO-string `uploaded_at.isoformat()` crash in `EncryptedFileService.get_user_file_stats()` that caused Dashboard Vault counts and algorithm charts to display `0`.
- Fixed optional hCaptcha bypass when `VITE_HCAPTCHA_SITE_KEY` is unset, `AuthContext` sync after email OTP verification, PIN retry caching on one-time drops, Vault `file_id`/`auth_tag`/rename/delete synchronization, and Settings notification toggles.
- Defaulted direct `python main.py` execution to `HOST=127.0.0.1` (overridable via `HOST`/`PORT` env vars; Docker continues binding `0.0.0.0` explicitly).

### Slim-Down & Performance (Measured)
- Migrated `OfflineExportManager` from `@mui/material` + `framer-motion` + `file-saver` to pure Tailwind CSS + Heroicons + native Blob download.
- Removed **34 unreachable legacy files (~11,683 lines)** and pruned **31 unused runtime dependencies** (`47 -> 16`, removing 144 transitive packages).
- Cut production `dist/` size from **`1,238.2 KB` -> `968.1 KB` (-21.8%)**, eliminated `vendor-mui` (**`298.5 KB` -> `0 KB`**), reduced `VaultPortalPage` chunk (**`248.6 KB` -> `149.9 KB`**), and cut bundled Vite modules by **44.8%** (`2,639 -> 1,457`).

## [1.1.0] — Zero-Knowledge Secure Handoff UX Pivot

### Added
- **📤 One-Time Self-Destructing Secret Drops (`/`, `/send`, `/s/:dropId#<key>`):** Send files or secret text (`.env`, API keys, passwords) encrypted in-browser (`AES-256-GCM`) with the decryption key stored exclusively in the URL `#fragment` (never sent to the server), optional PIN protection, optional `ML-DSA-65` tamper seal, and automatic server-side burn (`410 Gone`) after the final download.
- **📥 Post-Quantum Secure Receive Dropzone (`/request`, `/r/:requestId`):** Generate a 1-click receive link backed by an automatic browser-generated `ML-KEM-1024` (NIST FIPS 203) keypair. Senders drag-and-drop files without seeing any cryptographic keys; their browser encrypts directly to the owner's public key before upload, and the owner decrypts & saves locally in 1 click.
- **🧳 Portable Offline Self-Decrypting Vault (`.locked.html`, `/offline`):** Package any file or auto-zipped folder + password + optional note/hint into a single standalone `.locked.html` file with strict `CSP: default-src 'none'` and zero-dependency native Web Crypto API (`PBKDF2-SHA256` 200k + `AES-256-GCM` + `SHA-256`) unlock UI — double-click via `file://` completely offline forever.
- **🔬 Crypto Lab (`/lab`):** Organizes power-user tools (`.zkenc v1` encrypt/decrypt/inspect, `ML-KEM-1024`/`ML-DSA-65/87` key tools, live PQC benchmark, and Self-Hosted Vault) cleanly outside the primary everyday flows.
- **Backend `/api/handoff` Blind Relay Endpoints & Full-Stack E2E Tests:** Added `backend/app/api/handoff.py`, `backend/tests/test_handoff_api.py` (16 total backend tests), `handoff-and-offline-html.test.ts` (79 total Vitest tests), Vite dev/preview `/api` proxy, and `frontend/e2e/handoff-e2e.spec.ts` (6 real-Chrome Playwright E2E flows including opening `.locked.html` directly over `file://`).

## [1.0.0] — Revamp Release

### Added
- **Local-First Zero-Backend Studio Mode:** Encrypt, decrypt, inspect, generate keys, sign/verify files, and benchmark PQC directly in the browser with zero login or backend setup.
- **Unified `.zkenc` v1 Binary Container Format:** Canonical magic-prefixed container (`ZKENC\x01`) with instant header inspection (`inspectZkenc`) and backward compatibility for legacy files.
- **Real NIST Post-Quantum Cryptography (FIPS 203 & 204):** `ML-KEM-1024` (`Kyber1024`) authenticated key wrapping + `ML-DSA-65/87` (`Dilithium3`/`Dilithium5`) detached signatures via `@noble/post-quantum`, plus `XChaCha20-Poly1305` via `@noble/ciphers`.
- **Live In-Browser Classical vs Post-Quantum Benchmark:** Real-time measurements of `X25519` vs `ML-KEM-1024`, `Ed25519` vs `ML-DSA-65/87`, and `AES-256-GCM` vs `XChaCha20-Poly1305`.
- **Lightweight Default Self-Hosted Vault:** Embedded SQLite WAL document store + local encrypted blob storage (`2` containers instead of `4`), with MongoDB + MinIO retained as optional `--profile full-s3`.
- **Automated Quality Gates:** GitHub Actions CI, GitHub Pages static demo deployment, real on-disk SQLite/LocalBlob integration tests, and real Chromium Playwright E2E tests.
- **Bilingual UI (EN/VI):** English default with 1-click English/Vietnamese switcher.

### Security Fixes
- Enforced authenticated `AES-256-GCM` key wrapping (eliminated plaintext DEK exposure in `wrappedKey`).
- Separated `metadata.authTag` from detached `metadata.signature` to prevent tag clobbering.
- Closed unauthenticated password reset vulnerability, 2FA OTP truthy-dict bypass, JWT token-type confusion, NoSQL `$regex` injection, CSV formula injection, and wildcard CORS in production.
- Enforced DB-backed rate limiting (`429`), 5-attempt login lockout (`423`), fail-fast production `SECRET_KEY` validation, and fixed Nginx `/api/` proxy prefix + `client_max_body_size 110M`.

### Performance & Cleanup
- Single-KDF chunked encryption + Web Crypto hardware SHA-256 reduced 105 MB encrypt/decrypt/verify time from >31s to ~4.3s.
- Code-split Vite routes & vendor chunks, cutting main entry JS from `1,774 kB` (`511 kB` gzip) down to `53.5 kB` (`16.5 kB` gzip).
- Removed duplicate pages, placeholder analytics KPIs, silent `MockService` fallbacks, broken `deploy.sh`, and dead HSM configs.
