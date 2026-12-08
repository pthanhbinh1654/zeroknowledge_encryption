# 📖 Visual User Guide (`v2.0`)

← [Back to README](../README.md) · 🇻🇳 [README Tiếng Việt](../README-vi.md) · 🚀 [Setup Guide](./SETUP.md) · 🏗️ [Architecture](./ARCHITECTURE.md)

Every workflow runs **100% client-side encryption** in your browser. All pages support instant **EN / VI** language switching and **Light / Dark** mode from the top-right header, and **never auto-download files after decryption** — integrity is verified first, then you explicitly click **Download**.

---

## 1. Send Self-Destructing Secret Link (`/`)

Share `.env` files, API keys, passwords, or private documents via chat/email without leaving plaintext behind.

![Send Secret Link & Session History](./screenshots/01-send-secret.png)

1. Choose **Send a File** (up to your device's measured limit, e.g. `500 MB` on desktop) or **Paste Secret Text**.
2. Pick burn rules (**1 view auto-burn**, 3 or 5 downloads; 1h / 24h / 7d expiry), an optional **PIN**, and keep **Tamper-proof seal (`ML-DSA-65`)** checked.
3. Click **Encrypt & Create Self-Destructing Link** → copy `/s/<id>#<key>` (the key after `#` never leaves your browser).
4. **Recent Secret Links (This Session):** Even if you refresh the page, your created links remain listed in this browser session with live status badges (**`1/1 left`** vs **`Opened / Burned`**) so you can check if the recipient opened it or copy the link again.

### Recipient View (`/s/<id>#<key>`)

![Unlocked Secret with Top Action Bar](./screenshots/02-open-secret.png)

- Click **Unlock** (and enter PIN if set) → decrypts and verifies `AES-256-GCM` + `ML-DSA-65` tamper seal in memory.
- **Copy Secret** and **Download File** buttons stay pinned **above** the content so long `.env` files or documents never require scrolling to the bottom.

---

## 2. Post-Quantum Receive Dropzone (`/request` & `/r/<id>`)

Collect sensitive files (ID scans, signed contracts, tax forms) from people who know nothing about encryption.

![Post-Quantum Receive Dropzone](./screenshots/03-receive-dropzone.png)

1. On **`/request`**, enter a title (e.g. *Q4 Tax Documents & Signed NDA*) and click **Create Receive Link**.
   - Your browser generates a fresh **`ML-KEM-1024` (NIST FIPS 203)** keypair, publishes only the public key at `/r/<id>`, and keeps your private key strictly in your browser (`sessionStorage` + optional backup).
2. Share the `/r/<id>` link. The sender drags & drops **one or multiple files at once** — their browser encrypts each file directly to your `ML-KEM-1024` public key before upload.
3. Back on **`/request`**, click **Refresh** → click **Decrypt** on any received item → click **Download** once verified.

---

## 3. Standalone Offline Vault `.locked.html` (`/offline`)

Archive or email files that open **forever without any server, app, or internet connection**.

![Offline Self-Decrypting Vault](./screenshots/04-offline-vault.png)

1. Drop **1 file, multiple files, or a whole folder** (multi-file/folder selections are auto-zipped in-browser).
2. Set a password (plus optional sender note & hint) and click **Generate `.locked.html`**.
3. The generated `.locked.html` automatically matches your current web language (**Vietnamese** or **English**) and embeds an offline **EN / VI** switch in its top corner.
4. Double-click the `.locked.html` file in any browser (even completely offline via `file://`), enter the password to verify `AES-256-GCM` + `SHA-256`, and click **Download Decrypted File**.

---

## 4. Local `.zkenc` Encrypt, Decrypt & Key-File Import (`/encrypt`, `/decrypt`)

Power-user encryption supporting `AES-256-GCM`, `XChaCha20-Poly1305`, `Camellia-CTR-HMAC`, password KDFs (`Argon2id`/`PBKDF2`/`Scrypt`), **Post-Quantum Hybrid (`ML-KEM-1024` / `X25519`)**, and optional detached signatures (`ML-DSA-65/87` / `Ed25519`).

![Encrypt to .zkenc with Post-Quantum Hybrid ML-KEM-1024](./screenshots/05-encrypt-pqc.png)

- **Adaptive limits:** Up to **`1 GB`** locally (auto-chunked > 50 MB) and up to **`500 MB`** to save encrypted copies to your **Self-Hosted Vault** (supports chunked > 50 MB Vault storage & decryption seamlessly).
- **Zero copy-paste hassle:** On **`/decrypt`** (and Vault decrypt / `/encrypt` / `/keys`), click **Import key file** to load `.key`, `.pem`, `.txt`, or `.sig` files straight from your device instead of pasting long Base64 strings.

---

## 5. Keys, Detached Signatures & Live PQC Benchmark (`/keys`)

Generate `ML-KEM-1024`, `X25519`, `ML-DSA-65/87`, or `Ed25519` keypairs, sign & verify standalone files (`.sig`), and benchmark real NIST Post-Quantum cryptography live on your own CPU.

![Keys, Detached Sign & Live PQC Benchmark](./screenshots/06-keys-benchmark.png)

---

## 6. Optional Self-Hosted Vault, 2FA & Email Notifications (`/vault`, `/settings`)

Create an optional self-hosted account to store encrypted files in your own Vault and track stats on `/dashboard`.
- **2FA (`/settings?tab=security`):** Toggle 6-digit Email OTP 2FA. When SMTP is configured on the server, real OTP emails are delivered (and dev quick-fill is automatically hidden).
- **3 Independent Email Toggles (`/settings?tab=notifications`):**
  1. **Login Alerts:** Sends an email with timestamp, IP, and device on each sign-in.
  2. **Security & Password Alerts:** Fires on password change, password reset, 2FA enabled/disabled, or 5-attempt lockout.
  3. **Vault Activity Summary:** Sends upload/delete alerts (with UTF-8 filenames) and provides a 1-click **Send summary email now** button.
