import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = dirname(__dirname);

function loadDotEnv() {
  const p = join(ROOT_DIR, '.env');
  if (!existsSync(p)) return;
  const txt = readFileSync(p, 'utf8');
  for (const line of txt.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const eq = s.indexOf('=');
    if (eq === -1) continue;
    const key = s.slice(0, eq).trim();
    let val = s.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadDotEnv();
if (process.argv[1] === join(ROOT_DIR, 'src', 'server.mjs') && process.argv.includes('--live')) {
  process.env.PRAMAAN_PROVIDER = 'sarvam';
}

export const DATA_DIR = join(ROOT_DIR, 'data');
export const SAMPLES_DIR = join(ROOT_DIR, 'samples');
export const REPORTS_DIR = join(ROOT_DIR, 'reports');
export const WEB_DIR = join(ROOT_DIR, 'web');

export const SARVAM_API_KEY = process.env.SARVAM_API_KEY || '';
export const SARVAM_BASE_URL = process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai';
export const SARVAM_VISION_MODEL = process.env.SARVAM_VISION_MODEL || 'sarvam-vision-v1';
export const SARVAM_LLM_MODEL = process.env.SARVAM_LLM_MODEL || 'sarvam-105b';
export const HOST = process.env.HOST || '127.0.0.1';
export const PORT = Number(process.env.PORT || 4310);
export const AUTO_TRUST = Number(process.env.AUTO_TRUST || 0.90);
export const REVIEW_BAND = Number(process.env.REVIEW_BAND || 0.60);
export const RETAIN_RAW = Number(process.env.SARVAM_RETAIN_RAW || 0);

export const SARVAM_PRICES = {
  parse: 0.5,
  extract_basic: 1.0,
  extract_advanced: 2.5,
  split: 0.75,
  classify: 0.5,
  translate_per_1000_chars: 5,
};
export const SARVAM_LLM_PRICE_IN = 10;
export const SARVAM_LLM_PRICE_OUT = 25;
export const INFRA_PER_CASE_INR = 3;

export function providerMode() {
  const p = process.env.PRAMAAN_PROVIDER || 'auto';
  // A saved key is not permission to spend credits during development.
  if (p === 'mock' || p === 'auto') return 'mock';
  if (p === 'sarvam') {
    if (!SARVAM_API_KEY) {
      throw new Error('PRAMAAN_PROVIDER=sarvam requires SARVAM_API_KEY to be set');
    }
    return 'sarvam';
  }
  throw new Error('PRAMAAN_PROVIDER must be mock, auto or sarvam');
}

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(REPORTS_DIR, { recursive: true });
