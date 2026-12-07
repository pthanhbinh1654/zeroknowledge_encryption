# Changelog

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
