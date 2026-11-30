const CRC16_CCITT_POLY = 0x1021;
const CRC16_TABLE = new Uint16Array(256);

for (let i = 0; i < 256; i++) {
  let crc = i << 8;
  for (let bit = 0; bit < 8; bit++) {
    crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ CRC16_CCITT_POLY) & 0xffff : (crc << 1) & 0xffff;
  }
  CRC16_TABLE[i] = crc;
}

const CRC32_ISO_POLY_REFLECTED = 0xedb88320;
const CRC32_TABLE = new Uint32Array(256);

for (let i = 0; i < 256; i++) {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) {
    crc = (crc & 1) !== 0 ? (crc >>> 1) ^ CRC32_ISO_POLY_REFLECTED : crc >>> 1;
  }
  CRC32_TABLE[i] = crc >>> 0;
}

/**
 * Computes CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, xorout 0x0000).
 * Test vector: "123456789" -> 0x29B1.
 */
export function crc16CcittFalse(data: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    const byte = data[i]!;
    const tableIndex = ((crc >>> 8) ^ byte) & 0xff;
    crc = ((crc << 8) ^ CRC16_TABLE[tableIndex]!) & 0xffff;
  }
  return crc;
}

/**
 * Computes CRC-32/ISO-HDLC (IEEE 802.3, reflected poly 0xEDB88320, init 0xFFFFFFFF, xorout 0xFFFFFFFF).
 * Test vector: "123456789" -> 0xCBF43926.
 */
export function crc32IsoHdlc(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    const byte = data[i]!;
    crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ byte) & 0xff]!;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
