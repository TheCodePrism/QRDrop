import type { OpticalProfile } from '../types';
import { encodeQdvColor4, renderQdvColor4 } from '../../vision/encoder/color4Encoder';
import { decodeQdvColor4 } from '../../vision/decoder/color4Decoder';

export const qdvColor4Profile: OpticalProfile = {
  id: 'qdv-color4',
  label: 'QD-Vision Color4 (Experimental v1 · 41×41)',
  isStandardQr: false,
  encode: encodeQdvColor4,
  render: renderQdvColor4,
  decode: (image) => decodeQdvColor4(image),
};
