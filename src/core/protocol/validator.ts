import {
  CarrierProfile,
  CompressionAlgorithm,
  DigestAlgorithm,
  QDTP_MANIFEST_VERSION,
  QDTP_SHA256_LENGTH,
  type ProtocolLimits,
} from './constants';
import type { ManifestBody, ProtocolError } from './types';

export function computeExpectedTotalChunks(originalSize: bigint, chunkSize: number): bigint {
  if (originalSize === 0n) {
    return 0n;
  }
  const chunk = BigInt(chunkSize);
  return (originalSize + chunk - 1n) / chunk;
}

export function validateManifestBody(
  body: ManifestBody,
  fileNameByteLength: number,
  mimeByteLength: number,
  limits: ProtocolLimits,
): ProtocolError | null {
  if (body.manifestVersion !== QDTP_MANIFEST_VERSION) {
    return {
      code: 'INVALID_MANIFEST',
      message: `Unsupported manifestVersion: ${body.manifestVersion}`,
    };
  }
  if (fileNameByteLength > limits.maxFileNameLength) {
    return {
      code: 'LIMIT_EXCEEDED',
      message: `fileName length ${fileNameByteLength} exceeds limit ${limits.maxFileNameLength}`,
    };
  }
  if (mimeByteLength > limits.maxMimeLength) {
    return {
      code: 'LIMIT_EXCEEDED',
      message: `mimeType length ${mimeByteLength} exceeds limit ${limits.maxMimeLength}`,
    };
  }
  if (body.originalSize < 0n || body.originalSize > limits.maxFileSize) {
    return {
      code: 'LIMIT_EXCEEDED',
      message: `originalSize ${body.originalSize.toString()} outside allowed bounds`,
    };
  }
  if (!Number.isInteger(body.chunkSize) || body.chunkSize <= 0 || body.chunkSize > limits.maxChunkSize) {
    return {
      code: 'INVALID_MANIFEST',
      message: `Invalid chunkSize: ${body.chunkSize}`,
    };
  }
  if (!Number.isInteger(body.totalChunks) || body.totalChunks < 0 || body.totalChunks > limits.maxTotalChunks) {
    return {
      code: 'LIMIT_EXCEEDED',
      message: `Invalid totalChunks: ${body.totalChunks}`,
    };
  }

  const expectedChunks = computeExpectedTotalChunks(body.originalSize, body.chunkSize);
  if (BigInt(body.totalChunks) !== expectedChunks) {
    return {
      code: 'INVALID_MANIFEST',
      message: `totalChunks (${body.totalChunks}) does not match expected (${expectedChunks.toString()})`,
    };
  }

  if (
    body.compression !== CompressionAlgorithm.NONE &&
    body.compression !== CompressionAlgorithm.GZIP
  ) {
    return {
      code: 'INVALID_MANIFEST',
      message: `Unsupported compression algorithm: ${body.compression}`,
    };
  }

  if (body.digestAlgorithm !== DigestAlgorithm.SHA256) {
    return {
      code: 'INVALID_MANIFEST',
      message: `Unsupported digest algorithm: ${body.digestAlgorithm}`,
    };
  }

  if (body.fileDigest.length !== QDTP_SHA256_LENGTH) {
    return {
      code: 'INVALID_MANIFEST',
      message: `fileDigest must be ${QDTP_SHA256_LENGTH} bytes`,
    };
  }

  const validProfiles: readonly number[] = Object.values(CarrierProfile);
  if (!validProfiles.includes(body.carrierProfile)) {
    return {
      code: 'INVALID_MANIFEST',
      message: `Unsupported carrierProfile: ${body.carrierProfile}`,
    };
  }

  return null;
}

/**
 * Sanitizes an untrusted filename from a QDTP manifest for safe local download.
 * Strips path separators and control characters; falls back to "download.bin".
 */
export function sanitizeFileName(rawName: string): string {
  const baseName = rawName.split(/[/\\]/).pop() ?? '';
  let cleaned = '';
  for (let i = 0; i < baseName.length; i++) {
    const code = baseName.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += baseName[i];
    }
  }
  cleaned = cleaned.replace(/[<>:"|?*]/g, '_').trim();
  if (cleaned === '' || cleaned === '.' || cleaned === '..') {
    return 'download.bin';
  }
  return cleaned;
}
