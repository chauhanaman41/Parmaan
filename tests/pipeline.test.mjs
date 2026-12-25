// Pipeline end-to-end tests over the five golden samples (mock mode).
// Gates per TEST_PLAN §4: status review_needed, expected answer types in
// order, flags match the golden multiset exactly, every value cited,
// cost > 0, review queue contains the expected blockers.
import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT_DIR } from '../src/config.mjs';

const dir = mkdtempSync(join(tmpdir(), 'pramaan-pipeline-'));
process.env.PRAMAAN_DB_PATH = join(dir, 'test.db');
process.env.PRAMAAN_PROVIDER = 'mock';

const { stageScenario, runCase, scenarios } = await import('../src/pipeline.mjs');
const { getCase, hydrateEvidence, evidenceOf, documentsOf } = await import('../src/evidence.mjs');
const { verifyChain } = await import('../src/audit.mjs');

const EXPECT = {
  loan: { domain: 'banking', types: [95, 1, 3, 5, 18, 62, 34, 1], flags: 5, blockers: 3, total: 18.025 },
  hindi_stmt: { domain: 'banking', types: [95, 1, 3, 5, 18, 62, 34, 23], flags: 4, blockers: 4, total: 7.525 },
  claim: { domain: 'insurance', types: [1, 39, 3, 1, 11], flags: 13, blockers: 6, total: 13.525 },
  contract: { domain: 'legal', types: [1, 100, 1, 88], flags: 5, blockers: 3, total: 22.025 },
  hindi_notice: { domain: 'legal', types: [1, 1, 88], flags: 2, blockers: 1, total: 12.05 },
};

// Degrade knobs per SAMPLE_DOCUMENTS §9 (eval routing recall).
const DEGRADE = {
  loan: { 'bank_statement.pdf': { closing_balance: 0.4 } },
  hindi_stmt: { 'bank_statement_hi.png': { closing_balance: 0.4 } },
  claim: { 'claim_form.pdf': { claimed_amount: 0.4 } },
  contract: { 'service_agreement.pdf': { renewal_date: 0.4 } },
  hindi_notice: { 'legal_notice_hi.png': { deadline: 0.4 } },
};

const DIR = {
  loan: 'banking', hindi_stmt: 'hindi_stmt', claim: 'insurance',
  contract: 'legal_contract', hindi_notice: 'hindi_notice',
};

function normalize(s) {
  return String(s).replace(/[,]/g, '').toLowerCase();
}

function goldenOf(scenario) {
  return JSON.parse(readFileSync(join(ROOT_DIR, 'samples', DIR[scenario], 'golden.json'), 'utf8'));
}

function isSubsequence(needle, hay) {
  let i = 0;
  for (const v of hay) if (i < needle.length && needle[i] === v) i++;
  return i === needle.length;
}

test('pipeline: scenario registry has the five golden scenarios', () => {
  assert.deepEqual(scenarios().map((s) => s.id), ['loan', 'hindi_stmt', 'claim', 'contract', 'hindi_notice']);
});

test('pipeline: unknown scenario is rejected at staging', () => {
  assert.throws(() => stageScenario('nope'), /unknown scenario/);
});

for (const [scenario, exp] of Object.entries(EXPECT)) {
  test(`pipeline: ${scenario} runs end to end and passes all gates`, async () => {
    const caseId = stageScenario(scenario);
    const report = await runCase(caseId);

    const row = getCase(caseId);
    assert.equal(row.status, 'review_needed');
    assert.equal(row.domain, exp.domain);

    // Ordered answer types per SAMPLE_DOCUMENTS §10 (evidence index may append a type 1).
    const types = report.answers.map((a) => a.type_id);
    assert.ok(isSubsequence(exp.types, types), `${scenario}: expected ${exp.types} in ${types}`);

    // Flags match the golden multiset exactly, with discriminators.
    const golden = goldenOf(scenario);
    const produced = report.flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
    const expected = golden.expected_flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
    assert.deepEqual(produced, expected, `${scenario} flag multiset`);
    for (const gf of golden.expected_flags) {
      const hay = report.flags.filter((f) => f.rule_id === gf.rule_id && f.severity === gf.severity);
      const hit = hay.some((f) => normalize(f.detail).includes(normalize(gf.detail_contains)));
      assert.ok(hit, `${scenario}: ${gf.rule_id} detail contains ${JSON.stringify(gf.detail_contains)} — got ${hay.map((f) => f.detail).join(' | ')}`);
    }
    assert.equal(report.flags.length, exp.flags, `${scenario} flag count`);

    // Review queue = open blockers.
    const blockers = report.review_queue;
    assert.equal(blockers.length, exp.blockers, `${scenario} open blockers`);
    for (const f of blockers) {
      assert.equal(f.status, 'open');
      assert.equal(f.review_required, true);
    }

    // Every non-null extracted fact is cited by at least one answer.
    const docIds = new Set(documentsOf(caseId).map((d) => d.id));
    const evidence = evidenceOf(caseId).map(hydrateEvidence).filter((e) => docIds.has(e.doc_id));
    const cited = new Set(report.answers.flatMap((a) => (a.provenance || []).map((p) => p.evidence_id)));
    const uncited = evidence.filter((e) => e.value != null && e.status !== 'missing' && !cited.has(e.id));
    assert.deepEqual(uncited.map((e) => e.field_path), [], `${scenario} uncited facts`);

    // Cost ledger matches the modeled totals (BUSINESS_CASE §2).
    assert.equal(report.cost.total_inr, exp.total, `${scenario} total cost`);
    assert.ok(report.cost.classify_inr > 0 && report.cost.extract_inr > 0);

    // Idempotent re-run returns the stored report unchanged.
    const again = await runCase(caseId);
    assert.deepEqual(again, report);
  });

  test(`pipeline: ${scenario} degrade knob routes to review (QC.CONF.01)`, async () => {
    const caseId = stageScenario(scenario);
    const report = await runCase(caseId, { degrade: DEGRADE[scenario] });
    assert.equal(getCase(caseId).status, 'review_needed');

    const qc = report.flags.filter((f) => f.rule_id === 'QC.CONF.01');
    assert.ok(qc.length >= 1, `${scenario}: expected QC.CONF.01, got ${report.flags.map((f) => f.rule_id).join(',')}`);
    for (const f of qc) assert.equal(f.review_required, true);

    // The degraded field carries the lowered confidence and blocks its answer.
    const degradedIds = qc.flatMap((f) => f.evidence_ids);
    const degraded = evidenceOf(caseId).map(hydrateEvidence).filter((e) => degradedIds.includes(e.id));
    assert.ok(degraded.length >= 1);
    for (const e of degraded) {
      assert.equal(e.confidence, 0.4);
      assert.equal(e.status, 'low_confidence');
      const answers = report.answers.filter((a) => (a.provenance || []).some((p) => p.evidence_id === e.id));
      assert.ok(answers.length >= 1, `${scenario}: degraded ${e.field_path} must be cited`);
      assert.ok(answers.every((a) => a.review_required), `${scenario}: answers citing degraded fields must require review`);
    }
  });
}

test('pipeline: audit chain verifies after all runs', () => {
  const v = verifyChain();
  assert.equal(v.ok, true, JSON.stringify(v));
});

test('pipeline: a staged case without run stays in intake', () => {
  const caseId = stageScenario('loan');
  assert.equal(getCase(caseId).status, 'intake');
});
