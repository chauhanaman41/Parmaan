// REST API over the pipeline (API_CONTRACTS §1): intake, run, ask, review,
// audit, gallery, demo, export, health. Error envelope per §6; state rules
// per §7 (409 for invalid state / stale review, 50 MiB body cap enforced by
// the server, uploads validated by signature + extension).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT_DIR, DATA_DIR, SAMPLES_DIR, SARVAM_LLM_PRICE_IN, SARVAM_LLM_PRICE_OUT, SARVAM_PRICES,
} from './config.mjs';
import { record, verifyChain, db } from './audit.mjs';
import { nowIso, sha256FileBuf, sha256File } from './util.mjs';
import {
  createCase, getCase, hydrateCase, hydrateEvidence, hydrateFlag, hydrateAnswer,
  listCases, updateCase, documentsOf, documentById, addDocument, addEvidence,
  evidenceOf, flagsOf, flagById, updateFlag, answersOf, addAnswer, addQuestion,
  questionsOf, Store,
} from './evidence.mjs';
import { stageScenario, runCase, scenarios } from './pipeline.mjs';
import { schemaFor } from './schemas.mjs';
import { detectIntent, buildAnswers } from './director.mjs';
import { allTypes, sampleAnswerSpec, typeById } from './answers.mjs';
import { makeAnswer } from './domains/helpers.mjs';
import { reason, kind as llmKind } from './providers/llm.mjs';
import { kind as providerKind } from './providers/index.mjs';

const CODE_STATUS = {
  INVALID_INPUT: 400, UNAUTHORIZED: 401, INSUFFICIENT_CREDITS: 402, NOT_FOUND: 404,
  CONFLICT: 409, RATE_LIMITED: 429, PROVIDER_ERROR: 502, INTERNAL: 500,
};

const DOMAINS = new Set(['banking', 'insurance', 'legal', 'auto']);
const LANGUAGES = new Set(['en-IN', 'hi-IN']);
const round6 = (x) => Math.round(x * 1e6) / 1e6;

const json = (status, obj, headers = {}) => ({
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  body: Buffer.from(JSON.stringify(obj, null, 2)),
});
const err = (code, message, requestId) =>
  json(CODE_STATUS[code] || 500, { error: { code, message, request_id: requestId } });

// ---- Serialization helpers --------------------------------------------------

function hydrateAuditEntry(r) {
  let detail = {};
  try { detail = JSON.parse(r.detail_json); } catch { /* keep {} */ }
  return { seq: r.seq, ts: r.ts, actor: r.actor, action: r.action, target: r.target, detail, prev_hash: r.prev_hash, hash: r.hash };
}

// Manual baseline per BUSINESS_CASE §2: for uploads use the domain baseline,
// hindi_stmt for banking without a sanction letter, hindi_notice for legal
// without a contract. Unknown domains omit savings.
function manualBaseline(domain, docTypes) {
  const types = new Set(docTypes);
  if (domain === 'banking') {
    return types.has('sanction_letter') ? { cost_inr: 500, minutes: 45 } : { cost_inr: 450, minutes: 45 };
  }
  if (domain === 'insurance') return { cost_inr: 300, minutes: 30 };
  if (domain === 'legal') {
    return types.has('contract') ? { cost_inr: 6000, minutes: 120 } : { cost_inr: 750, minutes: 45 };
  }
  return null;
}

function measuredMinutes(caseId) {
  const rows = db.prepare("SELECT detail_json FROM audit WHERE target = ? AND action = 'case.completed' ORDER BY seq DESC").all(caseId);
  for (const r of rows) {
    let detail = null;
    try { detail = JSON.parse(r.detail_json); } catch { continue; }
    if (detail.status === 'failed' || typeof detail.duration_ms !== 'number') continue;
    return detail.duration_ms / 60000;
  }
  return null;
}

