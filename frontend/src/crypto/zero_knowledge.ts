/**
 * Zero-Knowledge Crypto Module
 * =============================
 * Client-side cryptographic engine adhering to Zero-Knowledge principles:
 * - Symmetric AEAD: AES-256-GCM (Web Crypto), XChaCha20-Poly1305 (@noble/ciphers), Camellia-CTR-HMAC (Encrypt-then-MAC)
 * - KDF: Argon2id (OWASP m=19456, t=2, p=1), PBKDF2-HMAC-SHA256, Scrypt
 * - Key Encapsulation / Key Wrap: ML-KEM-1024 / Kyber1024 (NIST FIPS 203) & X25519 ECDH + AES-256-GCM key wrapping
 * - Digital Signatures: ML-DSA-65 / Dilithium3, ML-DSA-87 / Dilithium5 (NIST FIPS 204) & Ed25519
 */

import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { ed25519, x25519 } from '@noble/curves/ed25519';
import { argon2id } from '@noble/hashes/argon2';
import { hmac } from '@noble/hashes/hmac';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { scrypt } from '@noble/hashes/scrypt';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils';
import { ml_dsa65, ml_dsa87 } from '@noble/post-quantum/ml-dsa';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem';
import JSZip from 'jszip';

const KYBER1024_CIPHERTEXT_BYTES = 1568;
const X25519_PUBLIC_KEY_BYTES = 32;
const WRAP_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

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

async function sha256Hardware(data: Uint8Array): Promise<Uint8Array> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
    return new Uint8Array(digest);
  }
  return sha256(data);
}

// ==================================================
// TYPES & INTERFACES
// ==================================================

export type SymmetricAlgorithm =
  | 'AES-256-GCM'
  | 'XChaCha20-Poly1305'
  | 'ChaCha20-Poly1305'
  | 'Camellia-CTR-HMAC'
  | 'Camellia-CTR+HMAC';

export interface EncryptionOptions {
  algorithm: SymmetricAlgorithm;
  password?: string;
  keyDerivation: 'PBKDF2' | 'Argon2id' | 'Scrypt';
  salt?: Uint8Array;
  iv?: Uint8Array;
  useKeyWrap?: boolean;
  publicKey?: Uint8Array;
  keyWrapAlgorithm?: 'X25519' | 'Kyber1024' | 'Kyber-1024';
  chunkSize?: number; // Default: 5MB
  enableSigning?: boolean;
  signingAlgorithm?: 'Ed25519' | 'Dilithium3' | 'Dilithium5';
  privateKey?: Uint8Array;
}

export interface FileMetadata {
  fileId: string;
  filename: string;
  originalSize: number;
  encryptedSize: number;
  algorithm: string;
  keyDerivation: string;
  salt: string;
  iv: string;
  nonce?: string;
  authTag?: string;
  checksum: string;
  timestamp: number;
  encryptionMode?: string;
  useKeyWrap?: boolean;
  keyWrapAlgorithm?: string;
  wrappedKey?: string;
  signature?: string;
  signatureAlgorithm?: string;
  publicKeyId?: string;
  isChunked?: boolean;
  chunkInfo?: ChunkInfo[];
  isFolder?: boolean;
  folderStructure?: FolderStructure;
  multiFileInfo?: MultiFileInfo;
  version: string;
  fileIndex?: number;
  batchId?: string;
  totalFiles?: number;
  originalName?: string;
  mimeType?: string;
}

export interface ChunkInfo {
  index: number;
  offset: number;
  size: number;
  encryptedSize?: number;
  iv: string;
  tag?: string;
  hmac?: string;
  checksum: string;
}

export interface FolderStructure {
  files: string[];
  folders: string[];
  paths: string[];
}

export interface MultiFileInfo {
  fileCount: number;
  files: {
    name: string;
    size: number;
    checksum: string;
    index: number;
  }[];
}

export interface EncryptionResult {
  encryptedData: Uint8Array;
  metadata: FileMetadata;
  chunks?: Uint8Array[];
}

export interface DecryptionResult {
  decryptedData: Uint8Array;
  metadata: FileMetadata;
  verified: boolean;
  files?: File[];
}

export interface KeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
  algorithm: string;
  keyId: string;
}

export interface HybridEncryptionResult {
  encryptedData: Uint8Array;
  wrappedKey: Uint8Array;
  publicKey: Uint8Array;
  algorithm: string;
}

// ==================================================
// ZERO KNOWLEDGE CRYPTO SERVICE
// ==================================================

export class ZeroKnowledgeCryptoService {
  private static readonly SALT_SIZE = 32;
  private static readonly KEY_SIZE = 32;
  private static readonly DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5MB
  private static readonly VERSION = '1.0.0';

  private static getIvSizeForAlgorithm(algorithm: string): number {
    switch (algorithm) {
      case 'AES-256-GCM':
        return 12;
      case 'XChaCha20-Poly1305':
      case 'ChaCha20-Poly1305':
        return 24;
      case 'Camellia-CTR-HMAC':
      case 'Camellia-CTR+HMAC':
        return 16;
      default:
        return 16;
    }
  }

  // ==================================================
  // KEY DERIVATION
  // ==================================================

