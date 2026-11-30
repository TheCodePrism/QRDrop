export type VisionProfileId = 'qr-native' | 'qdv-mono' | 'qdv-color4' | 'qdv-hybrid';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export interface PixelImageData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export type VisionDecodeStatus =
  | 'success'
  | 'not-found'
  | 'geometry-error'
  | 'header-error'
  | 'unsupported-version'
  | 'calibration-error'
  | 'fec-error'
  | 'payload-error';

export interface OpticalEncodeOptions {
  readonly cellPixels?: number;
  readonly quietZoneModules?: number;
  readonly errorCorrectionLevel?: QrErrorCorrectionLevel;
}

export interface OpticalEncodedSymbol {
  readonly profile: VisionProfileId;
  readonly moduleCount: number;
  readonly quietZoneModules: number;
  readonly cellPixels: number;
  /** Row-major 0/1 (or multi-state) module values */
  readonly modules: Uint8Array;
  readonly payloadBytes: number;
  readonly version: number;
  readonly errorCorrectionLevel?: QrErrorCorrectionLevel;
  readonly encodeDurationMs: number;
  readonly diagnostics: Record<string, number | string | boolean>;
}

export interface OpticalDecodeResult {
  readonly status: VisionDecodeStatus;
  readonly payload?: Uint8Array;
  readonly erasureCount?: number;
  readonly correctedSymbolCount?: number;
  readonly orientationDegrees?: 0 | 90 | 180 | 270;
  readonly confidence?: number;
  readonly decodeDurationMs: number;
  readonly errorMessage?: string;
  readonly diagnostics: Record<string, number | string | boolean>;
}

export interface OpticalProfile {
  readonly id: VisionProfileId;
  readonly label: string;
  readonly isStandardQr: boolean;
  encode(payload: Uint8Array, options?: OpticalEncodeOptions): OpticalEncodedSymbol;
  render(symbol: OpticalEncodedSymbol): PixelImageData;
  decode(image: PixelImageData): OpticalDecodeResult;
}
