// Minimal pure-JS PDF writer: Helvetica text + lines/rects. No dependencies.
// Input pages use top-down y coordinates; this module converts to PDF space.
import { writeFileSync } from 'node:fs';

const PAGE_W = 612;
const PAGE_H = 792;

function esc(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// Helvetica is WinAnsi only; keep text ASCII (callers print "INR" not "₹").
function ascii(s) {
  return String(s).replace(/[^\x20-\x7E]/g, '');
}

function contentStream(page, height) {
  const ops = [];
  for (const l of page.lines || []) {
    ops.push(`${l.x1} ${height - l.y1} m ${l.x2} ${height - l.y2} l S`);
  }
  for (const r of page.rects || []) {
    ops.push(`${r.x} ${height - r.y - r.h} ${r.w} ${r.h} re S`);
  }
  for (const t of page.texts || []) {
    const size = t.size || 10;
    const y = height - t.y - size;
    ops.push(`BT /F1 ${size} Tf ${t.x} ${y} Td (${esc(ascii(t.t))}) Tj ET`);
  }
  return ops.join('\n');
}

export function writePdf(path, pages, { title = 'Pramaan' } = {}) {
  const N = pages.length;
  const catalogId = 1;
  const pagesId = 2;
  const pageIds = pages.map((_, i) => 3 + i);
  const fontId = 3 + N;
  const contentIds = pages.map((_, i) => 4 + N + i);
  const infoId = 4 + 2 * N;
  const total = infoId;

  const streams = pages.map((p, i) => contentStream(p, p.height || PAGE_H));

  const body = [];
  body.push(`${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`);
  body.push(`${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${N} >>\nendobj\n`);
  pageIds.forEach((id, i) => {
    const w = pages[i].width || PAGE_W;
    const h = pages[i].height || PAGE_H;
    body.push(`${id} 0 obj\n<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentIds[i]} 0 R >>\nendobj\n`);
  });
  body.push(`${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  contentIds.forEach((id, i) => {
    const s = streams[i];
    body.push(`${id} 0 obj\n<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream\nendobj\n`);
  });
  // Fixed /CreationDate so regeneration is reproducible (no build time embedded).
  const creationDate = "D:20261224000000+00'00'";
  body.push(`${infoId} 0 obj\n<< /Title (${esc(title)}) /Producer (Pramaan) /CreationDate (${creationDate}) >>\nendobj\n`);

  let out = '%PDF-1.4\n';
  const offsets = [];
  for (const obj of body) {
    offsets.push(Buffer.byteLength(out));
    out += obj;
  }
  const xrefStart = Buffer.byteLength(out);
  out += `xref\n0 ${total + 1}\n`;
  out += '0000000000 65535 f \n';
  for (const off of offsets) {
    out += off.toString().padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${total + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  writeFileSync(path, out, 'utf8');
  return Buffer.byteLength(out);
}
