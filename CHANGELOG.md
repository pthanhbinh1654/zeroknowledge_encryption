# Changelog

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
