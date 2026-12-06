/**
 * Unified .zkenc v1 Binary Container Format
 * =========================================
 * Wire layout (v1):
 *   Bytes 0..4   : ASCII Magic "ZKENC" (0x5A 0x4B 0x45 0x4E 0x43)
 *   Byte  5      : Format version (0x01)
 *   Bytes 6..9   : Header length H (uint32 little-endian, max 10 MiB)
 *   Bytes 10..10+H-1 : UTF-8 JSON FileMetadata header
 *   Bytes 10+H..end  : Raw binary ciphertext (single AEAD or concatenated chunks)
 *
 * Also supports reading legacy formats produced by earlier versions:
 *   - Legacy length-prefixed binary: [uint32 LE headerLen][UTF-8 JSON metadata][ciphertext]
 *   - Legacy JSON hybrid container: { ciphertext: base64, metadata: FileMetadata, ... }
 */

import { ZeroKnowledgeEncryption, type FileMetadata } from './zero_knowledge';

export const ZKENC_MAGIC = new Uint8Array([0x5a, 0x4b, 0x45, 0x4e, 0x43]); // "ZKENC"
export const ZKENC_VERSION = 1;
const ZKENC_FIXED_HEADER_BYTES = 10; // 5 magic + 1 version + 4 headerLen
const MAX_HEADER_BYTES = 10 * 1024 * 1024; // 10 MiB safety cap

export type ContainerFormat = 'zkenc-v1' | 'legacy-length-prefix' | 'legacy-json';

export interface UnpackedZkenc {
  version: number;
  format: ContainerFormat;
  metadata: FileMetadata;
  encryptedData: Uint8Array;
}

export interface ZkencInspection {
  valid: boolean;
  format: ContainerFormat;
  version: number;
  filename: string;
  originalSize: number;
  encryptedSize: number;
  algorithm: string;
  keyDerivation: string;
  requiresPrivateKey: boolean;
  keyWrapAlgorithm?: string;
  hasDetachedSignature: boolean;
  signatureAlgorithm?: string;
  isChunked: boolean;
  chunkCount: number;
  isFolder: boolean;
  isMultiFile: boolean;
  timestamp: number;
  metadata: FileMetadata;
}

export function isZkencContainer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < ZKENC_FIXED_HEADER_BYTES) {
    return false;
  }
  for (let i = 0; i < ZKENC_MAGIC.length; i++) {
    if (bytes[i] !== ZKENC_MAGIC[i]) {
      return false;
    }
  }
  return true;
}

export function packZkenc(
  encryptedData: Uint8Array,
  metadata: FileMetadata
): Uint8Array {
  const normalizedMetadata: FileMetadata = {
    ...metadata,
    encryptedSize: encryptedData.byteLength,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(normalizedMetadata));
  if (headerBytes.byteLength > MAX_HEADER_BYTES) {
    throw new Error('Metadata header exceeds maximum allowed size (10 MiB)');
  }

  const totalLength =
    ZKENC_FIXED_HEADER_BYTES + headerBytes.byteLength + encryptedData.byteLength;
  const output = new Uint8Array(totalLength);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  output.set(ZKENC_MAGIC, 0);
  output[5] = ZKENC_VERSION;
  view.setUint32(6, headerBytes.byteLength, true);
  output.set(headerBytes, ZKENC_FIXED_HEADER_BYTES);
  output.set(encryptedData, ZKENC_FIXED_HEADER_BYTES + headerBytes.byteLength);

  return output;
}

function validateParsedMetadata(candidate: unknown): FileMetadata {
  if (!candidate || typeof candidate !== 'object') {
    throw new Error('Invalid metadata header: expected JSON object');
  }
  const meta = candidate as Partial<FileMetadata>;
  if (!meta.algorithm || !meta.iv) {
    throw new Error('Invalid metadata header: missing required algorithm or IV');
  }
  return meta as FileMetadata;
}

