/**
 * VeloxCut AI — Client-side Animated GIF89a (6-6-6 Color Cube Quantizer + Uncompressed LZW Blocks)
 * & PNG Still Frame / Transparent WebM Helper
 */

/** Encodes a sequence of RGBA frames into a valid animated GIF89a binary Uint8Array (Zero dependencies) */
export function encodeRgbaFramesToGif89a(
  frames: Array<{ rgba: Uint8ClampedArray; delayCs?: number }>,
  width: number,
  height: number,
): Uint8Array {
  const bytes: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // GIF89a Header
  pushStr("GIF89a");
  pushU16(width);
  pushU16(height);
  // Global Color Table flag (1), color res (7), sort (0), size = 7 (256 colors) -> 0xF7
  bytes.push(0xf7, 0, 0);

  // 6x6x6 RGB Web-safe Global Color Table (216 colors) + 40 grayscale slots = 256 entries
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        bytes.push(r * 51, g * 51, b * 51);
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    bytes.push(v, v, v);
  }

  // Netscape 2.0 looping application extension (infinite loop)
  bytes.push(0x21, 0xff, 0x0b);
  pushStr("NETSCAPE2.0");
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  const lzwMinCodeSize = 8;
  const clearCode = 256;
  const eoiCode = 257;

  for (const frame of frames) {
    const delayCs = Math.max(2, frame.delayCs ?? 8);
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    bytes.push(0x00);

    // Image Data using uncompressed clear-reset 9-bit LZW stream (universal decoder support)
    bytes.push(lzwMinCodeSize);
    const bitStream: number[] = [];
    let bitBuf = 0;
    let bitCount = 0;
    const writeCode = (code: number) => {
      bitBuf |= code << bitCount;
      bitCount += 9;
      while (bitCount >= 8) {
        bitStream.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    writeCode(clearCode);
    const pixelCount = width * height;
    for (let p = 0; p < pixelCount; p++) {
      if (p > 0 && p % 200 === 0) writeCode(clearCode);
      const idx = p * 4;
      const r = frame.rgba[idx] ?? 0;
      const g = frame.rgba[idx + 1] ?? 0;
      const b = frame.rgba[idx + 2] ?? 0;
      const qr = Math.round((r / 255) * 5);
      const qg = Math.round((g / 255) * 5);
      const qb = Math.round((b / 255) * 5);
      writeCode(qr * 36 + qg * 6 + qb);
    }
    writeCode(eoiCode);
    if (bitCount > 0) bitStream.push(bitBuf & 0xff);

    for (let i = 0; i < bitStream.length; i += 254) {
      const chunk = bitStream.slice(i, i + 254);
      bytes.push(chunk.length, ...chunk);
    }
    bytes.push(0x00); // Block terminator
  }

  bytes.push(0x3b); // GIF Trailer
  return new Uint8Array(bytes);
}
