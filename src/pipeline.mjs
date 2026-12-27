// Pipeline — runs one case end to end (ARCHITECTURE §4):
// classify → extract (+ parse for notice/court-order context) → evidence store
// → rules → domain report builder → answer QC → evidence index → cost ledger.
// Every state change is audited (SECURITY_COMPLIANCE §4); time-sensitive rules
// use the case intake date.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT_DIR, DATA_DIR, SAMPLES_DIR, REVIEW_BAND, SARVAM_PRICES,
  SARVAM_LLM_PRICE_IN, SARVAM_LLM_PRICE_OUT, INFRA_PER_CASE_INR, SARVAM_VISION_MODEL,
} from './config.mjs';
import { record, count, db } from './audit.mjs';
import {
  createCase, getCase, hydrateCase, hydrateFlag, updateCase, addDocument,
  documentsOf, addEvidence, addFlag, flagsOf, answersOf, hydrateAnswer,
  addAnswer, updateDocument, Store,
} from './evidence.mjs';
import { schemaFor } from './schemas.mjs';
import { runRules, qcAnswers, RULES } from './rules.mjs';
import * as providers from './providers/index.mjs';
import { sha256File, nowIso, deepGet } from './util.mjs';
import * as banking from './domains/banking.mjs';
import * as insurance from './domains/insurance.mjs';
import * as legal from './domains/legal.mjs';
import { makeAnswer } from './domains/helpers.mjs';

const BUILDERS = { banking, insurance, legal };

const SCENARIOS = JSON.parse(readFileSync(join(SAMPLES_DIR, 'index.json'), 'utf8')).scenarios;

// Documents whose full text feeds the LLM explanation tasks (DECISIONS P1).
const PARSE_TYPES = new Set(['legal_notice', 'court_order']);

// Uploads may arrive with domain "auto": the first supported document type
// resolves it (API_CONTRACTS §7; presence labels belong to banking).
const TYPE_DOMAIN = {
  loan_application: 'banking', pan_card: 'banking', bank_statement: 'banking',
  payslip: 'banking', sanction_letter: 'banking', rbi_circular: 'banking',
  aadhaar: 'banking', pep_declaration: 'banking',
  policy_schedule: 'insurance', claim_form: 'insurance', medical_bill: 'insurance',
  contract: 'legal', court_order: 'legal', legal_notice: 'legal',
};

const round6 = (x) => Math.round(x * 1e6) / 1e6;

function statusFor(value, confidence) {
  if (value == null) return 'missing';
  if (confidence < REVIEW_BAND) return 'low_confidence';
  return 'ok';
}

// Uploads live under DATA_DIR/uploads/<case>/<file>; sample cases resolve by
// matching the stored sha256 against the sample sidecars.
function resolveDocumentFile(doc) {
  const upload = join(DATA_DIR, 'uploads', doc.case_id, doc.filename);
  if (existsSync(upload)) return upload;
  if (!doc.sha256) return null;
  for (const d of readdirSync(SAMPLES_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const sidecarPath = join(SAMPLES_DIR, d.name, 'sidecar.json');
    if (!existsSync(sidecarPath)) continue;
    let sidecar;
    try { sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8')); } catch { continue; }
    const meta = sidecar.documents?.[doc.filename];
    if (meta && meta.sha256 === doc.sha256) return join(SAMPLES_DIR, d.name, doc.filename);
  }
  return null;
}

// ---- Staging -----------------------------------------------------------------

export function scenarios() {
  return SCENARIOS;
}

// Creates a case from a committed sample directory (sidecar supplies type,
// language and page counts; files are hashed at intake).
export function stageScenario(scenarioId, { name } = {}) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId);
  if (!sc) throw new Error(`unknown scenario: ${scenarioId}`);
  const dir = join(ROOT_DIR, sc.dir);
  const sidecar = JSON.parse(readFileSync(join(dir, 'sidecar.json'), 'utf8'));
  const caseId = createCase({
    name: name || sc.name, domain: sc.domain,
    intakeDate: sidecar.intake_date, createdAt: nowIso(),
  });
  const files = [];
  let ord = 0;
  for (const [filename, meta] of Object.entries(sidecar.documents)) {
    const filePath = join(dir, filename);
    const sha = sha256File(filePath);
    files.push({ filename, sha256: sha, type: meta.type });
    addDocument({
      caseId, filename, type: meta.type, language: meta.language, pages: meta.pages,
      sha256: sha, order: ord++,
    });
  }
  record('pipeline', 'case.created', caseId, { scenario: scenarioId, files });
  return caseId;
}