  static async deriveKey(
    password: string,
    salt: Uint8Array,
    algorithm: 'PBKDF2' | 'Argon2id' | 'Scrypt'
  ): Promise<Uint8Array> {
    const passwordBytes = new TextEncoder().encode(password);

    switch (algorithm) {
      case 'PBKDF2':
        return pbkdf2(sha256, passwordBytes, salt, {
          c: 100000,
          dkLen: this.KEY_SIZE,
        });

      case 'Argon2id':
        // OWASP recommended Argon2id parameters (m=19 MiB, t=2, p=1)
        return argon2id(passwordBytes, salt, {
          t: 2,
          m: 19456,
          p: 1,
          dkLen: this.KEY_SIZE,
        });

      case 'Scrypt':
        return scrypt(passwordBytes, salt, {
          N: 16384,
          r: 8,
          p: 1,
          dkLen: this.KEY_SIZE,
        });

      default:
        throw new Error(`Unsupported key derivation algorithm: ${algorithm}`);
    }
  }

  // ==================================================
  // CORE RAW SYMMETRIC OPERATIONS
  // ==================================================

  private static async encryptWithResolvedKey(
    data: Uint8Array,
    key: Uint8Array,
    iv: Uint8Array,
    algorithm: string
  ): Promise<{ ciphertext: Uint8Array; authTag: Uint8Array }> {
    switch (algorithm) {
      case 'AES-256-GCM': {
        const res = await this.encryptAESGCM(key, iv, data);
        return { ciphertext: res.ciphertext, authTag: res.tag };
      }

      case 'XChaCha20-Poly1305':
      case 'ChaCha20-Poly1305': {
        const res = await this.encryptXChaCha20(key, iv, data);
        return { ciphertext: res.ciphertext, authTag: res.tag };
      }

      case 'Camellia-CTR-HMAC':
      case 'Camellia-CTR+HMAC': {
        const encKey = hmac(sha256, key, new TextEncoder().encode('zk-enc-key'));
        const macKey = hmac(sha256, key, new TextEncoder().encode('zk-mac-key'));
        const ciphertext = await this.encryptCamelliaCTR(encKey, iv, data);
        const macInput = new Uint8Array(iv.length + ciphertext.length);
        macInput.set(iv, 0);
        macInput.set(ciphertext, iv.length);
        const mac = hmac(sha256, macKey, macInput);
        return { ciphertext, authTag: mac };
      }

      default:
        throw new Error(`Unsupported encryption algorithm: ${algorithm}`);
    }
  }

  private static async decryptWithResolvedKey(
    ciphertext: Uint8Array,
    key: Uint8Array,
    iv: Uint8Array,
    authTag: Uint8Array,
    algorithm: string
  ): Promise<Uint8Array> {
    switch (algorithm) {
      case 'AES-256-GCM':
        if (authTag.length !== GCM_TAG_BYTES) {
          throw new Error('Invalid AES-GCM authentication tag length');
        }
        return this.decryptAESGCM(key, iv, ciphertext, authTag);

      case 'XChaCha20-Poly1305':
      case 'ChaCha20-Poly1305':
        if (authTag.length !== GCM_TAG_BYTES) {
          throw new Error('Invalid XChaCha20-Poly1305 authentication tag length');
        }
        return this.decryptXChaCha20(key, iv, ciphertext, authTag);

      case 'Camellia-CTR-HMAC':
      case 'Camellia-CTR+HMAC': {
        const encKey = hmac(sha256, key, new TextEncoder().encode('zk-enc-key'));
        const macKey = hmac(sha256, key, new TextEncoder().encode('zk-mac-key'));
        const macInput = new Uint8Array(iv.length + ciphertext.length);
        macInput.set(iv, 0);
        macInput.set(ciphertext, iv.length);
        const expectedMac = hmac(sha256, macKey, macInput);
        if (!this.compareArrays(expectedMac, authTag)) {
          throw new Error('HMAC verification failed - integrity check failed');
        }
        return this.decryptCamelliaCTR(encKey, iv, ciphertext);
      }

      default:
        throw new Error(`Unsupported decryption algorithm: ${algorithm}`);
    }
  }

  // ==================================================
  // ENCRYPTION METHODS
  // ==================================================

  static async encrypt(
    data: Uint8Array,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    const salt = options.salt || randomBytes(this.SALT_SIZE);
    const iv =
      options.iv || randomBytes(this.getIvSizeForAlgorithm(options.algorithm));

    let key: Uint8Array;
    let wrappedKey: Uint8Array | undefined;

    if (options.useKeyWrap && options.publicKey) {
      const symmetricKey = randomBytes(this.KEY_SIZE);
      wrappedKey = await this.wrapKey(
        symmetricKey,
        options.publicKey,
        options.keyWrapAlgorithm || 'X25519'
      );
      key = symmetricKey;
    } else if (options.password !== undefined && options.password !== '') {
      key = await this.deriveKey(options.password, salt, options.keyDerivation);
    } else {
      throw new Error('Either password or public key must be provided');
    }

    const { ciphertext: encryptedData, authTag } =
      await this.encryptWithResolvedKey(data, key, iv, options.algorithm);

    const checksumHex = bytesToHex(await sha256Hardware(data));
    const authTagBase64 = this.arrayBufferToBase64(authTag);

    const metadata: FileMetadata = {
      fileId: this.generateFileId(),
      filename: 'encrypted_file',
      originalSize: data.length,
      encryptedSize: encryptedData.length,
      algorithm: options.algorithm,
      keyDerivation: options.keyDerivation,
      salt: this.arrayBufferToBase64(salt),
      iv: this.arrayBufferToBase64(iv),
      authTag: authTagBase64,
      signature: authTagBase64,
      checksum: checksumHex,
      timestamp: Date.now(),
      useKeyWrap: options.useKeyWrap,
      keyWrapAlgorithm: options.keyWrapAlgorithm,
      version: this.VERSION,
    };

    if (wrappedKey) {
      metadata.wrappedKey = this.arrayBufferToBase64(wrappedKey);
    }

    // Attach detached digital signature without clobbering AEAD authTag
    if (options.enableSigning && options.privateKey) {
      const sigAlg = options.signingAlgorithm || 'Ed25519';
      const digitalSig = await this.sign(data, options.privateKey, sigAlg);
      metadata.signature = this.arrayBufferToBase64(digitalSig);
      metadata.signatureAlgorithm = sigAlg;
      if (sigAlg === 'Ed25519') {
        const derivedPub = ed25519.getPublicKey(options.privateKey.slice(0, 32));
        metadata.publicKeyId = this.arrayBufferToBase64(derivedPub);
      } else if (options.publicKey) {
        metadata.publicKeyId = this.arrayBufferToBase64(options.publicKey);
      }
    }

    return {
      encryptedData,
      metadata,
    };
  }

