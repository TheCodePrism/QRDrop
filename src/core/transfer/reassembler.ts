import { bytesToHex, computeSha256 } from './chunker';
import type { ChunkStore } from './collector';

export type VerifyAssembleResult =
  | {
      readonly ok: true;
      readonly transferId: string;
      readonly fileName: string;
      readonly mimeType: string;
      readonly bytes: Uint8Array;
      readonly sha256Hex: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'not-found' | 'incomplete' | 'digest-mismatch' | 'corrupted-chunks';
      readonly message: string;
      readonly missingChunks?: readonly number[];
    };

export async function verifyAndAssembleTransfer(
  transferId: string,
  store: ChunkStore,
): Promise<VerifyAssembleResult> {
  const transfer = await store.getTransfer(transferId);
  if (!transfer) {
    return {
      ok: false,
      reason: 'not-found',
      message: `Transfer ${transferId} not found`,
    };
  }

  const chunks = await store.listChunks(transferId);
  const byIndex = new Map<number, Uint8Array>();
  for (const chunk of chunks) {
    byIndex.set(chunk.chunkIndex, chunk.bytes);
  }

  const missing: number[] = [];
  for (let i = 0; i < transfer.totalChunks; i++) {
    if (!byIndex.has(i)) {
      missing.push(i);
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      reason: 'incomplete',
      message: `Missing ${missing.length} of ${transfer.totalChunks} chunk(s)`,
      missingChunks: missing,
    };
  }

  const assembled = new Uint8Array(transfer.originalSize);
  let offset = 0;
  for (let i = 0; i < transfer.totalChunks; i++) {
    const chunkBytes = byIndex.get(i)!;
    if (offset + chunkBytes.length > assembled.length) {
      return {
        ok: false,
        reason: 'corrupted-chunks',
        message: 'Assembled chunk lengths exceed manifest originalSize',
      };
    }
    assembled.set(chunkBytes, offset);
    offset += chunkBytes.length;
  }

  if (offset !== transfer.originalSize) {
    return {
      ok: false,
      reason: 'corrupted-chunks',
      message: `Assembled size ${offset} does not match manifest ${transfer.originalSize}`,
    };
  }

  const actualDigest = await computeSha256(assembled);
  const actualHex = bytesToHex(actualDigest);
  if (actualHex !== transfer.fileDigestHex) {
    await store.putTransfer({
      ...transfer,
      status: 'failed',
      updatedAt: Date.now(),
    });
    return {
      ok: false,
      reason: 'digest-mismatch',
      message: `SHA-256 mismatch: expected ${transfer.fileDigestHex}, got ${actualHex}`,
    };
  }

  await store.putTransfer({
    ...transfer,
    status: 'completed',
    updatedAt: Date.now(),
  });

  return {
    ok: true,
    transferId,
    fileName: transfer.fileName,
    mimeType: transfer.mimeType,
    bytes: assembled,
    sha256Hex: actualHex,
  };
}
