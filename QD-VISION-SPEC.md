# QD-Vision Optical Symbol Specification

**Project:** QRDrop / QD-Vision Lab  
**Document status:** Proposed research specification — not a published standard  
**Specification version:** 0.1.0-proposal  
**Last updated:** 2026-11-30

> **Important:** QD-Vision is an experimental, QR-inspired optical symbol profile. It is not standard QR Code and must not be represented as ISO/IEC 18004 compliant. All geometry, color mappings, capacity figures, thresholds and performance targets in this document are proposals until measured and approved through experiments.

## 1. Purpose and scope

QD-Vision defines an experimental visual symbol for transporting compact binary frames through a display-to-camera optical channel. It is designed to be used by QRDrop and the independent QD-Vision Lab.

The Lab must answer four questions with reproducible measurements:

1. Can a custom QR-inspired monochrome symbol be detected and decoded reliably?
2. Does a four-state color data plane increase useful information per frame without unacceptable reliability loss?
3. Can calibration, erasure marking, interleaving and forward-error correction make the format robust under realistic camera, screen and lighting conditions?
4. Under what conditions does each profile outperform or underperform standard QR?

QD-Vision specifies the *optical representation* of a frame. It does not define file-transfer lifecycle, file chunking or transfer-level recovery; those belong to `QDTP-SPEC.md`.

## 2. Normative language and status labels

The words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** express requirements for this proposed implementation.

Every design decision belongs to one of these classes:

- **PROPOSED:** a design choice to implement provisionally.
- **EXPERIMENTAL:** a value or method that must be tested; do not assume it is optimal.
- **REQUIRED FOR LAB MVP:** required to make experiments reproducible.
- **DEFERRED:** explicitly outside the first implementation.
- **MEASURED:** only use after recording raw observations in `EXPERIMENTS.md`.

No value may be described as measured unless an experiment record includes its configuration, device, environment, sample count and result.

## 3. Profiles

### 3.1 Profile A — QR Native

**Status: REQUIRED FOR LAB MVP**

- Encode a QDTP optical-frame envelope as bytes using a standard QR Code encoder.
- Decode with a standard QR decoder such as ZXing.
- Keep the QDTP payload identical to the payload used by QD-Vision.
- Record QR version, error-correction level, mask (if exposed), module dimensions and byte capacity for every test.
- This profile is the baseline and compatibility path.

The symbol is a standard QR Code only when generated according to the applicable QR Code specification by a conforming implementation. QDTP content inside it does not change the QR symbology.

### 3.2 Profile B — QD-Vision Mono

**Status: PROPOSED; implement after baseline**

- A custom square binary matrix with QR-inspired locator geometry.
- Monochrome data cells represent one bit per cell.
- A custom decoder is required. Ordinary QR scanners are not expected to decode it.
- Its geometry, dimensions and payload layout are owned by this document and versioned independently.

### 3.3 Profile C — QD-Vision Color4

**Status: EXPERIMENTAL; do not make it the default**

- Uses four distinguishable data-cell states, theoretically carrying two bits per cell.
- The initial proposed palette is:
  - `00`: dark neutral / black
  - `01`: blue
  - `10`: green
  - `11`: amber
- Structural markers remain monochrome.
- The mapping is a proposal only. Display gamut, camera white balance, lighting, glare, compression and color vision accessibility may affect classification.
- A decoder MUST be able to mark uncertain cells as erasures rather than forcing a potentially incorrect symbol.

### 3.4 Profile D — QD-Vision Hybrid

**Status: EXPERIMENTAL**

- Monochrome structural region plus four-state color data cells.
- Shares geometry and calibration markers with Color4.
- This is the preferred research direction, not an established performance winner.

### 3.5 Profile selection

A transfer manifest identifies the optical profile. A receiver must not infer the profile from color alone. For the first Lab MVP, the user selects the profile in the receiver UI. Automatic profile detection is deferred until it can be tested independently.

## 4. Coordinate system and geometry

### 4.1 Matrix model

**PROPOSED:** represent a symbol as an `N × N` matrix of logical cells. `N` is odd and is selected from a small supported set by the encoder configuration. The first implementation should support one fixed matrix size to reduce variables.

Logical cell values:
- Mono: `0`, `1`, `FUNCTION`, `RESERVED`.
- Color4: `0..3`, `FUNCTION`, `RESERVED`, `ERASURE` (decoder-only state).

A rendered symbol consists of:
1. quiet zone;
2. three finder/locator patterns;
3. timing references;
4. alignment references;
5. calibration/color-reference cells;
6. format/header region;
7. data region;
8. optional reserved cells for future extension.

### 4.2 Locator patterns

**PROPOSED:** begin with three QR-inspired square locator patterns in the top-left, top-right and bottom-left corners. They are not copies of the QR standard's complete function-pattern placement rules. The exact dimensions and separators must be defined in a versioned geometry profile in code and tested.

