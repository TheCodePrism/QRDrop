# QD-Vision Lab — Software Architecture

**Status:** Proposed implementation blueprint  
**Last updated:** 2026-11-30

## 1. Product boundary

QD-Vision Lab is a browser-based research workbench for creating, rendering, scanning, decoding and benchmarking experimental optical symbols. QRDrop is the eventual consumer file-transfer application. Build the Lab first; do not prematurely build the full polished QRDrop product.

The Lab must support:
- QR Native baseline generation and decoding;
- QD-Vision Mono, Color4 and Hybrid prototypes;
- image-based software round trips;
- camera-based physical testing;
- calibration and diagnostics;
- reproducible benchmark records.

The transfer engine and protocol must be independent from the UI.

## 2. Proposed technology stack

| Area | Proposed choice | Notes |
|---|---|---|
| Language | TypeScript, strict mode | Required |
| UI | React | Lab interface only |
| Build | Vite | No SSR required |
| Styling | Tailwind CSS + shadcn/ui | Optional convenience |
| QR generation | `qrcode` or equivalent | Profile A only |
| QR decoding | `@zxing/browser` | Profile A baseline |
| Image processing | Canvas / `ImageData` | Custom QD-Vision decoder |
| Geometry | Custom TypeScript first | OpenCV.js optional after baseline |
| Binary data | `Uint8Array`, `ArrayBuffer`, `DataView` | No JSON wire payload |
| Hashing | Web Crypto | SHA-256 |
| Compression | Compression Streams when supported | Optional |
| Persistence | IndexedDB via Dexie | Benchmarks and transfers |
| Workers | Web Workers | Decode, encode, hashing |
| Tests | Vitest + Playwright | Unit and browser integration |
| PWA | `vite-plugin-pwa` | Offline app shell |
| Hosting | Static hosting (e.g. Vercel / Cloudflare Pages) | Hosting is not in transfer path |

Dependencies must be selected and pinned deliberately. Check package maintenance, browser compatibility, bundle size and license before adding a new dependency. Do not add OpenCV.js, WebGPU or large libraries before a measured need exists.

## 3. High-level layers

1. **Presentation:** React pages, controls, camera preview, visualizations.
2. **Application orchestration:** use cases that coordinate protocol, optical profile, storage and workers.
3. **Transfer protocol:** QDTP serialization, validation, chunking, integrity and reconstruction.
4. **Optical profiles:** QR Native adapter and QD-Vision encoder/decoder.
5. **Platform adapters:** camera, canvas, IndexedDB, downloads, workers.
6. **Research/benchmark:** controlled experiment runner, metrics and export.

Dependency direction is inward: UI may call application services; core modules must not import React or browser UI components.

## 4. Proposed folder structure

