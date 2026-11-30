import type { Color4State, RgbColor } from './colorPalette';
import {
  channelDistance,
  convertRgbToColorSpace,
  type ChannelTriple,
  type ColorSpace,
} from './colorSpaces';

export interface ColorCalibrationCenter {
  readonly label: Color4State;
  readonly channels: ChannelTriple;
}

export interface ColorCalibration {
  readonly centers: readonly [
    ColorCalibrationCenter,
    ColorCalibrationCenter,
    ColorCalibrationCenter,
    ColorCalibrationCenter,
  ];
  readonly colorSpace: ColorSpace;
  readonly confidence: number;
  readonly sampledAt: number;
}

export type CellClassificationResult =
  | {
      readonly isErasure: false;
      readonly state: Color4State;
      readonly confidence: number;
      readonly distances: readonly [number, number, number, number];
    }
  | {
      readonly isErasure: true;
      readonly state: null;
      readonly confidence: number;
      readonly distances: readonly [number, number, number, number];
    };

export const DEFAULT_ERASURE_CONFIDENCE_THRESHOLD = 0.25;

function averageChannels(triples: readonly ChannelTriple[]): ChannelTriple {
  if (triples.length === 0) {
    throw new Error('Cannot calibrate class center from 0 samples');
  }
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (const t of triples) {
    s0 += t[0];
    s1 += t[1];
    s2 += t[2];
  }
  const n = triples.length;
  return [s0 / n, s1 / n, s2 / n];
}

export function calibrateFromReferenceSamples(
  samplesByClass: readonly [
    readonly RgbColor[],
    readonly RgbColor[],
    readonly RgbColor[],
    readonly RgbColor[],
  ],
  colorSpace: ColorSpace = 'rgb',
): ColorCalibration {
  const labels: readonly Color4State[] = [0, 1, 2, 3];
  const centers = labels.map((label) => {
    const converted = samplesByClass[label].map((rgb) =>
      convertRgbToColorSpace(rgb, colorSpace),
    );
    return {
      label,
      channels: averageChannels(converted),
    };
  }) as unknown as readonly [
    ColorCalibrationCenter,
    ColorCalibrationCenter,
    ColorCalibrationCenter,
    ColorCalibrationCenter,
  ];

  // Estimate calibration quality from minimum pairwise center separation
  let minPairDist = Infinity;
  let maxPairDist = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const d = channelDistance(centers[i]!.channels, centers[j]!.channels, colorSpace);
      if (d < minPairDist) minPairDist = d;
      if (d > maxPairDist) maxPairDist = d;
    }
  }

  const confidence =
    maxPairDist === 0 ? 0 : Math.max(0, Math.min(1, minPairDist / maxPairDist));

  return {
    centers,
    colorSpace,
    confidence,
    sampledAt: Date.now(),
  };
}

export function classifyColorCell(
  rgb: RgbColor,
  calibration: ColorCalibration,
  minConfidenceMargin: number = DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
): CellClassificationResult {
  const sample = convertRgbToColorSpace(rgb, calibration.colorSpace);
  const distances = [
    channelDistance(sample, calibration.centers[0].channels, calibration.colorSpace),
    channelDistance(sample, calibration.centers[1].channels, calibration.colorSpace),
    channelDistance(sample, calibration.centers[2].channels, calibration.colorSpace),
    channelDistance(sample, calibration.centers[3].channels, calibration.colorSpace),
  ] as const;

  let bestIdx: Color4State = 0;
  let bestDist = distances[0];
  let secondDist = Infinity;

  for (let i = 1; i < 4; i++) {
    const d = distances[i]!;
    if (d < bestDist) {
      secondDist = bestDist;
      bestDist = d;
      bestIdx = i as Color4State;
    } else if (d < secondDist) {
      secondDist = d;
    }
  }

  let confidence: number;
  if (secondDist === 0 && bestDist === 0) {
    confidence = 0;
  } else if (secondDist === 0) {
    confidence = 0;
  } else {
    confidence = Math.max(0, Math.min(1, 1 - bestDist / secondDist));
  }

  if (confidence < minConfidenceMargin) {
    return {
      isErasure: true,
      state: null,
      confidence,
      distances,
    };
  }

  return {
    isErasure: false,
    state: bestIdx,
    confidence,
    distances,
  };
}
