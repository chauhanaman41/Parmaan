import { test } from 'node:test';
import assert from 'node:assert';
import { detectIntent, normalizeQuestion, finalizeAnswer, buildSummaryTable, directAnswers } from '../src/director.mjs';
import { validateAnswerSpec } from '../src/answers.mjs';

test('director: exact test intents map to documented types (word order ignored)', () => {
  const cases = [
    ['Salary credit trend', 24],
    ['salary trend credit', 24],
    ['वेतन क्रेडिट का रुझान', 24],
    ['compare salary and rent', 13],
    ['rent and salary compare', 13],
    ['monthly credits trend', 23],
    ['breakdown of debits', 34],
    ['approval flow', 59],
    ['risk quadrant', 100],
    ['Timeline of events', 88],
  ];
  for (const [q, expected] of cases) {
    assert.deepEqual(detectIntent(q).type_ids, [expected], `"${q}" -> ${expected}`);
  }
});

test('director: registry name phrases match with hyphens-as-spaces, longest wins', () => {
  assert.deepEqual(detectIntent('show a bar chart').type_ids, [11]);
  assert.deepEqual(detectIntent('stacked bar').type_ids, [35]);
  assert.deepEqual(detectIntent('bar horizontal').type_ids, [12]);
  assert.deepEqual(detectIntent('a sankey of the money').type_ids, [62]);
});

test('director: selection families resolve to documented defaults', () => {
  const cases = [
    ['how much is the balance', 95],
    ['what is the total', 95],
    ['compare these', 3],
    ['trend over time', 23],
    ['share of spend', 34],
    ['distribution of values', 41],
    ['relationship between x and y', 51],
    ['the approval steps', 59],
    ['org structure', 69],
    ['state-wise coverage', 79],
    ['list the clauses', 1],
    ['risk gaps', 92],
  ];
  for (const [q, expected] of cases) {
    assert.deepEqual(detectIntent(q).type_ids, [expected], `"${q}" -> ${expected}`);
  }
});

test('director: unknown, empty and gibberish fall back to type 1 without crashing', () => {
  assert.deepEqual(detectIntent('').type_ids, [1]);
  assert.deepEqual(detectIntent(null).type_ids, [1]);
  assert.deepEqual(detectIntent(undefined).type_ids, [1]);
  assert.deepEqual(detectIntent('asdf qwerty zzz 123').type_ids, [1]);
  assert.deepEqual(detectIntent('  ').type_ids, [1]);
  assert.deepEqual(detectIntent(12345).type_ids, [1]);
});

test('director: normalizeQuestion is stable', () => {
  assert.equal(normalizeQuestion('  What IS   the Balance?!  '), 'what is the balance');
  assert.equal(normalizeQuestion('Sankey-Diagram'), 'sankey diagram');
  assert.equal(normalizeQuestion(''), '');
  assert.equal(normalizeQuestion(null), '');
});

test('director: finalizeAnswer falls back to summary-table on invalid specs', () => {
  const bad = { type_id: 11, type: 'bar', category: 'B', title: 'x', narrative: '', data: { categories: ['a', 'b'], series: [{ name: 's', data: [1] }] }, provenance: [], confidence: 0, review_required: false, generated_by: 'rules', model: 'rule-engine' };
  const out = finalizeAnswer(bad, null);
  assert.equal(out.type_id, 1);
  assert.equal(out.type, 'summary-table');
  assert.ok(validateAnswerSpec(out).ok);
});

test('director: valid spec passes through finalizeAnswer unchanged', () => {
  const good = { type_id: 95, type: 'kpi-scorecard', category: 'K', title: 't', narrative: '', data: { cards: [{ label: 'a', value: '1' }] }, provenance: [], confidence: 0, review_required: false, generated_by: 'rules', model: 'rule-engine' };
  assert.equal(finalizeAnswer(good, null), good);
});

test('director: buildSummaryTable with no store is a valid empty table', () => {
  const spec = buildSummaryTable(null, {});
  assert.equal(spec.type_id, 1);
  assert.deepEqual(spec.data.rows, []);
  assert.ok(validateAnswerSpec(spec).ok);
});

test('director: directAnswers never crashes and returns validated specs', () => {
  for (const q of ['compare salary and rent', '', 'risk quadrant', 'zzz']) {
    const answers = directAnswers(q, null, { domain: 'banking' });
    assert.ok(Array.isArray(answers) && answers.length > 0, `answers for "${q}"`);
    for (const a of answers) assert.ok(validateAnswerSpec(a).ok, `valid for "${q}"`);
  }
});
