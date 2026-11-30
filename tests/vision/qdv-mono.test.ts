import { describe, expect, it } from 'vitest';
import {
  FrameType,
  encodeDataFrame,
  encodeEndFrame,
  encodeManifestFrame,
  parseFrame,
} from '../../src/core/protocol';
import { qdvMonoProfile } from '../../src/core/profiles/qd-vision';
import type { PixelImageData } from '../../src/core/profiles/types';
import {
  CellRole,
  MONO_V1_GEOMETRY,
  QDV_MONO_MATRIX_SIZE,
} from '../../src/core/vision/geometry/monoGeometry';
import { encodeOpticalHeader, parseOpticalHeader } from '../../src/core/vision/header/opticalHeader';
import {
  GOLDEN_DATA_INPUT,
  GOLDEN_END_INPUT,
  GOLDEN_MANIFEST_INPUT,
} from '../fixtures/qdtp-v1-fixtures';

function rotateImageCw(image: PixelImageData, degrees: 0 | 90 | 180 | 270): PixelImageData {
  if (degrees === 0) {
    return image;
  }
  const { width, height, data } = image;
  const outWidth = degrees === 180 ? width : height;
  const outHeight = degrees === 180 ? height : width;
  const outData = new Uint8ClampedArray(outWidth * outHeight * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let nx = x;
      let ny = y;
      if (degrees === 90) {
        nx = height - 1 - y;
        ny = x;
      } else if (degrees === 180) {
        nx = width - 1 - x;
        ny = height - 1 - y;
      } else if (degrees === 270) {
        nx = y;
        ny = width - 1 - x;
      }
      const srcIdx = (y * width + x) * 4;
      const dstIdx = (ny * outWidth + nx) * 4;
      outData[dstIdx] = data[srcIdx]!;
      outData[dstIdx + 1] = data[srcIdx + 1]!;
      outData[dstIdx + 2] = data[srcIdx + 2]!;
      outData[dstIdx + 3] = data[srcIdx + 3]!;
    }
  }

  return { width: outWidth, height: outHeight, data: outData };
}

describe('QD-Vision Mono v1 geometry and optical header', () => {
  it('excludes function and header cells from data capacity', () => {
    expect(MONO_V1_GEOMETRY.size).toBe(QDV_MONO_MATRIX_SIZE);
    expect(MONO_V1_GEOMETRY.totalCells).toBe(41 * 41);
    expect(MONO_V1_GEOMETRY.headerCells).toBe(64);
    expect(
      MONO_V1_GEOMETRY.functionCells +
        MONO_V1_GEOMETRY.headerCells +
        MONO_V1_GEOMETRY.dataCells,
    ).toBe(MONO_V1_GEOMETRY.totalCells);
    expect(MONO_V1_GEOMETRY.maxPayloadBytes).toBe(
      Math.floor(MONO_V1_GEOMETRY.dataCells / 8) - 2,
    );
    // Top-left finder corner (0,0) is a dark function cell
    expect(MONO_V1_GEOMETRY.roles[0]).toBe(CellRole.FUNCTION);
    expect(MONO_V1_GEOMETRY.functionValues[0]).toBe(1);
  });

  it('round-trips the 8-byte optical header with CRC-16 validation', () => {
    const raw = encodeOpticalHeader({
      profileVersion: 1,
      profileId: 1,
      matrixSizeCode: 1,
      flags: 0,
    });
    expect(raw.length).toBe(8);
    expect(raw[0]).toBe(0x51); // 'Q'
    expect(raw[1]).toBe(0x56); // 'V'

    const parsed = parseOpticalHeader(raw);
    expect(parsed.ok).toBe(true);

    const corrupted = raw.slice();
    corrupted[2] = 2;
    const failed = parseOpticalHeader(corrupted);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.reason).toBe('crc-mismatch');
    }
  });
});