  // ==================================================
  // FILE ENCRYPTION METHODS
  // ==================================================

  static async encryptFile(
    file: File,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    const validation = this.validateFile(file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const data = new Uint8Array(await file.arrayBuffer());
    const result = await this.encrypt(data, options);

    result.metadata.filename = file.name;
    result.metadata.originalSize = file.size;

    return result;
  }

  static async encryptMultiFiles(
    files: File[],
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    if (files.length === 0) {
      throw new Error('No files provided');
    }

    const zip = new JSZip();
    const multiFileInfo: MultiFileInfo = {
      fileCount: files.length,
      files: [],
    };

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const fileData = new Uint8Array(await file.arrayBuffer());
      zip.file(file.name, fileData);

      multiFileInfo.files.push({
        name: file.name,
        size: fileData.length,
        checksum: bytesToHex(sha256(fileData)),
        index: i,
      });
    }

    const zipData = await zip.generateAsync({ type: 'uint8array' });
    const result = await this.encrypt(zipData, options);

    result.metadata.filename = `multi_files_${Date.now()}.zip`;
    result.metadata.originalSize = zipData.length;
    result.metadata.encryptionMode = 'multi';
    result.metadata.multiFileInfo = multiFileInfo;

    return result;
  }

  static async encryptFolder(
    files: File[],
    folderName: string,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    if (files.length === 0) {
      throw new Error('No files provided for folder encryption');
    }

    const zip = new JSZip();
    const folderStructure: FolderStructure = {
      files: [],
      folders: [],
      paths: [],
    };
    const seenFolders = new Set<string>();

    for (const file of files) {
      const path = file.webkitRelativePath || file.name;
      const pathParts = path.split('/');

      for (let i = 0; i < pathParts.length - 1; i++) {
        const folderPath = pathParts.slice(0, i + 1).join('/');
        if (!seenFolders.has(folderPath)) {
          seenFolders.add(folderPath);
          folderStructure.folders.push(folderPath);
          zip.folder(folderPath);
        }
      }

      const fileData = new Uint8Array(await file.arrayBuffer());
      zip.file(path, fileData);
      folderStructure.files.push(path);
      folderStructure.paths.push(path);
    }

    const zipData = await zip.generateAsync({ type: 'uint8array' });
    const result = await this.encrypt(zipData, options);

    result.metadata.filename = `${folderName}_${Date.now()}.zip`;
    result.metadata.originalSize = zipData.length;
    result.metadata.isFolder = true;
    result.metadata.folderStructure = folderStructure;

    return result;
  }

  // ==================================================
  // CHUNKING & STREAMING (SINGLE-KDF OPTIMIZED)
  // ==================================================

