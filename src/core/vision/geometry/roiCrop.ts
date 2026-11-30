import type { PixelImageData } from '../../profiles/types';

export interface RoiCropResult {
  readonly image: PixelImageData;
  readonly offsetX: number;
  readonly offsetY: number;
}

/**
 * Extracts a centered square Region of Interest (ROI) from an RGBA image.
 * Reduces decode CPU cost on high-resolution camera frames.
 */
export function cropCenterSquareRoi(
  image: PixelImageData,
  roiRatio: number = 0.75,
): RoiCropResult {
  if (
    image.width <= 0 ||
    image.height <= 0 ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new Error('Invalid image dimensions or RGBA buffer length');
  }
  if (!Number.isFinite(roiRatio) || roiRatio <= 0 || roiRatio > 1) {
    throw new Error(`Invalid roiRatio ${roiRatio}; expected (0, 1]`);
  }

  if (roiRatio === 1 && image.width === image.height) {
    return { image, offsetX: 0, offsetY: 0 };
  }

  const side = Math.max(1, Math.floor(Math.min(image.width, image.height) * roiRatio));
  const offsetX = Math.floor((image.width - side) / 2);
  const offsetY = Math.floor((image.height - side) / 2);
  const out = new Uint8ClampedArray(side * side * 4);

  for (let y = 0; y < side; y++) {
    const srcStart = ((offsetY + y) * image.width + offsetX) * 4;
    const srcEnd = srcStart + side * 4;
    const dstStart = y * side * 4;
    out.set(image.data.subarray(srcStart, srcEnd), dstStart);
  }

  return {
    image: { width: side, height: side, data: out },
    offsetX,
    offsetY,
  };
}
