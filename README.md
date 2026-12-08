# 🔐 ZK-PQC Handoff — Zero-Knowledge Secure File & Secret Handoff

> **Share `.env` credentials, receive sensitive client documents, or lock portable offline files — with 100% browser-side encryption and real NIST Post-Quantum protection (`ML-KEM-1024` FIPS 203 & `ML-DSA-65/87` FIPS 204) working invisibly behind the scenes.** Zero login required.

🇻🇳 [Tiếng Việt](./README-vi.md) · 📘 [Crypto Spec (`.zkenc` v1)](./docs/CRYPTO_SPEC.md) · 🏗️ [Architecture](./docs/ARCHITECTURE.md) · 🚀 [Self-Hosting](./docs/SELF_HOSTING.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Handoff Demo](./docs/demo.gif)

---

## What Problem Does It Solve?

Instead of making people copy Base64 public keys or choose cipher modes, **ZK-PQC Handoff** organizes every workflow into **4 clean task-based sidebar groups** (*Secure Handoff*, *Local File Encryption*, *Post-Quantum Tools*, *Vault & Account*) — keeping all heavy cryptography invisible until you need it:

| Workflow | Everyday Scenario | How Zero-Knowledge & PQC Protect You |
|---|---|---|
| **📤 Send Secret (`/`)** | Send `.env` keys, passwords, SSH keys, or contracts over Slack/Zalo/Email without leaving them in chat history forever | Encrypted in your browser before upload (`AES-256-GCM`). The decryption key lives **only in the `#fragment`** of `/s/<id>#<key>` (browsers never send `#` to servers). Optional extra PIN + `ML-DSA-65` tamper seal. Auto-burns on server (`410 Gone`) after 1 download. |
| **📥 Request Files (`/request`)** | Collect ID scans, tax docs, or signed contracts from a client, candidate, or teammate safely | Click **Create Receive Link** → browser silently generates an **`ML-KEM-1024` (NIST FIPS 203)** keypair, publishes only the public key at `/r/<id>`, and keeps your private key in your browser. Senders just drag-and-drop; their browser encrypts directly for you before upload. |
| **🧳 Offline File (`.locked.html`, `/offline`)** | Email, USB-backup, or archive sensitive files/folders so the recipient can open them **without installing anything or needing any server** | Packages your file (or auto-zipped folder) + password into a single standalone `.locked.html` with strict `CSP: default-src 'none'` and pure Web Crypto API (`PBKDF2-SHA256` 200k + `AES-256-GCM` + `SHA-256`). Double-click offline via `file://` even 10 years later. |
| **🔬 Crypto Lab (`/lab`)** | Power users, students, & security engineers inspecting `.zkenc v1` headers, signing files, or benchmarking PQC | Full access to `.zkenc v1` encrypt/decrypt, `ML-KEM-1024`/`X25519` + `ML-DSA-65/87`/`Ed25519` key tools, live in-browser PQC benchmark, and optional Self-Hosted Vault (`/vault`). |

---

## Honest Comparison & Limitations

| Tool | Burn-After-Reading `#key` Links | Post-Quantum Receive Dropzone (`/r/:id`) | Standalone Offline `.locked.html` | NIST PQC (`ML-KEM` / `ML-DSA`) | Self-Hosted |
|---|---|---|---|---|---|
| **ZK-PQC Handoff (this repo)** | **Yes** (+ optional PIN & `ML-DSA-65` seal) | **Yes** (`ML-KEM-1024` FIPS 203) | **Yes** (`file://`, zero server) | **Yes** (`ML-KEM-1024`, `ML-DSA-65/87`) | **2 containers** (Nginx + FastAPI/SQLite) |
| **Send** (`timvisee/send`) | Yes | No | No | No | Yes (Node + Redis) |
| **Hat.sh** (`sh-dv/hat.sh`) | No (file-to-file only) | No | No (requires web app to decrypt) | No | Static |
| **age** (`FiloSottile/age`) | No (CLI) | No | No | Hybrid `ML-KEM-768` (CLI) | N/A |

