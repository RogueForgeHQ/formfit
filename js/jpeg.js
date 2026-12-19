// Pure JPEG helpers (no DOM, runs in browsers and Node).

/** Read width/height from the first SOF marker of a JPEG. */
export function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG');
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; }
    // Standalone markers without a length field
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSOF) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + len;
  }
  throw new Error('No SOF marker found');
}

/**
 * Some portals enforce a MINIMUM file size. A JPEG that is smaller than the
 * minimum is padded with harmless COM (comment) segments right after SOI.
 * Image data is untouched; every decoder ignores comment segments.
 * Overshoots minBytes by at most 3 bytes.
 */
export function padJpegToMinSize(bytes, minBytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG');
  if (bytes.length >= minBytes) return bytes;
  const MAX_PAYLOAD = 65533; // length field covers itself (2) + payload
  const segments = [];
  let missing = minBytes - bytes.length;
  while (missing > 0) {
    const total = Math.max(4, Math.min(missing, MAX_PAYLOAD + 4));
    const payload = total - 4;
    const seg = new Uint8Array(total); // zero-filled payload
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = ((payload + 2) >> 8) & 0xff;
    seg[3] = (payload + 2) & 0xff;
    segments.push(seg);
    missing -= total;
  }
  const extra = segments.reduce((n, s) => n + s.length, 0);
  const out = new Uint8Array(bytes.length + extra);
  out.set(bytes.subarray(0, 2), 0);
  let off = 2;
  for (const s of segments) { out.set(s, off); off += s.length; }
  out.set(bytes.subarray(2), off);
  return out;
}
