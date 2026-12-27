import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { sha256, nowIso } from './util.mjs';
import { DATA_DIR } from './config.mjs';

const DB_PATH = process.env.PRAMAAN_DB_PATH || join(DATA_DIR, 'pramaan.db');
if (DB_PATH !== ':memory:') mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY,
    ts TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_head (
    id INTEGER PRIMARY KEY CHECK (id = 0),
    last_seq INTEGER NOT NULL,
    last_hash TEXT NOT NULL
  );
`);

function sortedStringify(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(sortedStringify).join(',') + ']';
  if (obj && typeof obj === 'object') {
    const keys = Object.keys(obj).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + sortedStringify(obj[k])).join(',') + '}';
  }
  return JSON.stringify(obj);
}

function computeHash(seq, ts, actor, action, target, detailJson, prevHash) {
  return sha256(JSON.stringify([seq, ts, actor, action, target, detailJson, prevHash]));
}

export function record(actor, action, target, detail) {
  const detailJson = sortedStringify(detail || {});
  // SAVEPOINT is atomic alone and nests inside document writes on Node 22.
  db.exec('SAVEPOINT audit_record');
  try {
    const max = db.prepare('SELECT COALESCE(MAX(seq),0) AS m FROM audit').get().m;
    const seq = max + 1;
    const prev = seq === 1 ? '0'.repeat(64) : db.prepare('SELECT hash FROM audit WHERE seq = ?').get(seq - 1).hash;
    const ts = nowIso();
    const hash = computeHash(seq, ts, actor, action, target, detailJson, prev);
    db.prepare('INSERT INTO audit (seq, ts, actor, action, target, detail_json, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?)')
      .run(seq, ts, actor, action, target, detailJson, prev, hash);
    db.prepare('INSERT OR REPLACE INTO audit_head (id, last_seq, last_hash) VALUES (0, ?, ?)').run(seq, hash);
    db.exec('RELEASE audit_record');
    return { seq, ts, actor, action, target, detail: detail || {}, detail_json: detailJson, prev_hash: prev, hash };
  } catch (e) {
    db.exec('ROLLBACK TO audit_record; RELEASE audit_record');
    throw e;
  }
}

export function verifyChain() {
  const rows = db.prepare('SELECT seq, ts, actor, action, target, detail_json, prev_hash, hash FROM audit ORDER BY seq').all();
  const head = db.prepare('SELECT last_seq, last_hash FROM audit_head WHERE id = 0').get();
  let headOk;
  if (!head) {
    headOk = rows.length === 0;
  } else if (rows.length === 0) {
    headOk = false;
  } else {
    const last = rows[rows.length - 1];
    headOk = head.last_seq === last.seq && head.last_hash === last.hash;
  }
  let brokenAt = null;
  let prevHash = '0'.repeat(64);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.seq !== i + 1) { brokenAt = r.seq; break; }
    if (r.prev_hash !== prevHash) { brokenAt = r.seq; break; }
    if (computeHash(r.seq, r.ts, r.actor, r.action, r.target, r.detail_json, r.prev_hash) !== r.hash) {
      brokenAt = r.seq;
      break;
    }
    prevHash = r.hash;
  }
  return { ok: brokenAt === null && headOk, broken_at: brokenAt, head_ok: headOk, entries: rows.length };
}

export function list(target, { limit = 100 } = {}) {
  if (target) {
    return db.prepare('SELECT * FROM audit WHERE target = ? ORDER BY seq DESC LIMIT ?').all(target, limit);
  }
  return db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT ?').all(limit);
}

export function count() {
  return db.prepare('SELECT COUNT(*) AS c FROM audit').get().c;
}

export function resetForTest() {
  if (!process.env.PRAMAAN_DB_PATH) {
    throw new Error('resetForTest only allowed with PRAMAAN_DB_PATH set (isolated test database)');
  }
  db.exec('DELETE FROM audit; DELETE FROM audit_head;');
}
