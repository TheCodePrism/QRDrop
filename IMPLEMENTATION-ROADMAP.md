# QD-Vision Lab — Implementation Roadmap

**Status:** Proposed execution plan  
**Last updated:** 2026-11-30

## 1. Execution rules

- Work in small, testable milestones.
- Read `AGENTS.md`, `QD-VISION-SPEC.md`, `QDTP-SPEC.md` and `ARCHITECTURE.md` before implementation.
- Do not implement future stages early.
- Every milestone ends with tests, a working build and an updated status entry.
- Experimental values must be configuration-driven and labelled.
- Do not claim physical camera support until tested on real hardware.

## 2. Stage 0 — Repository and development foundation

**Goal:** establish a clean TypeScript/Vite application.

Tasks:
1. Initialize React + TypeScript + Vite.
2. Enable strict TypeScript and lint/format scripts.
3. Add Vitest and Playwright.
4. Add a minimal responsive shell and navigation.
5. Add the project docs under `docs/`.
6. Add `.env.example` and `.gitignore`.
7. Configure PWA only after the basic app runs.

Files likely touched:
- `package.json`
- `tsconfig.json`
- `vite.config.ts`
- `src/main.tsx`
- `src/app/*`
- `docs/*`

Acceptance:
- `npm install` succeeds.
- `npm run dev` starts.
- `npm run build` succeeds.
- `npm run test` succeeds.
- Playwright can open the app.
- No backend or API server is introduced.

## 3. Stage 1 — QDTP binary protocol foundation

**Goal:** deterministic and safe binary frame parsing.

Tasks:
1. Implement constants and typed frame definitions.
2. Implement CRC-16 and CRC-32 with known test vectors.
3. Implement frame serializer.
4. Implement parser with strict length and enum validation.
5. Implement MANIFEST, DATA and END body schemas.
6. Create golden binary fixtures.
7. Add malformed/truncated/oversized input tests.

Acceptance:
- Encode/decode fixtures are byte deterministic.
- Known CRC vectors pass.
- Invalid input is rejected with typed errors.
- No allocation is based on unchecked untrusted lengths.
- Zero-byte and boundary payload cases are tested.

Do not proceed until the protocol test suite is green.

## 4. Stage 2 — QR Native baseline

**Goal:** prove QDTP frames can travel through a standard QR carrier.

Tasks:
1. Create a common `OpticalProfile` interface.
2. Implement QR Native encoder using a maintained QR library.
3. Implement QR Native decoder using ZXing or equivalent.
4. Render a static test symbol.
5. Decode the rendered image in browser tests.
6. Add a manual camera scan page after file/image decoding works.

Acceptance:
- QDTP frame bytes round-trip through QR Native.
- Decoder returns the original bytes.
- Version, error correction and actual capacity are reported.
- Camera permission errors are handled.
- QR Native baseline is documented in `EXPERIMENTS.md`.

## 5. Stage 3 — QD-Vision Mono software prototype

**Goal:** implement one fixed, versioned monochrome geometry.

Tasks:
1. Freeze a first matrix size and geometry profile as a proposal.
2. Implement function-cell map and deterministic data traversal.
3. Implement bit-to-cell and cell-to-bit mapping.
4. Implement renderer with quiet zone and integer cell scaling.
5. Implement geometry/header decoding from known aligned images.
6. Add independent golden matrix fixtures.
7. Add scale and rotation image tests.

Acceptance:
- All golden fixtures decode exactly.
- Unsupported or ambiguous geometry returns typed failure.
- Function cells are excluded from payload capacity calculations.
- No claim of QR standards compatibility is made.
- Geometry constants are versioned.

## 6. Stage 4 — QD-Vision Color4 and calibration

**Goal:** test four-state color cells without compromising decoder safety.

Tasks:
1. Add configurable palette.
2. Add color reference cells.
3. Implement calibration data structure.
4. Implement RGB classifier first.
5. Add HSV and Lab classifiers behind an experiment option.
6. Add confidence threshold and erasure output.
7. Build a confusion-matrix test harness.
8. Add grayscale and color-degradation perturbation tests.

