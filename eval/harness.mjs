// Eval harness (TEST_PLAN §2) — golden comparison, citation coverage,
// review-routing recall, calibration, audit integrity, determinism.
// Mandatory evaluation always uses mock, even when a key is present.
// `--live` appends a separately labeled live pass (no degradation).
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

process.env.PRAMAAN_PROVIDER = 'mock';

const LIVE = process.argv.includes('--live');

const { ROOT_DIR, DATA_DIR, REPORTS_DIR, SARVAM_API_KEY, SARVAM_PRICES } = await import('../src/config.mjs');
const { valuesEqual, normValue, nowIso, sha256FileBuf } = await import('../src/util.mjs');
const { schemaFor } = await import('../src/schemas.mjs');

// Never expand an ambiguous filename or typo into a paid batch.
const paidFiles = new Map();
if (LIVE || process.argv.includes('--estimate')) {
  const options = new Map();
  for (const arg of process.argv.slice(2)) {
    if (arg === '--live' || arg === '--estimate') continue;
    const match = /^--(scenario|file|max-inr)=([^=]+)$/.exec(arg);
    if (!match || options.has(match[1])) throw new Error('Invalid or duplicate evaluation option');
    options.set(match[1], match[2]);
  }
  const registry = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', 'index.json'), 'utf8'));
  let estimate = 0;
  for (const sc of registry.scenarios) {
    if (options.has('scenario') && sc.id !== options.get('scenario')) continue;
    const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, sc.dir, 'sidecar.json'), 'utf8'));
    for (const [name, meta] of Object.entries(sidecar.documents)) {
      if (options.has('file') && name !== options.get('file')) continue;
      const price = meta.pages * SARVAM_PRICES['extract_' + schemaFor(meta.type)?.mode];
      if (!Number.isFinite(price) || price <= 0) throw new Error('Cannot price document');
      paidFiles.set(sc.id + '/' + name, meta.sha256);
      estimate += price;
    }
  }
  if (!paidFiles.size || (options.has('file') && paidFiles.size !== 1)) {
    throw new Error('Select a matching --scenario and unique --file');
  }
  console.log(`Live Extract estimate: ₹${estimate.toFixed(2)} before tax for ${paidFiles.size} document(s).`);
  if (process.argv.includes('--estimate')) process.exit(0);
  const limit = Number(options.get('max-inr'));
  if (!Number.isFinite(limit) || limit < estimate || !SARVAM_API_KEY) {
    console.error('No requests sent. Live evaluation requires a key and --max-inr covering the estimate.');
    process.exit(1);
  }
}

// Isolated eval database under data/, disconnected from the operator DB.
const dbDir = mkdtempSync(join(DATA_DIR, 'eval-'));
process.env.PRAMAAN_DB_PATH = join(dbDir, 'eval.db');

const { stageScenario, runCase } = await import('../src/pipeline.mjs');
const { getCase, evidenceOf, hydrateEvidence, documentsOf, hydrateFlag } = await import('../src/evidence.mjs');
const { verifyChain, db } = await import('../src/audit.mjs');

const SCENARIOS = [
  { id: 'loan', dir: 'banking', domain: 'banking', types: [95, 1, 3, 5, 18, 62, 34, 1], flags: 5, blockers: 3 },
  { id: 'hindi_stmt', dir: 'hindi_stmt', domain: 'banking', types: [95, 1, 3, 5, 18, 62, 34, 23], flags: 4, blockers: 4 },
  { id: 'claim', dir: 'insurance', domain: 'insurance', types: [1, 39, 3, 1, 11], flags: 13, blockers: 6 },
  { id: 'contract', dir: 'legal_contract', domain: 'legal', types: [1, 100, 1, 88], flags: 5, blockers: 3 },
  { id: 'hindi_notice', dir: 'hindi_notice', domain: 'legal', types: [1, 1, 88], flags: 2, blockers: 1 },
];

const DEGRADE = {
  loan: { 'bank_statement.pdf': { closing_balance: 0.4 } },
  hindi_stmt: { 'bank_statement_hi.png': { closing_balance: 0.4 } },
  claim: { 'claim_form.pdf': { claimed_amount: 0.4 } },
  contract: { 'service_agreement.pdf': { renewal_date: 0.4 } },
  hindi_notice: { 'legal_notice_hi.png': { deadline: 0.4 } },
};

