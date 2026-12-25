// Terminal demo (IMPLEMENTATION_PLAN Phase 10) — runs all five scenarios
// headlessly in forced-mock mode (deterministic, no key needed) and prints
// every domain output (B1–B11), the cost-vs-manual table, and the audit
// summary. Exit 0 only when every expected output is present.
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

process.env.PRAMAAN_PROVIDER = 'mock';

const { DATA_DIR, REPORTS_DIR } = await import('../src/config.mjs');

// Isolated demo database, disconnected from the operator DB.
const dbDir = mkdtempSync(join(DATA_DIR, 'demo-'));
process.env.PRAMAAN_DB_PATH = join(dbDir, 'demo.db');

const { stageScenario, runCase } = await import('../src/pipeline.mjs');
const { documentsOf, getCase } = await import('../src/evidence.mjs');
const { verifyChain, count, db } = await import('../src/audit.mjs');

const SCENARIOS = [
  { id: 'loan', label: 'Loan underwriting check', manual: { cost: 500, minutes: 45 }, outputs: 'B1 B2 B3 B4' },
  { id: 'hindi_stmt', label: 'Hindi statement analysis', manual: { cost: 450, minutes: 45 }, outputs: 'B2 B3' },
  { id: 'claim', label: 'Insurance claim adjudication', manual: { cost: 300, minutes: 30 }, outputs: 'B5 B6 B7 B8' },
  { id: 'contract', label: 'Contract review', manual: { cost: 6000, minutes: 120 }, outputs: 'B9 B10' },
  { id: 'hindi_notice', label: 'Legal notice explanation', manual: { cost: 750, minutes: 45 }, outputs: 'B10 B11' },
];

// Carry full precision, then round half up to paise (BUSINESS_CASE §2).
const roundPaise = (x) => Math.round(Math.round(x * 1000) / 10) / 100;
const inr = (x) => `₹${roundPaise(x).toFixed(2)}`;
const DEV = /[\u0900-\u097F]/;

const failures = [];
const fail = (msg) => failures.push(msg);

function hasType(reports, pred, type) {
  return reports.some((r) => r.answers.some((a) => (type == null || a.type_id === type) && (!pred || pred(a))));
}

// ---- Run ---------------------------------------------------------------------

const results = [];
let chainOk = verifyChain().ok;

for (const sc of SCENARIOS) {
  const t0 = Date.now();
  const caseId = stageScenario(sc.id);
  const report = await runCase(caseId);
  const minutes = (Date.now() - t0) / 60000;
  chainOk = chainOk && verifyChain().ok;
  const docs = documentsOf(caseId).length;
  const { cost, answers, flags, review_queue } = report;
  const status = getCase(caseId).status;

  console.log(`\n═══ ${sc.id} — ${sc.label} (${sc.outputs}) ═══`);
  console.log(`status: ${status} · docs ${docs} · answers ${answers.length} · flags ${flags.length} · review queue ${review_queue.length} · ${minutes.toFixed(2)} min`);
  for (const a of answers) {
    const narr = a.narrative ? ` — ${a.narrative.replace(/\s+/g, ' ').slice(0, 110)}${a.narrative.length > 110 ? '…' : ''}` : '';
    console.log(`  ${String(a.type_id).padStart(3)} ${a.type.padEnd(18)} conf ${(a.confidence || 0).toFixed(2)} · ${(a.provenance || []).length} citations${narr}`);
  }
  for (const f of flags) {
    console.log(`  flag ${f.rule_id} [${f.severity}] ${f.status === 'open' ? 'open' : f.status} — ${f.title}`);
  }
  console.log(`cost: ${inr(cost.total_inr)} (classify ${inr(cost.classify_inr)} · extract ${inr(cost.extract_inr)} · parse ${inr(cost.parse_inr)} · llm ${inr(cost.llm_inr)} · infra ${inr(cost.infra_inr)})`);

  results.push({ sc, report, minutes, docs });
}

// ---- B1–B11 coverage ----------------------------------------------------------

const reports = results.map((r) => r.report);
const byId = Object.fromEntries(results.map((r) => [r.sc.id, r.report]));
const LOAN = [byId.loan, byId.hindi_stmt];
const LEGAL = [byId.contract, byId.hindi_notice];

