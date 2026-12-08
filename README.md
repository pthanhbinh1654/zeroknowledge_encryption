# 🔐 ZK-PQC Handoff `v2.0` — Zero-Knowledge Post-Quantum File & Secret Handoff

> **Send self-destructing secrets (`.env`/API keys), receive client files via a Post-Quantum dropzone, or seal files into standalone offline `.locked.html` vaults — encrypted 100% in your browser with NIST FIPS 203 (`ML-KEM-1024`) & FIPS 204 (`ML-DSA-65/87`).** Zero login required.

🇻🇳 [Tiếng Việt](./README-vi.md) · 🚀 [Setup & Install](./docs/SETUP.md) · 📖 [Visual User Guide](./docs/USER_GUIDE.md) · 🏗️ [Architecture & Stack](./docs/ARCHITECTURE.md) · 📘 [Crypto Spec](./docs/CRYPTO_SPEC.md)

[![CI](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml/badge.svg)](https://github.com/pthanhbinh1654/zeroknowledge_encryption/actions/workflows/ci.yml)
[![NIST FIPS 203/204](https://img.shields.io/badge/PQC-ML--KEM--1024%20%2B%20ML--DSA--65%2F87-0ea5e9?style=flat-square)](docs/CRYPTO_SPEC.md)
[![Zero-Knowledge](https://img.shields.io/badge/Zero--Knowledge-100%25%20Client--Side-10b981?style=flat-square)](docs/CRYPTO_SPEC.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

![ZK-PQC Handoff v2.0 Demo](./docs/demo.gif)

---

## Documentation Hub

| Guide | What you will find |
| :--- | :--- |
| 🚀 **[Setup & Self-Hosting (`docs/SETUP.md`)](./docs/SETUP.md)** | Run natively on **Windows (no WSL needed)**, macOS/Linux, 0-Backend mode, 2-container Docker Compose, hardware-adaptive limits, and **SMTP setup** (Gmail / Brevo / Resend) for 2FA & email alerts. |
| 📖 **[Visual User Guide (`docs/USER_GUIDE.md`)](./docs/USER_GUIDE.md)** | Step-by-step walkthrough with **screenshots of every v2.0 feature**: Burn-after-reading links & session history, multi-file PQC dropzones, bilingual offline `.locked.html`, `.zkenc` encrypt/decrypt + key file import, Vault & 2FA. |
| 🏗️ **[Architecture & Tech Stack (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)** | Full tech stack table, Mermaid architecture diagrams, Zero-Knowledge trust boundary, `/api/limits` hardware auto-measurement, and RFC 5322 email pipeline. |
| 📘 **[Cryptographic Spec (`docs/CRYPTO_SPEC.md`)](./docs/CRYPTO_SPEC.md)** | `.zkenc v1` binary container layout, `ML-KEM-1024` / `ML-DSA-65/87` / `AES-256-GCM` / `XChaCha20-Poly1305` details, threat model, and honest limitations. |

---

## What It Solves (4 Task-Focused Workflows)

| Workflow | Everyday Problem | Zero-Knowledge & PQC Guarantee |
| :--- | :--- | :--- |
| **📤 Send Secret (`/`)** | Share `.env`, API keys, or contracts via chat/email without leaving plaintext behind | `AES-256-GCM` in-browser; decryption key stays in `#fragment` (never sent to server); optional PIN + `ML-DSA-65` seal; live session history (`X/Y left` / burned); actions pinned above long text. |
| **📥 Receive Files (`/request`)** | Collect ID scans, tax docs, or signed PDFs from clients safely | 1-click `/r/<id>` link backed by browser-generated **`ML-KEM-1024`**; senders drop **1 or multiple files** encrypted straight to your public key; manual download after decrypt. |
| **🧳 Offline `.locked.html` (`/offline`)** | Email or USB-archive sensitive files that open **with 0 server & 0 app** | Packs file or auto-zipped folder into 1 standalone `.locked.html` (`CSP: default-src 'none'`, Web Crypto `PBKDF2-SHA256` + `AES-256-GCM` + `SHA-256`) matching your web language (`EN`/`VI`) with an offline language switch. |
| **🔬 Crypto Lab & Vault (`/lab`)** | Inspect `.zkenc v1`, sign/verify files, benchmark PQC, or store encrypted copies | `.zkenc v1` encrypt/decrypt with **key-file import**, `ML-KEM-1024`/`ML-DSA-65/87` tools, live CPU benchmark, and optional Self-Hosted Vault (`/vault`) with 2FA & SMTP alerts. |

---

## Honest Comparison & Known Limitations

| Tool | Burn-After-Reading `#key` | PQC Receive Dropzone (`/r/:id`) | Standalone Offline `.locked.html` | NIST PQC (`ML-KEM`/`ML-DSA`) | Self-Hosted |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **ZK-PQC Handoff `v2.0`** | **Yes** (+ PIN, seal, history) | **Yes** (multi-file `ML-KEM-1024`) | **Yes** (`file://`, bilingual EN/VI) | **Yes** (`ML-KEM-1024`, `ML-DSA-65/87`) | **2 containers** or native SQLite |
| **Send** (`timvisee/send`) | Yes | No | No | No | Yes (Node + Redis) |
| **Hat.sh** (`sh-dv/hat.sh`) | No | No | No | No | Static |
| **age** (`FiloSottile/age`) | No (CLI) | No | No | Hybrid `ML-KEM-768` (CLI) | N/A |

- **Not third-party audited:** Originated as a research & engineering project; do not treat as a FIPS-certified commercial appliance.
- **Hardware-adaptive limits:** Auto-measured from host RAM/free disk (`GET /api/limits`) + browser memory (`min(client, server)`): up to **`500 MB`** for Vault/Send/Dropzone, **`100 MB`** (`≤ 50 MB` recommended) for `.locked.html`, and **`1 GB`** for local `.zkenc` on desktop — automatically tightening on low-RAM hosts. Need multi-GB browser streaming? Consider [**Hat.sh**](https://github.com/sh-dv/hat.sh) or CLI [**age**](https://github.com/FiloSottile/age).
- **Branches:** [`v1.0`](../../tree/v1.0) (`v1.0.0`) preserves the original release; `main` / [`v2.0`](../../tree/v2.0) (`v2.0.0`) is this redesigned release.

---

## 30-Second Quick Start

```bash
git clone https://github.com/pthanhbinh1654/zeroknowledge_encryption.git
cd zeroknowledge_encryption
docker compose up -d --build   # -> http://localhost:3000
```

> No Docker / No WSL? Run natively with Python 3.10+ & Node 18+ in 2 commands — see **[docs/SETUP.md](./docs/SETUP.md)**.

---

## Contributing & License

See [CHANGELOG.md](./CHANGELOG.md), [CONTRIBUTING.md](./CONTRIBUTING.md), and [MIT License](./LICENSE).
