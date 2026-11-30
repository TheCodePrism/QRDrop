import {
  DEFAULT_PROTOCOL_LIMITS,
  FrameType,
  QDTP_DATA_FIXED_BODY_LENGTH,
  QDTP_END_BODY_LENGTH,
  QDTP_HEADER_LENGTH,
  QDTP_MAGIC_0,
  QDTP_MAGIC_1,
  QDTP_MANIFEST_FIXED_BODY_LENGTH,
  QDTP_MIN_FRAME_LENGTH,
  QDTP_PROTOCOL_VERSION,
  QDTP_TRAILER_LENGTH,
  type CarrierProfileId,
  type CompressionAlgorithmId,
  type DigestAlgorithmId,
  type ProtocolLimits,
} from './constants';
import { crc16CcittFalse, crc32IsoHdlc } from './crc';
import type {
  ManifestBody,
  ParseFrameResult,
  ProtocolError,
  QdtpFrameHeader,
} from './types';
import { validateManifestBody } from './validator';

const fatalUtf8Decoder = new TextDecoder('utf-8', { fatal: true });

function fail(code: ProtocolError['code'], message: string): ParseFrameResult {
  return { ok: false, error: { code, message } };
}

function decodeUtf8Strict(bytes: Uint8Array): string | null {
  try {
    return fatalUtf8Decoder.decode(bytes);
  } catch {
    return null;
  }
}

