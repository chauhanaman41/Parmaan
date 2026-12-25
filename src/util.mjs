import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function id(prefix) {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

export function sha256(input) {
  return createHash('sha256').update(String(input)).digest('hex');
}

export function sha256FileBuf(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function sha256File(path) {
  return sha256FileBuf(readFileSync(path));
}

export function nowIso() {
  return new Date().toISOString();
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function poll(getStatus, { intervalMs = 5000, timeoutMs = 30 * 60 * 1000, isTerminal = () => false } = {}) {
  const start = Date.now();
  for (;;) {
    const s = await getStatus();
    if (isTerminal(s)) return s;
    if (Date.now() - start >= timeoutMs) return s;
    await sleep(intervalMs);
  }
}

export function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function normString(s) {
  if (s == null) return '';
  return String(s).normalize('NFKC').trim().toLowerCase();
}

export function normDate(s) {
  if (s == null) return null;
  if (s instanceof Date) return s.toISOString().slice(0, 10);
  const str = String(s).trim();
  if (!str) return null;
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return str;
  m = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = Date.parse(str);
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return null;
}

export function normAmount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v == null) return null;
  let s = String(v).trim();
  s = s.replace(/[₹Rs.\s,]/g, '').replace(/INR/gi, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normValue(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if (s === '') return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(s)) return normDate(s);
  if (/^-?[₹]?\s?\d[\d,]*\.?\d*$/.test(s)) return normAmount(s);
  return normString(s);
}

export function valuesEqual(a, b, { tolerance = 1 } = {}) {
  const na = normValue(a);
  const nb = normValue(b);
  if (typeof na === 'number' && typeof nb === 'number') {
    return Math.abs(na - nb) <= tolerance;
  }
  return na === nb;
}

export function inr(n) {
  if (n == null) return '₹0';
  const neg = n < 0;
  const abs = Math.abs(n);
  const s = abs.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return (neg ? '-₹' : '₹') + s;
}

export function deepGet(obj, path) {
  if (obj == null) return undefined;
  const keys = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = obj;
  for (const k of keys) {
    if (cur == null) return undefined;
    cur = cur[k];
  }
  return cur;
}

export function flatten(obj, prefix = '') {
  const out = {};
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => Object.assign(out, flatten(v, `${prefix}[${i}]`)));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      Object.assign(out, flatten(v, prefix ? `${prefix}.${k}` : k));
    }
  } else {
    out[prefix] = obj;
  }
  return out;
}

export function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function sum(arr) {
  return arr.reduce((a, b) => a + b, 0);
}

export function parseMultipartBody(buf, boundary) {
  const parts = [];
  const b = Buffer.from(boundary);
  const delim = Buffer.concat([Buffer.from('--'), b]);
  let idx = buf.indexOf(delim);
  if (idx === -1) return parts;
  idx += delim.length;
  while (idx < buf.length) {
    if (buf[idx] === 13 && buf[idx + 1] === 10) idx += 2;
    if (buf.slice(idx, idx + 2).toString() === '--') break;
    const headerEnd = buf.indexOf('\r\n\r\n', idx);
    if (headerEnd === -1) break;
    const header = buf.slice(idx, headerEnd).toString('utf8');
    let next = buf.indexOf(delim, headerEnd);
    if (next === -1) next = buf.length;
    let dataEnd = next;
    if (buf[dataEnd - 2] === 13 && buf[dataEnd - 1] === 10) dataEnd -= 2;
    const data = buf.slice(headerEnd + 4, dataEnd);
    const name = /name="([^"]*)"/.exec(header);
    const filename = /filename="([^"]*)"/.exec(header);
    parts.push({
      name: name ? name[1] : null,
      filename: filename ? filename[1] : null,
      contentType: /content-type:\s*([^\r\n]+)/i.exec(header)?.[1] || null,
      data,
    });
    idx = next + delim.length;
  }
  return parts;
}
