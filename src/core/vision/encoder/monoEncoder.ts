import type {
  OpticalEncodeOptions,
  OpticalEncodedSymbol,
  PixelImageData,
} from '../../profiles/types';
import {
  MONO_V1_GEOMETRY,
  QDV_MONO_DEFAULT_CELL_PIXELS,
  QDV_MONO_DEFAULT_QUIET_ZONE,
  QDV_MONO_LENGTH_PREFIX_BYTES,
  QDV_MONO_MATRIX_SIZE_CODE,
  QDV_MONO_PROFILE_ID,
  QDV_MONO_PROFILE_VERSION,
} from '../geometry/monoGeometry';
import { encodeOpticalHeader } from '../header/opticalHeader';

function writeBytesMsbFirst(
  matrix: Uint8Array,
  size: number,
  coords: readonly { readonly row: number; readonly col: number }[],
  bytes: Uint8Array,
) {
  const totalBits = bytes.length * 8;
  if (totalBits > coords.length) {
    throw new Error(`Bit count ${totalBits} exceeds available ${coords.length} cells`);
  }
  for (let bitIndex = 0; bitIndex < totalBits; bitIndex++) {
    const byteIndex = bitIndex >>> 3;
    const bitInByte = 7 - (bitIndex & 7);
    const bit = (bytes[byteIndex]! >>> bitInByte) & 1;
    const coord = coords[bitIndex]!;
    matrix[coord.row * size + coord.col] = bit;
  }
}

export function encodeQdvMono(
  payload: Uint8Array,
  options: OpticalEncodeOptions = {},
): OpticalEncodedSymbol {
  if (payload.length === 0) {
    throw new Error('Cannot encode an empty payload into QD-Vision Mono');
  }
  const geometry = MONO_V1_GEOMETRY;
  if (payload.length > geometry.maxPayloadBytes) {
    throw new Error(
      `Payload length ${payload.length} exceeds QD-Vision Mono v1 capacity (${geometry.maxPayloadBytes} bytes)`,
    );
  }

  const start = performance.now();
  const cellPixels = options.cellPixels ?? QDV_MONO_DEFAULT_CELL_PIXELS;
  const quietZoneModules = options.quietZoneModules ?? QDV_MONO_DEFAULT_QUIET_ZONE;

  if (!Number.isInteger(cellPixels) || cellPixels < 1) {
    throw new Error(`Invalid cellPixels: ${cellPixels}`);
  }
  if (!Number.isInteger(quietZoneModules) || quietZoneModules < 0) {
    throw new Error(`Invalid quietZoneModules: ${quietZoneModules}`);
  }

  const matrix = new Uint8Array(geometry.functionValues);

  const headerBytes = encodeOpticalHeader({
    profileVersion: QDV_MONO_PROFILE_VERSION,
    profileId: QDV_MONO_PROFILE_ID,
    matrixSizeCode: QDV_MONO_MATRIX_SIZE_CODE,
    flags: 0,
  });
  writeBytesMsbFirst(matrix, geometry.size, geometry.headerCoords, headerBytes);

  const framedPayload = new Uint8Array(QDV_MONO_LENGTH_PREFIX_BYTES + payload.length);
  const view = new DataView(framedPayload.buffer);
  view.setUint16(0, payload.length, false);
  framedPayload.set(payload, QDV_MONO_LENGTH_PREFIX_BYTES);

  writeBytesMsbFirst(matrix, geometry.size, geometry.dataCoords, framedPayload);

  const encodeDurationMs = performance.now() - start;

  return {
    profile: 'qdv-mono',
    moduleCount: geometry.size,
    quietZoneModules,
    cellPixels,
    modules: matrix,
    payloadBytes: payload.length,
    version: QDV_MONO_PROFILE_VERSION,
    encodeDurationMs,
    diagnostics: {
      profileVersion: QDV_MONO_PROFILE_VERSION,
      matrixSize: geometry.size,
      totalCells: geometry.totalCells,
      functionCells: geometry.functionCells,
      headerCells: geometry.headerCells,
      dataCells: geometry.dataCells,
      maxPayloadBytes: geometry.maxPayloadBytes,
      payloadBytes: payload.length,
      quietZoneModules,
      cellPixels,
    },
  };
}

export function renderQdvMono(symbol: OpticalEncodedSymbol): PixelImageData {
  const { moduleCount, quietZoneModules, cellPixels, modules } = symbol;
  const totalSide = moduleCount + quietZoneModules * 2;
  const width = totalSide * cellPixels;
  const height = width;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (modules[row * moduleCount + col] !== 1) {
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
