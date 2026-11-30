import { crc16CcittFalse } from '../../protocol/crc';

export const QDV_OPTICAL_MAGIC_0 = 0x51; // 'Q'
export const QDV_OPTICAL_MAGIC_1 = 0x56; // 'V'
export const QDV_OPTICAL_HEADER_BYTES = 8;

export interface OpticalHeader {
  readonly profileVersion: number;
  readonly profileId: number;
  readonly matrixSizeCode: number;
  readonly flags: number;
  readonly headerCrc16: number;
}

export type OpticalHeaderParseResult =
  | { readonly ok: true; readonly header: OpticalHeader }
  | {
      readonly ok: false;
      readonly reason: 'invalid-magic' | 'crc-mismatch' | 'invalid-flags' | 'truncated';
      readonly message: string;
    };

export function encodeOpticalHeader(input: Omit<OpticalHeader, 'headerCrc16'>): Uint8Array {
  const bytes = new Uint8Array(QDV_OPTICAL_HEADER_BYTES);
  const view = new DataView(bytes.buffer);
  bytes[0] = QDV_OPTICAL_MAGIC_0;
  bytes[1] = QDV_OPTICAL_MAGIC_1;
  bytes[2] = input.profileVersion & 0xff;
  bytes[3] = input.profileId & 0xff;
  bytes[4] = input.matrixSizeCode & 0xff;
  bytes[5] = input.flags & 0xff;
  view.setUint16(6, crc16CcittFalse(bytes.subarray(0, 6)), false);
  return bytes;
}

export function parseOpticalHeader(bytes: Uint8Array): OpticalHeaderParseResult {
  if (bytes.length !== QDV_OPTICAL_HEADER_BYTES) {
    return {
      ok: false,
      reason: 'truncated',
      message: `Optical header must be ${QDV_OPTICAL_HEADER_BYTES} bytes, got ${bytes.length}`,
    };
  }
  if (bytes[0] !== QDV_OPTICAL_MAGIC_0 || bytes[1] !== QDV_OPTICAL_MAGIC_1) {
    return {
      ok: false,
      reason: 'invalid-magic',
      message: 'Invalid QD-Vision optical header magic (expected "QV")',
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredCrc = view.getUint16(6, false);
  const computedCrc = crc16CcittFalse(bytes.subarray(0, 6));
  if (declaredCrc !== computedCrc) {
    return {
      ok: false,
      reason: 'crc-mismatch',
      message: `Optical header CRC mismatch: expected 0x${computedCrc.toString(16)}, got 0x${declaredCrc.toString(16)}`,
    };
  }

  const flags = bytes[5]!;
  if (flags !== 0) {
    return {
      ok: false,
      reason: 'invalid-flags',
      message: `Unsupported optical header flags: 0x${flags.toString(16)}`,
    };
  }

  return {
    ok: true,
    header: {
      profileVersion: bytes[2]!,
      profileId: bytes[3]!,
      matrixSizeCode: bytes[4]!,
      flags,
      headerCrc16: declaredCrc,
    },
  };
}