export function unpackZkenc(containerBytes: Uint8Array): UnpackedZkenc {
  if (!containerBytes || containerBytes.byteLength < 6) {
    throw new Error('Encrypted container is too small or corrupted');
  }

  // 1. Canonical .zkenc v1 format
  if (isZkencContainer(containerBytes)) {
    const version = containerBytes[5];
    if (version !== ZKENC_VERSION) {
      throw new Error(`Unsupported .zkenc container version: ${version}`);
    }
    const view = new DataView(
      containerBytes.buffer,
      containerBytes.byteOffset,
      containerBytes.byteLength
    );
    const headerLength = view.getUint32(6, true);
    const payloadStart = ZKENC_FIXED_HEADER_BYTES + headerLength;
    if (
      headerLength === 0 ||
      headerLength > MAX_HEADER_BYTES ||
      payloadStart > containerBytes.byteLength
    ) {
      throw new Error('Corrupted .zkenc header length');
    }

    const headerJson = new TextDecoder().decode(
      containerBytes.subarray(ZKENC_FIXED_HEADER_BYTES, payloadStart)
    );
    const metadata = validateParsedMetadata(JSON.parse(headerJson));
    const encryptedData = containerBytes.slice(payloadStart);
    return {
      version,
      format: 'zkenc-v1',
      metadata,
      encryptedData,
    };
  }

  // 2. Legacy JSON hybrid container ({ ciphertext, metadata, ... })
  if (containerBytes[0] === 0x7b) {
    const text = new TextDecoder().decode(containerBytes);
    const parsed = JSON.parse(text) as {
      ciphertext?: string;
      metadata?: FileMetadata;
    };
    if (parsed.ciphertext && parsed.metadata) {
      const metadata = validateParsedMetadata(parsed.metadata);
      const encryptedData = ZeroKnowledgeEncryption.base64ToArrayBuffer(
        parsed.ciphertext
      );
      return {
        version: 0,
        format: 'legacy-json',
        metadata,
        encryptedData,
      };
    }
  }

  // 3. Legacy length-prefixed format ([uint32 LE len][JSON][ciphertext])
  if (containerBytes.byteLength >= 4) {
    const view = new DataView(
      containerBytes.buffer,
      containerBytes.byteOffset,
      containerBytes.byteLength
    );
    const headerLength = view.getUint32(0, true);
    if (
      headerLength > 0 &&
      headerLength <= MAX_HEADER_BYTES &&
      4 + headerLength <= containerBytes.byteLength
    ) {
      const headerJson = new TextDecoder().decode(
        containerBytes.subarray(4, 4 + headerLength)
      );
      const metadata = validateParsedMetadata(JSON.parse(headerJson));
      const encryptedData = containerBytes.slice(4 + headerLength);
      return {
        version: 0,
        format: 'legacy-length-prefix',
        metadata,
        encryptedData,
      };
    }
  }

  throw new Error('Unrecognized encrypted file format. Expected a valid .zkenc container.');
}

export function inspectZkenc(containerBytes: Uint8Array): ZkencInspection {
  const unpacked = unpackZkenc(containerBytes);
  const { metadata, encryptedData, format, version } = unpacked;
  const hasDetachedSignature = Boolean(
    metadata.signature &&
      metadata.signatureAlgorithm &&
      metadata.publicKeyId &&
      metadata.signatureAlgorithm !== metadata.algorithm
  );

  return {
    valid: true,
    format,
    version,
    filename: metadata.filename || 'decrypted_file',
    originalSize: metadata.originalSize ?? encryptedData.byteLength,
    encryptedSize: encryptedData.byteLength,
    algorithm: metadata.algorithm,
    keyDerivation: metadata.keyDerivation || 'Argon2id',
    requiresPrivateKey: Boolean(metadata.useKeyWrap),
    keyWrapAlgorithm: metadata.keyWrapAlgorithm,
    hasDetachedSignature,
    signatureAlgorithm: hasDetachedSignature ? metadata.signatureAlgorithm : undefined,
    isChunked: Boolean(metadata.isChunked && metadata.chunkInfo?.length),
    chunkCount: metadata.chunkInfo?.length || 1,
    isFolder: Boolean(metadata.isFolder),
    isMultiFile: Boolean(metadata.multiFileInfo),
    timestamp: metadata.timestamp || Date.now(),
    metadata,
  };
}
