// Only the dedicated npm script authorizes these two paid requests.
// With a key: one live extract on samples/banking/pan_card.pdf plus one live
// chat call. Asserts annotation normalization and structured selection.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR, SARVAM_API_KEY } from '../src/config.mjs';
import { schemaFor } from '../src/schemas.mjs';
import { deepGet } from '../src/util.mjs';

const live = process.env.npm_lifecycle_event === 'test:live';
if (live && !SARVAM_API_KEY) throw new Error('Paid smoke test requires SARVAM_API_KEY');
const skip = live ? false : 'offline by default, use npm run test:live for paid checks';

test('sarvam: live extract on pan_card.pdf normalizes annotations', { skip }, async () => {
  const { extract } = await import('../src/providers/sarvam.mjs');
  const file = readFileSync(join(ROOT_DIR, 'samples', 'banking', 'pan_card.pdf'));
  const schema = schemaFor('pan_card');
  const res = await extract(file, schema.schema, {
    filename: 'pan_card.pdf', language: 'en-IN', mode: schema.mode, instructions: schema.instructions,
  });

  assert.ok(res.job_id, 'job id present');
  assert.ok(res.result && typeof res.result === 'object');
  assert.ok(res.annotations && typeof res.annotations === 'object');
  assert.ok(res.usage, 'usage present');

  // Every annotation path exists in result, with confidence 0..1 and a source.
  for (const [path, ann] of Object.entries(res.annotations)) {
    assert.notEqual(deepGet(res.result, path), undefined, `annotation path missing from result: ${path}`);
    assert.equal(typeof ann.confidence, 'number');
    assert.ok(ann.confidence >= 0 && ann.confidence <= 1);
    assert.ok(Array.isArray(ann.sources), `sources array for ${path}`);
    for (const s of ann.sources) {
      assert.ok(Number.isInteger(s.page_num), `page_num integer for ${path}`);
      assert.ok(Array.isArray(s.bbox_norm) && s.bbox_norm.length === 4, `bbox_norm for ${path}`);
    }
  }

  // Normalized shape invariant: flat paths, no nested objects as values.
  for (const v of Object.values(res.annotations)) {
    assert.equal(typeof v, 'object');
    assert.ok(!('annotations' in v));
  }
});

test('sarvam: live chat call returns structured type selection', { skip }, async () => {
  const { reasonSarvam: reason } = await import('../src/providers/llm.mjs');
  const res = await reason('director_pick', [], {
    question: 'show a sankey of the money flow',
    typeHints: [{ id: 62, name: 'sankey', when: 'money flows between nodes' }],
    forceMock: false,
  });
  const ids = res.json && res.json.type_ids;
  assert.deepEqual(ids, [62]);
  for (const tid of ids) {
    assert.ok(Number.isInteger(tid) && tid >= 1 && tid <= 100, `type id in range 1..100: ${tid}`);
  }
});
