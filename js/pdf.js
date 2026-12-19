// Minimal PDF writer: one JPEG image per page. No dependencies, works offline.

const A4_W = 595.28;
const A4_H = 841.89;

/**
 * @param {{jpeg: Uint8Array, width: number, height: number}[]} pages
 * @returns {Uint8Array}
 */
export function buildPdf(pages) {
  if (!pages.length) throw new Error('No pages');
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = []; // byte offset of object number (index + 1)
  let pos = 0;
  const push = (data) => {
    const u8 = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(u8);
    pos += u8.length;
  };
  const startObj = (n) => { offsets[n - 1] = pos; push(`${n} 0 obj\n`); };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object layout: 1 catalog, 2 pages tree, then 3 objects per page
  const pageObj = (i) => 3 + i * 3;
  const kids = pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ');

  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObj(2);
  push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const scale = Math.min(A4_W / p.width, A4_H / p.height);
    const w = +(p.width * scale).toFixed(2);
    const h = +(p.height * scale).toFixed(2);
    const pg = pageObj(i), content = pg + 1, img = pg + 2;
    const stream = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;

    startObj(pg);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>\nendobj\n`);
    startObj(content);
    push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
    startObj(img);
    push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });

  const total = 2 + pages.length * 3;
  const xrefPos = pos;
  let xref = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let n = 0; n < total; n++) xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(pos);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
