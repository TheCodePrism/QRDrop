import type { OpticalDecodeResult, PixelImageData } from '../../profiles/types';
import {
  CellRole,
  MONO_V1_GEOMETRY,
  QDV_MONO_LENGTH_PREFIX_BYTES,
  QDV_MONO_MATRIX_SIZE_CODE,
  QDV_MONO_PROFILE_ID,
  QDV_MONO_PROFILE_VERSION,
  type Coord,
  type MonoGeometryMap,
} from '../geometry/monoGeometry';
import { QDV_OPTICAL_HEADER_BYTES, parseOpticalHeader } from '../header/opticalHeader';

type Orientation = 0 | 90 | 180 | 270;
const ORIENTATIONS: readonly Orientation[] = [0, 90, 180, 270];

function readBytesMsbFirst(
  matrix: Uint8Array,
  size: number,
  coords: readonly Coord[],
  startBitOffset: number,
  byteCount: number,
): Uint8Array {
  const out = new Uint8Array(byteCount);
  const totalBits = byteCount * 8;
  for (let i = 0; i < totalBits; i++) {
    const coord = coords[startBitOffset + i]!;
    const bit = matrix[coord.row * size + coord.col] ?? 0;
    if (bit === 1) {
      const byteIndex = i >>> 3;
      const bitInByte = 7 - (i & 7);
      out[byteIndex] = out[byteIndex]! | (1 << bitInByte);
    }
  }
  return out;
}

function rotateMatrixToCanonical(
  raw: Uint8Array,
  size: number,
  degrees: Orientation,
): Uint8Array {
  if (degrees === 0) {
    return raw;
  }
  const rotated = new Uint8Array(size * size);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let srcR = r;
      let srcC = c;
      if (degrees === 90) {
        // Image was rotated 90° CW -> undo with 90° CCW
        srcR = c;
        srcC = size - 1 - r;
      } else if (degrees === 180) {
        srcR = size - 1 - r;
        srcC = size - 1 - c;
      } else if (degrees === 270) {
        // Image was rotated 270° CW -> undo with 90° CW
        srcR = size - 1 - c;
        srcC = r;
      }
      rotated[r * size + c] = raw[srcR * size + srcC]!;
    }
  }
  return rotated;
}

function countFunctionMismatches(
  candidate: Uint8Array,
  geometry: MonoGeometryMap,
): number {
  let mismatches = 0;
  for (let i = 0; i < geometry.totalCells; i++) {
    if (geometry.roles[i] === CellRole.FUNCTION) {
      if (candidate[i] !== geometry.functionValues[i]) {
        mismatches++;
      }
    }
  }
  return mismatches;
}

export function decodeQdvMono(image: PixelImageData): OpticalDecodeResult {
  const start = performance.now();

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
      errorMessage: 'Image has insufficient contrast to contain a QD-Vision Mono symbol',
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

  if (maxX < minX || maxY < minY) {
    return {
      status: 'not-found',
      decodeDurationMs: performance.now() - start,
      errorMessage: 'No dark symbol modules detected',
      diagnostics: { width: image.width, height: image.height },
    };
  }

  const boxWidth = maxX - minX + 1;
  const boxHeight = maxY - minY + 1;
  const geometry = MONO_V1_GEOMETRY;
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
  const sampled = new Uint8Array(size * size);

  for (let row = 0; row < size; row++) {
    const sampleY = Math.min(image.height - 1, Math.floor(minY + (row + 0.5) * cellH));
    for (let col = 0; col < size; col++) {
      const sampleX = Math.min(image.width - 1, Math.floor(minX + (col + 0.5) * cellW));
      sampled[row * size + col] = luma[sampleY * image.width + sampleX]! < threshold ? 1 : 0;
    }
  }

  const maxAllowedFunctionMismatches = 4;
  const matches: Array<{
    readonly orientation: Orientation;
    readonly matrix: Uint8Array;
    readonly mismatches: number;
  }> = [];

  for (const orientation of ORIENTATIONS) {
    const candidate = rotateMatrixToCanonical(sampled, size, orientation);
    const mismatches = countFunctionMismatches(candidate, geometry);
    if (mismatches <= maxAllowedFunctionMismatches) {
      matches.push({ orientation, matrix: candidate, mismatches });
    }
  }

  if (matches.length !== 1) {
    return {
      status: 'geometry-error',
      decodeDurationMs: performance.now() - start,
      errorMessage:
        matches.length === 0
          ? 'Could not match QD-Vision Mono finder/alignment geometry in any orientation'
          : 'Ambiguous QD-Vision Mono orientation match',
      diagnostics: {
        boxWidth,
        boxHeight,
        matchingOrientations: matches.length,
      },
    };
  }

  const matched = matches[0]!;
  const headerBytes = readBytesMsbFirst(
    matched.matrix,
    size,
    geometry.headerCoords,
    0,
    QDV_OPTICAL_HEADER_BYTES,
  );
  const headerResult = parseOpticalHeader(headerBytes);
  if (!headerResult.ok) {
    return {
      status: 'header-error',
      orientationDegrees: matched.orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: headerResult.message,
      diagnostics: {
        headerErrorReason: headerResult.reason,
        functionMismatches: matched.mismatches,
      },
    };
  }

  const { profileVersion, profileId, matrixSizeCode } = headerResult.header;
  if (
    profileVersion !== QDV_MONO_PROFILE_VERSION ||
    profileId !== QDV_MONO_PROFILE_ID ||
    matrixSizeCode !== QDV_MONO_MATRIX_SIZE_CODE
  ) {
    return {
      status: 'unsupported-version',
      orientationDegrees: matched.orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Unsupported QD-Vision Mono header (v=${profileVersion}, id=${profileId}, sizeCode=${matrixSizeCode})`,
      diagnostics: { profileVersion, profileId, matrixSizeCode },
    };
  }

  const lengthBytes = readBytesMsbFirst(
    matched.matrix,
    size,
    geometry.dataCoords,
    0,
    QDV_MONO_LENGTH_PREFIX_BYTES,
  );
  const payloadLength = new DataView(lengthBytes.buffer).getUint16(0, false);

  if (payloadLength === 0 || payloadLength > geometry.maxPayloadBytes) {
    return {
      status: 'payload-error',
      orientationDegrees: matched.orientation,
      decodeDurationMs: performance.now() - start,
      errorMessage: `Declared payload length ${payloadLength} is outside valid 1..${geometry.maxPayloadBytes} range`,
      diagnostics: { payloadLength, maxPayloadBytes: geometry.maxPayloadBytes },
    };
  }

  const payload = readBytesMsbFirst(
    matched.matrix,
    size,
    geometry.dataCoords,
    QDV_MONO_LENGTH_PREFIX_BYTES * 8,
    payloadLength,
  );

  return {
    status: 'success',
    payload,
    orientationDegrees: matched.orientation,
    decodeDurationMs: performance.now() - start,
    diagnostics: {
      profileVersion,
      matrixSize: size,
      payloadBytes: payloadLength,
      functionMismatches: matched.mismatches,
      orientationDegrees: matched.orientation,
      cellWidthPx: Number(cellW.toFixed(2)),
    },
  };
}
