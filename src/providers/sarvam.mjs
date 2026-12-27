// Real Sarvam provider — Document AI jobs + Token Factory chat.
// Auth: header `api-subscription-key` (Authorization: Bearer is INVALID for Document AI).
import { readFileSync } from 'node:fs';
import { SARVAM_API_KEY, SARVAM_BASE_URL, SARVAM_VISION_MODEL, SARVAM_LLM_MODEL } from '../config.mjs';
import { poll, sleep, id } from '../util.mjs';

export const kind = 'sarvam';

const TERMINAL = new Set(['completed', 'partially_completed', 'failed', 'rejected']);

function toBuffer(file) {
  if (Buffer.isBuffer(file)) return file;
  if (file && file.data != null) return Buffer.from(file.data);
  if (typeof file === 'string') return readFileSync(file);
  throw new Error('sarvam: unsupported file argument');
}

function headers(extra = {}) {
  return { 'api-subscription-key': SARVAM_API_KEY, ...extra };
}

async function parseJson(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

async function submit(endpoint, form, extraHeaders = {}) {
  const res = await fetch(`${SARVAM_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: headers(extraHeaders),
    body: form,
  });
  const body = await parseJson(res);
  if (res.status === 401) throw Object.assign(new Error('unauthorized (bad api-subscription-key)'), { code: 'UNAUTHORIZED', status: 401 });
  if (res.status === 402) throw Object.assign(new Error('insufficient_quota_error'), { code: 'INSUFFICIENT_CREDITS', status: 402 });
  if (res.status === 429) throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMITED', status: 429, retryAfter: Number(res.headers.get('retry-after') || 0) });
  if (res.status >= 500) throw Object.assign(new Error(`provider ${res.status}`), { code: 'PROVIDER_ERROR', status: res.status });
  if (!res.ok) throw Object.assign(new Error(`provider ${res.status}`), { code: 'PROVIDER_ERROR', status: res.status, body });
  return body;
}

// 429 → wait Retry-After; 5xx and transient network failures → backoff
// 1s then 2s; 402/401 → fail fast. Max 3 total tries.
async function submitWithRetry(endpoint, form, extraHeaders = {}) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await submit(endpoint, form, extraHeaders);
    } catch (e) {
      last = e;
      if (attempt === 2 || (e.status !== 429 && e.status < 500) ||
          (!e.status && !extraHeaders['Idempotency-Key'])) throw e;
      const wait = e.code === 'RATE_LIMITED' ? (e.retryAfter * 1000 || 1000) : 1000 * 2 ** attempt;
      await sleep(wait);
    }
  }
  throw last;
}

async function getJson(endpoint) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${SARVAM_BASE_URL}${endpoint}`, { headers: headers() });
      const body = await parseJson(res);
      if (res.status === 401) throw Object.assign(new Error('unauthorized (bad api-subscription-key)'), { code: 'UNAUTHORIZED', status: 401 });
      if (res.status === 402) throw Object.assign(new Error('insufficient_quota_error'), { code: 'INSUFFICIENT_CREDITS', status: 402 });
      if (res.status === 429) throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMITED', status: 429, retryAfter: Number(res.headers.get('retry-after') || 0) });
      if (!res.ok) throw Object.assign(new Error(`provider ${res.status}`), { code: 'PROVIDER_ERROR', status: res.status, body });
      return body;
    } catch (e) {
      last = e;
      if (attempt === 2 || (e.status !== 429 && e.status < 500)) throw e;
      const wait = e.code === 'RATE_LIMITED' ? (e.retryAfter * 1000 || 1000) : 1000 * 2 ** attempt;
      await sleep(wait);
    }
  }
  throw last;
}

function jobIdOf(sub) {
  return sub.job_id || sub.id || sub.jobId;
}

async function pollJob(jobId) {
  return poll(
    async () => getJson(`/doc-ai/v1/job/${jobId}/status`),
    { intervalMs: 5000, timeoutMs: 30 * 60 * 1000, isTerminal: (s) => TERMINAL.has(s.status) },
  );
}

