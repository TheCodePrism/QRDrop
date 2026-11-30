# QD-Vision Lab

**An offline-first research workbench for QR-inspired optical data transfer.**

**Project status:** Early specification / implementation not yet validated  
**Current spec proposal:** 0.1.0  
**Last updated:** 2026-11-30

> QD-Vision is an experimental custom optical format inspired by QR geometry. It is not standard QR Code and requires a QD-Vision-aware decoder. No speed, density or reliability advantage has been established yet.

## 1. What is this?

QD-Vision Lab is the research environment for QRDrop: a browser-based system that transfers data by displaying a sequence of optical symbols on one screen and scanning them with another device's camera.

The intended data path is:

`Sender file → QDTP frames → optical symbols → display → camera → decoded frames → reconstructed file`

The actual transfer is designed to work without Wi-Fi, Bluetooth, internet or a transfer server. The web app itself must first be loaded or installed; once its assets are cached, it can operate offline subject to browser capabilities.

## 2. Why build a Lab first?

A custom optical code must be proven before it becomes the foundation of a file-transfer product. The Lab allows controlled comparison of:
- standard QR Code;
- QD-Vision Mono;
- QD-Vision Color4;
- QD-Vision Hybrid.

It provides generation, decoding, calibration, camera testing and reproducible benchmarking. The consumer QRDrop experience comes later.

## 3. Profiles

| Profile | Description | Decoder |
|---|---|---|
| QR Native | Standard QR carrying QDTP bytes | Standard QR decoder |
| QD-Vision Mono | Custom QR-inspired monochrome matrix | QD-Vision decoder |
| QD-Vision Color4 | Four-state color data cells | QD-Vision decoder |
| QD-Vision Hybrid | Monochrome structure + color data | QD-Vision decoder |

The four-state palette is an experiment. Two bits per color cell is a theoretical mapping, not a guarantee of two usable bits under real camera conditions.

## 4. Core documents

Keep these files together and update them as implementation evolves:

- `QD-VISION-SPEC.md` — optical geometry, profiles, color calibration, FEC and decoder behavior.
- `QDTP-SPEC.md` — transfer lifecycle, binary frame envelope, manifest, chunks, integrity and recovery.
- `ARCHITECTURE.md` — application layers, stack, modules, browser constraints and testing.
- `EXPERIMENTS.md` — experiment design, metrics, run records and actual results.
- `IMPLEMENTATION-ROADMAP.md` — ordered milestones and acceptance criteria.
- `AGENTS.md` — instructions for Antigravity and other coding agents.
- `DECISIONS.md` — approved architectural decisions and rationale.

## 5. Proposed technology stack

- React + TypeScript + Vite
- Tailwind CSS / shadcn/ui
- `qrcode` for QR Native generation
- `@zxing/browser` for QR Native decoding
- Canvas / `ImageData` for QD-Vision rendering and decoding
- Web Crypto for SHA-256
- IndexedDB (optionally Dexie) for local persistence
- Web Workers for expensive operations
- Vitest + Playwright
- `vite-plugin-pwa` for app-shell caching

Dependencies are proposals. Confirm versions, browser support, maintenance and licenses before adding them.

## 6. Repository structure

See `ARCHITECTURE.md` for the full proposed tree. The initial app should be created with Vite and React. No backend is required for optical transfer.

## 7. Getting started

The following commands apply after the repository has been initialized:

```bash
npm install
npm run dev
```

Typical validation commands (the exact scripts are established in Stage 0):

```bash
npm run test
npm run typecheck
npm run lint
npm run build
```

If a script is not present yet, do not assume it ran; add it as part of the foundation milestone.

## 8. Development sequence

Follow `IMPLEMENTATION-ROADMAP.md` in order:

1. Repository foundation.
2. QDTP binary protocol.
3. QR Native baseline.
4. QD-Vision Mono.
5. Color4 and calibration.
6. FEC and interleaving.
7. Physical camera testing.
8. Research benchmark workbench.
9. File-transfer integration.
10. PWA/offline hardening.

Do not start by implementing the full consumer product.

## 9. Browser and device notes

- Camera access requires HTTPS or localhost and user permission.
- Camera APIs, storage quotas, downloads and PWA behavior vary by browser and OS.
- iOS Safari and Android browsers must be tested separately.
- Browser tabs may be suspended; continuous background scanning is not guaranteed.
- Use IndexedDB for binary data, not localStorage.
- Use a download fallback when the File System Access API is unavailable.
- PWA caching stores the application shell; it is not part of the optical transfer path.

## 10. Privacy and security

- Files and camera frames must remain local by default.
- Do not add analytics or remote upload of file/camera content without an explicit product decision and user-facing disclosure.
- Received data is untrusted. Validate every frame and enforce resource limits.
- Never execute received files.
- CRC detects accidental corruption but is not authentication.
- SHA-256 verifies reconstructed bytes against the manifest digest; it does not prove who sent them.
- Offer download only after successful whole-file verification.

## 11. Research integrity

No performance result is claimed in this repository until measured. Keep proposed targets separate from results. Record device models, browsers, environment, sample counts, configuration and failed attempts. Software round trips do not prove camera reliability.

## 12. Current status

- [x] Repository initialized
- [x] QDTP binary protocol validated
- [x] QR Native baseline working
- [x] QD-Vision Mono software round trip
- [x] Color4 calibration prototype
- [x] FEC experiment
- [ ] Physical camera test
- [x] Benchmark workbench
- [x] File-transfer integration
- [ ] Offline/PWA validation

Update this checklist only when there is implementation evidence.
