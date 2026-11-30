import type { BenchmarkRunRecord } from '../../research/metrics/benchmarkMetrics';

const DB_NAME = 'qd-vision-lab-db';
const DB_VERSION = 1;
const STORE_BENCHMARKS = 'benchmarks';

export interface LabStorageError {
  readonly code: 'QUOTA_EXCEEDED' | 'STORAGE_ERROR';
  readonly message: string;
}

const memoryBenchmarks = new Map<string, BenchmarkRunRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openLabDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BENCHMARKS)) {
        db.createObjectStore(STORE_BENCHMARKS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveBenchmarkRun(run: BenchmarkRunRecord): Promise<void> {
  if (!hasIndexedDb()) {
    memoryBenchmarks.set(run.id, run);
    return;
  }

  const db = await openLabDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BENCHMARKS, 'readwrite');
      tx.objectStore(STORE_BENCHMARKS).put(run);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const err = tx.error;
        if (err?.name === 'QuotaExceededError') {
          reject(new Error('Browser storage quota exceeded while saving benchmark run'));
        } else {
          reject(err ?? new Error('Failed to save benchmark run'));
        }
      };
    });
  } finally {
    db.close();
  }
}

export async function listBenchmarkRuns(): Promise<BenchmarkRunRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryBenchmarks.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  const db = await openLabDb();
  try {
    return await new Promise<BenchmarkRunRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_BENCHMARKS, 'readonly');
      const req = tx.objectStore(STORE_BENCHMARKS).getAll();
      req.onsuccess = () => {
        const items = (req.result as BenchmarkRunRecord[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read benchmark runs'));
    });
  } finally {
    db.close();
  }
}

export async function clearBenchmarkRuns(): Promise<void> {
  if (!hasIndexedDb()) {
    memoryBenchmarks.clear();
    return;
  }

  const db = await openLabDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BENCHMARKS, 'readwrite');
      tx.objectStore(STORE_BENCHMARKS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear benchmark runs'));
    });
  } finally {
    db.close();
  }
}