const FAMILY = {
  loan_application: 'Forms & IDs', pan_card: 'Forms & IDs', claim_form: 'Forms & IDs',
  payslip: 'Forms & IDs', sanction_letter: 'Forms & IDs',
  bank_statement: 'Statements & bills', medical_bill: 'Statements & bills',
  contract: 'Long legal/policy text', policy_schedule: 'Long legal/policy text',
  rbi_circular: 'Long legal/policy text', court_order: 'Long legal/policy text',
  legal_notice: 'Long legal/policy text',
};
const LIVE_TARGET = { 'Forms & IDs': 0.95, 'Statements & bills': 0.9, 'Long legal/policy text': 0.85 };

const failures = [];
const fail = (msg) => failures.push(msg);
const pct = (n, d) => (d === 0 ? 1 : n / d);

function isSubsequence(needle, hay) {
  let i = 0;
  for (const v of hay) if (i < needle.length && needle[i] === v) i++;
  return i === needle.length;
}

// ---- Field scoring (TEST_PLAN §2 step 2) ------------------------------------

function scoreFields(caseId, golden) {
  const docs = documentsOf(caseId);
  const evidence = evidenceOf(caseId).map(hydrateEvidence);
  const rows = [];
  let total = { tp: 0, fp: 0, fn: 0 };
  for (const [filename, expected] of Object.entries(golden.expected_fields)) {
    const doc = docs.find((d) => d.filename === filename);
    if (!doc) { fail(`missing input document: ${filename}`); continue; }
    const byPath = new Map(evidence.filter((e) => e.doc_id === doc.id).map((e) => [e.field_path, e]));
    let tp = 0; let fp = 0; let fn = 0;
    for (const [path, exp] of Object.entries(expected)) {
      const e = byPath.get(path);
      const got = e && e.status !== 'missing' ? e.value : null;
      const en = normValue(exp);
      const gn = normValue(got);
      if (en == null && gn == null) continue; // matching nulls excluded
      if (en == null) { fp++; continue; }
      if (gn == null) { fn++; continue; }
      if (valuesEqual(exp, got)) tp++;
      else { fp++; fn++; } // wrong value counts as both FP and FN
    }
    for (const e of byPath.values()) {
      if (e.value != null && e.status !== 'missing' && !(e.field_path in expected)) fp++;
    }
    const f1 = 2 * tp / (2 * tp + fp + fn);
    rows.push({ filename, tp, fp, fn, f1: Number.isFinite(f1) ? f1 : 1, exact: fp === 0 && fn === 0 });
    total.tp += tp; total.fp += fp; total.fn += fn;
  }
  const f1 = 2 * total.tp / (2 * total.tp + total.fp + total.fn);
  return { rows, total, f1: Number.isFinite(f1) ? f1 : 1 };
}

// ---- Determinism (opaque ids/timestamps → stable placeholders) ----------------

const ID_RE = /(case|doc|ev|flag|ans|q)_[0-9a-f]{16}/g;

function canon(x) {
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === 'object') {
    const out = {};
    for (const k of Object.keys(x).sort()) out[k] = canon(x[k]);
    return out;
  }
  if (typeof x === 'string') return x.replace(ID_RE, '<id>');
  return x;
}

function canonData(data) {
  const out = canon(data);
  if (out && Array.isArray(out.rows)) {
    out.rows = [...out.rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  return out;
}

function normalizeReport(report) {
  const answers = report.answers
    .map((a) => ({
      ...a,
      provenance: (a.provenance || [])
        .map((p) => ({ evidence_id: '<id>', page: p.page, bbox_norm: p.bbox_norm, span: p.span }))
        .sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y))),
      data: canonData(a.data),
      narrative: a.narrative == null ? a.narrative : a.narrative.replace(ID_RE, '<id>'),
    }))
    .sort((x, y) => (x.type_id - y.type_id) || String(x.title).localeCompare(String(y.title)));
  const flags = report.flags
    .map((f) => ({
      rule_id: f.rule_id, severity: f.severity,
      subject: String(f.subject).replace(ID_RE, '<id>'),
      detail: String(f.detail).replace(ID_RE, '<id>'),
      evidence_ids: (f.evidence_ids || []).map(() => '<id>'),
      review_required: f.review_required, status: f.status,
    }))
    .sort((x, y) => JSON.stringify([x.rule_id, x.subject, x.detail, x.evidence_ids]).localeCompare(JSON.stringify([y.rule_id, y.subject, y.detail, y.evidence_ids])));
  return JSON.stringify({ answers: canon(answers), flags: canon(flags), cost: report.cost });
}

