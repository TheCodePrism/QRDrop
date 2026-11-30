# QD-Vision Lab — Architecture Decision Records

**Status:** Initial proposed decisions  
**Last updated:** 2026-11-30

This file records decisions that affect compatibility, architecture or research direction. A proposed decision is not automatically an approved implementation fact. Update status when the project owner approves or changes it.

## Decision status vocabulary

- **PROPOSED:** recommended but not yet confirmed by implementation evidence.
- **ACCEPTED:** explicitly approved for implementation.
- **SUPERSEDED:** replaced by a later decision.
- **REJECTED:** considered and not selected.

---

## ADR-001 — Build a research Lab before the consumer QRDrop app

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
The custom optical format has unresolved questions about geometry, color classification, camera tolerance, FEC and useful throughput. Building the full transfer product first would couple UI and file-transfer decisions to unvalidated optical assumptions.

### Decision
Build QD-Vision Lab as a standalone research workbench first. Integrate the proven profiles into QRDrop after experiments.

### Consequences
- Research tools and benchmark records are first-class features.
- The first milestone is not a polished file-sharing experience.
- Core optical logic must be reusable outside the Lab UI.

---

## ADR-002 — Keep QR Native as a baseline profile

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
A custom QR-inspired visual symbol will not automatically be readable by ordinary QR scanners. A standard baseline is necessary to measure trade-offs.

### Decision
Support standard QR Code as Profile A, carrying the same QDTP bytes as custom profiles.

### Consequences
- QR Native uses a maintained QR encoder/decoder.
- QD-Vision is a separate custom profile.
- Comparisons must report actual QR version, error-correction level and capacity.

---

## ADR-003 — Treat QD-Vision as a custom QR-inspired format

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
The desired visual language uses QR-inspired locator geometry but adds custom data-cell mapping and potentially color states.

### Decision
Use a custom decoder-required format. Do not claim ISO/IEC 18004 compliance or ordinary QR scanner compatibility.

### Consequences
- Optical profile versioning is required.
- Geometry and bit mapping must be fully specified.
- A decoder is maintained as part of the project.

---

## ADR-004 — Separate optical profile from transfer protocol

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
The same transfer data should be transportable through standard QR and experimental optical symbols.

### Decision
Define QDTP as the carrier-independent application protocol. Optical profiles encode/decode QDTP frame bytes.

### Consequences
- QDTP and QD-Vision have independent versioning.
- The optical profile must not redefine file chunks or transfer lifecycle.
- Carrier comparisons use identical QDTP payloads where possible.

---

## ADR-005 — Use a monochrome structural layer and experiment with four-state color data

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
Color may increase theoretical bits per data cell, but camera/display variation may reduce classification reliability.

### Decision
Keep finder/structural patterns monochrome. Evaluate a four-state color palette only in Color4 and Hybrid profiles.

### Consequences
- Palette values are configurable experiment parameters.
- Calibration and erasure classification are required.
- Color is not the default until physical tests justify it.
- Mono remains a necessary control profile.

---

## ADR-006 — Prefer erasures to low-confidence color guesses

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
A wrong confident color classification can be more damaging than marking a cell unreadable when FEC supports erasures.

### Decision
The decoder should expose confidence and mark ambiguous cells as erasures when below a configurable threshold.

### Consequences
- Decoder output includes erasure counts and diagnostics.
- Thresholds are tuned by experiment, not guessed as universal constants.
- FEC must support and test erasure handling.

---

## ADR-007 — Use established FEC implementations for the prototype

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
Custom Reed–Solomon implementation would add algorithmic risk before the optical channel is understood.

### Decision
Evaluate a maintained Reed–Solomon implementation with known vectors and documented parameters.

### Consequences
- Dependency maintenance and license must be checked.
- Field polynomial and code parameters must be recorded.
- FEC overhead and recovery limits must be measured.
- No generic recovery percentage is promised.

---

## ADR-008 — Use a one-way repeated optical sequence for the first transfer MVP

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
The selected transfer architecture does not use a return channel. The receiver cannot acknowledge successful receipt to the sender.

### Decision
The sender repeats manifest and data frames in cycles. The receiver deduplicates and accumulates chunks. User stops transmission after receiver completion.

### Consequences
- Sender progress is not receiver-confirmed.
- Targeted retransmission is unavailable without a reverse channel.
- Repair/fountain coding remains a future experiment.

---

## ADR-009 — Use IndexedDB for binary persistence

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
File chunks and experiment data can exceed practical localStorage limits and should not be serialized into UI state.

### Decision
Use IndexedDB for received chunks, transfer metadata, calibration profiles and experiment records.

### Consequences
- Quota failures and storage cleanup must be handled.
- localStorage may hold only small preferences.
- Large buffers should not be held in React state.

---

## ADR-010 — Use a browser-first TypeScript architecture

- **Status:** PROPOSED
- **Date:** 2026-11-30

### Context
The intended product is a web/PWA app with no server in the transfer path.

### Decision
Use React, TypeScript and Vite. Keep core protocol/vision modules independent of React and browser adapters.

### Consequences
- No SSR framework is required for the Lab.
- Browser APIs are isolated behind platform adapters.
- Unit tests can exercise core logic without a DOM.

---

## ADR-011 — Integrity checks do not provide sender authentication

- **Status:** ACCEPTED
- **Date:** 2026-11-30

### Context
CRC and SHA-256 are useful for detecting corruption and verifying reconstructed bytes, but the sender controls the manifest digest.

### Decision
Document CRC as accidental-error detection and SHA-256 as content-integrity verification only. Do not describe either as sender authentication.

### Consequences
- Authentication/signatures are a separate future security design.
- UI and docs must not imply a trusted sender based on checksum success.

---

## ADR-012 — Keep all unvalidated performance claims out of product messaging

- **Status:** ACCEPTED
- **Date:** 2026-11-30

### Context
The project is a research prototype and has no physical-device benchmark evidence yet.

### Decision
All performance statements must be linked to reproducible experiment records. Proposed targets must be labelled as targets, not results.

### Consequences
- `EXPERIMENTS.md` is the source of truth for measurements.
- Marketing or README claims must be conservative.
- Failed attempts and limitations must be retained in reports.