async function finishJob(sub) {
  const jobId = jobIdOf(sub);
  if (!jobId) throw Object.assign(new Error('provider: no job id'), { code: 'PROVIDER_ERROR' });
  const status = await pollJob(jobId);
  if (!TERMINAL.has(status.status)) throw Object.assign(new Error('provider poll timed out'), { code: 'PROVIDER_ERROR' });
  if (status.status === 'failed' || status.status === 'rejected') {
    throw Object.assign(new Error(`provider job ${status.status}`), { code: 'PROVIDER_ERROR', status: status.status, detail: status });
  }
  const results = await getJson(`/doc-ai/v1/job/${jobId}/results`);
  if (status.status === 'partially_completed') {
    results.usage = { ...status.usage, ...results.usage, partial: true };
  }
  return { jobId, results };
}

function filePart(file, filename) {
  return new Blob([toBuffer(file)], { type: 'application/octet-stream' });
}

export async function classify(file, opts = {}) {
  const form = new FormData();
  form.append('file', filePart(file), opts.filename || 'document.pdf');
  form.append('language', opts.language || 'en-IN');
  if (opts.categories) form.append('config', JSON.stringify({ categories: opts.categories }));
  const sub = await submitWithRetry('/doc-ai/v1/job/classify', form);
  const { jobId, results } = await finishJob(sub);
  const r = results.result || results;
  return { type: r.type || r.classification || '', confidence: r.confidence ?? 0, reasoning: r.reasoning,
    usage: results.usage, job_id: jobId };
}

// Normalize the API's mirrored nested annotations into the flat path map the
// rest of the system consumes (same shape as the mock provider's sidecar).
function flattenAnnotations(result, annotations) {
  const out = {};
  const walk = (val, ann, prefix) => {
    if (Array.isArray(val)) {
      const annArr = Array.isArray(ann) ? ann : [];
      val.forEach((v, i) => walk(v, annArr[i], `${prefix}[${i}]`));
    } else if (val && typeof val === 'object') {
      const annObj = (ann && typeof ann === 'object') ? ann : {};
      for (const k of Object.keys(val)) walk(val[k], annObj[k], prefix ? `${prefix}.${k}` : k);
    } else {
      const a = (ann && typeof ann === 'object') ? ann : {};
      out[prefix] = { confidence: a.confidence ?? 0, sources: a.sources || [] };
    }
  };
  walk(result, annotations, '');
  return out;
}

export async function extract(file, schema, opts = {}) {
  const form = new FormData();
  form.append('file', filePart(file), opts.filename || 'document.pdf');
  form.append('schema', JSON.stringify(schema));
  form.append('language', opts.language || 'en-IN');
  form.append('output_format', 'json');
  form.append('mode', opts.mode || 'basic');
  form.append('model', SARVAM_VISION_MODEL);
  if (opts.instructions) form.append('instructions', opts.instructions);
  if (opts.auto_orient != null) form.append('auto_orient', String(opts.auto_orient));
  const extra = { 'Idempotency-Key': opts.idempotency_key || id('extract') };
  const sub = await submitWithRetry('/doc-ai/v1/job/extract', form, extra);
  const { jobId, results } = await finishJob(sub);
  return {
    result: results.result,
    annotations: flattenAnnotations(results.result, results.annotations),
    source_map: results.source_map,
    documents: results.documents,
    usage: results.usage,
    job_id: jobId,
  };
}

export async function parse(file, opts = {}) {
  const form = new FormData();
  form.append('file', filePart(file), opts.filename || 'document.pdf');
  form.append('language', opts.language || 'en-IN');
  form.append('output_format', opts.output_format || 'md');
  const sub = await submitWithRetry('/doc-ai/v1/job/parse', form);
  const { jobId, results } = await finishJob(sub);
  return { markdown: results.markdown, html: results.html, pages: results.pages || [], usage: results.usage, job_id: jobId };
}

export async function split(file, opts = {}) {
  const form = new FormData();
  form.append('file', filePart(file), opts.filename || 'document.pdf');
  const sub = await submitWithRetry('/doc-ai/v1/job/split', form);
  const { jobId, results } = await finishJob(sub);
  return { segments: results.segments || [], job_id: jobId };
}

export async function translate(file, opts = {}) {
  const form = new FormData();
  form.append('file', filePart(file), opts.filename || 'document.pdf');
  form.append('source_language', opts.language || 'en-IN');
  form.append('target_language', opts.target_language || 'hi-IN');
  const sub = await submitWithRetry('/doc-ai/v1/job/translate', form);
  const { jobId, results } = await finishJob(sub);
  return { translated: results.translated || results.translated_text || '', job_id: jobId };
}
