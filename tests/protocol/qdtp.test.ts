import { describe, expect, it } from 'vitest';
import {
  CarrierProfile,
  CompressionAlgorithm,
  DEFAULT_PROTOCOL_LIMITS,
  DigestAlgorithm,
  FrameType,
  QDTP_MANIFEST_VERSION,
  crc16CcittFalse,
  crc32IsoHdlc,
  encodeDataFrame,
  encodeEndFrame,
  encodeManifestFrame,
  parseFrame,
  sanitizeFileName,
  type ProtocolLimits,
} from '../../src/core/protocol';
import {
  GOLDEN_DATA_INPUT,
  GOLDEN_DIGEST,
  GOLDEN_END_INPUT,
  GOLDEN_MANIFEST_INPUT,
  bytesToHex,
  hexToBytes,
} from '../fixtures/qdtp-v1-fixtures';

/**
 * Re-computes headerCrc16 and frameCrc32 after mutating header/body bytes
 * so parser tests can isolate downstream validation checks.
 */
function reSignFrame(frame: Uint8Array): Uint8Array {
  const copy = frame.slice();
  const view = new DataView(copy.buffer);
  const bodyLength = view.getUint16(18, false);
  view.setUint16(20, crc16CcittFalse(copy.subarray(0, 20)), false);
  view.setUint32(
    22 + bodyLength,
    crc32IsoHdlc(copy.subarray(0, 22 + bodyLength)),
    false,
  );
  return copy;
}

describe('QDTP v1 serializer and parser', () => {
  it('round-trips MANIFEST deterministically and matches golden header/layout', () => {
    const encoded = encodeManifestFrame(GOLDEN_MANIFEST_INPUT);
    expect(encoded.length).toBe(22 + 53 + 5 + 10 + 4); // 94 bytes
    expect(bytesToHex(encoded.subarray(0, 6))).toBe('514401010016'); // "QD", v1, MANIFEST, flags=0, hdrLen=22

    const encodedAgain = encodeManifestFrame(GOLDEN_MANIFEST_INPUT);
    expect(encodedAgain).toEqual(encoded);

    const parsed = parseFrame(encoded);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.frame.frameType !== FrameType.MANIFEST) {
      throw new Error('Expected MANIFEST frame');
    }

    expect(parsed.frame.header.transferId).toBe(0x0102030405060708n);
    expect(parsed.frame.header.frameIndex).toBe(0);
    expect(parsed.frame.body.fileName).toBe('a.txt');
    expect(parsed.frame.body.mimeType).toBe('text/plain');
    expect(parsed.frame.body.originalSize).toBe(5n);
    expect(parsed.frame.body.chunkSize).toBe(128);
    expect(parsed.frame.body.totalChunks).toBe(1);
    expect(parsed.frame.body.fileDigest).toEqual(GOLDEN_DIGEST);
  });

  it('round-trips DATA deterministically and matches golden byte fixture', () => {
    const encoded = encodeDataFrame(GOLDEN_DATA_INPUT);
    expect(encoded.length).toBe(22 + 10 + 5 + 4); // 41 bytes
    // Verify exact byte-level determinism for DATA("hello")
    const expectedHex =
      '514401020016' + // magic "QD", v1, DATA, flags=0, hdrLen=22
      '0102030405060708' + // transferId
      '00000001' + // frameIndex = 1
      '000f' + // bodyLength = 15
      bytesToHex(encoded.subarray(20, 22)) + // headerCrc16 checked below
      '00000000' + // chunkIndex = 0
      '0005' + // chunkLength = 5
      '3610a686' + // CRC-32("hello") = 0x3610A686
      '68656c6c6f' + // "hello"
      bytesToHex(encoded.subarray(37, 41));
    expect(bytesToHex(encoded)).toBe(expectedHex);

    const parsed = parseFrame(encoded);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.frame.frameType !== FrameType.DATA) {
      throw new Error('Expected DATA frame');
    }

    expect(parsed.frame.body.chunkIndex).toBe(0);
    expect(parsed.frame.body.chunkLength).toBe(5);
    expect(parsed.frame.body.chunkPayload).toEqual(GOLDEN_DATA_INPUT.chunkPayload);
  });

  it('round-trips END deterministically', () => {
    const encoded = encodeEndFrame(GOLDEN_END_INPUT);
    expect(encoded.length).toBe(22 + 40 + 4); // 66 bytes

    const parsed = parseFrame(encoded);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.frame.frameType !== FrameType.END) {
      throw new Error('Expected END frame');
    }

    expect(parsed.frame.body.totalChunks).toBe(1);
    expect(parsed.frame.body.senderSequenceCount).toBe(1);
    expect(parsed.frame.body.fileDigest).toEqual(GOLDEN_DIGEST);
  });

  it('supports zero-byte file manifest (originalSize = 0n, totalChunks = 0)', () => {
    const zeroManifest = encodeManifestFrame({
      transferId: 99n,
      frameIndex: 0,
      body: {
        manifestVersion: QDTP_MANIFEST_VERSION,
        originalSize: 0n,
        chunkSize: 256,
        totalChunks: 0,
        compression: CompressionAlgorithm.NONE,
        digestAlgorithm: DigestAlgorithm.SHA256,
        fileDigest: GOLDEN_DIGEST,
        carrierProfile: CarrierProfile.QD_VISION_MONO,
        fileName: 'empty.bin',
        mimeType: 'application/octet-stream',
      },
    });

    const parsed = parseFrame(zeroManifest);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.frame.frameType === FrameType.MANIFEST) {
      expect(parsed.frame.body.originalSize).toBe(0n);
      expect(parsed.frame.body.totalChunks).toBe(0);
    }
  });

  it('supports boundary 1-byte and maxChunkSize DATA payloads', () => {
    const oneByte = encodeDataFrame({
      transferId: 1n,
      frameIndex: 1,
      chunkIndex: 0,
      chunkPayload: new Uint8Array([0xab]),
    });
    const parsedOne = parseFrame(oneByte);
    expect(parsedOne.ok).toBe(true);

    const maxPayload = new Uint8Array(DEFAULT_PROTOCOL_LIMITS.maxChunkSize).fill(0x5a);
    const maxFrame = encodeDataFrame({
      transferId: 1n,
      frameIndex: 2,
      chunkIndex: 1,
      chunkPayload: maxPayload,
    });
    const parsedMax = parseFrame(maxFrame);
    expect(parsedMax.ok).toBe(true);
    if (parsedMax.ok && parsedMax.frame.frameType === FrameType.DATA) {
      expect(parsedMax.frame.body.chunkLength).toBe(DEFAULT_PROTOCOL_LIMITS.maxChunkSize);
    }
  });
});

