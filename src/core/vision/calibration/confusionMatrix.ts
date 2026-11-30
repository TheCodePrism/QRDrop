import type { Color4State, RgbColor } from './colorPalette';
import {
  DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
  classifyColorCell,
  type ColorCalibration,
} from './colorCalibration';

export interface LabeledColorSample {
  readonly expected: Color4State;
  readonly rgb: RgbColor;
}

export interface ClassMetrics {
  readonly label: Color4State;
  readonly total: number;
  readonly predicted: number;
  readonly correct: number;
  readonly precision: number;
  readonly recall: number;
}

export interface ConfusionMatrixReport {
  /** matrix[expected][predicted] = count */
  readonly matrix: [
    [number, number, number, number],
    [number, number, number, number],
    [number, number, number, number],
    [number, number, number, number],
  ];
  readonly totalSamples: number;
  readonly classifiedCount: number;
  readonly erasureCount: number;
  readonly erasureRate: number;
  readonly accuracyAmongClassified: number;
  readonly perClass: readonly [ClassMetrics, ClassMetrics, ClassMetrics, ClassMetrics];
}

export function evaluateConfusionMatrix(
  samples: readonly LabeledColorSample[],
  calibration: ColorCalibration,
  minConfidenceMargin: number = DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
): ConfusionMatrixReport {
  const matrix: [
    [number, number, number, number],
    [number, number, number, number],
    [number, number, number, number],
    [number, number, number, number],
  ] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];

  let erasureCount = 0;
  let classifiedCount = 0;
  let totalCorrect = 0;
  const expectedCounts = [0, 0, 0, 0];
  const predictedCounts = [0, 0, 0, 0];

  for (const sample of samples) {
    expectedCounts[sample.expected] = expectedCounts[sample.expected]! + 1;
    const result = classifyColorCell(sample.rgb, calibration, minConfidenceMargin);
    if (result.isErasure) {
      erasureCount++;
      continue;
    }

    classifiedCount++;
    predictedCounts[result.state] = predictedCounts[result.state]! + 1;
    matrix[sample.expected][result.state] = matrix[sample.expected][result.state]! + 1;
    if (result.state === sample.expected) {
      totalCorrect++;
    }
  }

  const perClass = ([0, 1, 2, 3] as const).map((label) => {
    const correct = matrix[label][label];
    const total = expectedCounts[label]!;
    const predicted = predictedCounts[label]!;
    return {
      label,
      total,
      predicted,
      correct,
      precision: predicted === 0 ? 0 : correct / predicted,
      recall: total === 0 ? 0 : correct / total,
    };
  }) as unknown as readonly [ClassMetrics, ClassMetrics, ClassMetrics, ClassMetrics];

  return {
    matrix,
    totalSamples: samples.length,
    classifiedCount,
    erasureCount,
    erasureRate: samples.length === 0 ? 0 : erasureCount / samples.length,
    accuracyAmongClassified: classifiedCount === 0 ? 0 : totalCorrect / classifiedCount,
    perClass,
  };
}
