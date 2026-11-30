import { describe, expect, it } from 'vitest';
import {
  RS_FIELD_NAME,
  decodeReedSolomonBlocks,
  encodeReedSolomonBlocks,
} from '../../src/core/vision/fec/reedSolomon';
import {
  deinterleaveBytes,
  interleaveBytes,
} from '../../src/core/vision/fec/interleaver';
import { decodeWithFec, encodeWithFec, type FecConfig } from '../../src/core/vision/fec/fecCodec';

describe('Reed-Solomon GF(2^8) poly=0x11D', () => {
  it('matches known ISO/IEC 18004 QR Version 1-M parity vector (16 data + 10 EC)', () => {
    expect(RS_FIELD_NAME).toContain('0x11D');
    const data = new Uint8Array([
      16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17,
    ]);
    const expectedParity = new Uint8Array([
      165, 36, 212, 193, 237, 54, 199, 135, 44, 85,
    ]);

    const rs = encodeReedSolomonBlocks(data, 10);
    expect(rs.overheadBytes).toBe(10);
    expect(rs.blockCount).toBe(1);
    expect(rs.encoded.subarray(16)).toEqual(expectedParity);
  });

  it('corrects up to floor(parity / 2) substitution errors and rejects beyond limit', () => {
    const payload = new Uint8Array(40);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 13) & 0xff;

    const parity = 8; // max 4 symbol errors
    const rs = encodeReedSolomonBlocks(payload, parity);

    // 4 substitutions -> recoverable
    const corrupted4 = rs.encoded.slice();
    corrupted4[0] = corrupted4[0]! ^ 0xff;
    corrupted4[10] = corrupted4[10]! ^ 0x55;
    corrupted4[25] = corrupted4[25]! ^ 0xaa;
    corrupted4[45] = corrupted4[45]! ^ 0x0f;

    const okResult = decodeReedSolomonBlocks(corrupted4, payload.length, parity);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.data).toEqual(payload);
      expect(okResult.correctedSymbols).toBe(4);
    }

    // 5 substitutions -> uncorrectable
    const corrupted5 = corrupted4.slice();
    corrupted5[5] = corrupted5[5]! ^ 0x33;
    const failResult = decodeReedSolomonBlocks(corrupted5, payload.length, parity);
    expect(failResult.ok).toBe(false);
    if (!failResult.ok) {
      expect(failResult.failedBlockIndex).toBe(0);
    }
  });

  it('recovers known erasure positions up to floor(parity / 2)', () => {
    const payload = new TextEncoder().encode('QD-Vision FEC erasure test payload');
    const parity = 8;
    const rs = encodeReedSolomonBlocks(payload, parity);

    const corrupted = rs.encoded.slice();
    const erasures = new Set<number>([1, 7, 19, 30]);
    for (const pos of erasures) {
      corrupted[pos] = 0x99; // corrupt value at known erasure position
    }

    const decoded = decodeReedSolomonBlocks(corrupted, payload.length, parity, erasures);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(Array.from(decoded.data)).toEqual(Array.from(payload));
    }
  });
});

describe('Interleaver and FEC burst-error comparison', () => {
  it('round-trips arbitrary lengths for depths 1, 3, 4, 7', () => {
    const sample = new Uint8Array(53);
    for (let i = 0; i < sample.length; i++) sample[i] = i & 0xff;

    for (const depth of [1, 3, 4, 7]) {
      const interleaved = interleaveBytes(sample, depth);
      expect(interleaved.length).toBe(sample.length);
      expect(deinterleaveBytes(interleaved, depth)).toEqual(sample);
    }
  });

  it('recovers a 6-byte contiguous burst with RS + interleaving where non-interleaved RS fails', () => {
    const payload = new Uint8Array(64);
    for (let i = 0; i < payload.length; i++) payload[i] = (i * 7 + 3) & 0xff;

    const noFec: FecConfig = { enabled: false, parityBytesPerBlock: 0 };
    const rsNoInterleave: FecConfig = {
      enabled: true,
      parityBytesPerBlock: 8, // max 4 errors/block
      maxDataBytesPerBlock: 16, // 4 blocks of 24 bytes
      interleaveDepth: 1,
    };
    const rsInterleaved: FecConfig = {
      enabled: true,
      parityBytesPerBlock: 8, // max 4 errors/block
      maxDataBytesPerBlock: 16, // 4 blocks of 24 bytes (96 bytes total)
      interleaveDepth: 12, // spreads 6-byte burst across blocks (<= 2 errors/block)
    };

    const injectBurst = (buf: Uint8Array, start: number, len: number): Uint8Array => {
      const out = buf.slice();
      for (let i = start; i < start + len && i < out.length; i++) {
        out[i] = out[i]! ^ 0xa5;
      }
      return out;
    };

    // 1. No FEC: payload is corrupted
    const noFecOut = encodeWithFec(payload, noFec);
    const noFecCorrupted = injectBurst(noFecOut.encoded, 4, 6);
    const noFecDecoded = decodeWithFec(noFecCorrupted, payload.length, noFec);
    expect(noFecDecoded.ok).toBe(true);
    if (noFecDecoded.ok) {
      expect(noFecDecoded.data).not.toEqual(payload);
    }

    // 2. RS without interleaving: 6-byte burst in block 0 exceeds 4-symbol limit
    const rsOnlyOut = encodeWithFec(payload, rsNoInterleave);
    const rsOnlyCorrupted = injectBurst(rsOnlyOut.encoded, 4, 6);
    const rsOnlyDecoded = decodeWithFec(rsOnlyCorrupted, payload.length, rsNoInterleave);
    expect(rsOnlyDecoded.ok).toBe(false);

    // 3. RS with interleaving (depth = 12): 6-byte burst is spread across blocks and recovered
    const rsIntOut = encodeWithFec(payload, rsInterleaved);
    expect(rsIntOut.overheadBytes).toBe(32); // 4 blocks * 8 parity bytes
    const rsIntCorrupted = injectBurst(rsIntOut.encoded, 4, 6);
    const rsIntDecoded = decodeWithFec(rsIntCorrupted, payload.length, rsInterleaved);
    expect(rsIntDecoded.ok).toBe(true);
    if (rsIntDecoded.ok) {
      expect(rsIntDecoded.data).toEqual(payload);
      expect(rsIntDecoded.correctedSymbols).toBe(6);
    }
  });
});
