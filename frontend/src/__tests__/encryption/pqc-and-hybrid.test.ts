/**
 * Test Suite: Post-Quantum Cryptography, Hybrid Key Wrapping & Signed AEAD
 * ========================================================================
 * Verifies NIST FIPS 203 (ML-KEM-1024 / Kyber1024), NIST FIPS 204 (ML-DSA / Dilithium3 & 5),
 * X25519 authenticated key wrapping, signed AEAD decryption without tag collision,
 * and large-buffer Base64 safety.
 */

import { describe, expect, it } from 'vitest';
import { HybridEncryption, DigitalSignatures } from '../../crypto/advanced_features';
import {
  ZeroKnowledgeEncryption,
  ZeroKnowledgeUtils,
} from '../../crypto/zero_knowledge';

describe('Post-Quantum Cryptography & Authenticated Hybrid Encryption', () => {
  const samplePayload = new TextEncoder().encode(
    'Zero-Knowledge Post-Quantum Confidential Payload 🔐'
  );

  describe('ML-KEM-1024 (Kyber1024) & X25519 Key Wrapping', () => {
    it('encrypts and decrypts via Kyber1024 (ML-KEM-1024) and rejects wrong private key', async () => {
      const recipientKeys = await ZeroKnowledgeEncryption.generateKeyPair('Kyber1024');
      const attackerKeys = await ZeroKnowledgeEncryption.generateKeyPair('Kyber1024');

      expect(recipientKeys.publicKey.length).toBe(1568);
      expect(recipientKeys.privateKey.length).toBe(3168);

      const enc = await HybridEncryption.encryptWithKeyWrap(
        samplePayload,
        recipientKeys.publicKey,
        'Kyber1024'
      );

      expect(enc.metadata.useKeyWrap).toBe(true);
      expect(enc.metadata.wrappedKey).toBeDefined();

      // Wrong Kyber1024 secret key MUST fail authenticated unwrapping
      await expect(
        HybridEncryption.decryptWithKeyWrap(
          enc.encryptedData,
          enc.metadata,
          attackerKeys.privateKey
        )
      ).rejects.toThrow();

      // Correct Kyber1024 secret key restores exact plaintext
      const decrypted = await HybridEncryption.decryptWithKeyWrap(
        enc.encryptedData,
        enc.metadata,
        recipientKeys.privateKey
      );
      expect(Array.from(decrypted)).toEqual(Array.from(samplePayload));
    });

    it('encrypts and decrypts via X25519 ECDH key wrapping and never leaks plaintext DEK', async () => {
      const recipientKeys = await ZeroKnowledgeEncryption.generateKeyPair('X25519');
      const wrongKeys = await ZeroKnowledgeEncryption.generateKeyPair('X25519');

      const enc = await HybridEncryption.encryptWithKeyWrap(
        samplePayload,
        recipientKeys.publicKey,
        'X25519'
      );

      // Wrong X25519 private key MUST fail (previously succeeded because DEK was stored unencrypted!)
      await expect(
        HybridEncryption.decryptWithKeyWrap(
          enc.encryptedData,
          enc.metadata,
          wrongKeys.privateKey
        )
      ).rejects.toThrow();

      // Tampering with wrappedKey MUST fail
      const rawWrapped = ZeroKnowledgeEncryption.base64ToArrayBuffer(
        enc.metadata.wrappedKey!
      );
      rawWrapped[rawWrapped.length - 1] ^= 0xff;
      const tamperedMeta = {
        ...enc.metadata,
        wrappedKey: ZeroKnowledgeEncryption.arrayBufferToBase64(rawWrapped),
      };
      await expect(
        HybridEncryption.decryptWithKeyWrap(
          enc.encryptedData,
          tamperedMeta,
          recipientKeys.privateKey
        )
      ).rejects.toThrow();

      const decrypted = await HybridEncryption.decryptWithKeyWrap(
        enc.encryptedData,
        enc.metadata,
        recipientKeys.privateKey
      );
      expect(Array.from(decrypted)).toEqual(Array.from(samplePayload));
    });
  });

  describe('ML-DSA (Dilithium3 / Dilithium5) & Ed25519 Digital Signatures', () => {
    it.each(['Ed25519', 'Dilithium3', 'Dilithium5'] as const)(
      'generates keys, signs, verifies, and detects tampering with %s',
      async (algorithm) => {
        const kp = await DigitalSignatures.generateSignatureKeyPair(algorithm);
        const { signature } = await DigitalSignatures.signFile(
          samplePayload,
          kp.privateKey,
          algorithm,
          kp.publicKey
        );

        const valid = await DigitalSignatures.verifySignature(
          samplePayload,
          signature,
          kp.publicKey,
          algorithm
        );
        expect(valid).toBe(true);

        // Tamper payload
        const altered = new Uint8Array(samplePayload);
        altered[0] ^= 0x01;
        const invalidMsg = await DigitalSignatures.verifySignature(
          altered,
          signature,
          kp.publicKey,
          algorithm
        );
        expect(invalidMsg).toBe(false);

        // Wrong public key
        const otherKp = await DigitalSignatures.generateSignatureKeyPair(algorithm);
        const invalidKey = await DigitalSignatures.verifySignature(
          samplePayload,
          signature,
          otherKp.publicKey,
          algorithm
        );
        expect(invalidKey).toBe(false);
      }
    );
  });

  describe('Combined AEAD Encryption + Digital Signing (No Tag/Signature Collision)', () => {
    it('encrypts with AES-256-GCM + Dilithium3 signature and verifies both on decrypt', async () => {
      const sigKeys = await ZeroKnowledgeEncryption.generateKeyPair('Dilithium3');

      const enc = await ZeroKnowledgeEncryption.encrypt(samplePayload, {
        algorithm: 'AES-256-GCM',
        password: 'test-CombinedSignPassword!2026',
        keyDerivation: 'PBKDF2',
        enableSigning: true,
        signingAlgorithm: 'Dilithium3',
        privateKey: sigKeys.privateKey,
        publicKey: sigKeys.publicKey,
      });

      expect(enc.metadata.authTag).toBeDefined();
      expect(enc.metadata.signature).toBeDefined();
      expect(enc.metadata.signature).not.toBe(enc.metadata.authTag);
      expect(enc.metadata.signatureAlgorithm).toBe('Dilithium3');

      const dec = await ZeroKnowledgeEncryption.decrypt(
        enc.encryptedData,
        enc.metadata,
        'test-CombinedSignPassword!2026'
      );
      expect(dec.verified).toBe(true);
      expect(Array.from(dec.decryptedData)).toEqual(Array.from(samplePayload));
    });
  });

  describe('CSPRNG Password & Large Buffer Base64 Safety', () => {
    it('encodes and decodes 256KB buffers without stack overflow', () => {
      const large = new Uint8Array(256 * 1024);
      for (let i = 0; i < large.length; i++) {
        large[i] = i & 0xff;
      }

      const b64 = ZeroKnowledgeEncryption.arrayBufferToBase64(large);
      const decoded = ZeroKnowledgeEncryption.base64ToArrayBuffer(b64);
      expect(decoded.length).toBe(large.length);
      expect(decoded[0]).toBe(0);
      expect(decoded[255]).toBe(255);
      expect(decoded[large.length - 1]).toBe(255);
    });

    it('generates unique high-entropy passwords via CSPRNG', () => {
      const p1 = ZeroKnowledgeUtils.generateRandomPassword(32);
      const p2 = ZeroKnowledgeUtils.generateRandomPassword(32);
      expect(p1).toHaveLength(32);
      expect(p2).toHaveLength(32);
      expect(p1).not.toBe(p2);
    });
  });
});
