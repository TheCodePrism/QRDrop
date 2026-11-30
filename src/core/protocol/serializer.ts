import {
  DEFAULT_PROTOCOL_LIMITS,
  FrameType,
  QDTP_DATA_FIXED_BODY_LENGTH,
  QDTP_END_BODY_LENGTH,
  QDTP_HEADER_LENGTH,
  QDTP_MAGIC_0,
  QDTP_MAGIC_1,
  QDTP_MANIFEST_FIXED_BODY_LENGTH,
  QDTP_PROTOCOL_VERSION,
  QDTP_SHA256_LENGTH,
  QDTP_TRAILER_LENGTH,
  type FrameTypeId,
  type ProtocolLimits,
} from './constants';
import { crc16CcittFalse, crc32IsoHdlc } from './crc';
import type { DataFrameInput, EndFrameInput, ManifestFrameInput } from './types';
import { validateManifestBody } from './validator';

const textEncoder = new TextEncoder();

function assembleFrame(
  frameType: FrameTypeId,
  transferId: bigint,
  frameIndex: number,
  flags: number,
  body: Uint8Array,
  limits: ProtocolLimits,
): Uint8Array {
  if (flags !== 0) {
    throw new Error(`Unsupported QDTP flags: ${flags} (must be 0 in v1)`);
  }
  if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex > 0xffffffff) {
    throw new Error(`Invalid frameIndex: ${frameIndex}`);
  }
  if (body.length > limits.maxBodyLength || body.length > 0xffff) {
    throw new Error(`Body length ${body.length} exceeds limit ${limits.maxBodyLength}`);
  }

  const totalLength = QDTP_HEADER_LENGTH + body.length + QDTP_TRAILER_LENGTH;
  if (totalLength > limits.maxFrameLength) {
    throw new Error(`Frame length ${totalLength} exceeds limit ${limits.maxFrameLength}`);
  }

  const frame = new Uint8Array(totalLength);
  const view = new DataView(frame.buffer);

  frame[0] = QDTP_MAGIC_0;
  frame[1] = QDTP_MAGIC_1;
  frame[2] = QDTP_PROTOCOL_VERSION;
  frame[3] = frameType;
  frame[4] = flags;
  frame[5] = QDTP_HEADER_LENGTH;
  view.setBigUint64(6, transferId, false);
  view.setUint32(14, frameIndex, false);
  view.setUint16(18, body.length, false);

  const headerCrc = crc16CcittFalse(frame.subarray(0, 20));
  view.setUint16(20, headerCrc, false);

  frame.set(body, QDTP_HEADER_LENGTH);

  const frameCrc = crc32IsoHdlc(frame.subarray(0, QDTP_HEADER_LENGTH + body.length));
  view.setUint32(QDTP_HEADER_LENGTH + body.length, frameCrc, false);

  return frame;
}

export function encodeManifestFrame(
  input: ManifestFrameInput,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Uint8Array {
  const fileNameBytes = textEncoder.encode(input.body.fileName);
  const mimeBytes = textEncoder.encode(input.body.mimeType);

  const validationError = validateManifestBody(
    input.body,
    fileNameBytes.length,
    mimeBytes.length,
    limits,
  );
  if (validationError) {
    throw new Error(`${validationError.code}: ${validationError.message}`);
  }

  const bodyLength = QDTP_MANIFEST_FIXED_BODY_LENGTH + fileNameBytes.length + mimeBytes.length;
  const body = new Uint8Array(bodyLength);
  const view = new DataView(body.buffer);

  body[0] = input.body.manifestVersion;
  view.setUint16(1, fileNameBytes.length, false);
  body[3] = mimeBytes.length;
  view.setBigUint64(4, input.body.originalSize, false);
  view.setUint16(12, input.body.chunkSize, false);
  view.setUint32(14, input.body.totalChunks, false);
  body[18] = input.body.compression;
  body[19] = input.body.digestAlgorithm;
  body.set(input.body.fileDigest, 20);
  body[52] = input.body.carrierProfile;
  body.set(fileNameBytes, 53);
  body.set(mimeBytes, 53 + fileNameBytes.length);

  return assembleFrame(
    FrameType.MANIFEST,
    input.transferId,
    input.frameIndex,
    input.flags ?? 0,
    body,
    limits,
  );
}

export function encodeDataFrame(
  input: DataFrameInput,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Uint8Array {
  if (!Number.isInteger(input.chunkIndex) || input.chunkIndex < 0 || input.chunkIndex > 0xffffffff) {
    throw new Error(`Invalid chunkIndex: ${input.chunkIndex}`);
  }
  if (input.chunkPayload.length === 0 || input.chunkPayload.length > limits.maxChunkSize) {
    throw new Error(
      `Invalid chunkPayload length ${input.chunkPayload.length} (must be 1..${limits.maxChunkSize})`,
    );
  }

  const body = new Uint8Array(QDTP_DATA_FIXED_BODY_LENGTH + input.chunkPayload.length);
  const view = new DataView(body.buffer);
  const chunkCrc = crc32IsoHdlc(input.chunkPayload);

  view.setUint32(0, input.chunkIndex, false);
  view.setUint16(4, input.chunkPayload.length, false);
  view.setUint32(6, chunkCrc, false);
  body.set(input.chunkPayload, 10);

  return assembleFrame(
    FrameType.DATA,
    input.transferId,
    input.frameIndex,
    input.flags ?? 0,
    body,
    limits,
  );
}

export function encodeEndFrame(
  input: EndFrameInput,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Uint8Array {
  if (input.body.fileDigest.length !== QDTP_SHA256_LENGTH) {
    throw new Error(`END fileDigest must be ${QDTP_SHA256_LENGTH} bytes`);
  }
  if (
    !Number.isInteger(input.body.totalChunks) ||
    input.body.totalChunks < 0 ||
    input.body.totalChunks > limits.maxTotalChunks
  ) {
    throw new Error(`Invalid END totalChunks: ${input.body.totalChunks}`);
  }
  if (
    !Number.isInteger(input.body.senderSequenceCount) ||
    input.body.senderSequenceCount < 0 ||
    input.body.senderSequenceCount > 0xffffffff
  ) {
    throw new Error(`Invalid senderSequenceCount: ${input.body.senderSequenceCount}`);
  }

  const body = new Uint8Array(QDTP_END_BODY_LENGTH);
  const view = new DataView(body.buffer);

  view.setUint32(0, input.body.totalChunks, false);
  body.set(input.body.fileDigest, 4);
  view.setUint32(36, input.body.senderSequenceCount, false);

  return assembleFrame(
    FrameType.END,
    input.transferId,
    input.frameIndex,
    input.flags ?? 0,
    body,
    limits,
  );
}
