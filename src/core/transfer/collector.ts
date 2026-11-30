import {
  FrameType,
  sanitizeFileName,
  type DecodedQdtpFrame,
} from '../protocol';
import { bytesToHex } from './chunker';

export interface StoredTransferRecord {
  readonly transferId: string;
  readonly status: 'receiving' | 'verifying' | 'completed' | 'failed';
  readonly fileName: string;
  readonly mimeType: string;
  readonly originalSize: number;
  readonly chunkSize: number;
  readonly totalChunks: number;
  readonly fileDigestHex: string;
  readonly carrierProfile: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface StoredChunkRecord {
  readonly key: string;
  readonly transferId: string;
  readonly chunkIndex: number;
  readonly bytes: Uint8Array;
  readonly crc32: number;
  readonly receivedAt: number;
}

export interface ChunkStore {
  putTransfer(record: StoredTransferRecord): Promise<void>;
  getTransfer(transferId: string): Promise<StoredTransferRecord | null>;
  putChunk(record: StoredChunkRecord): Promise<void>;
  getChunk(transferId: string, chunkIndex: number): Promise<StoredChunkRecord | null>;
  listChunks(transferId: string): Promise<StoredChunkRecord[]>;
  deleteTransfer(transferId: string): Promise<void>;
}

export type CollectFrameOutcome =
  | {
      readonly kind: 'manifest-accepted';
      readonly transferId: string;
      readonly isNew: boolean;
    }
  | {
      readonly kind: 'chunk-accepted' | 'chunk-duplicate';
      readonly transferId: string;
      readonly chunkIndex: number;
      readonly receivedCount: number;
      readonly totalChunks: number;
      readonly isComplete: boolean;
    }
  | {
      readonly kind: 'chunk-conflict' | 'chunk-rejected' | 'ignored-no-manifest';
      readonly transferId: string;
      readonly reason: string;
    }
  | {
      readonly kind: 'end-observed';
      readonly transferId: string;
    };

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function expectedChunkSizeForIndex(
  originalSize: number,
  chunkSize: number,
  totalChunks: number,
  chunkIndex: number,
): number {
  if (chunkIndex < 0 || chunkIndex >= totalChunks) {
    return -1;
  }
  if (chunkIndex < totalChunks - 1) {
    return chunkSize;
  }
  const remainder = originalSize % chunkSize;
  return remainder === 0 ? chunkSize : remainder;
}

export async function collectDecodedFrame(
  frame: DecodedQdtpFrame,
  store: ChunkStore,
): Promise<CollectFrameOutcome> {
  const transferId = frame.header.transferId.toString(16).padStart(16, '0');

  if (frame.frameType === FrameType.MANIFEST) {
    const existing = await store.getTransfer(transferId);
    const now = Date.now();
    if (existing) {
      return { kind: 'manifest-accepted', transferId, isNew: false };
    }
    const record: StoredTransferRecord = {
      transferId,
      status: 'receiving',
      fileName: sanitizeFileName(frame.body.fileName),
      mimeType: frame.body.mimeType || 'application/octet-stream',
      originalSize: Number(frame.body.originalSize),
      chunkSize: frame.body.chunkSize,
      totalChunks: frame.body.totalChunks,
      fileDigestHex: bytesToHex(frame.body.fileDigest),
      carrierProfile: frame.body.carrierProfile,
      createdAt: now,
      updatedAt: now,
    };
    await store.putTransfer(record);
    return { kind: 'manifest-accepted', transferId, isNew: true };
  }

  if (frame.frameType === FrameType.END) {
    return { kind: 'end-observed', transferId };
  }

  // DATA frame
  const transfer = await store.getTransfer(transferId);
  if (!transfer) {
    return {
      kind: 'ignored-no-manifest',
      transferId,
      reason: 'DATA frame received before MANIFEST; waiting for next cycle',
    };
  }

  const { chunkIndex, chunkPayload, chunkCrc32 } = frame.body;
  const expectedLen = expectedChunkSizeForIndex(
    transfer.originalSize,
    transfer.chunkSize,
    transfer.totalChunks,
    chunkIndex,
  );
  if (expectedLen < 0 || chunkPayload.length !== expectedLen) {
    return {
      kind: 'chunk-rejected',
      transferId,
      reason: `Chunk ${chunkIndex} length ${chunkPayload.length} does not match expected ${expectedLen}`,
    };
  }

  const existingChunk = await store.getChunk(transferId, chunkIndex);
  if (existingChunk) {
    if (
      existingChunk.crc32 === chunkCrc32 &&
      bytesEqual(existingChunk.bytes, chunkPayload)
    ) {
      const all = await store.listChunks(transferId);
      return {
        kind: 'chunk-duplicate',
        transferId,
        chunkIndex,
        receivedCount: all.length,
        totalChunks: transfer.totalChunks,
        isComplete: all.length === transfer.totalChunks,
      };
    }

    await store.putTransfer({
      ...transfer,
      status: 'failed',
      updatedAt: Date.now(),
    });
    return {
      kind: 'chunk-conflict',
      transferId,
      reason: `Conflicting content received for chunk ${chunkIndex}`,
    };
  }

  await store.putChunk({
    key: `${transferId}:${chunkIndex}`,
    transferId,
    chunkIndex,
    bytes: chunkPayload.slice(),
    crc32: chunkCrc32,
    receivedAt: Date.now(),
  });

  const all = await store.listChunks(transferId);
  return {
    kind: 'chunk-accepted',
    transferId,
    chunkIndex,
    receivedCount: all.length,
    totalChunks: transfer.totalChunks,
    isComplete: all.length === transfer.totalChunks,
  };
}

export async function getMissingChunkIndices(
  transferId: string,
  store: ChunkStore,
): Promise<number[]> {
  const transfer = await store.getTransfer(transferId);
  if (!transfer) {
    return [];
  }
  const chunks = await store.listChunks(transferId);
  const present = new Set(chunks.map((c) => c.chunkIndex));
  const missing: number[] = [];
  for (let i = 0; i < transfer.totalChunks; i++) {
    if (!present.has(i)) {
      missing.push(i);
    }
  }
  return missing;
}
