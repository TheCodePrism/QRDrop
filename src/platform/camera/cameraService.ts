export interface CameraDeviceInfo {
  readonly deviceId: string;
  readonly label: string;
}

export type CameraErrorCode =
  | 'INSECURE_CONTEXT'
  | 'UNSUPPORTED_BROWSER'
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA_FOUND'
  | 'CAMERA_BUSY'
  | 'UNKNOWN_ERROR';

export class CameraAccessError extends Error {
  readonly code: CameraErrorCode;

  constructor(code: CameraErrorCode, message: string) {
    super(message);
    this.name = 'CameraAccessError';
    this.code = code;
  }
}

export function ensureCameraSupported(): void {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    throw new CameraAccessError(
      'INSECURE_CONTEXT',
      'Camera access requires HTTPS or localhost.',
    );
  }
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new CameraAccessError(
      'UNSUPPORTED_BROWSER',
      'This browser does not support navigator.mediaDevices.getUserMedia.',
    );
  }
}

export async function listCameraDevices(): Promise<CameraDeviceInfo[]> {
  ensureCameraSupported();
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === 'videoinput')
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Camera ${index + 1}`,
    }));
}

export async function startCameraStream(deviceId?: string): Promise<MediaStream> {
  ensureCameraSupported();

  const videoConstraints: MediaTrackConstraints = deviceId
    ? { deviceId: { exact: deviceId } }
    : { facingMode: { ideal: 'environment' } };

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });
  } catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new CameraAccessError(
          'PERMISSION_DENIED',
          'Camera permission was denied. Allow camera access in browser settings and retry.',
        );
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        throw new CameraAccessError(
          'NO_CAMERA_FOUND',
          'No camera device was found on this device.',
        );
      }
      if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        throw new CameraAccessError(
          'CAMERA_BUSY',
          'The camera is currently in use by another application or tab.',
        );
      }
    }
    throw new CameraAccessError(
      'UNKNOWN_ERROR',
      err instanceof Error ? err.message : 'Failed to start camera stream.',
    );
  }
}

export function stopCameraStream(stream: MediaStream | null): void {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
