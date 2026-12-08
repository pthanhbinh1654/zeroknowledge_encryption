# Cryptographic Specification (`.zkenc` v1)

← [Back to README](../README.md) · 🇻🇳 [Tiếng Việt](./CRYPTO_SPEC-vi.md) · 🏗️ [Architecture](./ARCHITECTURE.md) · 🚀 [Setup](./SETUP.md)

This document specifies the client-side cryptographic primitives, key derivation, authenticated key wrapping, detached digital signatures, and the `.zkenc` v1 binary container format implemented in `frontend/src/crypto/`.

---

## 1. Zero-Knowledge Security Boundary

All plaintext data, encryption passwords, symmetric Data Encryption Keys (DEKs), and asymmetric private keys remain strictly in browser RAM:

- **Never transmitted:** Plaintext file bytes, user encryption passwords, symmetric DEKs, X25519 / ML-KEM-1024 private keys, Ed25519 / ML-DSA private keys.
- **Stored in container / optional vault:** Ciphertext, CSPRNG salt, IV/nonce, AEAD authentication tag, authenticated wrapped DEK, SHA-256 integrity hash, and optional detached signature + signer public key.

---

## 2. Cryptographic Primitives

| Layer | Algorithm | Standard / Library | Parameters |
|---|---|---|---|
| **Symmetric AEAD** | `AES-256-GCM` | NIST SP 800-38D (Web Crypto API) | 256-bit key, 96-bit IV, 128-bit auth tag |
| **Symmetric AEAD** | `XChaCha20-Poly1305` | IETF draft-irtf-cfrg-xchacha (`@noble/ciphers`) | 256-bit key, 192-bit nonce, 128-bit Poly1305 tag |
| **Symmetric EtM** | `Camellia-CTR-HMAC` | Encrypt-then-MAC (`@noble/hashes`) | Separate derived enc/mac subkeys, 128-bit IV, 256-bit HMAC-SHA256 |
| **Password KDF** | `Argon2id` (default) | RFC 9106 (`@noble/hashes/argon2`) | `m = 19456` KiB (~19 MiB), `t = 2`, `p = 1`, 32-byte salt, 32-byte key |
| **Password KDF** | `PBKDF2-HMAC-SHA256` | RFC 2898 (`@noble/hashes/pbkdf2`) | `100,000` iterations, 32-byte salt, 32-byte key |
| **Password KDF** | `Scrypt` | RFC 7914 (`@noble/hashes/scrypt`) | `N = 16384`, `r = 8`, `p = 1`, 32-byte salt, 32-byte key |
| **Key Encapsulation (PQC)** | `Kyber1024` (`ML-KEM-1024`) | **NIST FIPS 203** (`@noble/post-quantum/ml-kem`) | 1568 B pubkey, 3168 B privkey, 1568 B KEM ciphertext |
| **Key Agreement (Classical)** | `X25519` | RFC 7748 (`@noble/curves/ed25519`) | Ephemeral X25519 ECDH (32 B pubkey) |
| **Digital Signature (PQC)** | `Dilithium3` (`ML-DSA-65`) | **NIST FIPS 204** (`@noble/post-quantum/ml-dsa`) | 1952 B pubkey, 3309 B signature |
| **Digital Signature (PQC)** | `Dilithium5` (`ML-DSA-87`) | **NIST FIPS 204** (`@noble/post-quantum/ml-dsa`) | 2592 B pubkey, 4627 B signature |
| **Digital Signature (Classical)** | `Ed25519` | RFC 8032 (`@noble/curves/ed25519`) | 32 B pubkey, 64 B signature |

---

## 3. Authenticated Hybrid Key Wrapping (`wrapKey` / `unwrapKey`)

In Hybrid mode, a fresh 256-bit CSPRNG DEK encrypts the file payload. The DEK is never stored in plaintext:

1. **ML-KEM-1024 (`Kyber1024`):**
   - `({ cipherText, sharedSecret }) = ml_kem1024.encapsulate(recipientPublicKey)`
   - `kek = SHA-256("zk-pqc-wrap-v1" || sharedSecret)`
   - `wrapIv = CSPRNG(12 bytes)`
   - `wrappedDekWithTag = AES-256-GCM(kek, wrapIv, DEK)` (32 B ciphertext + 16 B tag = 48 B)
   - `wrappedKey = cipherText (1568 B) || wrapIv (12 B) || wrappedDekWithTag (48 B)` = **1628 bytes**.
2. **X25519:**
   - Generate ephemeral keypair `(ephPriv, ephPub)`.
   - `sharedSecret = X25519(ephPriv, recipientPublicKey)`
   - `kek = SHA-256("zk-x25519-wrap-v1" || sharedSecret)`
   - `wrapIv = CSPRNG(12 bytes)`
   - `wrappedDekWithTag = AES-256-GCM(kek, wrapIv, DEK)` (48 B)
   - `wrappedKey = ephPub (32 B) || wrapIv (12 B) || wrappedDekWithTag (48 B)` = **92 bytes**.

---

## 4. `.zkenc` v1 Binary Container Layout

Every encrypted file exported from ZK-PQC Studio uses the self-describing `.zkenc` v1 container (`frontend/src/crypto/zkenc_format.ts`):

```text
+---------+---------+----------------+---------------------+----------------------+
| 5 bytes | 1 byte  | 4 bytes (u32le)| H bytes (UTF-8)     | N bytes (binary)     |
+---------+---------+----------------+---------------------+----------------------+
| "ZKENC" |  0x01   | Header Len (H) | FileMetadata (JSON) | Ciphertext (AEAD)    |
+---------+---------+----------------+---------------------+----------------------+
```

- **Magic:** `0x5A 0x4B 0x45 0x4E 0x43` (`"ZKENC"`).
- **Version:** `0x01`.
- **Header Length Cap:** `10 MiB` maximum to prevent malformed-header allocation attacks.
- **Metadata Fields:** `version`, `fileId`, `filename`, `originalSize`, `encryptedSize`, `algorithm`, `keyDerivation`, `salt`, `iv`, `authTag`, `checksum` (SHA-256 hex of plaintext), optional `useKeyWrap`, `keyWrapAlgorithm`, `wrappedKey`, optional `signature`, `signatureAlgorithm`, `publicKeyId`, optional `isChunked` + `chunkInfo[]`, optional `isFolder` / `folderStructure`.
- **Auth Tag Separation:** `metadata.authTag` stores the AEAD authentication tag independently from `metadata.signature` (detached digital signature) so AEAD decryption and digital signature verification never overwrite each other.

---

## 5. Threat Model & Known Limitations

- **Protected against:** Compromise of storage servers/databases, passive traffic capture (*"Harvest Now, Decrypt Later"* when using `ML-KEM-1024`), ciphertext tampering, and wrong-key decryption.
- **Out of scope / Limitations:**
  - A compromised browser or malicious browser extension can inspect RAM while plaintext or keys are open.
  - Files larger than ~500 MB currently assemble decrypted chunks in memory before browser download; native streaming via Web Workers + File System Access API is planned for a future release.
  - This project has **not** undergone an independent third-party cryptographic audit.
