import { describe, expect, it } from 'vitest';
import {
  computeBenchmarkMetrics,
  type RawFrameObservation,
} from '../../src/research/metrics/benchmarkMetrics';
import { runSoftwareBenchmark } from '../../src/research/runner/benchmarkRunner';
import { exportRunsToCsv, exportRunsToJson } from '../../src/research/export/exportResults';

describe('Research benchmark metrics, runner, and export', () => {
  it('computes success rate, false decodes, and latency percentiles from raw observations', () => {
    const observations: RawFrameObservation[] = [
      {
        attemptIndex: 0,
        profileId: 'qdv-mono',
        payloadBytes: 50,
        encodeDurationMs: 1,
        decodeDurationMs: 4,
        status: 'success',
        byteExactMatch: true,
        erasureCount: 0,
      },
      {
        attemptIndex: 1,
        profileId: 'qdv-mono',
        payloadBytes: 50,
        encodeDurationMs: 2,
        decodeDurationMs: 8,
        status: 'success',
        byteExactMatch: false, // false decode
        erasureCount: 0,
      },
      {
        attemptIndex: 2,
        profileId: 'qdv-mono',
        payloadBytes: 50,
        encodeDurationMs: 3,
        decodeDurationMs: 6,
        status: 'not-found',
        byteExactMatch: false,
        erasureCount: 2,
      },
    ];

    const metrics = computeBenchmarkMetrics(observations);
    expect(metrics.sampleCount).toBe(3);
    expect(metrics.successCount).toBe(1);
    expect(metrics.falseDecodeCount).toBe(1);
    expect(metrics.firstPassSuccessRate).toBeCloseTo(1 / 3);
    expect(metrics.medianDecodeMs).toBe(6);
    expect(metrics.p95DecodeMs).toBe(8);
  });

  it('runs EXP-001 software benchmark across profiles and exports CSV/JSON', () => {
    const run = runSoftwareBenchmark({
      experimentId: 'EXP-001',
      profileId: 'qdv-mono',
      payloadBytes: 32,
      sampleCount: 3,
      cellPixels: 4,
    });

    expect(run.observations.length).toBe(3);
    const metrics = computeBenchmarkMetrics(run.observations);
    expect(metrics.firstPassSuccessRate).toBe(1);
    expect(metrics.falseDecodeCount).toBe(0);

    const csv = exportRunsToCsv([run]);
    expect(csv.split('\n').length).toBe(4); // header + 3 rows
    expect(csv).toContain('EXP-001');

    const json = JSON.parse(exportRunsToJson([run])) as Array<{ experimentId: string }>;
    expect(json[0]?.experimentId).toBe('EXP-001');
  });
});
