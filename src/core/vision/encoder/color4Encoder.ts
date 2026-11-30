import type {
  OpticalEncodeOptions,
  OpticalEncodedSymbol,
  PixelImageData,
} from '../../profiles/types';
import {
  DEFAULT_COLOR4_PALETTE,
  paletteToRgbArray,
  type Color4Palette,
  type Color4State,
} from '../calibration/colorPalette';
import {
  COLOR4_V1_GEOMETRY,
  CellRole,
  QDV_COLOR4_MATRIX_SIZE_CODE,
  QDV_COLOR4_PROFILE_ID,
  QDV_COLOR4_PROFILE_VERSION,
} from '../geometry/color4Geometry';
import {
  QDV_MONO_DEFAULT_CELL_PIXELS,
  QDV_MONO_DEFAULT_QUIET_ZONE,
  QDV_MONO_LENGTH_PREFIX_BYTES,
} from '../geometry/monoGeometry';
import { encodeOpticalHeader } from '../header/opticalHeader';

function writeHeaderMsbFirst(
  matrix: Uint8Array,
  size: number,
  coords: readonly { readonly row: number; readonly col: number }[],
  bytes: Uint8Array,
) {
  const totalBits = bytes.length * 8;
  for (let bitIndex = 0; bitIndex < totalBits; bitIndex++) {
    const byteIndex = bitIndex >>> 3;
    const bitInByte = 7 - (bitIndex & 7);
    const bit = (bytes[byteIndex]! >>> bitInByte) & 1;
    const coord = coords[bitIndex]!;
    matrix[coord.row * size + coord.col] = bit;
  }
}

export function encodeQdvColor4(
  payload: Uint8Array,
  options: OpticalEncodeOptions = {},
): OpticalEncodedSymbol {
  if (payload.length === 0) {
    throw new Error('Cannot encode an empty payload into QD-Vision Color4');
  }
  const geometry = COLOR4_V1_GEOMETRY;
  if (payload.length > geometry.maxPayloadBytes) {
    throw new Error(
      `Payload length ${payload.length} exceeds QD-Vision Color4 v1 capacity (${geometry.maxPayloadBytes} bytes)`,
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

  // Monochrome optical header
  const headerBytes = encodeOpticalHeader({
    profileVersion: QDV_COLOR4_PROFILE_VERSION,
    profileId: QDV_COLOR4_PROFILE_ID,
    matrixSizeCode: QDV_COLOR4_MATRIX_SIZE_CODE,
    flags: 0,
  });
  writeHeaderMsbFirst(matrix, geometry.size, geometry.headerCoords, headerBytes);

  // Color reference cells
  for (const refCell of geometry.referenceCells) {
    matrix[refCell.coord.row * geometry.size + refCell.coord.col] = refCell.expectedState;
  }

  // 2-byte length prefix + payload packed 2 bits per cell (MSB-first)
  const framedPayload = new Uint8Array(QDV_MONO_LENGTH_PREFIX_BYTES + payload.length);
  const view = new DataView(framedPayload.buffer);
  view.setUint16(0, payload.length, false);
  framedPayload.set(payload, QDV_MONO_LENGTH_PREFIX_BYTES);

  const totalPairs = framedPayload.length * 4;
  for (let pairIdx = 0; pairIdx < totalPairs; pairIdx++) {
    const byteIndex = pairIdx >>> 2;
    const pairShift = 6 - (pairIdx & 3) * 2;
    const state = ((framedPayload[byteIndex]! >>> pairShift) & 0x03) as Color4State;
    const coord = geometry.dataCoords[pairIdx]!;
    matrix[coord.row * geometry.size + coord.col] = state;
  }

  const encodeDurationMs = performance.now() - start;

  return {
    profile: 'qdv-color4',
    moduleCount: geometry.size,
    quietZoneModules,
    cellPixels,
    modules: matrix,
    payloadBytes: payload.length,
    version: QDV_COLOR4_PROFILE_VERSION,
    encodeDurationMs,
    diagnostics: {
      profileVersion: QDV_COLOR4_PROFILE_VERSION,
      matrixSize: geometry.size,
      totalCells: geometry.totalCells,
      functionCells: geometry.functionCells,
      headerCells: geometry.headerCells,
      referenceCells: geometry.referenceCellCount,
      dataCells: geometry.dataCells,
      maxPayloadBytes: geometry.maxPayloadBytes,
      payloadBytes: payload.length,
      quietZoneModules,
      cellPixels,
    },
  };
}

export function renderQdvColor4(
  symbol: OpticalEncodedSymbol,
  palette: Color4Palette = DEFAULT_COLOR4_PALETTE,
): PixelImageData {
  const { moduleCount, quietZoneModules, cellPixels, modules } = symbol;
  const geometry = COLOR4_V1_GEOMETRY;
  const paletteRgb = paletteToRgbArray(palette);

  const totalSide = moduleCount + quietZoneModules * 2;
  const width = totalSide * cellPixels;
  const height = width;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      const idx = row * moduleCount + col;
      const role = geometry.roles[idx];
      const value = modules[idx]!;

      let r = 255;
      let g = 255;
      let b = 255;

      if (role === CellRole.FUNCTION || role === CellRole.HEADER) {
        if (value === 0) {
          continue; // already white
        }
        r = 0;
        g = 0;
        b = 0;
      } else {
        const rgb = paletteRgb[value & 0x03]!;
        r = rgb.r;
        g = rgb.g;
        b = rgb.b;
      }

      const startY = (row + quietZoneModules) * cellPixels;
      const startX = (col + quietZoneModules) * cellPixels;
      for (let dy = 0; dy < cellPixels; dy++) {
        const yOffset = (startY + dy) * width;
        for (let dx = 0; dx < cellPixels; dx++) {
          const pxOffset = (yOffset + startX + dx) * 4;
          data[pxOffset] = r;
          data[pxOffset + 1] = g;
          data[pxOffset + 2] = b;
          data[pxOffset + 3] = 255;
        }
      }
    }
  }

  return { width, height, data };
}