// ---- Per-scenario checks -----------------------------------------------------

const md = [];
const log = (s) => { md.push(s); console.log(s); };

const scenarioRows = [];
const degradeRows = [];
const calibration = [];

for (const sc of SCENARIOS) {
  const golden = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', sc.dir, 'golden.json'), 'utf8'));
  const chainBefore = verifyChain();

  // Normal run.
  const caseId = stageScenario(sc.id);
  const report = await runCase(caseId);
  const row = getCase(caseId);
  if (row.status !== 'review_needed') fail(`${sc.id}: status ${row.status}, expected review_needed`);

  // Field scoring.
  const score = scoreFields(caseId, golden);
  scenarioRows.push({ id: sc.id, score });
  for (const r of score.rows) {
    if (r.f1 < 0.99) fail(`${sc.id}/${r.filename}: F1 ${r.f1.toFixed(4)} below 0.99`);
  }

  // §10 gates: flags, blockers, ordered answers.
  const produced = report.flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
  const expectedFlags = golden.expected_flags.map((f) => `${f.rule_id}|${f.severity}`).sort();
  if (JSON.stringify(produced) !== JSON.stringify(expectedFlags)) fail(`${sc.id}: flag multiset mismatch ${produced} vs ${expectedFlags}`);
  if (report.flags.length !== sc.flags) fail(`${sc.id}: ${report.flags.length} flags, expected ${sc.flags}`);
  if (report.review_queue.length !== sc.blockers) fail(`${sc.id}: ${report.review_queue.length} blockers, expected ${sc.blockers}`);
  const types = report.answers.map((a) => a.type_id);
  if (!isSubsequence(sc.types, types)) fail(`${sc.id}: answers ${types} missing required order ${sc.types}`);
  if (report.flags.some((f) => f.rule_id === 'QC.CIT.01' || f.rule_id === 'QC.EVID.02')) {
    fail(`${sc.id}: answer QC flag present on clean run`);
  }

  // Citation coverage + provenance completeness + valid references.
  const docIds = new Set(documentsOf(caseId).map((d) => d.id));
  const evidence = evidenceOf(caseId).map(hydrateEvidence).filter((e) => docIds.has(e.doc_id));
  const facts = evidence.filter((e) => e.value != null && e.status !== 'missing');
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const cited = new Set(report.answers.flatMap((a) => (a.provenance || []).map((p) => p.evidence_id)));
  for (const id of cited) if (!evidenceById.has(id)) fail(`${sc.id}: answer cites missing evidence ${id}`);
  const uncited = facts.filter((e) => !cited.has(e.id));
  if (uncited.length) fail(`${sc.id}: ${uncited.length} uncited facts (${uncited.map((e) => e.field_path).slice(0, 5).join(', ')}…)`);
  const provOk = facts.every((e) => {
    const entries = report.answers
      .flatMap((a) => (a.provenance || []).filter((p) => p.evidence_id === e.id))
      .filter((p) => p.page != null && Array.isArray(p.bbox_norm) && p.bbox_norm.length === 4 && p.span != null);
    return entries.length >= 1;
  });
  if (!provOk) fail(`${sc.id}: some cited facts lack page/bbox/span provenance`);

  // Calibration buckets.
  for (const e of facts) {
    const exp = golden.expected_fields[documentsOf(caseId).find((d) => d.id === e.doc_id)?.filename]?.[e.field_path];
    if (exp == null && normValue(exp) == null) continue;
    const correct = valuesEqual(exp, e.value);
    const bucket = e.confidence < 0.6 ? 0 : e.confidence < 0.9 ? 1 : 2;
    calibration.push({ bucket, correct });
  }

  // Degraded run (review-routing recall).
  const degCaseId = stageScenario(sc.id);
  const degReport = await runCase(degCaseId, { degrade: DEGRADE[sc.id] });
  const qc = degReport.flags.filter((f) => f.rule_id === 'QC.CONF.01');
  if (qc.length !== 1) fail(`${sc.id}: degraded run produced ${qc.length} QC.CONF.01 flags, expected 1`);
  const degFlags = degReport.flags.filter((f) => f.rule_id !== 'QC.CONF.01').map((f) => `${f.rule_id}|${f.severity}`).sort();
  if (JSON.stringify(degFlags) !== JSON.stringify(expectedFlags)) fail(`${sc.id}: degraded run altered rule outcomes`);
  const degEvidence = evidenceOf(degCaseId).map(hydrateEvidence);
  const degradedFields = Object.values(DEGRADE[sc.id])[0];
  let routed = 0;
  for (const [path, conf] of Object.entries(degradedFields)) {
    const ev = degEvidence.find((e) => e.field_path === path && e.confidence === conf && e.status === 'low_confidence');
    if (!ev) { fail(`${sc.id}: degraded field ${path} missing/not low_confidence`); continue; }
    const citing = degReport.answers.filter((a) => (a.provenance || []).some((p) => p.evidence_id === ev.id));
    const flagged = degReport.review_queue.some((f) => f.rule_id === 'QC.CONF.01' && (f.evidence_ids || []).includes(ev.id));
    if (citing.length && citing.every((a) => a.review_required) && flagged) routed++;
  }
  const recall = pct(routed, Object.keys(degradedFields).length);
  degradeRows.push({ id: sc.id, recall });
  if (recall < 1) fail(`${sc.id}: routing recall ${recall}`);

  // Determinism across two fresh runs.
  const againId = stageScenario(sc.id);
  const again = await runCase(againId);
  if (normalizeReport(report) !== normalizeReport(again)) fail(`${sc.id}: non-deterministic output across fresh runs`);

  if (!verifyChain().ok || !chainBefore.ok) fail(`${sc.id}: audit chain broken`);
}