export function parseFrame(
  bytes: Uint8Array,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): ParseFrameResult {
  if (bytes.length < QDTP_MIN_FRAME_LENGTH) {
    return fail(
      'TRUNCATED_FRAME',
      `Frame length ${bytes.length} is smaller than minimum ${QDTP_MIN_FRAME_LENGTH}`,
    );
  }
  if (bytes.length > limits.maxFrameLength) {
    return fail(
      'OVERSIZED_FRAME',
      `Frame length ${bytes.length} exceeds maximum ${limits.maxFrameLength}`,
    );
  }

  if (bytes[0] !== QDTP_MAGIC_0 || bytes[1] !== QDTP_MAGIC_1) {
    return fail('INVALID_MAGIC', 'Invalid QDTP magic bytes');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const protocolVersion = bytes[2]!;
  if (protocolVersion !== QDTP_PROTOCOL_VERSION) {
    return fail('UNSUPPORTED_VERSION', `Unsupported QDTP version: ${protocolVersion}`);
  }

  const rawFrameType = bytes[3]!;
  const flags = bytes[4]!;
  if (flags !== 0) {
    return fail('INVALID_FLAGS', `Unsupported critical/reserved flags: 0x${flags.toString(16)}`);
  }

  const headerLength = bytes[5]!;
  if (headerLength !== QDTP_HEADER_LENGTH) {
    return fail(
      'INVALID_HEADER_LENGTH',
      `Invalid headerLength ${headerLength}; expected ${QDTP_HEADER_LENGTH}`,
    );
  }

  const transferId = view.getBigUint64(6, false);
  const frameIndex = view.getUint32(14, false);
  const bodyLength = view.getUint16(18, false);
  const headerCrc16 = view.getUint16(20, false);

  if (bodyLength > limits.maxBodyLength) {
    return fail('LIMIT_EXCEEDED', `bodyLength ${bodyLength} exceeds limit ${limits.maxBodyLength}`);
  }

  const expectedTotalLength = QDTP_HEADER_LENGTH + bodyLength + QDTP_TRAILER_LENGTH;
  if (bytes.length !== expectedTotalLength) {
    return fail(
      'LENGTH_MISMATCH',
      `Actual length ${bytes.length} does not match declared ${expectedTotalLength}`,
    );
  }

  const computedHeaderCrc = crc16CcittFalse(bytes.subarray(0, 20));
  if (headerCrc16 !== computedHeaderCrc) {
    return fail(
      'HEADER_CRC_MISMATCH',
      `Header CRC mismatch: expected 0x${computedHeaderCrc.toString(16)}, got 0x${headerCrc16.toString(16)}`,
    );
  }

  const bodyEnd = QDTP_HEADER_LENGTH + bodyLength;
  const frameCrc32 = view.getUint32(bodyEnd, false);
  const computedFrameCrc = crc32IsoHdlc(bytes.subarray(0, bodyEnd));
  if (frameCrc32 !== computedFrameCrc) {
    return fail(
      'FRAME_CRC_MISMATCH',
      `Frame CRC mismatch: expected 0x${computedFrameCrc.toString(16)}, got 0x${frameCrc32.toString(16)}`,
    );
  }

  const body = bytes.subarray(QDTP_HEADER_LENGTH, bodyEnd);

  if (rawFrameType === FrameType.MANIFEST) {
    const header: QdtpFrameHeader = {
      protocolVersion,
      frameType: FrameType.MANIFEST,
      flags,
      headerLength,
      transferId,
      frameIndex,
      bodyLength,
      headerCrc16,
    };
    return parseManifestBody(header, body, frameCrc32, limits);
  }

  if (rawFrameType === FrameType.DATA) {
    const header: QdtpFrameHeader = {
      protocolVersion,
      frameType: FrameType.DATA,
      flags,
      headerLength,
      transferId,
      frameIndex,
      bodyLength,
      headerCrc16,
    };
    return parseDataBody(header, body, frameCrc32, limits);
  }

  if (rawFrameType === FrameType.END) {
    const header: QdtpFrameHeader = {
      protocolVersion,
      frameType: FrameType.END,
      flags,
      headerLength,
      transferId,
      frameIndex,
      bodyLength,
      headerCrc16,
    };
    return parseEndBody(header, body, frameCrc32, limits);
  }

  return fail('UNSUPPORTED_FRAME_TYPE', `Unsupported frameType: 0x${rawFrameType.toString(16)}`);
}

function parseManifestBody(
  header: QdtpFrameHeader,
  body: Uint8Array,
  frameCrc32: number,
  limits: ProtocolLimits,
): ParseFrameResult {
  if (body.length < QDTP_MANIFEST_FIXED_BODY_LENGTH) {
    return fail('INVALID_MANIFEST', `MANIFEST body length ${body.length} is truncated`);
  }

  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const manifestVersion = body[0]!;
  const fileNameLength = view.getUint16(1, false);
  const mimeLength = body[3]!;

  const expectedBodyLength = QDTP_MANIFEST_FIXED_BODY_LENGTH + fileNameLength + mimeLength;
  if (body.length !== expectedBodyLength) {
    return fail(
      'INVALID_MANIFEST',
      `MANIFEST body length ${body.length} does not match declared ${expectedBodyLength}`,
    );
  }

  const originalSize = view.getBigUint64(4, false);
  const chunkSize = view.getUint16(12, false);
  const totalChunks = view.getUint32(14, false);
  const compression = body[18]! as CompressionAlgorithmId;
  const digestAlgorithm = body[19]! as DigestAlgorithmId;
  const fileDigest = body.slice(20, 52);
  const carrierProfile = body[52]! as CarrierProfileId;

  const fileNameStart = QDTP_MANIFEST_FIXED_BODY_LENGTH;
  const fileNameEnd = fileNameStart + fileNameLength;
  const fileName = decodeUtf8Strict(body.subarray(fileNameStart, fileNameEnd));
  if (fileName === null) {
    return fail('INVALID_UTF8', 'MANIFEST fileName is not valid UTF-8');
  }

  const mimeType = decodeUtf8Strict(body.subarray(fileNameEnd, fileNameEnd + mimeLength));
  if (mimeType === null) {
    return fail('INVALID_UTF8', 'MANIFEST mimeType is not valid UTF-8');
  }

  const manifestBody: ManifestBody = {
    manifestVersion,
    originalSize,
    chunkSize,
    totalChunks,
    compression,
    digestAlgorithm,
    fileDigest,
    carrierProfile,
    fileName,
    mimeType,
  };

  const validationError = validateManifestBody(
    manifestBody,
    fileNameLength,
    mimeLength,
    limits,
  );
  if (validationError) {
    return { ok: false, error: validationError };
  }

  return {
    ok: true,
    frame: {
      frameType: FrameType.MANIFEST,
      header,
      body: manifestBody,
      frameCrc32,
    },
  };
}

function parseDataBody(
  header: QdtpFrameHeader,
  body: Uint8Array,
  frameCrc32: number,
  limits: ProtocolLimits,
): ParseFrameResult {
  if (body.length < QDTP_DATA_FIXED_BODY_LENGTH) {
    return fail('INVALID_DATA_BODY', `DATA body length ${body.length} is truncated`);
  }

  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const chunkIndex = view.getUint32(0, false);
  const chunkLength = view.getUint16(4, false);
  const chunkCrc32 = view.getUint32(6, false);

  if (chunkLength === 0 || chunkLength > limits.maxChunkSize) {
    return fail(
      'LIMIT_EXCEEDED',
      `DATA chunkLength ${chunkLength} outside allowed 1..${limits.maxChunkSize}`,
    );
  }

  if (body.length !== QDTP_DATA_FIXED_BODY_LENGTH + chunkLength) {
    return fail(
      'INVALID_DATA_BODY',
      `DATA body length ${body.length} does not match chunkLength ${chunkLength}`,
    );
  }

  const chunkPayload = body.slice(10, 10 + chunkLength);
  const computedChunkCrc = crc32IsoHdlc(chunkPayload);
  if (chunkCrc32 !== computedChunkCrc) {
    return fail(
      'CHUNK_CRC_MISMATCH',
      `Chunk CRC mismatch: expected 0x${computedChunkCrc.toString(16)}, got 0x${chunkCrc32.toString(16)}`,
    );
  }

  return {
    ok: true,
    frame: {
      frameType: FrameType.DATA,
      header,
      body: {
        chunkIndex,
        chunkLength,
        chunkCrc32,
        chunkPayload,
      },
      frameCrc32,
    },
  };
}

function parseEndBody(
  header: QdtpFrameHeader,
  body: Uint8Array,
  frameCrc32: number,
  limits: ProtocolLimits,
): ParseFrameResult {
  if (body.length !== QDTP_END_BODY_LENGTH) {
    return fail(
      'INVALID_END_BODY',
      `END body length ${body.length} does not match expected ${QDTP_END_BODY_LENGTH}`,
    );
  }

  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const totalChunks = view.getUint32(0, false);
  if (totalChunks > limits.maxTotalChunks) {
    return fail(
      'LIMIT_EXCEEDED',
      `END totalChunks ${totalChunks} exceeds limit ${limits.maxTotalChunks}`,
    );
  }

  const fileDigest = body.slice(4, 36);
  const senderSequenceCount = view.getUint32(36, false);

  return {
    ok: true,
    frame: {
      frameType: FrameType.END,
      header,
      body: {
        totalChunks,
        fileDigest,
        senderSequenceCount,
      },
      frameCrc32,
    },
  };
}
