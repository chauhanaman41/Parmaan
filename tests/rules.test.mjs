import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR } from '../src/config.mjs';
import { deepGet } from '../src/util.mjs';
import {
  RULES, runRules, CHECKER_MAP, REQUIRED, REQUIRED_TYPES, BENCHMARKS, NAME_FIELDS,
} from '../src/rules.mjs';

test('rules: catalog has exactly 35 distinct rules', () => {
  assert.equal(RULES.length, 35);
  assert.equal(new Set(RULES).size, 35);
});

test('rules: exported constants match the normative catalog', () => {
  assert.deepEqual(REQUIRED.home_loan, ['loan_application', 'pan_card', 'bank_statement', 'payslip', 'sanction_letter', 'aadhaar']);
  assert.deepEqual(REQUIRED.vehicle, ['loan_application', 'pan_card', 'bank_statement', 'payslip']);
  assert.deepEqual(Object.keys(CHECKER_MAP).sort(), ['3.1', '3.2', '3.3', '4.1', '4.2', '4.3', '5.1']);
  assert.deepEqual(REQUIRED_TYPES, ['obligation', 'payment', 'liability', 'indemnity', 'termination', 'governing_law', 'confidentiality']);
  assert.deepEqual(Object.keys(BENCHMARKS), ['room rent', 'icu', 'consultation', 'lab', 'medicines', 'ambulance']);
  assert.deepEqual(Object.keys(NAME_FIELDS).sort(), ['bank_statement', 'loan_application', 'pan_card', 'payslip']);
});

// ---- Minimal in-memory store implementing the rule-engine interface ---------

function memoryStore(docs, evidence) {
  return {
    documents: () => docs,
    docsOfType: (t) => docs.filter((d) => d.type === t),
    hasDoc: (t) => docs.some((d) => d.type === t),
    evidence: () => evidence,
    field: (type, path) => {
      const ids = new Set(docs.filter((d) => d.type === type).map((d) => d.id));
      return evidence.filter((e) => ids.has(e.doc_id) && e.field_path === path);
    },
  };
}

function loadScenario(dir) {
  const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', dir, 'sidecar.json'), 'utf8'));
  const golden = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', dir, 'golden.json'), 'utf8'));
  const docs = [];
  const evidence = [];
  for (const [filename, d] of Object.entries(sidecar.documents)) {
    const docId = `doc_${filename}`;
    docs.push({
      id: docId, type: d.type, filename, language: d.language, pages: d.pages,
      pages_failed: (d.extract.usage && d.extract.usage.pages_failed) || 0,
    });
    for (const [path, ann] of Object.entries(d.extract.annotations)) {
      const value = deepGet(d.extract.result, path);
      evidence.push({
        id: `ev_${filename}_${path}`.replace(/[^\w]/g, '_'),
        doc_id: docId,
        field_path: path,
        value: value === undefined ? null : value,
        confidence: ann.confidence,
        page: ann.sources?.[0]?.page_num ?? null,
        bbox_norm: ann.sources?.[0]?.bbox_norm ?? null,
        status: value == null ? 'missing' : (ann.confidence < 0.60 ? 'low_confidence' : 'ok'),
      });
    }
  }
  return { docs, evidence, intakeDate: sidecar.intake_date, golden };
}

const DOMAIN = { banking: 'banking', hindi_stmt: 'banking', insurance: 'insurance', legal_contract: 'legal', hindi_notice: 'legal' };

function normalize(s) {
  return String(s).replace(/[,]/g, '').toLowerCase();
}

for (const dir of Object.keys(DOMAIN)) {
  test(`rules: ${dir} flags match golden multiset`, () => {
    const { docs, evidence, intakeDate, golden } = loadScenario(dir);
    const store = memoryStore(docs, evidence);
    const flags = runRules(DOMAIN[dir], store, { intakeDate });
    const produced = flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
    const expected = golden.expected_flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
    assert.deepEqual(produced, expected, `${dir} flag multiset`);

    // every golden discriminator is present in some produced flag detail
    for (const gf of golden.expected_flags) {
      const hay = flags.filter((f) => f.rule_id === gf.rule_id && f.severity === gf.severity);
      const hit = hay.some((f) => normalize(f.detail).includes(normalize(gf.detail_contains)));
      assert.ok(hit, `${dir}: ${gf.rule_id} detail contains ${JSON.stringify(gf.detail_contains)} — got: ${hay.map((f) => f.detail).join(' | ')}`);
    }
  });
}

