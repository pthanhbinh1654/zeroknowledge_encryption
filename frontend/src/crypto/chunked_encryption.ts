/**
 * Chunked Encryption
 * ==================
 * Streaming chunk-based encryption/decryption for large files.
 */

import {
  ZeroKnowledgeEncryption,
  type DecryptionResult,
  type EncryptionOptions,
  type EncryptionResult,
  type FileMetadata,
} from './zero_knowledge';

export class ChunkedEncryption {
  static readonly DEFAULT_CHUNK_SIZE = 10 * 1024 * 1024; // 10MB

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
