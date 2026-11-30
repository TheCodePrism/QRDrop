import { useEffect, useRef, useState } from 'react';
import {
  CarrierProfile,
  CompressionAlgorithm,
  DigestAlgorithm,
  QDTP_MANIFEST_VERSION,
  encodeDataFrame,
  encodeManifestFrame,
} from '../core/protocol';
import { qrNativeProfile } from '../core/profiles/qr-native';
import { qdvColor4Profile, qdvMonoProfile } from '../core/profiles/qd-vision';
import type {
  OpticalEncodedSymbol,
  OpticalProfile,
  QrErrorCorrectionLevel,
} from '../core/profiles/types';

type SampleFrameKind = 'data' | 'manifest';
type SelectableProfileId = 'qr-native' | 'qdv-mono' | 'qdv-color4';

const PROFILE_MAP: Record<SelectableProfileId, OpticalProfile> = {
  'qr-native': qrNativeProfile,
  'qdv-mono': qdvMonoProfile,
  'qdv-color4': qdvColor4Profile,
};

const textEncoder = new TextEncoder();

export function GeneratorPage() {
  const [profileId, setProfileId] = useState<SelectableProfileId>('qr-native');
  const [frameKind, setFrameKind] = useState<SampleFrameKind>('data');
  const [payloadText, setPayloadText] = useState('Hello from QDTP!');
  const [ecLevel, setEcLevel] = useState<QrErrorCorrectionLevel>('M');
  const [cellPixels, setCellPixels] = useState<number>(6);
  const [encodedSymbol, setEncodedSymbol] = useState<OpticalEncodedSymbol | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedProfile = PROFILE_MAP[profileId];

  useEffect(() => {
    try {
      const payloadBytes = textEncoder.encode(
        payloadText.length > 0 ? payloadText : 'empty-sample',
      );
      const qdtpBytes =
        frameKind === 'data'
          ? encodeDataFrame({
              transferId: 0x0102030405060708n,
              frameIndex: 1,
              chunkIndex: 0,
              chunkPayload: payloadBytes,
            })
          : encodeManifestFrame({
              transferId: 0x0102030405060708n,
              frameIndex: 0,
              body: {
                manifestVersion: QDTP_MANIFEST_VERSION,
                originalSize: BigInt(payloadBytes.length),
                chunkSize: Math.max(128, payloadBytes.length),
                totalChunks: 1,
                compression: CompressionAlgorithm.NONE,
                digestAlgorithm: DigestAlgorithm.SHA256,
                fileDigest: new Uint8Array(32).fill(0xaa),
                carrierProfile:
                  profileId === 'qr-native'
                    ? CarrierProfile.QR_NATIVE
                    : profileId === 'qdv-mono'
                      ? CarrierProfile.QD_VISION_MONO
                      : CarrierProfile.QD_VISION_COLOR4,
                fileName: 'sample.txt',
                mimeType: 'text/plain',
              },
            });

      const symbol = selectedProfile.encode(qdtpBytes, {
        errorCorrectionLevel: ecLevel,
        cellPixels,
        quietZoneModules: 4,
      });
      const pixelImage = selectedProfile.render(symbol);

      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = pixelImage.width;
        canvas.height = pixelImage.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const imageData = ctx.createImageData(pixelImage.width, pixelImage.height);
          imageData.data.set(pixelImage.data);
          ctx.putImageData(imageData, 0, 0);
        }
      }

      setEncodedSymbol(symbol);
      setErrorMessage(null);
    } catch (err) {
      setEncodedSymbol(null);
      setErrorMessage(err instanceof Error ? err.message : 'Failed to encode symbol');
    }
  }, [profileId, selectedProfile, frameKind, payloadText, ecLevel, cellPixels]);

  function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `qdtp-${frameKind}-${profileId}.png`;
    link.click();
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="generator-heading">
        <h2 id="generator-heading">Optical Symbol Generator</h2>
        <p className="muted">
          Encodes a QDTP binary frame into{' '}
          {selectedProfile.isStandardQr ? (
            <>
              a standard QR Code baseline symbol (
              <span className="badge badge-baseline">Baseline</span>)
            </>
          ) : (
            <>
              a custom QD-Vision Mono symbol, not standard QR (
              <span className="badge badge-experimental">Experimental</span>)
            </>
          )}
          .
        </p>

        <div className="form-grid">
          <label className="field">
            <span>Optical Profile</span>
            <select
              value={profileId}
              onChange={(e) => setProfileId(e.target.value as SelectableProfileId)}
            >
              <option value="qr-native">QR Native (Baseline)</option>
              <option value="qdv-mono">QD-Vision Mono (v1 · 41×41)</option>
              <option value="qdv-color4">QD-Vision Color4 (v1 · 41×41)</option>
            </select>
          </label>

          <label className="field">
            <span>QDTP Frame Type</span>
            <select
              value={frameKind}
              onChange={(e) => setFrameKind(e.target.value as SampleFrameKind)}
            >
              <option value="data">DATA (chunk 0)</option>
              <option value="manifest">MANIFEST</option>
            </select>
          </label>

          {profileId === 'qr-native' && (
            <label className="field">
              <span>QR Error Correction</span>
              <select
                value={ecLevel}
                onChange={(e) => setEcLevel(e.target.value as QrErrorCorrectionLevel)}
              >
                <option value="L">L (Low)</option>
                <option value="M">M (Medium)</option>
                <option value="Q">Q (Quartile)</option>
                <option value="H">H (High)</option>
              </select>
            </label>
          )}

          <label className="field">
            <span>Module Size (px)</span>
            <input
              type="number"
              min={2}
              max={12}
              value={cellPixels}
              onChange={(e) => setCellPixels(Math.max(2, Math.min(12, Number(e.target.value) || 6)))}
            />
          </label>
        </div>

        <label className="field" style={{ marginTop: '0.75rem' }}>
          <span>Sample Payload Text</span>
          <input
            type="text"
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            placeholder="Enter test payload bytes..."
          />
        </label>

        {errorMessage && (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        )}
      </section>

      <section className="panel" aria-labelledby="preview-heading">
        <h3 id="preview-heading">Rendered Symbol</h3>
        <div className="symbol-preview-wrap">
          <canvas
            ref={canvasRef}
            className="symbol-canvas"
            aria-label="Rendered QR Native symbol"
          />
        </div>

        {encodedSymbol && (
          <div className="diagnostics-grid">
            <div>
              <strong>QR Version:</strong> {encodedSymbol.version}
            </div>
            <div>
              <strong>EC Level:</strong> {encodedSymbol.errorCorrectionLevel}
            </div>
            <div>
              <strong>Matrix:</strong> {encodedSymbol.moduleCount} × {encodedSymbol.moduleCount}
            </div>
            <div>
              <strong>QDTP Frame Bytes:</strong> {encodedSymbol.payloadBytes} B
            </div>
            <div>
              <strong>Encode Time:</strong> {encodedSymbol.encodeDurationMs.toFixed(2)} ms
            </div>
          </div>
        )}

        <div style={{ marginTop: '1rem' }}>
          <button
            type="button"
            className="btn-primary"
            onClick={handleDownloadPng}
            disabled={!encodedSymbol}
          >
            Download PNG
          </button>
        </div>
      </section>
    </div>
  );
}
