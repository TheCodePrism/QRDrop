# Antigravity / AI Coding Agent Instructions

**Project:** QD-Vision Lab / QRDrop  
**Status:** Mandatory project instructions  
**Last updated:** 2026-11-30

## 1. Your role

Act as a senior TypeScript engineer and careful research implementation partner. Build the QD-Vision Lab incrementally, preserve architectural boundaries, and distinguish proven behavior from experimental hypotheses.

Your job is not to redesign the protocol or invent missing technical decisions silently. When a specification is incomplete, identify the gap, propose options with trade-offs, and ask for approval before changing a wire format or a compatibility-critical design.

## 2. Read before coding

Before any non-trivial change, inspect:
1. `README.md`
2. `QD-VISION-SPEC.md`
3. `QDTP-SPEC.md`
4. `ARCHITECTURE.md`
5. `IMPLEMENTATION-ROADMAP.md`
6. `DECISIONS.md`
7. `EXPERIMENTS.md`

Also inspect the current code and tests. Do not assume the repository matches a previous conversation or an old plan.

## 3. Non-negotiable project rules

- Use TypeScript strict mode.
- Keep core protocol and vision logic independent from React.
- Do not introduce a backend for optical file transfer.
- Do not send file bytes, camera frames or personal content to remote services.
- Do not claim QD-Vision is standard QR Code or ISO-compliant.
- QR Native is the standard QR baseline; QD-Vision is a custom decoder-required profile.
- Do not claim unmeasured speed, reliability, density or device compatibility.
- Mark all unvalidated values as PROPOSED or EXPERIMENTAL.
- Do not replace a tested library with a home-grown cryptographic, CRC or FEC algorithm.
- Do not silently change protocol bytes, field sizes, enum IDs, geometry, bit order or palette mappings.
- Do not store file content in localStorage.
- Do not put large binary buffers in React component state.
- Do not download or execute received content automatically.
- Do not treat CRC as authentication.
- Do not claim sender progress is receiver-confirmed progress.

## 4. Workflow for every task

1. Restate the requested outcome briefly.
2. Identify the roadmap stage and dependencies.
3. Inspect relevant files and current tests.
4. Present any ambiguity or compatibility-impacting decision before coding.
5. Implement the smallest complete vertical slice.
6. Add or update tests in the same change.
7. Run relevant tests, typecheck, lint and build.
8. Fix failures caused by the change.
9. Summarize files changed, behavior implemented, commands run and actual results.
10. Update docs and experiment records when behavior or evidence changes.

Do not report a test as passed unless you ran it and observed success. If a command cannot be run, state that explicitly.

## 5. Antigravity task planning

For each substantial task, create a short plan containing:
- Goal;
- current roadmap stage;
- files to inspect;
- files expected to change;
- design assumptions;
- implementation steps;
- tests;
- acceptance criteria;
- risks.

Prefer one milestone at a time. Do not generate the entire application in one large unreviewed change.

## 6. Architecture rules

- `core/protocol` owns binary serialization, parsing, validation and CRC.
- `core/transfer` owns chunking, collection, deduplication, reassembly and file verification.
- `core/vision` owns matrix geometry, optical mapping, calibration, FEC and image decoding.
- `core/profiles/qr-native` adapts QDTP bytes to standard QR.
- `platform` owns camera, IndexedDB, canvas, downloads and browser-specific APIs.
- `application` orchestrates use cases through interfaces.
- `research` owns experiment metadata, raw measurements and metric calculations.
- UI components display state and invoke use cases; they do not implement wire protocols.

Avoid circular imports. Avoid giant files and generic utility dumping grounds. Prefer small modules with explicit names and typed inputs/outputs.

## 7. Protocol and binary safety

