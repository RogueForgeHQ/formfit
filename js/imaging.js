// Browser-side imaging: crop/resize, encode into a byte window, build PDFs.
// Everything runs locally on a <canvas>. Re-encoding through a canvas also
// drops all metadata (EXIF, GPS, camera model, ...) from the output.

import { padJpegToMinSize } from './jpeg.js';
import { buildPdf } from './pdf.js';
import { searchQuality } from './search.js';

export async function loadBitmap(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return await createImageBitmap(file); // older browsers without the options bag
  }
}

function toGray(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/**
 * Draw `bmp` into `canvas` covering it completely (like CSS object-fit: cover).
 * zoom >= 1; panX/panY in [0,1] choose which part of the overflow is visible.
 */
export function drawCropped(bmp, canvas, { zoom = 1, panX = 0.5, panY = 0.5, background = '#ffffff', grayscale = false }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: grayscale });
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);
  const s = Math.max(W / bmp.width, H / bmp.height) * zoom;
  const dw = bmp.width * s, dh = bmp.height * s;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, -(dw - W) * panX, -(dh - H) * panY, dw, dh);
  if (grayscale) toGray(ctx, W, H);
}

/** Overflow in canvas pixels for the current zoom (used for drag-to-pan). */
export function overflow(bmp, W, H, zoom) {
  const s = Math.max(W / bmp.width, H / bmp.height) * zoom;
  return { x: bmp.width * s - W, y: bmp.height * s - H };
}

/** Size that fits `bmp` inside maxSide (never upscales), times `scale`. */
export function fitSize(bmp, maxSide, scale = 1) {
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)) * scale;
  return { w: Math.max(1, Math.round(bmp.width * s)), h: Math.max(1, Math.round(bmp.height * s)) };
}

export function drawFit(bmp, canvas, { background = '#ffffff', grayscale = false } = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: grayscale });
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (grayscale) toGray(ctx, canvas.width, canvas.height);
}

export function toJpegBytes(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Canvas encoding failed'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/jpeg', quality);
  });
}

/**
 * @param {{renderAt:(scale:number)=>HTMLCanvasElement, lo:number, hi:number,
 *          scales:{scale:number,qMin:number}[]}} o
 */
export async function encodeImage({ renderAt, lo, hi, scales }) {
  let last = null;
  for (const { scale, qMin } of scales) {
    const canvas = renderAt(scale);
    const r = await searchQuality(async (q) => {
      const bytes = await toJpegBytes(canvas, q);
      return { size: bytes.length, bytes };
    }, hi, { qMin });
    last = { ...r, canvas, scale };
    if (r.fits) break;
  }
  let bytes = last.bytes, padded = false;
  if (last.fits && bytes.length < lo) { bytes = padJpegToMinSize(bytes, lo); padded = true; }
  return {
    bytes, padded, fits: last.fits, quality: last.q, scale: last.scale,
    width: last.canvas.width, height: last.canvas.height, pages: 1,
  };
}

/**
 * @param {{renderAllAt:(scale:number)=>HTMLCanvasElement[], lo:number, hi:number,
 *          scales:{scale:number,qMin:number}[]}} o
 */
export async function encodePdf({ renderAllAt, lo, hi, scales }) {
  let last = null;
  for (const { scale, qMin } of scales) {
    const canvases = renderAllAt(scale);
    const r = await searchQuality(async (q) => {
      const jpegs = await Promise.all(canvases.map((c) => toJpegBytes(c, q)));
      const bytes = buildPdf(jpegs.map((jpeg, i) => ({ jpeg, width: canvases[i].width, height: canvases[i].height })));
      return { size: bytes.length, bytes };
    }, hi, { qMin });
    last = { ...r, canvases, scale };
    if (r.fits) break;
  }
  return {
    bytes: last.bytes, padded: false, fits: last.fits, quality: last.q, scale: last.scale,
    width: last.canvases[0].width, height: last.canvases[0].height, pages: last.canvases.length,
    belowMin: last.fits && last.bytes.length < lo,
  };
}
