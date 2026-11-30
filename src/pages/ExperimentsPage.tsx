import { useEffect, useState } from 'react';
import {
  computeBenchmarkMetrics,
  type BenchmarkRunRecord,
} from '../research/metrics/benchmarkMetrics';
import { exportRunsToCsv, exportRunsToJson } from '../research/export/exportResults';
import { clearBenchmarkRuns, listBenchmarkRuns } from '../platform/storage/labDb';

export function ExperimentsPage() {
  const [runs, setRuns] = useState<BenchmarkRunRecord[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function refreshRuns() {
    try {
      const stored = await listBenchmarkRuns();
      setRuns(stored);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load experiments');
    }
  }

  useEffect(() => {
    let active = true;
    void listBenchmarkRuns()
      .then((stored) => {
        if (active) {
          setRuns(stored);
          setErrorMessage(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Failed to load experiments');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleClear() {
    await clearBenchmarkRuns();
    await refreshRuns();
  }

  function downloadFile(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="experiments-heading">
        <h2 id="experiments-heading">Recorded Experiment Runs</h2>
        <p className="muted">
          Raw observations persisted locally in IndexedDB. Derived metrics are recomputed directly
          from immutable raw samples.
        </p>

        <div className="actions-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              void refreshRuns();
            }}
          >
            Refresh
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={runs.length === 0}
            onClick={() =>
              downloadFile('qd-vision-runs.json', exportRunsToJson(runs), 'application/json')
            }
          >
            Export All JSON
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={runs.length === 0}
            onClick={() =>
              downloadFile('qd-vision-runs.csv', exportRunsToCsv(runs), 'text/csv')
            }
          >
            Export All CSV
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={runs.length === 0}
            onClick={() => {
              void handleClear();
            }}
          >
            Clear Saved Runs
          </button>
        </div>

        {errorMessage && (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        )}
      </section>

      <section className="panel" aria-labelledby="runs-list-heading">
        <h3 id="runs-list-heading">Saved Runs ({runs.length})</h3>
        {runs.length === 0 ? (
          <p className="muted">No experiment runs saved yet. Run EXP-001 in Benchmark.</p>
        ) : (
          <div className="grid-cards">
            {runs.map((run) => {
              const metrics = computeBenchmarkMetrics(run.observations);
              return (
                <article key={run.id} className="card">
                  <h4 className="card-title">
                    {run.experimentId} · {run.profileId}
                  </h4>
                  <div className="muted">
                    {new Date(run.createdAt).toLocaleString()} &middot; {run.sampleCount} samples
                  </div>
                  <div className="muted">
                    Success: {(metrics.firstPassSuccessRate * 100).toFixed(1)}% &middot; Decode
                    median: {metrics.medianDecodeMs.toFixed(2)} ms
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
