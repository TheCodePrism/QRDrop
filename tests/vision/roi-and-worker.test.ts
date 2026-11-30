import { describe, expect, it } from 'vitest';
import { encodeDataFrame, parseFrame } from '../../src/core/protocol';
import { qrNativeProfile } from '../../src/core/profiles/qr-native';
import { qdvMonoProfile } from '../../src/core/profiles/qd-vision';
import { cropCenterSquareRoi } from '../../src/core/vision/geometry/roiCrop';
import { executeDecodeRequest } from '../../src/workers/decodeDispatch';
import { GOLDEN_DATA_INPUT } from '../fixtures/qdtp-v1-fixtures';

describe('ROI cropping and worker decode dispatch', () => {
  it('extracts centered square ROI with exact dimensions and pixel values', () => {
    const width = 100;
    const height = 80;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    // Paint center pixel (50, 40) red
    const centerIdx = (40 * width + 50) * 4;
    data[centerIdx] = 200;
    data[centerIdx + 1] = 10;
    data[centerIdx + 2] = 20;

    const roi = cropCenterSquareRoi({ width, height, data }, 0.5);
    expect(roi.image.width).toBe(40); // floor(80 * 0.5)
    expect(roi.image.height).toBe(40);
    expect(roi.offsetX).toBe(30);
    expect(roi.offsetY).toBe(20);

    const localIdx = ((40 - roi.offsetY) * 40 + (50 - roi.offsetX)) * 4;
    expect(roi.image.data[localIdx]).toBe(200);
    expect(roi.image.data[localIdx + 1]).toBe(10);
    expect(roi.image.data[localIdx + 2]).toBe(20);
  });

  it('rejects invalid ROI ratios', () => {
    const img = { width: 10, height: 10, data: new Uint8ClampedArray(400) };
    expect(() => cropCenterSquareRoi(img, 0)).toThrow();
    expect(() => cropCenterSquareRoi(img, 1.5)).toThrow();
  });

  it('executes worker decode dispatch with ROI cropping for QR Native and QD-Vision Mono', () => {
    const qdtpBytes = encodeDataFrame(GOLDEN_DATA_INPUT);

    for (const profile of [qrNativeProfile, qdvMonoProfile]) {
      const symbol = profile.encode(qdtpBytes, {
        cellPixels: 4,
        quietZoneModules: 4,
      });
      const rendered = profile.render(symbol);
      const buffer = new Uint8ClampedArray(rendered.data).buffer;

      const response = executeDecodeRequest({
        version: 1,
        requestId: 1,
        profileId: profile.id,
        width: rendered.width,
        height: rendered.height,
        roiRatio: 1,
        buffer,
      });

      expect(response.result.status).toBe('success');
      expect(response.result.payload).toEqual(qdtpBytes);
      expect(parseFrame(response.result.payload!).ok).toBe(true);
    }
  });
});
