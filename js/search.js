// Pure quality search: find the best (highest) quality whose output still fits.

/**
 * @param {(q:number)=>Promise<{size:number}>} sizeAt  encodes at quality q and reports its size
 * @param {number} hi  maximum allowed size in bytes
 * @returns {Promise<{size:number, q:number, fits:boolean}>} result of sizeAt plus q and fits flag
 */
export async function searchQuality(sizeAt, hi, { qMin = 0.2, qMax = 0.95, iterations = 8 } = {}) {
  const top = await sizeAt(qMax);
  if (top.size <= hi) return { ...top, q: qMax, fits: true };

  const bottom = await sizeAt(qMin);
  if (bottom.size > hi) return { ...bottom, q: qMin, fits: false };

  let best = { ...bottom, q: qMin, fits: true };
  let a = qMin, b = qMax;
  for (let i = 0; i < iterations; i++) {
    const m = (a + b) / 2;
    const r = await sizeAt(m);
    if (r.size <= hi) { best = { ...r, q: m, fits: true }; a = m; } else { b = m; }
  }
  return best;
}