function summaryView(caseId, row) {
  const evs = evidenceOf(caseId).map(hydrateEvidence);
  const facts = evs.filter((e) => e.value != null && e.status !== 'missing');
  const flags = flagsOf(caseId).map(hydrateFlag);
  const queue = flags.filter((f) => f.status === 'open' && f.review_required);
  const avg = facts.length ? facts.reduce((s, e) => s + (Number(e.confidence) || 0), 0) / facts.length : 0;
  const baseline = manualBaseline(row.domain, documentsOf(caseId).map((d) => d.type));
  const measured = measuredMinutes(caseId);
  return {
    fields_extracted: facts.length,
    flags: flags.length,
    review_required: queue.length,
    avg_confidence: Math.round(avg * 1e4) / 1e4,
    cost_inr: row.cost ? row.cost.total_inr : null,
    manual_cost_inr: baseline ? baseline.cost_inr : null,
    time_saved_min: baseline && measured != null ? Math.round((baseline.minutes - measured) * 10) / 10 : null,
  };
}

function caseView(caseId) {
  const row = hydrateCase(getCase(caseId));
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    status: row.status,
    documents: documentsOf(caseId).map((d) => ({
      id: d.id, filename: d.filename, type: d.type, language: d.language,
      pages: d.pages, sha256: d.sha256, job_id: d.job_id, model: d.model, mode: d.mode,
    })),
    intake_date: row.intake_date,
    stage: row.stage,
    created_at: row.created_at,
    completed_at: row.completed_at,
    summary: row.summary_json ? summaryView(caseId, row) : null,
  };
}

function reportView(caseId) {
  const row = hydrateCase(getCase(caseId));
  return {
    case_id: caseId,
    answers: answersOf(caseId).map(hydrateAnswer).filter((a) => !a.question_id),
    flags: flagsOf(caseId).map(hydrateFlag),
    review_queue: flagsOf(caseId).map(hydrateFlag).filter((f) => f.status === 'open' && f.review_required),
    audit_entries: db.prepare('SELECT COUNT(*) AS c FROM audit').get().c,
    cost: row.cost || null,
  };
}

// ---- Intake -------------------------------------------------------------------

