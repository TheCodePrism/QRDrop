import { encodeDataFrame, parseFrame } from '../../core/protocol';
import { qrNativeProfile } from '../../core/profiles/qr-native';
import { qdvColor4Profile, qdvMonoProfile } from '../../core/profiles/qd-vision';
import type { OpticalProfile, VisionProfileId } from '../../core/profiles/types';
import type {
  BenchmarkRunRecord,
  RawFrameObservation,
} from '../metrics/benchmarkMetrics';

export interface SoftwareBenchmarkConfig {
  readonly experimentId: string;
  readonly profileId: VisionProfileId;
  readonly payloadBytes: number;
  readonly sampleCount: number;
  readonly cellPixels: number;
}

const PROFILE_REGISTRY: Partial<Record<VisionProfileId, OpticalProfile>> = {
  'qr-native': qrNativeProfile,
  'qdv-mono': qdvMonoProfile,
  'qdv-color4': qdvColor4Profile,
};

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function runSoftwareBenchmark(config: SoftwareBenchmarkConfig): BenchmarkRunRecord {
  const profile = PROFILE_REGISTRY[config.profileId];
  if (!profile) {
    throw new Error(`Profile "${config.profileId}" is not implemented for benchmarking`);
  }
  if (config.sampleCount < 1 || config.sampleCount > 200) {
    throw new Error(`sampleCount ${config.sampleCount} must be between 1 and 200`);
  }
  if (config.payloadBytes < 1 || config.payloadBytes > 512) {
    throw new Error(`payloadBytes ${config.payloadBytes} must be between 1 and 512`);
  }

  const observations: RawFrameObservation[] = [];

  for (let i = 0; i < config.sampleCount; i++) {
    const chunkPayload = new Uint8Array(config.payloadBytes);
    for (let b = 0; b < chunkPayload.length; b++) {
      chunkPayload[b] = (b * 17 + i) & 0xff;
    }

    const qdtpFrame = encodeDataFrame({
      transferId: 0x0102030405060708n,
      frameIndex: i + 1,
      chunkIndex: i,
      chunkPayload,
    });

    const symbol = profile.encode(qdtpFrame, {
      cellPixels: config.cellPixels,
      quietZoneModules: 4,
      errorCorrectionLevel: 'M',
    });
    const rendered = profile.render(symbol);
    const decoded = profile.decode(rendered);

    let byteExactMatch = false;
    if (decoded.status === 'success' && decoded.payload) {
      const parsed = parseFrame(decoded.payload);
      byteExactMatch = parsed.ok && bytesEqual(decoded.payload, qdtpFrame);
    }

    observations.push({
      attemptIndex: i,
      profileId: config.profileId,
      payloadBytes: qdtpFrame.length,
      encodeDurationMs: symbol.encodeDurationMs,
      decodeDurationMs: decoded.decodeDurationMs,
      status: decoded.status,
      byteExactMatch,
      erasureCount: decoded.erasureCount ?? 0,
    });
  }

  return {
    id: `${config.experimentId}-${config.profileId}-${Date.now()}`,
    experimentId: config.experimentId,
    createdAt: Date.now(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node-test',
    profileId: config.profileId,
    payloadBytes: config.payloadBytes,
    sampleCount: config.sampleCount,
    cellPixels: config.cellPixels,
    observations,
  };
}
