# Self-Hosting & Production Guide

## 1. Lightweight 2-Container Stack (Recommended Default)

Runs `Frontend (Nginx)` + `Backend (FastAPI + SQLite WAL + Local Encrypted Blobs)` with a single persistent volume:

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
cp .env.example .env
docker compose up -d --build
```

Open **http://localhost:3000** (API docs: **http://localhost:8000/docs**, health check: **http://localhost:8000/health**).

> Even without creating `.env`, `docker compose up -d --build` boots cleanly with development defaults.

---

## 2. Optional Full S3 + MongoDB Stack (`--profile full-s3`)

If you prefer MongoDB 6.0 + MinIO S3 object storage:

```bash
DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build
```

---

## 3. Production Hardening Checklist

Before exposing your self-hosted vault to the public internet:

1. **Generate a strong `SECRET_KEY`** (the backend refuses to start in `ENVIRONMENT=production` with a placeholder or `< 32`-char secret):
   ```bash
   python -c "import secrets; print(secrets.token_hex(32))"
   ```
2. **Set `ENVIRONMENT=production`** and configure your real domain in `ALLOWED_ORIGINS` (e.g. `ALLOWED_ORIGINS=["https://vault.yourdomain.com"]`).
3. **Terminate TLS (HTTPS)** in front of Nginx using Caddy, Traefik, or Certbot. Web Crypto API (`crypto.subtle`) requires a secure context (`https://` or `localhost`).
4. **Configure SMTP** (`SMTP_USERNAME`, `SMTP_PASSWORD`, `FROM_EMAIL`) if you want mandatory email OTP verification & 2FA emails. When SMTP is left empty, self-hosted registrations automatically bypass email verification so users are not locked out.
5. **Back up `/app/data`** (Docker volume `vault_data`) regularly. Note that because the server is zero-knowledge, losing a user's encryption password or private key makes their `.zkenc` files permanently unrecoverable.
