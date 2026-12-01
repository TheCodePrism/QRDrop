import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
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
  listCameraDevices,
  startCameraStream,
  stopCameraStream,
  type CameraDeviceInfo,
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function TransferPage() {
  const [mode, setMode] = useState<'send' | 'receive'>('send');
  const [profileId, setProfileId] = useState<TransferProfileId>('qr-native');
  const [chunkSize, setChunkSize] = useState<number>(220);
  const [intervalMs, setIntervalMs] = useState<number>(300);
  const [isDragging, setIsDragging] = useState(false);

  // Sender state
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    bytes: Uint8Array;
  }>({
    name: 'hello-qrdrop.txt',
    mimeType: 'text/plain',
    bytes: new TextEncoder().encode(
      'QRDrop optical file transfer test payload — verified locally by SHA-256.',
    ),
  });
  const [sequence, setSequence] = useState<BuiltTransferSequence | null>(null);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [currentFrameIdx, setCurrentFrameIdx] = useState(0);
  const [framesDisplayed, setFramesDisplayed] = useState(0);
  const [cyclesCompleted, setCyclesCompleted] = useState(0);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Receiver state
  const storeRef = useRef(new IndexedDbChunkStore());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<DecodeWorkerClient | null>(null);

  const [cameraDevices, setCameraDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isReceivingCamera, setIsReceivingCamera] = useState(false);
  const [rxTransferId, setRxTransferId] = useState<string | null>(null);
  const [rxFileName, setRxFileName] = useState<string | null>(null);
  const [rxReceivedCount, setRxReceivedCount] = useState(0);
  const [rxTotalChunks, setRxTotalChunks] = useState(0);
  const [rxMissing, setRxMissing] = useState<number[]>([]);
  const [rxStatus, setRxStatus] = useState<string>('Ready to scan');
  const [verifiedFile, setVerifiedFile] = useState<Extract<
    VerifyAssembleResult,
    { ok: true }
  > | null>(null);

  useEffect(() => {
    workerRef.current = new DecodeWorkerClient();
    void listCameraDevices()
      .then(setCameraDevices)
      .catch(() => {
        // Ignore before permission granted
      });

    return () => {
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      workerRef.current?.dispose();
      workerRef.current = null;
    };
  }, []);

  function handleProfileChange(nextProfile: TransferProfileId) {
    setProfileId(nextProfile);
    if (nextProfile === 'qdv-mono' && chunkSize > 128) {
      setChunkSize(128);
    } else if (nextProfile === 'qr-native' && chunkSize === 128) {
      setChunkSize(220);
    }
  }

  // Render active sender frame onto canvas
  useEffect(() => {
    if (!sequence || sequence.cycleFrames.length === 0) {
      return;
    }
    const frameBytes = sequence.cycleFrames[currentFrameIdx % sequence.cycleFrames.length]!;
    const profile = PROFILE_MAP[profileId];
    try {
      const symbol = profile.encode(frameBytes, {
        cellPixels: 6,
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

  async function loadFile(file: File) {
    const buf = await file.arrayBuffer();
    setSelectedFile({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      bytes: new Uint8Array(buf),
    });
    setSequence(null);
    setIsTransmitting(false);
  }

  async function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      await loadFile(file);
    }
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      await loadFile(file);
    }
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

  const ingestDecodedBytes = useCallback(
    async (payload: Uint8Array) => {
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
          setRxFileName(transfer.fileName);
          setRxTotalChunks(transfer.totalChunks);
          setRxMissing(await getMissingChunkIndices(outcome.transferId, store));
          if (transfer.totalChunks === 0) {
            const verified = await verifyAndAssembleTransfer(outcome.transferId, store);
            if (verified.ok) {
              setVerifiedFile(verified);
              setRxStatus(`Verified 0-byte file (${verified.sha256Hex.slice(0, 12)}...)`);
            }
          } else {
            setRxStatus(`Receiving "${transfer.fileName}" (${transfer.totalChunks} chunks)`);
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
          setRxStatus(`Receiving ${outcome.receivedCount} of ${outcome.totalChunks} chunks...`);
        }
      } else if (outcome.kind === 'chunk-conflict' || outcome.kind === 'chunk-rejected') {
        setRxStatus(`Rejected: ${outcome.reason}`);
      }
    },
    [stopCamera],
  );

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
      const stream = await startCameraStream(selectedCameraId || undefined);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraDevices(await listCameraDevices());
      setIsReceivingCamera(true);
      setRxStatus('Point camera at the sender screen...');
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

  const rxPercent = rxTotalChunks > 0 ? Math.round((rxReceivedCount / rxTotalChunks) * 100) : 0;

  return (
    <div className="stack">
      <section className="panel" aria-labelledby="transfer-heading">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div>
            <h2 id="transfer-heading" style={{ marginBottom: '0.25rem' }}>
              Optical File Transfer
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Transfer files screen-to-camera with no Wi-Fi, Bluetooth, or server.
            </p>
          </div>

          <div className="segmented" role="group" aria-label="Transfer direction">
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={mode === 'send'}
              onClick={() => {
                stopCamera();
                setMode('send');
              }}
            >
              Send File
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={mode === 'receive'}
              onClick={() => {
                setIsTransmitting(false);
                setMode('receive');
              }}
            >
              Receive File
            </button>
          </div>
        </div>
      </section>

      {mode === 'send' ? (
        <section className="panel" aria-labelledby="send-heading">
          <h3 id="send-heading">Send a File</h3>

          <div
            className={isDragging ? 'dropzone dropzone-active' : 'dropzone'}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              void handleDrop(e);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => {
                void handleFileInput(e);
              }}
              className="sr-only"
            />
            <div>
              <strong>{selectedFile.name}</strong> ({formatFileSize(selectedFile.bytes.length)})
            </div>
            <div className="muted">Drop any file here or click to choose another file</div>
          </div>

          <div className="form-grid" style={{ marginTop: '1rem', marginBottom: '1rem' }}>
            <label className="field">
              <span>Optical Format</span>
              <select
                value={profileId}
                onChange={(e) => handleProfileChange(e.target.value as TransferProfileId)}
                disabled={isTransmitting}
              >
                <option value="qr-native">Standard QR (Recommended for Phones)</option>
                <option value="qdv-mono">QD-Vision Mono (Experimental · Flat)</option>
                <option value="qdv-color4">QD-Vision Color4 (Experimental · 4-Color)</option>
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
                  setChunkSize(Math.max(16, Math.min(512, Number(e.target.value) || 220)))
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
                  setIntervalMs(Math.max(100, Math.min(2000, Number(e.target.value) || 300)))
                }
              />
            </label>
          </div>

          <div className="actions-row" style={{ marginBottom: '1rem' }}>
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
                  <strong>Frame in Cycle:</strong> {currentFrameIdx + 1} /{' '}
                  {sequence.cycleFrames.length}
                </div>
                <div>
                  <strong>Frames Displayed (not receiver-confirmed):</strong> {framesDisplayed}
                </div>
                <div>
                  <strong>Cycles Sent:</strong> {cyclesCompleted}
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
          <h3 id="receive-heading">Receive a File</h3>

          <div className="form-grid" style={{ marginBottom: '0.75rem' }}>
            <label className="field">
              <span>Optical Format</span>
              <select
                value={profileId}
                onChange={(e) => handleProfileChange(e.target.value as TransferProfileId)}
                disabled={isReceivingCamera}
              >
                <option value="qr-native">Standard QR (Recommended for Phones)</option>
                <option value="qdv-mono">QD-Vision Mono (Experimental · Flat)</option>
                <option value="qdv-color4">QD-Vision Color4 (Experimental · 4-Color)</option>
              </select>
            </label>

            {cameraDevices.length > 0 && (
              <label className="field">
                <span>Camera</span>
                <select
                  value={selectedCameraId}
                  onChange={(e) => setSelectedCameraId(e.target.value)}
                  disabled={isReceivingCamera}
                >
                  <option value="">Default (Rear Camera)</option>
                  {cameraDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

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

          <div className="camera-preview-wrap" style={{ marginBottom: '1rem', position: 'relative' }}>
            <video ref={videoRef} className="camera-video" muted playsInline />
            {isReceivingCamera && <div className="camera-guide" aria-hidden="true" />}
            <canvas ref={rxCanvasRef} className="sr-only" aria-hidden="true" />
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={rxPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="progress-fill" style={{ width: `${rxPercent}%` }} />
          </div>

          <div className="diagnostics-grid">
            <div>
              <strong>Status:</strong> {rxStatus}
            </div>
            <div>
              <strong>File:</strong> {rxFileName ?? '—'}
            </div>
            <div>
              <strong>Chunks:</strong> {rxReceivedCount} / {rxTotalChunks} ({rxPercent}%)
            </div>
            <div>
              <strong>Missing:</strong>{' '}
              {rxMissing.length === 0 ? 'None' : rxMissing.slice(0, 8).join(', ')}
            </div>
            {rxTransferId && (
              <div>
                <strong>Transfer ID:</strong> <code>{rxTransferId}</code>
              </div>
            )}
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