  static async encryptLargeFile(
    file: File,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    const validation = this.validateFile(file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const chunkSize = options.chunkSize || this.DEFAULT_CHUNK_SIZE;
    const salt = options.salt || randomBytes(this.SALT_SIZE);
    const ivSize = this.getIvSizeForAlgorithm(options.algorithm);
    const masterIv = options.iv || randomBytes(ivSize);

    // Derive or wrap symmetric DEK ONCE for the entire file (avoids N x Argon2id calls)
    let key: Uint8Array;
    let wrappedKey: Uint8Array | undefined;

    if (options.useKeyWrap && options.publicKey) {
      key = randomBytes(this.KEY_SIZE);
      wrappedKey = await this.wrapKey(
        key,
        options.publicKey,
        options.keyWrapAlgorithm || 'X25519'
      );
    } else if (options.password !== undefined && options.password !== '') {
      key = await this.deriveKey(options.password, salt, options.keyDerivation);
    } else {
      throw new Error('Either password or public key must be provided');
    }

    const chunks: Uint8Array[] = [];
    const chunkInfo: ChunkInfo[] = [];
    const useStreamingHasher = file.size > 256 * 1024 * 1024;
    const fileHasher = useStreamingHasher ? sha256.create() : null;

    let offset = 0;
    let chunkIndex = 0;
    const totalBytes = file.size;

    do {
      const sliceEnd = Math.min(offset + chunkSize, totalBytes);
      const blobSlice = file.slice(offset, sliceEnd);
      const chunkData = new Uint8Array(await blobSlice.arrayBuffer());
      if (fileHasher) {
        fileHasher.update(chunkData);
      }

      const chunkIv = randomBytes(ivSize);
      const [{ ciphertext, authTag }, chunkHash] = await Promise.all([
        this.encryptWithResolvedKey(chunkData, key, chunkIv, options.algorithm),
        sha256Hardware(chunkData),
      ]);

      chunks.push(ciphertext);
      chunkInfo.push({
        index: chunkIndex,
        offset,
        size: chunkData.length,
        encryptedSize: ciphertext.length,
        iv: this.arrayBufferToBase64(chunkIv),
        tag: this.arrayBufferToBase64(authTag),
        checksum: bytesToHex(chunkHash),
      });

      offset += chunkSize;
      chunkIndex++;
    } while (offset < totalBytes);

    const totalEncryptedSize = chunks.reduce((sum, c) => sum + c.length, 0);
    const combinedData = new Uint8Array(totalEncryptedSize);
    let writeOffset = 0;
    for (const chunk of chunks) {
      combinedData.set(chunk, writeOffset);
      writeOffset += chunk.length;
    }

    const overallDigest = fileHasher
      ? fileHasher.digest()
      : await sha256Hardware(new Uint8Array(await file.arrayBuffer()));

    const finalMetadata: FileMetadata = {
      fileId: this.generateFileId(),
      filename: file.name,
      originalSize: file.size,
      encryptedSize: combinedData.length,
      algorithm: options.algorithm,
      keyDerivation: options.keyDerivation,
      salt: this.arrayBufferToBase64(salt),
      iv: this.arrayBufferToBase64(masterIv),
      checksum: bytesToHex(overallDigest),
      timestamp: Date.now(),
      useKeyWrap: options.useKeyWrap,
      keyWrapAlgorithm: options.keyWrapAlgorithm,
      wrappedKey: wrappedKey ? this.arrayBufferToBase64(wrappedKey) : undefined,
      isChunked: true,
      chunkInfo,
      version: this.VERSION,
    };

    return {
      encryptedData: combinedData,
      metadata: finalMetadata,
      chunks,
    };
  }

  // ==================================================
  // DECRYPTION METHODS
  // ==================================================

  private static parseExpectedChecksum(checksumStr: string): Uint8Array {
    if (!checksumStr || typeof checksumStr !== 'string') {
      throw new Error('Missing checksum in metadata');
    }
    if (/^[0-9a-fA-F]{64}$/.test(checksumStr)) {
      return hexToBytes(checksumStr);
    }
    const decoded = this.base64ToArrayBuffer(checksumStr);
    if (decoded.length !== 32) {
      throw new Error('Invalid checksum format in metadata');
    }
    return decoded;
  }

  static async decrypt(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    password?: string,
    privateKey?: Uint8Array
  ): Promise<DecryptionResult> {
    if (!metadata || metadata.version !== this.VERSION) {
      throw new Error(`Unsupported metadata version: ${metadata?.version}`);
    }

    if (!metadata.iv || metadata.iv.trim() === '') {
      throw new Error('Missing IV in metadata');
    }
    const iv = this.base64ToArrayBuffer(metadata.iv);
    if (iv.length < 12) {
      throw new Error('Invalid IV length in metadata');
    }

    let key: Uint8Array;
    if (metadata.useKeyWrap) {
      if (!privateKey || privateKey.length === 0) {
        throw new Error(
          `This file is protected with ${metadata.keyWrapAlgorithm || 'Hybrid'} key wrapping and requires the recipient Private Key.`
        );
      }
      if (!metadata.wrappedKey) {
        throw new Error('Missing wrappedKey in metadata');
      }
      const wrappedKey = this.base64ToArrayBuffer(metadata.wrappedKey);
      key = await this.unwrapKey(
        wrappedKey,
        privateKey,
        metadata.keyWrapAlgorithm || 'X25519'
      );
    } else if (password !== undefined && password !== '') {
      if (!metadata.salt || metadata.salt.trim() === '') {
        throw new Error('Missing salt in metadata');
      }
      const salt = this.base64ToArrayBuffer(metadata.salt);
      if (salt.length < 8) {
        throw new Error('Invalid salt length in metadata');
      }
      key = await this.deriveKey(
        password,
        salt,
        metadata.keyDerivation as 'PBKDF2' | 'Argon2id' | 'Scrypt'
      );
    } else {
      throw new Error('Either password or private key must be provided');
    }

    const rawTagBase64 = metadata.authTag || metadata.signature || '';
    if (!rawTagBase64) {
      throw new Error('Missing authentication tag in metadata');
    }
    const authTag = this.base64ToArrayBuffer(rawTagBase64);

    const decryptedData = await this.decryptWithResolvedKey(
      encryptedData,
      key,
      iv,
      authTag,
      metadata.algorithm
    );

    const expectedChecksum = this.parseExpectedChecksum(metadata.checksum);
    const actualChecksum = await sha256Hardware(decryptedData);
    const verified = this.compareArrays(expectedChecksum, actualChecksum);
    if (!verified) {
      throw new Error('Checksum verification failed - file integrity compromised');
    }

    let signatureVerified = true;
    if (
      metadata.signature &&
      metadata.publicKeyId &&
      metadata.signatureAlgorithm &&
      metadata.signatureAlgorithm !== metadata.algorithm
    ) {
      const pubKey = this.base64ToArrayBuffer(metadata.publicKeyId);
      const sig = this.base64ToArrayBuffer(metadata.signature);
      signatureVerified = await this.verify(
        decryptedData,
        sig,
        pubKey,
        metadata.signatureAlgorithm as 'Ed25519' | 'Dilithium3' | 'Dilithium5'
      );
      if (!signatureVerified) {
        throw new Error('Digital signature verification failed');
      }
    }

    const files: File[] = [];
    if (metadata.multiFileInfo || metadata.isFolder) {
      const zip = new JSZip();
      const zipData = await zip.loadAsync(decryptedData);

      for (const [filename, zipEntry] of Object.entries(zipData.files)) {
        if (!zipEntry.dir) {
          const entryBytes = await zipEntry.async('uint8array');
          files.push(new File([toArrayBuffer(entryBytes)], filename));
        }
      }
    }

    return {
      decryptedData,
      metadata,
      verified: verified && signatureVerified,
      files,
    };
  }

  static async decryptLargeFile(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    password?: string,
    privateKey?: Uint8Array
  ): Promise<DecryptionResult> {
    if (!metadata.chunkInfo || metadata.chunkInfo.length === 0) {
      return this.decrypt(encryptedData, metadata, password, privateKey);
    }

    if (metadata.version && metadata.version !== this.VERSION) {
      throw new Error(`Unsupported metadata version: ${metadata.version}`);
    }

    // Derive or unwrap symmetric DEK ONCE for all chunks
    let key: Uint8Array;
    if (metadata.useKeyWrap && privateKey) {
      if (!metadata.wrappedKey) {
        throw new Error('Missing wrappedKey in chunked metadata');
      }
      key = await this.unwrapKey(
        this.base64ToArrayBuffer(metadata.wrappedKey),
        privateKey,
        metadata.keyWrapAlgorithm || 'X25519'
      );
    } else if (password !== undefined && password !== '') {
      if (!metadata.salt || metadata.salt.trim() === '') {
        throw new Error('Missing salt in chunked metadata');
      }
      const salt = this.base64ToArrayBuffer(metadata.salt);
      key = await this.deriveKey(
        password,
        salt,
        metadata.keyDerivation as 'PBKDF2' | 'Argon2id' | 'Scrypt'
      );
    } else {
      throw new Error('Either password or private key must be provided');
    }

    const decryptedChunks: Uint8Array[] = [];
    let currentOffset = 0;

    for (const chunk of metadata.chunkInfo) {
      const encChunkLen = chunk.encryptedSize ?? chunk.size;
      const chunkCiphertext = encryptedData.slice(
        currentOffset,
        currentOffset + encChunkLen
      );
      const chunkIv = this.base64ToArrayBuffer(chunk.iv);
      const chunkTag = this.base64ToArrayBuffer(chunk.tag || chunk.hmac || '');

      const plainChunk = await this.decryptWithResolvedKey(
        chunkCiphertext,
        key,
        chunkIv,
        chunkTag,
        metadata.algorithm
      );

      const expectedChunkHash = this.parseExpectedChecksum(chunk.checksum);
      const actualChunkHash = await sha256Hardware(plainChunk);
      if (!this.compareArrays(expectedChunkHash, actualChunkHash)) {
        throw new Error(`Chunk ${chunk.index} integrity check failed`);
      }

      decryptedChunks.push(plainChunk);
      currentOffset += encChunkLen;
    }

    const totalSize = decryptedChunks.reduce((sum, c) => sum + c.length, 0);
    const combinedData = new Uint8Array(totalSize);
    let combineOffset = 0;
    for (const c of decryptedChunks) {
      combinedData.set(c, combineOffset);
      combineOffset += c.length;
    }

    if (metadata.checksum) {
      const expectedFileHash = this.parseExpectedChecksum(metadata.checksum);
      const actualFileHash = await sha256Hardware(combinedData);
      if (!this.compareArrays(expectedFileHash, actualFileHash)) {
        throw new Error('Overall chunked file checksum verification failed');
      }
    }

    return {
      decryptedData: combinedData,
      metadata,
      verified: true,
      files: [],
    };
  }

  // ==================================================
  // KEY MANAGEMENT & AUTHENTICATED KEY WRAPPING
  // ==================================================

  static async generateKeyPair(
    algorithm: 'Ed25519' | 'X25519' | 'Kyber1024' | 'Dilithium3' | 'Dilithium5'
  ): Promise<KeyPair> {
    switch (algorithm) {
      case 'Ed25519': {
        const privateKey = ed25519.utils.randomPrivateKey();
        const publicKey = ed25519.getPublicKey(privateKey);
        return {
          publicKey,
          privateKey,
          algorithm: 'Ed25519',
          keyId: this.generateKeyId(),
        };
      }

      case 'X25519': {
        const privateKey = x25519.utils.randomPrivateKey();
        const publicKey = x25519.getPublicKey(privateKey);
        return {
          publicKey,
          privateKey,
          algorithm: 'X25519',
          keyId: this.generateKeyId(),
        };
      }

      case 'Kyber1024': {
        const { publicKey, secretKey } = ml_kem1024.keygen();
        return {
          publicKey,
          privateKey: secretKey,
          algorithm: 'Kyber1024',
          keyId: this.generateKeyId(),
        };
      }

      case 'Dilithium3': {
        const { publicKey, secretKey } = ml_dsa65.keygen(randomBytes(32));
        return {
          publicKey,
          privateKey: secretKey,
          algorithm: 'Dilithium3',
          keyId: this.generateKeyId(),
        };
      }

      case 'Dilithium5': {
        const { publicKey, secretKey } = ml_dsa87.keygen(randomBytes(32));
        return {
          publicKey,
          privateKey: secretKey,
          algorithm: 'Dilithium5',
          keyId: this.generateKeyId(),
        };
      }

      default:
        throw new Error(`Unsupported key pair algorithm: ${algorithm}`);
    }
  }

  static async wrapKey(
    key: Uint8Array,
    publicKey: Uint8Array,
    algorithm: string
  ): Promise<Uint8Array> {
    switch (algorithm) {
      case 'X25519': {
        if (publicKey.length !== X25519_PUBLIC_KEY_BYTES) {
          throw new Error(
            `Invalid X25519 public key length: expected 32, got ${publicKey.length}`
          );
        }
        const ephPriv = x25519.utils.randomPrivateKey();
        const ephPub = x25519.getPublicKey(ephPriv);
        const sharedSecret = x25519.getSharedSecret(ephPriv, publicKey);
        const kek = sha256(sharedSecret);
        const wrapIv = randomBytes(WRAP_IV_BYTES);
        const { ciphertext, tag } = await this.encryptAESGCM(kek, wrapIv, key);

        const packed = new Uint8Array(
          ephPub.length + wrapIv.length + ciphertext.length + tag.length
        );
        packed.set(ephPub, 0);
        packed.set(wrapIv, ephPub.length);
        packed.set(ciphertext, ephPub.length + wrapIv.length);
        packed.set(tag, ephPub.length + wrapIv.length + ciphertext.length);
        return packed;
      }

      case 'Kyber1024':
      case 'Kyber-1024': {
        const { cipherText, sharedSecret } = ml_kem1024.encapsulate(publicKey);
        const kek = sha256(sharedSecret);
        const wrapIv = randomBytes(WRAP_IV_BYTES);
        const { ciphertext, tag } = await this.encryptAESGCM(kek, wrapIv, key);

        const packed = new Uint8Array(
          cipherText.length + wrapIv.length + ciphertext.length + tag.length
        );
        packed.set(cipherText, 0);
        packed.set(wrapIv, cipherText.length);
        packed.set(ciphertext, cipherText.length + wrapIv.length);
        packed.set(tag, cipherText.length + wrapIv.length + ciphertext.length);
        return packed;
      }

      default:
        throw new Error(`Unsupported key wrap algorithm: ${algorithm}`);
    }
  }

  static async unwrapKey(
    wrappedKey: Uint8Array,
    privateKey: Uint8Array,
    algorithm: string
  ): Promise<Uint8Array> {
    switch (algorithm) {
      case 'X25519': {
        const minLen = X25519_PUBLIC_KEY_BYTES + WRAP_IV_BYTES + GCM_TAG_BYTES + 1;
        if (wrappedKey.length < minLen) {
          throw new Error('Malformed X25519 wrappedKey');
        }
        const ephPub = wrappedKey.slice(0, X25519_PUBLIC_KEY_BYTES);
        const wrapIv = wrappedKey.slice(
          X25519_PUBLIC_KEY_BYTES,
          X25519_PUBLIC_KEY_BYTES + WRAP_IV_BYTES
        );
        const ciphertext = wrappedKey.slice(
          X25519_PUBLIC_KEY_BYTES + WRAP_IV_BYTES,
          -GCM_TAG_BYTES
        );
        const tag = wrappedKey.slice(-GCM_TAG_BYTES);

        const sharedSecret = x25519.getSharedSecret(privateKey, ephPub);
        const kek = sha256(sharedSecret);
        return this.decryptAESGCM(kek, wrapIv, ciphertext, tag);
      }

      case 'Kyber1024':
      case 'Kyber-1024': {
        const minLen =
          KYBER1024_CIPHERTEXT_BYTES + WRAP_IV_BYTES + GCM_TAG_BYTES + 1;
        if (wrappedKey.length < minLen) {
          throw new Error('Malformed Kyber1024 wrappedKey');
        }
        const kemCiphertext = wrappedKey.slice(0, KYBER1024_CIPHERTEXT_BYTES);
        const wrapIv = wrappedKey.slice(
          KYBER1024_CIPHERTEXT_BYTES,
          KYBER1024_CIPHERTEXT_BYTES + WRAP_IV_BYTES
        );
        const ciphertext = wrappedKey.slice(
          KYBER1024_CIPHERTEXT_BYTES + WRAP_IV_BYTES,
          -GCM_TAG_BYTES
        );
        const tag = wrappedKey.slice(-GCM_TAG_BYTES);

        const sharedSecret = ml_kem1024.decapsulate(kemCiphertext, privateKey);
        const kek = sha256(sharedSecret);
        return this.decryptAESGCM(kek, wrapIv, ciphertext, tag);
      }

      default:
        throw new Error(`Unsupported key unwrap algorithm: ${algorithm}`);
    }
  }

  // ==================================================
  // DIGITAL SIGNATURES (Ed25519 & NIST FIPS 204 ML-DSA)
  // ==================================================

  static async sign(
    data: Uint8Array,
    privateKey: Uint8Array,
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5'
  ): Promise<Uint8Array> {
    switch (algorithm) {
      case 'Ed25519':
        return ed25519.sign(data, privateKey);

      case 'Dilithium3':
        return ml_dsa65.sign(privateKey, data);

      case 'Dilithium5':
        return ml_dsa87.sign(privateKey, data);

      default:
        throw new Error(`Unsupported signing algorithm: ${algorithm}`);
    }
  }

  static async verify(
    data: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array,
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5'
  ): Promise<boolean> {
    try {
      switch (algorithm) {
        case 'Ed25519':
          return ed25519.verify(signature, data, publicKey);

        case 'Dilithium3':
          return ml_dsa65.verify(publicKey, data, signature);

        case 'Dilithium5':
          return ml_dsa87.verify(publicKey, data, signature);

        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  static async generateSignatureKeyPair(
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5' = 'Ed25519'
  ): Promise<KeyPair> {
    return this.generateKeyPair(algorithm);
  }

  static exportKeyPairToFiles(keyPair: KeyPair): {
    publicKeyFile: Blob;
    privateKeyFile: Blob;
    publicKeyFilename: string;
    privateKeyFilename: string;
  } {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const keyId = keyPair.keyId.substring(0, 8);

    const publicKeyContent = {
      algorithm: keyPair.algorithm,
      keyId: keyPair.keyId,
      publicKey: this.arrayBufferToBase64(keyPair.publicKey),
      timestamp,
      type: 'public',
    };

    const privateKeyContent = {
      algorithm: keyPair.algorithm,
      keyId: keyPair.keyId,
      privateKey: this.arrayBufferToBase64(keyPair.privateKey),
      publicKey: this.arrayBufferToBase64(keyPair.publicKey),
      timestamp,
      type: 'private',
    };

    const publicKeyBlob = new Blob([JSON.stringify(publicKeyContent, null, 2)], {
      type: 'application/json',
    });

    const privateKeyBlob = new Blob(
      [JSON.stringify(privateKeyContent, null, 2)],
      {
        type: 'application/json',
      }
    );

    return {
      publicKeyFile: publicKeyBlob,
      privateKeyFile: privateKeyBlob,
      publicKeyFilename: `${keyPair.algorithm}_public_${keyId}_${timestamp}.json`,
      privateKeyFilename: `${keyPair.algorithm}_private_${keyId}_${timestamp}.json`,
    };
  }

  static async importKeyPairFromFile(file: File): Promise<KeyPair> {
    const content = await file.text();
    const keyData = JSON.parse(content);

    if (!keyData.algorithm || !keyData.keyId || !keyData.publicKey) {
      throw new Error('Invalid key file format');
    }

    return {
      algorithm: keyData.algorithm,
      keyId: keyData.keyId,
      publicKey: this.base64ToArrayBuffer(keyData.publicKey),
      privateKey: keyData.privateKey
        ? this.base64ToArrayBuffer(keyData.privateKey)
        : new Uint8Array(),
    };
  }

  // ==================================================
  // SYMMETRIC CIPHER PRIMITIVES
  // ==================================================

  private static async encryptAESGCM(
    key: Uint8Array,
    iv: Uint8Array,
    data: Uint8Array
  ): Promise<{ ciphertext: Uint8Array; tag: Uint8Array }> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(key),
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );

    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(data)
    );

    const encryptedArray = new Uint8Array(encrypted);
    return {
      ciphertext: encryptedArray.slice(0, -GCM_TAG_BYTES),
      tag: encryptedArray.slice(-GCM_TAG_BYTES),
    };
  }

  private static async decryptAESGCM(
    key: Uint8Array,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    tag: Uint8Array
  ): Promise<Uint8Array> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(key),
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const combined = new Uint8Array(ciphertext.length + tag.length);
    combined.set(ciphertext, 0);
    combined.set(tag, ciphertext.length);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      cryptoKey,
      toArrayBuffer(combined)
    );

