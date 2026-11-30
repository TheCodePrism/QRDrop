import type { OpticalProfile } from '../types';
import { encodeQdvMono, renderQdvMono } from '../../vision/encoder/monoEncoder';
import { decodeQdvMono } from '../../vision/decoder/monoDecoder';

export const qdvMonoProfile: OpticalProfile = {
  id: 'qdv-mono',
  label: 'QD-Vision Mono (Experimental v1 · 41×41)',
  isStandardQr: false,
  encode: encodeQdvMono,
  render: renderQdvMono,
  decode: decodeQdvMono,
};