Requirements:
- Locator patterns MUST be monochrome.
- Their orientation must be distinguishable under 0°, 90°, 180° and 270° rotations.
- The decoder MUST reject ambiguous geometry rather than silently returning a wrong orientation.
- The detector SHOULD estimate the symbol quadrilateral and rectify perspective before cell sampling.

### 4.3 Quiet zone and rendering

**EXPERIMENTAL:** begin with a quiet zone of at least four logical cell widths on each side. Test larger values where the display/camera framing requires them.

Rendering requirements:
- Use integer or near-integer device-pixel cell sizes where practical.
- Avoid anti-aliasing across cell boundaries.
- Render to a high-resolution canvas or `ImageData`, then scale without smoothing where supported.
- Provide a configurable foreground/background and color palette.
- Do not encode information in subtle gradients, transparency or animation effects.
- Include a visible margin so users can frame the symbol with a camera.

## 5. Proposed logical frame envelope

QD-Vision carries a serialized QDTP optical-frame envelope. The optical layer must not reinterpret transfer-level fields.

For the early prototype, use the compact binary envelope defined in `QDTP-SPEC.md`. Do not independently create a second header format inside the symbol.

### 5.1 Proposed QD-Vision optical header

This is a *symbol/profile header*, not the QDTP frame header.

| Field | Proposed size | Meaning |
|---|---:|---|
| magic | 2 bytes | ASCII `QV` |
| profileVersion | 1 byte | QD-Vision profile version |
| profileId | 1 byte | Mono, Color4 or Hybrid |
| matrixSizeCode | 1 byte | Index into supported matrix sizes |
| flags | 1 byte | Reserved flags; unknown critical flags reject |
| headerCrc16 | 2 bytes | CRC-16 over preceding header bytes |

**Status: PROPOSED.** The exact CRC variant, byte order, matrix-size registry and flag semantics must be frozen before interoperability tests. Until then, implementation may use a typed in-memory `VisionFrame` and a temporary local-only serialization clearly marked experimental.

The optical header should be placed in robust monochrome cells, repeated or protected as appropriate. It must be decoded before data-cell interpretation.

## 6. Data mapping

### 6.1 Bit order

**PROPOSED:** serialize bytes in network byte order (big-endian for multi-byte integers) at the QDTP layer. Map each byte most-significant bit first into the optical data stream. Record this choice in tests and fixtures.

### 6.2 Mono mapping

- Logical `0` maps to the configured light cell.
- Logical `1` maps to the configured dark cell.
- Mapping polarity is fixed by the profile version.
- Data cells are filled in a deterministic path defined by the geometry implementation.
- The encoder and decoder must share the geometry specification, not a shared opaque mapping routine that could conceal a common bug. Maintain independent reference fixtures.

### 6.3 Color4 mapping

Initial experimental mapping:

| Two-bit value | Nominal color |
|---|---|
| `00` | black / dark neutral |
| `01` | blue |
| `10` | green |
| `11` | amber |

The actual RGB/hex values are configurable experiment parameters and MUST be recorded per run. Do not hardcode unmeasured color thresholds as universal values.

### 6.4 Color calibration

**PROPOSED pipeline:**
1. Detect the symbol and rectify its quadrilateral.
2. Sample known monochrome and color reference cells.
3. Estimate local illumination and channel normalization.
4. Convert samples to a candidate color space (initially RGB/HSV; compare CIE Lab).
5. Calculate distance to calibrated class centers.
6. Accept a class only when confidence exceeds the configured margin.
7. Otherwise mark the cell as an erasure.
8. Feed data symbols and erasure positions to the FEC decoder.

Calibration must be repeated when the camera, display, exposure, white balance or lighting conditions materially change. The UI should expose calibration quality and erasure count.

### 6.5 Color accessibility and fallback

The Lab must provide a monochrome mode and must not rely on color as the only UI status indicator. A grayscale/mono fallback is required for testing. The product must not claim that Color4 is universally more reliable or accessible than Mono.

## 7. Error detection and correction

### 7.1 Error classes

- **Known erasure:** decoder knows a cell/symbol is unreadable.
- **Substitution error:** decoder confidently but incorrectly classifies a symbol.
- **Frame loss:** a complete optical frame is not received.
- **Frame duplication:** the same frame is received more than once.
- **Frame corruption:** envelope or payload integrity check fails.

These cases are handled at different layers. Optical FEC cannot replace QDTP chunk integrity or whole-file verification.

### 7.2 FEC strategy

**PROPOSED:** evaluate a tested Reed–Solomon implementation for symbol-level correction. Do not invent a new Reed–Solomon algorithm for the MVP.

Implementation requirements:
- Document field polynomial, primitive element, codeword length, data length, parity length and symbol width for every selected configuration.
- Test encoder/decoder against independent known vectors.
- Test erasures and substitutions separately.
- Make parity overhead configurable.
- Interleave code symbols across spatial regions or codewords only after a baseline exists.
- Never claim a generic “10%, 20%, 30% recovery rate”; those are experimental parity-overhead settings, not guaranteed recovery probabilities.

**DEFERRED:** fountain codes belong primarily at the transfer/frame layer and are not a substitute for optical symbol FEC.

