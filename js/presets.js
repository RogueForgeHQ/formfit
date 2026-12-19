// Preset schema, validation and byte-window logic. Pure (no DOM).

export const CATEGORIES = ['photo', 'signature', 'document'];
export const OUTPUTS = ['jpeg', 'pdf'];

/**
 * Portals disagree on whether 1 KB = 1000 or 1024 bytes. To be safe under both
 * readings we aim for [minKB * 1024, maxKB * 1000]. If that window is empty
 * (e.g. 49-50 KB) we fall back to the widest interpretation.
 */
export function byteWindow(minKB, maxKB) {
  const min = Number(minKB) || 0;
  let lo = Math.ceil(min * 1024);
  let hi = Math.floor(maxKB * 1000);
  if (min > 0 && lo > hi) { lo = Math.ceil(min * 1000); hi = Math.floor(maxKB * 1024); }
  return { lo, hi };
}

/** @returns {string[]} list of problems; empty means valid */
export function validatePreset(p) {
  const errs = [];
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!p || typeof p !== 'object') return ['preset must be an object'];

  if (typeof p.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) errs.push('id must be lowercase-kebab-case');
  if (typeof p.name !== 'string' || !p.name.trim()) errs.push('name is required');
  if (!CATEGORIES.includes(p.category)) errs.push(`category must be one of ${CATEGORIES.join(', ')}`);
  if (!OUTPUTS.includes(p.output)) errs.push(`output must be one of ${OUTPUTS.join(', ')}`);

  if (!isNum(p.maxKB) || p.maxKB <= 0) errs.push('maxKB must be a positive number');
  if (p.minKB !== undefined && (!isNum(p.minKB) || p.minKB < 0)) errs.push('minKB must be a number >= 0');
  if (isNum(p.minKB) && isNum(p.maxKB) && p.minKB > p.maxKB) errs.push('minKB must not exceed maxKB');

  const hasW = p.width !== undefined, hasH = p.height !== undefined;
  if (hasW !== hasH) errs.push('width and height must be given together');
  if (hasW && hasH && !(Number.isInteger(p.width) && p.width > 0 && Number.isInteger(p.height) && p.height > 0)) {
    errs.push('width and height must be positive integers (pixels)');
  }
  if (p.aspect !== undefined && !/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(p.aspect)) errs.push('aspect must look like "3.5:4.5"');
  if (p.maxSide !== undefined && !(Number.isInteger(p.maxSide) && p.maxSide >= 100)) errs.push('maxSide must be an integer >= 100');
  if (p.background !== undefined && !/^#[0-9a-fA-F]{6}$/.test(p.background)) errs.push('background must be a #rrggbb colour');
  if (p.category !== 'document' && !(hasW || p.aspect)) errs.push('photo/signature presets need width+height or aspect');
  if (p.lastVerified !== null && p.lastVerified !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(p.lastVerified)) {
    errs.push('lastVerified must be null or YYYY-MM-DD');
  }
  if (p.source !== undefined && p.source !== null && typeof p.source !== 'string') errs.push('source must be a URL string or null');
  return errs;
}

/** Output pixel size for a crop-style preset (photo/signature). */
export function targetSize(p) {
  if (p.width && p.height) return { w: p.width, h: p.height };
  const [aw, ah] = p.aspect.split(':').map(Number);
  const side = p.maxSide || 600;
  return aw >= ah
    ? { w: side, h: Math.round((side * ah) / aw) }
    : { w: Math.round((side * aw) / ah), h: side };
}

export async function loadPresets(base = 'presets/') {
  const idx = await (await fetch(`${base}index.json`)).json();
  const list = await Promise.all(idx.presets.map(async (id) => (await fetch(`${base}${id}.json`)).json()));
  return list.filter((p) => validatePreset(p).length === 0);
}
