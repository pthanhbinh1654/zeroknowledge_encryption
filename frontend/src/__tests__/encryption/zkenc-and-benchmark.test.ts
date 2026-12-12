import { describe, expect, it } from 'vitest';
import { ZeroKnowledgeEncryption } from '../../crypto/zero_knowledge';
import {
  ZKENC_MAGIC,
  ZKENC_VERSION,
  inspectZkenc,
  isZkencContainer,
  packZkenc,
  unpackZkenc,
} from '../../crypto/zkenc_format';
import { runPqcBenchmark } from '../../crypto/pqc_benchmark';

describe('Unified .zkenc v1 Container Format & PQC Benchmark', () => {
  it('packs, inspects, unpacks, and decrypts a password-based .zkenc v1 file', async () => {
    const plaintext = new TextEncoder().encode('Zero-Knowledge .zkenc v1 test payload 🔐');
    const enc = await ZeroKnowledgeEncryption.encrypt(plaintext, {
      algorithm: 'AES-256-GCM',
      password: 'test-StrongPassword!2026',
      keyDerivation: 'PBKDF2',
    });
    enc.metadata.filename = 'report-tiếng-việt.txt';

    const container = packZkenc(enc.encryptedData, enc.metadata);
    expect(isZkencContainer(container)).toBe(true);
    expect(Array.from(container.subarray(0, 5))).toEqual(Array.from(ZKENC_MAGIC));
    expect(container[5]).toBe(ZKENC_VERSION);

    const inspection = inspectZkenc(container);
    expect(inspection.valid).toBe(true);
    expect(inspection.format).toBe('zkenc-v1');
    expect(inspection.filename).toBe('report-tiếng-việt.txt');
    expect(inspection.algorithm).toBe('AES-256-GCM');
    expect(inspection.requiresPrivateKey).toBe(false);
    expect(inspection.hasDetachedSignature).toBe(false);

    const unpacked = unpackZkenc(container);
    const decrypted = await ZeroKnowledgeEncryption.decrypt(
      unpacked.encryptedData,
      unpacked.metadata,
      'test-StrongPassword!2026'
    );
    expect(new TextDecoder().decode(decrypted.decryptedData)).toBe(
      'Zero-Knowledge .zkenc v1 test payload 🔐'
    );
  });

  it('packs and inspects a Post-Quantum ML-KEM-1024 + ML-DSA-65 signed .zkenc v1 file', async () => {
    const kemKeys = await ZeroKnowledgeEncryption.generateKeyPair('Kyber1024');
    const signKeys = await ZeroKnowledgeEncryption.generateKeyPair('Dilithium3');
    const plaintext = new TextEncoder().encode('Post-Quantum FIPS 203 + FIPS 204 container');

    const enc = await ZeroKnowledgeEncryption.encrypt(plaintext, {
      algorithm: 'XChaCha20-Poly1305',
      keyDerivation: 'Argon2id',
      useKeyWrap: true,
      publicKey: kemKeys.publicKey,
      keyWrapAlgorithm: 'Kyber1024',
      enableSigning: true,
      signingAlgorithm: 'Dilithium3',
      privateKey: signKeys.privateKey,
    });
    enc.metadata.publicKeyId = ZeroKnowledgeEncryption.arrayBufferToBase64(signKeys.publicKey);
    enc.metadata.filename = 'quantum-safe.pdf';

    const container = packZkenc(enc.encryptedData, enc.metadata);
    const inspection = inspectZkenc(container);

    expect(inspection.format).toBe('zkenc-v1');
    expect(inspection.requiresPrivateKey).toBe(true);
    expect(inspection.keyWrapAlgorithm).toBe('Kyber1024');
    expect(inspection.hasDetachedSignature).toBe(true);
    expect(inspection.signatureAlgorithm).toBe('Dilithium3');

    const unpacked = unpackZkenc(container);
    const dec = await ZeroKnowledgeEncryption.decrypt(
      unpacked.encryptedData,
      unpacked.metadata,
      undefined,
      kemKeys.privateKey
    );
    expect(dec.verified).toBe(true);
    expect(new TextDecoder().decode(dec.decryptedData)).toBe(
      'Post-Quantum FIPS 203 + FIPS 204 container'
    );
  });

  it('remains backward compatible with legacy length-prefixed containers and rejects corrupt headers', async () => {
    const plaintext = new TextEncoder().encode('legacy compatibility check');
    const enc = await ZeroKnowledgeEncryption.encrypt(plaintext, {
      algorithm: 'AES-256-GCM',
      password: 'test-legacy-password',
      keyDerivation: 'PBKDF2',
    });

    const metaBytes = new TextEncoder().encode(JSON.stringify(enc.metadata));
    const legacy = new Uint8Array(4 + metaBytes.length + enc.encryptedData.length);
    new DataView(legacy.buffer).setUint32(0, metaBytes.length, true);
    legacy.set(metaBytes, 4);
    legacy.set(enc.encryptedData, 4 + metaBytes.length);

    expect(isZkencContainer(legacy)).toBe(false);
    const unpacked = unpackZkenc(legacy);
    expect(unpacked.format).toBe('legacy-length-prefix');

    const dec = await ZeroKnowledgeEncryption.decrypt(
      unpacked.encryptedData,
      unpacked.metadata,
      'test-legacy-password'
    );
    expect(new TextDecoder().decode(dec.decryptedData)).toBe('legacy compatibility check');

    // Reject truncated/corrupted container
    expect(() => unpackZkenc(new Uint8Array([0x5a, 0x4b, 0x45, 0x4e, 0x43, 0x01, 0xff, 0xff, 0xff, 0x00]))).toThrow();
  });

  it('executes live in-browser Classical vs Post-Quantum benchmark report', async () => {
    const report = await runPqcBenchmark(64 * 1024);

    expect(report.kem.map((k) => k.algorithm)).toEqual(['X25519', 'Kyber1024']);
    expect(report.kem[1].publicKeyBytes).toBe(1568);
    expect(report.kem[1].quantumSafe).toBe(true);

    expect(report.signatures.map((s) => s.algorithm)).toEqual([
      'Ed25519',
      'Dilithium3',
      'Dilithium5',
    ]);
    expect(report.signatures[1].signatureBytes).toBeGreaterThan(3000);

    expect(report.symmetric.map((s) => s.algorithm)).toEqual([
      'AES-256-GCM',
      'XChaCha20-Poly1305',
    ]);
    expect(report.symmetric[0].encryptThroughputMBs).toBeGreaterThan(0);
  });
});