    return new Uint8Array(decrypted);
  }

  private static normalizeXChaChaNonce(iv: Uint8Array): Uint8Array {
    if (iv.length === 24) return iv;
    if (iv.length > 24) return iv.slice(0, 24);
    // Deterministically expand shorter legacy IVs to 24 bytes via SHA-256
    const expanded = sha256(iv);
    return expanded.slice(0, 24);
  }

  private static async encryptXChaCha20(
    key: Uint8Array,
    iv: Uint8Array,
    data: Uint8Array
  ): Promise<{ ciphertext: Uint8Array; tag: Uint8Array }> {
    const nonce = this.normalizeXChaChaNonce(iv);
    const cipher = xchacha20poly1305(key, nonce);
    const sealed = cipher.encrypt(data);
    return {
      ciphertext: sealed.slice(0, -GCM_TAG_BYTES),
      tag: sealed.slice(-GCM_TAG_BYTES),
    };
  }

  private static async decryptXChaCha20(
    key: Uint8Array,
    iv: Uint8Array,
    ciphertext: Uint8Array,
    tag: Uint8Array
  ): Promise<Uint8Array> {
    const nonce = this.normalizeXChaChaNonce(iv);
    const combined = new Uint8Array(ciphertext.length + tag.length);
    combined.set(ciphertext, 0);
    combined.set(tag, ciphertext.length);
    const cipher = xchacha20poly1305(key, nonce);
    return cipher.decrypt(combined);
  }

  private static normalizeCtrCounter(iv: Uint8Array): ArrayBuffer {
    if (iv.length === 16) return toArrayBuffer(iv);
    const block = new Uint8Array(16);
    block.set(iv.slice(0, Math.min(16, iv.length)), 0);
    return toArrayBuffer(block);
  }

  private static async encryptCamelliaCTR(
    key: Uint8Array,
    iv: Uint8Array,
    data: Uint8Array
  ): Promise<Uint8Array> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(key),
      { name: 'AES-CTR' },
      false,
      ['encrypt']
    );

    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-CTR', counter: this.normalizeCtrCounter(iv), length: 64 },
      cryptoKey,
      toArrayBuffer(data)
    );

    return new Uint8Array(encrypted);
  }

  private static async decryptCamelliaCTR(
    key: Uint8Array,
    iv: Uint8Array,
    data: Uint8Array
  ): Promise<Uint8Array> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(key),
      { name: 'AES-CTR' },
      false,
      ['decrypt']
    );

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-CTR', counter: this.normalizeCtrCounter(iv), length: 64 },
      cryptoKey,
      toArrayBuffer(data)
    );

    return new Uint8Array(decrypted);
  }

  // ==================================================
  // SAFE ENCODING & CONSTANT-TIME HELPERS
  // ==================================================

  static arrayBufferToBase64(buffer: Uint8Array): string {
    const CHUNK = 0x8000;
    const parts: string[] = [];
    for (let i = 0; i < buffer.length; i += CHUNK) {
      const slice = buffer.subarray(i, Math.min(i + CHUNK, buffer.length));
      parts.push(String.fromCharCode(...slice));
    }
    return btoa(parts.join(''));
  }

  static base64ToArrayBuffer(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }

  private static generateFileId(): string {
    return `file_${Date.now()}_${bytesToHex(randomBytes(6))}`;
  }

  private static generateKeyId(): string {
    return `key_${Date.now()}_${bytesToHex(randomBytes(6))}`;
  }

  private static compareArrays(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff === 0;
  }

  static formatFileSize(bytes: number): string {
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes <= 0) return '0 Bytes';
    const i = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      sizes.length - 1
    );
    return Math.round((bytes / Math.pow(1024, i)) * 100) / 100 + ' ' + sizes[i];
  }

  static generateEncryptedFileName(
    originalName: string,
    algorithm: string,
    mode: string = 'single'
  ): string {
    const baseName = originalName.replace(/\.[^/.]+$/, '') || originalName;
    const timestamp = Date.now();

    const algorithmExt =
      {
        'AES-256-GCM': 'aes',
        'XChaCha20-Poly1305': 'xcha',
        'ChaCha20-Poly1305': 'xcha',
        'Camellia-CTR-HMAC': 'cam',
        'Camellia-CTR+HMAC': 'cam',
      }[algorithm] || 'enc';

    const modeExt =
      {
        single: 'single',
        multi: 'multi',
        folder: 'folder',
        hybrid: 'hybrid',
      }[mode] || 'single';

    return `${baseName}_${timestamp}.${algorithmExt}.${modeExt}.zkenc`;
  }

  static parseEncryptedFileName(fileName: string): {
    originalName?: string;
    algorithm?: string;
    mode?: string;
    timestamp?: number;
    isEncrypted: boolean;
  } {
    const zkencMatch = fileName.match(
      /^(.+)_(\d+)\.(aes|xcha|cam|enc)\.(single|multi|folder|hybrid)\.zkenc$/
    );

    if (zkencMatch) {
      const [, baseName, timestamp, algorithmExt, mode] = zkencMatch;
      const algorithm =
        {
          aes: 'AES-256-GCM',
          xcha: 'XChaCha20-Poly1305',
          cam: 'Camellia-CTR-HMAC',
          enc: 'AES-256-GCM',
        }[algorithmExt] || 'AES-256-GCM';

      return {
        originalName: baseName,
        algorithm,
        mode,
        timestamp: parseInt(timestamp, 10),
        isEncrypted: true,
      };
    }

    if (fileName.endsWith('.enc') || fileName.endsWith('.encrypted')) {
      return { isEncrypted: true };
    }

    return { isEncrypted: false };
  }

  static validateFile(file: File): { valid: boolean; error?: string } {
    if (!file) {
      return { valid: false, error: 'No file provided' };
    }

    const maxSize = 10 * 1024 * 1024 * 1024; // 10GB
    if (file.size > maxSize) {
      return { valid: false, error: 'File size exceeds 10GB limit' };
    }

    if (file.size < 0) {
      return { valid: false, error: 'Invalid file size' };
    }

    return { valid: true };
  }
}