Acceptance:
- Each classifier is independently tested.
- Ambiguous cells can become erasures.
- Palette and thresholds are persisted with experiment configuration.
- Results are entered into `EXPERIMENTS.md`.
- Color4 is not selected as default based only on synthetic images.

## 7. Stage 5 — FEC and interleaving

**Goal:** test recovery from known symbol corruption.

Tasks:
1. Select a maintained Reed–Solomon implementation after checking license and test vectors.
2. Document field and code parameters.
3. Integrate encoder/decoder behind a small interface.
4. Test substitutions and erasures separately.
5. Add optional interleaving.
6. Add controlled random and burst error injection.
7. Compare no-FEC, FEC and interleaving configurations.

Acceptance:
- Independent known vectors pass.
- Corrected and uncorrectable cases are distinguishable.
- FEC overhead is reported as bytes/cells, not a guaranteed recovery percentage.
- No untested custom FEC implementation is introduced.

## 8. Stage 6 — Physical camera lab

**Goal:** measure actual display-to-camera behavior.

Tasks:
1. Implement camera selection and lifecycle management.
2. Request environment-facing camera where available.
3. Add camera preview and capture controls.
4. Implement ROI detection/cropping.
5. Add frame throttling and worker-based decode.
6. Add calibration workflow and diagnostics.
7. Run EXP-002 through EXP-005 on real devices.
8. Record device/browser/environment details.

Acceptance:
- Camera tracks stop when leaving the page.
- Permission and device errors are understandable.
- Decode does not block the UI for long operations.
- Physical results include raw attempts and sample counts.
- No background scanning guarantee is made.

## 9. Stage 7 — Research benchmark workbench

**Goal:** reproducible comparisons and export.

Tasks:
1. Build experiment configuration UI.
2. Store experiment runs and raw measurements in IndexedDB.
3. Implement metrics calculations.
4. Add charts with profile/configuration filters.
5. Export CSV and JSON.
6. Link every chart to experiment IDs and configuration.
7. Add EXP-006 and EXP-007.

Acceptance:
- Raw observations are retained.
- Derived metrics can be recomputed.
- Exported data includes commit and device metadata.
- Comparisons disclose sample sizes and conditions.

## 10. Stage 8 — QDTP file transfer integration

**Goal:** move from individual frame experiments to file transfer.

Tasks:
1. Implement file selection and streaming reads where available.
2. Add optional compression with decompressed-size limits.
3. Chunk file bytes using measured carrier capacity.
4. Build repeated MANIFEST/DATA/END sequence.
5. Add receiver collector and IndexedDB chunk store.
6. Deduplicate and track missing chunks.
7. Reassemble and verify SHA-256.
8. Add download with File System Access API where available and Blob fallback.

Acceptance:
- Test files reconstruct byte-for-byte.
- Out-of-order and duplicate frames work.
- Missing chunks are reported.
- Final digest must pass before download is offered.
- Sender UI does not claim receiver-confirmed progress.

## 11. Stage 9 — PWA/offline hardening and release

**Goal:** make the Lab installable and usable offline after initial load.

Tasks:
1. Configure app-shell caching.
2. Add offline status and update handling.
3. Test refresh and storage persistence.
4. Test on current Android and iOS browser/PWA combinations.
5. Add storage quota handling and cleanup controls.
6. Add accessibility and keyboard navigation review.
7. Document known limitations.

Acceptance:
- App shell loads offline after successful initial caching.
- No server is required for optical transfer.
- No file or camera content is sent remotely by default.
- Browser-specific limitations are documented.
- Release notes distinguish tested devices from untested devices.

## 12. Suggested milestone order

Do not skip ahead. The critical dependency chain is:

`Stage 0 → Stage 1 → Stage 2 → Stage 3 → Stage 4 → Stage 5 → Stage 6 → Stage 7 → Stage 8 → Stage 9`

Some UI scaffolding may proceed in parallel, but core stages must meet acceptance criteria before dependent work is declared complete.

## 13. Progress tracking template

For each stage, record:
- Status: NOT STARTED / IN PROGRESS / BLOCKED / COMPLETE
- Branch and commit:
- Files changed:
- Tests run:
- Build result:
- Acceptance checklist:
- Known issues:
- Next task:

A stage is COMPLETE only when its acceptance criteria are met and evidence is recorded.