describe('QDTP v1 safety and malformed input rejection', () => {
  it('rejects truncated frames', () => {
    const result = parseFrame(new Uint8Array(10));
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'TRUNCATED_FRAME' }),
    });
  });

  it('rejects oversized frames before parsing', () => {
    const smallLimits: ProtocolLimits = {
      ...DEFAULT_PROTOCOL_LIMITS,
      maxFrameLength: 30,
    };
    const encoded = encodeDataFrame(GOLDEN_DATA_INPUT);
    const result = parseFrame(encoded, smallLimits);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'OVERSIZED_FRAME' }),
    });
  });

  it('rejects invalid magic bytes', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[0] = 0x00;
    const result = parseFrame(bad);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'INVALID_MAGIC' }),
    });
  });

  it('rejects unsupported protocol version', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[2] = 99;
    const result = parseFrame(bad);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'UNSUPPORTED_VERSION' }),
    });
  });

  it('rejects non-zero reserved flags', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[4] = 0x01;
    const result = parseFrame(bad);
    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'INVALID_FLAGS' }),
    });
  });

  it('rejects header length mismatch and trailing bytes', () => {
    const encoded = encodeDataFrame(GOLDEN_DATA_INPUT);
    const withTrailing = new Uint8Array(encoded.length + 1);
    withTrailing.set(encoded);
    expect(parseFrame(withTrailing)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'LENGTH_MISMATCH' }),
    });
  });

  it('rejects header CRC mismatch', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[14] = bad[14]! ^ 0x01; // flip bit in frameIndex
    expect(parseFrame(bad)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'HEADER_CRC_MISMATCH' }),
    });
  });

  it('rejects frame CRC mismatch', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[bad.length - 1] = bad[bad.length - 1]! ^ 0xff;
    expect(parseFrame(bad)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'FRAME_CRC_MISMATCH' }),
    });
  });

  it('rejects chunk CRC mismatch even when outer frame CRC is valid', () => {
    const bad = encodeDataFrame(GOLDEN_DATA_INPUT);
    bad[22 + 10] = bad[22 + 10]! ^ 0x01; // mutate chunkPayload byte
    const reSigned = reSignFrame(bad);
    expect(parseFrame(reSigned)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'CHUNK_CRC_MISMATCH' }),
    });
  });

  it('rejects unknown frame types cleanly', () => {
    const raw = encodeEndFrame(GOLDEN_END_INPUT);
    raw[3] = 0x7f; // reserved frame type
    const reSigned = reSignFrame(raw);
    expect(parseFrame(reSigned)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'UNSUPPORTED_FRAME_TYPE' }),
    });
  });

  it('rejects invalid UTF-8 in MANIFEST filename', () => {
    const encoded = encodeManifestFrame(GOLDEN_MANIFEST_INPUT);
    // fileName starts at 22 + 53 = 75 ("a.txt")
    encoded[75] = 0xff;
    const reSigned = reSignFrame(encoded);
    expect(parseFrame(reSigned)).toEqual({
      ok: false,
      error: expect.objectContaining({ code: 'INVALID_UTF8' }),
    });
  });

  it('sanitizes untrusted filenames safely', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\fakepath\\evil\x00<name>.txt')).toBe('evil_name_.txt');
    expect(sanitizeFileName('...')).toBe('...');
    expect(sanitizeFileName('..')).toBe('download.bin');
    expect(sanitizeFileName('')).toBe('download.bin');
    expect(hexToBytes('5144')).toEqual(new Uint8Array([0x51, 0x44]));
  });
});
