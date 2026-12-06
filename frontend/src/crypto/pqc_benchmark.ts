/**
 * In-Browser Classical vs Post-Quantum Cryptography Benchmark
 * ===========================================================
 * Measures live wall-clock execution time and wire sizes on the user's own
 * browser/CPU comparing Classical (X25519 / Ed25519) vs NIST FIPS 203/204
 * Post-Quantum (ML-KEM-1024 / ML-DSA-65 / ML-DSA-87) and Symmetric AEAD.
 */

import { randomBytes } from '@noble/hashes/utils';
import { ZeroKnowledgeEncryption } from './zero_knowledge';

export interface KemBenchmarkRow {
  algorithm: 'X25519' | 'Kyber1024';
  standard: string;
  quantumSafe: boolean;
  keygenMs: number;
  wrapMs: number;
  unwrapMs: number;
  publicKeyBytes: number;
  privateKeyBytes: number;
  wrappedKeyBytes: number;
}

export interface SignatureBenchmarkRow {
  algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5';
  standard: string;
  quantumSafe: boolean;
  keygenMs: number;
  signMs: number;
  verifyMs: number;
  publicKeyBytes: number;
  privateKeyBytes: number;
  signatureBytes: number;
}

export interface SymmetricBenchmarkRow {
  algorithm: 'AES-256-GCM' | 'XChaCha20-Poly1305';
  payloadBytes: number;
  encryptMs: number;
  decryptMs: number;
  encryptThroughputMBs: number;
  decryptThroughputMBs: number;
}

export interface PqcBenchmarkReport {
  timestamp: string;
  userAgent: string;
  kem: KemBenchmarkRow[];
  signatures: SignatureBenchmarkRow[];
  symmetric: SymmetricBenchmarkRow[];
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

function fillRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  const MAX_CHUNK = 65536; // WebCrypto crypto.getRandomValues() 64 KiB limit
  for (let offset = 0; offset < length; offset += MAX_CHUNK) {
    const size = Math.min(MAX_CHUNK, length - offset);
    out.set(randomBytes(size), offset);
  }
  return out;
}

export async function runPqcBenchmark(
  payloadBytes: number = 1024 * 1024
): Promise<PqcBenchmarkReport> {
  const sampleDek = randomBytes(32);
  const sampleMsg = randomBytes(4096);
  const payload = fillRandomBytes(payloadBytes);

  // 1. Key Encapsulation / Key Wrap: X25519 vs ML-KEM-1024
  const kemConfigs: Array<{
    algorithm: 'X25519' | 'Kyber1024';
    standard: string;
    quantumSafe: boolean;
  }> = [
    { algorithm: 'X25519', standard: 'RFC 7748 (Classical ECDH)', quantumSafe: false },
    { algorithm: 'Kyber1024', standard: 'NIST FIPS 203 (ML-KEM-1024)', quantumSafe: true },
  ];

  const kem: KemBenchmarkRow[] = [];
  for (const cfg of kemConfigs) {
    const t0 = performance.now();
    const kp = await ZeroKnowledgeEncryption.generateKeyPair(cfg.algorithm);
    const t1 = performance.now();
    const wrapped = await ZeroKnowledgeEncryption.wrapKey(sampleDek, kp.publicKey, cfg.algorithm);
    const t2 = performance.now();
    const unwrapped = await ZeroKnowledgeEncryption.unwrapKey(wrapped, kp.privateKey, cfg.algorithm);
    const t3 = performance.now();

    if (unwrapped.length !== sampleDek.length) {
      throw new Error(`Benchmark unwrap sanity check failed for ${cfg.algorithm}`);
    }

    kem.push({
      algorithm: cfg.algorithm,
      standard: cfg.standard,
      quantumSafe: cfg.quantumSafe,
      keygenMs: roundMs(t1 - t0),
      wrapMs: roundMs(t2 - t1),
      unwrapMs: roundMs(t3 - t2),
      publicKeyBytes: kp.publicKey.byteLength,
      privateKeyBytes: kp.privateKey.byteLength,
      wrappedKeyBytes: wrapped.byteLength,
    });
  }

  // 2. Digital Signatures: Ed25519 vs ML-DSA-65 vs ML-DSA-87
  const sigConfigs: Array<{
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5';
    standard: string;
    quantumSafe: boolean;
  }> = [
    { algorithm: 'Ed25519', standard: 'RFC 8032 (Classical)', quantumSafe: false },
    { algorithm: 'Dilithium3', standard: 'NIST FIPS 204 (ML-DSA-65)', quantumSafe: true },
    { algorithm: 'Dilithium5', standard: 'NIST FIPS 204 (ML-DSA-87)', quantumSafe: true },
  ];

  const signatures: SignatureBenchmarkRow[] = [];
  for (const cfg of sigConfigs) {
    const t0 = performance.now();
    const kp = await ZeroKnowledgeEncryption.generateKeyPair(cfg.algorithm);
    const t1 = performance.now();
    const sig = await ZeroKnowledgeEncryption.sign(sampleMsg, kp.privateKey, cfg.algorithm);
    const t2 = performance.now();
    const ok = await ZeroKnowledgeEncryption.verify(sampleMsg, sig, kp.publicKey, cfg.algorithm);
    const t3 = performance.now();

    if (!ok) {
      throw new Error(`Benchmark verify sanity check failed for ${cfg.algorithm}`);
    }

    signatures.push({
      algorithm: cfg.algorithm,
      standard: cfg.standard,
      quantumSafe: cfg.quantumSafe,
      keygenMs: roundMs(t1 - t0),
      signMs: roundMs(t2 - t1),
      verifyMs: roundMs(t3 - t2),
      publicKeyBytes: kp.publicKey.byteLength,
      privateKeyBytes: kp.privateKey.byteLength,
      signatureBytes: sig.byteLength,
    });
  }

  // 3. Symmetric AEAD (1 MB default, using X25519 key wrap to isolate AEAD speed from KDF cost)
  const benchKp = await ZeroKnowledgeEncryption.generateKeyPair('X25519');
  const symmetric: SymmetricBenchmarkRow[] = [];
  const payloadMB = payloadBytes / (1024 * 1024);

  for (const algorithm of ['AES-256-GCM', 'XChaCha20-Poly1305'] as const) {
    const t0 = performance.now();
    const enc = await ZeroKnowledgeEncryption.encrypt(payload, {
      algorithm,
      keyDerivation: 'PBKDF2',
      useKeyWrap: true,
      publicKey: benchKp.publicKey,
      keyWrapAlgorithm: 'X25519',
    });
    const t1 = performance.now();
    await ZeroKnowledgeEncryption.decrypt(
      enc.encryptedData,
      enc.metadata,
      undefined,
      benchKp.privateKey
    );
    const t2 = performance.now();

    const encMs = Math.max(t1 - t0, 0.1);
    const decMs = Math.max(t2 - t1, 0.1);

    symmetric.push({
      algorithm,
      payloadBytes,
      encryptMs: roundMs(encMs),
      decryptMs: roundMs(decMs),
      encryptThroughputMBs: roundMs(payloadMB / (encMs / 1000)),
      decryptThroughputMBs: roundMs(payloadMB / (decMs / 1000)),
    });
  }

  return {
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Node.js',
    kem,
    signatures,
    symmetric,
  };
}
