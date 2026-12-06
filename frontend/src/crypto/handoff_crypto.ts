/**
 * Zero-Knowledge Handoff Crypto (#key URL-Fragment Drops)
 * =======================================================
 * Encrypts files or secret notes with a 256-bit CSPRNG key encoded as a
 * compact 43-char Base64URL string intended for the URL fragment (#key).
 * Browsers never transmit URL fragments to servers.
 */

import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha2';
import { randomBytes } from '@noble/hashes/utils';
import { ZeroKnowledgeEncryption } from './zero_knowledge';

export function bytesToBase64Url(bytes: Uint8Array): string {
  return ZeroKnowledgeEncryption.arrayBufferToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return ZeroKnowledgeEncryption.base64ToArrayBuffer(padded + '='.repeat(padLen));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function deriveDropKey(rawUrlKey: Uint8Array, pin?: string, pinSalt?: Uint8Array): Uint8Array {
  if (!pin || pin.trim() === '') {
    return rawUrlKey;
  }
  const salt = pinSalt || randomBytes(16);
  const pinBytes = new TextEncoder().encode(pin.trim());
  const combined = new Uint8Array(rawUrlKey.byteLength + pinBytes.byteLength);
  combined.set(rawUrlKey, 0);
  combined.set(pinBytes, rawUrlKey.byteLength);
  return pbkdf2(sha256, combined, salt, { c: 100000, dkLen: 32 });
}

export interface DropEncryptionOutput {
  ciphertext: Uint8Array;
  urlKey: string;
  iv: string;
  authTag: string;
  hasPin: boolean;
  pinSalt: string;
  signature?: string;
  signatureAlgorithm?: 'Dilithium3';
  signerPublicKey?: string;
}

export async function encryptForDrop(
  data: Uint8Array,
  options?: { pin?: string; tamperSeal?: boolean }
): Promise<DropEncryptionOutput> {
  const rawUrlKey = randomBytes(32);
  const iv = randomBytes(12);
  const hasPin = Boolean(options?.pin && options.pin.trim().length > 0);
  const pinSaltBytes = hasPin ? randomBytes(16) : new Uint8Array(0);
  const aesKeyBytes = deriveDropKey(rawUrlKey, options?.pin, pinSaltBytes);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(aesKeyBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(data)
    )
  );
  const ciphertext = sealed.slice(0, sealed.byteLength - 16);
  const authTag = sealed.slice(sealed.byteLength - 16);

  let signature: string | undefined;
  let signatureAlgorithm: 'Dilithium3' | undefined;
  let signerPublicKey: string | undefined;

  if (options?.tamperSeal) {
    const signPair = await ZeroKnowledgeEncryption.generateKeyPair('Dilithium3');
    const sigBytes = await ZeroKnowledgeEncryption.sign(data, signPair.privateKey, 'Dilithium3');
    signature = ZeroKnowledgeEncryption.arrayBufferToBase64(sigBytes);
    signatureAlgorithm = 'Dilithium3';
    signerPublicKey = ZeroKnowledgeEncryption.arrayBufferToBase64(signPair.publicKey);
  }

  return {
    ciphertext,
    urlKey: bytesToBase64Url(rawUrlKey),
    iv: ZeroKnowledgeEncryption.arrayBufferToBase64(iv),
    authTag: ZeroKnowledgeEncryption.arrayBufferToBase64(authTag),
    hasPin,
    pinSalt: hasPin ? ZeroKnowledgeEncryption.arrayBufferToBase64(pinSaltBytes) : '',
    signature,
    signatureAlgorithm,
    signerPublicKey,
  };
}

export interface DropDecryptionResult {
  plaintext: Uint8Array;
  signatureVerified: boolean | null;
}

export async function decryptFromDrop(
  ciphertext: Uint8Array,
  ivB64: string,
  authTagB64: string,
  urlKeyB64Url: string,
  options?: {
    pin?: string;
    pinSalt?: string;
    signature?: string;
    signatureAlgorithm?: string;
    signerPublicKey?: string;
  }
): Promise<DropDecryptionResult> {
  const rawUrlKey = base64UrlToBytes(urlKeyB64Url.trim());
  if (rawUrlKey.byteLength !== 32) {
    throw new Error('Invalid decryption key in link fragment');
  }

  const iv = ZeroKnowledgeEncryption.base64ToArrayBuffer(ivB64);
  const authTag = ZeroKnowledgeEncryption.base64ToArrayBuffer(authTagB64);
  const pinSaltBytes = options?.pinSalt
    ? ZeroKnowledgeEncryption.base64ToArrayBuffer(options.pinSalt)
    : undefined;
  const aesKeyBytes = deriveDropKey(rawUrlKey, options?.pin, pinSaltBytes);

  const combined = new Uint8Array(ciphertext.byteLength + authTag.byteLength);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.byteLength);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(aesKeyBytes),
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  let plaintext: Uint8Array;
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(combined)
    );
    plaintext = new Uint8Array(plainBuf);
  } catch {
    throw new Error(
      options?.pin
        ? 'Wrong PIN or invalid link key'
        : 'Decryption failed — link key is invalid or data was tampered with'
    );
  }

  let signatureVerified: boolean | null = null;
  if (options?.signature && options?.signerPublicKey && options?.signatureAlgorithm) {
    const sigBytes = ZeroKnowledgeEncryption.base64ToArrayBuffer(options.signature);
    const pubBytes = ZeroKnowledgeEncryption.base64ToArrayBuffer(options.signerPublicKey);
    signatureVerified = await ZeroKnowledgeEncryption.verify(
      plaintext,
      sigBytes,
      pubBytes,
      options.signatureAlgorithm as 'Ed25519' | 'Dilithium3' | 'Dilithium5'
    );
    if (!signatureVerified) {
      throw new Error('Tamper-seal signature verification failed!');
    }
  }

  return { plaintext, signatureVerified };
}
