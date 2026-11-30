/**
 * QD-Vision Mono v1 Geometry Constants (PROPOSED — not ISO/IEC 18004).
 * Versioned independently from QDTP.
 */
export const QDV_MONO_PROFILE_VERSION = 1;
export const QDV_MONO_PROFILE_ID = 1; // qdv-mono
export const QDV_MONO_MATRIX_SIZE_CODE = 1; // 41x41
export const QDV_MONO_MATRIX_SIZE = 41;
export const QDV_MONO_DEFAULT_QUIET_ZONE = 4;
export const QDV_MONO_DEFAULT_CELL_PIXELS = 6;
export const QDV_MONO_HEADER_BITS = 64;
export const QDV_MONO_LENGTH_PREFIX_BYTES = 2;

export const CellRole = {
  FUNCTION: 0,
  HEADER: 1,
  DATA: 2,
} as const;

export type CellRoleType = (typeof CellRole)[keyof typeof CellRole];

export interface Coord {
  readonly row: number;
  readonly col: number;
}

export interface MonoGeometryMap {
  readonly size: number;
  readonly roles: Uint8Array;
  readonly functionValues: Uint8Array;
  readonly headerCoords: readonly Coord[];
  readonly dataCoords: readonly Coord[];
  readonly totalCells: number;
  readonly functionCells: number;
  readonly headerCells: number;
  readonly dataCells: number;
  readonly maxPayloadBytes: number;
}

function paintFinder(
  roles: Uint8Array,
  values: Uint8Array,
  size: number,
  topRow: number,
  leftCol: number,
) {
  // 7x7 finder pattern
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const idx = (topRow + r) * size + (leftCol + c);
      roles[idx] = CellRole.FUNCTION;
      const onOuterBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const inCenterSquare = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      values[idx] = onOuterBorder || inCenterSquare ? 1 : 0;
    }
  }
}

function paintSeparator(
  roles: Uint8Array,
  values: Uint8Array,
  size: number,
  topRow: number,
  leftCol: number,
  height: number,
  width: number,
) {
  for (let r = topRow; r < topRow + height; r++) {
    for (let c = leftCol; c < leftCol + width; c++) {
      if (r < 0 || r >= size || c < 0 || c >= size) {
        continue;
      }
      const idx = r * size + c;
      if (roles[idx] !== CellRole.FUNCTION) {
        roles[idx] = CellRole.FUNCTION;
        values[idx] = 0;
      }
    }
  }
}

function paintAlignment(
  roles: Uint8Array,
  values: Uint8Array,
  size: number,
  topRow: number,
  leftCol: number,
) {
  // 5x5 alignment marker (bottom-right)
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const idx = (topRow + r) * size + (leftCol + c);
      roles[idx] = CellRole.FUNCTION;
      const onBorder = r === 0 || r === 4 || c === 0 || c === 4;
      const isCenter = r === 2 && c === 2;
      values[idx] = onBorder || isCenter ? 1 : 0;
    }
  }
}

export function buildMonoGeometryMap(size: number = QDV_MONO_MATRIX_SIZE): MonoGeometryMap {
  if (size !== QDV_MONO_MATRIX_SIZE) {
    throw new Error(`Unsupported QD-Vision Mono matrix size: ${size}`);
  }

  const totalCells = size * size;
  const roles = new Uint8Array(totalCells).fill(CellRole.DATA);
  const functionValues = new Uint8Array(totalCells);

  // Three 7x7 monochrome finder patterns + 1-cell light separators
  paintFinder(roles, functionValues, size, 0, 0);
  paintSeparator(roles, functionValues, size, 0, 0, 8, 8);

  paintFinder(roles, functionValues, size, 0, size - 7);
  paintSeparator(roles, functionValues, size, 0, size - 8, 8, 8);

  paintFinder(roles, functionValues, size, size - 7, 0);
  paintSeparator(roles, functionValues, size, size - 8, 0, 8, 8);

  // 5x5 alignment marker near bottom-right (34..38, 34..38)
  paintAlignment(roles, functionValues, size, size - 7, size - 7);

  // Timing strips on row 6 and col 6 between separators
  for (let i = 8; i <= size - 9; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    const rowIdx = 6 * size + i;
    roles[rowIdx] = CellRole.FUNCTION;
    functionValues[rowIdx] = bit;

    const colIdx = i * size + 6;
    roles[colIdx] = CellRole.FUNCTION;
    functionValues[colIdx] = bit;
  }

  // Reserve first 64 non-function cells (rows 8..10 strip) for the 8-byte optical header
  const headerCoords: Coord[] = [];
  for (let row = 8; row < size && headerCoords.length < QDV_MONO_HEADER_BITS; row++) {
    for (let col = 8; col < size && headerCoords.length < QDV_MONO_HEADER_BITS; col++) {
      const idx = row * size + col;
      if (roles[idx] === CellRole.DATA) {
        roles[idx] = CellRole.HEADER;
        headerCoords.push({ row, col });
      }
    }
  }

  const dataCoords: Coord[] = [];
  let functionCells = 0;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const role = roles[row * size + col];
      if (role === CellRole.FUNCTION) {
        functionCells++;
      } else if (role === CellRole.DATA) {
        dataCoords.push({ row, col });
      }
    }
  }

  const maxPayloadBytes =
    Math.floor(dataCoords.length / 8) - QDV_MONO_LENGTH_PREFIX_BYTES;

  return {
    size,
    roles,
    functionValues,
    headerCoords,
    dataCoords,
    totalCells,
    functionCells,
    headerCells: headerCoords.length,
    dataCells: dataCoords.length,
    maxPayloadBytes,
  };
}

export const MONO_V1_GEOMETRY = buildMonoGeometryMap(QDV_MONO_MATRIX_SIZE);