// ---- Calibration table ---------------------------------------------------------

const buckets = [[0, 0.6, 0], [0.6, 0.9, 0], [0.9, 1, 0]];
for (const { bucket, correct } of calibration) {
  buckets[bucket][2]++;
  if (correct) buckets[bucket][3] = (buckets[bucket][3] || 0) + 1;
}

// ---- Report --------------------------------------------------------------------

const ts = nowIso();
log(`# Pramaan eval report`);
log('');
log(`Generated: ${ts} — provider: mock${LIVE ? ' (+ live pass)' : ''}`);
log('');

log('## 1. Field accuracy (golden comparison)');
log('');
log('| Scenario | File | TP | FP | FN | F1 | Exact |');
log('| --- | --- | ---: | ---: | ---: | ---: | --- |');
for (const { id, score } of scenarioRows) {
  for (const r of score.rows) {
    log(`| ${id} | ${r.filename} | ${r.tp} | ${r.fp} | ${r.fn} | ${r.f1.toFixed(4)} | ${r.exact ? 'yes' : 'no'} |`);
  }
}

log('');
log('## 2. Citation coverage');
log('');
log('Every non-null extracted fact is cited by at least one answer, and every citation carries page + bbox + span. Status: '
  + (failures.some((f) => f.includes('uncited') || f.includes('provenance') || f.includes('missing evidence')) ? 'FAIL' : 'PASS'));

log('');
log('## 3. Review-routing recall (injected degradations)');
log('');
log('| Scenario | Degraded fields | Routed | Recall |');
log('| --- | ---: | ---: | ---: |');
for (const { id, recall } of degradeRows) {
  log(`| ${id} | 1 | ${recall === 1 ? 1 : 0} | ${(recall * 100).toFixed(0)}% |`);
}