describe('QD-Vision Mono v1 encode/render/decode', () => {
  it('round-trips MANIFEST, DATA, and END QDTP frames', () => {
    const frames = [
      encodeManifestFrame(GOLDEN_MANIFEST_INPUT),
      encodeDataFrame(GOLDEN_DATA_INPUT),
      encodeEndFrame(GOLDEN_END_INPUT),
    ];

    for (const qdtpBytes of frames) {
      const symbol = qdvMonoProfile.encode(qdtpBytes, {
        cellPixels: 4,
        quietZoneModules: 4,
      });
      const image = qdvMonoProfile.render(symbol);
      const decoded = qdvMonoProfile.decode(image);

      expect(decoded.status).toBe('success');
      expect(decoded.orientationDegrees).toBe(0);
      expect(decoded.payload).toEqual(qdtpBytes);

      const parsed = parseFrame(decoded.payload!);
      expect(parsed.ok).toBe(true);
    }
  });

  it('decodes across different integer scales (cellPixels = 2, 4, 6, 9)', () => {
    const qdtpBytes = encodeDataFrame(GOLDEN_DATA_INPUT);
    for (const cellPixels of [2, 4, 6, 9]) {
      const symbol = qdvMonoProfile.encode(qdtpBytes, {
        cellPixels,
        quietZoneModules: 4,
      });
      const image = qdvMonoProfile.render(symbol);
      const decoded = qdvMonoProfile.decode(image);
      expect(decoded.status).toBe('success');
      expect(decoded.payload).toEqual(qdtpBytes);
    }
  });

  it('detects and decodes 0°, 90°, 180°, and 270° rotated symbols', () => {
    const qdtpBytes = encodeDataFrame(GOLDEN_DATA_INPUT);
    const symbol = qdvMonoProfile.encode(qdtpBytes, {
      cellPixels: 4,
      quietZoneModules: 4,
    });
    const baseImage = qdvMonoProfile.render(symbol);

    for (const deg of [0, 90, 180, 270] as const) {
      const rotated = rotateImageCw(baseImage, deg);
      const decoded = qdvMonoProfile.decode(rotated);
      expect(decoded.status).toBe('success');
      expect(decoded.orientationDegrees).toBe(deg);
      expect(decoded.payload).toEqual(qdtpBytes);

      const parsed = parseFrame(decoded.payload!);
      expect(parsed.ok).toBe(true);
      if (parsed.ok && parsed.frame.frameType === FrameType.DATA) {
        expect(parsed.frame.body.chunkPayload).toEqual(GOLDEN_DATA_INPUT.chunkPayload);
      }
    }
  });

  it('returns typed failure statuses for blank, invalid geometry, and corrupted header', () => {
    const blank = new Uint8ClampedArray(120 * 120 * 4).fill(255);
    expect(qdvMonoProfile.decode({ width: 120, height: 120, data: blank }).status).toBe(
      'not-found',
    );

    // Non-square dark bar -> geometry-error
    const rect = new Uint8ClampedArray(200 * 100 * 4).fill(255);
    for (let y = 10; y < 90; y++) {
      for (let x = 10; x < 180; x++) {
        const i = (y * 200 + x) * 4;
        rect[i] = 0;
        rect[i + 1] = 0;
        rect[i + 2] = 0;
      }
    }
    expect(qdvMonoProfile.decode({ width: 200, height: 100, data: rect }).status).toBe(
      'geometry-error',
    );

    // Corrupt optical header cell -> header-error
    const symbol = qdvMonoProfile.encode(encodeDataFrame(GOLDEN_DATA_INPUT), {
      cellPixels: 4,
      quietZoneModules: 4,
    });
    const firstHeaderCoord = MONO_V1_GEOMETRY.headerCoords[0]!;
    const idx = firstHeaderCoord.row * MONO_V1_GEOMETRY.size + firstHeaderCoord.col;
    symbol.modules[idx] = symbol.modules[idx] === 1 ? 0 : 1;
    const corruptedImage = qdvMonoProfile.render(symbol);
    expect(qdvMonoProfile.decode(corruptedImage).status).toBe('header-error');
  });

  it('rejects oversized payloads above Mono v1 capacity', () => {
    const oversized = new Uint8Array(MONO_V1_GEOMETRY.maxPayloadBytes + 1).fill(0x42);
    expect(() => qdvMonoProfile.encode(oversized)).toThrow();
  });
});
