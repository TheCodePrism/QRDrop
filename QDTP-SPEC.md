# QDTP — QRDrop Transfer Protocol Specification

**Project:** QRDrop / QD-Vision Lab  
**Document status:** Proposed protocol specification — experimental  
**Protocol version:** 0.1.0-proposal  
**Last updated:** 2026-11-30

> QDTP is a proposed application-level transfer protocol. Its wire format is not yet frozen. The field sizes and algorithms below are implementation proposals and must be validated with fixtures and tests before interoperability claims.

## 1. Purpose and boundaries

QDTP defines how a file is described, divided, represented as optical frames, collected, repaired and reconstructed. It is independent of the optical carrier.

Supported carriers:
- **QR Native:** standard QR symbols containing QDTP frame bytes.
- **QD-Vision:** custom QR-inspired Mono, Color4 or Hybrid symbols.

QDTP MUST NOT depend on React, browser camera APIs, QR libraries or a particular optical profile.

## 2. Design principles

1. Offline-first: file bytes travel directly through displayed optical frames.
2. No server, Wi-Fi, Bluetooth or internet is required for the transfer itself.
3. Bounded memory: do not load or retain unlimited copies of a large file.
4. Idempotent reception: duplicate frames do not duplicate file data.
5. Explicit integrity: verify each frame/chunk and the final file.
6. Extensible versioning: unknown critical fields or frame types fail safely.
7. Reproducible encoding: the same input and configuration produce deterministic frame bytes, except where an explicitly randomized repair scheme is selected.

## 3. Terminology

- **Transfer:** one file or transfer bundle from sender to receiver.
- **Transfer ID:** random identifier distinguishing concurrent or old transfers.
- **Chunk:** contiguous byte range of the original file.
- **Frame:** one optical payload carrying a manifest, data chunk, repair data or control record.
- **Carrier:** QR Native or QD-Vision profile.
- **Cycle:** one pass through the sender's scheduled frame sequence.
- **Repair frame:** optional redundancy for recovering missing chunks.
- **Erasure:** known missing or unreadable data.
- **Completion:** all required data reconstructed and final SHA-256 verified.

## 4. Transfer lifecycle

Proposed lifecycle:

`CREATED → PREPARING → READY → TRANSMITTING → RECEIVING → VERIFYING → COMPLETED`

Alternative terminal/error states:
- `CANCELLED`
- `FAILED`
- `PAUSED`
- `EXPIRED`
- `INCOMPLETE`

Sender:
1. Select file.
2. Read metadata and bytes incrementally where possible.
3. Optionally compress only if the result is smaller and supported.
4. Compute original-file SHA-256.
5. Split into chunks.
6. Build manifest and data frames.
7. Display a repeating sequence.
8. Show progress as frames/cycles sent, not as confirmed receiver progress.
9. Stop when user chooses to stop. There is no receiver ACK in the pure optical one-way MVP.

Receiver:
1. Scan and parse manifest.
2. Validate declared sizes and limits.
3. Create a local transfer record.
4. Accept data/repair frames.
5. Ignore duplicates safely.
6. Track missing chunks and received bytes.
7. Reconstruct only when all required bytes are available.
8. Verify whole-file SHA-256.
9. Offer a download only after successful verification.

**Important:** because the optical channel is one-way, the sender cannot know the receiver's actual completion state. Sender-side progress is transmission progress, not delivery confirmation.

## 5. Proposed binary envelope

### 5.1 Encoding conventions

- Multi-byte integers: unsigned, big-endian.
- Byte offsets are zero-based.
- All lengths are byte lengths.
- UTF-8 for text metadata.
- Binary fields are preferred over JSON in the optical payload.
- No implicit null termination.
- Parsers must reject truncated fields and trailing bytes unless a versioned extension explicitly permits them.

### 5.2 Proposed frame header

The initial envelope is a fixed header followed by a frame-type-specific body.

| Offset | Field | Size | Description |
|---:|---|---:|---|
| 0 | magic | 2 | ASCII `QD` |
| 2 | protocolVersion | 1 | Proposed initial value `1` |
| 3 | frameType | 1 | Enumerated type |
| 4 | flags | 1 | Bit flags; reserved bits zero |
| 5 | headerLength | 1 | Header length in bytes |
| 6 | transferId | 8 | Random 64-bit identifier |
| 14 | frameIndex | 4 | Sequence index for this frame |
| 18 | bodyLength | 2 | Body length |
| 20 | headerCrc16 | 2 | CRC-16 over bytes 0–19 |
| 22 | body | variable | Type-specific body |
| end-4 | frameCrc32 | 4 | CRC-32 over header and body, excluding CRC field |

