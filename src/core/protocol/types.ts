import type {
  CarrierProfileId,
  CompressionAlgorithmId,
  DigestAlgorithmId,
  FrameTypeId,
} from './constants';

export interface QdtpFrameHeader {
  readonly protocolVersion: number;
  readonly frameType: FrameTypeId;
  readonly flags: number;
  readonly headerLength: number;
  readonly transferId: bigint;
  readonly frameIndex: number;
  readonly bodyLength: number;
  readonly headerCrc16: number;
}

export interface ManifestBody {
  readonly manifestVersion: number;
  readonly originalSize: bigint;
  readonly chunkSize: number;
  readonly totalChunks: number;
  readonly compression: CompressionAlgorithmId;
  readonly digestAlgorithm: DigestAlgorithmId;
  readonly fileDigest: Uint8Array;
  readonly carrierProfile: CarrierProfileId;
  readonly fileName: string;
  readonly mimeType: string;
}

export interface DataBody {
  readonly chunkIndex: number;
  readonly chunkLength: number;
  readonly chunkCrc32: number;
  readonly chunkPayload: Uint8Array;
}

export interface EndBody {
  readonly totalChunks: number;
  readonly fileDigest: Uint8Array;
  readonly senderSequenceCount: number;
}

export interface ManifestFrameInput {
  readonly transferId: bigint;
  readonly frameIndex: number;
  readonly flags?: number;
  readonly body: ManifestBody;
}

export interface DataFrameInput {
  readonly transferId: bigint;
  readonly frameIndex: number;
  readonly flags?: number;
  readonly chunkIndex: number;
  readonly chunkPayload: Uint8Array;
}

export interface EndFrameInput {
  readonly transferId: bigint;
  readonly frameIndex: number;
  readonly flags?: number;
  readonly body: EndBody;
}

export type DecodedQdtpFrame =
  | {
      readonly frameType: typeof import('./constants').FrameType.MANIFEST;
      readonly header: QdtpFrameHeader;
      readonly body: ManifestBody;
      readonly frameCrc32: number;
    }
  | {
      readonly frameType: typeof import('./constants').FrameType.DATA;
      readonly header: QdtpFrameHeader;
      readonly body: DataBody;
      readonly frameCrc32: number;
    }
  | {
      readonly frameType: typeof import('./constants').FrameType.END;
      readonly header: QdtpFrameHeader;
      readonly body: EndBody;
      readonly frameCrc32: number;
    };

export type ProtocolErrorCode =
  | 'TRUNCATED_FRAME'
  | 'OVERSIZED_FRAME'
  | 'INVALID_MAGIC'
  | 'UNSUPPORTED_VERSION'
  | 'UNSUPPORTED_FRAME_TYPE'
  | 'INVALID_FLAGS'
  | 'INVALID_HEADER_LENGTH'
  | 'LENGTH_MISMATCH'
  | 'HEADER_CRC_MISMATCH'
  | 'FRAME_CRC_MISMATCH'
  | 'INVALID_MANIFEST'
  | 'INVALID_DATA_BODY'
  | 'INVALID_END_BODY'
  | 'CHUNK_CRC_MISMATCH'
  | 'INVALID_UTF8'
  | 'LIMIT_EXCEEDED';

export interface ProtocolError {
  readonly code: ProtocolErrorCode;
  readonly message: string;
}

export type ParseFrameResult =
  | { readonly ok: true; readonly frame: DecodedQdtpFrame }
  | { readonly ok: false; readonly error: ProtocolError };
