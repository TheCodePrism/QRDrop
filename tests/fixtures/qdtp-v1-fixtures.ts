import {
  CarrierProfile,
  CompressionAlgorithm,
  DigestAlgorithm,
  QDTP_MANIFEST_VERSION,
  type DataFrameInput,
  type EndFrameInput,
  type ManifestFrameInput,
} from '../../src/core/protocol';

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const GOLDEN_DIGEST = hexToBytes(
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
);

export const GOLDEN_MANIFEST_INPUT: ManifestFrameInput = {
  transferId: 0x0102030405060708n,
  frameIndex: 0,
  body: {
    manifestVersion: QDTP_MANIFEST_VERSION,
    originalSize: 5n,
    chunkSize: 128,
    totalChunks: 1,
    compression: CompressionAlgorithm.NONE,
    digestAlgorithm: DigestAlgorithm.SHA256,
    fileDigest: GOLDEN_DIGEST,
    carrierProfile: CarrierProfile.QR_NATIVE,
    fileName: 'a.txt',
    mimeType: 'text/plain',
  },
};

export const GOLDEN_DATA_INPUT: DataFrameInput = {
  transferId: 0x0102030405060708n,
  frameIndex: 1,
  chunkIndex: 0,
  chunkPayload: new Uint8Array([0x68, 0x65, 0x6c, 0x6c, 0x6f]), // "hello"
};

export const GOLDEN_END_INPUT: EndFrameInput = {
  transferId: 0x0102030405060708n,
  frameIndex: 2,
  body: {
    totalChunks: 1,
    fileDigest: GOLDEN_DIGEST,
    senderSequenceCount: 1,
  },
};