**PROPOSED total fixed header:** 22 bytes. The CRC-32 trailer is 4 bytes. A parser must verify exact length consistency before reading body fields.

CRC variant must be explicitly selected and tested. Proposed defaults for implementation evaluation:
- CRC-16/CCITT-FALSE for header.
- CRC-32/ISO-HDLC for complete frame.

Do not assume library defaults match these variants. Add known test vectors before using a library.

### 5.3 Frame type registry

| Value | Name | Purpose |
|---:|---|---|
| `0x01` | `MANIFEST` | Transfer metadata and integrity expectations |
| `0x02` | `DATA` | One file chunk |
| `0x03` | `REPAIR` | Optional redundancy / repair payload |
| `0x04` | `END` | Sender sequence completion marker |
| `0x05` | `PING` | Optional repeated transfer announcement |
| `0x06` | `ABORT` | Explicit sender cancellation marker |
| `0x07–0x7F` | reserved | Reject unless implemented |
| `0x80–0xFF` | extension | Reject unknown critical extension in v1 |

## 6. Proposed body schemas

### 6.1 MANIFEST body

| Field | Size | Meaning |
|---|---:|---|
| manifestVersion | 1 | Manifest schema version |
| fileNameLength | 2 | UTF-8 filename length |
| mimeLength | 1 | UTF-8 MIME string length |
| originalSize | 8 | Original file size in bytes |
| chunkSize | 2 | Bytes per data chunk |
| totalChunks | 4 | Number of chunks |
| compression | 1 | `0` none, `1` gzip, others reserved |
| digestAlgorithm | 1 | `1` SHA-256 |
| fileDigest | 32 | SHA-256 of original uncompressed file |
| carrierProfile | 1 | Carrier/profile registry value |
| fileName | variable | UTF-8 |
| mimeType | variable | UTF-8 |

The manifest itself is repeated at the start of every cycle or at a configurable interval. The receiver must tolerate receiving data before the manifest by temporarily buffering only a small, bounded number of frames; simpler MVP behavior may discard pre-manifest data and wait for the next cycle.

Validation:
- `originalSize` must be within configured receiver limits.
- `chunkSize` must be positive and below the protocol maximum.
- `totalChunks` must equal `ceil(originalSize / chunkSize)`, except for a zero-byte file where the rule is explicitly tested.
- `fileNameLength` and `mimeLength` must fit within body length.
- filename path separators and control characters must be sanitized on download.
- MIME type is advisory only.

### 6.2 DATA body

| Field | Size | Meaning |
|---|---:|---|
| chunkIndex | 4 | Zero-based chunk index |
| chunkLength | 2 | Number of payload bytes |
| chunkCrc32 | 4 | CRC-32 of chunk payload |
| chunkPayload | variable | Chunk bytes |

The receiver validates:
- `chunkIndex < totalChunks`;
- chunk length matches expected size for that index;
- CRC matches;
- duplicate chunk contents match previously accepted content, otherwise mark transfer inconsistent and reject that conflicting chunk.

The final chunk may be shorter than `chunkSize`.

### 6.3 REPAIR body

**EXPERIMENTAL / DEFERRED FROM FIRST MVP**

A repair body must identify its coding scheme and the source chunk set or generation it repairs. Do not implement a vague “parity chunk” with no mathematically defined mapping.

Proposed future structure:
- schemeId;
- generationId;
- sourceChunkCount;
- repairSymbolId;
- coding parameters;
- encoded repair bytes.

Evaluate simple XOR parity for a small fixed group before considering fountain coding. Record recovery performance against random and burst losses. Do not describe parity overhead as a guaranteed recovery percentage.

### 6.4 END body

Proposed fields:
- totalChunks: 4 bytes;
- fileDigest: 32 bytes;
- senderSequenceCount: 4 bytes.

END means the sender has reached the end of a sequence. It does not mean the receiver has all chunks.

## 7. Chunking and sizing

**PROPOSED initial experiment:** test chunk payload sizes such as 128, 256, 384, 512 and 700 bytes for QR Native, then determine supported values per optical profile.

Do not hardcode 700 bytes as universal capacity. Actual payload capacity depends on:
- QR version and error-correction level;
- QD-Vision matrix geometry;
- optical header and QDTP overhead;
- FEC configuration;
- color/mono encoding;
- display resolution and camera decode success.

The encoder should calculate maximum payload capacity from the selected carrier configuration and reject impossible configurations before transmission.

## 8. Compression

- Compression is optional and must be decided based on actual result size.
- Only use a compression method whose browser support and decoding implementation are verified.
- `CompressionStream` / `DecompressionStream` may be used when supported, with a clearly tested fallback or no-compression behavior.
- Store original size and digest in the manifest.
- Enforce decompressed-size limits to prevent decompression bombs.
- SHA-256 verifies the original uncompressed file bytes.

