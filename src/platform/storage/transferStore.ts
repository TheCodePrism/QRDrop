import type {
  ChunkStore,
  StoredChunkRecord,
  StoredTransferRecord,
} from '../../core/transfer/collector';

const DB_NAME = 'qd-vision-transfers-db';
const DB_VERSION = 1;
const STORE_TRANSFERS = 'transfers';
const STORE_CHUNKS = 'chunks';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openTransferDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TRANSFERS)) {
        db.createObjectStore(STORE_TRANSFERS, { keyPath: 'transferId' });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
        chunkStore.createIndex('byTransferId', 'transferId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open transfer IndexedDB'));
  });
}

export class InMemoryChunkStore implements ChunkStore {
  private transfers = new Map<string, StoredTransferRecord>();
  private chunks = new Map<string, StoredChunkRecord>();

  async putTransfer(record: StoredTransferRecord): Promise<void> {
    this.transfers.set(record.transferId, record);
  }

  async getTransfer(transferId: string): Promise<StoredTransferRecord | null> {
    return this.transfers.get(transferId) ?? null;
  }

  async putChunk(record: StoredChunkRecord): Promise<void> {
    this.chunks.set(record.key, record);
  }

  async getChunk(transferId: string, chunkIndex: number): Promise<StoredChunkRecord | null> {
    return this.chunks.get(`${transferId}:${chunkIndex}`) ?? null;
  }

  async listChunks(transferId: string): Promise<StoredChunkRecord[]> {
    const out: StoredChunkRecord[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.transferId === transferId) {
        out.push(chunk);
      }
    }
    return out;
  }

  async deleteTransfer(transferId: string): Promise<void> {
    this.transfers.delete(transferId);
    for (const [key, chunk] of this.chunks.entries()) {
      if (chunk.transferId === transferId) {
        this.chunks.delete(key);
      }
    }
  }
}

export class IndexedDbChunkStore implements ChunkStore {
  private fallback = new InMemoryChunkStore();

  async putTransfer(record: StoredTransferRecord): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.putTransfer(record);
    const db = await openTransferDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_TRANSFERS, 'readwrite');
        tx.objectStore(STORE_TRANSFERS).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to store transfer'));
      });
    } finally {
      db.close();
    }
  }

  async getTransfer(transferId: string): Promise<StoredTransferRecord | null> {
    if (!hasIndexedDb()) return this.fallback.getTransfer(transferId);
    const db = await openTransferDb();
    try {
      return await new Promise<StoredTransferRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_TRANSFERS, 'readonly');
        const req = tx.objectStore(STORE_TRANSFERS).get(transferId);
        req.onsuccess = () => resolve((req.result as StoredTransferRecord | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Failed to read transfer'));
      });
    } finally {
      db.close();
    }
  }

  async putChunk(record: StoredChunkRecord): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.putChunk(record);
    const db = await openTransferDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_CHUNKS, 'readwrite');
        tx.objectStore(STORE_CHUNKS).put({
          ...record,
          bytes: record.bytes.buffer.slice(
            record.bytes.byteOffset,
            record.bytes.byteOffset + record.bytes.byteLength,
          ),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to store chunk'));
      });
    } finally {
      db.close();
    }
  }

  async getChunk(transferId: string, chunkIndex: number): Promise<StoredChunkRecord | null> {
    if (!hasIndexedDb()) return this.fallback.getChunk(transferId, chunkIndex);
    const db = await openTransferDb();
    try {
      return await new Promise<StoredChunkRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_CHUNKS, 'readonly');
        const req = tx.objectStore(STORE_CHUNKS).get(`${transferId}:${chunkIndex}`);
        req.onsuccess = () => {
          const raw = req.result as (Omit<StoredChunkRecord, 'bytes'> & { bytes: ArrayBuffer }) | undefined;
          if (!raw) {
            resolve(null);
            return;
          }
          resolve({ ...raw, bytes: new Uint8Array(raw.bytes) });
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to read chunk'));
      });
    } finally {
      db.close();
    }
  }

  async listChunks(transferId: string): Promise<StoredChunkRecord[]> {
    if (!hasIndexedDb()) return this.fallback.listChunks(transferId);
    const db = await openTransferDb();
    try {
      return await new Promise<StoredChunkRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_CHUNKS, 'readonly');
        const index = tx.objectStore(STORE_CHUNKS).index('byTransferId');
        const req = index.getAll(transferId);
        req.onsuccess = () => {
          const rows = (req.result as Array<Omit<StoredChunkRecord, 'bytes'> & { bytes: ArrayBuffer }>) ?? [];
          resolve(rows.map((r) => ({ ...r, bytes: new Uint8Array(r.bytes) })));
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to list chunks'));
      });
    } finally {
      db.close();
    }
  }

  async deleteTransfer(transferId: string): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.deleteTransfer(transferId);
    const chunks = await this.listChunks(transferId);
    const db = await openTransferDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_TRANSFERS, STORE_CHUNKS], 'readwrite');
        tx.objectStore(STORE_TRANSFERS).delete(transferId);
        const chunkStore = tx.objectStore(STORE_CHUNKS);
        for (const c of chunks) {
          chunkStore.delete(c.key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to delete transfer'));
      });
    } finally {
      db.close();
    }
  }
}
