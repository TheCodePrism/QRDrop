import type { OpticalDecodeResult, PixelImageData } from '../../profiles/types';
import {
  DEFAULT_ERASURE_CONFIDENCE_THRESHOLD,
  calibrateFromReferenceSamples,
  classifyColorCell,
} from '../calibration/colorCalibration';
import type { RgbColor } from '../calibration/colorPalette';
import type { ColorSpace } from '../calibration/colorSpaces';
import {
  COLOR4_V1_GEOMETRY,
  CellRole,
  QDV_COLOR4_MATRIX_SIZE_CODE,
  QDV_COLOR4_PROFILE_ID,
  QDV_COLOR4_PROFILE_VERSION,
} from '../geometry/color4Geometry';
import { QDV_MONO_LENGTH_PREFIX_BYTES, type Coord } from '../geometry/monoGeometry';
import { QDV_OPTICAL_HEADER_BYTES, parseOpticalHeader } from '../header/opticalHeader';

type Orientation = 0 | 90 | 180 | 270;
const ORIENTATIONS: readonly Orientation[] = [0, 90, 180, 270];

export interface Color4DecodeOptions {
  readonly colorSpace?: ColorSpace;
  readonly minConfidenceMargin?: number;
}

function mapCanonicalToRotatedCoord(
  row: number,
  col: number,
  size: number,
  degrees: Orientation,
): Coord {
  if (degrees === 0) return { row, col };
  if (degrees === 90) return { row: col, col: size - 1 - row };
  if (degrees === 180) return { row: size - 1 - row, col: size - 1 - col };
  return { row: size - 1 - col, col: row };
}

