import {
  deinterleaveBytes,
  deinterleaveErasurePositions,
  interleaveBytes,
} from './interleaver';
import {
  decodeReedSolomonBlocks,
  encodeReedSolomonBlocks,
  type RsDecodeResult,
} from './reedSolomon';

export interface FecConfig {
  readonly enabled: boolean;
  readonly parityBytesPerBlock: number;
  readonly maxDataBytesPerBlock?: number;
  readonly interleaveDepth?: number;
}

export interface FecEncodeOutput {
  readonly encoded: Uint8Array;
  readonly originalLength: number;
  readonly overheadBytes: number;
  readonly blockCount: number;
}

export function encodeWithFec(payload: Uint8Array, config: FecConfig): FecEncodeOutput {
  if (!config.enabled) {
    return {
      encoded: payload.slice(),
      originalLength: payload.length,
      overheadBytes: 0,
      blockCount: payload.length === 0 ? 0 : 1,
    };
  }

  const rs = encodeReedSolomonBlocks(
    payload,
    config.parityBytesPerBlock,
    config.maxDataBytesPerBlock,
  );
  const depth = config.interleaveDepth ?? 1;
  const interleaved = interleaveBytes(rs.encoded, depth);

  return {
    encoded: interleaved,
    originalLength: rs.originalLength,
    overheadBytes: rs.overheadBytes,
    blockCount: rs.blockCount,
  };
}

export function decodeWithFec(
  received: Uint8Array,
  originalLength: number,
  config: FecConfig,
  erasurePositions?: ReadonlySet<number>,
): RsDecodeResult {
  if (!config.enabled) {
    if (erasurePositions && erasurePositions.size > 0) {
      return {
        ok: false,
        errorMessage: `FEC disabled; cannot recover ${erasurePositions.size} erasure(s)`,
        failedBlockIndex: 0,
      };
    }
    return {
      ok: true,
      data: received.slice(0, originalLength),
      correctedSymbols: 0,
      blockCount: originalLength === 0 ? 0 : 1,
    };
  }

  const depth = config.interleaveDepth ?? 1;
  const deinterleaved = deinterleaveBytes(received, depth);
  const mappedErasures = erasurePositions
    ? deinterleaveErasurePositions(erasurePositions, received.length, depth)
    : undefined;

  return decodeReedSolomonBlocks(
    deinterleaved,
    originalLength,
    config.parityBytesPerBlock,
    mappedErasures,
    config.maxDataBytesPerBlock,
  );
}