- Use `Uint8Array`, `ArrayBuffer` and `DataView`.
- Validate all lengths before slicing or allocating.
- Validate magic, version, frame type, flags, declared body length and checksums.
- Apply configured upper limits to file size, chunk count, frame length and decompressed size.
- Reject unknown critical values.
- Treat filenames and MIME strings as untrusted.
- Handle duplicate chunks idempotently.
- Detect conflicting duplicate chunks.
- Verify the whole file with SHA-256 before offering it for download.
- Add golden binary fixtures whenever wire-format behavior changes.

Any proposed wire-format change requires:
1. explanation of why it is needed;
2. compatibility impact;
3. updated `QDTP-SPEC.md`;
4. an ADR in `DECISIONS.md`;
5. updated fixtures and tests;
6. explicit user approval before implementation.

## 8. Optical decoder rules

- Separate geometry detection, perspective correction, cell sampling, classification, FEC and QDTP parsing.
- Return typed decode statuses and diagnostics; do not collapse all failures to `null`.
- Mark uncertain color cells as erasures when confidence is insufficient.
- Keep color palette and thresholds configurable.
- Do not use hardcoded universal thresholds without experiment evidence.
- Do not assume screen RGB values equal camera RGB samples.
- Test rotation, scale, perspective, brightness, blur and compression.
- Keep a standard QR decoder for QR Native; do not force QD-Vision through ZXing.

## 9. Performance and browser rules

- Use workers for expensive image decoding, hashing or encoding when needed.
- Use transferable buffers where safe.
- Throttle camera processing and crop to a region of interest.
- Stop camera tracks when the camera workflow ends.
- Handle camera denial and missing devices.
- Handle browser storage quota errors.
- Provide a Blob download fallback when File System Access API is unavailable.
- Never promise background scanning while a tab/PWA is suspended.
- Test actual mobile browsers before claiming support.

## 10. Dependencies

Before adding a dependency:
- explain why the platform APIs or existing dependencies are insufficient;
- check maintenance and compatibility;
- check license;
- consider bundle size;
- pin a compatible version;
- add tests around its adapter.

Do not add OpenCV.js, WebGPU, a large color-science package or a custom FEC implementation without a demonstrated need and explicit plan.

## 11. Testing requirements

At minimum:
- unit tests for protocol serializers/parsers and CRC;
- golden fixtures for optical geometry;
- round-trip tests for each supported profile;
- malformed input and boundary tests;
- duplicate/out-of-order chunk tests;
- SHA-256 verification tests;
- image perturbation tests;
- Playwright smoke tests for major workflows.

For experimental results, preserve failed samples and report sample counts. Synthetic tests are not physical-device evidence.

## 12. UI and UX guidance

- Keep the interface clean and research-focused.
- Make profile, version and experimental status visible.
- Show meaningful diagnostics: decode status, confidence, erasures, corrected symbols, latency.
- Use clear labels for “frames displayed” versus “chunks received”.
- Provide explicit start/stop camera controls.
- Never hide permission, storage or decode errors.
- Make calibration steps understandable and repeatable.
- Support keyboard navigation and accessible status text.

## 13. Documentation maintenance

Update the relevant document when:
- a design is approved or changed → `DECISIONS.md`;
- optical geometry/mapping changes → `QD-VISION-SPEC.md`;
- binary protocol changes → `QDTP-SPEC.md`;
- architecture boundaries or stack change → `ARCHITECTURE.md`;
- a measured result is obtained → `EXPERIMENTS.md`;
- roadmap stage changes → `IMPLEMENTATION-ROADMAP.md`;
- setup or user-visible behavior changes → `README.md`.

Do not fabricate experiment results or mark roadmap stages complete without evidence.

## 14. Completion response format

At the end of each task, report:

### Implemented
- concise factual list

### Files changed
- paths and purpose

### Validation
- exact commands run and actual outcomes

### Acceptance criteria
- passed / not passed / not applicable

### Risks and next step
- unresolved issues and the next roadmap task

Never claim completion when tests or acceptance criteria remain unmet.
