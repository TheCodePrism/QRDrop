export type LabRouteId =
  | 'dashboard'
  | 'transfer'
  | 'generator'
  | 'decoder'
  | 'camera-lab'
  | 'calibration'
  | 'benchmark'
  | 'experiments';

export interface LabRoute {
  id: LabRouteId;
  label: string;
  stage: string;
  description: string;
}

export const LAB_ROUTES: readonly LabRoute[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    stage: 'Stage 0 — Foundation',
    description: 'Overview of QD-Vision Lab profiles, specification status, and active roadmap stage.',
  },
  {
    id: 'transfer',
    label: 'File Transfer',
    stage: 'Stage 8 — QDTP File Transfer',
    description: 'Send and receive files over optical frames with IndexedDB chunking and SHA-256 verification.',
  },
  {
    id: 'generator',
    label: 'Generator',
    stage: 'Stage 2+ — Optical Encoding',
    description: 'Generate QDTP frames and render QR Native or QD-Vision symbols.',
  },
  {
    id: 'decoder',
    label: 'Decoder',
    stage: 'Stage 2+ — Optical Decoding',
    description: 'Decode static images or ImageData with typed status and diagnostics.',
  },
  {
    id: 'camera-lab',
    label: 'Camera Lab',
    stage: 'Stage 6 — Physical Camera Testing',
    description: 'Measure real display-to-camera capture, ROI cropping, and decode latency.',
  },
  {
    id: 'calibration',
    label: 'Calibration',
    stage: 'Stage 4 — Color4 Calibration',
    description: 'Sample reference cells and evaluate RGB, HSV, and CIE Lab classifiers.',
  },
  {
    id: 'benchmark',
    label: 'Benchmark',
    stage: 'Stage 7 — Research Workbench',
    description: 'Compare profiles under identical QDTP payloads and export CSV/JSON.',
  },
  {
    id: 'experiments',
    label: 'Experiments',
    stage: 'Stage 7 — Experiment Log',
    description: 'Inspect recorded runs (EXP-001 through EXP-007) and raw metrics.',
  },
];