const SIGNATURES = [
  { ext: '.pdf', check: (b) => b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { ext: '.png', check: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: '.jpg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: '.jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

function validateFileBytes(name, buf) {
  if (typeof name !== 'string' || !name.trim()) return 'file name is required';
  const clean = name.replace(/\\/g, '/');
  if (clean !== name || clean.includes('/') || clean.includes('..')) return `invalid path in file name: ${name}`;
  const lower = name.toLowerCase();
  const sig = SIGNATURES.find((s) => lower.endsWith(s.ext));
  if (!sig) return `unsupported file type: ${name} (pdf/png/jpeg only)`;
  if (!sig.check(buf)) return `file signature does not match its extension: ${name}`;
  return null;
}

// sha256 → sample sidecar metadata; mock mode only accepts known sample files.
let sidecarIndex = null;
function sampleSidecars() {
  if (sidecarIndex) return sidecarIndex;
  sidecarIndex = new Map();
  for (const d of readdirSync(SAMPLES_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const p = join(SAMPLES_DIR, d.name, 'sidecar.json');
    if (!existsSync(p)) continue;
    let sc;
    try { sc = JSON.parse(readFileSync(p, 'utf8')); } catch { continue; }
    for (const [filename, meta] of Object.entries(sc.documents || {})) {
      const path = join(SAMPLES_DIR, d.name, filename);
      if (!existsSync(path)) continue;
      sidecarIndex.set(sha256File(path), { type: meta.type, language: meta.language, pages: meta.pages });
    }
  }
  return sidecarIndex;
}

function buildFileEntries(meta, parts, requestId) {
  if (!Array.isArray(meta) || meta.length < 1 || meta.length > 20) {
    return err('INVALID_INPUT', 'provide between 1 and 20 files', requestId);
  }
  const bytesByName = new Map();
  if (parts) {
    for (const p of parts) if (p.name === 'files' && p.filename) bytesByName.set(p.filename, p.data);
  }
  const seen = new Set();
  const entries = [];
  for (const f of meta) {
    if (!f || typeof f.name !== 'string') return err('INVALID_INPUT', 'each file entry needs a name', requestId);
    if (seen.has(f.name)) return err('INVALID_INPUT', `duplicate file name: ${f.name}`, requestId);
    seen.add(f.name);
    if (!LANGUAGES.has(f.language)) return err('INVALID_INPUT', `language must be en-IN or hi-IN: ${f.name}`, requestId);
    if (f.bundle) {
      // Both providers return segment ranges without usable bytes; per
      // API_CONTRACTS §7 that limitation requires separate uploads.
      return err('INVALID_INPUT', `bundle '${f.name}': provider split returns ranges without segment bytes — upload files separately`, requestId);
    }
    let data;
    if (parts) {
      if (!bytesByName.has(f.name)) return err('INVALID_INPUT', `missing file part for: ${f.name}`, requestId);
      data = bytesByName.get(f.name);
    } else {
      if (typeof f.dataBase64 !== 'string' || !f.dataBase64) return err('INVALID_INPUT', `missing dataBase64 for: ${f.name}`, requestId);
      data = Buffer.from(f.dataBase64, 'base64');
    }
    const problem = validateFileBytes(f.name, data);
    if (problem) return err('INVALID_INPUT', problem, requestId);
    const sha = sha256FileBuf(data);
    if (providerKind() === 'mock' && !sampleSidecars().get(sha)) {
      return err('INVALID_INPUT', `unknown file for mock provider: ${f.name}`, requestId);
    }
    entries.push({
      name: f.name,
      data,
      sha,
      language: f.language,
      group: f.group ?? null,
      start_page: Number.isInteger(f.start_page) && f.start_page > 0 ? f.start_page : null,
    });
  }
  if (parts && bytesByName.size !== meta.length) return err('INVALID_INPUT', 'file parts do not match the manifest', requestId);
  return entries;
}

async function intake({ body, parts }, requestId) {
  const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : null;
  const domain = body?.domain == null ? 'auto' : String(body.domain);
  const sample = body?.sample ?? null;
  const hasFiles = Array.isArray(body?.files);
  if (!name) return err('INVALID_INPUT', 'name is required', requestId);
  if (!DOMAINS.has(domain)) return err('INVALID_INPUT', `unsupported domain: ${domain}`, requestId);
  if ((sample != null) === hasFiles) return err('INVALID_INPUT', 'exactly one of sample or files is required', requestId);

  if (sample != null) {
    try {
      const caseId = stageScenario(String(sample), { name });
      return json(201, { case: caseView(caseId) });
    } catch (e) {
      return err('INVALID_INPUT', e.message, requestId);
    }
  }

  const entries = buildFileEntries(body.files, parts, requestId);
  if (entries.status) return entries;

  const created = nowIso();
  const caseId = createCase({ name, domain, intakeDate: created.slice(0, 10), createdAt: created });
  const dir = join(DATA_DIR, 'uploads', caseId);
  mkdirSync(dir, { recursive: true });
  const filesMeta = [];
  let ord = 0;
  for (const f of entries) {
    writeFileSync(join(dir, f.name), f.data);
    const known = sampleSidecars().get(f.sha);
    addDocument({
      caseId, filename: f.name, type: known ? known.type : 'unknown',
      language: f.language, pages: known ? known.pages : 1, sha256: f.sha,
      groupId: f.group, startPage: f.start_page, order: ord++,
    });
    filesMeta.push({ name: f.name, sha256: f.sha, bytes: f.data.length });
  }
  record('pipeline', 'case.created', caseId, { via: 'api', files: filesMeta });
  return json(201, { case: caseView(caseId) });
}

// ---- Run / demo ---------------------------------------------------------------

const inflight = new Map();
function runOnce(caseId) {
  if (inflight.has(caseId)) return inflight.get(caseId);
  const p = runCase(caseId).finally(() => inflight.delete(caseId));
  inflight.set(caseId, p);
  return p;
}

async function runHandler(caseId, requestId) {
  if (!getCase(caseId)) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
  const report = await runOnce(caseId);
  return json(200, { case: caseView(caseId), report });
}

const DEMO_DESCRIPTIONS = {
  loan: 'Underwriting checklist, KYC verification, statement analysis, RBI compliance',
  hindi_stmt: 'Hindi extraction, KYC mismatch alert, income verification',
  claim: 'Claims intake, claim validation, policy-vs-claim matching, fraud flags',
  contract: 'Contract review + clause extraction, case-file summarisation',
  hindi_notice: 'Multilingual notice explanation, case-file summarisation',
};

function demoScenarios() {
  return scenarios().map((s) => {
    let files = [];
    let document_inr = null;
    try {
      const sidecar = JSON.parse(readFileSync(join(ROOT_DIR, s.dir, 'sidecar.json'), 'utf8'));
      files = Object.keys(sidecar.documents || {});
      document_inr = Object.values(sidecar.documents).reduce((total, doc) => {
        const mode = schemaFor(doc.type).mode;
        const parse = ['court_order', 'legal_notice'].includes(doc.type) ? SARVAM_PRICES.parse : 0;
        return total + doc.pages * (SARVAM_PRICES.classify + SARVAM_PRICES['extract_' + mode] + parse);
      }, 0);
    } catch { /* registry dir is trusted; keep [] */ }
    return { id: s.id, name: s.name, description: DEMO_DESCRIPTIONS[s.id] || '', domain: s.domain, files, document_inr };
  });
}

async function demoRunHandler(scenarioId, requestId) {
  let caseId;
  try { caseId = stageScenario(scenarioId); } catch (e) { return err('NOT_FOUND', e.message, requestId); }
  const report = await runOnce(caseId);
  return json(200, { case: caseView(caseId), report });
}

// ---- Ask ----------------------------------------------------------------------

// Follow-up answers charge the LLM ledger and are summed into the case cost
// (BUSINESS_CASE §2: sum charges across follow-up questions).
function appendAskCost(caseId, ledger) {
  const row = getCase(caseId);
  if (!row || !row.report_json) return;
  const report = JSON.parse(row.report_json);
  if (!report.cost) return;
  const cost = report.cost;
  const delta = round6(
    ledger.input_tokens * SARVAM_LLM_PRICE_IN / 1_000_000
    + ledger.output_tokens * SARVAM_LLM_PRICE_OUT / 1_000_000,
  );
  cost.input_tokens = (cost.input_tokens || 0) + ledger.input_tokens;
  cost.output_tokens = (cost.output_tokens || 0) + ledger.output_tokens;
  if (ledger.estimated) cost.estimated = true;
  cost.llm_inr = round6((cost.llm_inr || 0) + delta);
  cost.total_inr = round6((cost.total_inr || 0) + delta);
  report.cost = cost;
  updateCase(caseId, { report_json: report, cost_json: cost });
  record('pipeline', 'cost.updated', caseId, { jobs: ledger.tasks, llm_inr: delta, provider: providerKind() });
}

async function askHandler(caseId, body, requestId) {
  const row = getCase(caseId);
  if (!row) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
  if (!row.report_json) return err('CONFLICT', 'ask requires a completed run', requestId);
  const question = typeof body?.question === 'string' && body.question.trim() ? body.question.trim() : null;
  if (!question) return err('INVALID_INPUT', 'question is required', requestId);

  const translateDocId = body.translate_document_id ?? null;
  const targetLang = body.target_language ?? null;
  const store = new Store(caseId);
  const ledger = { tasks: 0, input_tokens: 0, output_tokens: 0, estimated: false };
  let answers;

  if (translateDocId) {
    if (!LANGUAGES.has(targetLang)) return err('INVALID_INPUT', 'target_language must be en-IN or hi-IN', requestId);
    const doc = documentById(String(translateDocId));
    if (!doc || doc.case_id !== caseId) return err('NOT_FOUND', `document not found: ${translateDocId}`, requestId);
    if (doc.language === targetLang) return err('CONFLICT', 'target_language must differ from the document language', requestId);
    const evs = store.evidence().filter((e) => e.doc_id === doc.id && e.value != null && e.status !== 'missing');
    const text = evs.map((e) => `${e.field_path}: ${String(e.value)}`).join('\n');
    const res = await reason('translate', evs, { text, target_language: targetLang, language: doc.language, ledger });
    answers = [makeAnswer(store, {
      type_id: 1,
      title: `Translated document: ${doc.filename}`,
      narrative: res?.text || '',
      data: {
        columns: [
          { key: 'field', label: 'Field' },
          { key: 'value', label: 'Value' },
        ],
        rows: evs.map((e) => ({ field: e.field_path, value: typeof e.value === 'object' ? JSON.stringify(e.value) : String(e.value) })),
      },
      evidence: evs,
    })];
  } else {
    // Request model selection only when local intent detection falls back.
    const evidence = store.evidence();
    let typeIds = detectIntent(question).type_ids;
    if (llmKind === 'sarvam-105b' && typeIds[0] === 1) {
      const pick = await reason('director_pick', evidence, {
        question,
        typeHints: allTypes().map((t) => ({ id: t.id, name: t.name, when: t.when })),
        ledger,
      });
      const picked = Array.isArray(pick?.json?.type_ids) ? pick.json.type_ids : [];
      const valid = picked.filter((t) => Number.isInteger(t) && t >= 1 && t <= 100);
      if (valid.length) typeIds = [...new Set(valid)];
    }
    answers = buildAnswers(typeIds, store, { domain: row.domain, question });

    const cited = new Set(answers.flatMap((a) => (a.provenance || []).map((p) => p.evidence_id)));
    const citedEv = evidence.filter((e) => cited.has(e.id));
    if (citedEv.length) {
      const language = targetLang || (store.documents().some((d) => d.language === 'hi-IN') ? 'hi-IN' : 'en-IN');
      const res = await reason('narrative', citedEv, { language, ledger, question });
      if (res?.text) answers[0].narrative = res.text;
    }
  }

  const qId = addQuestion({ caseId, question, createdAt: nowIso() });
  for (const a of answers) {
    addAnswer({
      id: a.id, caseId, typeId: a.type_id, type: a.type, category: a.category,
      title: a.title, narrative: a.narrative, data: a.data, provenance: a.provenance,
      confidence: a.confidence, reviewRequired: a.review_required,
      generatedBy: a.generated_by, model: a.model, questionId: qId,
    });
    record('pipeline', 'answer.generated', a.id, {
      via: 'director', type_id: a.type_id, model: a.model,
      evidence_ids: (a.provenance || []).map((p) => p.evidence_id), question_id: qId,
    });
  }
  appendAskCost(caseId, ledger);
  return json(200, { answers });
}

// ---- Review -------------------------------------------------------------------

function refreshAfterReview(caseId) {
  const flags = flagsOf(caseId).map(hydrateFlag);
  const queue = flags.filter((f) => f.status === 'open' && f.review_required);
  // A rejected finding stays visible as disputed and blocks an automatic
  // favorable verdict (API_CONTRACTS §7).
  const disputed = flags.some((f) => f.status === 'rejected');
  const status = queue.length || disputed ? 'review_needed' : 'completed';

  const blocking = new Set(flags.filter((f) => f.status === 'open' && f.review_required).flatMap((f) => f.evidence_ids));
  const evidenceById = new Map(evidenceOf(caseId).map(hydrateEvidence).map((e) => [e.id, e]));
  for (const a of answersOf(caseId).map(hydrateAnswer).filter((x) => !x.question_id)) {
    const cited = (a.provenance || []).map((p) => evidenceById.get(p.evidence_id)).filter(Boolean);
    const base = cited.some((e) => e.status !== 'ok' && e.status !== 'human_override' || Number(e.confidence) < 0.6);
    const blocked = (a.provenance || []).some((p) => blocking.has(p.evidence_id));
    const marker = base || blocked;
    if (marker !== a.review_required) {
      db.prepare('UPDATE answers SET review_required = ? WHERE id = ?').run(marker ? 1 : 0, a.id);
    }
  }

  const row = hydrateCase(getCase(caseId));
  updateCase(caseId, {
    status, stage: 'done', completed_at: nowIso(),
    report_json: reportView(caseId), summary_json: summaryView(caseId, row),
  });
}

// Recompute rules and report after a correction without resubmitting files:
// report answers are rebuilt, open flags re-evaluated, superseded evidence
// kept as history (API_CONTRACTS §7).
async function recomputeAfterCorrection(caseId) {
  db.prepare('DELETE FROM answers WHERE case_id = ? AND question_id IS NULL').run(caseId);
  db.prepare("DELETE FROM flags WHERE case_id = ? AND status = 'open'").run(caseId);
  updateCase(caseId, {
    status: 'intake', stage: 'intake', report_json: null,
    summary_json: null, completed_at: null, error: null,
  });
  await runOnce(caseId);
}

async function reviewHandler(caseId, body, requestId) {
  const row = getCase(caseId);
  if (!row) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
  if (!row.report_json) return err('CONFLICT', 'review requires a completed run', requestId);

  const action = body?.action;
  if (!['approve', 'reject', 'correct'].includes(action)) {
    return err('INVALID_INPUT', "action must be approve, reject or correct", requestId);
  }
  const flagId = body?.flag_id;
  const flag = flagId ? flagById(String(flagId)) : null;
  if (!flag || flag.case_id !== caseId) return err('NOT_FOUND', `flag not found: ${flagId}`, requestId);
  if (flag.status !== 'open') return err('CONFLICT', `stale review: flag ${flagId} is already ${flag.status}`, requestId);

  const note = typeof body.note === 'string' ? body.note.trim() : '';
  const at = nowIso();

  if (action === 'correct') {
    if (!note) return err('INVALID_INPUT', 'correct requires a note', requestId);
    const evId = body?.evidence_id;
    const old = evId ? evidenceOf(caseId, { active: false }).map(hydrateEvidence).find((e) => e.id === String(evId)) : null;
    if (!old || old.case_id !== caseId) return err('NOT_FOUND', `evidence not found: ${evId}`, requestId);
    const citedIds = JSON.parse(flag.evidence_ids_json || '[]');
    if (!citedIds.includes(old.id)) return err('INVALID_INPUT', 'evidence_id must be cited by the flag', requestId);
    if (body.value === undefined || (typeof body.value === 'object' && body.value !== null)) {
      return err('INVALID_INPUT', 'corrected value must be a scalar', requestId);
    }
    const newId = addEvidence({
      caseId, docId: old.doc_id, fieldPath: old.field_path, value: body.value,
      confidence: old.confidence, page: old.page, bboxNorm: old.bbox_norm,
      span: old.span, spanKind: old.span_kind, status: 'human_override',
      jobId: old.job_id, model: old.model, mode: old.mode, language: old.language,
      extractedAt: at, replaces: old.id, regionNorm: old.region_norm,
      rawCandidate: body.value,
    });
    updateFlag(flagId, {
      status: 'corrected', resolved_by: 'reviewer', resolved_at: at,
      resolution_note: note, corrected_value: JSON.stringify(body.value), review_required: 0,
    });
    record('reviewer', 'review.corrected', flagId, {
      case_id: caseId, action, note, old_evidence_id: old.id, new_evidence_id: newId,
    });
    await recomputeAfterCorrection(caseId);
    return json(200, { flag: hydrateFlag(flagById(flagId)) });
  }

  if (action === 'reject' && !note) return err('INVALID_INPUT', 'reject requires a note', requestId);
  updateFlag(flagId, {
    status: action === 'approve' ? 'approved' : 'rejected',
    resolved_by: 'reviewer', resolved_at: at, resolution_note: note || null, review_required: 0,
  });
  record('reviewer', action === 'approve' ? 'review.approved' : 'review.rejected', flagId, {
    case_id: caseId, action, note,
  });
  refreshAfterReview(caseId);
  return json(200, { flag: hydrateFlag(flagById(flagId)) });
}

// ---- Audit / export / gallery / demo / health ---------------------------------

function caseAuditHandler(caseId, requestId) {
  if (!getCase(caseId)) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
  const targets = new Set([caseId]);
  for (const d of documentsOf(caseId)) targets.add(d.id);
  for (const f of flagsOf(caseId)) targets.add(f.id);
  for (const a of answersOf(caseId)) targets.add(a.id);
  for (const e of evidenceOf(caseId, { active: false })) targets.add(e.id);
  const rows = db.prepare(`SELECT * FROM audit WHERE target IN (${[...targets].map(() => '?').join(',')}) ORDER BY seq`).all(...targets);
  return json(200, { entries: rows.map(hydrateAuditEntry), chain_ok: verifyChain().ok });
}

function exportHandler(caseId, requestId) {
  const row = getCase(caseId);
  if (!row) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
  if (!row.report_json) return err('CONFLICT', 'export requires a completed run', requestId);
  const bytes = Buffer.from(row.report_json, 'utf8');
  record('system', 'export.created', caseId, {
    format: 'json', sha256: sha256FileBuf(bytes), bytes: bytes.length,
  });
  return {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="pramaan-${caseId}.json"`,
    },
    body: bytes,
  };
}

function galleryOneHandler(idStr, requestId) {
  if (!/^\d+$/.test(idStr)) return err('NOT_FOUND', `gallery id must be numeric: ${idStr}`, requestId);
  const t = typeById(Number(idStr));
  if (!t) return err('NOT_FOUND', `no gallery type ${idStr}`, requestId);
  return json(200, {
    type: { id: t.id, name: t.name, category: t.category, when: t.when },
    sample: sampleAnswerSpec(t.id),
  });
}

function health() {
  const chain = verifyChain();
  return json(200, { ok: true, provider: providerKind(), llm: llmKind, audit_chain_ok: chain.ok });
}

// ---- Router -------------------------------------------------------------------

export async function handle({ method, path, body, parts, requestId }) {
  const seg = String(path).split('/').filter(Boolean);
  if (seg[0] === 'health' && method === 'GET') return health();
  if (seg[0] !== 'api') return err('NOT_FOUND', `no route: ${path}`, requestId);

  if (seg[1] === 'cases') {
    if (seg.length === 2) {
      if (method === 'GET') return json(200, { cases: listCases().map((r) => caseView(r.id)) });
      if (method === 'POST') return intake({ body, parts }, requestId);
    }
    if (seg.length >= 3) {
      const caseId = seg[2];
      if (seg.length === 3 && method === 'GET') {
        const view = caseView(caseId);
        if (!view) return err('NOT_FOUND', `case not found: ${caseId}`, requestId);
        const questions = questionsOf(caseId).map((q) => ({
          ...q,
          answers: answersOf(caseId).map(hydrateAnswer).filter((a) => a.question_id === q.id),
        }));
        return json(200, {
          case: view,
          report: hydrateCase(getCase(caseId)).report || null,
          evidence: evidenceOf(caseId, { active: false }).map(hydrateEvidence),
          questions,
        });
      }
      if (seg.length === 4) {
        if (seg[3] === 'run' && method === 'POST') return runHandler(caseId, requestId);
        if (seg[3] === 'ask' && method === 'POST') return askHandler(caseId, body, requestId);
        if (seg[3] === 'review' && method === 'POST') return reviewHandler(caseId, body, requestId);
        if (seg[3] === 'audit' && method === 'GET') return caseAuditHandler(caseId, requestId);
        if (seg[3] === 'export' && method === 'POST') return exportHandler(caseId, requestId);
      }
    }
  }

  if (seg[1] === 'audit') {
    if (seg.length === 2 && method === 'GET') {
      const v = verifyChain();
      const rows = db.prepare('SELECT * FROM audit ORDER BY seq DESC LIMIT 100').all();
      return json(200, { entries: rows.map(hydrateAuditEntry), chain_ok: v.ok });
    }
    if (seg.length === 3 && seg[2] === 'verify' && method === 'GET') {
      const v = verifyChain();
      return json(200, { ok: v.ok, broken_at: v.broken_at, entries: v.entries });
    }
  }

  if (seg[1] === 'gallery') {
    if (seg.length === 2 && method === 'GET') {
      return json(200, { types: allTypes().map((t) => ({ id: t.id, name: t.name, category: t.category, when: t.when })) });
    }
    if (seg.length === 3 && seg[2] === 'samples' && method === 'GET') {
      return json(200, { samples: allTypes().map((t) => sampleAnswerSpec(t.id)) });
    }
    if (seg.length === 3 && method === 'GET') return galleryOneHandler(seg[2], requestId);
  }

  if (seg[1] === 'demo') {
    if (seg.length === 2 && method === 'GET') return json(200, { provider: providerKind(), scenarios: demoScenarios() });
    if (seg.length === 3 && method === 'POST') return demoRunHandler(seg[2], requestId);
  }

  return err('NOT_FOUND', `no route: ${path}`, requestId);
}