const checks = [
  ['B1  loan underwriting document check report', hasType([byId.loan], null, 95) && hasType([byId.loan], null, 1)],
  ['B2  KYC verification output', hasType(LOAN, null, 3)],
  ['B3  bank statement analysis', [5, 18, 62, 34].every((t) => hasType(LOAN, null, t))],
  ['B4  RBI circular compliance check', hasType([byId.loan], (a) => /RBI/i.test(a.title), 1)],
  ['B5  claims intake & structured extraction', hasType([byId.claim], null, 1)],
  ['B6  claim validation (waterfall)', hasType([byId.claim], null, 39)],
  ['B7  policy-vs-claim matching', hasType([byId.claim], null, 3)],
  ['B8  fraud & mismatch flags', byId.claim.flags.some((f) => /^INS\.CLM\.(02|04|07|09|10)$/.test(f.rule_id))],
  ['B9  contract review & clause extraction', hasType([byId.contract], null, 100) && hasType([byId.contract], null, 1)],
  ['B10 case-file summarisation', hasType(LEGAL, null, 88) && hasType(LEGAL, null, 1)],
  ['B11 plain-language notice explanation (Hindi)', hasType([byId.hindi_notice], (a) => DEV.test(a.narrative || ''), null)],
];

console.log('\n═══ Domain outputs (EVALUATION_CHECKLIST B1–B11) ═══');
for (const [label, ok] of checks) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) fail(label);
}

// ---- Cost vs manual (BUSINESS_CASE §2) ----------------------------------------

console.log('\n═══ Cost vs manual ═══');
console.log('| Scenario      | Pages | Doc AI  | LLM   | Infra | Total   | Manual  | Savings | Time saved |');
console.log('| ---           | ---:  | ---:    | ---:  | ---:  | ---:    | ---:    | ---:    | ---:       |');
let fullTotal = 0;
let fullManual = 0;
let fullPages = 0;
let fullDocs = 0;
let fullSavedMin = 0;
for (const { sc, report, minutes, docs } of results) {
  const c = report.cost;
  const docAi = c.classify_inr + c.extract_inr + c.parse_inr + c.split_inr + c.translate_inr;
  const total = c.total_inr;
  const saving = (100 * (sc.manual.cost - total)) / sc.manual.cost;
  const timeSaved = sc.manual.minutes - minutes;
  fullTotal += total; fullManual += sc.manual.cost; fullPages += c.pages; fullDocs += docs; fullSavedMin += timeSaved;
  console.log(`| ${sc.id.padEnd(13)} | ${String(c.pages).padStart(5)} | ${inr(docAi).padStart(7)} | ${inr(c.llm_inr).padStart(5)} | ${inr(c.infra_inr).padStart(5)} | ${inr(total).padStart(7)} | ${inr(sc.manual.cost).padStart(7)} | ${(Math.round(saving * 10) / 10).toFixed(1).padStart(5)}% | ${(Math.round(timeSaved * 10) / 10).toFixed(1).padStart(7)} min |`);
}
const totalSaving = (100 * (fullManual - fullTotal)) / fullManual;
console.log(`| total         | ${String(fullPages).padStart(5)} |          |       |       | ${inr(fullTotal).padStart(7)} | ${inr(fullManual).padStart(7)} | ${(Math.round(totalSaving * 10) / 10).toFixed(1).padStart(5)}% | ${(Math.round(fullSavedMin * 10) / 10).toFixed(1).padStart(7)} min |`);
console.log(`\nmean per-document cost: ${inr(fullTotal / fullDocs)} (${fullDocs} documents, ${fullPages} pages)`);

// ---- Audit summary -------------------------------------------------------------

console.log('\n═══ Audit ═══');
const auditOk = chainOk && verifyChain().ok;
console.log(`ledger entries: ${count()} · hash chain: ${auditOk ? 'OK' : 'BROKEN'}`);
if (!auditOk) fail('audit chain broken');

// ---- Verdict --------------------------------------------------------------------

console.log('\n═══ Verdict ═══');
console.log(`full evaluation: ${join(REPORTS_DIR, 'eval-report.md')} (npm run eval)`);
if (failures.length) {
  console.log(`FAIL — ${failures.length} missing output(s):`);
  for (const f of failures) console.log(`  - ${f}`);
} else {
  console.log('PASS — all 5 scenarios, all 11 domain outputs, cost table and audit summary printed.');
}

db.close();
rmSync(dbDir, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
