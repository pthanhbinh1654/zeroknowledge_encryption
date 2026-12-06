# System Architecture

ZK-PQC Studio is intentionally split into two decoupled deployment modes so users can adopt only the operational complexity they need.

---

## Mode 1 — Zero-Backend Local Studio (Default)

```mermaid
graph LR
    USER["User Browser"] --> UI["React + Vite Static Bundle\n(GitHub Pages / Vercel / Local)"]
    UI --> CRYPTO["Client Crypto Core\nWeb Crypto API + @noble/post-quantum"]
    CRYPTO --> FILE[".zkenc v1 Container\n(Saved locally / USB / Cloud)"]
```

- **Zero servers, zero login, zero databases.**
- Runs 100% offline once loaded; works directly from static hosting (`npm run build` -> `frontend/dist/`).

---

## Mode 2 — Optional Self-Hosted Encrypted Vault

```mermaid
graph TB
    BROWSER["Browser (Encrypt / Decrypt / Sign)"] -->|HTTPS / Nginx /api/| NGINX["Frontend Container (Nginx)"]
    NGINX -->|proxy_pass /api/| API["Backend Container (FastAPI)"]
    API --> DB["Embedded SQLite WAL\n(default: /app/data/vault.db)"]
    API --> BLOBS["Local Encrypted Blob Store\n(default: /app/data/blobs)"]
    API -.->|--profile full-s3| MONGO["MongoDB 6.0 (Optional)"]
    API -.->|--profile full-s3| MINIO["MinIO S3 (Optional)"]
```

- **Lightweight Default (`docker compose up -d --build`):** Only 2 containers (`frontend` + `backend`) storing metadata in embedded SQLite (WAL mode) and ciphertexts in per-user isolated directories on a persistent Docker volume (`vault_data`).
- **Full S3/MongoDB Scale Profile (`--profile full-s3`):** Switches storage adapters via `DATABASE_BACKEND=mongodb` and `STORAGE_BACKEND=minio` with zero code changes.
- **Blind Server Guarantee:** FastAPI only authenticates accounts (Argon2id + JWT + DB-backed rate limits + optional 2FA OTP) and stores opaque ciphertexts and non-secret metadata headers.
