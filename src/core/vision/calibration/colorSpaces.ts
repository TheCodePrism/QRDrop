import type { RgbColor } from './colorPalette';

export type ColorSpace = 'rgb' | 'hsv' | 'lab';
export type ChannelTriple = readonly [number, number, number];

export function rgbToNormalizedTriple(rgb: RgbColor): ChannelTriple {
  return [rgb.r / 255, rgb.g / 255, rgb.b / 255];
}

export function rgbToHsv(rgb: RgbColor): ChannelTriple {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === r) {
      h = ((g - b) / delta) % 6;
    } else if (max === g) {
      h = (b - r) / delta + 2;
    } else {
      h = (r - g) / delta + 4;
    }
    h /= 6;
    if (h < 0) h += 1;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return [h, s, v];
}

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function labPivot(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
}

/**
 * Converts sRGB to CIE L*a*b* (D65 illuminant).
 * L* in [0..100], a* and b* roughly in [-128..127].
 */
export function rgbToLab(rgb: RgbColor): ChannelTriple {
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);

  // sRGB -> XYZ (D65)
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.072175) / 1.0;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;

  const fx = labPivot(x);
  const fy = labPivot(y);
  const fz = labPivot(z);

  const l = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bStar = 200 * (fy - fz);
  return [l, a, bStar];
}

export function convertRgbToColorSpace(rgb: RgbColor, space: ColorSpace): ChannelTriple {
  switch (space) {
    case 'rgb':
      return rgbToNormalizedTriple(rgb);
    case 'hsv':
      return rgbToHsv(rgb);
    case 'lab':
      return rgbToLab(rgb);
  }
}

export function channelDistance(a: ChannelTriple, b: ChannelTriple, space: ColorSpace): number {
  if (space === 'hsv') {
    // Circular hue distance weighted with saturation/value
    const rawHueDiff = Math.abs(a[0] - b[0]);
    const hueDiff = Math.min(rawHueDiff, 1 - rawHueDiff) * 2;
    const satDiff = a[1] - b[1];
    const valDiff = a[2] - b[2];
    return Math.sqrt(hueDiff * hueDiff + satDiff * satDiff + valDiff * valDiff);
  }

  const d0 = a[0] - b[0];
  const d1 = a[1] - b[1];
  const d2 = a[2] - b[2];
  return Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2);
}
