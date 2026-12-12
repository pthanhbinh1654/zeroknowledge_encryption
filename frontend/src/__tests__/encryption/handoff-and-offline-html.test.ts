import { describe, expect, it } from 'vitest';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decryptFromDrop,
  encryptForDrop,
} from '../../crypto/handoff_crypto';
import {
  createSelfDecryptingHtml,
  parseSelfDecryptingHtml,
} from '../../crypto/self_decrypting_html';
import { ZeroKnowledgeEncryption } from '../../crypto/zero_knowledge';

describe('Zero-Knowledge Handoff Crypto (#key Drops & Offline .locked.html)', () => {
  it('encrypts and decrypts a #key URL-fragment drop with optional PIN and Dilithium3 tamper seal', async () => {
    const secret = new TextEncoder().encode('DATABASE_URL=postgres://prod-secret\nAPI_KEY=sk_live_999');
    const out = await encryptForDrop(secret, {
      pin: '482910',
      tamperSeal: true,
    });

    expect(out.urlKey.length).toBe(43); // 32 bytes -> 43-char base64url
    expect(out.urlKey).not.toMatch(/[+/=]/);
    expect(out.hasPin).toBe(true);
    expect(out.signatureAlgorithm).toBe('Dilithium3');

    // Wrong PIN MUST fail
    await expect(
      decryptFromDrop(out.ciphertext, out.iv, out.authTag, out.urlKey, {
        pin: '000000',
        pinSalt: out.pinSalt,
      })
    ).rejects.toThrow();

    // Right PIN + URL key decrypts & verifies Dilithium3 tamper seal
    const res = await decryptFromDrop(out.ciphertext, out.iv, out.authTag, out.urlKey, {
      pin: '482910',
      pinSalt: out.pinSalt,
      signature: out.signature,
      signatureAlgorithm: out.signatureAlgorithm,
      signerPublicKey: out.signerPublicKey,
    });
    expect(res.signatureVerified).toBe(true);
    expect(new TextDecoder().decode(res.plaintext)).toBe(
      'DATABASE_URL=postgres://prod-secret\nAPI_KEY=sk_live_999'
    );
  });

  it('round-trips Base64URL encoding cleanly', () => {
    const raw = new Uint8Array([0, 1, 254, 255, 128, 63, 42]);
    expect(Array.from(base64UrlToBytes(bytesToBase64Url(raw)))).toEqual(Array.from(raw));
  });

  it('creates an XSS-safe standalone .locked.html file that decrypts offline with Web Crypto API', async () => {
    const plaintext = new TextEncoder().encode('Top Secret Contract PDF Bytes 2026 🔐');
    const { html, filename, payload } = await createSelfDecryptingHtml(plaintext, {
      filename: 'contract<script>alert(1)</script>.pdf',
      password: 'test-OfflineVaultPassword!99',
      senderNote: 'Open offline </script><img src=x onerror=alert(1)>',
      passwordHint: 'Our project year',
      iterations: 50000,
    });

    expect(filename).toBe('contract<script>alert(1)</script>.pdf.locked.html');
    // Must escape raw script/HTML injection inside generated HTML
    expect(html).not.toContain('alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain("default-src 'none'");

    // Embedded JSON payload parses cleanly and decrypts using standard Web Crypto PBKDF2 + AES-GCM
    const parsed = parseSelfDecryptingHtml(html);
    expect(parsed.sha256).toBe(payload.sha256);

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('test-OfflineVaultPassword!99'),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: ZeroKnowledgeEncryption.base64ToArrayBuffer(parsed.salt).buffer as ArrayBuffer,
        iterations: parsed.iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const recoveredBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ZeroKnowledgeEncryption.base64ToArrayBuffer(parsed.iv).buffer as ArrayBuffer,
      },
      aesKey,
      ZeroKnowledgeEncryption.base64ToArrayBuffer(parsed.ciphertext).buffer as ArrayBuffer
    );
    expect(new TextDecoder().decode(new Uint8Array(recoveredBuf))).toBe(
      'Top Secret Contract PDF Bytes 2026 🔐'
    );
  });
});