export function decodeQdvColor4(
  image: PixelImageData,
  options: Color4DecodeOptions = {},
): OpticalDecodeResult {
  const start = performance.now();
  const colorSpace: ColorSpace = options.colorSpace ?? 'rgb';
  const minConfidenceMargin =
    options.minConfidenceMargin ?? DEFAULT_ERASURE_CONFIDENCE_THRESHOLD;

  if (
    image.width <= 0 ||
    image.height <= 0 ||
    image.data.length !== image.width * image.height * 4
  ) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage: 'Invalid image dimensions or RGBA buffer length',
      diagnostics: { width: image.width, height: image.height },
    };
  }

  const pixelCount = image.width * image.height;
  const luma = new Uint8Array(pixelCount);
  let minLuma = 255;
  let maxLuma = 0;

  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    const y = ((image.data[p]! * 77 + image.data[p + 1]! * 150 + image.data[p + 2]! * 29) >> 8) & 0xff;
    luma[i] = y;
    if (y < minLuma) minLuma = y;
    if (y > maxLuma) maxLuma = y;
  }

  if (maxLuma - minLuma < 20) {
    return {
      status: 'not-found',
      decodeDurationMs: performance.now() - start,
      errorMessage: 'Image has insufficient contrast to contain a QD-Vision Color4 symbol',
      diagnostics: { minLuma, maxLuma },
    };
  }

  const threshold = (minLuma + maxLuma) / 2;
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < image.height; y++) {
    const rowOffset = y * image.width;
    for (let x = 0; x < image.width; x++) {
      if (luma[rowOffset + x]! < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const boxWidth = maxX - minX + 1;
  const boxHeight = maxY - minY + 1;
  const geometry = COLOR4_V1_GEOMETRY;
  const size = geometry.size;

  if (boxWidth < size || boxHeight < size) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage: `Detected symbol region (${boxWidth}x${boxHeight}) is smaller than ${size}x${size}`,
      diagnostics: { boxWidth, boxHeight },
    };
  }

  const aspectRatio = boxWidth / boxHeight;
  if (aspectRatio < 0.85 || aspectRatio > 1.18) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage: `Detected symbol region is non-square (aspect ratio ${aspectRatio.toFixed(2)})`,
      diagnostics: { boxWidth, boxHeight, aspectRatio },
    };
  }

  const cellW = boxWidth / size;
  const cellH = boxHeight / size;

  // Sample RGB and binary luma at each grid cell center
  const sampledRgb: RgbColor[] = new Array(size * size);
  const sampledMono = new Uint8Array(size * size);

  for (let row = 0; row < size; row++) {
    const sampleY = Math.min(image.height - 1, Math.floor(minY + (row + 0.5) * cellH));
    for (let col = 0; col < size; col++) {
      const sampleX = Math.min(image.width - 1, Math.floor(minX + (col + 0.5) * cellW));
      const p = (sampleY * image.width + sampleX) * 4;
      sampledRgb[row * size + col] = {
        r: image.data[p]!,
        g: image.data[p + 1]!,
        b: image.data[p + 2]!,
      };
      sampledMono[row * size + col] = luma[sampleY * image.width + sampleX]! < threshold ? 1 : 0;
    }
  }

  const maxAllowedFunctionMismatches = 4;
  const matches: Array<{ orientation: Orientation; mismatches: number }> = [];

  for (const orientation of ORIENTATIONS) {
    let mismatches = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        if (geometry.roles[idx] === CellRole.FUNCTION) {
          const src = mapCanonicalToRotatedCoord(r, c, size, orientation);
          if (sampledMono[src.row * size + src.col] !== geometry.functionValues[idx]) {
            mismatches++;
          }
        }
      }
    }
    if (mismatches <= maxAllowedFunctionMismatches) {
      matches.push({ orientation, mismatches });
    }
  }

  if (matches.length !== 1) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage: 'Could not unambiguously match QD-Vision Color4 monochrome geometry',
      diagnostics: { matchingOrientations: matches.length },
    };
  }

  const orientation = matches[0]!.orientation;

  // Read 8-byte monochrome optical header
  const headerBytes = new Uint8Array(QDV_OPTICAL_HEADER_BYTES);
  for (let i = 0; i < QDV_OPTICAL_HEADER_BYTES * 8; i++) {
    const coord = geometry.headerCoords[i]!;
    const src = mapCanonicalToRotatedCoord(coord.row, coord.col, size, orientation);
    if (sampledMono[src.row * size + src.col] === 1) {
      const byteIndex = i >>> 3;
      const bitInByte = 7 - (i & 7);
      headerBytes[byteIndex] = headerBytes[byteIndex]! | (1 << bitInByte);
    }
  }

  const headerResult = parseOpticalHeader(headerBytes);
  if (!headerResult.ok) {
    return {
      status: 'header-error',
      orientationDegrees: orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: headerResult.message,
      diagnostics: { headerErrorReason: headerResult.reason },
    };
  }

  const { profileVersion, profileId, matrixSizeCode } = headerResult.header;
  if (
    profileVersion !== QDV_COLOR4_PROFILE_VERSION ||
    profileId !== QDV_COLOR4_PROFILE_ID ||
    matrixSizeCode !== QDV_COLOR4_MATRIX_SIZE_CODE
  ) {
    return {
      status: 'unsupported-version',
      orientationDegrees: orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Unsupported QD-Vision Color4 header (v=${profileVersion}, id=${profileId}, sizeCode=${matrixSizeCode})`,
      diagnostics: { profileVersion, profileId, matrixSizeCode },
    };
  }

  // Sample 16 color reference cells and calibrate
  const refSamples: [RgbColor[], RgbColor[], RgbColor[], RgbColor[]] = [[], [], [], []];
  for (const refCell of geometry.referenceCells) {
    const src = mapCanonicalToRotatedCoord(
      refCell.coord.row,
      refCell.coord.col,
      size,
      orientation,
    );
    refSamples[refCell.expectedState].push(sampledRgb[src.row * size + src.col]!);
  }

  const calibration = calibrateFromReferenceSamples(refSamples, colorSpace);

  // Classify length prefix (first 8 cells = 2 bytes)
  const lengthBytes = new Uint8Array(QDV_MONO_LENGTH_PREFIX_BYTES);
  let erasureCount = 0;
  let confidenceSum = 0;

  for (let pairIdx = 0; pairIdx < QDV_MONO_LENGTH_PREFIX_BYTES * 4; pairIdx++) {
    const coord = geometry.dataCoords[pairIdx]!;
    const src = mapCanonicalToRotatedCoord(coord.row, coord.col, size, orientation);
    const classified = classifyColorCell(
      sampledRgb[src.row * size + src.col]!,
      calibration,
      minConfidenceMargin,
    );
    confidenceSum += classified.confidence;
    if (classified.isErasure) {
      erasureCount++;
      continue;
    }
    const byteIndex = pairIdx >>> 2;
    const shift = 6 - (pairIdx & 3) * 2;
    lengthBytes[byteIndex] = lengthBytes[byteIndex]! | (classified.state << shift);
  }

  if (erasureCount > 0) {
    return {
      status: 'calibration-error',
      erasureCount,
      confidence: calibration.confidence,
      orientationDegrees: orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Color4 length prefix had ${erasureCount} erasure(s); calibration margin too low`,
      diagnostics: {
        colorSpace,
        calibrationConfidence: Number(calibration.confidence.toFixed(3)),
        erasureCount,
      },
    };
  }

  const payloadLength = new DataView(lengthBytes.buffer).getUint16(0, false);
  if (payloadLength === 0 || payloadLength > geometry.maxPayloadBytes) {
    return {
      status: 'payload-error',
      orientationDegrees: orientation,
      confidence: calibration.confidence,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Declared Color4 payload length ${payloadLength} outside 1..${geometry.maxPayloadBytes}`,
      diagnostics: { payloadLength, maxPayloadBytes: geometry.maxPayloadBytes },
    };
  }

  const payload = new Uint8Array(payloadLength);
  const startPair = QDV_MONO_LENGTH_PREFIX_BYTES * 4;
  const payloadPairs = payloadLength * 4;

  for (let i = 0; i < payloadPairs; i++) {
    const coord = geometry.dataCoords[startPair + i]!;
    const src = mapCanonicalToRotatedCoord(coord.row, coord.col, size, orientation);
    const classified = classifyColorCell(
      sampledRgb[src.row * size + src.col]!,
      calibration,
      minConfidenceMargin,
    );
    confidenceSum += classified.confidence;
    if (classified.isErasure) {
      erasureCount++;
      continue;
    }
    const byteIndex = i >>> 2;
    const shift = 6 - (i & 3) * 2;
    payload[byteIndex] = payload[byteIndex]! | (classified.state << shift);
  }

  const totalClassifiedCells = QDV_MONO_LENGTH_PREFIX_BYTES * 4 + payloadPairs;
  const meanCellConfidence = confidenceSum / totalClassifiedCells;

  if (erasureCount > 0) {
    return {
      status: 'calibration-error',
      erasureCount,
      confidence: meanCellConfidence,
      orientationDegrees: orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Color4 payload had ${erasureCount} ambiguous erasure cell(s) (FEC not yet enabled)`,
      diagnostics: {
        colorSpace,
        calibrationConfidence: Number(calibration.confidence.toFixed(3)),
        meanCellConfidence: Number(meanCellConfidence.toFixed(3)),
        erasureCount,
        totalCellsSampled: totalClassifiedCells,
      },
    };
  }

  return {
    status: 'success',
    payload,
    erasureCount: 0,
    confidence: meanCellConfidence,
    orientationDegrees: orientation,
    decodeDurationMs: performance.now() - start,
    diagnostics: {
      profileVersion,
      matrixSize: size,
      colorSpace,
      calibrationConfidence: Number(calibration.confidence.toFixed(3)),
      meanCellConfidence: Number(meanCellConfidence.toFixed(3)),
      erasureCount: 0,
      payloadBytes: payloadLength,
      orientationDegrees: orientation,
    },
  };
}
