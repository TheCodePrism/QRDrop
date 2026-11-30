import { describe, expect, it } from 'vitest';
import {
  encodeDataFrame,
  encodeEndFrame,
  encodeManifestFrame,
  parseFrame,
} from '../../src/core/protocol';
import { qdvColor4Profile } from '../../src/core/profiles/qd-vision';
import type { PixelImageData } from '../../src/core/profiles/types';
import {
  DEFAULT_COLOR4_PALETTE,
  paletteToRgbArray,
  type Color4State,
} from '../../src/core/vision/calibration/colorPalette';
import {
  calibrateFromReferenceSamples,
  classifyColorCell,
} from '../../src/core/vision/calibration/colorCalibration';
import type { ColorSpace } from '../../src/core/vision/calibration/colorSpaces';
import {
  evaluateConfusionMatrix,
  type LabeledColorSample,
} from '../../src/core/vision/calibration/confusionMatrix';
import { COLOR4_V1_GEOMETRY } from '../../src/core/vision/geometry/color4Geometry';
import { decodeQdvColor4 } from '../../src/core/vision/decoder/color4Decoder';
import {
  GOLDEN_DATA_INPUT,
  GOLDEN_END_INPUT,
  GOLDEN_MANIFEST_INPUT,
} from '../fixtures/qdtp-v1-fixtures';

function convertImageToNoisyGrayscale(image: PixelImageData): PixelImageData {
  const out = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const p = (y * image.width + x) * 4;
      const gray = Math.round(
        image.data[p]! * 0.299 + image.data[p + 1]! * 0.587 + image.data[p + 2]! * 0.114,
      );
      // Add deterministic spatial luma perturbation to interior data cells
      const noise = ((x * 17 + y * 31) % 60) - 30;
      const clamped = Math.max(0, Math.min(255, gray === 0 || gray === 255 ? gray : gray + noise));
      out[p] = clamped;
      out[p + 1] = clamped;
      out[p + 2] = clamped;
      out[p + 3] = 255;
    }
  }
  return { width: image.width, height: image.height, data: out };
}

describe('QD-Vision Color4 classifiers and confusion matrix', () => {
  const spaces: readonly ColorSpace[] = ['rgb', 'hsv', 'lab'];

  it.each(spaces)('classifies clean palette samples in %s space with 100% accuracy', (space) => {
    const paletteRgb = paletteToRgbArray(DEFAULT_COLOR4_PALETTE);
    const calibration = calibrateFromReferenceSamples(
      [[paletteRgb[0]], [paletteRgb[1]], [paletteRgb[2]], [paletteRgb[3]]],
      space,
    );
    expect(calibration.confidence).toBeGreaterThan(0);

    const samples: LabeledColorSample[] = [];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 5; k++) {
        samples.push({ expected: s as Color4State, rgb: paletteRgb[s as Color4State] });
      }
    }

    const report = evaluateConfusionMatrix(samples, calibration, 0.25);
    expect(report.erasureCount).toBe(0);
    expect(report.accuracyAmongClassified).toBe(1);
    for (const cls of report.perClass) {
      expect(cls.precision).toBe(1);
      expect(cls.recall).toBe(1);
    }
  });

  it('marks ambiguous mid-point colors as erasures when confidence is below threshold', () => {
    const paletteRgb = paletteToRgbArray(DEFAULT_COLOR4_PALETTE);
    const calibration = calibrateFromReferenceSamples(
      [[paletteRgb[0]], [paletteRgb[1]], [paletteRgb[2]], [paletteRgb[3]]],
      'rgb',
    );

    // Midpoint between blue (state 1) and green (state 2)
    const midpoint = {
      r: Math.round((paletteRgb[1].r + paletteRgb[2].r) / 2),
      g: Math.round((paletteRgb[1].g + paletteRgb[2].g) / 2),
      b: Math.round((paletteRgb[1].b + paletteRgb[2].b) / 2),
    };

    const result = classifyColorCell(midpoint, calibration, 0.4);
    expect(result.isErasure).toBe(true);
    expect(result.state).toBeNull();
  });
});

describe('QD-Vision Color4 encode/render/decode', () => {
  it('excludes function, header, and reference cells from data capacity', () => {
    expect(COLOR4_V1_GEOMETRY.referenceCellCount).toBe(16);
    expect(COLOR4_V1_GEOMETRY.maxPayloadBytes).toBe(
      Math.floor((COLOR4_V1_GEOMETRY.dataCells * 2) / 8) - 2,
    );
  });

  it('round-trips MANIFEST, DATA, and END QDTP frames across rgb, hsv, and lab', () => {
    const frames = [
      encodeManifestFrame(GOLDEN_MANIFEST_INPUT),
      encodeDataFrame(GOLDEN_DATA_INPUT),
      encodeEndFrame(GOLDEN_END_INPUT),
    ];

    for (const qdtpBytes of frames) {
      const symbol = qdvColor4Profile.encode(qdtpBytes, {
        cellPixels: 4,
        quietZoneModules: 4,
      });
      const image = qdvColor4Profile.render(symbol);

      for (const colorSpace of ['rgb', 'hsv', 'lab'] as const) {
        const decoded = decodeQdvColor4(image, { colorSpace });
        expect(decoded.status).toBe('success');
        expect(decoded.erasureCount).toBe(0);
        expect(decoded.payload).toEqual(qdtpBytes);

        const parsed = parseFrame(decoded.payload!);
        expect(parsed.ok).toBe(true);
      }
    }
  });

  it('rejects grayscale-degraded Color4 symbols with calibration-error and erasures', () => {
    const qdtpBytes = encodeDataFrame(GOLDEN_DATA_INPUT);
    const symbol = qdvColor4Profile.encode(qdtpBytes, {
      cellPixels: 4,
      quietZoneModules: 4,
    });
    const colorImage = qdvColor4Profile.render(symbol);
    const grayImage = convertImageToNoisyGrayscale(colorImage);

    const decoded = decodeQdvColor4(grayImage, {
      colorSpace: 'lab',
      minConfidenceMargin: 0.4,
    });
    expect(decoded.status).toBe('calibration-error');
    expect(decoded.erasureCount).toBeGreaterThan(0);
  });
});
