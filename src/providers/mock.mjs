// Deterministic mock provider — reads samples/**/sidecar.json, never fabricates.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SAMPLES_DIR } from '../config.mjs';
import { sha256FileBuf, sleep } from '../util.mjs';

export const kind = 'mock';

let index = null;
function buildIndex() {
  const map = new Map();
  const dirs = readdirSync(SAMPLES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const d of dirs) {
    const sidecarPath = join(SAMPLES_DIR, d.name, 'sidecar.json');
    if (!existsSync(sidecarPath)) continue;
    const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));
    for (const [filename, doc] of Object.entries(sidecar.documents || {})) {
      map.set(doc.sha256, { filename, doc });
    }
  }
  return map;
}
function getIndex() {
  if (!index) index = buildIndex();
  return index;
}

function toBuffer(file) {
  if (Buffer.isBuffer(file)) return file;
  if (file && file.data != null) return Buffer.from(file.data);
  if (typeof file === 'string') return readFileSync(file);
  throw new Error('mock: unsupported file argument');
}

function resolve(file) {
  const buf = toBuffer(file);
  const sha = sha256FileBuf(buf);
  const entry = getIndex().get(sha);
  if (!entry) throw new Error('mock: unknown file (no matching sidecar sha256)');
  return { buf, sha, ...entry };
}

// Seeded per-document delay: first SHA-256 byte modulo 201 plus 200 ms.
async function mockDelay(buf) {
  const firstByte = parseInt(sha256FileBuf(buf).slice(0, 2), 16);
  await sleep((firstByte % 201) + 200);
}

export async function classify(file, opts = {}) {
  const { buf, doc } = resolve(file);
  await mockDelay(buf);
  const c = doc.classify;
  return { type: c.type, confidence: c.confidence, reasoning: c.reasoning, review_flag: c.review_flag, job_id: c.job_id };
}

export async function extract(file, schema, opts = {}) {
  const { buf, filename, doc } = resolve(file);
  await mockDelay(buf);
  const ex = doc.extract;
  const annotations = JSON.parse(JSON.stringify(ex.annotations));
  const degrade = opts.degrade && opts.degrade[filename];
  if (degrade) {
    for (const [path, conf] of Object.entries(degrade)) {
      if (annotations[path]) annotations[path].confidence = conf;
    }
  }
  return {
    result: ex.result,
    annotations,
    source_map: ex.source_map,
    documents: ex.documents,
    usage: ex.usage,
    job_id: ex.job_id,
  };
}

export async function parse(file, opts = {}) {
  const { buf, filename, doc } = resolve(file);
  await mockDelay(buf);
  if (doc.parse) return doc.parse;
  return { markdown: '', pages: [], job_id: `mock_${filename}_parse` };
}

export async function translate(file, opts = {}) {
  const { buf, filename } = resolve(file);
  await mockDelay(buf);
  const target = opts.target_language || 'hi-IN';
  return { translated: `[${target}] mock translation of ${filename}`, job_id: `mock_${filename}_translate` };
}

export async function split(file, opts = {}) {
  const { buf, filename, doc } = resolve(file);
  await mockDelay(buf);
  if (doc.split) return doc.split;
  return { segments: [{ start: 1, end: doc.pages, type: doc.type }], job_id: `mock_${filename}_split` };
}
