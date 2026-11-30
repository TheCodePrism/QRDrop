import { useState } from 'react';
import type { VisionProfileId } from '../core/profiles/types';
import {
  computeBenchmarkMetrics,
  type BenchmarkRunRecord,
} from '../research/metrics/benchmarkMetrics';
import { runSoftwareBenchmark } from '../research/runner/benchmarkRunner';
import { exportRunsToCsv, exportRunsToJson } from '../research/export/exportResults';
import { saveBenchmarkRun } from '../platform/storage/labDb';

const BENCHMARK_PROFILES: readonly VisionProfileId[] = ['qr-native', 'qdv-mono', 'qdv-color4'];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function BenchmarkPage() {
  const [payloadBytes, setPayloadBytes] = useState<number>(64);
  const [sampleCount, setSampleCount] = useState<number>(10);
  const [cellPixels, setCellPixels] = useState<number>(4);
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleRunComparison() {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const nextRuns: BenchmarkRunRecord[] = [];
      for (const profileId of BENCHMARK_PROFILES) {
        const run = runSoftwareBenchmark({
          experimentId: 'EXP-001',
          profileId,
          payloadBytes,
          sampleCount,
          cellPixels,
        });
        await saveBenchmarkRun(run);
        nextRuns.push(run);
      }
      setRuns(nextRuns);
      setStatusMessage(
        `Completed EXP-001 software comparison (${sampleCount} samples/profile) and saved to IndexedDB.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Benchmark failed');
    }
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="benchmark-heading">
        <h2 id="benchmark-heading">Research Benchmark Workbench (EXP-001)</h2>
        <p className="muted">
          Runs reproducible software encode → render → decode comparisons across QR Native,
          QD-Vision Mono, and QD-Vision Color4 with identical QDTP payload bytes. Software round
          trips do not prove physical camera reliability.
        </p>

        <div className="form-grid" style={{ marginBottom: '0.75rem' }}>
          <label className="field">
            <span>QDTP Chunk Payload (bytes)</span>
            <input
              type="number"
              min={8}
              max={120}
              value={payloadBytes}
              onChange={(e) => setPayloadBytes(Math.max(8, Math.min(120, Number(e.target.value) || 64)))}
            />
          </label>

          <label className="field">
            <span>Samples per Profile</span>
            <input
              type="number"
              min={1}
              max={50}
              value={sampleCount}
              onChange={(e) => setSampleCount(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
            />
          </label>

          <label className="field">
            <span>Module Size (px)</span>
            <input
              type="number"
              min={2}
              max={8}
              value={cellPixels}
              onChange={(e) => setCellPixels(Math.max(2, Math.min(8, Number(e.target.value) || 4)))}
            />
          </label>
        </div>

        <div className="actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              void handleRunComparison();
            }}
          >
            Run EXP-001 Software Benchmark
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={runs.length === 0}
            onClick={() =>
              triggerDownload('exp-001-benchmark.json', exportRunsToJson(runs), 'application/json')
            }
          >
            Export JSON
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={runs.length === 0}
            onClick={() =>
              triggerDownload('exp-001-benchmark.csv', exportRunsToCsv(runs), 'text/csv')
            }
          >
            Export CSV
          </button>
        </div>

        {statusMessage && (
          <p className="muted" role="status" style={{ marginTop: '0.75rem' }}>
            {statusMessage}
          </p>
        )}
        {errorMessage && (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        )}
      </section>

      {runs.length > 0 && (
        <section className="panel" aria-labelledby="benchmark-results-heading">
          <h3 id="benchmark-results-heading">Comparison Results (Software Only)</h3>
          <div className="grid-cards">
            {runs.map((run) => {
              const metrics = computeBenchmarkMetrics(run.observations);
              return (
                <article key={run.id} className="card">
                  <h4 className="card-title">{run.profileId}</h4>
                  <div className="muted">
                    <strong>First-pass success:</strong>{' '}
                    {(metrics.firstPassSuccessRate * 100).toFixed(1)}% ({metrics.successCount}/
                    {metrics.sampleCount})
                  </div>
                  <div className="muted">
                    <strong>False decodes:</strong> {metrics.falseDecodeCount}
                  </div>
                  <div className="muted">
                    <strong>Encode median / p95:</strong> {metrics.medianEncodeMs.toFixed(2)} /{' '}
                    {metrics.p95EncodeMs.toFixed(2)} ms
                  </div>
                  <div className="muted">
                    <strong>Decode median / p95:</strong> {metrics.medianDecodeMs.toFixed(2)} /{' '}
                    {metrics.p95DecodeMs.toFixed(2)} ms
                  </div>
                  <div className="muted">
                    <strong>QDTP frame size:</strong> {metrics.usefulPayloadDensityBytes} B
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
