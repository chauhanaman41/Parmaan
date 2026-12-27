// Evidence store — cases, documents, evidence, flags, answers, questions.
// Shares the audit database connection (single writer per process).
import { db } from './audit.mjs';
import { id } from './util.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    domain TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'intake',
    stage TEXT NOT NULL DEFAULT 'intake',
    intake_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    report_json TEXT,
    summary_json TEXT,
    error TEXT,
    cost_json TEXT
  );
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    type TEXT NOT NULL,
    language TEXT NOT NULL,
    pages INTEGER NOT NULL DEFAULT 1,
    sha256 TEXT,
    job_id TEXT,
    model TEXT,
    mode TEXT,
    group_id TEXT,
    start_page INTEGER,
    ord INTEGER NOT NULL DEFAULT 0,
    classify_json TEXT,
    extract_usage_json TEXT,
    pages_failed INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS evidence (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    field_path TEXT NOT NULL,
    value_json TEXT,
    confidence REAL NOT NULL,
    page INTEGER,
    bbox_norm_json TEXT,
    span TEXT,
    span_kind TEXT,
    status TEXT NOT NULL,
    job_id TEXT,
    model TEXT,
    mode TEXT,
    language TEXT,
    extracted_at TEXT,
    replaces TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    region_norm_json TEXT,
    raw_candidate_json TEXT
  );
  CREATE TABLE IF NOT EXISTS flags (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    rule_id TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    evidence_ids_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    review_required INTEGER NOT NULL DEFAULT 0,
    resolved_by TEXT,
    resolved_at TEXT,
    resolution_note TEXT,
    corrected_value TEXT
  );
  CREATE TABLE IF NOT EXISTS answers (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    type_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    narrative TEXT,
    data_json TEXT NOT NULL,
    provenance_json TEXT NOT NULL,
    bindings_json TEXT,
    confidence REAL,
    review_required INTEGER NOT NULL DEFAULT 0,
    generated_by TEXT,
    model TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    question_id TEXT
  );
  CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    question TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const enc = (v) => (v === undefined ? null : JSON.stringify(v));
const dec = (s) => (s == null ? null : JSON.parse(s));

export function hydrateEvidence(row) {
  if (!row) return row;
  return {
    ...row,
    value: dec(row.value_json),
    bbox_norm: dec(row.bbox_norm_json),
    region_norm: dec(row.region_norm_json),
    raw_candidate: dec(row.raw_candidate_json),
  };
}

export function hydrateFlag(row) {
  if (!row) return row;
  return { ...row, evidence_ids: dec(row.evidence_ids_json) || [], review_required: !!row.review_required };
}

export function hydrateAnswer(row) {
  if (!row) return row;
  return {
    ...row,
    data: dec(row.data_json),
    provenance: dec(row.provenance_json) || [],
    bindings: dec(row.bindings_json),
    review_required: !!row.review_required,
  };
}

export function hydrateCase(row) {
  if (!row) return row;
  return { ...row, report: dec(row.report_json), summary: dec(row.summary_json), cost: dec(row.cost_json) };
}

export function createCase({ name, domain, intakeDate, createdAt }) {
  const caseId = id('case');
  db.prepare('INSERT INTO cases (id, name, domain, status, stage, intake_date, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(caseId, name, domain, 'intake', 'intake', intakeDate, createdAt);
  return caseId;
}

export function getCase(caseId) {
  return db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId) || null;
}

export function listCases() {
  return db.prepare('SELECT * FROM cases ORDER BY created_at DESC').all();
}

export function updateCase(caseId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const set = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => (k.endsWith('_json') ? enc(fields[k]) : fields[k]));
  db.prepare(`UPDATE cases SET ${set} WHERE id = ?`).run(...values, caseId);
}

