import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR } from '../src/config.mjs';
import * as mock from '../src/providers/mock.mjs';
import * as sarvam from '../src/providers/sarvam.mjs';
import * as llm from '../src/providers/llm.mjs';

function loadAll() {
  const idx = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', 'index.json'), 'utf8'));
  const docs = [];
  for (const s of idx.scenarios) {
    const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, s.dir, 'sidecar.json'), 'utf8'));
    for (const [filename, doc] of Object.entries(sidecar.documents)) {
      docs.push({ dir: s.dir, filename, doc, bytes: readFileSync(join(ROOT_DIR, s.dir, filename)) });
    }
  }
  return docs;
}

const docs = loadAll();

test('providers: kind labels are correct', () => {
  assert.equal(mock.kind, 'mock');
  assert.equal(sarvam.kind, 'sarvam');
  assert.ok(['rules', 'sarvam-105b'].includes(llm.kind));
});

test('providers: mock classify matches sidecar for every document', async () => {
  for (const d of docs) {
    const out = await mock.classify({ name: d.filename, data: d.bytes });
    assert.equal(out.type, d.doc.classify.type, `${d.filename} type`);
    assert.equal(out.confidence, d.doc.classify.confidence, `${d.filename} confidence`);
    assert.ok(out.job_id, `${d.filename} job_id`);
  }
});

test('providers: mock extract returns exact sidecar result + annotations', async () => {
  for (const d of docs) {
    const out = await mock.extract({ name: d.filename, data: d.bytes }, {});
    assert.deepEqual(out.result, d.doc.extract.result, `${d.filename} result`);
    assert.deepEqual(out.annotations, d.doc.extract.annotations, `${d.filename} annotations`);
    assert.ok(out.job_id, `${d.filename} job_id`);
  }
});

test('providers: mock split returns sidecar segments', async () => {
  for (const d of docs) {
    const out = await mock.split({ name: d.filename, data: d.bytes });
    assert.deepEqual(out.segments, d.doc.split.segments, `${d.filename} segments`);
  }
});

test('providers: mock parse returns sidecar markdown where present', async () => {
  const withParse = docs.filter((d) => d.doc.parse);
  assert.ok(withParse.length > 0, 'some documents carry parse fixtures');
  for (const d of withParse) {
    const out = await mock.parse({ name: d.filename, data: d.bytes });
    assert.deepEqual(out.markdown, d.doc.parse.markdown, `${d.filename} markdown`);
  }
});

test('providers: degrade knob overrides only the targeted field confidence', async () => {
  const d = docs.find((x) => x.filename === 'bank_statement.pdf');
  const out = await mock.extract({ name: d.filename, data: d.bytes }, {}, {
    degrade: { [d.filename]: { closing_balance: 0.4 } },
  });
  assert.equal(out.annotations.closing_balance.confidence, 0.4);
  for (const [p, a] of Object.entries(out.annotations)) {
    if (p !== 'closing_balance') assert.equal(a.confidence, 0.97, `${p} untouched`);
  }
  // result value is never mutated by degrade
  assert.equal(out.result.closing_balance, d.doc.extract.result.closing_balance);
});

test('providers: mock rejects unknown bytes', async () => {
  const junk = Buffer.from('this is not a sample document', 'utf8');
  await assert.rejects(() => mock.extract({ name: 'junk.pdf', data: junk }, {}), /unknown file/);
});

test('providers: llm mock narrative cites real evidence ids and is deterministic', async () => {
  const evidence = [
    { id: 'ev_1', doc_id: 'd1', field_path: 'closing_balance', value: 91200, confidence: 0.97 },
    { id: 'ev_2', doc_id: 'd1', field_path: 'opening_balance', value: 12450, confidence: 0.97 },
  ];
  const a = await llm.reasonMock('narrative', evidence, { language: 'en-IN' });
  const b = await llm.reasonMock('narrative', evidence, { language: 'en-IN' });
  assert.deepEqual(a, b, 'deterministic');
  assert.ok(a.text.length > 0);
  assert.equal(a.json.claims.length, 2);
  for (const c of a.json.claims) assert.equal(c.evidence_ids.length, 1);
});

test('providers: llm mock selection returns JSON type ids', async () => {
  const out = await llm.reasonMock('director_pick', [], { suggested: [7, 9] });
  assert.deepEqual(out.json.type_ids, [7, 9]);
});

test('providers: llm reason() forces mock via ctx.forceMock', async () => {
  const out = await llm.reason('narrative', [], { forceMock: true });
  assert.ok(out.json && Array.isArray(out.json.claims));
});

test('providers: llm notice explanation is in Hindi and cites fields', async () => {
  const evidence = [
    { id: 'ev_a', doc_id: 'd1', field_path: 'amount_demanded', value: 250000, confidence: 0.97 },
    { id: 'ev_b', doc_id: 'd1', field_path: 'deadline', value: '2026-12-25', confidence: 0.97 },
  ];
  const out = await llm.reasonMock('notice_explain', evidence, { language: 'hi-IN' });
  assert.match(out.text, /विधिक नोटिस/);
  assert.equal(out.json.claims.length, 2);
});