// ---- Processing --------------------------------------------------------------

export async function runCase(caseId, { degrade = null } = {}) {
  const start = Date.now();
  const existing = getCase(caseId);
  if (!existing) throw new Error(`case not found: ${caseId}`);
  if ((existing.status === 'completed' || existing.status === 'review_needed') && existing.report_json) {
    return hydrateCase(existing).report;
  }
  if (existing.status === 'failed') {
    // A new intake is required to retry failed cases (API_CONTRACTS §7).
    throw Object.assign(new Error(`case ${caseId} previously failed: ${existing.error || 'unknown error'}`), { code: 'CONFLICT' });
  }

  updateCase(caseId, { status: 'running', stage: 'classify', error: null });
  record('pipeline', 'case.run', caseId, { degrade: degrade ? Object.keys(degrade) : null });

  const previousCost = existing.cost_json ? JSON.parse(existing.cost_json) : null;
  const ledger = { tasks: 0, input_tokens: 0, output_tokens: 0, estimated: false, localRevision: !!previousCost };
  const parseTexts = {};
  let pages = 0;
  let classifyInr = 0;
  let extractInr = 0;
  let parseInr = 0;
  let reusedJobs = 0;

  try {
    // 1–3. Classify → extract → evidence (per document, ordered).
    for (const doc of documentsOf(caseId)) {
      if (previousCost) continue;
      const filePath = resolveDocumentFile(doc);
      if (!filePath) throw new Error(`document file not found: ${doc.filename}`);
      const file = readFileSync(filePath);
      const processed = db.prepare('SELECT COUNT(*) AS c FROM evidence WHERE case_id = ? AND doc_id = ?')
        .get(caseId, doc.id).c > 0;

      let type = doc.type;
      if (!doc.classify_json) {
        const cls = await providers.classify(file, {
          filename: doc.filename, language: doc.language,
          categories: Object.keys(TYPE_DOMAIN).map((type) => ({ type, description: type.replaceAll('_', ' ') })),
        });
        if ((type === 'unknown' || !type) && cls.type) type = cls.type;
        updateDocument(doc.id, {
          type, classify_json: cls, job_id: cls.job_id || doc.job_id,
          model: cls.model || doc.model || null,
        });
        record('pipeline', 'doc.classified', doc.id, {
          type, confidence: cls.confidence, job_id: cls.job_id, reused: !!cls.reused,
        });
        if (cls.reused) reusedJobs++;
        else classifyInr += (cls.usage?.pages_processed || doc.pages || 1) * SARVAM_PRICES.classify;
      }
      pages += doc.pages || 1;

      if (!processed) {
        const schema = schemaFor(type);
        if (schema) {
          const res = await providers.extract(file, schema.schema, {
            filename: doc.filename,
            language: doc.language,
            mode: schema.mode,
            instructions: schema.instructions,
            degrade,
            idempotency_key: `${caseId}:${doc.id}`,
          });
          const usedPages = res.usage?.pages_processed ?? doc.pages ?? 1;
          const actualPages = res.usage?.pages_total || usedPages || doc.pages || 1;
          pages += actualPages - (doc.pages || 1);
          if (res.reused) reusedJobs++;
          else extractInr += usedPages * (schema.mode === 'advanced'
            ? SARVAM_PRICES.extract_advanced
            : SARVAM_PRICES.extract_basic);
          // Commit the document and its audit entry together instead of syncing each field.
          db.exec('BEGIN IMMEDIATE');
          try {
            record('pipeline', 'extraction.completed', doc.id, {
              op: 'extract', job_id: res.job_id, model: SARVAM_VISION_MODEL,
              mode: schema.mode, language: doc.language, pages: usedPages,
              field_count: Object.keys(res.annotations || {}).length, reused: !!res.reused,
            });
            for (const [path, ann] of Object.entries(res.annotations || {})) {
              const value = deepGet(res.result, path);
              const finalValue = value === undefined ? null : value;
              const sources = Array.isArray(ann?.sources) ? ann.sources : [];
              addEvidence({
                caseId, docId: doc.id, fieldPath: path, value: finalValue,
                confidence: Number(ann?.confidence ?? 0),
                page: sources[0]?.page_num ?? null,
                bboxNorm: sources[0]?.bbox_norm ?? null,
                span: finalValue == null ? null : String(finalValue),
                spanKind: finalValue == null ? null : 'extracted_value',
                status: statusFor(finalValue, Number(ann?.confidence ?? 0)),
                jobId: res.job_id, model: SARVAM_VISION_MODEL, mode: schema.mode,
                language: doc.language, extractedAt: nowIso(),
                rawCandidate: finalValue == null ? null : finalValue,
              });
            }
            updateDocument(doc.id, {
              extract_usage_json: res.usage || null,
              pages: actualPages,
              pages_failed: res.usage?.pages_failed || 0,
            });
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        }
        // Parse full text where explanations need it (DECISIONS P1).
        if (PARSE_TYPES.has(type)) {
          const parsed = await providers.parse(file, {
            filename: doc.filename, language: doc.language,
          });
          parseTexts[doc.id] = parsed.markdown || '';
          if (parsed.reused) reusedJobs++;
          else parseInr += (parsed.usage?.pages_processed || doc.pages || 1) * SARVAM_PRICES.parse;
          record('pipeline', 'extraction.completed', doc.id, {
            op: 'parse', job_id: parsed.job_id, model: SARVAM_VISION_MODEL, reused: !!parsed.reused,
            language: doc.language, pages: doc.pages,
          });
        }
      }
    }

    // Fresh view of the evidence written above.
    const store = new Store(caseId);
    const caseRow = getCase(caseId);
    const intakeDate = caseRow.intake_date;

    let domain = caseRow.domain;
    if (domain === 'auto') {
      const first = documentsOf(caseId).map((d) => d.type).find((t) => TYPE_DOMAIN[t]);
      if (!first) {
        throw Object.assign(new Error('cannot resolve auto domain: no supported document types'), { code: 'INVALID_INPUT' });
      }
      domain = TYPE_DOMAIN[first];
      updateCase(caseId, { domain });
    }

    // 4. Rules → flags.
    updateCase(caseId, { stage: 'rules' });
    const ruleFlags = runRules(domain, store, { intakeDate });
    const openKeys = new Set(flagsOf(caseId).map((f) => `${f.rule_id}|${f.subject}`));
    let flagsRaised = 0;
    for (const f of ruleFlags) {
      const key = `${f.rule_id}|${f.subject}`;
      if (openKeys.has(key)) continue;
      addFlag({
        caseId, subject: f.subject, ruleId: f.rule_id, severity: f.severity,
        title: f.title, detail: f.detail, evidenceIds: f.evidence_ids,
        reviewRequired: f.review_required,
      });
      openKeys.add(key);
      flagsRaised++;
    }
    const prefix = { banking: 'BANK', insurance: 'INS', legal: 'LEG' }[domain] || '';
    const rulesExecuted = RULES.filter((r) => r.startsWith(prefix) || r.startsWith('QC.')).length;
    record('pipeline', 'rules.run', caseId, { domain, rules_executed: rulesExecuted, flags_raised: flagsRaised });

    // 5–6. Domain report builder composes the ordered answers (narratives charged to the ledger).
    const flagRows = flagsOf(caseId).map(hydrateFlag);
    let answers;
    const stored = answersOf(caseId).map(hydrateAnswer).filter((a) => !a.question_id);
    if (stored.length) {
      answers = stored;
    } else {
      updateCase(caseId, { stage: 'report' });
      answers = await BUILDERS[domain].buildReport(store, {
        intakeDate, domain, flags: flagRows, ledger, parseTexts,
      });
    }

    // 7. QC gates on answers, then an evidence index that cites every
    // non-null extracted fact not yet shown (citation coverage = 100%).
    const evidenceById = new Map(store.evidence().map((e) => [e.id, e]));
    const cited = new Set(answers.flatMap((a) => (a.provenance || []).map((p) => p.evidence_id)));
    const uncited = store.evidence().filter((e) => e.value != null && e.status !== 'missing' && !cited.has(e.id));
    if (uncited.length) {
      answers.push(makeAnswer(store, {
        type_id: 1,
        title: 'Evidence index',
        narrative: 'All extracted facts not shown in the answers above, with source citations.',
        data: {
          columns: [
            { key: 'field', label: 'Field' },
            { key: 'value', label: 'Value' },
            { key: 'page', label: 'Page' },
          ],
          rows: uncited.map((e) => ({
            field: e.field_path,
            value: typeof e.value === 'object' ? JSON.stringify(e.value) : String(e.value),
            page: e.page ?? '',
          })),
        },
        evidence: uncited,
      }));
    }
    const qcFlags = qcAnswers(answers, evidenceById);
    for (const q of qcFlags) {
      addFlag({
        caseId, subject: q.subject, ruleId: q.rule_id, severity: q.severity,
        title: q.title, detail: q.detail, evidenceIds: q.evidence_ids || [],
        reviewRequired: true,
      });
    }

    // Any open review_required flag touching an answer's cited evidence blocks
    // that answer too (review routing propagates flags to views).
    const openReviewFlagEvIds = new Set(
      flagsOf(caseId).map(hydrateFlag)
        .filter((f) => f.status === 'open' && f.review_required)
        .flatMap((f) => f.evidence_ids),
    );
    for (const a of answers) {
      if (!a.review_required && (a.provenance || []).some((p) => openReviewFlagEvIds.has(p.evidence_id))) {
        a.review_required = true;
      }
    }

    // 8. Persist answers + audit.
    for (const a of answers) {
      if (!stored.length) {
        addAnswer({
          id: a.id, caseId, typeId: a.type_id, type: a.type, category: a.category,
          title: a.title, narrative: a.narrative, data: a.data,
          provenance: a.provenance, confidence: a.confidence,
          reviewRequired: a.review_required, generatedBy: a.generated_by, model: a.model,
        });
      }
      record('pipeline', 'answer.generated', a.id, {
        type_id: a.type_id, model: a.model,
        evidence_ids: (a.provenance || []).map((p) => p.evidence_id),
      });
    }

    // 9. Cost ledger (BUSINESS_CASE §2).
    const llmInr = round6(
      ledger.input_tokens * SARVAM_LLM_PRICE_IN / 1_000_000
      + ledger.output_tokens * SARVAM_LLM_PRICE_OUT / 1_000_000,
    );
    const cost = previousCost || {
      pages,
      provider: providers.kind(),
      reused_jobs: reusedJobs,
      classify_inr: round6(classifyInr),
      extract_inr: round6(extractInr),
      parse_inr: round6(parseInr),
      split_inr: 0,
      translate_inr: 0,
      input_tokens: ledger.input_tokens,
      output_tokens: ledger.output_tokens,
      estimated: ledger.estimated,
      llm_inr: llmInr,
      infra_inr: INFRA_PER_CASE_INR,
      total_inr: round6(classifyInr + extractInr + parseInr + llmInr + INFRA_PER_CASE_INR),
      currency: 'INR',
    };

    const allFlags = flagsOf(caseId).map(hydrateFlag);
    const reviewQueue = allFlags.filter((f) => f.status === 'open' && f.review_required);
    const status = reviewQueue.length ? 'review_needed' : 'completed';
    const summary = {
      documents: store.documents().length,
      evidence: store.evidence().length,
      answers: answers.length,
      flags: allFlags.length,
      review_required_flags: reviewQueue.length,
    };
    const report = {
      case_id: caseId,
      answers,
      flags: allFlags,
      review_queue: reviewQueue,
      audit_entries: count(),
      cost,
    };
    updateCase(caseId, {
      status, stage: 'done', completed_at: nowIso(),
      report_json: report, cost_json: cost, summary_json: summary,
    });
    record('pipeline', 'case.completed', caseId, {
      status, duration_ms: Date.now() - start, total_inr: cost.total_inr, summary,
    });
    return report;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    updateCase(caseId, { status: 'failed', stage: 'failed', error: message });
    record('pipeline', 'case.completed', caseId, {
      status: 'failed', error: message, duration_ms: Date.now() - start,
    });
    throw err;
  }
}
