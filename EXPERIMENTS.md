# QD-Vision Lab — Experiment Register and Benchmark Protocol

**Status:** Experimental plan; no results are implied  
**Last updated:** 2026-11-30

> This file is a research log. Keep proposed hypotheses separate from measured outcomes. Never invent, estimate or backfill results and label them as measured.

## 1. Research questions

- RQ1: How reliably can the custom monochrome geometry be detected and decoded?
- RQ2: Does four-state color encoding improve useful payload density in practice?
- RQ3: Which color space and calibration approach best handles screen/camera variation?
- RQ4: How much do FEC and interleaving improve recovery under cell corruption?
- RQ5: What are the trade-offs among payload density, decode latency and verified throughput?
- RQ6: How do results vary by device, distance, lighting, angle, motion and display brightness?

## 2. Profiles to compare

| Profile | Description | Status |
|---|---|---|
| QR Native | Standard QR carrying QDTP bytes | Baseline |
| QD-Vision Mono | Custom binary matrix | Proposed |
| QD-Vision Color4 | Four-state color data cells | Experimental |
| QD-Vision Hybrid | Monochrome structure + color data | Experimental |

Compare equivalent QDTP payload bytes and document any difference in FEC or overhead. Do not compare different payload sizes without reporting them.

## 3. Metrics and definitions

| Metric | Definition |
|---|---|
| First-pass decode success | Successfully decoded frames / attempted frames on first presentation |
| Eventual decode success | Successfully decoded unique frames after the configured retry/repeat window |
| False decode rate | Incorrect payload accepted as valid / attempted frames |
| Cell classification accuracy | Correctly classified sampled cells / known sampled cells |
| Erasure rate | Cells marked unreadable / data cells |
| Correction rate | Corrected erroneous symbols / symbols presented to FEC |
| Decode latency | Time from image availability to decoded result; report median and p95 |
| Encode latency | Time to create one frame; report median and p95 |
| Useful payload density | Verified QDTP payload bytes per displayed symbol |
| Verified throughput | Original-file bytes successfully SHA-256 verified / elapsed transmission seconds |
| Memory peak | Peak observed memory where tooling supports it |
| CPU cost | Decode/encode processing time and device/browser context |

Do not use “camera scan speed” as a substitute for verified throughput. Include repeated frames, manifest overhead, FEC overhead and failed attempts in throughput calculations.

## 4. Experimental variables

Record at minimum:

### Display
- device model and OS;
- browser and version;
- display resolution;
- display brightness setting;
- symbol pixel width/height;
- cell pixel width;
- screen orientation.

### Camera
- device model;
- camera lens (if known);
- browser and version;
- requested and actual capture resolution;
- autofocus/exposure behavior if observable.

### Environment
- lighting description and measured lux if a meter is available;
- distance: proposed test points 10, 20, 30 and 50 cm;
- rotation: 0°, 90°, 180°, 270°;
- tilt/perspective;
- motion: static and controlled movement;
- obstruction: proposed 0%, 5%, 10%, 20% area;
- glare/reflection notes.

### Symbol
- profile and version;
- matrix size;
- palette values;
- color space and classifier;
- calibration method;
- FEC scheme and parameters;
- interleave depth;
- payload size;
- QDTP version;
- software commit hash.

## 5. Baseline test protocol

1. Generate a fixed corpus of deterministic payloads (e.g. 64, 256, 512, 1024 bytes where carrier capacity allows).
2. Record SHA-256 for every payload.
3. Generate symbols for each profile with matching QDTP content.
4. Decode generated `ImageData` in software.
5. Verify byte-for-byte equality and digest.
6. Save failed input images and diagnostics.
7. Run the same test corpus through QR Native.
8. Repeat each configuration enough times to report sample count and confidence limitations.
9. Only then begin physical camera testing.

Software round-trip success is necessary but does not establish physical camera reliability.

## 6. Proposed experiment matrix

### EXP-001 — Protocol and optical deterministic round trip
- **Objective:** establish a known-good software baseline.
- **Hypothesis:** supported profile encoders and decoders reproduce exact payload bytes without image perturbation.
- **Variables:** profile, payload length, matrix size.
- **Method:** encode → render → decode → compare bytes and digest.
- **Acceptance:** 100% exact byte equality for all deterministic fixtures; zero accepted false payloads.
- **Status:** NOT RUN.

