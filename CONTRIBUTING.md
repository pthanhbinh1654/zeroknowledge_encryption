# Contributing to ZK-PQC Studio

Contributions, security reviews, and bug reports are welcome!

## Quick Development Setup

```bash
# 1. Local Zero-Backend Studio (no Docker/DB required)
cd frontend && npm ci && npm run dev

# 2. Optional Self-Hosted Vault Backend (embedded SQLite + local blobs)
cd backend && python -m venv .venv
source .venv/bin/activate   # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload
```

## Before Opening a Pull Request

Run all checks cleanly:

```bash
# Frontend
cd frontend
npx eslint . --max-warnings=0
npm run test:run
npm run build
npm run test:e2e

# Backend
cd backend
python -W error::SyntaxWarning -m compileall -f -q app main.py tests scripts
pytest -v
```

## Cryptographic & Security Rules

1. **Strict Zero-Knowledge boundary:** Never transmit plaintext files, encryption passwords, symmetric DEKs, or private keys to the backend.
2. **CSPRNG only:** Never use `Math.random()` for keys, salts, IVs, or passwords.
3. **Wire compatibility:** Any change to the `.zkenc` v1 container format must update `docs/CRYPTO_SPEC.md` and preserve backward-compatible decryption tests.
4. **Responsible disclosure:** If you find a cryptographic or authentication vulnerability, please report it privately via GitHub Security Advisories instead of opening a public issue.
