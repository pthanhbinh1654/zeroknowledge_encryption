# 🔐 ZK-PQC Studio — Zero-Knowledge Post-Quantum File Encryption

> **100% browser-side file & folder encryption, `.zkenc` header inspection, and detached digital signing using NIST Post-Quantum standards (`ML-KEM-1024` FIPS 203 & `ML-DSA-65/87` FIPS 204).** Use immediately with **zero login and zero backend**, or self-host an optional lightweight encrypted vault in one Docker command.

🇻🇳 [Tiếng Việt](./README-vi.md) · 📘 [Crypto Spec (`.zkenc` v1)](./docs/CRYPTO_SPEC.md) · 🏗️ [Architecture](./docs/ARCHITECTURE.md) · 🚀 [Self-Hosting](./docs/SELF_HOSTING.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Studio Demo](./docs/demo.gif)

---

## 10-Second Pitch

**Use ZK-PQC Studio when you want:**
- **Zero-install browser encryption & signing** with real NIST Post-Quantum primitives (`ML-KEM-1024` + `ML-DSA-65/87`) — open the page, drop a file, download a self-describing `.zkenc` v1 container in seconds with **no account required**.
- **Interactive Post-Quantum learning & live benchmarking** comparing `X25519` vs `ML-KEM-1024` and `Ed25519` vs `ML-DSA-65/87` directly on your own CPU.
- **An optional lightweight Self-Hosted Zero-Knowledge Vault** (`2` containers: Nginx + FastAPI/SQLite/local encrypted blobs; MongoDB + MinIO optional via `--profile full-s3`).

**Use an alternative instead when you need:**
- **Multi-GB streaming encryption with ~64 MB RAM in the browser** → use [**Hat.sh**](https://github.com/sh-dv/hat.sh) (classical XChaCha20-Poly1305/X25519 streaming).
- **Battle-tested CLI pipelines & C2SP interoperability** → use [**age**](https://github.com/FiloSottile/age) (`age-keygen -pq` supports hybrid ML-KEM-768 on the CLI).
- **Transparent desktop/mobile drive mounting over Dropbox/Google Drive** → use [**Cryptomator**](https://github.com/cryptomator/cryptomator).

**Honest limitations:**
- Originated as an academic research project and has **not** undergone an independent third-party cryptographic audit.
- Files larger than ~500 MB currently assemble chunks in browser RAM before download (Web Worker + File System Access API streaming is on the roadmap).

---

## Comparison with Similar Tools

| Tool | Runs In | Symmetric / KDF | Post-Quantum (NIST) | Detached Signatures | Self-Hosted Vault |
|---|---|---|---|---|---|
| **ZK-PQC Studio (this repo)** | **Browser (Zero-Backend) + Optional Vault** | `AES-256-GCM`, `XChaCha20-Poly1305`, `Argon2id` | **ML-KEM-1024 (FIPS 203)** + **ML-DSA-65/87 (FIPS 204)** | **Yes** (`ML-DSA-65/87`, `Ed25519`) | **Optional** (2-container SQLite or `--profile full-s3`) |
| **Hat.sh** (`sh-dv/hat.sh`) | Browser (Static) | `XChaCha20-Poly1305`, `Argon2id`, `X25519` | No | No | No |
| **age** (`FiloSottile/age`) | CLI | `ChaCha20-Poly1305`, `scrypt` | Hybrid `ML-KEM-768` (HPKE) | No | No |
| **Cryptomator** | Desktop / Mobile App | `AES-256-GCM/SIV` | Roadmap in Cryptomator Hub (X-Wing/ML-KEM) | No | Syncs via 3rd-party clouds |
| **Send** (`timvisee/send`) | Browser (Ephemeral) | `AES-GCM` | No | No | Temporary links only |

---

## Quick Start

### Option 1 — Zero-Backend Local Studio (10 seconds, no Docker, no login)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption/frontend
npm ci
npm run dev
```

Open **http://localhost:5173** and start encrypting, inspecting `.zkenc` files, signing with `ML-DSA-65/87`, and running live PQC benchmarks immediately.

### Option 2 — Lightweight Self-Hosted Vault (2 containers: Nginx + FastAPI/SQLite)

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build
```

Open **http://localhost:3000** (API docs: **http://localhost:8000/docs**, health: **http://localhost:8000/health**). Uses embedded SQLite (WAL) + local encrypted blob storage — no MongoDB or MinIO setup required.

### Option 3 — Full S3 / MongoDB Stack (`--profile full-s3`)

```bash
cp .env.example .env
make up-s3
# Or without make:
DATABASE_BACKEND=mongodb STORAGE_BACKEND=minio docker compose --profile full-s3 up -d --build
```

See [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) for production hardening (`SECRET_KEY` fail-fast check, HTTPS, optional SMTP/hCaptcha).

---

## Architecture & `.zkenc` v1 Container

All sensitive operations happen strictly in the browser — plaintext, passwords, DEKs, and private keys never touch the server.

```mermaid
graph TB
    subgraph Browser["🖥️ Browser (Zero-Knowledge Zone — Works Offline)"]
        IN[/"File or Folder"/] --> ENC["AES-256-GCM / XChaCha20-Poly1305\n(Argon2id OR ML-KEM-1024 / X25519 Wrap)"]
        ENC --> SIG["Optional Detached Signature\nML-DSA-65 / ML-DSA-87 / Ed25519"]
        SIG --> PKG[".zkenc v1 Binary Container\nMagic 'ZKENC' + Version + JSON Header + Ciphertext"]
    end

    PKG -->|"Local Download (0 server)"| DISK["Local Disk / USB / Cloud Drive"]
    PKG -.->|"Optional Vault Upload (Ciphertext Only)"| API["FastAPI Vault\n(JWT · Rate Limit · Lockout)"]
    API -.-> STORE["SQLite WAL + Local Blobs\n(or --profile full-s3: MongoDB + MinIO)"]
```

**Wire Sizes of Post-Quantum Primitives (verified by automated tests & live in-browser benchmark):**

| Primitive | Standard | Public Key | Private Key | Ciphertext / Wrapped DEK / Signature |
|---|---|---|---|---|
| `X25519` (Classical KEM Wrap) | RFC 7748 + AES-256-GCM | `32 B` | `32 B` | `92 B` wrapped DEK |
| `ML-KEM-1024` (`Kyber1024`) | **NIST FIPS 203** + AES-256-GCM | `1,568 B` | `3,168 B` | `1,628 B` wrapped DEK |
| `Ed25519` (Classical Sign) | RFC 8032 | `32 B` | `32 B` | `64 B` signature |
| `ML-DSA-65` (`Dilithium3`) | **NIST FIPS 204** | `1,952 B` | `4,032 B` | `3,309 B` signature |
| `ML-DSA-87` (`Dilithium5`) | **NIST FIPS 204** | `2,592 B` | `4,896 B` | `4,627 B` signature |

Full wire layout & threat model: [docs/CRYPTO_SPEC.md](./docs/CRYPTO_SPEC.md).

---

## Testing & Verification

All suites run cleanly out of the box without external databases:

```bash
# Frontend: ESLint (zero warnings) + Vitest (12 suites, 76 tests) + Build + Real Chrome E2E
cd frontend
npm ci
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e

# Backend: Python 3.11+ Syntax check + Pytest (14 tests incl. real SQLite/LocalBlob & 429 rate-limit)
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
```

---

## Contributing & License

Contributions and security reviews are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md). Released under the [MIT License](./LICENSE).
