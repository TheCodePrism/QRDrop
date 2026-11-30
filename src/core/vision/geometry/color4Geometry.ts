import {
  CellRole,
  MONO_V1_GEOMETRY,
  QDV_MONO_LENGTH_PREFIX_BYTES,
  QDV_MONO_MATRIX_SIZE,
  type Coord,
} from '../geometry/monoGeometry';
import type { Color4State } from '../calibration/colorPalette';

export const QDV_COLOR4_PROFILE_VERSION = 1;
export const QDV_COLOR4_PROFILE_ID = 2; // qdv-color4
export const QDV_COLOR4_MATRIX_SIZE_CODE = 1; // 41x41
export const QDV_COLOR4_REFERENCE_CELL_COUNT = 16; // 4 repetitions of states 0..3

export interface Color4ReferenceCell {
  readonly coord: Coord;
  readonly expectedState: Color4State;
}

export interface Color4GeometryMap {
  readonly size: number;
  readonly roles: Uint8Array;
  readonly functionValues: Uint8Array;
  readonly headerCoords: readonly Coord[];
  readonly referenceCells: readonly Color4ReferenceCell[];
  readonly dataCoords: readonly Coord[];
  readonly totalCells: number;
  readonly functionCells: number;
  readonly headerCells: number;
  readonly referenceCellCount: number;
  readonly dataCells: number;
  readonly maxPayloadBytes: number;
}

export function buildColor4GeometryMap(): Color4GeometryMap {
  const base = MONO_V1_GEOMETRY;
  const referenceCells: Color4ReferenceCell[] = [];

  for (let i = 0; i < QDV_COLOR4_REFERENCE_CELL_COUNT; i++) {
    const coord = base.dataCoords[i]!;
    referenceCells.push({
      coord,
      expectedState: (i % 4) as Color4State,
    });
  }

  const dataCoords = base.dataCoords.slice(QDV_COLOR4_REFERENCE_CELL_COUNT);
  // 2 bits per data cell (theoretical experimental mapping)
  const totalDataBits = dataCoords.length * 2;
  const maxPayloadBytes = Math.floor(totalDataBits / 8) - QDV_MONO_LENGTH_PREFIX_BYTES;

  return {
    size: QDV_MONO_MATRIX_SIZE,
    roles: base.roles,
    functionValues: base.functionValues,
    headerCoords: base.headerCoords,
    referenceCells,
    dataCoords,
    totalCells: base.totalCells,
    functionCells: base.functionCells,
    headerCells: base.headerCells,
    referenceCellCount: referenceCells.length,
    dataCells: dataCoords.length,
    maxPayloadBytes,
  };
}

export const COLOR4_V1_GEOMETRY = buildColor4GeometryMap();
export { CellRole };
