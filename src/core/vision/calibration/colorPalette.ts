export type Color4State = 0 | 1 | 2 | 3;

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Color4Palette {
  readonly '00': string;
  readonly '01': string;
  readonly '10': string;
  readonly '11': string;
}

/**
 * EXPERIMENTAL initial 4-state palette (QD-VISION-SPEC.md §6.3).
 * Configurable per experiment; not a universal physical-camera constant.
 */
export const DEFAULT_COLOR4_PALETTE: Color4Palette = {
  '00': '#111827', // dark neutral / black
  '01': '#2563eb', // blue
  '10': '#16a34a', // green
  '11': '#f59e0b', // amber
};

export function parseHexRgb(hex: string): RgbColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

export function paletteToRgbArray(
  palette: Color4Palette = DEFAULT_COLOR4_PALETTE,
): readonly [RgbColor, RgbColor, RgbColor, RgbColor] {
  return [
    parseHexRgb(palette['00']),
    parseHexRgb(palette['01']),
    parseHexRgb(palette['10']),
    parseHexRgb(palette['11']),
  ];
}