export function addDocument({ caseId, filename, type, language, pages, sha256, jobId, model, mode, groupId, startPage, order, classify, usage, pagesFailed }) {
  const docId = id('doc');
  db.prepare(`INSERT INTO documents (id, case_id, filename, type, language, pages, sha256, job_id, model, mode, group_id, start_page, ord, classify_json, extract_usage_json, pages_failed)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(docId, caseId, filename, type, language, pages, sha256 || null, jobId || null, model || null, mode || null, groupId || null, startPage ?? null, order ?? 0, enc(classify), enc(usage), pagesFailed ?? 0);
  return docId;
}

export function documentsOf(caseId) {
  return db.prepare('SELECT * FROM documents WHERE case_id = ? ORDER BY ord, id').all(caseId);
}

export function documentById(docId) {
  return db.prepare('SELECT * FROM documents WHERE id = ?').get(docId) || null;
}

export function updateDocument(docId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const set = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => (k.endsWith('_json') ? enc(fields[k]) : fields[k]));
  db.prepare(`UPDATE documents SET ${set} WHERE id = ?`).run(...values, docId);
}

export function addEvidence({ caseId, docId, fieldPath, value, confidence, page, bboxNorm, span, spanKind, status, jobId, model, mode, language, extractedAt, replaces, regionNorm, rawCandidate }) {
  const evId = id('ev');
  const revision = replaces
    ? db.prepare('SELECT COALESCE(MAX(revision),0)+1 AS r FROM evidence WHERE doc_id = ? AND field_path = ?').get(docId, fieldPath).r
    : 1;
  db.prepare(`INSERT INTO evidence (id, case_id, doc_id, field_path, value_json, confidence, page, bbox_norm_json, span, span_kind, status, job_id, model, mode, language, extracted_at, replaces, revision, region_norm_json, raw_candidate_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(evId, caseId, docId, fieldPath, enc(value), confidence, page ?? null, enc(bboxNorm), span ?? null, spanKind ?? null, status, jobId || null, model || null, mode || null, language || null, extractedAt || null, replaces || null, revision, enc(regionNorm), enc(rawCandidate));
  return evId;
}

export function evidenceOf(caseId, { active = true } = {}) {
  if (!active) return db.prepare('SELECT * FROM evidence WHERE case_id = ? ORDER BY id').all(caseId);
  return db.prepare(`
    SELECT e.* FROM evidence e
    JOIN (SELECT doc_id, field_path, MAX(revision) AS r FROM evidence WHERE case_id = ? GROUP BY doc_id, field_path) m
      ON e.doc_id = m.doc_id AND e.field_path = m.field_path AND e.revision = m.r
    WHERE e.case_id = ? ORDER BY e.rowid`).all(caseId, caseId);
}

export function addFlag({ caseId, subject, ruleId, severity, title, detail, evidenceIds, reviewRequired, status }) {
  const flagId = id('flag');
  db.prepare(`INSERT INTO flags (id, case_id, subject, rule_id, severity, title, detail, evidence_ids_json, status, review_required)
    VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(flagId, caseId, subject, ruleId, severity, title, detail, enc(evidenceIds || []), status || 'open', reviewRequired ? 1 : 0);
  return flagId;
}

export function flagsOf(caseId) {
  return db.prepare('SELECT * FROM flags WHERE case_id = ? ORDER BY id').all(caseId);
}

export function flagById(flagId) {
  return db.prepare('SELECT * FROM flags WHERE id = ?').get(flagId) || null;
}

export function updateFlag(flagId, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const set = keys.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE flags SET ${set} WHERE id = ?`).run(...keys.map((k) => fields[k]), flagId);
}

export function addAnswer({ caseId, typeId, type, category, title, narrative, data, provenance, bindings, confidence, reviewRequired, generatedBy, model, questionId, id: ansId }) {
  const finalId = ansId || id('ans');
  db.prepare(`INSERT INTO answers (id, case_id, type_id, type, category, title, narrative, data_json, provenance_json, bindings_json, confidence, review_required, generated_by, model, question_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(finalId, caseId, typeId, type, category, title, narrative || '', enc(data), enc(provenance || []), enc(bindings || null), confidence ?? null, reviewRequired ? 1 : 0, generatedBy || 'rules', model || 'rule-engine', questionId || null);
  return finalId;
}

export function answersOf(caseId) {
  return db.prepare('SELECT * FROM answers WHERE case_id = ? ORDER BY rowid').all(caseId);
}

export function addQuestion({ caseId, question, createdAt }) {
  const qId = id('q');
  db.prepare('INSERT INTO questions (id, case_id, question, created_at) VALUES (?,?,?,?)').run(qId, caseId, question, createdAt);
  return qId;
}

export function questionsOf(caseId) {
  return db.prepare('SELECT * FROM questions WHERE case_id = ? ORDER BY created_at').all(caseId);
}

// --- Rule-engine helpers (bound to a case) ---------------------------------

export class Store {
  constructor(caseId) {
    this.caseId = caseId;
    this._evidence = null;
    this._documents = null;
  }

  case() {
    return getCase(this.caseId);
  }

  documents() {
    if (!this._documents) this._documents = documentsOf(this.caseId);
    return this._documents;
  }

  evidence() {
    if (!this._evidence) this._evidence = evidenceOf(this.caseId).map(hydrateEvidence);
    return this._evidence;
  }

  docsOfType(type) {
    return this.documents().filter((d) => d.type === type);
  }

  hasDoc(type) {
    return this.docsOfType(type).length > 0;
  }

  field(docType, path) {
    const docIds = new Set(this.docsOfType(docType).map((d) => d.id));
    return this.evidence().filter((e) => docIds.has(e.doc_id) && e.field_path === path);
  }

  value(docType, path) {
    for (const e of this.field(docType, path)) {
      if (e.value !== null && e.value !== undefined && e.status !== 'missing') return e.value;
    }
    return null;
  }

  docValues(docType) {
    const doc = this.docsOfType(docType)[0];
    if (!doc) return {};
    const out = {};
    for (const e of this.evidence()) {
      if (e.doc_id === doc.id) out[e.field_path] = e.value;
    }
    return out;
  }
}
