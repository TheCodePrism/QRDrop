import { useMemo, useState } from 'react';
import {
  DEFAULT_COLOR4_PALETTE,
  paletteToRgbArray,
  type Color4State,
  type RgbColor,
} from '../core/vision/calibration/colorPalette';
import {
  DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
  calibrateFromReferenceSamples,
} from '../core/vision/calibration/colorCalibration';
import type { ColorSpace } from '../core/vision/calibration/colorSpaces';
import {
  evaluateConfusionMatrix,
  type LabeledColorSample,
} from '../core/vision/calibration/confusionMatrix';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function applyPerturbation(
  rgb: RgbColor,
  desaturation: number,
  brightnessShift: number,
): RgbColor {
  const gray = Math.round(rgb.r * 0.299 + rgb.g * 0.587 + rgb.b * 0.114);
  const mix = (c: number) => c * (1 - desaturation) + gray * desaturation + brightnessShift;
  return {
    r: clampByte(mix(rgb.r)),
    g: clampByte(mix(rgb.g)),
    b: clampByte(mix(rgb.b)),
  };
}

export function CalibrationPage() {
  const [colorSpace, setColorSpace] = useState<ColorSpace>('lab');
  const [confidenceMargin, setConfidenceMargin] = useState<number>(
    DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
  );
  const [desaturation, setDesaturation] = useState<number>(0);
  const [brightnessShift, setBrightnessShift] = useState<number>(0);

  const report = useMemo(() => {
    const paletteRgb = paletteToRgbArray(DEFAULT_COLOR4_PALETTE);
    const calibration = calibrateFromReferenceSamples(
      [[paletteRgb[0]], [paletteRgb[1]], [paletteRgb[2]], [paletteRgb[3]]],
      colorSpace,
    );

    const samples: LabeledColorSample[] = [];
    for (let state = 0; state < 4; state++) {
      const base = paletteRgb[state as Color4State];
      for (let i = 0; i < 20; i++) {
        const jitter = ((i % 5) - 2) * 4;
        samples.push({
          expected: state as Color4State,
          rgb: applyPerturbation(base, desaturation, brightnessShift + jitter),
        });
      }
    }

    return {
      calibration,
      confusion: evaluateConfusionMatrix(samples, calibration, confidenceMargin),
    };
  }, [colorSpace, confidenceMargin, desaturation, brightnessShift]);

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="calibration-heading">
        <h2 id="calibration-heading">Color4 Calibration &amp; Classifier Lab</h2>
        <p className="muted">
          Experimental evaluation of RGB, HSV, and CIE L*a*b* classification with erasure
          confidence thresholds (<span className="badge badge-experimental">Experimental</span>).
        </p>

        <div className="form-grid">
          <label className="field">
            <span>Color Space</span>
            <select
              value={colorSpace}
              onChange={(e) => setColorSpace(e.target.value as ColorSpace)}
            >
              <option value="rgb">RGB (Normalized)</option>
              <option value="hsv">HSV (Circular Hue)</option>
              <option value="lab">CIE L*a*b*</option>
            </select>
          </label>

          <label className="field">
            <span>Erasure Confidence Margin ({confidenceMargin.toFixed(2)})</span>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={confidenceMargin}
              onChange={(e) => setConfidenceMargin(Number(e.target.value))}
            />
          </label>

          <label className="field">
            <span>Grayscale Degradation ({Math.round(desaturation * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={desaturation}
              onChange={(e) => setDesaturation(Number(e.target.value))}
            />
          </label>

          <label className="field">
            <span>Brightness Shift ({brightnessShift})</span>
            <input
              type="range"
              min={-60}
              max={60}
              step={10}
              value={brightnessShift}
              onChange={(e) => setBrightnessShift(Number(e.target.value))}
            />
          </label>
        </div>
      </section>

      <section className="panel" aria-labelledby="confusion-heading">
        <h3 id="confusion-heading">Synthetic Perturbation Confusion Matrix</h3>
        <div className="diagnostics-grid" style={{ marginBottom: '1rem' }}>
          <div>
            <strong>Calibration Separation:</strong>{' '}
            {report.calibration.confidence.toFixed(3)}
          </div>
          <div>
            <strong>Total Samples:</strong> {report.confusion.totalSamples}
          </div>
          <div>
            <strong>Erasures:</strong> {report.confusion.erasureCount} (
            {(report.confusion.erasureRate * 100).toFixed(1)}%)
          </div>
          <div>
            <strong>Accuracy (Classified):</strong>{' '}
            {(report.confusion.accuracyAmongClassified * 100).toFixed(1)}%
          </div>
        </div>

        <div className="grid-cards">
          {report.confusion.perClass.map((cls) => (
            <div key={cls.label} className="card">
              <div className="card-title">State 0b{cls.label.toString(2).padStart(2, '0')}</div>
              <div className="muted">
                Precision: {(cls.precision * 100).toFixed(1)}% &middot; Recall:{' '}
                {(cls.recall * 100).toFixed(1)}%
              </div>
              <div className="muted">
                Correct: {cls.correct} / {cls.total}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
