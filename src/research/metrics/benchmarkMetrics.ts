import type { VisionDecodeStatus, VisionProfileId } from '../../core/profiles/types';

export interface RawFrameObservation {
  readonly attemptIndex: number;
  readonly profileId: VisionProfileId;
  readonly payloadBytes: number;
  readonly encodeDurationMs: number;
  readonly decodeDurationMs: number;
  readonly status: VisionDecodeStatus;
  readonly byteExactMatch: boolean;
  readonly erasureCount: number;
}

export interface BenchmarkRunRecord {
  readonly id: string;
  readonly experimentId: string;
  readonly createdAt: number;
  readonly userAgent: string;
  readonly profileId: VisionProfileId;
  readonly payloadBytes: number;
  readonly sampleCount: number;
  readonly cellPixels: number;
  readonly observations: readonly RawFrameObservation[];
}

export interface ComputedBenchmarkMetrics {
  readonly sampleCount: number;
  readonly successCount: number;
  readonly firstPassSuccessRate: number;
  readonly falseDecodeCount: number;
  readonly medianEncodeMs: number;
  readonly p95EncodeMs: number;
  readonly medianDecodeMs: number;
  readonly p95DecodeMs: number;
  readonly meanErasureCount: number;
  readonly usefulPayloadDensityBytes: number;
}

export function percentile(sortedValues: readonly number[], p: number): number {
  if (sortedValues.length === 0) {
    return 0;
  }
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return sortedValues[idx]!;
}

export function computeBenchmarkMetrics(
  observations: readonly RawFrameObservation[],
): ComputedBenchmarkMetrics {
  const sampleCount = observations.length;
  if (sampleCount === 0) {
    return {
      sampleCount: 0,
      successCount: 0,
      firstPassSuccessRate: 0,
      falseDecodeCount: 0,
      medianEncodeMs: 0,
      p95EncodeMs: 0,
      medianDecodeMs: 0,
      p95DecodeMs: 0,
      meanErasureCount: 0,
      usefulPayloadDensityBytes: 0,
    };
  }

  let successCount = 0;
  let falseDecodeCount = 0;
  let erasureSum = 0;
  let verifiedBytes = 0;
  const encodeTimes: number[] = [];
  const decodeTimes: number[] = [];

  for (const obs of observations) {
    encodeTimes.push(obs.encodeDurationMs);
    decodeTimes.push(obs.decodeDurationMs);
    erasureSum += obs.erasureCount;

    if (obs.status === 'success') {
      if (obs.byteExactMatch) {
        successCount++;
        verifiedBytes = obs.payloadBytes;
      } else {
        falseDecodeCount++;
      }
    }
  }

  encodeTimes.sort((a, b) => a - b);
  decodeTimes.sort((a, b) => a - b);

  return {
    sampleCount,
    successCount,
    firstPassSuccessRate: successCount / sampleCount,
    falseDecodeCount,
    medianEncodeMs: percentile(encodeTimes, 50),
    p95EncodeMs: percentile(encodeTimes, 95),
    medianDecodeMs: percentile(decodeTimes, 50),
    p95DecodeMs: percentile(decodeTimes, 95),
    meanErasureCount: erasureSum / sampleCount,
    usefulPayloadDensityBytes: successCount > 0 ? verifiedBytes : 0,
  };
}