log('');
log('## 4. Calibration (mock — validates plumbing)');
log('');
log('| Confidence bucket | Fields | Correct | Accuracy |');
log('| --- | ---: | ---: | ---: |');
for (const [lo, hi, n] of buckets) {
  const correct = buckets[lo === 0 ? 0 : lo === 0.6 ? 1 : 2][3] || 0;
  log(`| [${lo}, ${hi}) | ${n} | ${correct} | ${n ? ((correct / n) * 100).toFixed(1) + '%' : '—'} |`);
}

log('');
log('## 5. Audit integrity');
log('');
log(`Hash chain verified before and after every run: ${verifyChain().ok ? 'OK' : 'BROKEN'}`);

// ---- Live pass -------------------------------------------------------------------

if (LIVE) {
  log('');
  log('## 6. Live pass (real Sarvam extraction, no degradation)');
  log('');
  if (!SARVAM_API_KEY) {
    log('ERROR: live pass requested but SARVAM_API_KEY is not set.');
    failures.push('live pass requested but SARVAM_API_KEY missing');
  } else {
    const { extract } = await import('../src/providers/sarvam.mjs');
    const familyStats = {};
    liveBatch: for (const sc of SCENARIOS) {
      const golden = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', sc.dir, 'golden.json'), 'utf8'));
      const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, 'samples', sc.dir, 'sidecar.json'), 'utf8'));
      for (const [filename, meta] of Object.entries(sidecar.documents)) {
        const selection = sc.id + '/' + filename;
        if (!paidFiles.has(selection)) continue;
        const schema = schemaFor(meta.type);
        if (!schema) continue;
        const family = FAMILY[meta.type] || 'Other';
        if (!familyStats[family]) familyStats[family] = { tp: 0, fp: 0, fn: 0 };
        try {
          const file = readFileSync(join(ROOT_DIR, 'samples', sc.dir, filename));
          if (sha256FileBuf(file) !== paidFiles.get(selection)) throw new Error('Sample changed since pricing');
          const res = await extract(file, schema.schema, {
            filename, language: meta.language, mode: schema.mode, instructions: schema.instructions,
          });
          const expected = golden.expected_fields[filename] || {};
          for (const [path, exp] of Object.entries(expected)) {
            const got = res.result;
            let leaf = got;
            for (const key of path.split(/[\[\]\.]+/).filter(Boolean)) {
              leaf = leaf == null ? undefined : leaf[key];
            }
            const en = normValue(exp);
            const gn = normValue(leaf);
            if (en == null && gn == null) continue;
            if (en == null) { familyStats[family].fp++; continue; }
            if (gn == null) { familyStats[family].fn++; continue; }
            if (valuesEqual(exp, leaf)) familyStats[family].tp++;
            else { familyStats[family].fp++; familyStats[family].fn++; }
          }
        } catch (err) {
          log(`ERROR: live extract failed for ${sc.id}/${filename}: ${err.message}`);
          failures.push(`live extract failed: ${sc.id}/${filename}: ${err.message}`);
          break liveBatch;
        }
      }
    }
    log('| Family | TP | FP | FN | F1 | Target | Status |');
    log('| --- | ---: | ---: | ---: | ---: | ---: | --- |');
    for (const [family, s] of Object.entries(familyStats)) {
      const f1 = 2 * s.tp / (2 * s.tp + s.fp + s.fn);
      const target = LIVE_TARGET[family] ?? 0.85;
      const ok = f1 >= target;
      if (!ok) failures.push(`live F1 ${family}: ${f1.toFixed(4)} below target ${target}`);
      log(`| ${family} | ${s.tp} | ${s.fp} | ${s.fn} | ${f1.toFixed(4)} | ${target} | ${ok ? 'PASS' : 'FAIL'} |`);
    }
  }
}

// ---- Verdict ---------------------------------------------------------------------

log('');
log('## Verdict');
log('');
const ok = failures.length === 0;
log(ok ? '**PASS — all gates green.**' : `**FAIL — ${failures.length} problem(s):**`);
for (const f of failures) log(`- ${f}`);

writeFileSync(join(REPORTS_DIR, 'eval-report.md'), md.join('\n') + '\n');
console.log(`\nreport written: ${join(REPORTS_DIR, 'eval-report.md')}`);
db.close();
rmSync(dbDir, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
