import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { CarrierProfile, parseFrame } from '../core/protocol';
import { qrNativeProfile } from '../core/profiles/qr-native';
import { qdvColor4Profile, qdvMonoProfile } from '../core/profiles/qd-vision';
import type { OpticalProfile, VisionProfileId } from '../core/profiles/types';
import {
  buildTransferSequence,
  type BuiltTransferSequence,
} from '../core/transfer/chunker';
import {
  collectDecodedFrame,
  getMissingChunkIndices,
} from '../core/transfer/collector';
import {
  verifyAndAssembleTransfer,
  type VerifyAssembleResult,
} from '../core/transfer/reassembler';
import { IndexedDbChunkStore } from '../platform/storage/transferStore';
import { saveVerifiedFile } from '../platform/download/fileDownload';
import {
  CameraAccessError,
  startCameraStream,
  stopCameraStream,
} from '../platform/camera/cameraService';
import { DecodeWorkerClient } from '../platform/workers/decodeWorkerClient';

type TransferProfileId = 'qr-native' | 'qdv-mono' | 'qdv-color4';

const PROFILE_MAP: Record<TransferProfileId, OpticalProfile> = {
  'qr-native': qrNativeProfile,
  'qdv-mono': qdvMonoProfile,
  'qdv-color4': qdvColor4Profile,
};

const CARRIER_ID_MAP: Record<TransferProfileId, 1 | 2 | 3> = {
  'qr-native': CarrierProfile.QR_NATIVE,
  'qdv-mono': CarrierProfile.QD_VISION_MONO,
  'qdv-color4': CarrierProfile.QD_VISION_COLOR4,
};