## 8. Decoder pipeline

The proposed decoder pipeline is:

1. Acquire camera frame.
2. Locate candidate symbol.
3. Estimate quadrilateral and orientation.
4. Rectify perspective.
5. Estimate module grid.
6. Read robust monochrome locator/header cells.
7. Validate optical header and profile.
8. Sample data cells.
9. Calibrate/classify Mono or Color4 values.
10. Mark uncertain cells as erasures.
11. Deinterleave and run FEC.
12. Validate recovered QDTP envelope.
13. Return a decoded frame plus diagnostics.

A decode result must distinguish:
- no symbol found;
- geometry found but header invalid;
- unsupported profile/version;
- calibration insufficient;
- FEC failure;
- frame checksum failure;
- successful frame.

Do not collapse all errors into a generic `null`.

## 9. Proposed TypeScript interfaces

These are implementation contracts, not wire-format definitions.

```ts
export type VisionProfile = "qr-native" | "qdv-mono" | "qdv-color4" | "qdv-hybrid";

export interface VisionConfig {
  profile: VisionProfile;
  matrixSize: number;
  quietZoneCells: number;
  cellPixels: number;
  palette?: Record<"00" | "01" | "10" | "11", string>;
  fec: {
    enabled: boolean;
    scheme: "none" | "reed-solomon";
    dataSymbols?: number;
    paritySymbols?: number;
    interleaveDepth?: number;
  };
}

export interface VisionFrame {
  profile: VisionProfile;
  version: number;
  matrix: Uint8Array;
  width: number;
  height: number;
  diagnostics?: Record<string, number | string | boolean>;
}

export interface ColorCalibration {
  centers: Array<{ label: number; channels: number[] }>;
  colorSpace: "rgb" | "hsv" | "lab";
  confidence: number;
  sampledAt: number;
}

export type VisionDecodeStatus =
  | "success"
  | "not-found"
  | "geometry-error"
  | "header-error"
  | "unsupported-version"
  | "calibration-error"
  | "fec-error"
  | "payload-error";

export interface VisionDecodeResult {
  status: VisionDecodeStatus;
  payload?: Uint8Array;
  erasureCount?: number;
  correctedSymbolCount?: number;
  orientationDegrees?: 0 | 90 | 180 | 270;
  confidence?: number;
  diagnostics: Record<string, number | string | boolean>;
}
```

## 10. Required public API

The initial module boundary should expose equivalents of:

```ts
encodeVisionFrame(payload: Uint8Array, config: VisionConfig): Promise<VisionFrame>;
renderVisionFrame(frame: VisionFrame): ImageData;
decodeVisionFrame(image: ImageData, config?: Partial<VisionConfig>): Promise<VisionDecodeResult>;
calibrateVisionColors(image: ImageData): ColorCalibration;
```

The actual implementation may use synchronous pure functions where appropriate. Camera access belongs outside the core decoder.

## 11. Capacity and performance reporting

Do not publish a fixed payload capacity until geometry, FEC and envelope overhead are frozen.

For each profile, report:
- total cells;
- function/reserved cells;
- data cells;
- raw bits/cell;
- FEC overhead;
- envelope overhead;
- usable payload bytes;
- symbol dimensions in pixels;
- encode time;
- decode time;
- first-pass decode success;
- eventual success after repeated attempts;
- verified useful throughput.

For Color4, theoretical two bits per data cell is not the same as usable payload density. Report measured useful bytes per displayed frame.

## 12. Versioning and compatibility

- Optical profile version is independent from QDTP protocol version.
- A decoder must reject unsupported critical versions safely.
- New optional flags must be ignored only when explicitly designated non-critical.
- Never change a published field's meaning in place.
- Any geometry, palette mapping, bit order or FEC change that affects decoding requires a version increment or a new profile identifier.
- Maintain golden encoded fixtures and expected decoded bytes for each released profile version.

## 13. Security and privacy

- Optical frames are untrusted input.
- Validate dimensions, declared lengths, profile IDs and all offsets before allocation or indexing.
- Apply strict maximum symbol dimensions and payload sizes.
- Never execute content received through a transfer.
- Treat filenames and MIME types as untrusted metadata.
- The checksum detects accidental corruption; it does not authenticate the sender.
- A malicious sender can intentionally create valid checksums. Authentication/signatures are deferred and must be designed separately if needed.

## 14. MVP exclusions

The first QD-Vision Lab does not require:
- long-range or moving-camera tracking;
- multi-symbol tiling;
- arbitrary non-square symbols;
- adaptive color palettes learned across devices;
- optical flow tracking;
- GPU/WebGPU decoding;
- cryptographic sender identity;
- automatic profile negotiation;
- guaranteed background scanning while the browser is suspended.

## 15. Definition of done for this specification

This document is ready to guide implementation when:
- profile boundaries are respected;
- all experimental values are visibly labelled;
- the first fixed geometry and binary mapping are captured in versioned code constants and golden fixtures;
- no implementation claims QR standards compliance for QD-Vision;
- every measured performance claim links to an experiment record.
