import { test } from 'node:test';
import { randomUUID } from 'node:crypto';

// Never use credentials from the developer's environment in transport tests.
process.env.SARVAM_API_KEY = randomUUID();
process.env.PRAMAAN_PROVIDER = 'auto';
process.env.PRAMAAN_DB_PATH = ':memory:';
const { providerMode } = await import('../src/config.mjs');
const { stageScenario, runCase } = await import('../src/pipeline.mjs');
const providers = await import('../src/providers/index.mjs');
const { verifyChain } = await import('../src/audit.mjs');

test('saved credentials leave auto offline', t => {
  t.assert.equal(providerMode(), 'mock');
});

test('paid chat respects output limits and stops at insufficient credits', async t => {
  const { reasonSarvam } = await import('../src/providers/llm.mjs');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(JSON.parse(opts.body));
    return Response.json({}, { status: 402 });
  });
  for (const task of ['director_pick', 'narrative']) {
    await t.assert.rejects(reasonSarvam(task), { code: 'INSUFFICIENT_CREDITS' });
  }
  t.assert.deepEqual(calls.map(c => c.max_tokens), [256, 1024]);
});

test('paid document jobs share matching work only, never failed or partial responses', async t => {
  const posts = [];
  let status = 200;
  let failed = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') {
      posts.push(options.headers['Idempotency-Key']);
      return Response.json({ job_id: 'example' }, { status });
    }
    if (url.endsWith('/status')) return Response.json({ status: 'completed' });
    return Response.json({ result: { name: 'Example' }, annotations: { name: { confidence: 1, sources: [] } },
      usage: { pages_failed: failed } });
  });
  process.env.PRAMAAN_PROVIDER = 'sarvam';
  t.after(() => { process.env.PRAMAAN_PROVIDER = 'auto'; });
  const read = (language, value = 'one') => providers.extract(Buffer.from(value), {}, { language });
  const [a, b] = await Promise.all([read('en-IN'), read('en-IN')]);
  t.assert.equal(posts.length, 1);
  t.assert.ok(posts[0]);
  t.assert.equal(b.reused, true);
  a.result.name = 'Edited';
  t.assert.equal((await read('en-IN')).result.name, 'Example');
  await read('hi-IN');
  t.assert.equal(posts.length, 2);
  for (status of [400, 402]) await t.assert.rejects(read('en-IN', 'two'));
  t.assert.equal(posts.length, 4);
  status = 200;
  failed = 1;
  await read('en-IN', 'two');
  await read('en-IN', 'two');
  t.assert.equal(posts.length, 6);
});

test('repeated live intake creates independent evidence and zero duplicate page charges', async t => {
  let submissions = 0;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (opts.method === 'POST') {
      submissions++;
      return Response.json({ job_id: url.split('/').pop() });
    }
    if (url.endsWith('/status')) return Response.json({ status: 'completed' });
    if (url.includes('/classify/')) return Response.json({ result: { type: 'loan_application', confidence: 1 } });
    return Response.json({ result: { applicant_name: 'Example' },
      annotations: { applicant_name: { confidence: 1, sources: [{ page_num: 1, bbox_norm: [0,0,1,1] }] } },
      usage: { pages_processed: 1, pages_failed: 0 } });
  });
  process.env.PRAMAAN_PROVIDER = 'sarvam';
  t.after(() => { process.env.PRAMAAN_PROVIDER = 'auto'; });
  const first = await runCase(stageScenario('hindi_stmt'));
  const second = await runCase(stageScenario('hindi_stmt'));
  t.assert.equal(submissions, 4);
  t.assert.equal(first.cost.extract_inr, 3.5);
  t.assert.equal(second.cost.extract_inr + second.cost.classify_inr, 0);
  t.assert.equal(second.cost.reused_jobs, 4);
  t.assert.notEqual(first.case_id, second.case_id);
  t.assert.ok(verifyChain().ok);
});
