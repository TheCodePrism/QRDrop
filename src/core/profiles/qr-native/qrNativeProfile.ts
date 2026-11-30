import QRCode from 'qrcode';
import {
  BinaryBitmap,
  ChecksumException,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  NotFoundException,
  QRCodeReader,
  RGBLuminanceSource,
  ResultMetadataType,
} from '@zxing/library';
import type {
  OpticalDecodeResult,
  OpticalEncodeOptions,
  OpticalEncodedSymbol,
  OpticalProfile,
  PixelImageData,
  QrErrorCorrectionLevel,
} from '../types';

const DEFAULT_CELL_PIXELS = 6;
const DEFAULT_QUIET_ZONE_MODULES = 4;
const DEFAULT_EC_LEVEL: QrErrorCorrectionLevel = 'M';

/**
 * Computes grayscale luminance array (1 byte per pixel) from RGBA ImageData
 * as expected by ZXing's RGBLuminanceSource.
 */
function rgbaToGrayscaleLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const pixelCount = width * height;
  const luminances = new Uint8ClampedArray(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    // Integer approximation of Rec. 601 luma
    luminances[i] = ((r * 77 + g * 150 + b * 29) >> 8) & 0xff;
  }
  return luminances;
}

function concatUint8Arrays(chunks: readonly Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function encodeQrNative(
  payload: Uint8Array,
  options: OpticalEncodeOptions = {},
): OpticalEncodedSymbol {
  if (payload.length === 0) {
    throw new Error('Cannot encode an empty payload into QR Native');
  }

  const start = performance.now();
  const ecLevel = options.errorCorrectionLevel ?? DEFAULT_EC_LEVEL;
  const cellPixels = options.cellPixels ?? DEFAULT_CELL_PIXELS;
  const quietZoneModules = options.quietZoneModules ?? DEFAULT_QUIET_ZONE_MODULES;

  if (!Number.isInteger(cellPixels) || cellPixels < 1) {
    throw new Error(`Invalid cellPixels: ${cellPixels}`);
  }
  if (!Number.isInteger(quietZoneModules) || quietZoneModules < 0) {
    throw new Error(`Invalid quietZoneModules: ${quietZoneModules}`);
  }

  const qr = QRCode.create([{ data: payload, mode: 'byte' }], {
    errorCorrectionLevel: ecLevel,
  });

  const moduleCount = qr.modules.size;
  const modules = new Uint8Array(qr.modules.data);
  const encodeDurationMs = performance.now() - start;

  return {
    profile: 'qr-native',
    moduleCount,
    quietZoneModules,
    cellPixels,
    modules,
    payloadBytes: payload.length,
    version: qr.version,
    errorCorrectionLevel: ecLevel,
    encodeDurationMs,
    diagnostics: {
      qrVersion: qr.version,
      errorCorrectionLevel: ecLevel,
      moduleCount,
      totalModules: moduleCount * moduleCount,
      quietZoneModules,
      cellPixels,
      payloadBytes: payload.length,
    },
  };
}

export function renderQrNative(symbol: OpticalEncodedSymbol): PixelImageData {
  const { moduleCount, quietZoneModules, cellPixels, modules } = symbol;
  const totalModulesPerSide = moduleCount + quietZoneModules * 2;
  const width = totalModulesPerSide * cellPixels;
  const height = width;
  const data = new Uint8ClampedArray(width * height * 4);

  // Fill white background (RGBA = 255, 255, 255, 255)
  data.fill(255);

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      const isDark = modules[row * moduleCount + col] === 1;
      if (!isDark) {
        continue;
      }

      const startY = (row + quietZoneModules) * cellPixels;
      const startX = (col + quietZoneModules) * cellPixels;

      for (let dy = 0; dy < cellPixels; dy++) {
        const yOffset = (startY + dy) * width;
        for (let dx = 0; dx < cellPixels; dx++) {
          const pxOffset = (yOffset + startX + dx) * 4;
          data[pxOffset] = 0;
          data[pxOffset + 1] = 0;
          data[pxOffset + 2] = 0;
          data[pxOffset + 3] = 255;
        }
      }
    }
  }

  return { width, height, data };
}

export function decodeQrNative(image: PixelImageData): OpticalDecodeResult {
  const start = performance.now();

  if (image.width <= 0 || image.height <= 0 || image.data.length !== image.width * image.height * 4) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage: 'Invalid image dimensions or RGBA buffer length',
      diagnostics: {
        width: image.width,
        height: image.height,
        bufferLength: image.data.length,
      },
    };
  }

  try {
    const luminances = rgbaToGrayscaleLuminance(image.data, image.width, image.height);
    const source = new RGBLuminanceSource(luminances, image.width, image.height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));

    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new QRCodeReader();
    const result = reader.decode(bitmap, hints);
    const decodeDurationMs = performance.now() - start;

    const metadata = result.getResultMetadata();
    const byteSegments = metadata?.get(ResultMetadataType.BYTE_SEGMENTS) as
      | Uint8Array[]
      | undefined;
    const ecLevel = metadata?.get(ResultMetadataType.ERROR_CORRECTION_LEVEL) as
      | string
      | undefined;

    let payload: Uint8Array;
    if (byteSegments && byteSegments.length > 0) {
      payload = concatUint8Arrays(byteSegments);
    } else {
      // Fallback if ZXing decoded text without BYTE_SEGMENTS
      payload = new TextEncoder().encode(result.getText());
    }

    return {
      status: 'success',
      payload,
      decodeDurationMs,
      diagnostics: {
        width: image.width,
        height: image.height,
        decodedBytes: payload.length,
        hasByteSegments: Boolean(byteSegments && byteSegments.length > 0),
        errorCorrectionLevel: ecLevel ?? 'unknown',
      },
    };
  } catch (err) {
    const decodeDurationMs = performance.now() - start;

    if (err instanceof NotFoundException) {
      return {
        status: 'not-found',
        decodeDurationMs,
        errorMessage: 'No QR Native symbol detected in image',
        diagnostics: { width: image.width, height: image.height },
      };
    }
    if (err instanceof ChecksumException) {
      return {
        status: 'fec-error',
        decodeDurationMs,
        errorMessage: 'QR Reed-Solomon checksum verification failed',
        diagnostics: { width: image.width, height: image.height },
      };
    }
    if (err instanceof FormatException) {
      return {
        status: 'header-error',
        decodeDurationMs,
        errorMessage: 'QR format information could not be decoded',
        diagnostics: { width: image.width, height: image.height },
      };
    }

    return {
      status: 'payload-error',
      decodeDurationMs,
      errorMessage: err instanceof Error ? err.message : 'Unknown QR decode error',
      diagnostics: { width: image.width, height: image.height },
    };
  }
}

export const qrNativeProfile: OpticalProfile = {
  id: 'qr-native',
  label: 'QR Native (Standard QR Baseline)',
  isStandardQr: true,
  encode: encodeQrNative,
  render: renderQrNative,
  decode: decodeQrNative,
};
