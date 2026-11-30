import {
  computeBenchmarkMetrics,
  type BenchmarkRunRecord,
} from '../metrics/benchmarkMetrics';

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRunsToJson(runs: readonly BenchmarkRunRecord[]): string {
  const payload = runs.map((run) => ({
    ...run,
    computedMetrics: computeBenchmarkMetrics(run.observations),
  }));
  return JSON.stringify(payload, null, 2);
}

export function exportRunsToCsv(runs: readonly BenchmarkRunRecord[]): string {
  const header = [
    'runId',
    'experimentId',
    'createdAt',
    'profileId',
    'cellPixels',
    'attemptIndex',
    'payloadBytes',
    'encodeDurationMs',
    'decodeDurationMs',
    'status',
    'byteExactMatch',
    'erasureCount',
  ].join(',');

  const rows: string[] = [header];
  for (const run of runs) {
    for (const obs of run.observations) {
      rows.push(
        [
          escapeCsvCell(run.id),
          escapeCsvCell(run.experimentId),
          escapeCsvCell(run.createdAt),
          escapeCsvCell(obs.profileId),
          escapeCsvCell(run.cellPixels),
          escapeCsvCell(obs.attemptIndex),
          escapeCsvCell(obs.payloadBytes),
          escapeCsvCell(obs.encodeDurationMs.toFixed(3)),
          escapeCsvCell(obs.decodeDurationMs.toFixed(3)),
          escapeCsvCell(obs.status),
          escapeCsvCell(obs.byteExactMatch),
          escapeCsvCell(obs.erasureCount),
        ].join(','),
      );
    }
  }
  return rows.join('\n');
}