// ---- Targeted synthetic pass/fail cases ------------------------------------

function syntheticStore(docs, evidence) {
  return memoryStore(docs, evidence);
}

test('rules: BANK.STMT.01 reconciles clean statement, flags broken one', () => {
  const mk = (docs, opening, closing, credits, debits) => {
    const evidence = [
      { id: 'ev_o', doc_id: 'doc_stmt', field_path: 'opening_balance', value: opening, confidence: 0.97, status: 'ok' },
      { id: 'ev_c', doc_id: 'doc_stmt', field_path: 'closing_balance', value: closing, confidence: 0.97, status: 'ok' },
      { id: 'ev_t1', doc_id: 'doc_stmt', field_path: 'transactions[0].amount', value: credits, confidence: 0.97, status: 'ok' },
      { id: 'ev_t1t', doc_id: 'doc_stmt', field_path: 'transactions[0].type', value: 'credit', confidence: 0.97, status: 'ok' },
      { id: 'ev_t1d', doc_id: 'doc_stmt', field_path: 'transactions[0].date', value: '2026-10-01', confidence: 0.97, status: 'ok' },
      { id: 'ev_t2', doc_id: 'doc_stmt', field_path: 'transactions[1].amount', value: debits, confidence: 0.97, status: 'ok' },
      { id: 'ev_t2t', doc_id: 'doc_stmt', field_path: 'transactions[1].type', value: 'debit', confidence: 0.97, status: 'ok' },
      { id: 'ev_t2d', doc_id: 'doc_stmt', field_path: 'transactions[1].date', value: '2026-10-02', confidence: 0.97, status: 'ok' },
    ];
    return syntheticStore(docs, evidence);
  };
  const docs = [{ id: 'doc_stmt', type: 'bank_statement', filename: 's.pdf', pages: 1, pages_failed: 0 }];
  const good = mk(docs, 1000, 1000 + 5000 - 2000, 5000, 2000);
  assert.equal(runRules('banking', good, { intakeDate: '2026-12-24' }).filter((f) => f.rule_id === 'BANK.STMT.01').length, 0);
  const bad = mk(docs, 1000, 9000, 5000, 2000); // closing off by 5000
  const flags = runRules('banking', bad, { intakeDate: '2026-12-24' }).filter((f) => f.rule_id === 'BANK.STMT.01');
  assert.equal(flags.length, 1);
  assert.equal(flags[0].severity, 'critical');
  assert.equal(flags[0].review_required, true);
});

test('rules: LEG.CON.05 flags two distinct payment amounts', () => {
  const docs = [{ id: 'doc_contract', type: 'contract', filename: 'c.pdf', pages: 1, pages_failed: 0 }];
  const evidence = [
    { id: 'ev_pt', doc_id: 'doc_contract', field_path: 'payment_terms', value: 'Annual fee of ₹12,50,000 payable quarterly', confidence: 0.97, status: 'ok' },
    { id: 'ev_c2n', doc_id: 'doc_contract', field_path: 'clauses[0].clause_no', value: '1', confidence: 0.97, status: 'ok' },
    { id: 'ev_c2t', doc_id: 'doc_contract', field_path: 'clauses[0].type', value: 'payment', confidence: 0.97, status: 'ok' },
    { id: 'ev_c2tx', doc_id: 'doc_contract', field_path: 'clauses[0].text', value: 'Party A shall pay ₹12,00,000 per annum', confidence: 0.97, status: 'ok' },
  ];
  const flags = runRules('legal', syntheticStore(docs, evidence), { intakeDate: '2026-12-24' });
  const con05 = flags.filter((f) => f.rule_id === 'LEG.CON.05');
  assert.equal(con05.length, 1);
  assert.match(con05[0].detail, /1200000/);
});
