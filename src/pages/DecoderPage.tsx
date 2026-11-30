import { useState, type ChangeEvent } from 'react';
import { FrameType, encodeDataFrame, parseFrame, type ParseFrameResult } from '../core/protocol';
import { qrNativeProfile } from '../core/profiles/qr-native';
import { qdvColor4Profile, qdvMonoProfile } from '../core/profiles/qd-vision';
import type { OpticalDecodeResult, OpticalProfile } from '../core/profiles/types';

type SelectableProfileId = 'qr-native' | 'qdv-mono' | 'qdv-color4';

const PROFILE_MAP: Record<SelectableProfileId, OpticalProfile> = {
  'qr-native': qrNativeProfile,
  'qdv-mono': qdvMonoProfile,
  'qdv-color4': qdvColor4Profile,
};

interface DecodeReport {
  readonly optical: OpticalDecodeResult;
  readonly qdtp: ParseFrameResult | null;
}

const textDecoder = new TextDecoder();

export function DecoderPage() {
  const [profileId, setProfileId] = useState<SelectableProfileId>('qr-native');
  const [report, setReport] = useState<DecodeReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedProfile = PROFILE_MAP[profileId];

  function decodePixelData(width: number, height: number, data: Uint8ClampedArray) {
    const optical = selectedProfile.decode({ width, height, data });
    const qdtp = optical.status === 'success' && optical.payload ? parseFrame(optical.payload) : null;
    setReport({ optical, qdtp });
    setErrorMessage(null);
  }

  function handleRunSoftwareRoundTrip() {
    const samplePayload = new TextEncoder().encode(`QD-Vision Lab ${profileId} round-trip`);
    const qdtpBytes = encodeDataFrame({
      transferId: 0x1122334455667788n,
      frameIndex: 1,
      chunkIndex: 0,
      chunkPayload: samplePayload,
    });
    const symbol = selectedProfile.encode(qdtpBytes, {
      errorCorrectionLevel: 'M',
      cellPixels: 6,
      quietZoneModules: 4,
    });
    const rendered = selectedProfile.render(symbol);
    decodePixelData(rendered.width, rendered.height, rendered.data);
  }

  async function handleImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not create 2D canvas context');
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      decodePixelData(imageData.width, imageData.height, imageData.data);
    } catch (err) {
      setReport(null);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to decode uploaded image');
    }
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="decoder-heading">
        <h2 id="decoder-heading">Optical Image Decoder</h2>
        <p className="muted">
          Decodes a static image using the selected profile ({selectedProfile.label}) and validates
          the inner QDTP frame.
        </p>

        <div className="actions-row">
          <label className="field">
            <span>Optical Profile</span>
            <select
              value={profileId}
              onChange={(e) => {
                setProfileId(e.target.value as SelectableProfileId);
                setReport(null);
              }}
            >
              <option value="qr-native">QR Native (Baseline)</option>
              <option value="qdv-mono">QD-Vision Mono (v1 · 41×41)</option>
              <option value="qdv-color4">QD-Vision Color4 (v1 · 41×41)</option>
            </select>
          </label>

          <button
            type="button"
            className="btn-primary"
            onClick={handleRunSoftwareRoundTrip}
          >
            Decode Sample QDTP Frame
          </button>

          <label className="btn-secondary file-upload-label">
            <span>Upload PNG/Image</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                void handleImageUpload(e);
              }}
              className="sr-only"
            />
          </label>
        </div>

        {errorMessage && (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        )}
      </section>

      {report && (
        <section className="panel" aria-labelledby="decode-result-heading">
          <h3 id="decode-result-heading">Decode Diagnostics</h3>
          <div className="diagnostics-grid">
            <div>
              <strong>Optical Status:</strong> {report.optical.status}
            </div>
            <div>
              <strong>Decode Time:</strong> {report.optical.decodeDurationMs.toFixed(2)} ms
            </div>
            <div>
              <strong>Decoded Bytes:</strong> {report.optical.payload?.length ?? 0} B
            </div>
            <div>
              <strong>EC Level:</strong>{' '}
              {String(report.optical.diagnostics.errorCorrectionLevel ?? 'unknown')}
            </div>
          </div>

          {report.optical.errorMessage && (
            <p className="error-banner" role="status">
              {report.optical.errorMessage}
            </p>
          )}

          {report.qdtp && report.qdtp.ok && (
            <div className="card" style={{ marginTop: '1rem' }}>
              <h4 className="card-title">Parsed QDTP Frame</h4>
              <div className="diagnostics-grid">
                <div>
                  <strong>Frame Type:</strong> 0x{report.qdtp.frame.frameType.toString(16)}
                </div>
                <div>
                  <strong>Transfer ID:</strong> 0x
                  {report.qdtp.frame.header.transferId.toString(16)}
                </div>
                <div>
                  <strong>Frame Index:</strong> {report.qdtp.frame.header.frameIndex}
                </div>
                {report.qdtp.frame.frameType === FrameType.DATA && (
                  <>
                    <div>
                      <strong>Chunk Index:</strong> {report.qdtp.frame.body.chunkIndex}
                    </div>
                    <div>
                      <strong>Chunk Length:</strong> {report.qdtp.frame.body.chunkLength} B
                    </div>
                    <div>
                      <strong>Payload Preview:</strong>{' '}
                      <code>{textDecoder.decode(report.qdtp.frame.body.chunkPayload)}</code>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {report.qdtp && !report.qdtp.ok && (
            <p className="error-banner" role="alert">
              QDTP validation failed ({report.qdtp.error.code}): {report.qdtp.error.message}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
