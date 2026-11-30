import { describe, expect, it } from 'vitest';
import { crc16CcittFalse, crc32IsoHdlc } from '../../src/core/protocol';

const encoder = new TextEncoder();

describe('CRC-16/CCITT-FALSE', () => {
  it('matches standard check value 0x29B1 for "123456789"', () => {
    expect(crc16CcittFalse(encoder.encode('123456789'))).toBe(0x29b1);
  });

  it('returns 0xFFFF for empty input', () => {
    expect(crc16CcittFalse(new Uint8Array(0))).toBe(0xffff);
  });

  it('matches known single-byte vector 0x00 -> 0xE1F0', () => {
    expect(crc16CcittFalse(new Uint8Array([0x00]))).toBe(0xe1f0);
  });
});

describe('CRC-32/ISO-HDLC', () => {
  it('matches standard check value 0xCBF43926 for "123456789"', () => {
    expect(crc32IsoHdlc(encoder.encode('123456789'))).toBe(0xcbf43926);
  });

  it('returns 0x00000000 for empty input', () => {
    expect(crc32IsoHdlc(new Uint8Array(0))).toBe(0x00000000);
  });

  it('matches known single-byte vector 0x00 -> 0xD202EF8D', () => {
    expect(crc32IsoHdlc(new Uint8Array([0x00]))).toBe(0xd202ef8d);
  });
});