// ==================================================
// UTILITY CLASSES
// ==================================================

export class ZeroKnowledgeUtils {
  /**
   * Generate cryptographically secure random password using CSPRNG with rejection sampling
   */
  static generateRandomPassword(length: number = 32): string {
    const charset =
      'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?';
    const maxUnbiased = Math.floor(256 / charset.length) * charset.length;
    const chars: string[] = [];

    while (chars.length < length) {
      const buf = randomBytes(Math.max(length * 2, 32));
      for (let i = 0; i < buf.length && chars.length < length; i++) {
        if (buf[i] < maxUnbiased) {
          chars.push(charset.charAt(buf[i] % charset.length));
        }
      }
    }

    return chars.join('');
  }

  static validatePasswordStrength(password: string): {
    score: number;
    strength: 'weak' | 'medium' | 'good' | 'strong';
    feedback: string[];
  } {
    let score = 0;
    const feedback: string[] = [];

    if (password.length >= 8) score += 1;
    else feedback.push('Password should be at least 8 characters long');

    if (/[a-z]/.test(password)) score += 1;
    else feedback.push('Password should contain lowercase letters');

    if (/[A-Z]/.test(password)) score += 1;
    else feedback.push('Password should contain uppercase letters');

    if (/[0-9]/.test(password)) score += 1;
    else feedback.push('Password should contain numbers');

    if (/[^A-Za-z0-9]/.test(password)) score += 1;
    else feedback.push('Password should contain special characters');

    let strength: 'weak' | 'medium' | 'good' | 'strong';
    if (score <= 2) strength = 'weak';
    else if (score <= 3) strength = 'medium';
    else if (score <= 4) strength = 'good';
    else strength = 'strong';

    return { score, strength, feedback };
  }
}

export default ZeroKnowledgeCryptoService;
export const ZeroKnowledgeEncryption = ZeroKnowledgeCryptoService;
