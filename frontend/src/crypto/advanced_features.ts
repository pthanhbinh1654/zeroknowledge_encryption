/**
 * Advanced Crypto Features
 * ========================
 * High-level wrappers delegating to the hardened ZeroKnowledgeEncryption engine:
 * - Multi-file archive & batch encryption
 * - Folder/Directory encryption preserving relative directory hierarchy
 * - Chunking & streaming for large files
 * - Authenticated Hybrid encryption (X25519 / ML-KEM-1024 + AES-256-GCM)
 * - Post-Quantum & Classical Digital Signatures (Ed25519 / ML-DSA)
 */

import { ed25519 } from '@noble/curves/ed25519';
import JSZip from 'jszip';
import {
  ZeroKnowledgeEncryption,
  type DecryptionResult,
  type EncryptionOptions,
  type EncryptionResult,
  type FileMetadata,
  type FolderStructure,
  type KeyPair,
} from './zero_knowledge';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

// ==================================================
// MULTI-FILE ENCRYPTION
// ==================================================

export class MultiFileEncryption {
  /**
   * Bundle and encrypt multiple files into a single authenticated archive
   */
  static async encryptMultipleFiles(
    files: File[],
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    return ZeroKnowledgeEncryption.encryptMultiFiles(files, options);
  }

  /**
   * Encrypt multiple files individually (one EncryptionResult per file)
   */
  static async encryptMultipleFilesSeparately(
    files: File[],
    options: EncryptionOptions
  ): Promise<EncryptionResult[]> {
    const batchId = `batch_${Date.now()}`;
    const results: EncryptionResult[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const result = await ZeroKnowledgeEncryption.encryptFile(file, options);
      result.metadata.encryptionMode = 'multi';
      result.metadata.fileIndex = i;
      result.metadata.batchId = batchId;
      result.metadata.totalFiles = files.length;
      result.metadata.originalName = file.name;
      result.metadata.mimeType = file.type;
      results.push(result);
    }

    return results;
  }

  static async decryptMultipleFiles(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    password?: string,
    privateKey?: Uint8Array
  ): Promise<File[]> {
    const result = await ZeroKnowledgeEncryption.decrypt(
      encryptedData,
      metadata,
      password,
      privateKey
    );

    if (result.files && result.files.length > 0) {
      return result.files;
    }

    const filename =
      metadata.originalName || metadata.filename || 'decrypted_file';
    const mimeType = metadata.mimeType || 'application/octet-stream';
    return [
      new File([toArrayBuffer(result.decryptedData)], filename, {
        type: mimeType,
      }),
    ];
  }
}

// ==================================================
// FOLDER ENCRYPTION
// ==================================================

export class FolderEncryption {
  static async encryptFolder(
    files: File[],
    folderName: string,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    if (!files || files.length === 0) {
      throw new Error('No files provided for folder encryption');
    }

    const result = await ZeroKnowledgeEncryption.encryptFolder(
      files,
      folderName,
      options
    );
    result.metadata.filename = `${folderName}.encrypted`;
    result.metadata.encryptionMode = 'folder';
    return result;
  }

  static async decryptFolder(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    password?: string,
    privateKey?: Uint8Array
  ): Promise<{ files: File[]; structure: FolderStructure }> {
    const result = await ZeroKnowledgeEncryption.decrypt(
      encryptedData,
      metadata,
      password,
      privateKey
    );

    const zip = new JSZip();
    const zipData = await zip.loadAsync(result.decryptedData);
    const files: File[] = [];
    const structure: FolderStructure = metadata.folderStructure || {
      files: [],
      folders: [],
      paths: [],
    };

    for (const [filename, entry] of Object.entries(zipData.files)) {
      if (!entry.dir) {
        const bytes = await entry.async('uint8array');
        files.push(new File([toArrayBuffer(bytes)], filename));
      }
    }

    return { files, structure };
  }
}

// ==================================================
// CHUNKING & STREAMING
// ==================================================

export class ChunkedEncryption {
  static readonly DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5MB

  static async encryptLargeFile(
    file: File,
    options: EncryptionOptions
  ): Promise<EncryptionResult> {
    return ZeroKnowledgeEncryption.encryptLargeFile(file, options);
  }

  static async decryptLargeFile(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    password?: string,
    privateKey?: Uint8Array
  ): Promise<DecryptionResult> {
    return ZeroKnowledgeEncryption.decryptLargeFile(
      encryptedData,
      metadata,
      password,
      privateKey
    );
  }
}

// ==================================================
// HYBRID ENCRYPTION (CSPRNG + REAL KEY WRAPPING)
// ==================================================

export class HybridEncryption {
  static async encryptWithKeyWrap(
    data: Uint8Array,
    publicKey: Uint8Array,
    keyWrapAlgorithm: 'X25519' | 'Kyber1024' = 'X25519'
  ): Promise<EncryptionResult> {
    return ZeroKnowledgeEncryption.encrypt(data, {
      algorithm: 'AES-256-GCM',
      keyDerivation: 'Argon2id',
      useKeyWrap: true,
      keyWrapAlgorithm,
      publicKey,
    });
  }

  static async decryptWithKeyWrap(
    encryptedData: Uint8Array,
    metadata: FileMetadata,
    privateKey: Uint8Array
  ): Promise<Uint8Array> {
    const result = await ZeroKnowledgeEncryption.decrypt(
      encryptedData,
      metadata,
      undefined,
      privateKey
    );
    return result.decryptedData;
  }
}

// ==================================================
// DIGITAL SIGNATURES
// ==================================================

export class DigitalSignatures {
  static async signFile(
    data: Uint8Array,
    privateKey: Uint8Array,
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5' = 'Ed25519',
    publicKey?: Uint8Array
  ): Promise<{ signature: Uint8Array; publicKey: Uint8Array }> {
    const signature = await ZeroKnowledgeEncryption.sign(
      data,
      privateKey,
      algorithm
    );

    let resolvedPublicKey = publicKey;
    if (!resolvedPublicKey) {
      if (algorithm === 'Ed25519') {
        resolvedPublicKey = ed25519.getPublicKey(privateKey);
      } else {
        resolvedPublicKey = new Uint8Array();
      }
    }

    return { signature, publicKey: resolvedPublicKey };
  }

  static async verifySignature(
    data: Uint8Array,
    signature: Uint8Array,
    publicKey: Uint8Array,
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5' = 'Ed25519'
  ): Promise<boolean> {
    return ZeroKnowledgeEncryption.verify(
      data,
      signature,
      publicKey,
      algorithm
    );
  }

  static async generateSignatureKeyPair(
    algorithm: 'Ed25519' | 'Dilithium3' | 'Dilithium5' = 'Ed25519'
  ): Promise<KeyPair> {
    return ZeroKnowledgeEncryption.generateKeyPair(algorithm);
  }
}
