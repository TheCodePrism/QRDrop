import { useEffect, useRef, useState } from 'react';
import { FrameType, parseFrame, type ParseFrameResult } from '../core/protocol';
import type { OpticalDecodeResult, VisionProfileId } from '../core/profiles/types';
import {
  CameraAccessError,
  listCameraDevices,
  startCameraStream,
  stopCameraStream,
  type CameraDeviceInfo,
} from '../platform/camera/cameraService';
import { DecodeWorkerClient } from '../platform/workers/decodeWorkerClient';

const SCAN_INTERVAL_MS = 200;

export function CameraLabPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<DecodeWorkerClient | null>(null);

  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [profileId, setProfileId] = useState<VisionProfileId>('qr-native');
  const [roiRatio, setRoiRatio] = useState<number>(0.75);
  const [isScanning, setIsScanning] = useState(false);
  const [captureResolution, setCaptureResolution] = useState<string>('—');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastOptical, setLastOptical] = useState<OpticalDecodeResult | null>(null);
  const [lastQdtp, setLastQdtp] = useState<ParseFrameResult | null>(null);
  const [attemptCount, setAttemptCount] = useState(0);
  const [successCount, setSuccessCount] = useState(0);

  function stopCamera() {
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsScanning(false);
    setCaptureResolution('—');
  }

  useEffect(() => {
    workerRef.current = new DecodeWorkerClient();

    void listCameraDevices()
      .then((list) => {
        setDevices(list);
      })
      .catch(() => {
        // Ignore enumeration errors before permission is granted
      });

    return () => {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      workerRef.current?.dispose();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isScanning) {
      return;
    }

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const worker = workerRef.current;
      if (
        !video ||
        !canvas ||
        !worker ||
        worker.isBusy ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        return;
      }

      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width === 0 || height === 0) {
        return;
      }

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        return;
      }

      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);

      void worker
        .decode(
          { width: imageData.width, height: imageData.height, data: imageData.data },
          profileId,
          roiRatio,
        )
        .then((optical) => {
          setAttemptCount((c) => c + 1);
          setLastOptical(optical);

          if (optical.status === 'success' && optical.payload) {
            setSuccessCount((s) => s + 1);
            setLastQdtp(parseFrame(optical.payload));
          }
        });
    }, SCAN_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [isScanning, profileId, roiRatio]);

  async function handleStartCamera() {
    setErrorMessage(null);
    stopCamera();

    try {
      const stream = await startCameraStream(selectedDeviceId || undefined);
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings();
      if (settings?.width && settings?.height) {
        setCaptureResolution(
          `${settings.width}×${settings.height}${settings.frameRate ? ` @ ${Math.round(settings.frameRate)}fps` : ''}`,
        );
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const updatedDevices = await listCameraDevices();
      setDevices(updatedDevices);
      setIsScanning(true);
    } catch (err) {
      stopCamera();
      if (err instanceof CameraAccessError) {
        setErrorMessage(`${err.code}: ${err.message}`);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to start camera');
      }
    }
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="camera-lab-heading">
        <h2 id="camera-lab-heading">Camera Lab — Physical Channel Scanner</h2>
        <p className="muted">
          Throttled Web Worker decoding with center ROI cropping. Camera frames stay local and
          tracks stop automatically when leaving this page. Background scanning while suspended is
          not guaranteed.
        </p>

        <div className="form-grid" style={{ marginBottom: '0.75rem' }}>
          <label className="field">
            <span>Camera Device</span>
            <select
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              disabled={isScanning}
            >
              <option value="">Default (environment-facing preferred)</option>
              {devices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Optical Profile</span>
            <select
              value={profileId}
              onChange={(e) => setProfileId(e.target.value as VisionProfileId)}
            >
              <option value="qr-native">QR Native (Baseline)</option>
              <option value="qdv-mono">QD-Vision Mono (v1 · 41×41)</option>
              <option value="qdv-color4">QD-Vision Color4 (v1 · 41×41)</option>
            </select>
          </label>

          <label className="field">
            <span>Center ROI Crop</span>
            <select
              value={roiRatio}
              onChange={(e) => setRoiRatio(Number(e.target.value))}
            >
              <option value={0.5}>50% Center Square</option>
              <option value={0.75}>75% Center Square</option>
              <option value={1}>100% Full Frame</option>
            </select>
          </label>
        </div>

        <div className="actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              void handleStartCamera();
            }}
            disabled={isScanning}
          >
            Start Camera
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={stopCamera}
            disabled={!isScanning}
          >
            Stop Camera
          </button>
        </div>

        {errorMessage && (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="camera-preview-wrap" style={{ marginTop: '1rem', position: 'relative' }}>
          <video ref={videoRef} className="camera-video" muted playsInline />
          <canvas ref={canvasRef} className="sr-only" aria-hidden="true" />
        </div>
      </section>

      <section className="panel" aria-labelledby="camera-diag-heading">
        <h3 id="camera-diag-heading">Live Scan Diagnostics</h3>
        <div className="diagnostics-grid">
          <div>
            <strong>Status:</strong> {isScanning ? 'Scanning (Worker)' : 'Idle'}
          </div>
          <div>
            <strong>Capture Resolution:</strong> {captureResolution}
          </div>
          <div>
            <strong>Attempts / Successes:</strong> {attemptCount} / {successCount}
          </div>
          <div>
            <strong>Last Optical Result:</strong> {lastOptical?.status ?? 'none'}
          </div>
          <div>
            <strong>Last Decode Time:</strong>{' '}
            {lastOptical ? `${lastOptical.decodeDurationMs.toFixed(2)} ms` : '—'}
          </div>
          <div>
            <strong>Erasures:</strong> {lastOptical?.erasureCount ?? 0}
          </div>
        </div>

        {lastQdtp && lastQdtp.ok && (
          <div className="card" style={{ marginTop: '1rem' }}>
            <h4 className="card-title">Last Valid QDTP Frame</h4>
            <div className="diagnostics-grid">
              <div>
                <strong>Frame Type:</strong> 0x{lastQdtp.frame.frameType.toString(16)}
              </div>
              <div>
                <strong>Frame Index:</strong> {lastQdtp.frame.header.frameIndex}
              </div>
              {lastQdtp.frame.frameType === FrameType.DATA && (
                <div>
                  <strong>Chunk Index:</strong> {lastQdtp.frame.body.chunkIndex} (
                  {lastQdtp.frame.body.chunkLength} B)
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
