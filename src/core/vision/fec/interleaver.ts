/**
 * Rectangular symbol interleaver (exact-length, zero padding).
 * Spreads contiguous burst errors across multiple Reed-Solomon codewords.
 */
export function interleaveBytes(input: Uint8Array, depth: number): Uint8Array {
  if (!Number.isInteger(depth) || depth < 1) {
    throw new Error(`Invalid interleave depth: ${depth}`);
  }
  if (depth === 1 || input.length <= 1) {
    return input.slice();
  }

  const out = new Uint8Array(input.length);
  let outIdx = 0;
  for (let col = 0; col < depth; col++) {
    for (let idx = col; idx < input.length; idx += depth) {
      out[outIdx++] = input[idx]!;
    }
  }
  return out;
}

export function deinterleaveBytes(input: Uint8Array, depth: number): Uint8Array {
  if (!Number.isInteger(depth) || depth < 1) {
    throw new Error(`Invalid interleave depth: ${depth}`);
  }
  if (depth === 1 || input.length <= 1) {
    return input.slice();
  }

  const out = new Uint8Array(input.length);
  let inIdx = 0;
  for (let col = 0; col < depth; col++) {
    for (let idx = col; idx < input.length; idx += depth) {
      out[idx] = input[inIdx++]!;
    }
  }
  return out;
}

export function deinterleaveErasurePositions(
  interleavedErasures: ReadonlySet<number>,
  totalLength: number,
  depth: number,
): Set<number> {
  if (depth <= 1 || interleavedErasures.size === 0) {
    return new Set(interleavedErasures);
  }

  const originalPositions = new Set<number>();
  let inIdx = 0;
  for (let col = 0; col < depth; col++) {
    for (let idx = col; idx < totalLength; idx += depth) {
      if (interleavedErasures.has(inIdx)) {
        originalPositions.add(idx);
      }
      inIdx++;
    }
  }
  return originalPositions;
}
