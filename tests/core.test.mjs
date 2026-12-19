import test from 'node:test';
import assert from 'node:assert/strict';
import { jpegSize, padJpegToMinSize } from '../js/jpeg.js';
import { buildPdf } from '../js/pdf.js';
import { searchQuality } from '../js/search.js';
import { byteWindow, validatePreset, targetSize } from '../js/presets.js';

// Synthetic JPEG skeleton: SOI, APP0, SOF0 (w x h), EOI. Enough for structure tests.
function fakeJpeg(w, h, extra = 0) {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const body = new Array(extra).fill(0x55);
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, ...body, 0xff, 0xd9]);
}

test('jpegSize reads dimensions', () => {
  assert.deepEqual(jpegSize(fakeJpeg(413, 531)), { width: 413, height: 531 });
});

test('padJpegToMinSize reaches the minimum without touching the image', () => {
  const src = fakeJpeg(100, 100, 50);
  for (const min of [src.length, src.length + 1, src.length + 3, 5000, 70000, 200000]) {
    const out = padJpegToMinSize(src, min);
    assert.ok(out.length >= min, `min ${min}`);
    assert.ok(out.length <= Math.max(src.length, min + 3), `overshoot for ${min}`);
    assert.deepEqual(jpegSize(out), { width: 100, height: 100 });
    assert.equal(out[out.length - 2], 0xff);
    assert.equal(out[out.length - 1], 0xd9);
  }
  assert.equal(padJpegToMinSize(src, 10), src); // already big enough
});

test('padJpegToMinSize rejects non-JPEG', () => {
  assert.throws(() => padJpegToMinSize(new Uint8Array([1, 2, 3]), 100));
});

test('buildPdf produces a structurally valid file with correct xref offsets', () => {
  const pdf = buildPdf([
    { jpeg: fakeJpeg(200, 300, 100), width: 200, height: 300 },
    { jpeg: fakeJpeg(300, 200, 100), width: 300, height: 200 },
  ]);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)[1]);
  assert.equal(text.slice(startxref, startxref + 4), 'xref');
  const entries = text.slice(startxref).split('\n').slice(3).filter((l) => /^\d{10} 00000 n/.test(l));
  assert.equal(entries.length, 8); // catalog + pages + 2 pages * 3
  entries.forEach((line, i) => {
    const off = Number(line.slice(0, 10));
    assert.ok(text.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1} offset`);
  });
  assert.match(text, /\/Count 2/);
});

test('searchQuality finds the highest quality that fits', async () => {
  const sizeAt = async (q) => ({ size: Math.round(100000 * q * q) });
  const r = await searchQuality(sizeAt, 30000);
  assert.ok(r.fits);
  assert.ok(r.size <= 30000);
  assert.ok(r.size > 28000, `should be close to the limit, got ${r.size}`);
});

test('searchQuality returns best quality directly when everything fits', async () => {
  const r = await searchQuality(async () => ({ size: 10 }), 1000);
  assert.equal(r.q, 0.95);
  assert.ok(r.fits);
});

test('searchQuality reports failure when even the floor is too big', async () => {
  const r = await searchQuality(async () => ({ size: 999999 }), 1000);
  assert.equal(r.fits, false);
});

test('byteWindow is safe under both KB definitions', () => {
  assert.deepEqual(byteWindow(20, 50), { lo: 20480, hi: 50000 });
  assert.deepEqual(byteWindow(0, 200), { lo: 0, hi: 200000 });
  const tight = byteWindow(49, 50); // 50176 > 50000 would be empty
  assert.ok(tight.lo <= tight.hi);
});

test('validatePreset accepts good presets and rejects bad ones', () => {
  const good = { id: 'x-photo', name: 'X', category: 'photo', output: 'jpeg', maxKB: 50, width: 10, height: 10, lastVerified: null };
  assert.deepEqual(validatePreset(good), []);
  assert.ok(validatePreset({ ...good, id: 'Bad Id' }).length);
  assert.ok(validatePreset({ ...good, minKB: 60 }).length);
  assert.ok(validatePreset({ ...good, width: undefined }).length);
  assert.ok(validatePreset({ ...good, width: undefined, height: undefined }).length); // needs size or aspect
  assert.ok(validatePreset({ ...good, background: 'white' }).length);
  assert.deepEqual(validatePreset({ id: 'doc', name: 'D', category: 'document', output: 'pdf', maxKB: 200 }), []);
});

test('targetSize derives pixels from aspect + maxSide', () => {
  assert.deepEqual(targetSize({ aspect: '3:4', maxSide: 400 }), { w: 300, h: 400 });
  assert.deepEqual(targetSize({ aspect: '4:3', maxSide: 400 }), { w: 400, h: 300 });
  assert.deepEqual(targetSize({ width: 413, height: 531 }), { w: 413, h: 531 });
});
