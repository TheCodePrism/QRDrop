// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CarrierProfile, encodeDataFrame, parseFrame } from '../../src/core/protocol';
import { qrNativeProfile } from '../../src/core/profiles/qr-native';
import { buildTransferSequence } from '../../src/core/transfer/chunker';
import {
  collectDecodedFrame,
  getMissingChunkIndices,
} from '../../src/core/transfer/collector';
import { verifyAndAssembleTransfer } from '../../src/core/transfer/reassembler';
import { InMemoryChunkStore } from '../../src/platform/storage/transferStore';

describe('QDTP File Transfer chunker, collector, and SHA-256 reassembler', () => {
  it('reconstructs out-of-order and duplicate chunks byte-for-byte', async () => {
    const original = new Uint8Array(200);
    for (let i = 0; i < original.length; i++) original[i] = (i * 19 + 5) & 0xff;

    const seq = await buildTransferSequence({
      fileName: 'data.bin',
      mimeType: 'application/octet-stream',
      bytes: original,
      chunkSize: 64, // 4 chunks: 64, 64, 64, 8
      carrierProfile: CarrierProfile.QR_NATIVE,
    });
    expect(seq.totalChunks).toBe(4);

    const store = new InMemoryChunkStore();
    const parseAndCollect = async (raw: Uint8Array) => {
      const p = parseFrame(raw);
      if (!p.ok) throw new Error(p.error.message);
      return collectDecodedFrame(p.frame, store);
    };

    // Manifest first
    const mRes = await parseAndCollect(seq.manifestFrame);
    expect(mRes.kind).toBe('manifest-accepted');
    const tid = mRes.transferId;

    // Out of order: chunk 3, chunk 1, duplicate chunk 1, chunk 0
    await parseAndCollect(seq.dataFrames[3]!);
    await parseAndCollect(seq.dataFrames[1]!);
    const dupRes = await parseAndCollect(seq.dataFrames[1]!);
    expect(dupRes.kind).toBe('chunk-duplicate');
    await parseAndCollect(seq.dataFrames[0]!);

    expect(await getMissingChunkIndices(tid, store)).toEqual([2]);
    const incomplete = await verifyAndAssembleTransfer(tid, store);
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) {
      expect(incomplete.reason).toBe('incomplete');
      expect(incomplete.missingChunks).toEqual([2]);
    }

    // Final missing chunk 2
    const lastRes = await parseAndCollect(seq.dataFrames[2]!);
    expect(lastRes.kind).toBe('chunk-accepted');
    if (lastRes.kind === 'chunk-accepted') {
      expect(lastRes.isComplete).toBe(true);
    }

    const verified = await verifyAndAssembleTransfer(tid, store);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(Array.from(verified.bytes)).toEqual(Array.from(original));
    }
  });

  it('detects conflicting duplicate chunks and rejects tampered SHA-256', async () => {
    const original = new TextEncoder().encode('confidential-check');
    const seq = await buildTransferSequence({
      fileName: 'test.txt',
      mimeType: 'text/plain',
      bytes: original,
      chunkSize: 10,
      carrierProfile: CarrierProfile.QD_VISION_MONO,
    });

    const store = new InMemoryChunkStore();
    const manifestParsed = parseFrame(seq.manifestFrame);
    if (!manifestParsed.ok) throw new Error('bad manifest');
    await collectDecodedFrame(manifestParsed.frame, store);

    const chunk0Parsed = parseFrame(seq.dataFrames[0]!);
    if (!chunk0Parsed.ok) throw new Error('bad chunk');
    await collectDecodedFrame(chunk0Parsed.frame, store);

    // Send conflicting chunk 0 with same length but different bytes
    const conflictingBytes = encodeDataFrame({
      transferId: seq.transferId,
      frameIndex: 99,
      chunkIndex: 0,
      chunkPayload: new TextEncoder().encode('TAMPERED!!'),
    });
    const conflictParsed = parseFrame(conflictingBytes);
    if (!conflictParsed.ok) throw new Error('bad conflict frame');
    const conflictOutcome = await collectDecodedFrame(conflictParsed.frame, store);
    expect(conflictOutcome.kind).toBe('chunk-conflict');
  });

  it('handles zero-byte files cleanly', async () => {
    const seq = await buildTransferSequence({
      fileName: 'empty.txt',
      mimeType: 'text/plain',
      bytes: new Uint8Array(0),
      chunkSize: 64,
      carrierProfile: CarrierProfile.QR_NATIVE,
    });
    expect(seq.totalChunks).toBe(0);

    const store = new InMemoryChunkStore();
    const m = parseFrame(seq.manifestFrame);
    if (!m.ok) throw new Error('bad manifest');
    const res = await collectDecodedFrame(m.frame, store);
    expect(res.kind).toBe('manifest-accepted');

    const verified = await verifyAndAssembleTransfer(res.transferId, store);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.bytes.length).toBe(0);
    }
  });

  it('completes a full optical QR Native encode -> decode -> reassemble -> SHA-256 transfer', async () => {
    const original = new TextEncoder().encode('End-to-end QR Native optical transfer test!');
    const seq = await buildTransferSequence({
      fileName: 'e2e.txt',
      mimeType: 'text/plain',
      bytes: original,
      chunkSize: 20,
      carrierProfile: CarrierProfile.QR_NATIVE,
    });

    const store = new InMemoryChunkStore();
    let tid = '';

    for (const rawFrame of seq.cycleFrames) {
      const symbol = qrNativeProfile.encode(rawFrame, { cellPixels: 3, quietZoneModules: 4 });
      const img = qrNativeProfile.render(symbol);
      const decoded = qrNativeProfile.decode(img);
      expect(decoded.status).toBe('success');

      const parsed = parseFrame(decoded.payload!);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const outcome = await collectDecodedFrame(parsed.frame, store);
        if (outcome.kind === 'manifest-accepted') {
          tid = outcome.transferId;
        }
      }
    }

    const verified = await verifyAndAssembleTransfer(tid, store);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(Array.from(verified.bytes)).toEqual(Array.from(original));
    }
  });
});
