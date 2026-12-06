/**
 * Crypto Module Index
 * ===================
 * Central export point for all crypto-related modules
 */

import ZeroKnowledgeCryptoService, {
  ZeroKnowledgeEncryption,
  ZeroKnowledgeUtils,
  type EncryptionOptions,
  type FileMetadata,
  type ChunkInfo,
  type FolderStructure,
  type MultiFileInfo,
  type EncryptionResult,
  type DecryptionResult,
  type KeyPair,
  type HybridEncryptionResult,
  type SymmetricAlgorithm,
} from './zero_knowledge';

export {
  ZeroKnowledgeCryptoService as default,
  ZeroKnowledgeEncryption,
  ZeroKnowledgeUtils,
};

export type {
  EncryptionOptions,
  FileMetadata,
  ChunkInfo,
  FolderStructure,
  MultiFileInfo,
  EncryptionResult,
  DecryptionResult,
  KeyPair,
  HybridEncryptionResult,
  SymmetricAlgorithm,
};

export * from './advanced_features';
export * from './zkenc_format';
export * from './pqc_benchmark';
export * from './handoff_crypto';
export * from './self_decrypting_html';
