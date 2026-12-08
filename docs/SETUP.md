# 🚀 Setup, Installation & Self-Hosting Guide

← [Back to README](../README.md) · 🇻🇳 [README Tiếng Việt](../README-vi.md) · 📖 [User Guide](./USER_GUIDE.md) · 🏗️ [Architecture](./ARCHITECTURE.md)

ZK-PQC Handoff `v2.0` runs natively on **Windows (no WSL required)**, **macOS**, **Linux**, or **Docker**. By default it uses embedded **SQLite (WAL)** + **Local Encrypted Blob Storage** — zero external database or S3 containers needed.

---

## Option 1 — Run Natively (No Docker, No WSL Needed)

**Prerequisites:** Python `3.10+` and Node.js `18+`.

### 1. Clone the `v2.0` branch
```bash
git clone -b v2.0 https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
```

### 2. Start Backend (Terminal 1)
```powershell
# Windows PowerShell (native — no WSL)
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```
```bash
# macOS / Linux
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 3. Start Frontend (Terminal 2)
```bash
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173** (API docs: **http://127.0.0.1:8000/docs**, Health & Measured Limits: **http://127.0.0.1:8000/api/limits**).

> **0-Backend Local Mode:** If you only run `frontend` (`npm run dev` or host `frontend/dist/` statically), **Offline `.locked.html` (`/offline`)** and the entire **Crypto Lab** (`.zkenc v1`, `ML-KEM-1024`/`ML-DSA-65/87`, live PQC benchmark) still work 100% offline with zero backend!

---

## Option 2 — Docker Compose (2 Containers: Nginx + FastAPI/SQLite)

```bash
git clone -b v2.0 https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
cp .env.example .env
docker compose up -d --build
```

Open **http://localhost:3000**.

To scale with **MongoDB 6.0 + MinIO S3** instead of embedded SQLite + LocalBlob:
```bash
DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build
```

---

## Configuration (`.env`)

Copy `.env.example` to `backend/.env` (native run) or `.env` (Docker Compose). Both `*.env` files are gitignored.

### 1. Hardware-Adaptive File Limits (Automatic)
By default `MAX_FILE_SIZE=0`: on startup the backend measures host RAM (`ctypes` on Windows / `/proc/meminfo` on Linux) + free disk (`shutil.disk_usage`) and serves the safe ceiling at `GET /api/limits`. The browser measures `navigator.deviceMemory` + JS heap and enforces `min(client, server)` immediately upon file selection.
- Set an explicit byte value (e.g. `MAX_FILE_SIZE=262144000` for 250 MB) if you want a fixed server cap.

### 2. Optional SMTP Email (2FA OTP, Security Alerts & Vault Activity Summary)
When `SMTP_USERNAME` / `SMTP_PASSWORD` are empty, outbound email is skipped cleanly and local dev shows a quick-fill OTP button for testing.

To enable **real 2FA OTP & email notifications**, add to `backend/.env`:
```env
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_USE_TLS=true
SMTP_USERNAME=your-account@gmail.com
SMTP_PASSWORD=your-16-char-app-password
FROM_EMAIL=your-account@gmail.com
```
- **Gmail:** Requires Google 2-Step Verification + a 16-character [App Password](https://myaccount.google.com/apppasswords). *(Tip: for personal Gmail-to-Gmail testing, click "Not spam" once on the first test email. For multi-user production, use a custom-domain transactional SMTP like Brevo, Resend, Mailgun, or Amazon SES with SPF/DKIM/DMARC.)*
- **Implicit SSL (Port 465):** Set `SMTP_PORT=465` and `SMTP_USE_TLS=true` — backend automatically switches to `SMTP_SSL`.
- **Local Dev Relay (Mailpit / MailHog):** Set `SMTP_SERVER=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_USE_TLS=false`.
- Verify live status in **Settings → Notifications**: the indicator turns green (*"SMTP is configured on this server"*) and unlocks the **Send summary email now** button.

### 3. Production Hardening Checklist
1. Generate a 64-hex `SECRET_KEY`: `python -c "import secrets; print(secrets.token_hex(32))"` (backend refuses to start in `ENVIRONMENT=production` with default/short secrets).
2. Set `ENVIRONMENT=production` and restrict `ALLOWED_ORIGINS` to your HTTPS domain.
3. Terminate TLS (HTTPS) in front of Nginx (Caddy / Traefik / Certbot) — Web Crypto API requires HTTPS or `localhost`.
4. Back up `backend/data/` (or Docker volume `vault_data`) regularly.

---

## Running the Full Test Suite

```bash
# Backend: zero SyntaxWarnings + 18 pytest integration, security & real TCP SMTP tests
cd backend
python -W error::SyntaxWarning -m compileall -f -q app main.py tests scripts
pytest -v

# Frontend: ESLint (0 warnings) + 67 Vitest tests + Production Build + 10 real-Chrome Playwright E2E flows
cd frontend
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e
```
