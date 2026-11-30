import { GenericGF, ReedSolomonDecoder, ReedSolomonEncoder } from '@zxing/library';

/**
 * Reed-Solomon parameters backed by @zxing/library (Apache-2.0):
 * - Field: GF(2^8), primitive polynomial 0x11D (x^8 + x^4 + x^3 + x^2 + 1)
 * - Symbol width: 8 bits (1 byte)
 * - Maximum codeword length: 255 symbols
 * - Decoder mode: errors-only (corrects up to floor(parityBytes / 2) symbol errors per block)
 */
export const RS_FIELD_NAME = 'GF(2^8) poly=0x11D (QR_CODE_FIELD_256)';
export const RS_MAX_CODEWORD_BYTES = 255;

const gf256 = GenericGF.QR_CODE_FIELD_256;

export interface RsEncodeResult {
  readonly encoded: Uint8Array;
  readonly blockCount: number;
  readonly parityBytesPerBlock: number;
  readonly originalLength: number;
  readonly overheadBytes: number;
}

export type RsDecodeResult =
  | {
      readonly ok: true;
      readonly data: Uint8Array;
      readonly correctedSymbols: number;
      readonly blockCount: number;
    }
  | {
      readonly ok: false;
      readonly errorMessage: string;
      readonly failedBlockIndex: number;
    };

export function encodeReedSolomonBlocks(
  data: Uint8Array,
  parityBytesPerBlock: number,
  maxDataBytesPerBlock: number = RS_MAX_CODEWORD_BYTES - parityBytesPerBlock,
): RsEncodeResult {
  if (
    !Number.isInteger(parityBytesPerBlock) ||
    parityBytesPerBlock < 2 ||
    parityBytesPerBlock >= RS_MAX_CODEWORD_BYTES
  ) {
    throw new Error(`Invalid parityBytesPerBlock: ${parityBytesPerBlock}`);
  }
  if (
    !Number.isInteger(maxDataBytesPerBlock) ||
    maxDataBytesPerBlock < 1 ||
    maxDataBytesPerBlock + parityBytesPerBlock > RS_MAX_CODEWORD_BYTES
  ) {
    throw new Error(`Invalid maxDataBytesPerBlock: ${maxDataBytesPerBlock}`);
  }

  if (data.length === 0) {
    return {
      encoded: new Uint8Array(0),
      blockCount: 0,
      parityBytesPerBlock,
      originalLength: 0,
      overheadBytes: 0,
    };
  }

  const encoder = new ReedSolomonEncoder(gf256);
  const blockCount = Math.ceil(data.length / maxDataBytesPerBlock);
  const totalEncodedLength = data.length + blockCount * parityBytesPerBlock;
  const encoded = new Uint8Array(totalEncodedLength);

  let srcOffset = 0;
  let dstOffset = 0;

  for (let blockIdx = 0; blockIdx < blockCount; blockIdx++) {
    const blockDataLen = Math.min(maxDataBytesPerBlock, data.length - srcOffset);
    const codewordLen = blockDataLen + parityBytesPerBlock;
    const toEncode = new Int32Array(codewordLen);

    for (let i = 0; i < blockDataLen; i++) {
      toEncode[i] = data[srcOffset + i]!;
    }

    encoder.encode(toEncode, parityBytesPerBlock);

    for (let i = 0; i < codewordLen; i++) {
      encoded[dstOffset + i] = toEncode[i]! & 0xff;
    }

    srcOffset += blockDataLen;
    dstOffset += codewordLen;
  }

  return {
    encoded,
    blockCount,
    parityBytesPerBlock,
    originalLength: data.length,
    overheadBytes: totalEncodedLength - data.length,
  };
}

export function decodeReedSolomonBlocks(
  encoded: Uint8Array,
  originalLength: number,
  parityBytesPerBlock: number,
  erasurePositions?: ReadonlySet<number>,
  maxDataBytesPerBlock: number = RS_MAX_CODEWORD_BYTES - parityBytesPerBlock,
): RsDecodeResult {
  if (originalLength === 0) {
    return {
      ok: true,
      data: new Uint8Array(0),
      correctedSymbols: 0,
      blockCount: 0,
    };
  }

  const blockCount = Math.ceil(originalLength / maxDataBytesPerBlock);
  const expectedEncodedLength = originalLength + blockCount * parityBytesPerBlock;
  if (encoded.length !== expectedEncodedLength) {
    return {
      ok: false,
      errorMessage: `Encoded length ${encoded.length} does not match expected ${expectedEncodedLength}`,
      failedBlockIndex: 0,
    };
  }

  const decoder = new ReedSolomonDecoder(gf256);
  const output = new Uint8Array(originalLength);

  let srcOffset = 0;
  let dstOffset = 0;
  let totalCorrected = 0;

  for (let blockIdx = 0; blockIdx < blockCount; blockIdx++) {
    const blockDataLen = Math.min(maxDataBytesPerBlock, originalLength - dstOffset);
    const codewordLen = blockDataLen + parityBytesPerBlock;
    const received = new Int32Array(codewordLen);

    for (let i = 0; i < codewordLen; i++) {
      const globalIdx = srcOffset + i;
      received[i] = erasurePositions?.has(globalIdx) ? 0 : encoded[globalIdx]!;
    }

    try {
      const corrected = decoder.decodeWithECCount(received, parityBytesPerBlock);
      totalCorrected += corrected;
    } catch (err) {
      return {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : 'Reed-Solomon block is uncorrectable',
        failedBlockIndex: blockIdx,
      };
    }

    for (let i = 0; i < blockDataLen; i++) {
      output[dstOffset + i] = received[i]! & 0xff;
    }

    srcOffset += codewordLen;
    dstOffset += blockDataLen;
  }

  return {
    ok: true,
    data: output,
    correctedSymbols: totalCorrected,
    blockCount,
  };
}
