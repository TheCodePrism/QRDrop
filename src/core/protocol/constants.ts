/** QDTP frame magic bytes: ASCII "QD" */
export const QDTP_MAGIC_0 = 0x51; // 'Q'
export const QDTP_MAGIC_1 = 0x44; // 'D'

/** Current proposed QDTP protocol version */
export const QDTP_PROTOCOL_VERSION = 1;

/** Current proposed MANIFEST schema version */
export const QDTP_MANIFEST_VERSION = 1;

/** Fixed QDTP frame header size in bytes */
export const QDTP_HEADER_LENGTH = 22;

/** QDTP frame trailer CRC-32 size in bytes */
export const QDTP_TRAILER_LENGTH = 4;

/** Minimum valid QDTP frame length (header + trailer, 0-byte body) */
export const QDTP_MIN_FRAME_LENGTH = QDTP_HEADER_LENGTH + QDTP_TRAILER_LENGTH;

/** Fixed byte sizes of frame bodies */
export const QDTP_MANIFEST_FIXED_BODY_LENGTH = 53;
export const QDTP_DATA_FIXED_BODY_LENGTH = 10;
export const QDTP_END_BODY_LENGTH = 40;
export const QDTP_SHA256_LENGTH = 32;

export const FrameType = {
  MANIFEST: 0x01,
  DATA: 0x02,
  REPAIR: 0x03,
  END: 0x04,
  PING: 0x05,
  ABORT: 0x06,
} as const;

export type FrameTypeId = (typeof FrameType)[keyof typeof FrameType];

export const CompressionAlgorithm = {
  NONE: 0,
  GZIP: 1,
} as const;

export type CompressionAlgorithmId =
  (typeof CompressionAlgorithm)[keyof typeof CompressionAlgorithm];

export const DigestAlgorithm = {
  SHA256: 1,
} as const;

export type DigestAlgorithmId = (typeof DigestAlgorithm)[keyof typeof DigestAlgorithm];

export const CarrierProfile = {
  QR_NATIVE: 1,
  QD_VISION_MONO: 2,
  QD_VISION_COLOR4: 3,
  QD_VISION_HYBRID: 4,
} as const;

export type CarrierProfileId = (typeof CarrierProfile)[keyof typeof CarrierProfile];

export interface ProtocolLimits {
  readonly maxFrameLength: number;
  readonly maxBodyLength: number;
  readonly maxChunkSize: number;
  readonly maxFileSize: bigint;
  readonly maxTotalChunks: number;
  readonly maxFileNameLength: number;
  readonly maxMimeLength: number;
}

/**
 * Default resource limits for QDTP v0.1-proposal.
 * Configuration defaults, not universal hardware constants.
 */
export const DEFAULT_PROTOCOL_LIMITS: ProtocolLimits = {
  maxFrameLength: QDTP_HEADER_LENGTH + 4096 + QDTP_TRAILER_LENGTH,
  maxBodyLength: 4096,
  maxChunkSize: 2048,
  maxFileSize: 100n * 1024n * 1024n, // 100 MiB
  maxTotalChunks: 1_000_000,
  maxFileNameLength: 255,
  maxMimeLength: 127,
};
