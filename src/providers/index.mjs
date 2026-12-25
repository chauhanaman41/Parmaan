// Provider dispatcher — mock and sarvam implement the same interface
// (API_CONTRACTS §2); the mode comes from config at call time so tests can
// force mock even when a key is present.
import * as mock from './mock.mjs';
import * as sarvam from './sarvam.mjs';
import { providerMode } from '../config.mjs';

export function kind() {
  try {
    return providerMode() === 'sarvam' ? 'sarvam' : 'mock';
  } catch {
    return 'mock';
  }
}

const impl = () => (kind() === 'sarvam' ? sarvam : mock);

export async function classify(file, opts = {}) {
  return impl().classify(file, opts);
}

export async function extract(file, schema, opts = {}) {
  return impl().extract(file, schema, opts);
}

export async function parse(file, opts = {}) {
  return impl().parse(file, opts);
}

export async function translate(file, opts = {}) {
  return impl().translate(file, opts);
}

export async function split(file, opts = {}) {
  return impl().split(file, opts);
}
