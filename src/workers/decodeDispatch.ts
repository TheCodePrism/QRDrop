import { qrNativeProfile } from '../core/profiles/qr-native';
import { qdvColor4Profile, qdvMonoProfile } from '../core/profiles/qd-vision';
import type {
  OpticalDecodeResult,
  OpticalProfile,
  PixelImageData,
  VisionProfileId,
} from '../core/profiles/types';
import { cropCenterSquareRoi } from '../core/vision/geometry/roiCrop';

export interface DecodeWorkerRequest {
  readonly version: 1;
  readonly requestId: number;
  readonly profileId: VisionProfileId;
  readonly width: number;
  readonly height: number;
  readonly roiRatio: number;
  readonly buffer: ArrayBuffer;
}

export interface DecodeWorkerResponse {
  readonly version: 1;
  readonly requestId: number;
  readonly result: OpticalDecodeResult;
}

const PROFILE_REGISTRY: Partial<Record<VisionProfileId, OpticalProfile>> = {
  'qr-native': qrNativeProfile,
  'qdv-mono': qdvMonoProfile,
  'qdv-color4': qdvColor4Profile,
};

export function executeDecodeRequest(req: DecodeWorkerRequest): DecodeWorkerResponse {
  const profile = PROFILE_REGISTRY[req.profileId];
  if (!profile) {
    return {
      version: 1,
      requestId: req.requestId,
      result: {
        status: 'unsupported-version',
        decodeDurationMs: 0,
        errorMessage: `Profile "${req.profileId}" is not supported in worker decoder`,
        diagnostics: { profileId: req.profileId },
      },
    };
  }

  const fullImage: PixelImageData = {
    width: req.width,
    height: req.height,
    data: new Uint8ClampedArray(req.buffer),
  };

  const cropped =
    req.roiRatio < 1 ? cropCenterSquareRoi(fullImage, req.roiRatio).image : fullImage;

  const result = profile.decode(cropped);
  return {
    version: 1,
    requestId: req.requestId,
    result,
  };
}
