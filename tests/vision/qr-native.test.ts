import { describe, expect, it } from 'vitest';
import {
  FrameType,
  encodeDataFrame,
  encodeEndFrame,
  encodeManifestFrame,
  parseFrame,
} from '../../src/core/protocol';
import { qrNativeProfile } from '../../src/core/profiles/qr-native';
import {
  GOLDEN_DATA_INPUT,
  GOLDEN_END_INPUT,
  GOLDEN_MANIFEST_INPUT,
} from '../fixtures/qdtp-v1-fixtures';

describe('QR Native baseline profile', () => {
  it('round-trips MANIFEST, DATA, and END QDTP frames byte-for-byte', () => {
    const frames = [
      encodeManifestFrame(GOLDEN_MANIFEST_INPUT),
      encodeDataFrame(GOLDEN_DATA_INPUT),
      encodeEndFrame(GOLDEN_END_INPUT),
    ];

    for (const qdtpBytes of frames) {
      const symbol = qrNativeProfile.encode(qdtpBytes, {
        errorCorrectionLevel: 'M',
        cellPixels: 4,
        quietZoneModules: 4,
      });
      expect(symbol.version).toBeGreaterThanOrEqual(1);
      expect(symbol.errorCorrectionLevel).toBe('M');
      expect(symbol.moduleCount).toBeGreaterThanOrEqual(21);
      expect(symbol.payloadBytes).toBe(qdtpBytes.length);

      const image = qrNativeProfile.render(symbol);
      const decoded = qrNativeProfile.decode(image);

      expect(decoded.status).toBe('success');
      expect(decoded.payload).toEqual(qdtpBytes);

      const parsed = parseFrame(decoded.payload!);
      expect(parsed.ok).toBe(true);
    }
  });

  it('preserves arbitrary 0x00..0xFF binary bytes without UTF-8 corruption', () => {
    const allBytes = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      allBytes[i] = i;
    }

    const qdtpBytes = encodeDataFrame({
      transferId: 0xdeadbeefcafebaben,
      frameIndex: 42,
      chunkIndex: 7,
      chunkPayload: allBytes,
    });

    const symbol = qrNativeProfile.encode(qdtpBytes, {
      errorCorrectionLevel: 'L',
      cellPixels: 4,
      quietZoneModules: 4,
    });
    const image = qrNativeProfile.render(symbol);
    const decoded = qrNativeProfile.decode(image);

    expect(decoded.status).toBe('success');
    expect(decoded.payload).toEqual(qdtpBytes);

    const parsed = parseFrame(decoded.payload!);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.frame.frameType === FrameType.DATA) {
      expect(parsed.frame.body.chunkPayload).toEqual(allBytes);
    }
  });

  it('returns typed not-found status on blank image and geometry-error on invalid buffer', () => {
    const blank = new Uint8ClampedArray(100 * 100 * 4).fill(255);
    const notFound = qrNativeProfile.decode({ width: 100, height: 100, data: blank });
    expect(notFound.status).toBe('not-found');

    const badBuffer = qrNativeProfile.decode({
      width: 10,
      height: 10,
      data: new Uint8ClampedArray(10),
    });
    expect(badBuffer.status).toBe('geometry-error');
  });

  it('rejects empty payload encoding', () => {
    expect(() => qrNativeProfile.encode(new Uint8Array(0))).toThrow();
  });
});