**When to use an alternative instead:**
- Need **multi-GB streaming encryption with ~64 MB RAM in the browser** → use [**Hat.sh**](https://github.com/sh-dv/hat.sh).
- Need **CLI pipelines & DevOps automation** → use [**age**](https://github.com/FiloSottile/age).
- Need **transparent desktop/mobile cloud drive mounting** → use [**Cryptomator**](https://github.com/cryptomator/cryptomator).

**Honest limitations:**
- Originated as an academic research project and has **not** undergone an independent third-party cryptographic audit.
- **Hardware-adaptive file size limits** (auto-measured on startup from host RAM + free disk via `GET /api/limits` and browser memory, enforcing `min(client, server)` immediately on file selection): up to `500 MB` for Vault / Send Secret / Dropzone uploads, `100 MB` (`≤ 50 MB` recommended) for standalone `.locked.html`, and `1 GB` for local `.zkenc` on desktop hardware — automatically tightening on low-RAM devices (`100 MB / 25 MB / 250 MB`). All decryption flows verify integrity in memory first and wait for an explicit **Download** click.
- Outbound notification/OTP emails require configuring `SMTP_SERVER` / `SMTP_USERNAME` on your self-hosted server (disabled by default locally; dev OTP quick-fill is shown automatically when SMTP is unconfigured).

---

## Quick Start

### Option 1 — Run Full Handoff App Locally (No Docker Needed)

Start the lightweight embedded SQLite backend (Terminal 1):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

Start the frontend (Terminal 2):

```bash
cd frontend
npm ci
npm run dev
```

Open **http://localhost:5173** — all 3 Handoff workflows (`Send Secret`, `Request Files`, `Offline File (.html)`) and `Crypto Lab` work immediately with zero login (switch **EN / VI** at top-right).

> 💡 **Zero-Backend Offline Mode:** If you only start `frontend` (`npm run dev`), **`Offline File (.locked.html)`** and the entire **`Crypto Lab`** (`.zkenc v1`, PQC keys, signing, live benchmark) still work 100% locally with zero backend!

### Option 2 — Self-Host with Docker Compose (2 containers: Nginx + FastAPI/SQLite)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build
```

Open **http://localhost:3000** (API docs: **http://localhost:8000/docs**, health: **http://localhost:8000/health**). Uses embedded SQLite (WAL) + local encrypted blob storage. For MongoDB + MinIO S3 storage, run `DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build`. See [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) for production hardening.

---

## Architecture & Post-Quantum Wire Specs

```mermaid
graph TB
    subgraph Browser["🖥️ Browser (Zero-Knowledge Zone — Plaintext & Keys Never Leave)"]
        S1["📤 Send Secret\nAES-256-GCM + #key Fragment\n+ Optional PIN & ML-DSA-65 Seal"]
        S2["📥 Request Files\nML-KEM-1024 Keypair in Browser\n(Only Public Key Published)"]
        S3["🧳 Offline .locked.html\nPBKDF2-SHA256 + AES-256-GCM\nStandalone CSP-Locked HTML"]
        S4["🔬 Crypto Lab\n.zkenc v1 · ML-DSA-65/87 · Benchmark"]
    end

    S3 -->|"Double-click file:// offline forever"| DISK["Email / USB / Cold Archive (0 Server)"]
    S1 -->|"Ciphertext Only (no #key)"| API["FastAPI Blind Relay\n/api/handoff · SQLite WAL + Local Blobs"]
    S2 -->|"Ciphertext Encrypted to Public Key"| API
    S4 -.->|"Optional Self-Hosted Vault"| API
```

| Primitive | Standard | Public Key | Private Key | Ciphertext / Wrapped DEK / Signature |
|---|---|---|---|---|
| `X25519` (Classical KEM Wrap) | RFC 7748 + AES-256-GCM | `32 B` | `32 B` | `92 B` wrapped DEK |
| `ML-KEM-1024` (`Kyber1024`) | **NIST FIPS 203** + AES-256-GCM | `1,568 B` | `3,168 B` | `1,628 B` wrapped DEK |
| `Ed25519` (Classical Sign) | RFC 8032 | `32 B` | `32 B` | `64 B` signature |
| `ML-DSA-65` (`Dilithium3`) | **NIST FIPS 204** | `1,952 B` | `4,032 B` | `3,309 B` signature |
| `ML-DSA-87` (`Dilithium5`) | **NIST FIPS 204** | `2,592 B` | `4,896 B` | `4,627 B` signature |

Full binary `.zkenc` v1 wire specification & threat model: [docs/CRYPTO_SPEC.md](./docs/CRYPTO_SPEC.md).

---

## Testing & Verification

All suites run cleanly out of the box with zero external databases:

```bash
# Backend: Syntax check + Pytest (16 integration & security tests incl. /api/handoff burn & Dropzone isolation)
cd backend
pytest -v

# Frontend: ESLint (0 warnings) + Vitest (10 suites, 67 tests) + Production Build + 9 Full-Stack Chrome E2E Tests
cd frontend
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e   # Auto-starts temp SQLite FastAPI + Vite preview; covers file:// .locked.html, /s/:id burn, /r/:id ML-KEM-1024, Crypto Lab & Vault/Auth/Settings!
```

---

## Contributing & License

Contributions and security reviews are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md). Released under the [MIT License](./LICENSE).
