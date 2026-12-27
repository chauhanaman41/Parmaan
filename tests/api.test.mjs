// REST API tests (TEST_PLAN §4): intake, run + idempotency, polling shape,
// ask, review, export, gallery, upload validation, error envelopes, audit.
// Real HTTP against an ephemeral-port server; mock provider, isolated DB.
import { test, after } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'pramaan-api-'));
process.env.PRAMAAN_DB_PATH = join(dir, 'test.db');
process.env.PRAMAAN_PROVIDER = 'mock';

const { startServer } = await import('../src/server.mjs');
const { db } = await import('../src/audit.mjs');
const { updateCase } = await import('../src/evidence.mjs');
const { ROOT_DIR } = await import('../src/config.mjs');

const server = startServer({ host: '127.0.0.1', port: 0 });
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function req(method, path, body, { raw, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers,
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON body */ }
  return { status: res.status, json, text, headers: res.headers };
}

const panBytes = readFileSync(join(ROOT_DIR, 'samples', 'banking', 'pan_card.pdf'));
const b64 = (buf) => Buffer.from(buf).toString('base64');

let loanCase = null;
let loanReport = null;

test('api: health reports provider, llm and audit chain', async () => {
  const r = await req('GET', '/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, provider: 'mock', llm: 'rules', audit_chain_ok: true });
});

test('api: demo registry lists the five scenarios with descriptions and files', async () => {
  const r = await req('GET', '/api/demo');
  assert.equal(r.status, 200);
  assert.equal(r.json.scenarios.length, 5);
  assert.equal(r.json.provider, 'mock');
  assert.deepEqual(r.json.scenarios.map(s => s.document_inr), [15, 4.5, 10.5, 19, 9]);
  assert.deepEqual(r.json.scenarios.map((s) => s.id), ['loan', 'hindi_stmt', 'claim', 'contract', 'hindi_notice']);
  for (const s of r.json.scenarios) {
    assert.ok(s.name && s.description && s.domain && Array.isArray(s.files) && s.files.length > 0, JSON.stringify(s));
  }
});

test('api: demo run executes the loan scenario end to end', async () => {
  const r = await req('POST', '/api/demo/loan');
  assert.equal(r.status, 200);
  loanCase = r.json.case;
  loanReport = r.json.report;
  assert.equal(loanCase.status, 'review_needed');
  assert.equal(loanCase.stage, 'done');
  assert.equal(loanCase.domain, 'banking');
  assert.ok(loanCase.documents.length >= 6);
  assert.equal(loanReport.case_id, loanCase.id);
  assert.equal(loanReport.cost.total_inr, 18.025);
  assert.equal(loanReport.cost.currency, 'INR');
  assert.ok(loanReport.answers.length >= 8, `expected ≥8 answers, got ${loanReport.answers.length}`);
  assert.ok(loanReport.review_queue.length >= 1);
  assert.equal(loanCase.summary.manual_cost_inr, 500);
  assert.ok(loanCase.summary.fields_extracted > 0);
  assert.ok(loanCase.summary.time_saved_min > 0);
});

test('api: repeated and concurrent runs share one result', async () => {
  const again = await req('POST', `/api/cases/${loanCase.id}/run`);
  assert.equal(again.status, 200);
  assert.deepEqual(again.json.report, loanReport);
  const [a, b] = await Promise.all([
    req('POST', `/api/cases/${loanCase.id}/run`),
    req('POST', `/api/cases/${loanCase.id}/run`),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.deepEqual(a.json.report, loanReport);
  assert.deepEqual(b.json.report, loanReport);
});

test('api: case GET includes evidence, questions and the report', async () => {
  const r = await req('GET', `/api/cases/${loanCase.id}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.case.id, loanCase.id);
  assert.ok(Array.isArray(r.json.evidence) && r.json.evidence.length > 0);
  assert.deepEqual(r.json.questions, []);
  assert.ok(r.json.report && r.json.report.case_id === loanCase.id);
});

test('api: ask answers via the director and appends cost', async () => {
  const r = await req('POST', `/api/cases/${loanCase.id}/ask`, { question: 'show the trend of salary credits' });
  assert.equal(r.status, 200);
  assert.ok(r.json.answers.length >= 1);
  assert.equal(r.json.answers[0].type_id, 23, 'trend family → multi-line chart');
  assert.ok(r.json.answers[0].narrative, 'ask answers carry an LLM narrative');
  const got = await req('GET', `/api/cases/${loanCase.id}`);
  assert.equal(got.json.questions.length, 1);
  assert.equal(got.json.questions[0].question, 'show the trend of salary credits');
  assert.ok(got.json.questions[0].answers.length >= 1);
  // One ask task (1,500 in + 400 out) added to the run's own 1,500/400.
  assert.equal(got.json.case.summary.cost_inr, 18.05);
  const report = got.json.report;
  assert.equal(report.cost.total_inr, 18.05);
  assert.equal(report.cost.input_tokens, 3000);
  assert.equal(report.cost.output_tokens, 800);
});

test('api: ask never crashes on empty or gibberish questions', async () => {
  const empty = await req('POST', `/api/cases/${loanCase.id}/ask`, { question: '' });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.error.code, 'INVALID_INPUT');
  const ws = await req('POST', `/api/cases/${loanCase.id}/ask`, { question: '   ' });
  assert.equal(ws.status, 400);
  const junk = await req('POST', `/api/cases/${loanCase.id}/ask`, { question: 'zzz qqq 123 !!!' });
  assert.equal(junk.status, 200);
  assert.equal(junk.json.answers[0].type_id, 1, 'gibberish falls back to type 1');
});

test('api: review reject requires a note; approve and reject close flags', async () => {
  const open = loanReport.flags.filter((f) => f.status === 'open' && f.review_required);
  assert.ok(open.length >= 1);
  const bad = await req('POST', `/api/cases/${loanCase.id}/review`, { flag_id: open[0].id, action: 'reject' });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, 'INVALID_INPUT');

  const rej = await req('POST', `/api/cases/${loanCase.id}/review`, { flag_id: open[0].id, action: 'reject', note: 'disputed by reviewer' });
  assert.equal(rej.status, 200);
  assert.equal(rej.json.flag.status, 'rejected');
  assert.equal(rej.json.flag.resolved_by, 'reviewer');

  const second = open[1] || loanReport.flags.find((f) => f.status === 'open');
  const app = await req('POST', `/api/cases/${loanCase.id}/review`, { flag_id: second.id, action: 'approve' });
  assert.equal(app.status, 200);
  assert.equal(app.json.flag.status, 'approved');

  const stale = await req('POST', `/api/cases/${loanCase.id}/review`, { flag_id: rej.json.flag.id, action: 'approve' });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.error.code, 'CONFLICT');
});

test('api: review correct supersedes evidence and recomputes the report', async () => {
  const before = await req('GET', `/api/cases/${loanCase.id}`);
  const report = before.json.report;
  const target = report.flags.find((f) => f.status === 'open' && (f.evidence_ids || []).length > 0);
  assert.ok(target, 'an open flag citing evidence exists');
  const evId = target.evidence_ids[0];
  const original = before.json.evidence.find((e) => e.id === evId);
  assert.ok(original, 'cited evidence exists');

  const r = await req('POST', `/api/cases/${loanCase.id}/review`, {
    flag_id: target.id, action: 'correct', evidence_id: evId,
    value: original.value, note: 'reviewer confirmed value',
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));

  const got = await req('GET', `/api/cases/${loanCase.id}`);
  const rows = got.json.evidence.filter((e) => e.id === evId || e.replaces === evId);
  assert.ok(rows.length >= 2, 'original evidence preserved as history');
  const latest = rows.find((e) => e.replaces === evId);
  assert.ok(latest, 'superseding revision recorded');
  assert.equal(latest.status, 'human_override');
  assert.equal(latest.replaces, evId);
  assert.deepEqual(latest.value, original.value);
  const flag = got.json.report.flags.find((f) => f.id === target.id);
  assert.equal(flag.status, 'corrected');
  assert.ok(got.json.report.answers.length >= 8, 'report recomputed after correction');
  assert.deepEqual(got.json.report.cost, report.cost, 'correction retains the existing ledger without new charges');
});

test('api: export returns the report as an attachment and audits its digest', async () => {
  const r = await req('POST', `/api/cases/${loanCase.id}/export`);
  assert.equal(r.status, 200);
  assert.ok(r.headers.get('content-disposition').includes('attachment'));
  const report = JSON.parse(r.text);
  assert.equal(report.case_id, loanCase.id);
  const audit = await req('GET', `/api/cases/${loanCase.id}/audit`);
  assert.ok(audit.json.entries.some((e) => e.action === 'export.created' && e.detail.sha256), 'export digest audited');
});

test('api: case audit filters to case entities; global audit returns latest 100', async () => {
  const r = await req('GET', `/api/cases/${loanCase.id}/audit`);
  assert.equal(r.status, 200);
  assert.equal(r.json.chain_ok, true);
  assert.ok(r.json.entries.length > 0);
  const actions = new Set(r.json.entries.map((e) => e.action));
  for (const a of ['case.created', 'rules.run', 'answer.generated', 'case.completed', 'review.rejected', 'review.corrected']) {
    assert.ok(actions.has(a), `audit trail contains ${a}`);
  }
  const g = await req('GET', '/api/audit');
  assert.equal(g.status, 200);
  assert.equal(g.json.chain_ok, true);
  assert.ok(g.json.entries.length > 0 && g.json.entries.length <= 100);
  for (const e of g.json.entries) assert.ok(e.seq && e.ts && e.hash && e.prev_hash, 'audit entry shape');
});

test('api: audit verify reports chain health', async () => {
  const r = await req('GET', '/api/audit/verify');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.broken_at, null);
  assert.ok(r.json.entries > 0);
});

test('api: gallery lists 100 types, samples all render, id 100 is the quadrant', async () => {
  const types = await req('GET', '/api/gallery');
  assert.equal(types.status, 200);
  assert.equal(types.json.types.length, 100);
  assert.deepEqual(types.json.types.map((t) => t.id), Array.from({ length: 100 }, (_, i) => i + 1));
  for (const t of types.json.types) assert.ok(t.name && t.category && t.when, `type ${t.id}`);

  const samples = await req('GET', '/api/gallery/samples');
  assert.equal(samples.status, 200);
  assert.equal(samples.json.samples.length, 100);

  const q = await req('GET', '/api/gallery/100');
  assert.equal(q.status, 200);
  assert.equal(q.json.type.name, 'quadrant');
  assert.equal(q.json.sample.type, 'quadrant');
  assert.deepEqual(q.json.sample.type_id, 100);

  assert.equal((await req('GET', '/api/gallery/999')).status, 404);
  assert.equal((await req('GET', '/api/gallery/abc')).status, 404);
});

test('api: sample intake stages without running; list returns newest first', async () => {
  const r = await req('POST', '/api/cases', { name: 'API sample case', sample: 'loan' });
  assert.equal(r.status, 201);
  const c = r.json.case;
  assert.equal(c.status, 'intake');
  assert.equal(c.stage, 'intake');
  assert.equal(c.domain, 'banking');
  assert.equal(c.documents.length, 6);
  assert.equal(c.summary, null);

  const list = await req('GET', '/api/cases');
  assert.equal(list.status, 200);
  assert.equal(list.json.cases[0].id, c.id, 'newest first');

  const got = await req('GET', `/api/cases/${c.id}`);
  assert.equal(got.json.report, null);
  assert.deepEqual(got.json.questions, []);
  assert.deepEqual(got.json.evidence, []);
});

test('api: ask, review and export require a completed run', async () => {
  const r = await req('POST', '/api/cases', { name: 'Unrun', sample: 'claim' });
  const id = r.json.case.id;
  assert.equal((await req('POST', `/api/cases/${id}/ask`, { question: 'anything' })).status, 409);
  assert.equal((await req('POST', `/api/cases/${id}/review`, { flag_id: 'flag_x', action: 'approve' })).status, 409);
  assert.equal((await req('POST', `/api/cases/${id}/export`)).status, 409);
});

test('api: failed cases require a new intake to retry', async () => {
  const r = await req('POST', '/api/cases', { name: 'Boom', sample: 'loan' });
  updateCase(r.json.case.id, { status: 'failed', stage: 'failed', error: 'boom' });
  const run = await req('POST', `/api/cases/${r.json.case.id}/run`);
  assert.equal(run.status, 409);
  assert.equal(run.json.error.code, 'CONFLICT');
  assert.ok(run.json.error.message.includes('boom'));
});

test('api: upload validation rejects invalid metadata and bytes', async () => {
  const good = { name: 'pan_card.pdf', language: 'en-IN', dataBase64: b64(panBytes) };
  const checks = [
    [{}, 'name is required'],
    [{ name: 'x' }, 'exactly one'],
    [{ name: 'x', domain: 'bogus', files: [good] }, 'unsupported domain'],
    [{ name: 'x', files: [] }, 'between 1 and 20'],
    [{ name: 'x', files: [{ ...good, language: 'en-US' }] }, 'language'],
    [{ name: 'x', files: [{ ...good, name: '../evil.pdf' }] }, 'invalid path'],
    [{ name: 'x', files: [{ ...good, name: 'fake.pdf', dataBase64: b64(Buffer.from('hello')) }] }, 'signature'],
    [{ name: 'x', files: [good, good] }, 'duplicate'],
    [{ name: 'x', files: [{ ...good, bundle: true }] }, 'separately'],
    [{ name: 'x', sample: 'nope' }, 'unknown scenario'],
    [{ name: 'x', files: [{ ...good, name: 'random.png', dataBase64: b64(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)])) }] }, 'unknown file for mock provider'],
  ];
  for (const [body, needle] of checks) {
    const r = await req('POST', '/api/cases', body);
    assert.equal(r.status, 400, `${needle}: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.error.code, 'INVALID_INPUT');
    assert.ok(String(r.json.error.message).toLowerCase().includes(needle.toLowerCase()), `${needle} → ${r.json.error.message}`);
  }
});

test('api: JSON upload of a known sample file intakes with sidecar metadata', async () => {
  const r = await req('POST', '/api/cases', {
    name: 'JSON upload', domain: 'auto',
    files: [{ name: 'pan_card.pdf', language: 'en-IN', dataBase64: b64(panBytes) }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const c = r.json.case;
  assert.equal(c.status, 'intake');
  assert.equal(c.domain, 'auto');
  assert.equal(c.documents[0].type, 'pan_card');
  assert.equal(c.documents[0].language, 'en-IN');
  assert.ok(c.documents[0].sha256.length === 64);
  assert.match(c.intake_date, /^\d{4}-\d{2}-\d{2}$/);
});

test('api: multipart intake with manifest and file parts', async () => {
  const boundary = 'pramaan-test-boundary';
  const manifest = JSON.stringify({
    name: 'Multipart upload', domain: 'auto',
    files: [{ name: 'pan_card.pdf', language: 'en-IN' }],
  });
  const chunks = [
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="manifest"\r\n\r\n${manifest}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="pan_card.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    panBytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ];
  const r = await req('POST', '/api/cases', undefined, {
    raw: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.case.name, 'Multipart upload');
  assert.equal(r.json.case.documents[0].type, 'pan_card');
});

test('api: unknown routes and cases return the error envelope', async () => {
  const r = await req('GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.equal(r.json.error.code, 'NOT_FOUND');
  assert.match(r.json.error.request_id, /^req_[0-9a-f]{16}$/);
  const c = await req('GET', '/api/cases/case_nope');
  assert.equal(c.status, 404);
  assert.equal(c.json.error.code, 'NOT_FOUND');
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
