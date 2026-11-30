import {
  CompressionAlgorithm,
  DigestAlgorithm,
  QDTP_MANIFEST_VERSION,
  encodeDataFrame,
  encodeEndFrame,
  encodeManifestFrame,
  sanitizeFileName,
  type CarrierProfileId,
} from '../protocol';

export interface TransferSequenceOptions {
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly chunkSize: number;
  readonly carrierProfile: CarrierProfileId;
  readonly transferId?: bigint;
}

export interface BuiltTransferSequence {
  readonly transferId: bigint;
  readonly fileDigest: Uint8Array;
  readonly totalChunks: number;
  readonly manifestFrame: Uint8Array;
  readonly dataFrames: readonly Uint8Array[];
  readonly endFrame: Uint8Array;
  /** Complete repeating cycle: [MANIFEST, ...DATA, END] */
  readonly cycleFrames: readonly Uint8Array[];
}

export async function computeSha256(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return new Uint8Array(digest);
}

export function generateTransferId(): bigint {
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  return new DataView(buf.buffer).getBigUint64(0, false);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildTransferSequence(
  options: TransferSequenceOptions,
): Promise<BuiltTransferSequence> {
  if (!Number.isInteger(options.chunkSize) || options.chunkSize <= 0) {
    throw new Error(`Invalid chunkSize: ${options.chunkSize}`);
  }

  const transferId = options.transferId ?? generateTransferId();
  const fileDigest = await computeSha256(options.bytes);
  const totalChunks =
    options.bytes.length === 0 ? 0 : Math.ceil(options.bytes.length / options.chunkSize);

  const manifestFrame = encodeManifestFrame({
    transferId,
    frameIndex: 0,
    body: {
      manifestVersion: QDTP_MANIFEST_VERSION,
      originalSize: BigInt(options.bytes.length),
      chunkSize: options.chunkSize,
      totalChunks,
      compression: CompressionAlgorithm.NONE,
      digestAlgorithm: DigestAlgorithm.SHA256,
      fileDigest,
      carrierProfile: options.carrierProfile,
      fileName: sanitizeFileName(options.fileName),
      mimeType: options.mimeType || 'application/octet-stream',
    },
  });

  const dataFrames: Uint8Array[] = [];
  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * options.chunkSize;
    const end = Math.min(options.bytes.length, start + options.chunkSize);
    const chunkPayload = options.bytes.subarray(start, end);
    dataFrames.push(
      encodeDataFrame({
        transferId,
        frameIndex: chunkIndex + 1,
        chunkIndex,
        chunkPayload,
      }),
    );
  }

  const endFrame = encodeEndFrame({
    transferId,
    frameIndex: totalChunks + 1,
    body: {
      totalChunks,
      fileDigest,
      senderSequenceCount: 1,
    },
  });

  const cycleFrames = [manifestFrame, ...dataFrames, endFrame];

  return {
    transferId,
    fileDigest,
    totalChunks,
    manifestFrame,
    dataFrames,
    endFrame,
    cycleFrames,
  };
}