export function TransferPage() {
  const [mode, setMode] = useState<'send' | 'receive'>('send');
  const [profileId, setProfileId] = useState<TransferProfileId>('qr-native');
  const [chunkSize, setChunkSize] = useState<number>(128);
  const [intervalMs, setIntervalMs] = useState<number>(350);

  // Sender state
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    bytes: Uint8Array;
  }>({
    name: 'hello-qrdrop.txt',
    mimeType: 'text/plain',
    bytes: new TextEncoder().encode(
      'QD-Vision Lab optical file transfer test payload — verified by SHA-256.',
    ),
  });
  const [sequence, setSequence] = useState<BuiltTransferSequence | null>(null);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [currentFrameIdx, setCurrentFrameIdx] = useState(0);
  const [framesDisplayed, setFramesDisplayed] = useState(0);
  const [cyclesCompleted, setCyclesCompleted] = useState(0);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Receiver state
  const storeRef = useRef(new IndexedDbChunkStore());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<DecodeWorkerClient | null>(null);

  const [isReceivingCamera, setIsReceivingCamera] = useState(false);
  const [rxTransferId, setRxTransferId] = useState<string | null>(null);
  const [rxReceivedCount, setRxReceivedCount] = useState(0);
  const [rxTotalChunks, setRxTotalChunks] = useState(0);
  const [rxMissing, setRxMissing] = useState<number[]>([]);
  const [rxStatus, setRxStatus] = useState<string>('Idle');
  const [verifiedFile, setVerifiedFile] = useState<Extract<
    VerifyAssembleResult,
    { ok: true }
  > | null>(null);

  useEffect(() => {
    workerRef.current = new DecodeWorkerClient();
    return () => {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      workerRef.current?.dispose();
      workerRef.current = null;
    };
  }, []);

  // Render active sender frame onto canvas
  useEffect(() => {
    if (!sequence || sequence.cycleFrames.length === 0) {
      return;
    }
    const frameBytes = sequence.cycleFrames[currentFrameIdx % sequence.cycleFrames.length]!;
    const profile = PROFILE_MAP[profileId];
    try {
      const symbol = profile.encode(frameBytes, {
        cellPixels: 5,
        quietZoneModules: 4,
        errorCorrectionLevel: 'M',
      });
      const img = profile.render(symbol);
      const canvas = sendCanvasRef.current;
      if (canvas) {
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const imageData = ctx.createImageData(img.width, img.height);
          imageData.data.set(img.data);
          ctx.putImageData(imageData, 0, 0);
        }
      }
      setSendError(null);
    } catch (err) {
      setIsTransmitting(false);
      setSendError(err instanceof Error ? err.message : 'Failed to encode optical frame');
    }
  }, [sequence, currentFrameIdx, profileId]);

  // Sender repeating loop
  useEffect(() => {
    if (!isTransmitting || !sequence || sequence.cycleFrames.length === 0) {
      return;
    }
    const total = sequence.cycleFrames.length;
    const timer = window.setInterval(() => {
      setCurrentFrameIdx((prev) => {
        const next = (prev + 1) % total;
        if (next === 0) {
          setCyclesCompleted((c) => c + 1);
        }
        return next;
      });
      setFramesDisplayed((f) => f + 1);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isTransmitting, sequence, intervalMs]);

  async function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    setSelectedFile({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      bytes: new Uint8Array(buf),
    });
    setSequence(null);
    setIsTransmitting(false);
  }

  async function handleStartTransmit() {
    setSendError(null);
    try {
      const built = await buildTransferSequence({
        fileName: selectedFile.name,
        mimeType: selectedFile.mimeType,
        bytes: selectedFile.bytes,
        chunkSize,
        carrierProfile: CARRIER_ID_MAP[profileId],
      });
      setSequence(built);
      setCurrentFrameIdx(0);
      setFramesDisplayed(1);
      setCyclesCompleted(0);
      setIsTransmitting(true);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to prepare transfer');
    }
  }

  const stopCamera = useCallback(() => {
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsReceivingCamera(false);
  }, []);

  const ingestDecodedBytes = useCallback(async (payload: Uint8Array) => {
    const parsed = parseFrame(payload);
    if (!parsed.ok) {
      setRxStatus(`QDTP error (${parsed.error.code}): ${parsed.error.message}`);
      return;
    }
    const store = storeRef.current;
    const outcome = await collectDecodedFrame(parsed.frame, store);
    if (outcome.kind === 'manifest-accepted') {
      const transfer = await store.getTransfer(outcome.transferId);
      setRxTransferId(outcome.transferId);
      if (transfer) {
        setRxTotalChunks(transfer.totalChunks);
        setRxMissing(await getMissingChunkIndices(outcome.transferId, store));
        if (transfer.totalChunks === 0) {
          const verified = await verifyAndAssembleTransfer(outcome.transferId, store);
          if (verified.ok) {
            setVerifiedFile(verified);
            setRxStatus(`Verified 0-byte file (${verified.sha256Hex.slice(0, 12)}...)`);
          }
        } else {
          setRxStatus(`Manifest accepted for "${transfer.fileName}" (${transfer.totalChunks} chunks)`);
        }
      }
    } else if (outcome.kind === 'chunk-accepted' || outcome.kind === 'chunk-duplicate') {
      setRxTransferId(outcome.transferId);
      setRxReceivedCount(outcome.receivedCount);
      setRxTotalChunks(outcome.totalChunks);
      setRxMissing(await getMissingChunkIndices(outcome.transferId, store));
      if (outcome.isComplete) {
        const verified = await verifyAndAssembleTransfer(outcome.transferId, store);
        if (verified.ok) {
          setVerifiedFile(verified);
          setRxStatus(`Verified SHA-256 (${verified.sha256Hex.slice(0, 16)}...)`);
          stopCamera();
        } else {
          setRxStatus(`Verification failed: ${verified.message}`);
        }
      } else {
        setRxStatus(`Received ${outcome.receivedCount}/${outcome.totalChunks} chunks`);
      }
    } else if (outcome.kind === 'chunk-conflict' || outcome.kind === 'chunk-rejected') {
      setRxStatus(`Rejected: ${outcome.reason}`);
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!isReceivingCamera) {
      return;
    }
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = rxCanvasRef.current;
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
      if (width === 0 || height === 0) return;

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);

      void worker
        .decode(
          { width: imageData.width, height: imageData.height, data: imageData.data },
          profileId as VisionProfileId,
          0.85,
        )
        .then((optical) => {
          if (optical.status === 'success' && optical.payload) {
            void ingestDecodedBytes(optical.payload);
          }
        });
    }, 200);

    return () => window.clearInterval(timer);
  }, [isReceivingCamera, profileId, ingestDecodedBytes]);

  async function handleStartCameraReceive() {
    setVerifiedFile(null);
    setRxStatus('Starting camera...');
    try {
      const stream = await startCameraStream();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsReceivingCamera(true);
      setRxStatus('Scanning for optical QDTP frames...');
    } catch (err) {
      stopCamera();
      setRxStatus(
        err instanceof CameraAccessError
          ? `${err.code}: ${err.message}`
          : 'Unable to start camera',
      );
    }
  }

  async function handleSoftwareEndToEndTest() {
    setVerifiedFile(null);
    const built = await buildTransferSequence({
      fileName: selectedFile.name,
      mimeType: selectedFile.mimeType,
      bytes: selectedFile.bytes,
      chunkSize,
      carrierProfile: CARRIER_ID_MAP[profileId],
    });
    const profile = PROFILE_MAP[profileId];
    for (const frameBytes of built.cycleFrames) {
      const symbol = profile.encode(frameBytes, {
        cellPixels: 4,
        quietZoneModules: 4,
        errorCorrectionLevel: 'M',
      });
      const rendered = profile.render(symbol);
      const decoded = profile.decode(rendered);
      if (decoded.status === 'success' && decoded.payload) {
        await ingestDecodedBytes(decoded.payload);
      }
    }
  }

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="transfer-heading">
        <h2 id="transfer-heading">QDTP Optical File Transfer</h2>
        <p className="muted">
          One-way repeated optical sequence (<code>MANIFEST → DATA... → END</code>). All bytes
          stay local; received files are offered for download only after whole-file SHA-256
          verification.
        </p>

        <div className="actions-row">
          <button
            type="button"
            className={mode === 'send' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              stopCamera();
              setMode('send');
            }}
          >
            Send File
          </button>
          <button
            type="button"
            className={mode === 'receive' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              setIsTransmitting(false);
              setMode('receive');
            }}
          >
            Receive File
          </button>
        </div>
      </section>

      {mode === 'send' ? (
        <section className="panel" aria-labelledby="send-heading">
          <h3 id="send-heading">Sender — Optical Cycle</h3>
          <div className="form-grid" style={{ marginBottom: '0.75rem' }}>
            <label className="field">
              <span>Optical Profile</span>
              <select
                value={profileId}
                onChange={(e) => setProfileId(e.target.value as TransferProfileId)}
                disabled={isTransmitting}
              >
                <option value="qr-native">QR Native (Baseline)</option>
                <option value="qdv-mono">QD-Vision Mono (v1 · 41×41)</option>
                <option value="qdv-color4">QD-Vision Color4 (v1 · 41×41)</option>
              </select>
            </label>

            <label className="field">
              <span>Chunk Size (bytes)</span>
              <input
                type="number"
                min={16}
                max={512}
                value={chunkSize}
                onChange={(e) =>
                  setChunkSize(Math.max(16, Math.min(512, Number(e.target.value) || 128)))
                }
                disabled={isTransmitting}
              />
            </label>

            <label className="field">
              <span>Frame Interval (ms)</span>
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={intervalMs}
                onChange={(e) =>
                  setIntervalMs(Math.max(100, Math.min(2000, Number(e.target.value) || 350)))
                }
              />
            </label>
          </div>

          <div className="actions-row" style={{ marginBottom: '1rem' }}>
            <label className="btn-secondary file-upload-label">
              <span>Choose File ({selectedFile.name}, {selectedFile.bytes.length} B)</span>
              <input
                type="file"
                onChange={(e) => {
                  void handleFileInput(e);
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                void handleStartTransmit();
              }}
              disabled={isTransmitting}
            >
              Start Optical Transmit
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsTransmitting(false)}
              disabled={!isTransmitting}
            >
              Stop
            </button>
          </div>

          {sendError && (
            <p className="error-banner" role="alert">
              {sendError}
            </p>
          )}

          {sequence && (
            <>
              <div className="symbol-preview-wrap">
                <canvas
                  ref={sendCanvasRef}
                  className="symbol-canvas"
                  aria-label="Transmitted optical frame"
                />
              </div>
              <div className="diagnostics-grid">
                <div>
                  <strong>Frames Displayed (not receiver-confirmed):</strong> {framesDisplayed}
                </div>
                <div>
                  <strong>Cycles Sent:</strong> {cyclesCompleted}
                </div>
                <div>
                  <strong>Sequence Position:</strong> {currentFrameIdx + 1} /{' '}
                  {sequence.cycleFrames.length}
                </div>
                <div>
                  <strong>Total Chunks:</strong> {sequence.totalChunks}
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        <section className="panel" aria-labelledby="receive-heading">
          <h3 id="receive-heading">Receiver — Collect &amp; Verify</h3>
          <div className="actions-row" style={{ marginBottom: '1rem' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                void handleStartCameraReceive();
              }}
              disabled={isReceivingCamera}
            >
              Start Camera Scan
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={stopCamera}
              disabled={!isReceivingCamera}
            >
              Stop Camera
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                void handleSoftwareEndToEndTest();
              }}
            >
              Simulate Software File Transfer
            </button>
          </div>

          <div className="camera-preview-wrap" style={{ marginBottom: '1rem' }}>
            <video ref={videoRef} className="camera-video" muted playsInline />
            <canvas ref={rxCanvasRef} className="sr-only" aria-hidden="true" />
          </div>

          <div className="diagnostics-grid">
            <div>
              <strong>Status:</strong> {rxStatus}
            </div>
            <div>
              <strong>Transfer ID:</strong> {rxTransferId ?? '—'}
            </div>
            <div>
              <strong>Chunks Received:</strong> {rxReceivedCount} / {rxTotalChunks}
            </div>
            <div>
              <strong>Missing Chunks:</strong>{' '}
              {rxMissing.length === 0 ? 'None' : rxMissing.slice(0, 8).join(', ')}
            </div>
          </div>

          {verifiedFile && (
            <div style={{ marginTop: '1rem' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  void saveVerifiedFile(
                    verifiedFile.bytes,
                    verifiedFile.fileName,
                    verifiedFile.mimeType,
                  );
                }}
              >
                Download Verified File ({verifiedFile.fileName})
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