## 9. Integrity and authenticity

Integrity layers:
1. Optical profile header checksum (where applicable).
2. QDTP header CRC.
3. QDTP frame CRC.
4. DATA chunk CRC.
5. Final SHA-256 over the reconstructed original file.

CRC is for accidental error detection, not security. SHA-256 confirms byte equality against the digest supplied in the manifest, but an unauthenticated sender can replace both file and digest. Sender authentication and signatures are deferred.

## 10. Recovery and repetition

The MVP uses repeated transmission cycles:
- MANIFEST first;
- DATA frames in deterministic order;
- END;
- repeat.

The receiver deduplicates by `(transferId, chunkIndex)` and persists accepted chunks. Repetition improves eventual reception if the receiver remains active, but it is not an ACK protocol.

Future options:
- configurable frame repetition weighting;
- missing-chunk list shown to the user;
- repair frames;
- XOR group parity;
- fountain/Raptor-style coding.

The sender cannot target missing chunks without a reverse channel. Any UI that implies otherwise is misleading.

## 11. Receiver storage model

Proposed IndexedDB entities:

```ts
interface TransferRecord {
  transferId: string;
  status: "receiving" | "verifying" | "completed" | "failed" | "cancelled";
  fileName: string;
  mimeType: string;
  originalSize: number;
  chunkSize: number;
  totalChunks: number;
  receivedChunks: number;
  fileDigestHex: string;
  createdAt: number;
  updatedAt: number;
  carrierProfile: string;
}

interface ChunkRecord {
  key: string; // `${transferId}:${chunkIndex}`
  transferId: string;
  chunkIndex: number;
  bytes: ArrayBuffer;
  crc32: number;
  receivedAt: number;
}
```

Requirements:
- Use IndexedDB, not localStorage, for file/chunk bytes.
- Persist chunks in bounded transactions.
- Avoid keeping every chunk in React state.
- Handle quota errors and user-cleared storage.
- Provide cancel/delete controls.
- A completed file may be exported then retained or deleted according to user choice.

## 12. Resource limits and parser safety

All parser entry points must validate:
- magic and version;
- minimum and maximum frame length;
- header length;
- body length;
- CRCs;
- enum values;
- chunk index and count;
- total file size;
- filename and MIME lengths;
- compression and decompressed-size limits.

Do not allocate arrays from untrusted declared lengths before checking configured limits. Use explicit limits in one shared `ProtocolLimits` module. Initial limits are configuration defaults, not universal constants, and must be tested on target devices.

## 13. Proposed API surface

```ts
export interface EncodeTransferOptions {
  chunkSize: number;
  carrierProfile: string;
  compression: "none" | "gzip";
}

export interface EncodedTransfer {
  transferId: string;
  manifest: Uint8Array;
  frames: AsyncIterable<Uint8Array>;
  totalChunks: number;
}

export function encodeManifest(input: ManifestInput): Uint8Array;
export function encodeDataFrame(input: DataFrameInput): Uint8Array;
export function parseFrame(bytes: Uint8Array): ParseFrameResult;
export function splitIntoChunks(source: AsyncIterable<Uint8Array>, chunkSize: number): AsyncIterable<Uint8Array>;
export function collectChunk(frame: DataFrame, store: ChunkStore): Promise<CollectResult>;
export function verifyAndAssemble(transferId: string, store: ChunkStore): Promise<VerifiedFile>;
```

Actual signatures may evolve, but core protocol code must remain framework-agnostic.

## 14. Versioning

- Protocol major version changes for incompatible wire-format changes.
- Minor version changes for backward-compatible additions.
- Patch version changes for clarifications/bug fixes that do not alter bytes on the wire.
- Frame type IDs and carrier profile IDs are registry values; never reuse a retired ID.
- Unknown critical frame types are rejected.
- Keep binary fixtures for every version.

## 15. Acceptance criteria

QDTP v0.1 implementation is accepted only when:
- manifest, DATA and END round-trip through binary encode/decode;
- byte-level fixtures are deterministic;
- malformed/truncated/oversized frames reject safely;
- CRC known vectors pass;
- duplicate chunks are idempotent;
- conflicting duplicate chunks are detected;
- missing chunks are reported correctly;
- out-of-order frames reconstruct correctly;
- zero-byte, one-byte, exact-chunk-size and final-short-chunk files pass;
- final SHA-256 matches original bytes for test fixtures;
- no server is required for a local end-to-end transfer;
- UI never labels sender transmission progress as receiver-confirmed progress.