```text
qrdrop/
├── public/
│   ├── icons/
│   └── manifest.webmanifest
├── docs/
│   ├── QD-VISION-SPEC.md
│   ├── QDTP-SPEC.md
│   ├── ARCHITECTURE.md
│   ├── EXPERIMENTS.md
│   ├── IMPLEMENTATION-ROADMAP.md
│   ├── AGENTS.md
│   ├── README.md
│   └── DECISIONS.md
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx
│   │   └── providers.tsx
│   ├── pages/
│   │   ├── DashboardPage.tsx
│   │   ├── GeneratorPage.tsx
│   │   ├── DecoderPage.tsx
│   │   ├── CameraLabPage.tsx
│   │   ├── CalibrationPage.tsx
│   │   ├── BenchmarkPage.tsx
│   │   └── ExperimentsPage.tsx
│   ├── components/
│   │   ├── layout/
│   │   ├── symbol/
│   │   ├── camera/
│   │   ├── charts/
│   │   └── common/
│   ├── application/
│   │   ├── use-cases/
│   │   └── ports/
│   ├── core/
│   │   ├── protocol/
│   │   │   ├── constants.ts
│   │   │   ├── types.ts
│   │   │   ├── serializer.ts
│   │   │   ├── parser.ts
│   │   │   ├── validator.ts
│   │   │   ├── crc.ts
│   │   │   └── manifest.ts
│   │   ├── transfer/
│   │   │   ├── chunker.ts
│   │   │   ├── collector.ts
│   │   │   ├── reassembler.ts
│   │   │   └── verifier.ts
│   │   ├── vision/
│   │   │   ├── types.ts
│   │   │   ├── geometry/
│   │   │   ├── encoder/
│   │   │   ├── renderer/
│   │   │   ├── decoder/
│   │   │   ├── calibration/
│   │   │   └── fec/
│   │   └── profiles/
│   │       ├── qr-native/
│   │       └── qd-vision/
│   ├── platform/
│   │   ├── camera/
│   │   ├── canvas/
│   │   ├── storage/
│   │   ├── download/
│   │   └── workers/
│   ├── research/
│   │   ├── metrics/
│   │   ├── runner/
│   │   └── export/
│   ├── workers/
│   │   ├── encode.worker.ts
│   │   ├── decode.worker.ts
│   │   └── hash.worker.ts
│   ├── hooks/
│   ├── lib/
│   ├── styles/
│   └── main.tsx
├── tests/
│   ├── fixtures/
│   ├── unit/
│   ├── protocol/
│   ├── vision/
│   ├── integration/
│   └── e2e/
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

Folders may be introduced incrementally. Do not create empty abstractions without a concrete use.

## 5. Module responsibilities and forbidden dependencies

### `core/protocol`
Owns QDTP wire format, binary parser/serializer, CRC, manifest validation and protocol versioning. Must not import React, Canvas, camera APIs, IndexedDB or QR libraries.

### `core/transfer`
Owns chunk splitting, collection, deduplication, missing-chunk calculation, reassembly and final SHA-256 verification. It consumes QDTP data structures and a storage port.

### `core/vision`
Owns matrix geometry, bit/color mapping, optical header, calibration algorithms, FEC integration and image decoding. It must not know about files, React pages or transfer UI.

### `core/profiles/qr-native`
Adapts QDTP byte frames to standard QR generation and ZXing decoding.

### `application`
Coordinates workflows and depends on interfaces/ports rather than concrete browser APIs.

### `platform`
Implements camera capture, canvas helpers, IndexedDB, downloads and worker adapters.

### `research`
Collects raw measurements, calculates derived metrics and exports results. It must never silently replace raw data with averages.

### `workers`
Runs expensive tasks off the UI thread. Worker messages must be typed, versioned and validated.

## 6. Core data flow

### 6.1 Generate a symbol

`UI → GenerateFrame use case → QDTP serializer → selected optical profile encoder → renderer → preview`

### 6.2 Decode an image

`Camera/file image → image preprocessing → selected profile decoder → optical FEC → QDTP parser/validator → decoded-frame result → UI diagnostics`

### 6.3 Transfer receive

`Decoded QDTP DATA → collector → IndexedDB chunk store → completeness check → reassembler → SHA-256 verification → download adapter`

## 7. Camera and browser constraints

- `getUserMedia()` requires a secure context (HTTPS or localhost) and explicit permission.
- Handle permission denial, no camera, camera busy and device switch.
- Request environment-facing camera when available, but provide a camera selector.
- Stop media tracks when leaving the camera page.
- Use `requestAnimationFrame` or a throttled capture loop; do not run expensive decoding on every full-resolution frame.
- Crop to a detected region of interest before repeated decoding.
- Browsers may suspend tabs/PWAs; do not promise background transfer or continuous scanning when suspended.
- iOS Safari and Android browsers differ in camera, storage, download and PWA behavior. Maintain a real-device test matrix.
- Avoid assuming File System Access API exists; provide Blob download fallback.
- PWA service worker caches the app shell only. It is not part of the optical data path.

## 8. Performance and memory

- Use `Uint8Array` and transferables for worker messages where possible.
- Do not duplicate large buffers unnecessarily.
- Persist chunks incrementally.
- Bound camera image resolution and processing frequency.
- Bound all parser allocations.
- Avoid storing full frame sequences in React state.
- Provide cancellation and progress for long operations.
- Benchmark on low/mid-range mobile hardware, not only desktop development machines.

## 9. Storage

Use IndexedDB for:
- experiment configurations and results;
- calibration profiles (with device metadata and user-visible reset);
- active transfer metadata;
- received chunks.

Do not store file content in localStorage. Do not store camera images unless the user explicitly chooses to save a test capture. Provide clear/delete actions and handle quota errors.

## 10. Testing architecture

- Pure unit tests for serializers, parsers, CRC, geometry and color classification.
- Golden fixtures for protocol and optical matrices.
- Property-based or randomized tests for round trips and malformed inputs.
- Independent decoder/reference fixtures to avoid encoder-decoder shared bugs.
- Image perturbation tests: scale, rotation, perspective, brightness, blur, noise and compression.
- Playwright for browser workflows.
- Physical camera testing on actual devices; simulated images do not replace this.

## 11. PWA and deployment

- Static Vite build.
- Service worker caches the app shell and versioned assets.
- No API server required for optical transfer.
- Hosting may provide initial app download and updates only.
- A fully loaded app can operate offline subject to browser storage and permission constraints.
- Do not introduce analytics or remote upload of files/camera frames by default.

## 12. Architecture acceptance criteria

- Core protocol and vision packages can run in unit tests without a DOM.
- UI imports core services; core does not import UI.
- Camera and storage are behind platform adapters.
- QR Native and QD-Vision implement a common optical-profile contract.
- Workers have typed message contracts and cancellation behavior.
- No server endpoint is required for file transfer.
- Large-file handling uses bounded memory and IndexedDB.
- Every non-trivial algorithm has unit tests and documented experimental status.
