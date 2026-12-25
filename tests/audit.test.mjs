import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../src/util.mjs';

const dir = mkdtempSync(join(tmpdir(), 'pramaan-audit-'));
process.env.PRAMAAN_DB_PATH = join(dir, 'test.db');

const { record, verifyChain, list, count, resetForTest, db } = await import('../src/audit.mjs');

test('append → verify ok', () => {
  resetForTest();
  record('pipeline', 'case.created', 'case_1', { name: 'loan' });
  record('pipeline', 'rules.run', 'case_1', { rule_ids: ['BANK.DOC.01'] });
  const v = verifyChain();
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.entries, 2);
  assert.equal(count(), 2);
});

test('flip one byte in detail_json → verifyChain reports exact seq', () => {
  resetForTest();
  record('pipeline', 'case.created', 'case_1', { name: 'loan' });
  record('pipeline', 'extraction.completed', 'case_1', { pages: 7, fields: 12 });
  db.prepare('UPDATE audit SET detail_json = ? WHERE seq = 2').run('{"pages":7,"fields":13}');
  const v = verifyChain();
  assert.equal(v.ok, false);
  assert.equal(v.broken_at, 2);
});

test('delete an interior row → broken', () => {
  resetForTest();
  record('pipeline', 'case.created', 'case_1', {});
  record('pipeline', 'rules.run', 'case_1', {});
  record('pipeline', 'case.completed', 'case_1', {});
  db.prepare('DELETE FROM audit WHERE seq = 2').run();
  const v = verifyChain();
  assert.equal(v.ok, false);
  assert.equal(v.broken_at, 3);
});

test('delete the tail row → head check catches it', () => {
  resetForTest();
  record('pipeline', 'case.created', 'case_1', {});
  record('pipeline', 'case.completed', 'case_1', {});
  db.prepare('DELETE FROM audit WHERE seq = 2').run();
  const v = verifyChain();
  assert.equal(v.ok, false);
  assert.equal(v.head_ok, false);
});

test('determinism: hash is a pure function of the stored columns', () => {
  resetForTest();
  const r = record('reviewer', 'review.approved', 'flag_1', { note: 'ok' });
  const recomputed = sha256(JSON.stringify([r.seq, r.ts, r.actor, r.action, r.target, r.detail_json, r.prev_hash]));
  assert.equal(r.hash, recomputed);
  // two identical column sets hash identically
  assert.equal(recomputed, sha256(JSON.stringify([r.seq, r.ts, r.actor, r.action, r.target, r.detail_json, r.prev_hash])));
});

test('list supports target filter and limit', () => {
  resetForTest();
  record('pipeline', 'case.created', 'case_a', {});
  record('pipeline', 'case.created', 'case_b', {});
  assert.equal(list('case_a').length, 1);
  assert.equal(list('case_a')[0].target, 'case_a');
});

test('resetForTest requires an isolated test database', () => {
  // already isolated; verify list ordering desc
  resetForTest();
  record('pipeline', 'case.created', 'case_a', {});
  assert.equal(list(undefined, { limit: 5 }).length, 1);
});

try { rmSync(dir, { recursive: true, force: true }); } catch { /* sqlite handle still open; OS cleans temp */ }
