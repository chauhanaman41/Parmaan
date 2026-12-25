import { test } from 'node:test';
import assert from 'node:assert';
import { allTypes, typeById, typeByName, sampleAnswerSpec, validateAnswerSpec, rendererFor, TYPE_COUNT } from '../src/answers.mjs';

test('gallery: 100 registry entries with ids 1..100 contiguous', () => {
  assert.equal(TYPE_COUNT, 100);
  const ids = allTypes().map((t) => t.id);
  assert.deepEqual(ids, Array.from({ length: 100 }, (_, i) => i + 1));
  assert.equal(new Set(ids).size, 100);
});

test('gallery: every type has name, category, trigger hints, and valid sample data', () => {
  for (const t of allTypes()) {
    assert.ok(t.name && t.name.length > 0, `${t.id} name`);
    assert.match(t.category, /^[A-K]$/, `${t.id} category ${t.category}`);
    assert.ok(t.when && t.when.length > 0, `${t.id} trigger hints`);
    assert.ok(t.sample && typeof t.sample === 'object', `${t.id} sample data`);
    assert.ok(t.keys && Array.isArray(t.keys) && t.keys.length > 0, `${t.id} keys`);
    assert.ok(['echarts', 'mermaid', 'html'].includes(rendererFor(t.name)), `${t.id} renderer`);
    // every documented key present in the sample data
    for (const k of t.keys) assert.ok(k in t.sample, `${t.id} sample has '${k}'`);
  }
});

test('gallery: every sample yields a valid AnswerSpec', () => {
  for (const t of allTypes()) {
    const spec = sampleAnswerSpec(t.id);
    assert.ok(spec, `${t.id} sampleAnswerSpec`);
    assert.equal(spec.type_id, t.id);
    assert.equal(spec.type, t.name);
    assert.equal(spec.category, t.category);
    const check = validateAnswerSpec(spec);
    assert.ok(check.ok, `${t.id} valid — ${check.errors.join('; ')}`);
    assert.equal(rendererFor(spec.type), rendererFor(t.name), `${t.id} renderer consistent`);
  }
});

test('gallery: type lookups by id and name agree', () => {
  for (const t of allTypes()) {
    assert.equal(typeById(t.id).name, t.name);
    assert.equal(typeByName(t.name).id, t.id);
  }
});

test('gallery: validateAnswerSpec rejects malformed specs', () => {
  assert.equal(validateAnswerSpec(null).ok, false);
  assert.equal(validateAnswerSpec({ type_id: 0, type: 'x', category: 'A', data: {} }).ok, false);
  assert.equal(validateAnswerSpec({ type_id: 999, type: 'x', category: 'A', data: {} }).ok, false);
  assert.equal(validateAnswerSpec({ type_id: 1, type: 'summary-table', category: 'B', data: { columns: [], rows: [] } }).ok, false); // wrong category
  assert.equal(validateAnswerSpec({ type_id: 1, type: 'summary-table', category: 'A', data: { columns: [] } }).ok, false); // missing rows
  // series length mismatch on a chart type
  assert.equal(validateAnswerSpec({ type_id: 11, type: 'bar', category: 'B', data: { categories: ['a', 'b'], series: [{ name: 's', data: [1] }] } }).ok, false);
});
