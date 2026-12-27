// Provider dispatcher — mock and sarvam implement the same interface
// (API_CONTRACTS §2); the mode comes from config at call time so tests can
// force mock even when a key is present.
import * as mock from './mock.mjs';
import * as sarvam from './sarvam.mjs';
import { providerMode, SARVAM_VISION_MODEL } from '../config.mjs';
import { sha256, sha256FileBuf } from '../util.mjs';

export function kind() {
  return providerMode();
}

const impl = () => (kind() === 'sarvam' ? sarvam : mock);

// Single-user process only. Keep normalized results briefly, never source bytes.
// Share a pending job too, so concurrent intakes cannot submit the same work twice.
const jobs = new Map();
async function documentJob(operation, file, schema, opts) {
  const provider = impl();
  const run = () => operation === 'extract'
    ? provider.extract(file, schema, opts)
    : provider[operation](file, opts);
  if (provider !== sarvam || !Buffer.isBuffer(file)) return run();
  const { idempotency_key, ...settings } = opts;
  const key = sha256(JSON.stringify([operation, SARVAM_VISION_MODEL, sha256FileBuf(file), schema, settings]));
  const hit = jobs.get(key);
  if (hit) return { ...structuredClone(await hit), reused: true };

  const pending = run();
  jobs.set(key, pending);
  try {
    const result = await pending;
    const usable = !result.usage?.partial && !result.usage?.pages_failed && (operation === 'classify'
      ? !!result.type
      : operation === 'parse' ? !!result.markdown
      : !!result.result && Object.keys(result.annotations).length > 0);
    if (!usable || jobs.size > 64) jobs.delete(key);
    else setTimeout(() => {
      if (jobs.get(key) === pending) jobs.delete(key);
    }, 15 * 60_000).unref();
    return structuredClone(result);
  } catch (error) {
    jobs.delete(key);
    throw error;
  }
}

export async function classify(file, opts = {}) {
  return documentJob('classify', file, null, opts);
}

export async function extract(file, schema, opts = {}) {
  return documentJob('extract', file, schema, opts);
}

export async function parse(file, opts = {}) {
  return documentJob('parse', file, null, opts);
}

export async function translate(file, opts = {}) {
  return impl().translate(file, opts);
}

export async function split(file, opts = {}) {
  return impl().split(file, opts);
}