### EXP-002 — Matrix geometry and orientation
- **Objective:** test detection and orientation.
- **Variables:** scale, 0/90/180/270 rotation, perspective.
- **Method:** transform rendered images using documented deterministic transforms; decode.
- **Acceptance:** report success and failure by transform; do not set a universal pass target until baseline.
- **Status:** NOT RUN.

### EXP-003 — Color classification
- **Objective:** compare RGB, HSV and CIE Lab classification.
- **Variables:** palette, color space, brightness, white balance simulation, display/camera pair.
- **Method:** sample known cells, calibrate, classify and record confusion matrix.
- **Acceptance:** publish per-class precision/recall, confusion matrix and erasure rate.
- **Status:** NOT RUN.

### EXP-004 — FEC and erasure handling
- **Objective:** quantify recovery under controlled substitutions and erasures.
- **Variables:** FEC disabled/enabled, parity parameters, error pattern, interleave depth.
- **Method:** inject reproducible random and burst errors into encoded symbols; decode with known ground truth.
- **Acceptance:** record exact correction boundary and failure modes for every configuration.
- **Status:** NOT RUN.

### EXP-005 — Lighting and distance
- **Objective:** characterize physical camera performance.
- **Variables:** proposed distances 10/20/30/50 cm; bright/normal/dim; screen brightness.
- **Method:** fixed device pairs and repeatable framing; record raw attempts and environmental details.
- **Acceptance:** results are stratified by device pair and condition; no pooled headline without sample counts.
- **Status:** NOT RUN.

### EXP-006 — Verified throughput
- **Objective:** compare end-to-end optical transfer throughput.
- **Variables:** payload size, chunk size, frame interval, profile, FEC, repeats.
- **Method:** send known file, collect frames, reconstruct, verify SHA-256; time from first displayed frame to verified completion.
- **Acceptance:** report verified bytes/sec, total duration, frames shown, unique chunks received and retry/repeat overhead.
- **Status:** NOT RUN.

### EXP-007 — Resource usage
- **Objective:** assess mobile feasibility.
- **Variables:** image resolution, decode frequency, matrix size, payload size.
- **Method:** measure decode latency, memory where possible, thermal/battery observations.
- **Acceptance:** report browser/device and measurement method; do not generalize beyond tested hardware.
- **Status:** NOT RUN.

## 7. Experiment record template

Copy this template for every run:

```md
## EXP-XXX — Short title

- Date/time:
- Researcher:
- Git commit:
- Build/version:
- Profile/version:
- Device/display:
- Device/camera:
- OS/browser:
- Environment:
- Configuration:
- Payload corpus and hashes:
- Sample count:

### Objective
### Hypothesis
### Method
### Raw observations
### Results
- First-pass success:
- Eventual success:
- False decode count:
- Median / p95 decode latency:
- Erasure rate:
- Verified throughput:
- Other:

### Failures and anomalies
### Interpretation
### Limitations
### Conclusion
### Next experiment
```

## 8. Data handling

- Keep raw measurements immutable.
- Store derived summaries separately.
- Each result must reference the configuration and commit hash.
- Do not silently discard failed attempts.
- Record missing data and reasons.
- Export CSV/JSON for analysis.
- Do not upload file payloads or camera images to a server by default.
- If storing captured images, make it explicit and provide deletion controls.

## 9. Reporting rules

A result summary must include:
- exact profile and version;
- device/browser pairing;
- sample count;
- environmental conditions;
- payload size;
- FEC configuration;
- first-pass and eventual success;
- latency distribution;
- verified throughput;
- limitations.

Do not claim “X times faster” unless the comparison uses the same payload, conditions, device pair, and timing method. Do not call a result “robust” based on one device or a small sample.

## 10. Current status

As of this document version:
- no QD-Vision performance results are asserted;
- all proposed thresholds and configurations remain hypotheses;
- QR Native is the required baseline;
- Color4 and Hybrid remain experimental until physical-device data supports a decision.
